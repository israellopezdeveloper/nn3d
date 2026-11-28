import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { makeModels, makeNodes } from "./fixtures";
import { Neuron, NeuronResources, ORBIT_A } from "$lib/objects/neuron";
import { Model, PULSE_TRAIL } from "$lib/objects/model";
import { createBadgeSphere } from "$lib/objects/logo";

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

describe("Neuron (atom)", () => {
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

  const electronsOf = (n: Neuron) => Array.from(n.getElectronPositions());

  it("has a nucleus, a glow, orbits and electrons", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    expect(meshes(n)).toHaveLength(2); // nucleus + glow
    const kinds = n.shell.children.map((c) => c.type);
    expect(kinds).toEqual(["LineSegments", "Points"]);
    expect(n.getElectronPositions()).toHaveLength(3 * 3); // 3 electrons
  });

  it("shares geometries and opaque materials between neurons", () => {
    const res = new NeuronResources(1, 2, 3);
    const a = new Neuron({ id: "a", label: "A" }, res);
    const b = new Neuron({ id: "b", label: "B" }, res);
    expect(meshes(a)[0].geometry).toBe(meshes(b)[0].geometry);
    expect(meshes(a)[0].material).toBe(meshes(b)[0].material);
    expect(a.shell.children[0]).not.toBe(b.shell.children[0]);
    // Fog opacity is animated per neuron, so it must not be shared.
    expect(fogOf(a)).not.toBe(fogOf(b));
  });

  it("moves electrons along their orbits", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    const before = electronsOf(n);
    n.tick(0.1, 0.1);
    const after = electronsOf(n);
    expect(after).not.toEqual(before);
    // Electrons stay on their orbits, inside the atom.
    for (let i = 0; i < after.length; i += 3) {
      const r = Math.hypot(after[i], after[i + 1], after[i + 2]);
      expect(r).toBeLessThanOrEqual(ORBIT_A + 1e-6);
      expect(r).toBeGreaterThan(0);
    }
  });

  it("gives every atom its own phase, but deterministically", () => {
    const res = new NeuronResources(1, 2, 3);
    const a = new Neuron({ id: "a", label: "A" }, res, false, 1);
    const b = new Neuron({ id: "a", label: "A" }, res, false, 2);
    const a2 = new Neuron({ id: "a", label: "A" }, res, false, 1);
    expect(electronsOf(a)).not.toEqual(electronsOf(b));
    expect(electronsOf(a)).toEqual(electronsOf(a2));
  });

  it("de-synchronises neurons that share an id across layers", () => {
    const { models } = makeModels(makeNodes(), { reducedMotion: false });
    const [l1, l2] = models[0].nnLayers;
    const n1 = l1.findNeuron("n1");
    const n2 = l2.findNeuron("n1");
    expect(n1 && n2).toBeTruthy();
    if (!n1 || !n2) return;
    expect(electronsOf(n1)).not.toEqual(electronsOf(n2));
  });

  it("keeps breathing after a hover in/out cycle", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    n.onHoverIn();
    n.tick(0.5, 0.5);
    const hovered = fogOf(n).opacity;
    n.onHoverOut();
    n.tick(5, 4.5);

    const samples = [5.25, 5.5, 5.75, 6, 6.5, 7].map((t) => {
      n.tick(t, 0.25);
      return fogOf(n).opacity;
    });
    expect(hovered).toBeGreaterThan(0.1);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.01);
  });

  it("spins electrons faster while hovered", () => {
    const res = new NeuronResources(1, 2, 3);
    const idle = new Neuron({ id: "a", label: "A" }, res, false, 7);
    const hovered = new Neuron({ id: "a", label: "A" }, res, false, 7);
    hovered.onHoverIn();
    hovered.tick(0, 1); // let the hover amount settle
    idle.tick(0, 1);
    const travelled = (n: Neuron) => {
      const before = electronsOf(n);
      n.tick(0, 0.01);
      const after = electronsOf(n);
      return Math.hypot(after[0] - before[0], after[1] - before[1]);
    };
    expect(travelled(hovered)).toBeGreaterThan(travelled(idle) * 1.5);
  });

  it("does not animate idle motion with reduced motion", () => {
    const n = new Neuron(
      { id: "a", label: "A" },
      new NeuronResources(1, 2, 3),
      true,
    );
    const before = electronsOf(n);
    n.tick(1, 0.016);
    n.tick(2, 0.016);
    expect(electronsOf(n)).toEqual(before);
    expect(fogOf(n).opacity).toBeCloseTo(0.06);
  });

  it("never catches the pointer with orbits or electrons", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    n.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(0.45, 0, 5),
      new THREE.Vector3(0, 0, -1),
    );
    const hits = ray.intersectObjects(n.shell.children, true);
    expect(hits).toHaveLength(0);
  });
});

