export { default as Nn3d } from "$lib/nn3d.svelte";

// Framework-agnostic core, for use without Svelte.
export { SceneManager, type SceneManagerConfig } from "$lib/scene-manager";

export { DEFAULTS } from "$lib/types";
export type {
  CameraMode,
  ColorValue,
  HoverInfo,
  LayerNode,
  ModelNode,
  NeuronNode,
  Nn3dCallbacks,
  Nn3dInstance,
  Nn3dProps,
  Nn3dVisualOptions,
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  NN3DInterface,
} from "$lib/types";
