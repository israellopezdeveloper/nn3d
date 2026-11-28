import type { Color } from "three";

/** Any value accepted by `THREE.Color` (hex number, CSS string or Color). */
export type ColorValue = Color | number | string;

export type CameraMode =
  | "overview"
  | "modelFocus"
  | "layerFocus"
  | "neuronFocus";

export interface NeuronNode {
  id: string;
  label: string;
  /**
   * Image (URL) shown on the atom's nucleus, e.g. a logo. Defaults to the
   * parent layer's `image`. Cross-origin URLs must send CORS headers.
   */
  image?: string;
}

export interface LayerNode {
  id: string;
  label: string;
  neurons: NeuronNode[];
  /** Image (URL) shown on the nucleus of every neuron without its own. */
  image?: string;
}

export interface ModelNode {
  id: string;
  label: string;
  layers?: LayerNode[];
}

/** Payload passed to `onHover` describing what is under the pointer. */
export type HoverInfo =
  | { kind: "model"; model: ModelNode }
  | { kind: "layer"; modelId: string; layer: LayerNode }
  | {
      kind: "neuron";
      modelId: string;
      layerId: string;
      neuron: NeuronNode;
    };

export interface Nn3dCallbacks {
  onNothingSelect?: () => void;
  onModelSelect?: (info: ModelNode) => void;
  onLayerSelect?: (modelId: string, info: LayerNode) => void;
  onNeuronSelect?: (modelId: string, layerId: string, info: NeuronNode) => void;
  /** Called with the hovered node, or `null` when the pointer leaves it. */
  onHover?: (info: HoverInfo | null) => void;
}

export interface Nn3dVisualOptions {
  /** URL of an image drawn on a plane behind the networks. */
  background?: string;

  /** Colour of the nucleus of atoms without an `image`. */
  neuronOutColor?: ColorValue;
  /** Colour of the electron orbits and electrons. */
  neuronInColor?: ColorValue;
  /** Colour of the translucent halo around each atom. */
  neuronFogColor?: ColorValue;
  /** Colour of the connections between layers. */
  lineColor?: ColorValue;
  /** Colour of the electric pulses travelling along the connections. */
  pulseColor?: ColorValue;
  /** Colour of the box shown when hovering a model or a layer. */
  highlightColor?: ColorValue;

  /** Horizontal distance between neurons of the same layer. */
  neuronSpacing?: number;
  /** Vertical distance between layers. */
  layerSpacing?: number;
  /** Gap between models in the overview. */
  modelGap?: number;

  /** Render text labels for the nodes relevant to the current view. */
  showLabels?: boolean;
  /**
   * Disable idle animations. Defaults to the user's
   * `prefers-reduced-motion` setting.
   */
  reducedMotion?: boolean;
  /** Accessible description of the canvas. */
  ariaLabel?: string;
}

export type Nn3dProps = Nn3dVisualOptions &
  Nn3dCallbacks & {
    models: ModelNode[];
  };

/** Methods exposed by a mounted `<Nn3d>` (via `bind:this`). */
export interface Nn3dInstance {
  /**
   * Navigate to a model, layer or neuron by id; no arguments returns to the
   * overview. Returns `false` if an id was not found.
   */
  goto(
    model?: string | null,
    layer?: string | null,
    neuron?: string | null,
  ): boolean;
  /** Go one level up (neuron → layer → model → overview). */
  back(): void;
  /** Current camera mode. */
  getMode(): CameraMode;
}

/** @deprecated Use `Nn3dProps`. Kept for backwards compatibility. */
export type NN3DInterface = Nn3dProps;

export const DEFAULTS = {
  neuronOutColor: 0x0033ff,
  neuronInColor: 0x66ccff,
  neuronFogColor: 0x0088ff,
  lineColor: 0x6ae3ff,
  pulseColor: 0x9fefff,
  highlightColor: 0x00aaff,
  neuronSpacing: 1.8,
  layerSpacing: 2.5,
  modelGap: 10,
  showLabels: false,
  ariaLabel: "Interactive 3D neural network visualization",
} as const satisfies Required<
  Omit<Nn3dVisualOptions, "background" | "reducedMotion">
>;

/** Visual options with every default applied. */
export type ResolvedOptions = Required<
  Omit<Nn3dVisualOptions, "background" | "reducedMotion">
> & { background?: string; reducedMotion: boolean };

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function resolveOptions(opts: Nn3dVisualOptions): ResolvedOptions {
  return {
    background: opts.background,
    neuronOutColor: opts.neuronOutColor ?? DEFAULTS.neuronOutColor,
    neuronInColor: opts.neuronInColor ?? DEFAULTS.neuronInColor,
    neuronFogColor: opts.neuronFogColor ?? DEFAULTS.neuronFogColor,
    lineColor: opts.lineColor ?? DEFAULTS.lineColor,
    pulseColor: opts.pulseColor ?? DEFAULTS.pulseColor,
    highlightColor: opts.highlightColor ?? DEFAULTS.highlightColor,
    neuronSpacing: opts.neuronSpacing ?? DEFAULTS.neuronSpacing,
    layerSpacing: opts.layerSpacing ?? DEFAULTS.layerSpacing,
    modelGap: opts.modelGap ?? DEFAULTS.modelGap,
    showLabels: opts.showLabels ?? DEFAULTS.showLabels,
    reducedMotion: opts.reducedMotion ?? prefersReducedMotion(),
    ariaLabel: opts.ariaLabel ?? DEFAULTS.ariaLabel,
  };
}
