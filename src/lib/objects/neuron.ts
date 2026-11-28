import * as THREE from "three";
import { DEFAULTS, type ColorValue, type NeuronNode } from "$lib/types";
import { Hoverable } from "$lib/objects/hoverable";
import {
  createGlowTexture,
  hashString,
  noRaycast,
  seededRandom,
} from "$lib/objects/fx";
import {
  canvasLogoTexture,
  createBadgeSphere,
  type LogoTextureFactory,
} from "$lib/objects/logo";

// --- Atom geometry -------------------------------------------------------

const NUCLEUS_RADIUS = 0.27;

const FOG_RADIUS = 0.55;

/** Electron orbits: ellipses rotated around Z, like the classic atom icon. */
export const ORBIT_A = 0.48;
export const ORBIT_B = 0.17;
const ORBIT_TILT_X = 0.35; // radians, gives the orbits some depth
const ORBIT_SEGMENTS = 48;
export const ORBIT_COUNT = 3;

const ELECTRON_SIZE = 0.24;
const PULSE_SIZE = 0.42;

// --- Animation -----------------------------------------------------------

const ELECTRON_SPEED_MIN = 1.4; // rad/s
const ELECTRON_SPEED_MAX = 2.6;
const HOVER_ELECTRON_BOOST = 2; // extra speed multiplier when hovered
/** The nucleus only sways (so a logo stays readable): amplitude, speed. */
const NUCLEUS_SWAY = 0.28; // radians
const NUCLEUS_SWAY_SPEED = 0.7; // rad/s
const BREATH_PERIOD = 2.6; // seconds (full in/out cycle)

const FOG_BASE = 0.06;
const FOG_BREATH = 0.02;
const FOG_HOVER_BOOST = 0.08;
const HOVER_SPEED = 12; // higher = snappier

/** Transform of each orbit ellipse (shared by every atom). */
export const ORBIT_MATRICES: readonly THREE.Matrix4[] = Array.from(
  { length: ORBIT_COUNT },
  (_, i) =>
    new THREE.Matrix4()
      .makeRotationZ((i * Math.PI) / ORBIT_COUNT)
      .multiply(new THREE.Matrix4().makeRotationX(ORBIT_TILT_X)),
);

/** Point on orbit `i` at angle `theta`, in the atom's local space. */
export function orbitPoint(
  i: number,
  theta: number,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  return target
    .set(ORBIT_A * Math.cos(theta), ORBIT_B * Math.sin(theta), 0)
    .applyMatrix4(ORBIT_MATRICES[i]);
}

/**
 * Geometries, materials and textures shared by every neuron (and by the
 * connection pulses) built with the same colours. One instance per scene
 * build; dispose it with the scene.
 */
export class NeuronResources {
  readonly nucleusGeometry: THREE.BufferGeometry;
  readonly fogGeometry = new THREE.SphereGeometry(FOG_RADIUS, 20, 20);
  readonly orbitGeometry: THREE.BufferGeometry;
  readonly glowTexture = createGlowTexture();

  /** Plain nucleus, used when a neuron has no image (or it fails to load). */
  readonly nucleusMaterial: THREE.MeshStandardMaterial;
  readonly orbitMaterial: THREE.LineBasicMaterial;
  readonly electronMaterial: THREE.PointsMaterial;
  readonly pulseMaterial: THREE.PointsMaterial;
  readonly fogMaterial: THREE.MeshBasicMaterial;

  /** Colour of the electric pulses travelling along connections. */
  readonly pulseColor: THREE.Color;

  /** One material (and texture) per image URL, shared by its neurons. */
  private readonly logoMaterials = new Map<
    string,
    THREE.MeshStandardMaterial
  >();
  private readonly logoTexture: LogoTextureFactory;
  private readonly outColor: THREE.Color;

