import * as THREE from "three";
import type { CameraRig } from "$lib/camera-rig";
import { Model } from "$lib/objects/model";
import { Layer } from "$lib/objects/layer";
import { Neuron } from "$lib/objects/neuron";
import type { CameraMode, HoverInfo, Nn3dCallbacks } from "$lib/types";

export type Focusable = Model | Layer | Neuron;

/** The subset of `CameraRig` the interaction manager relies on. */
export type InteractionRig = Pick<
  CameraRig,
  "camera" | "focus" | "focusOverview"
>;

export interface InteractionConfig {
  rig: InteractionRig;
  element: HTMLElement;
  models: Model[];
  /** Read on every event, so callbacks can change after construction. */
  callbacks: () => Nn3dCallbacks;
  /** Notified after every mode/focus change (used for labels). */
  onFocusChange?: (mode: CameraMode, focused: Focusable | null) => void;
}

/** Max pointer travel (px) between down and up to count as a click. */
const CLICK_TOLERANCE = 5;

export class InteractionManager {
  private readonly rig: InteractionRig;
  private readonly element: HTMLElement;
  private readonly callbacks: () => Nn3dCallbacks;
  private readonly onFocusChange?: InteractionConfig["onFocusChange"];

  private models: Model[];

  private mode: CameraMode = "overview";
  private focused: Focusable | null = null;
  private hovered: Focusable | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private downAt: { x: number; y: number } | null = null;

  constructor(config: InteractionConfig) {
    this.rig = config.rig;
    this.element = config.element;
    this.models = config.models;
    this.callbacks = config.callbacks;
    this.onFocusChange = config.onFocusChange;

    this.element.addEventListener("pointermove", this.handlePointerMove);
    this.element.addEventListener("pointerdown", this.handlePointerDown);
    this.element.addEventListener("pointerup", this.handlePointerUp);
    this.element.addEventListener("pointerleave", this.handlePointerLeave);
    this.element.addEventListener("keydown", this.handleKeyDown);
  }

  // ----------------------------------------------------------------- state

  getCurrentMode(): CameraMode {
    return this.mode;
  }

  getFocused(): Focusable | null {
    return this.focused;
  }

  /** Replace the models (after a rebuild). Resets to overview silently. */
  setModels(models: Model[]): void {
    this.setHovered(null);
    this.models = models;
    this.setMode("overview", null);
  }

  /** Re-frame the current focus (e.g. after a resize). */
  refocus(): void {
    if (this.focused) this.rig.focus(this.focused, this.mode);
    else this.rig.focusOverview();
  }

  // ------------------------------------------------------------- selection

  selectNothing(): void {
    this.setMode("overview", null);
    this.rig.focusOverview();
    this.callbacks().onNothingSelect?.();
  }

  selectModel(model: Model): void {
    this.setMode("modelFocus", model);
    this.rig.focus(model, "modelFocus");
    this.callbacks().onModelSelect?.(model.getUserData());
  }

  selectLayer(layer: Layer): void {
    this.setMode("layerFocus", layer);
    this.rig.focus(layer, "layerFocus");
    this.callbacks().onLayerSelect?.(
      modelOf(layer).name,
      layer.getUserData(),
    );
  }

  selectNeuron(neuron: Neuron): void {
    const layer = layerOf(neuron);
    this.setMode("neuronFocus", neuron);
    this.rig.focus(neuron, "neuronFocus");
    this.callbacks().onNeuronSelect?.(
      modelOf(layer).name,
      layer.name,
      neuron.getUserData(),
    );
  }

  /**
   * Navigate by ids. Each id is looked up inside its parent, so the same
   * layer/neuron id may be reused in different models.
   * Returns `false` (and does nothing) if any id is not found.
   */
  goto(
    modelId: string | null = null,
    layerId: string | null = null,
    neuronId: string | null = null,
  ): boolean {
    if (!modelId) {
      this.selectNothing();
      return true;
    }

    const model = this.models.find((m) => m.name === modelId);
    if (!model) return false;
    if (!layerId) {
      this.selectModel(model);
      return true;
    }

    const layer = model.findLayer(layerId);
    if (!layer) return false;
    if (!neuronId) {
      this.selectLayer(layer);
      return true;
    }

    const neuron = layer.findNeuron(neuronId);
    if (!neuron) return false;
    this.selectNeuron(neuron);
    return true;
  }

