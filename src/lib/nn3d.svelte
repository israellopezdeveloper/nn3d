<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { SceneManager, type SceneManagerConfig } from "$lib/scene-manager";
  import type { CameraMode, Nn3dProps } from "$lib/types";

  type Props = Nn3dProps & {
    /** Extra classes for the wrapper element. */
    class?: string;
    /** Extra inline styles for the wrapper element. */
    style?: string;
  };

  let props: Props = $props();

  let container: HTMLDivElement;
  let manager: SceneManager | null = null;

  /** Everything that affects the scene. Reading it inside an effect tracks
   *  every prop, including deep changes to `models`. */
  function sceneOptions(): SceneManagerConfig {
    return {
      models: $state.snapshot<Nn3dProps["models"]>(props.models),
      background: props.background,
      neuronOutColor: props.neuronOutColor,
      neuronInColor: props.neuronInColor,
      neuronFogColor: props.neuronFogColor,
      lineColor: props.lineColor,
      pulseColor: props.pulseColor,
      highlightColor: props.highlightColor,
      neuronSpacing: props.neuronSpacing,
      layerSpacing: props.layerSpacing,
      modelGap: props.modelGap,
      showLabels: props.showLabels,
      reducedMotion: props.reducedMotion,
      ariaLabel: props.ariaLabel,
    };
  }

  onMount(() => {
    manager = new SceneManager(container, {
      ...untrack(sceneOptions),
      // Read lazily so the latest callback props are always used.
      callbacks: () => ({
        onNothingSelect: props.onNothingSelect,
        onModelSelect: props.onModelSelect,
        onLayerSelect: props.onLayerSelect,
        onNeuronSelect: props.onNeuronSelect,
        onHover: props.onHover,
      }),
    });

    return () => {
      manager?.dispose();
      manager = null;
    };
  });

  $effect(() => {
    const options = sceneOptions();
    untrack(() => manager?.update(options));
  });

  /**
   * Navigate to a model, layer or neuron by id. Call with no arguments to
   * return to the overview. Returns `false` if an id was not found.
   */
  export function goto(
    model: string | null = null,
    layer: string | null = null,
    neuron: string | null = null,
  ): boolean {
    return manager?.goto(model, layer, neuron) ?? false;
  }

  /** Go one level up (neuron → layer → model → overview). */
  export function back(): void {
    manager?.back();
  }

  /** Current camera mode. */
  export function getMode(): CameraMode {
    return manager?.getCurrentMode() ?? "overview";
  }
</script>

<div
  bind:this={container}
  class={["nn3d", props.class]}
  style="position:relative;width:100%;height:100%;{props.style ?? ''}"
></div>
