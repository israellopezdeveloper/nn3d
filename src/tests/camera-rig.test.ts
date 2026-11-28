import * as THREE from "three";
import gsap from "gsap";
import { afterEach, describe, expect, it } from "vitest";
import { CameraRig } from "$lib/camera-rig";

function makeRig(reducedMotion: boolean) {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(4, 2, 1)));
  return new CameraRig({
    rootGroup: root,
    viewportWidth: 400,
    viewportHeight: 200,
    reducedMotion,
  });
}

describe("CameraRig", () => {
  afterEach(() => gsap.globalTimeline.clear());

  it("jumps to the target with reduced motion", () => {
    const rig = makeRig(true);
    rig.focusOverview();
    expect(rig.camera.position.x).toBeCloseTo(0);
    expect(rig.camera.position.y).toBeCloseTo(0);
    expect(rig.camera.position.z).toBeGreaterThan(1);
  });

  it("places the camera below the target in focus modes", () => {
    const rig = makeRig(true);
    const target = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    rig.focus(target, "layerFocus");
    const dir = rig.camera.position.clone().normalize();
    expect(dir.y).toBeCloseTo(Math.sin(THREE.MathUtils.degToRad(-50)));
  });

  it("only tweens position and target (no dead rotation tween)", () => {
    const rig = makeRig(false);
    rig.focusOverview();
    expect(gsap.getTweensOf(rig.camera.position)).toHaveLength(1);
    expect(gsap.getTweensOf(rig.camera.rotation)).toHaveLength(0);
  });

  it("kills its tweens on dispose", () => {
    const rig = makeRig(false);
    rig.focusOverview();
    rig.dispose();
    expect(gsap.getTweensOf(rig.camera.position)).toHaveLength(0);
  });

  it("updates the aspect ratio on resize", () => {
    const rig = makeRig(true);
    rig.resize(300, 300);
    expect(rig.camera.aspect).toBe(1);
    rig.resize(0, 0);
    expect(Number.isFinite(rig.camera.aspect)).toBe(true);
  });
});
