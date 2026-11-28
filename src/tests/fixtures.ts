import * as THREE from "three";
import { vi } from "vitest";
import { CameraRig } from "$lib/camera-rig";
import { InteractionManager } from "$lib/interaction-manager";
import { Model } from "$lib/objects/model";
import { NeuronResources } from "$lib/objects/neuron";
import type { ModelNode, Nn3dCallbacks } from "$lib/types";

export const VIEW = 400;

/** Two models that deliberately reuse the same layer and neuron ids. */
export function makeNodes(): ModelNode[] {
  const layer = (id: string, n: number) => ({
    id,
    label: id.toUpperCase(),
    neurons: Array.from({ length: n }, (_, i) => ({
      id: `n${String(i + 1)}`,
      label: `Neuron ${String(i + 1)}`,
    })),
  });
  return [
    { id: "a", label: "A", layers: [layer("l1", 3), layer("l2", 2)] },
    { id: "b", label: "B", layers: [layer("l1", 1), layer("l2", 4)] },
  ];
}

export function makeModels(
  nodes = makeNodes(),
  opts: { reducedMotion?: boolean } = {},
) {
  const resources = new NeuronResources(0x0033ff, 0x66ccff, 0x0088ff);
  const root = new THREE.Group();
  const models = nodes.map(
    (node) =>
      new Model(node, {
        neuronSpacing: 2,
        layerSpacing: 2.5,
        lineColor: 0x6ae3ff,
        highlightColor: 0xff00ff,
        resources,
        reducedMotion: opts.reducedMotion ?? true,
      }),
  );
  models.forEach((m, i) => {
    m.position.x = (i - (models.length - 1) / 2) * 20;
    root.add(m);
  });
  root.updateMatrixWorld(true);
  return { root, models, resources };
}

export function makeInteraction(callbacks: Nn3dCallbacks = {}) {
  const { root, models } = makeModels();
  const rig = new CameraRig({
    rootGroup: root,
    viewportWidth: VIEW,
    viewportHeight: VIEW,
    fov: 70,
    far: 200,
    reducedMotion: true, // camera jumps, so positions are deterministic
  });
  const element = document.createElement("canvas");
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, VIEW, VIEW),
  );

  const interaction = new InteractionManager({
    rig,
    element,
    models,
    callbacks: () => callbacks,
  });
  rig.focusOverview();

  /** Screen coordinates of an object's world position. */
  const screenOf = (obj: THREE.Object3D) => {
    rig.camera.updateMatrixWorld();
    const v = obj.getWorldPosition(new THREE.Vector3()).project(rig.camera);
    return { x: ((v.x + 1) / 2) * VIEW, y: ((1 - v.y) / 2) * VIEW };
  };

  const fire = (
    type: string,
    at: { x: number; y: number },
    button = 0,
  ) => {
    rig.camera.updateMatrixWorld();
    element.dispatchEvent(
      new MouseEvent(type, { clientX: at.x, clientY: at.y, button }),
    );
  };

  const click = (at: { x: number; y: number }, button = 0) => {
    fire("pointerdown", at, button);
    fire("pointerup", at, button);
  };

  return { root, models, rig, element, interaction, screenOf, fire, click };
}
