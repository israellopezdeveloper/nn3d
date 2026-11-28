import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Nn3d from "$lib/nn3d.svelte";
import type { SceneManagerConfig } from "$lib/scene-manager";
import type { Nn3dCallbacks, Nn3dInstance } from "$lib/types";

/**
 * SceneManager is mocked to avoid WebGL in JSDOM. The component is only
 * responsible for creating it, forwarding props/callbacks, delegating the
 * navigation API and disposing it.
 */
const ctorSpy = vi.fn<(el: HTMLElement, c: SceneManagerConfig) => void>();
const updateSpy = vi.fn<(c: Partial<SceneManagerConfig>) => void>();
const disposeSpy = vi.fn();
const gotoSpy = vi.fn(() => true);
const backSpy = vi.fn();

vi.mock("$lib/scene-manager", () => ({
  SceneManager: class {
    constructor(el: HTMLElement, config: SceneManagerConfig) {
      ctorSpy(el, config);
    }
    update = updateSpy;
    goto = gotoSpy;
    back = backSpy;
    getCurrentMode = () => "layerFocus";
    dispose = disposeSpy;
  },
}));

const MODELS = [{ id: "jobs", label: "Jobs", layers: [] }];

function lastConfig(): SceneManagerConfig {
  const call = ctorSpy.mock.lastCall;
  if (!call) throw new Error("SceneManager was not constructed");
  return call[1];
}

function callbacksOf(config: SceneManagerConfig): Nn3dCallbacks {
  const cb = config.callbacks;
  return typeof cb === "function" ? cb() : (cb ?? {});
}

describe("Nn3d component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mounts SceneManager into its container with the props", () => {
    const { container } = render(Nn3d, {
      props: { models: MODELS, background: "/bg.png", neuronSpacing: 3 },
    });

    expect(ctorSpy).toHaveBeenCalledTimes(1);
    const [el, config] = ctorSpy.mock.calls[0];
    expect(container.contains(el)).toBe(true);
    expect(config.models).toEqual(MODELS);
    expect(config.background).toBe("/bg.png");
    expect(config.neuronSpacing).toBe(3);
  });

  it("forwards the latest callbacks", () => {
    const onModelSelect = vi.fn();
    const onLayerSelect = vi.fn();
    const onHover = vi.fn();
    render(Nn3d, {
      props: { models: MODELS, onModelSelect, onLayerSelect, onHover },
    });

    const cb = callbacksOf(lastConfig());
    cb.onModelSelect?.({ id: "jobs", label: "Jobs" });
    cb.onLayerSelect?.("jobs", { id: "l", label: "L", neurons: [] });
    cb.onHover?.(null);

    expect(onModelSelect).toHaveBeenCalledWith({ id: "jobs", label: "Jobs" });
    expect(onLayerSelect).toHaveBeenCalledWith("jobs", {
      id: "l",
      label: "L",
      neurons: [],
    });
    expect(onHover).toHaveBeenCalledWith(null);
  });

  it("pushes prop changes to SceneManager.update()", async () => {
    const { rerender } = render(Nn3d, { props: { models: MODELS } });
    updateSpy.mockClear();

    await rerender({ models: MODELS, lineColor: 0x123456 });
    flushSync();

    expect(updateSpy).toHaveBeenCalled();
    expect(updateSpy.mock.lastCall?.[0].lineColor).toBe(0x123456);
  });

  it("delegates goto(), back() and getMode()", () => {
    const component = render(Nn3d, { props: { models: MODELS } })
      .component as unknown as Nn3dInstance;

    expect(component.goto("jobs", "layer-1", "n-1")).toBe(true);
    expect(gotoSpy).toHaveBeenCalledWith("jobs", "layer-1", "n-1");

    component.back();
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(component.getMode()).toBe("layerFocus");
  });

  it("disposes SceneManager on destroy", () => {
    const { unmount } = render(Nn3d, { props: { models: MODELS } });
    unmount();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