describe("Connection pulses", () => {
  const pulseColors = (m: { pulses: THREE.Points | null }) =>
    Array.from(
      (m.pulses?.geometry.getAttribute("color").array ?? []) as Float32Array,
    );

  /** Indices of connections whose pulse head is lit. */
  const firing = (m: { pulses: THREE.Points | null }) => {
    const c = pulseColors(m);
    const lit: number[] = [];
    // RGBA per point; a pulse fires when its head's alpha is above 0.
    for (let s = 0; s < c.length / (PULSE_TRAIL * 4); s++) {
      if (c[s * PULSE_TRAIL * 4 + 3] > 0) lit.push(s);
    }
    return lit;
  };

  it("adds one pulse (with a trail) per connection", () => {
    const { models } = makeModels(makeNodes(), { reducedMotion: false });
    const count = models[0].pulses?.geometry.getAttribute("position").count;
    expect(count).toBe(3 * 2 * PULSE_TRAIL);
  });

  it("fires connections asynchronously", () => {
    const { models } = makeModels(makeNodes(), { reducedMotion: false });
    const m = models[1]; // 1 x 4 neurons -> 4 connections
    const patterns = new Set<string>();
    for (let t = 0; t < 12; t += 0.1) {
      m.tick(t, 0.1);
      const lit = firing(m);
      expect(lit.length).toBeLessThan(4); // never all at once
      patterns.add(lit.join(","));
    }
    // Different subsets of connections fire over time.
    expect(patterns.size).toBeGreaterThan(3);
  });

  it("fully hides pulse points that are not firing", () => {
    const { models } = makeModels(makeNodes(), { reducedMotion: false });
    const m = models[1];
    m.tick(1.7, 0.016);
    const c = pulseColors(m);
    const lit = new Set(firing(m));
    for (let s = 0; s < c.length / (PULSE_TRAIL * 4); s++) {
      if (lit.has(s)) continue;
      for (let k = 0; k < PULSE_TRAIL; k++) {
        expect(c[(s * PULSE_TRAIL + k) * 4 + 3]).toBe(0);
      }
    }
  });

  it("is deterministic for the same model", () => {
    const a = makeModels(makeNodes(), { reducedMotion: false }).models[0];
    const b = makeModels(makeNodes(), { reducedMotion: false }).models[0];
    a.tick(3.3, 0.016);
    b.tick(3.3, 0.016);
    expect(pulseColors(a)).toEqual(pulseColors(b));
  });

  it("lights up a connection while its pulse runs", () => {
    const { models } = makeModels(makeNodes(), { reducedMotion: false });
    const m = models[0];
    const lineColors = () =>
      Array.from(m.lines?.geometry.getAttribute("color").array ?? []);
    const base = lineColors();
    let changed = false;
    for (let t = 0; t < 8 && !changed; t += 0.05) {
      m.tick(t, 0.05);
      changed = lineColors().some((v, i) => v > base[i] + 1e-3);
    }
    expect(changed).toBe(true);
  });

  it("is disabled with reduced motion", () => {
    const { models } = makeModels(); // fixtures default to reduced motion
    expect(models[0].pulses).toBeNull();
    expect(models[0].lines).not.toBeNull();
  });

  it("uses the configured pulse colour", () => {
    const res = new NeuronResources(1, 2, 3, 0xff0000);
    expect(res.pulseColor.getHex()).toBe(0xff0000);
  });
});

