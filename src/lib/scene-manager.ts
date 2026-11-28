import * as THREE from "three";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { CameraRig } from "$lib/camera-rig";
import { InteractionManager } from "$lib/interaction-manager";
import { LabelSet } from "$lib/labels";
import { Model } from "$lib/objects/model";
import { NeuronResources } from "$lib/objects/neuron";
import {
  resolveOptions,
  type CameraMode,
  type ModelNode,
  type Nn3dCallbacks,
  type Nn3dVisualOptions,
  type ResolvedOptions,
} from "$lib/types";

export type SceneManagerConfig = Nn3dVisualOptions & {
  models: ModelNode[];
  /**
   * Callbacks, either as an object or as a getter that is read on every
   * event (handy when they may change after construction).
   */
  callbacks?: Nn3dCallbacks | (() => Nn3dCallbacks);
} & Nn3dCallbacks;

const HANDLER_KEYS = [
  "onNothingSelect",
  "onModelSelect",
  "onLayerSelect",
  "onNeuronSelect",
  "onHover",
] as const;
const CALLBACK_KEYS = ["callbacks", ...HANDLER_KEYS] as const;

const MAX_PIXEL_RATIO = 2;
const MAX_FRAME_DELTA = 0.1; // seconds

/**
 * Framework-agnostic core: owns the renderer, scene, camera and render loop
 * and renders `models` into `container`.
 */
export class SceneManager {
  private readonly container: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly rootGroup = new THREE.Group();
  private readonly rig: CameraRig;
  private readonly interaction: InteractionManager;
  private getCallbacks: () => Nn3dCallbacks = () => ({});

  private options: ResolvedOptions;
  private modelNodes: ModelNode[];
  private modelsKey: string;

  private models: Model[] = [];
  private resources: NeuronResources | null = null;
  private background: THREE.Mesh<
    THREE.PlaneGeometry,
    THREE.MeshBasicMaterial
  > | null = null;

  private labelRenderer: CSS2DRenderer | null = null;
  private labels: LabelSet | null = null;

  private resizeObserver: ResizeObserver | null = null;
  private visibilityObserver: IntersectionObserver | null = null;
  private inViewport = true;

  private frameId = 0;
  private running = false;
  private lastFrame = 0;
  private elapsed = 0;
  private disposed = false;

  constructor(container: HTMLElement, config: SceneManagerConfig) {
    this.container = container;
    this.options = resolveOptions(config);
    this.modelNodes = config.models;
    this.modelsKey = JSON.stringify(config.models);

    this.setCallbacks(config);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
    );
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.outline = "none";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", this.options.ariaLabel);
    container.appendChild(canvas);

    // Scene
    this.setupLights();
    this.scene.add(this.rootGroup);

    const { width, height } = this.size();
    this.rig = new CameraRig({
      rootGroup: this.rootGroup,
      viewportWidth: width,
      viewportHeight: height,
      fov: 70,
      near: 0.1,
      far: 200,
      reducedMotion: this.options.reducedMotion,
    });

    this.interaction = new InteractionManager({
      rig: this.rig,
      element: canvas,
      models: this.models,
      callbacks: () => this.getCallbacks(),
      onFocusChange: (mode, focused) => this.labels?.update(mode, focused),
    });

