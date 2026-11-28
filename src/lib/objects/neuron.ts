import * as THREE from "three";
import type { ColorValue, NeuronNode } from "$lib/types";
import { Hoverable } from "$lib/objects/hoverable";

const CORE_RADIUS = 0.35;
const FOG_RADIUS = 0.55;
const INNER_RADIUS = 0.08;

const ORBIT_RADIUS = 0.3;
const ORBIT_PERIOD = 6; // seconds
const BREATH_PERIOD = 2; // seconds (full in/out cycle)

const FOG_BASE = 0.06;
const FOG_BREATH = 0.02;
const FOG_HOVER_BOOST = 0.08;
const HOVER_SPEED = 12; // higher = snappier

/**
 * Geometries and materials shared by every neuron built with the same
 * colours. One instance per scene build; dispose it with the scene.
 */
export class NeuronResources {
  readonly coreGeometry = new THREE.SphereGeometry(CORE_RADIUS, 20, 20);
  readonly fogGeometry = new THREE.SphereGeometry(FOG_RADIUS, 20, 20);
  readonly innerGeometry = new THREE.SphereGeometry(INNER_RADIUS, 10, 10);

  readonly coreMaterial: THREE.MeshPhysicalMaterial;
  readonly innerMaterial: THREE.MeshPhysicalMaterial;
  readonly fogMaterial: THREE.MeshBasicMaterial;

  constructor(
    outColor: ColorValue,
    inColor: ColorValue,
    fogColor: ColorValue,
  ) {
    const out = new THREE.Color(outColor);
    const inner = new THREE.Color(inColor);

    this.coreMaterial = new THREE.MeshPhysicalMaterial({
      color: out,
      metalness: 0.85,
      roughness: 0.15,
      transparent: true,
      opacity: 0.7,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      emissive: out,
      emissiveIntensity: 1.5,
    });

    this.innerMaterial = new THREE.MeshPhysicalMaterial({
      color: inner,
      emissive: inner,
      emissiveIntensity: 2,
      metalness: 0.8,
      roughness: 0.3,
      transparent: true,
      opacity: 0.9,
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

  dispose(): void {
    this.coreGeometry.dispose();
    this.fogGeometry.dispose();
    this.innerGeometry.dispose();
    this.coreMaterial.dispose();
    this.innerMaterial.dispose();
    this.fogMaterial.dispose();
  }
}

export class Neuron extends Hoverable {
  declare userData: NeuronNode;

  private readonly inner: THREE.Mesh;
  private readonly fogMaterial: THREE.MeshBasicMaterial;

  private hoverTarget = 0;
  private hoverAmount = 0;

  constructor(
    node: NeuronNode,
    resources: NeuronResources,
    private readonly reducedMotion = false,
  ) {
    super(null);

    this.name = node.id;
    this.userData = node;

    this.add(new THREE.Mesh(resources.coreGeometry, resources.coreMaterial));

    this.fogMaterial = resources.fogMaterial.clone();
    this.add(new THREE.Mesh(resources.fogGeometry, this.fogMaterial));

    this.inner = new THREE.Mesh(
      resources.innerGeometry,
      resources.innerMaterial,
    );
    this.add(this.inner);
  }

  getUserData(): NeuronNode {
    return this.userData;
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
      const t = (time / ORBIT_PERIOD) * Math.PI * 2;
      this.inner.position.set(
        Math.cos(t * 2) * ORBIT_RADIUS,
        Math.sin(t * 3) * ORBIT_RADIUS,
        Math.sin(t * 4) * ORBIT_RADIUS,
      );
      breath = (1 - Math.cos((time / BREATH_PERIOD) * Math.PI * 2)) / 2;
    }

    this.fogMaterial.opacity =
      FOG_BASE + FOG_BREATH * breath + FOG_HOVER_BOOST * this.hoverAmount;
  }

  override dispose(): void {
    super.dispose();
    this.fogMaterial.dispose();
  }
}
