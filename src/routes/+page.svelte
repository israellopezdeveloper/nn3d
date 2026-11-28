<script lang="ts">
  import {
    Nn3d,
    type HoverInfo,
    type LayerNode,
    type ModelNode,
    type NeuronNode,
    type Nn3dInstance,
  } from "$lib";

  const neurons = (prefix: string, n: number): NeuronNode[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `${prefix}-${String(i + 1)}`,
      label: `${prefix.toUpperCase()} ${String(i + 1)}`,
    }));

  const models: ModelNode[] = [
    {
      id: "classifier",
      label: "Image classifier",
      layers: [
        { id: "input", label: "Input", neurons: neurons("in", 4) },
        { id: "hidden", label: "Hidden", neurons: neurons("h", 6) },
        { id: "output", label: "Output", neurons: neurons("out", 3) },
      ],
    },
    {
      id: "autoencoder",
      label: "Autoencoder",
      layers: [
        { id: "input", label: "Input", neurons: neurons("in", 5) },
        { id: "latent", label: "Latent", neurons: neurons("z", 2) },
        { id: "output", label: "Output", neurons: neurons("out", 5) },
      ],
    },
  ];

  let nn: Nn3dInstance | undefined = $state();
  let showLabels = $state(true);
  let status = $state("Overview");
  let hover = $state("");

  const onNothingSelect = (): void => {
    status = "Overview";
  };
  const onModelSelect = (m: ModelNode): void => {
    status = `Model: ${m.label}`;
  };
  const onLayerSelect = (model: string, l: LayerNode): void => {
    status = `${model} › ${l.label}`;
  };
  const onNeuronSelect = (
    model: string,
    layer: string,
    n: NeuronNode,
  ): void => {
    status = `${model} › ${layer} › ${n.label}`;
  };
  const onHover = (info: HoverInfo | null): void => {
    hover = describeHover(info);
  };

  function describeHover(info: HoverInfo | null): string {
    if (!info) return "";
    if (info.kind === "model") return info.model.label;
    if (info.kind === "layer") return `${info.modelId} › ${info.layer.label}`;
    return `${info.modelId} › ${info.layerId} › ${info.neuron.label}`;
  }
</script>

<svelte:head>
  <title>nn3d demo</title>
</svelte:head>

<main>
  <div class="stage">
    <Nn3d
      bind:this={nn}
      {models}
      {showLabels}
      neuronOutColor={0x7fb9ff}
      neuronInColor={0x4defff}
      lineColor={0x303055}
      {onNothingSelect}
      {onModelSelect}
      {onLayerSelect}
      {onNeuronSelect}
      {onHover}
    />
  </div>

  <aside>
    <h1>nn3d</h1>
    <p class="status">{status}</p>
    <p class="hover">{hover || " "}</p>

    <div class="buttons">
      <button onclick={() => nn?.goto()}>Overview</button>
      <button onclick={() => nn?.goto("classifier")}>Classifier</button>
      <button onclick={() => nn?.goto("autoencoder", "latent")}>
        Latent layer
      </button>
      <button onclick={() => nn?.goto("classifier", "hidden", "h-3")}>
        Neuron h-3
      </button>
      <button onclick={() => nn?.back()}>Back (Esc)</button>
    </div>

    <label>
      <input type="checkbox" bind:checked={showLabels} />
      Show labels
    </label>
  </aside>
</main>

<style>
  :global(body) {
    margin: 0;
    background: radial-gradient(circle at 50% 30%, #12163a, #05060f);
    color: #e6ecff;
    font-family: system-ui, sans-serif;
  }

  main {
    display: grid;
    grid-template-columns: 1fr 18rem;
    height: 100vh;
  }

  .stage {
    min-height: 0;
  }

  aside {
    padding: 1.5rem;
    background: rgb(255 255 255 / 0.04);
    border-left: 1px solid rgb(255 255 255 / 0.08);
  }

  h1 {
    margin: 0 0 1rem;
  }

  .status {
    font-weight: 600;
  }

  .hover {
    opacity: 0.7;
    font-size: 0.9rem;
  }

  .buttons {
    display: grid;
    gap: 0.5rem;
    margin: 1.5rem 0;
  }

  button {
    padding: 0.5rem;
    border: 1px solid rgb(255 255 255 / 0.2);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  button:hover {
    background: rgb(255 255 255 / 0.08);
  }

  @media (max-width: 700px) {
    main {
      grid-template-columns: 1fr;
      grid-template-rows: 1fr auto;
    }
  }
</style>
