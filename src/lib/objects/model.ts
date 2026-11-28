import * as THREE from "three";
import type { ColorValue, ModelNode } from "$lib/types";
import { Layer } from "$lib/objects/layer";
import type { Neuron, NeuronResources } from "$lib/objects/neuron";
import { Hoverable } from "$lib/objects/hoverable";
import { hashString, noRaycast, seededRandom } from "$lib/objects/fx";

// Electric pulses travelling along the connections. Each connection fires on
// its own schedule (seeded per model), so they never all fire at once.
const PULSE_SPEED_MIN = 2.5; // world units / second
const PULSE_SPEED_MAX = 5.5;
const PULSE_GAP_MIN = 0.8; // idle seconds between two pulses on a connection
const PULSE_GAP_MAX = 5.5;
/** Points per pulse: a bright head followed by a fading tail. */
export const PULSE_TRAIL = 7;
const PULSE_TRAIL_STEP = 0.028; // fraction of the connection between points
const PULSE_HEAD_WHITE = 0.6; // how much the head of a pulse turns white
const PULSE_JITTER = 0.05; // sideways "electric" wobble, world units
const LINE_GLOW = 0.55; // how much a connection lights up while in use

export interface ModelOptions {
  neuronSpacing: number;
  layerSpacing: number;
  lineColor: ColorValue;
  highlightColor: ColorValue;
  resources: NeuronResources;
  reducedMotion?: boolean;
}

type Lines = THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;

/** Per-connection pulse schedule and the buffers it animates. */
interface PulseState {
  points: THREE.Points;
  positions: Float32Array;
  colors: Float32Array;
  /** Segment endpoints: [ax, ay, az, bx, by, bz] per connection. */
  ends: Float32Array;
  travel: Float32Array;
  cycle: Float32Array;
  offset: Float32Array;
}

export class Model extends Hoverable {
  declare userData: ModelNode;

  readonly nnLayers: Layer[] = [];
  readonly nnNeurons: Neuron[] = [];
  readonly lines: Lines | null = null;
  /** Electric pulses on the connections (null with reduced motion). */
  readonly pulses: THREE.Points | null = null;

  private readonly baseLineColor: THREE.Color;
  private readonly pulseColor: THREE.Color;
  private readonly reducedMotion: boolean;
  private readonly pulseState: PulseState | null = null;

  constructor(node: ModelNode, opts: ModelOptions) {
    super(opts.highlightColor);

    this.name = node.id;
    this.userData = node;
    this.reducedMotion = opts.reducedMotion ?? false;

    const layerNodes = node.layers ?? [];
    const maxNeurons = Math.max(
      1,
      ...layerNodes.map((l) => l.neurons.length),
    );

    for (const ln of layerNodes) {
      const layer = new Layer(ln, {
        maxNeurons,
        neuronSpacing: opts.neuronSpacing,
        highlightColor: opts.highlightColor,
        resources: opts.resources,
        reducedMotion: this.reducedMotion,
      });
      this.nnLayers.push(layer);
      this.nnNeurons.push(...layer.nnNeurons);
      this.add(layer);
    }

    this.layoutLayers(opts.layerSpacing);

    this.baseLineColor = new THREE.Color(opts.lineColor);
    this.pulseColor = opts.resources.pulseColor;

    if (this.nnLayers.length >= 2) {
      this.lines = this.buildConnections();
      this.add(this.lines);

      if (!this.reducedMotion) {
        this.pulseState = this.buildPulses(this.lines, opts.resources);
        this.pulses = this.pulseState.points;
        this.add(this.pulses);
      }
    }

    this.fitHighlightToContent();
  }

  getUserData(): ModelNode {
    return this.userData;
  }

  findLayer(id: string): Layer | undefined {
    return this.nnLayers.find((l) => l.name === id);
  }

  tick(time: number, delta: number): void {
    for (const l of this.nnLayers) l.tick(time, delta);

    if (this.lines && this.pulseState) {
      this.animatePulses(time, this.lines, this.pulseState);
    }
  }

  override dispose(): void {
    super.dispose();
    for (const l of this.nnLayers) l.dispose();
    if (this.lines) {
      this.lines.geometry.dispose();
      this.lines.material.dispose();
    }
    // The pulse material is shared (NeuronResources); the geometry is ours.
    this.pulses?.geometry.dispose();
  }

  private layoutLayers(spacing: number): void {
    const n = this.nnLayers.length;
    const topY = ((n - 1) * spacing) / 2;
    this.nnLayers.forEach((layer, i) => {
      layer.position.set(0, topY - i * spacing, 0);
    });
  }