  /** Go one level up the hierarchy. */
  back(): void {
    const f = this.focused;
    if (f instanceof Neuron) this.selectLayer(layerOf(f));
    else if (f instanceof Layer) this.selectModel(modelOf(f));
    else if (f instanceof Model) this.selectNothing();
  }

  // ------------------------------------------------------------- internals

  private setMode(mode: CameraMode, target: Focusable | null): void {
    this.setHovered(null);
    this.mode = mode;
    this.focused = mode === "overview" ? null : target;
    this.onFocusChange?.(this.mode, this.focused);
  }

  /** Candidates under the pointer for the current mode, nearest first. */
  private pick(): Focusable | null {
    this.raycaster.setFromCamera(this.pointer, this.rig.camera);
    const f = this.focused;

    if (f instanceof Model) return this.intersect(f.nnLayers);
    if (f instanceof Layer) return this.intersect(f.nnNeurons);
    if (f instanceof Neuron) {
      const layer = layerOf(f);
      // Neurons first: the layer's hitbox encloses them.
      return this.intersect(layer.nnNeurons) ?? this.intersect([layer]);
    }
    return this.intersect(this.models);
  }

  private intersect<T extends Focusable>(objects: readonly T[]): T | null {
    if (objects.length === 0) return null;
    const hits = this.raycaster.intersectObjects(objects as T[], true);
    const set = new Set<THREE.Object3D>(objects);
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (set.has(obj)) return obj as T;
        obj = obj.parent;
      }
    }
    return null;
  }

  private setHovered(next: Focusable | null): void {
    if (next === this.hovered) return;
    this.hovered?.onHoverOut();
    this.hovered = next;
    next?.onHoverIn();
    this.element.style.cursor = next ? "pointer" : "";
    this.callbacks().onHover?.(next ? hoverInfo(next) : null);
  }

  private updatePointer(e: PointerEvent): void {
    const rect = this.element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  private handleClick(): void {
    const hit = this.pick();
    if (!hit) this.selectNothing();
    else if (hit instanceof Model) this.selectModel(hit);
    else if (hit instanceof Layer) this.selectLayer(hit);
    else this.selectNeuron(hit);
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.updatePointer(e);
    this.setHovered(this.pick());
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.downAt = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const start = this.downAt;
    this.downAt = null;
    if (!start || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (moved > CLICK_TOLERANCE) return;

    this.updatePointer(e);
    this.handleClick();
  };

  private readonly handlePointerLeave = (): void => {
    this.downAt = null;
    this.setHovered(null);
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      if (this.mode === "overview") return;
      e.preventDefault();
      this.back();
    }
  };

  dispose(): void {
    this.element.removeEventListener("pointermove", this.handlePointerMove);
    this.element.removeEventListener("pointerdown", this.handlePointerDown);
    this.element.removeEventListener("pointerup", this.handlePointerUp);
    this.element.removeEventListener("pointerleave", this.handlePointerLeave);
    this.element.removeEventListener("keydown", this.handleKeyDown);
    this.hovered?.onHoverOut();
    this.hovered = null;
    this.element.style.cursor = "";
  }
}

function layerOf(neuron: Neuron): Layer {
  return neuron.parent as Layer;
}

function modelOf(layer: Layer): Model {
  return layer.parent as Model;
}

function hoverInfo(node: Focusable): HoverInfo {
  if (node instanceof Model) {
    return { kind: "model", model: node.getUserData() };
  }
  if (node instanceof Layer) {
    return {
      kind: "layer",
      modelId: modelOf(node).name,
      layer: node.getUserData(),
    };
  }
  const layer = layerOf(node);
  return {
    kind: "neuron",
    modelId: modelOf(layer).name,
    layerId: layer.name,
    neuron: node.getUserData(),
  };
}