describe("Nucleus image (logo)", () => {
  /** Texture factory stub: records requests, lets tests trigger errors. */
  const stubFactory = () => {
    const requested: string[] = [];
    const fail = new Map<string, () => void>();
    const factory = (url: string, onError: () => void) => {
      requested.push(url);
      fail.set(url, onError);
      return new THREE.Texture();
    };
    return { factory, requested, fail };
  };

  const nucleusOf = (n: Neuron) => {
    const mesh = n.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh,
    );
    if (!mesh) throw new Error("nucleus not found");
    return mesh.material as THREE.MeshStandardMaterial;
  };

  it("is a single sphere", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    const nucleus = n.children[0];
    expect(nucleus).toBeInstanceOf(THREE.Mesh);
    if (nucleus instanceof THREE.Mesh) {
      expect(nucleus.geometry).toBeInstanceOf(THREE.SphereGeometry);
    }
  });

  it("uses the plain material without an image", () => {
    const { factory, requested } = stubFactory();
    const res = new NeuronResources(1, 2, 3, 4, factory);
    const n = new Neuron({ id: "a", label: "A" }, res);
    expect(nucleusOf(n)).toBe(res.nucleusMaterial);
    expect(requested).toHaveLength(0);
  });

  it("maps the image and shares one material per URL", () => {
    const { factory, requested } = stubFactory();
    const res = new NeuronResources(1, 2, 3, 4, factory);
    const a = new Neuron({ id: "a", label: "A", image: "/logo.png" }, res);
    const b = new Neuron({ id: "b", label: "B", image: " /logo.png " }, res);
    expect(nucleusOf(a).map).toBeInstanceOf(THREE.Texture);
    expect(nucleusOf(a)).toBe(nucleusOf(b));
    expect(requested).toEqual(["/logo.png"]); // trimmed, loaded once
  });

  it("inherits the layer image unless the neuron has its own", () => {
    const { factory } = stubFactory();
    const res = new NeuronResources(1, 2, 3, 4, factory);
    const model = new Model(
      {
        id: "m",
        label: "M",
        layers: [
          {
            id: "l",
            label: "L",
            image: "/company.png",
            neurons: [
              { id: "n1", label: "N1" },
              { id: "n2", label: "N2", image: "/project.png" },
            ],
          },
        ],
      },
      {
        neuronSpacing: 2,
        layerSpacing: 2,
        lineColor: 1,
        highlightColor: 2,
        resources: res,
        reducedMotion: true,
      },
    );
    const [n1, n2] = model.nnLayers[0].nnNeurons;
    expect(nucleusOf(n1)).toBe(res.nucleusMaterialFor("/company.png"));
    expect(nucleusOf(n2)).toBe(res.nucleusMaterialFor("/project.png"));
  });

  it("falls back to the plain look when the image fails", () => {
    const { factory, fail } = stubFactory();
    const res = new NeuronResources(0xff0000, 2, 3, 4, factory);
    const n = new Neuron({ id: "a", label: "A", image: "/404.png" }, res);
    fail.get("/404.png")?.();
    expect(nucleusOf(n).map).toBeNull();
    expect(nucleusOf(n).color.getHex()).toBe(0xff0000);
  });

  it("keeps the plain material when textures are unavailable", () => {
    const res = new NeuronResources(1, 2, 3, 4, () => null);
    const n = new Neuron({ id: "a", label: "A", image: "/logo.png" }, res);
    expect(nucleusOf(n)).toBe(res.nucleusMaterial);
  });

  it("turns the nucleus' front towards the camera", () => {
    const n = new Neuron({ id: "a", label: "A" }, new NeuronResources(1, 2, 3));
    n.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, -4, 3); // below and in front, like layer focus
    camera.updateMatrixWorld();
    n.faceCamera(camera);

    const nucleus = n.getNucleus();
    const front = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(nucleus.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    const toCamera = camera.position.clone().normalize();
    expect(front.dot(toCamera)).toBeGreaterThan(0.999);
  });

  it("projects the image on the front and only background on the back", () => {
    const geom = createBadgeSphere(1);
    const pos = geom.getAttribute("position");
    const uv = geom.getAttribute("uv");
    let front: [number, number] | null = null;
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const r = Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5);
      if (z < 0) expect(r).toBeCloseTo(0.5, 5); // back: on the rim
      if (z > 0.999) front = [uv.getX(i), uv.getY(i)];
      expect(Math.abs(x) + Math.abs(y) + Math.abs(z)).toBeGreaterThan(0);
    }
    expect(front?.[0]).toBeCloseTo(0.5, 2); // front pole = image centre
    expect(front?.[1]).toBeCloseTo(0.5, 2);
  });
});
