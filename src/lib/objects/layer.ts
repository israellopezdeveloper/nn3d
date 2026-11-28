import type { ColorValue, LayerNode } from "$lib/types";
import { Neuron, type NeuronResources } from "$lib/objects/neuron";
import { Hoverable } from "$lib/objects/hoverable";
import { hashString } from "$lib/objects/fx";

export interface LayerOptions {
  /** Neurons of the widest layer in the model, so all layers align. */
  maxNeurons: number;
  neuronSpacing: number;
  highlightColor: ColorValue;
  resources: NeuronResources;
  reducedMotion?: boolean;
}

export class Layer extends Hoverable {
  declare userData: LayerNode;

  readonly nnNeurons: Neuron[] = [];

  constructor(node: LayerNode, opts: LayerOptions) {
    super(opts.highlightColor);

    this.name = node.id;
    this.userData = node;

    for (const neuronNode of node.neurons) {
      // Neuron ids repeat across layers, so seed with layer + neuron id to
      // keep atoms in different layers out of sync.
      const neuron = new Neuron(
        neuronNode,
        opts.resources,
        opts.reducedMotion ?? false,
        hashString(`${node.id}/${neuronNode.id}`),
        neuronNode.image ?? node.image,
      );
      this.nnNeurons.push(neuron);
      this.add(neuron);
    }

    this.layoutNeurons(Math.max(1, opts.maxNeurons), opts.neuronSpacing);
    this.fitHighlightToContent();
  }

  getUserData(): LayerNode {
    return this.userData;
  }

  findNeuron(id: string): Neuron | undefined {
    return this.nnNeurons.find((n) => n.name === id);
  }

  tick(time: number, delta: number): void {
    for (const n of this.nnNeurons) n.tick(time, delta);
  }

  override dispose(): void {
    super.dispose();
    for (const n of this.nnNeurons) n.dispose();
  }

  /**
   * Neurons on a horizontal line, centred on X=0. The reserved width is
   * based on `maxNeurons` so that every layer of a model has the same box.
   */
  private layoutNeurons(maxNeurons: number, spacing: number): void {
    const count = this.nnNeurons.length;
    if (count === 0) return;

    const totalWidth = (maxNeurons - 1) * spacing;
    const usedWidth = (count - 1) * spacing;
    const startX = -totalWidth / 2 + (totalWidth - usedWidth) / 2;

    this.nnNeurons.forEach((neuron, i) => {
      neuron.position.set(startX + i * spacing, 0, 0);
    });
  }
}