    this.build();
    this.setLabelsEnabled(this.options.showLabels);
    this.applySize();
    this.rig.focusOverview();
    this.observe();
    this.start();
  }

  // ------------------------------------------------------------ public API

  /**
   * Navigate by ids. Returns `false` if any id was not found.
   * Layer/neuron ids are resolved inside their parent.
   */
  goto(
    modelId: string | null = null,
    layerId: string | null = null,
    neuronId: string | null = null,
  ): boolean {
    return this.interaction.goto(modelId, layerId, neuronId);
  }

  /** Go one level up the hierarchy. */
  back(): void {
    this.interaction.back();
  }

  getCurrentMode(): CameraMode {
    return this.interaction.getCurrentMode();
  }

  /**
   * Apply new options. Rebuilds the networks only when something that
   * affects geometry or materials changed.
   */
  update(config: Partial<SceneManagerConfig>): void {
    if (this.disposed) return;

    const next = resolveOptions({ ...this.options, ...config });
    const models = config.models ?? this.modelNodes;
    const modelsKey =
      config.models === undefined ? this.modelsKey : JSON.stringify(models);

    const needsRebuild =
      modelsKey !== this.modelsKey ||
      (
        [
          "background",
          "neuronOutColor",
          "neuronInColor",
          "neuronFogColor",
          "lineColor",
          "pulseColor",
          "highlightColor",
          "neuronSpacing",
          "layerSpacing",
          "modelGap",
          "reducedMotion",
        ] as const
      ).some((k) => !sameValue(next[k], this.options[k]));

    const labelsChanged = next.showLabels !== this.options.showLabels;

    if (CALLBACK_KEYS.some((k) => k in config)) this.setCallbacks(config);

    this.options = next;
    this.modelNodes = models;
    this.modelsKey = modelsKey;

    this.renderer.domElement.setAttribute("aria-label", next.ariaLabel);
    this.rig.reducedMotion = next.reducedMotion;

    if (needsRebuild) {
      this.build();
      this.rig.focusOverview();
    }
    if (needsRebuild || labelsChanged) {
      this.setLabelsEnabled(next.showLabels);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.stop();
    this.resizeObserver?.disconnect();
    this.visibilityObserver?.disconnect();
    window.removeEventListener("resize", this.handleResize);
    document.removeEventListener("visibilitychange", this.handleVisibility);

    this.interaction.dispose();
    this.rig.dispose();
    this.setLabelsEnabled(false);
    this.clearModels();

    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private setCallbacks(config: Partial<SceneManagerConfig>): void {
    const cb = config.callbacks;
    if (typeof cb === "function") {
      this.getCallbacks = cb;
      return;
    }
    const merged: Nn3dCallbacks = { ...cb };
    for (const k of HANDLER_KEYS) {
      if (config[k]) Object.assign(merged, { [k]: config[k] });
    }
    this.getCallbacks = () => merged;
  }

  // ------------------------------------------------------------- building

  private setupLights(): void {
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    dirLight.position.set(3, 5, 8);
    this.scene.add(dirLight);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  }

  private build(): void {
    this.clearModels();

    const o = this.options;
    const resources = new NeuronResources(
      o.neuronOutColor,
      o.neuronInColor,
      o.neuronFogColor,
      o.pulseColor,
    );
    this.resources = resources;

    this.models = this.modelNodes.map(
      (node) =>
        new Model(node, {
          neuronSpacing: o.neuronSpacing,
          layerSpacing: o.layerSpacing,
          lineColor: o.lineColor,
          highlightColor: o.highlightColor,
          resources,
          reducedMotion: o.reducedMotion,
        }),
    );

    this.layoutHorizontally(o.modelGap);
    for (const m of this.models) this.rootGroup.add(m);

    if (o.background) this.createBackground(o.background);
    this.interaction.setModels(this.models);
  }

  private clearModels(): void {
    this.labels?.dispose();
    this.labels = null;

    for (const m of this.models) {
      m.dispose();
      m.removeFromParent();
    }
    this.models = [];

    this.resources?.dispose();
    this.resources = null;

    if (this.background) {
      this.background.geometry.dispose();
      this.background.material.map?.dispose();
      this.background.material.dispose();
      this.background.removeFromParent();
      this.background = null;
    }
  }

  private layoutHorizontally(gap: number): void {
    const widths = this.models.map((m) => {
      const box = new THREE.Box3().setFromObject(m);
      return box.getSize(new THREE.Vector3()).x || 10;
    });
    const total =
      widths.reduce((acc, w) => acc + w, 0) +
      gap * Math.max(0, widths.length - 1);

    let cursor = -total / 2;
    this.models.forEach((m, i) => {
      m.position.set(cursor + widths[i] / 2, 0, 0);
      cursor += widths[i] + gap;
    });
  }

  /** A textured plane behind the networks. */
  private createBackground(url: string): void {
    this.rootGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.rootGroup);
    const size = box.isEmpty()
      ? new THREE.Vector3(10, 10, 0)
      : box.getSize(new THREE.Vector3());
    const center = box.isEmpty()
      ? new THREE.Vector3()
      : box.getCenter(new THREE.Vector3());

    const texture = new THREE.TextureLoader().load(url);
    texture.colorSpace = THREE.SRGBColorSpace;

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry((size.x || 10) * 10, (size.y || 10) * 10),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    mesh.position.set(center.x, center.y, -20);
    mesh.raycast = () => undefined;
    this.background = mesh;
    this.scene.add(mesh);
  }

  private setLabelsEnabled(enabled: boolean): void {
    this.labels?.dispose();
    this.labels = null;

    if (!enabled) {
      this.labelRenderer?.domElement.remove();
      this.labelRenderer = null;
      return;
    }

    if (!this.labelRenderer) {
      this.labelRenderer = new CSS2DRenderer();
      const el = this.labelRenderer.domElement;
      el.style.position = "absolute";
      el.style.inset = "0";
      el.style.pointerEvents = "none";
      if (getComputedStyle(this.container).position === "static") {
        this.container.style.position = "relative";
      }
      this.container.appendChild(el);
      const { width, height } = this.size();
      this.labelRenderer.setSize(width, height);
    }

    this.labels = new LabelSet(this.models);
    this.labels.update(
      this.interaction.getCurrentMode(),
      this.interaction.getFocused(),
    );
  }

  // ------------------------------------------------------ size & visibility

  private size(): { width: number; height: number } {
    return {
      width: this.container.clientWidth,
      height: this.container.clientHeight,
    };
  }

  private applySize(): void {
    const { width, height } = this.size();
    this.rig.resize(width, height);
    this.renderer.setSize(width, height);
    this.labelRenderer?.setSize(width, height);
  }

  private readonly handleResize = (): void => {
    this.applySize();
    this.interaction.refocus();
  };

  private readonly handleVisibility = (): void => {
    this.syncRunning();
  };

  private observe(): void {
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener("resize", this.handleResize);
    }

    if (typeof IntersectionObserver !== "undefined") {
      this.visibilityObserver = new IntersectionObserver((entries) => {
        this.inViewport = entries.some((e) => e.isIntersecting);
        this.syncRunning();
      });
      this.visibilityObserver.observe(this.container);
    }

    document.addEventListener("visibilitychange", this.handleVisibility);
  }

  // ----------------------------------------------------------- render loop

  private syncRunning(): void {
    if (this.inViewport && !document.hidden) this.start();
    else this.stop();
  }

  private start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.frameId = requestAnimationFrame(this.loop);
  }

  private stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
  }

  private readonly loop = (now: number): void => {
    if (!this.running) return;
    this.frameId = requestAnimationFrame(this.loop);

    const delta = Math.min(
      Math.max((now - this.lastFrame) / 1000, 0),
      MAX_FRAME_DELTA,
    );
    this.lastFrame = now;
    this.elapsed += delta;

    for (const m of this.models) m.tick(this.elapsed, delta);
    this.rig.update();
    this.renderer.render(this.scene, this.rig.camera);
    this.labelRenderer?.render(this.scene, this.rig.camera);
  };
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof THREE.Color && b instanceof THREE.Color) return a.equals(b);
  return a === b;
}