  constructor(
    outColor: ColorValue,
    inColor: ColorValue,
    fogColor: ColorValue,
    pulseColor: ColorValue = DEFAULTS.pulseColor,
    logoTexture: LogoTextureFactory = canvasLogoTexture,
  ) {
    const out = new THREE.Color(outColor);
    const inner = new THREE.Color(inColor);
    this.outColor = out;
    this.pulseColor = new THREE.Color(pulseColor);
    this.logoTexture = logoTexture;

    this.nucleusGeometry = createBadgeSphere(NUCLEUS_RADIUS);
    this.orbitGeometry = buildOrbits();

    this.nucleusMaterial = new THREE.MeshStandardMaterial({
      color: out,
      metalness: 0.4,
      roughness: 0.3,
      emissive: out,
      emissiveIntensity: 0.45,
    });

    this.orbitMaterial = new THREE.LineBasicMaterial({
      color: inner,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.electronMaterial = new THREE.PointsMaterial({
      color: inner,
      map: this.glowTexture,
      size: ELECTRON_SIZE,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // RGBA vertex colours: the alpha channel is each point's intensity, so a
    // pulse point that is "off" (alpha 0) draws nothing at all.
    this.pulseMaterial = new THREE.PointsMaterial({
      vertexColors: true,
      map: this.glowTexture,
      size: PULSE_SIZE,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Template only: each neuron clones it because its opacity is animated.
    this.fogMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(fogColor),
      transparent: true,
      opacity: FOG_BASE,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
  }

  /**
   * Nucleus material for an image URL: the image on a light badge. Cached
   * per URL. Falls back to the plain nucleus look if the image can't load.
   */
  nucleusMaterialFor(url: string | undefined): THREE.MeshStandardMaterial {
    const key = url?.trim();
    if (!key) return this.nucleusMaterial;

    const cached = this.logoMaterials.get(key);
    if (cached) return cached;

    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.05,
      roughness: 0.55,
      emissive: 0xffffff,
      emissiveIntensity: 0.18,
    });
    const texture = this.logoTexture(key, () => {
      // Broken image: look like a plain nucleus instead.
      material.map = null;
      material.emissiveMap = null;
      material.color.copy(this.outColor);
      material.emissive.copy(this.outColor);
      material.emissiveIntensity = 0.45;
      material.needsUpdate = true;
    });
    if (!texture) return this.nucleusMaterial;

    material.map = texture;
    material.emissiveMap = texture;
    this.logoMaterials.set(key, material);
    return material;
  }

  dispose(): void {
    for (const m of this.logoMaterials.values()) {
      m.map?.dispose();
      m.dispose();
    }
    this.logoMaterials.clear();
    this.nucleusGeometry.dispose();
    this.fogGeometry.dispose();
    this.orbitGeometry.dispose();
    this.glowTexture.dispose();
    this.nucleusMaterial.dispose();
    this.orbitMaterial.dispose();
    this.electronMaterial.dispose();
    this.pulseMaterial.dispose();
    this.fogMaterial.dispose();
  }
}

/** All orbit ellipses as line segments in one geometry. */
function buildOrbits(): THREE.BufferGeometry {
  const positions = new Float32Array(ORBIT_COUNT * ORBIT_SEGMENTS * 6);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let o = 0;
  for (let i = 0; i < ORBIT_COUNT; i++) {
    for (let s = 0; s < ORBIT_SEGMENTS; s++) {
      orbitPoint(i, (s / ORBIT_SEGMENTS) * Math.PI * 2, a);
      orbitPoint(i, ((s + 1) / ORBIT_SEGMENTS) * Math.PI * 2, b);
      positions.set([a.x, a.y, a.z, b.x, b.y, b.z], o);
      o += 6;
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.computeBoundingSphere();
  return geom;
}

const scratch = new THREE.Vector3();

/**
 * A neuron drawn as an atom: a nucleus (optionally showing an image, such as
 * a logo), three electron orbits and a soft glow. Every atom gets its own
 * phases and speeds (seeded) so they never move in sync.
 */
export class Neuron extends Hoverable {
  declare userData: NeuronNode;

  /** Group holding the orbits and electrons (randomly rotated per atom). */
  readonly shell = new THREE.Group();

  private readonly nucleus: THREE.Mesh;
  private readonly fogMaterial: THREE.MeshBasicMaterial;
  private readonly electrons: THREE.Points;
  private readonly electronPositions: Float32Array;

  private readonly angles: number[];
  private readonly speeds: number[];
  private readonly swayPhase: number;
  private readonly breathOffset: number;
  /** Current sway (radians), applied on top of facing the camera. */
  private swayY = 0;
  private swayX = 0;

  private hoverTarget = 0;
  private hoverAmount = 0;

  /**
   * @param seed Seed for this atom's randomness. Pass something unique per
   *   neuron (ids repeat across layers); defaults to a hash of the id.
   * @param image Image URL for the nucleus; defaults to `node.image`.
   */
  constructor(
    node: NeuronNode,
    resources: NeuronResources,
    private readonly reducedMotion = false,
    seed = hashString(node.id),
    image = node.image,
  ) {
    super(null);

    this.name = node.id;
    this.userData = node;

    const rand = seededRandom(seed);

    // Nucleus: a single sphere whose front (+Z, where an image is drawn)
    // turns to face whichever camera renders it, so a logo always reads.
    this.nucleus = new THREE.Mesh(
      resources.nucleusGeometry,
      resources.nucleusMaterialFor(image),
    );
    this.nucleus.onBeforeRender = (_r, _s, camera) => {
      this.faceCamera(camera);
    };
    this.add(this.nucleus);

    // Glow; it is the largest mesh, so it also acts as the hitbox.
    this.fogMaterial = resources.fogMaterial.clone();
    this.add(new THREE.Mesh(resources.fogGeometry, this.fogMaterial));

    // Orbits + electrons, rotated a bit differently on every atom.
    this.shell.rotation.z = rand() * Math.PI;
    const orbits = new THREE.LineSegments(
      resources.orbitGeometry,
      resources.orbitMaterial,
    );
    noRaycast(orbits);
    this.shell.add(orbits);

    this.angles = Array.from({ length: ORBIT_COUNT }, () => rand() * 6.28);
    this.speeds = Array.from({ length: ORBIT_COUNT }, () => {
      const speed =
        ELECTRON_SPEED_MIN + rand() * (ELECTRON_SPEED_MAX - ELECTRON_SPEED_MIN);
      return rand() < 0.5 ? -speed : speed;
    });

    this.electronPositions = new Float32Array(ORBIT_COUNT * 3);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      "position",
      new THREE.BufferAttribute(this.electronPositions, 3),
    );
    geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), ORBIT_A + 0.1);
    this.electrons = new THREE.Points(geom, resources.electronMaterial);
    noRaycast(this.electrons);
    this.shell.add(this.electrons);
    this.add(this.shell);

    this.swayPhase = rand() * Math.PI * 2;
    this.breathOffset = rand() * BREATH_PERIOD;

    this.placeElectrons();
  }

  getUserData(): NeuronNode {
    return this.userData;
  }

  /** Current electron positions, in the shell's local space. */
  getElectronPositions(): Float32Array {
    return this.electronPositions;
  }

  override onHoverIn(): void {
    this.hoverTarget = 1;
  }

  override onHoverOut(): void {
    this.hoverTarget = 0;
  }

  tick(time: number, delta: number): void {
    // Exponential smoothing towards the hover target.
    const k = 1 - Math.exp(-HOVER_SPEED * delta);
    this.hoverAmount += (this.hoverTarget - this.hoverAmount) * k;

    let breath = 0;
    if (!this.reducedMotion) {
      const boost = 1 + HOVER_ELECTRON_BOOST * this.hoverAmount;
      for (let i = 0; i < ORBIT_COUNT; i++) {
        this.angles[i] += this.speeds[i] * boost * delta;
      }
      this.placeElectrons();

      // Gentle sway only, so a logo on the nucleus stays readable.
      const sway = time * NUCLEUS_SWAY_SPEED + this.swayPhase;
      this.swayY = NUCLEUS_SWAY * Math.sin(sway);
      this.swayX = NUCLEUS_SWAY * 0.35 * Math.sin(sway * 0.8 + 1);

      const phase = ((time + this.breathOffset) / BREATH_PERIOD) * Math.PI * 2;
      breath = (1 - Math.cos(phase)) / 2;
    }

    this.fogMaterial.opacity =
      FOG_BASE + FOG_BREATH * breath + FOG_HOVER_BOOST * this.hoverAmount;
  }

  override dispose(): void {
    super.dispose();
    this.fogMaterial.dispose();
    this.electrons.geometry.dispose();
  }

  /** Points the nucleus' front at the camera, plus the current sway. */
  faceCamera(camera: THREE.Camera): void {
    camera.getWorldPosition(scratch);
    this.nucleus.lookAt(scratch);
    this.nucleus.rotateY(this.swayY);
    this.nucleus.rotateX(this.swayX);
    this.nucleus.updateMatrixWorld();
  }

  /** The nucleus mesh (single sphere). */
  getNucleus(): THREE.Mesh {
    return this.nucleus;
  }

  private placeElectrons(): void {
    const v = scratch;
    for (let i = 0; i < ORBIT_COUNT; i++) {
      orbitPoint(i, this.angles[i], v);
      this.electronPositions[i * 3] = v.x;
      this.electronPositions[i * 3 + 1] = v.y;
      this.electronPositions[i * 3 + 2] = v.z;
    }
    this.electrons.geometry.getAttribute("position").needsUpdate = true;
  }
}
