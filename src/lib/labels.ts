import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import type { CameraMode } from "$lib/types";
import type { Focusable } from "$lib/interaction-manager";
import { Model } from "$lib/objects/model";
import { Layer } from "$lib/objects/layer";
import { Neuron } from "$lib/objects/neuron";

type Kind = "model" | "layer" | "neuron";

const BASE_STYLE = [
  "color:#fff",
  "font:500 12px/1.2 system-ui,sans-serif",
  "padding:2px 6px",
  "border-radius:4px",
  "background:rgba(0,0,0,.45)",
  "white-space:nowrap",
  "pointer-events:none",
  "user-select:none",
].join(";");

/**
 * Text labels for every node, shown only for the nodes relevant to the
 * current view. Style them via the `.nn3d-label` / `.nn3d-label--<kind>`
 * classes (inline defaults can be overridden with `!important`).
 */
export class LabelSet {
  private readonly labels = new Map<Focusable, CSS2DObject>();

  constructor(private readonly models: readonly Model[]) {
    for (const model of models) {
      this.attach(model, "model");
      for (const layer of model.nnLayers) {
        this.attach(layer, "layer");
        for (const neuron of layer.nnNeurons) this.attach(neuron, "neuron");
      }
    }
  }

  /** Show only the labels relevant to `mode` / `focused`. */
  update(mode: CameraMode, focused: Focusable | null): void {
    let visible: readonly Focusable[];
    if (mode === "overview" || !focused) visible = this.models;
    else if (focused instanceof Model) visible = focused.nnLayers;
    else if (focused instanceof Layer) visible = focused.nnNeurons;
    else if (focused instanceof Neuron) {
      visible = (focused.parent as Layer).nnNeurons;
    } else visible = [];

    const set = new Set(visible);
    for (const [node, label] of this.labels) label.visible = set.has(node);
  }

  dispose(): void {
    for (const label of this.labels.values()) {
      label.removeFromParent();
      label.element.remove();
    }
    this.labels.clear();
  }

  private attach(node: Focusable, kind: Kind): void {
    const el = document.createElement("div");
    el.className = `nn3d-label nn3d-label--${kind}`;
    el.style.cssText = BASE_STYLE;
    el.textContent = node.userData.label;

    const label = new CSS2DObject(el);
    label.name = `${node.name}:label`;
    label.visible = false;

    // Position relative to the node's own (local) bounds.
    const box = localBox(node);
    if (kind === "model") {
      label.position.set(box.getCenter(new THREE.Vector3()).x, box.max.y, 0);
      label.center.set(0.5, 1.2);
    } else if (kind === "layer") {
      label.position.set(box.min.x, 0, 0);
      label.center.set(1.1, 0.5);
    } else {
      label.position.set(0, -0.6, 0);
      label.center.set(0.5, 0);
    }

    node.add(label);
    this.labels.set(node, label);
  }
}

function localBox(node: THREE.Object3D): THREE.Box3 {
  node.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(node);
  if (box.isEmpty()) {
    return new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
  }
  const inverse = node.matrixWorld.clone().invert();
  return box.applyMatrix4(inverse);
}
