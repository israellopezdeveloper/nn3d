import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { makeModels, makeNodes } from "./fixtures";
import { Neuron, NeuronResources } from "$lib/objects/neuron";

describe("Model / Layer layout", () => {
  it("stacks layers vertically, centred on Y=0", () => {
    const { models } = makeModels();
    const ys = models[0].nnLayers.map((l) => l.position.y);
    expect(ys).toEqual([1.25, -1.25]);
  });

  it("centres neurons inside a width reserved for the widest layer", () => {
    const { models } = makeModels();
    const [l1, l2] = models[0].nnLayers; // 3 and 2 neurons, spacing 2
    expect(l1.nnNeurons.map((n) => n.position.x)).toEqual([-2, 0, 2]);
    expect(l2.nnNeurons.map((n) => n.position.x)).toEqual([-1, 1]);
  });

  it("builds all-to-all connections between consecutive layers", () => {
    const { models } = makeModels();
    const lines = models[0].lines;
    expect(lines).not.toBeNull();
    const count = lines?.geometry.getAttribute("position").count;
    expect(count).toBe(3 * 2 * 2); // 6 segments, 2 vertices each
  });

  it("collects layers and neurons of the model", () => {
    const { models } = makeModels();
    expect(models[1].nnLayers).toHaveLength(2);
    expect(models[1].nnNeurons).toHaveLength(5);
  });

  it("resolves layers and neurons inside their parent", () => {
    const { models } = makeModels();
    const layerA = models[0].findLayer("l2");
    const layerB = models[1].findLayer("l2");
    expect(layerA).toBeDefined();
    expect(layerA).not.toBe(layerB);
    expect(layerB?.findNeuron("n4")?.parent).toBe(layerB);
    expect(layerA?.findNeuron("n4")).toBeUndefined();
  });

  it("uses the configured highlight colour for models and layers", () => {
    const { models } = makeModels();
    const colors: number[] = [];
    models[0].traverse((o) => {
      if (!o.name.endsWith(":highlight") || !(o instanceof THREE.Mesh)) return;
      const mat: unknown = o.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        colors.push(mat.color.getHex());
      }
    });
    // 1 model + 2 layers
    expect(colors).toEqual([0xff00ff, 0xff00ff, 0xff00ff]);
  });

  it("handles models without layers", () => {
    const { models } = makeModels([{ id: "empty", label: "Empty" }]);
    expect(models[0].nnLayers).toHaveLength(0);
    expect(models[0].lines).toBeNull();
  });

  it("does not add the highlight box twice", () => {
    const { models } = makeModels(makeNodes());
    const own = models[0].children.filter((c) =>
      c.name.endsWith(":highlight"),
    );
    expect(own).toHaveLength(1);
  });
});

describe("Neuron", () => {
  const meshes = (n: Neuron) =>
    n.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);

  const fogOf = (n: Neuron) => {
    const mat = meshes(n)
      .map((m) => m.material)
      .find(
        (m): m is THREE.MeshBasicMaterial =>
          m instanceof THREE.MeshBasicMaterial &&
          m.blending === THREE.AdditiveBlending,
      );
    if (!mat) throw new Error("fog material not found");
    return mat;
  };

  it("shares geometries and opaque materials between neurons", () => {
    const res = new NeuronResources(1, 2, 3);
    const a = new Neuron({ id: "a", label: "A" }, res);
    const b = new Neuron({ id: "b", label: "B" }, res);
    expect(meshes(a)[0].geometry).toBe(meshes(b)[0].geometry);
    expect(meshes(a)[0].material).toBe(meshes(b)[0].material);
    // Fog opacity is animated per neuron, so it must not be shared.
    expect(fogOf(a)).not.toBe(fogOf(b));
  });

  it("keeps breathing after a hover in/out cycle", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    n.onHoverIn();
    n.tick(0.5, 0.5);
    const hovered = fogOf(n).opacity;
    n.onHoverOut();
    n.tick(5, 4.5);

    const samples = [5.25, 5.5, 5.75, 6].map((t) => {
      n.tick(t, 0.25);
      return fogOf(n).opacity;
    });
    expect(hovered).toBeGreaterThan(0.1);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.01);
  });

  it("does not animate idle motion with reduced motion", () => {
    const n = new Neuron(
      { id: "a", label: "A" },
      new NeuronResources(1, 2, 3),
      true,
    );
    const inner = n.children[2];
    n.tick(1, 0.016);
    n.tick(2, 0.016);
    expect(inner.position.length()).toBe(0);
    expect(fogOf(n).opacity).toBeCloseTo(0.06);
  });
});
