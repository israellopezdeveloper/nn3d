import * as THREE from "three";
import type { ColorValue, ModelNode } from "$lib/types";
import { Layer } from "$lib/objects/layer";
import type { Neuron, NeuronResources } from "$lib/objects/neuron";
import { Hoverable } from "$lib/objects/hoverable";

const PULSE_PERIOD = 2.2; // seconds (full cycle)
const PULSE_TO_WHITE = 0.15; // 0..1, how much the pulse brightens
const PULSE_CLAMP_MIN = 0.12;
const PULSE_CLAMP_MAX = 0.7;

export interface ModelOptions {
  neuronSpacing: number;
  layerSpacing: number;
  lineColor: ColorValue;
  highlightColor: ColorValue;
  resources: NeuronResources;
  reducedMotion?: boolean;
}

type Lines = THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;

export class Model extends Hoverable {
  declare userData: ModelNode;

  readonly nnLayers: Layer[] = [];
  readonly nnNeurons: Neuron[] = [];
  readonly lines: Lines | null = null;

  private readonly baseLineColor: THREE.Color;
  private readonly pulseLineColor: THREE.Color;
  private readonly reducedMotion: boolean;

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
    this.pulseLineColor = pulseTarget(this.baseLineColor);

    if (this.nnLayers.length >= 2) {
      this.lines = this.buildConnections();
      this.add(this.lines);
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

    if (this.lines && !this.reducedMotion) {
      const p = (1 - Math.cos((time / PULSE_PERIOD) * Math.PI * 2)) / 2;
      this.lines.material.color
        .copy(this.baseLineColor)
        .lerp(this.pulseLineColor, p);
    }
  }

  override dispose(): void {
    super.dispose();
    for (const l of this.nnLayers) l.dispose();
    if (this.lines) {
      this.lines.geometry.dispose();
      this.lines.material.dispose();
    }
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

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.computeBoundingSphere();

    const lines = new THREE.LineSegments(
      geom,
      new THREE.LineBasicMaterial({
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        color: this.baseLineColor.clone(),
      }),
    );
    lines.name = `${this.name}:connections`;
    // Lines must not steal clicks from layers/neurons.
    lines.raycast = () => undefined;
    return lines;
  }
}

/** Base colour nudged towards white and clamped to a pleasant range. */
function pulseTarget(base: THREE.Color): THREE.Color {
  const c = base.clone().lerp(new THREE.Color(1, 1, 1), PULSE_TO_WHITE);
  const clamp = (v: number): number =>
    Math.min(PULSE_CLAMP_MAX, Math.max(PULSE_CLAMP_MIN, v));
  return new THREE.Color(clamp(c.r), clamp(c.g), clamp(c.b));
}
