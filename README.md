# NN3D – Interactive 3D Neural Network Visualization for Svelte

![npm](https://img.shields.io/npm/v/@israellopezdeveloper/nn3d)

**nn3d** is a lightweight, interactive **3D neural network visualization component** built for modern frontend applications.  
It is designed to visually represent hierarchical structures such as **models, layers, and neurons**, with smooth camera transitions and rich interaction callbacks.

Its core is framework-agnostic (`SceneManager`), and it ships a ready-to-use **Svelte 5** component.

## Features

- 🧠 3D visualization of model → layer → neuron hierarchies
- ⚛️ Neurons drawn as atoms (nucleus, optionally with a logo, and orbiting electrons); connections carry electric pulses that fire asynchronously
- 🎥 Smooth camera navigation, by click or programmatically (`goto`, `back`)
- 🖱️ Selection and hover callbacks at every level
- 🏷️ Optional context-aware labels
- 🎨 Customizable colors, spacing and layout; props are reactive
- ♿ Keyboard (`Esc` goes up a level), ARIA label and `prefers-reduced-motion`
- ⚡ Three.js under the hood, with shared GPU resources and a render loop that pauses when off-screen
- 🧩 Framework-agnostic core (`SceneManager`) plus a Svelte 5 component

## Installation

```bash
pnpm add @israellopezdeveloper/nn3d three gsap
# or
npm install @israellopezdeveloper/nn3d three gsap
```

`three`, `gsap` and `svelte` (5) are peer dependencies.

## Usage (Svelte / SvelteKit)

The component fills its parent, so give the parent a size.

```svelte
<script lang="ts">
  import {
    Nn3d,
    type ModelNode,
    type Nn3dInstance,
  } from "@israellopezdeveloper/nn3d";

  const models: ModelNode[] = [
    {
      id: "works",
      label: "Work",
      layers: [
        {
          id: "indra",
          label: "Indra",
          neurons: [{ id: "ai", label: "AI modules" }],
        },
      ],
    },
  ];

  let nn: Nn3dInstance | undefined = $state();
</script>

<div style="height: 100vh">
  <Nn3d
    bind:this={nn}
    {models}
    showLabels
    neuronOutColor={0x7fb9ff}
    lineColor="#303055"
    onModelSelect={(model) => console.log("model", model)}
    onLayerSelect={(modelId, layer) => console.log(modelId, layer)}
    onNeuronSelect={(modelId, layerId, neuron) =>
      console.log(modelId, layerId, neuron)}
    onNothingSelect={() => console.log("overview")}
    onHover={(info) => console.log("hover", info)}
  />
</div>

<button onclick={() => nn?.goto("works", "indra", "ai")}>Show AI</button>
<button onclick={() => nn?.back()}>Back</button>
```

A full example lives in [`src/routes/+page.svelte`](src/routes/+page.svelte)
(`pnpm dev` to run it).

## Usage without Svelte

```ts
import { SceneManager } from "@israellopezdeveloper/nn3d";

const scene = new SceneManager(document.getElementById("nn")!, {
  models,
  showLabels: true,
  onNeuronSelect: (modelId, layerId, neuron) => console.log(neuron),
});

scene.goto("works", "indra");
scene.update({ lineColor: 0xff0000 }); // rebuilds only when needed
scene.dispose(); // frees GPU resources and removes the canvas
```

## Data Model

```ts
interface ModelNode {
  id: string;
  label: string;
  layers?: LayerNode[];
}
interface LayerNode {
  id: string;
  label: string;
  neurons: NeuronNode[];
  image?: string; // shown on the nucleus of its neurons
}
interface NeuronNode {
  id: string;
  label: string;
  image?: string; // overrides the layer's image
}
```

Model ids must be unique. Layer ids only need to be unique **within their
model**, and neuron ids within their layer.

`image` puts a picture (e.g. a company or project logo) on the front of each
atom's nucleus, on a light badge. Cross-origin URLs must send CORS headers;
if an image fails to load, the nucleus keeps its plain colour.

## Interaction

| Action                  | Result                                              |
| ----------------------- | --------------------------------------------------- |
| Click a model           | Focus the model                                     |
| Click a layer           | Focus the layer (only layers of the focused model)  |
| Click a neuron          | Focus the neuron; click a sibling to jump to it     |
| Click empty space       | Back to the overview                                |
| `Esc` (canvas focused)  | Go up one level                                     |

Only primary-button clicks count, and drags are ignored.

## Programmatic Navigation

```ts
nn.goto(); // overview
nn.goto(modelId);
nn.goto(modelId, layerId);
nn.goto(modelId, layerId, neuronId);
nn.back(); // up one level
nn.getMode(); // "overview" | "modelFocus" | "layerFocus" | "neuronFocus"
```

`goto` returns `false` (and does nothing) if an id is not found. Navigating
programmatically fires the same callbacks as clicking.

## Props

All props are reactive: changing `models` (also deep changes to a `$state`
array) or any visual prop rebuilds the scene; callbacks can change freely.

| Prop             | Type                        | Default      | Description                                          |
| ---------------- | --------------------------- | ------------ | ---------------------------------------------------- |
| `models`         | `ModelNode[]`               | —            | Data to render (required)                            |
| `background`     | `string`                    | —            | Image URL drawn on a plane behind the networks       |
| `neuronOutColor` | `ColorValue`                | `0x0033ff`   | Nucleus of atoms without an `image`                  |
| `neuronInColor`  | `ColorValue`                | `0x66ccff`   | Electron orbits and electrons                        |
| `neuronFogColor` | `ColorValue`                | `0x0088ff`   | Translucent halo around each atom                    |
| `lineColor`      | `ColorValue`                | `0x6ae3ff`   | Connections between layers                           |
| `pulseColor`     | `ColorValue`                | `0x9fefff`   | Electric pulses travelling along the connections     |
| `highlightColor` | `ColorValue`                | `0x00aaff`   | Box shown when hovering a model or layer             |
| `neuronSpacing`  | `number`                    | `1.8`        | Distance between neurons of a layer                  |
| `layerSpacing`   | `number`                    | `2.5`        | Distance between layers                              |
| `modelGap`       | `number`                    | `10`         | Gap between models in the overview                   |
| `showLabels`     | `boolean`                   | `false`      | Show labels for the nodes relevant to the view       |
| `reducedMotion`  | `boolean`                   | OS setting   | Static atoms, no pulses and no camera tweens         |
| `ariaLabel`      | `string`                    | generic text | Accessible description of the canvas                 |
| `class`, `style` | `string`                    | —            | Passed to the wrapper element                        |

`ColorValue` is anything `THREE.Color` accepts: a hex number, a CSS color
string or a `Color`.

### Callbacks

| Prop              | Signature                                                     |
| ----------------- | ------------------------------------------------------------- |
| `onNothingSelect` | `() => void`                                                  |
| `onModelSelect`   | `(model: ModelNode) => void`                                  |
| `onLayerSelect`   | `(modelId: string, layer: LayerNode) => void`                 |
| `onNeuronSelect`  | `(modelId: string, layerId: string, neuron: NeuronNode) => void` |
| `onHover`         | `(info: HoverInfo \| null) => void`                          |

### Styling labels

Labels are HTML elements with the classes `nn3d-label` and
`nn3d-label--model` / `--layer` / `--neuron`. Their defaults are inline
styles, so override them with `!important`:

```css
:global(.nn3d-label) {
  font-size: 14px !important;
  background: transparent !important;
}
```

## Development

```bash
pnpm install
pnpm dev     # demo at http://localhost:5173
pnpm lint
pnpm check
pnpm test
pnpm build   # demo site in build/ and the package in dist/
```

Publishing: push a `vX.Y.Z` tag matching `package.json`; CI verifies and
publishes to npm.

## Use Cases

- Interactive portfolios
- AI / ML education visualizations
- Explainable AI demos
- Architectural diagrams
- Story-driven technical presentations

## License

MIT License with Attribution Requirement

If you use this project, you must provide attribution to:
**Israel López**  
https://github.com/israellopezdeveloper

## Author

**Israel López**

Senior Backend & AI Engineer

- GitHub: [https://github.com/israellopezdeveloper](https://github.com/israellopezdeveloper)
- npm: [https://www.npmjs.com/package/@israellopezdeveloper/nn3d](https://www.npmjs.com/package/@israellopezdeveloper/nn3d)
