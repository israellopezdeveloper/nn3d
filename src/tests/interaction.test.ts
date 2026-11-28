import { describe, expect, it, vi } from "vitest";
import { makeInteraction } from "./fixtures";

const FAR_AWAY = { x: 1, y: 1 }; // top-left corner: empty space

describe("InteractionManager.goto", () => {
  it("navigates down the hierarchy and fires callbacks", () => {
    const onModelSelect = vi.fn();
    const onLayerSelect = vi.fn();
    const onNeuronSelect = vi.fn();
    const onNothingSelect = vi.fn();
    const { interaction, models } = makeInteraction({
      onModelSelect,
      onLayerSelect,
      onNeuronSelect,
      onNothingSelect,
    });

    expect(interaction.goto("b")).toBe(true);
    expect(interaction.getCurrentMode()).toBe("modelFocus");
    expect(onModelSelect).toHaveBeenCalledWith(models[1].userData);

    expect(interaction.goto("b", "l2")).toBe(true);
    expect(interaction.getCurrentMode()).toBe("layerFocus");
    expect(onLayerSelect).toHaveBeenCalledWith(
      "b",
      models[1].nnLayers[1].userData,
    );

    expect(interaction.goto("b", "l2", "n4")).toBe(true);
    expect(interaction.getCurrentMode()).toBe("neuronFocus");
    expect(onNeuronSelect).toHaveBeenCalledWith("b", "l2", {
      id: "n4",
      label: "Neuron 4",
    });

    expect(interaction.goto()).toBe(true);
    expect(interaction.getCurrentMode()).toBe("overview");
    expect(interaction.getFocused()).toBeNull();
    expect(onNothingSelect).toHaveBeenCalledTimes(1);
  });

  it("resolves duplicated ids inside the requested model", () => {
    const { interaction, models } = makeInteraction();
    interaction.goto("b", "l1");
    expect(interaction.getFocused()).toBe(models[1].nnLayers[0]);

    interaction.goto("b", "l1", "n1");
    expect(interaction.getFocused()?.parent).toBe(models[1].nnLayers[0]);
  });

  it("returns false and keeps the state for unknown ids", () => {
    const onLayerSelect = vi.fn();
    const { interaction } = makeInteraction({ onLayerSelect });
    interaction.goto("a");

    expect(interaction.goto("nope")).toBe(false);
    expect(interaction.goto("a", "nope")).toBe(false);
    expect(interaction.goto("a", "l1", "n9")).toBe(false);
    expect(interaction.getCurrentMode()).toBe("modelFocus");
    expect(onLayerSelect).not.toHaveBeenCalled();
  });

  it("goes back one level at a time", () => {
    const { interaction } = makeInteraction();
    interaction.goto("a", "l1", "n2");

    interaction.back();
    expect(interaction.getCurrentMode()).toBe("layerFocus");
    interaction.back();
    expect(interaction.getCurrentMode()).toBe("modelFocus");
    interaction.back();
    expect(interaction.getCurrentMode()).toBe("overview");
  });

  it("reads callbacks lazily so they can change", () => {
    const first = vi.fn();
    const second = vi.fn();
    const callbacks = { onModelSelect: first };
    const { interaction } = makeInteraction(callbacks);
    callbacks.onModelSelect = second;
    interaction.goto("a");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("InteractionManager pointer handling", () => {
  it("selects a model on click in the overview", () => {
    const onModelSelect = vi.fn();
    const { click, screenOf, models, interaction } = makeInteraction({
      onModelSelect,
    });
    click(screenOf(models[0]));
    expect(onModelSelect).toHaveBeenCalledWith(models[0].userData);
    expect(interaction.getFocused()).toBe(models[0]);
  });

  it("ignores non-primary buttons", () => {
    const onModelSelect = vi.fn();
    const { click, screenOf, models, interaction } = makeInteraction({
      onModelSelect,
    });
    click(screenOf(models[0]), 2);
    expect(onModelSelect).not.toHaveBeenCalled();
    expect(interaction.getCurrentMode()).toBe("overview");
  });

  it("ignores drags", () => {
    const onModelSelect = vi.fn();
    const { fire, screenOf, models } = makeInteraction({ onModelSelect });
    const p = screenOf(models[0]);
    fire("pointerdown", p);
    fire("pointerup", { x: p.x + 40, y: p.y });
    expect(onModelSelect).not.toHaveBeenCalled();
  });

  it("only picks layers of the focused model", () => {
    const onLayerSelect = vi.fn();
    const { interaction, click, screenOf, models } = makeInteraction({
      onLayerSelect,
    });
    interaction.goto("a");
    // Model "b" is far off-screen to the right, its layers must not be hit
    // even if the ray goes through them; clicking a layer of "a" works.
    click(screenOf(models[0].nnLayers[1]));
    expect(onLayerSelect).toHaveBeenCalledWith(
      "a",
      models[0].nnLayers[1].userData,
    );
  });

  it("clicking empty space returns to the overview", () => {
    const onNothingSelect = vi.fn();
    const { interaction, click } = makeInteraction({ onNothingSelect });
    interaction.goto("a", "l1");
    click(FAR_AWAY);
    expect(interaction.getCurrentMode()).toBe("overview");
    expect(onNothingSelect).toHaveBeenCalledTimes(1);
  });

  it("allows jumping between sibling neurons in neuron focus", () => {
    const onNeuronSelect = vi.fn();
    const { interaction, click, screenOf, models } = makeInteraction({
      onNeuronSelect,
    });
    interaction.goto("a", "l1", "n2");
    const sibling = models[0].nnLayers[0].nnNeurons[0];
    click(screenOf(sibling));
    expect(interaction.getFocused()).toBe(sibling);
    expect(onNeuronSelect).toHaveBeenLastCalledWith("a", "l1", {
      id: "n1",
      label: "Neuron 1",
    });
  });

  it("notifies hover changes only when the target changes", () => {
    const onHover = vi.fn();
    const { fire, screenOf, models } = makeInteraction({ onHover });
    const p = screenOf(models[0]);
    fire("pointermove", p);
    fire("pointermove", { x: p.x + 1, y: p.y });
    fire("pointermove", p);
    expect(onHover).toHaveBeenCalledTimes(1);
    expect(onHover).toHaveBeenCalledWith({
      kind: "model",
      model: models[0].userData,
    });

    fire("pointermove", FAR_AWAY);
    expect(onHover).toHaveBeenLastCalledWith(null);
  });

  it("goes up a level with Escape", () => {
    const { interaction, element } = makeInteraction();
    interaction.goto("a", "l1");
    element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(interaction.getCurrentMode()).toBe("modelFocus");
  });

  it("removes listeners on dispose", () => {
    const onModelSelect = vi.fn();
    const { interaction, click, screenOf, models } = makeInteraction({
      onModelSelect,
    });
    interaction.dispose();
    click(screenOf(models[0]));
    expect(onModelSelect).not.toHaveBeenCalled();
  });
});
