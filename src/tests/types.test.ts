import { describe, expect, it } from "vitest";
import { DEFAULTS, resolveOptions } from "$lib/types";

describe("resolveOptions", () => {
  it("applies a single set of defaults", () => {
    const o = resolveOptions({ reducedMotion: false });
    expect(o).toMatchObject(DEFAULTS);
    expect(o.background).toBeUndefined();
  });

  it("keeps provided values", () => {
    const o = resolveOptions({
      neuronOutColor: 0xff0000,
      highlightColor: "#00ff00",
      neuronSpacing: 3,
      showLabels: true,
      reducedMotion: true,
    });
    expect(o.neuronOutColor).toBe(0xff0000);
    expect(o.highlightColor).toBe("#00ff00");
    expect(o.neuronSpacing).toBe(3);
    expect(o.showLabels).toBe(true);
    expect(o.reducedMotion).toBe(true);
  });
});
