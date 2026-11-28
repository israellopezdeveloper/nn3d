import * as THREE from "three";
import gsap from "gsap";
import type { CameraMode } from "$lib/types";

export interface CameraRigOptions {
  rootGroup: THREE.Object3D;
  viewportWidth: number;
  viewportHeight: number;
  fov?: number;
  near?: number;
  far?: number;
  initialPosition?: THREE.Vector3Like;
  /** Jump instead of animating camera moves. */
  reducedMotion?: boolean;
}

/** Fraction of the viewport the focused box should fill. */
const FILL_RATIO = 0.7;
const MOVE_DURATION = 0.6;

/**
 * Elevation of the camera relative to the focused object, in degrees.
 * Negative values place the camera below the target, looking up.
 */
const ELEVATION_BY_MODE: Record<CameraMode, number> = {
  overview: 0,
  modelFocus: -30,
  layerFocus: -50,
  neuronFocus: -60,
};

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private readonly rootGroup: THREE.Object3D;
  private readonly targetLookAt = new THREE.Vector3();
  reducedMotion: boolean;

  constructor(options: CameraRigOptions) {
    const {
      rootGroup,
      viewportWidth,
      viewportHeight,
      fov = 50,
      near = 0.1,
      far = 2000,
      initialPosition = { x: 0, y: 0, z: 10 },
      reducedMotion = false,
    } = options;

    this.rootGroup = rootGroup;
    this.reducedMotion = reducedMotion;

    this.camera = new THREE.PerspectiveCamera(
      fov,
      aspectOf(viewportWidth, viewportHeight),
      near,
      far,
    );
    this.camera.position.copy(initialPosition);
    this.camera.lookAt(this.targetLookAt);
  }

  resize(viewportWidth: number, viewportHeight: number): void {
    this.camera.aspect = aspectOf(viewportWidth, viewportHeight);
    this.camera.updateProjectionMatrix();
  }

  focusOverview(object?: THREE.Object3D): void {
    this.focus(object ?? this.rootGroup, "overview");
  }

  focus(object: THREE.Object3D, mode: CameraMode): void {
    object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    }
    this.zoomToBox(box, mode);
  }

  /** Must be called every frame: keeps the camera aimed at its target. */
  update(): void {
    this.camera.lookAt(this.targetLookAt);
  }

  dispose(): void {
    gsap.killTweensOf(this.camera.position);
    gsap.killTweensOf(this.targetLookAt);
  }

  private zoomToBox(box: THREE.Box3, mode: CameraMode): void {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    const halfTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const fitHeight = Math.max(size.y, 1e-6) / 2 / halfTan;
    const fitWidth =
      Math.max(size.x, 1e-6) / 2 / (halfTan * this.camera.aspect);
    const distance = Math.max(fitHeight, fitWidth) / FILL_RATIO;

    const elevation = THREE.MathUtils.degToRad(ELEVATION_BY_MODE[mode]);
    const offset = new THREE.Vector3(
      0,
      Math.sin(elevation),
      Math.cos(elevation),
    ).multiplyScalar(distance);
    const position = center.clone().add(offset);

    if (this.reducedMotion) {
      gsap.killTweensOf(this.camera.position);
      gsap.killTweensOf(this.targetLookAt);
      this.camera.position.copy(position);
      this.targetLookAt.copy(center);
      this.update();
      return;
    }

    const tween = {
      duration: MOVE_DURATION,
      ease: "power1.inOut",
      overwrite: true,
    } as const;
    gsap.to(this.camera.position, {
      x: position.x,
      y: position.y,
      z: position.z,
      ...tween,
    });
    gsap.to(this.targetLookAt, {
      x: center.x,
      y: center.y,
      z: center.z,
      ...tween,
    });
  }
}

function aspectOf(width: number, height: number): number {
  return Math.max(width, 1) / Math.max(height, 1);
}