  /** All-to-all segments between consecutive layers, in model space. */
  private buildConnections(): Lines {
    const layers = this.nnLayers;

    let segments = 0;
    for (let i = 0; i < layers.length - 1; i++) {
      segments +=
        layers[i].nnNeurons.length * layers[i + 1].nnNeurons.length;
    }

    const positions = new Float32Array(segments * 6);
    let offset = 0;

    for (let i = 0; i < layers.length - 1; i++) {
      const a = layers[i];
      const b = layers[i + 1];
      for (const na of a.nnNeurons) {
        for (const nb of b.nnNeurons) {
          positions[offset++] = a.position.x + na.position.x;
          positions[offset++] = a.position.y + na.position.y;
          positions[offset++] = a.position.z + na.position.z;
          positions[offset++] = b.position.x + nb.position.x;
          positions[offset++] = b.position.y + nb.position.y;
          positions[offset++] = b.position.z + nb.position.z;
        }
      }
    }

    // Per-vertex colours so each connection can light up on its own.
    const colors = new Float32Array(segments * 6);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = this.baseLineColor.r;
      colors[i + 1] = this.baseLineColor.g;
      colors[i + 2] = this.baseLineColor.b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geom.computeBoundingSphere();

    const lines = new THREE.LineSegments(
      geom,
      new THREE.LineBasicMaterial({
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        vertexColors: true,
      }),
    );
    lines.name = `${this.name}:connections`;
    // Lines must not steal clicks from layers/neurons.
    noRaycast(lines);
    return lines;
  }

  /** One pulse per connection, each with its own speed, pause and phase. */
  private buildPulses(lines: Lines, resources: NeuronResources): PulseState {
    const ends = lines.geometry.getAttribute("position").array as Float32Array;
    const segments = ends.length / 6;
    const rand = seededRandom(hashString(`${this.name}:pulses`));

    const travel = new Float32Array(segments);
    const cycle = new Float32Array(segments);
    const offset = new Float32Array(segments);
    for (let s = 0; s < segments; s++) {
      const o = s * 6;
      const length = Math.hypot(
        ends[o + 3] - ends[o],
        ends[o + 4] - ends[o + 1],
        ends[o + 5] - ends[o + 2],
      );
      const speed =
        PULSE_SPEED_MIN + rand() * (PULSE_SPEED_MAX - PULSE_SPEED_MIN);
      travel[s] = Math.max(0.2, length / speed);
      cycle[s] =
        travel[s] + PULSE_GAP_MIN + rand() * (PULSE_GAP_MAX - PULSE_GAP_MIN);
      offset[s] = rand() * cycle[s];
    }

    const positions = new Float32Array(segments * PULSE_TRAIL * 3);
    // RGBA: alpha is the point's intensity (0 = off).
    const colors = new Float32Array(segments * PULSE_TRAIL * 4);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 4));

    const points = new THREE.Points(geom, resources.pulseMaterial);
    points.name = `${this.name}:pulses`;
    points.frustumCulled = false; // positions change every frame
    points.renderOrder = 1;
    noRaycast(points);

    return { points, positions, colors, ends, travel, cycle, offset };
  }

  private animatePulses(time: number, lines: Lines, st: PulseState): void {
    const lineColors = lines.geometry.getAttribute("color")
      .array as Float32Array;
    const base = this.baseLineColor;
    const glow = this.pulseColor;
    const segments = st.travel.length;

    for (let s = 0; s < segments; s++) {
      const t = (time + st.offset[s]) % st.cycle[s];
      const active = t < st.travel[s];
      const p = active ? t / st.travel[s] : 0;
      // Connection lights up while the pulse runs along it.
      const lit = active ? Math.sin(Math.PI * p) * LINE_GLOW : 0;

      const lc = s * 6;
      for (let v = 0; v < 2; v++) {
        lineColors[lc + v * 3] = base.r + glow.r * lit;
        lineColors[lc + v * 3 + 1] = base.g + glow.g * lit;
        lineColors[lc + v * 3 + 2] = base.b + glow.b * lit;
      }

      const o = s * 6;
      const ax = st.ends[o];
      const ay = st.ends[o + 1];
      const az = st.ends[o + 2];
      const dx = st.ends[o + 3] - ax;
      const dy = st.ends[o + 4] - ay;
      const dz = st.ends[o + 5] - az;
      // Sideways direction (in the XY plane) for the electric wobble.
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      // Fast flicker, different on every connection.
      const flicker = 0.7 + 0.3 * Math.sin(time * 41 + s * 7.3);

      for (let k = 0; k < PULSE_TRAIL; k++) {
        const i = (s * PULSE_TRAIL + k) * 3;
        const c = (s * PULSE_TRAIL + k) * 4;
        const q = p - k * PULSE_TRAIL_STEP;
        if (!active || q < 0) {
          st.colors[c + 3] = 0;
          continue;
        }
        const wobble = PULSE_JITTER * Math.sin(time * 57 + s * 3.1 + k * 1.9);
        st.positions[i] = ax + dx * q + nx * wobble;
        st.positions[i + 1] = ay + dy * q + ny * wobble;
        st.positions[i + 2] = az + dz * q;

        // Head is brightest; fade in/out at the ends of the connection.
        const tail = Math.pow(1 - k / PULSE_TRAIL, 1.6);
        const edge = Math.min(1, q / 0.08, (1 - q) / 0.08);
        const intensity = tail * edge * flicker;
        // The head burns whiter than the tail.
        const white = k === 0 ? PULSE_HEAD_WHITE : 0;
        st.colors[c] = glow.r + (1 - glow.r) * white;
        st.colors[c + 1] = glow.g + (1 - glow.g) * white;
        st.colors[c + 2] = glow.b + (1 - glow.b) * white;
        st.colors[c + 3] = intensity;
      }
    }

    lines.geometry.getAttribute("color").needsUpdate = true;
    const g = st.points.geometry;
    g.getAttribute("position").needsUpdate = true;
    g.getAttribute("color").needsUpdate = true;
  }
}
