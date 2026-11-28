import * as THREE from "three";
import type { ColorValue } from "$lib/types";

type HighlightMesh = THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;

/**
 * Base class for every interactive node (model, layer, neuron).
 *
 * When a highlight colour is given, a box fitted to the content is added.
 * It is invisible by default and shown on hover. Note that Three.js
 * raycasting ignores `visible`, so the box also acts as the node's hitbox.
 */
export abstract class Hoverable extends THREE.Group {
  protected readonly highlight: HighlightMesh | null;

  constructor(highlightColor: ColorValue | null) {
    super();
    this.highlight =
      highlightColor === null ? null : this.createHighlightMesh(highlightColor);
    if (this.highlight) this.add(this.highlight);
  }

  /** Per-frame update. `time` is in seconds. */
  abstract tick(time: number, delta: number): void;

  onHoverIn(): void {
    if (this.highlight) this.highlight.visible = true;
  }

  onHoverOut(): void {
    if (this.highlight) this.highlight.visible = false;
  }

  /** Call once all children have been added and positioned. */
  protected fitHighlightToContent(): void {
    const highlight = this.highlight;
    if (!highlight) return;

    this.remove(highlight);
    this.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this);
    this.add(highlight);

    const size = new THREE.Vector3(0.6, 0.6, 0.2);
    const center = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getSize(size);
      box.getCenter(center);
      this.worldToLocal(center);
    }

    size.x = Math.max(size.x, 0.6);
    size.y = Math.max(size.y, 0.6);
    size.z = Math.max(size.z, 0.2);

    highlight.geometry.dispose();
    highlight.geometry = new THREE.BoxGeometry(
      size.x * 1.05,
      size.y * 1.05,
      size.z * 1.05,
    );
    highlight.position.copy(center);
    highlight.name = `${this.name}:highlight`;
  }

  /** Release GPU resources owned by this node (not shared ones). */
  dispose(): void {
    if (this.highlight) {
      this.highlight.geometry.dispose();
      this.highlight.material.dispose();
    }
  }

  private createHighlightMesh(color: ColorValue): HighlightMesh {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        color,
      }),
    );
    mesh.visible = false;
    return mesh;
  }
}
