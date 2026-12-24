import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { CameraPresetId, ConfigState, QualityLevel, SceneThemeId, ViewMode } from '../types';
import { Vehicle } from './vehicle';
import { Showroom } from './showroom';
import { CameraRig } from './cameraRig';

export interface ProjectedPin {
  id: string; x: number; y: number; visible: boolean;
}
export interface ProjectedNode {
  id: string; label: string; sub: string; x: number; y: number; visible: boolean; theme?: SceneThemeId;
}
export interface TourStatus {
  active: boolean; playing: boolean; index: number; elapsed: number; total: number;
  title: string; caption: string;
}

interface TourBeat {
  start: number; end: number; title: string; caption: string;
  preset?: CameraPresetId; pose?: { pos: [number, number, number]; target: [number, number, number]; fov: number };
  theme?: SceneThemeId; sweep?: boolean; lightshow?: boolean; rotate?: boolean;
}

const TOUR_BEATS: TourBeat[] = [
  { start: 0, end: 10, title: '以光为笔，雕塑风的方向', caption: '暗钛光环渐亮，猎装 GT 在 Ø7.2m 展台上显露全貌。', theme: 'halo', preset: 'hero', rotate: true },
  { start: 10, end: 25, title: '猎装流线 · 一体式雕塑肩线', caption: '0.22 Cd 低风阻车身比例，清漆高光随掠光滑过肩线。', preset: 'side', sweep: true, rotate: true },
  { start: 25, end: 40, title: '冰刃晶体灯组', caption: '三层折射灯腔与高亮 LED 光带，近看依然有清晰细节。', preset: 'front', lightshow: true },
  { start: 40, end: 60, title: '可持续材质的静谧座舱', caption: '半苯胺 Nappa 真皮、开孔木饰与环抱式氛围光带。', preset: 'cockpit' },
  { start: 60, end: 75, title: '一道尾灯，标记背影', caption: '贯穿式超红光尾灯带在蓝调海岸氛围下点亮。', preset: 'rear', theme: 'coast', lightshow: true },
  { start: 75, end: 90, title: '现在，把它调成你的颜色', caption: '回到主视觉机位——点击下方「开始定制」进入日光工坊。', preset: 'hero', theme: 'halo' },
];
const TOUR_TOTAL = 90;

export class Engine {
  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  private composerTarget!: THREE.WebGLRenderTarget;
  readonly cameraRig: CameraRig;
  showroom!: Showroom;
  vehicle!: Vehicle;
  ready = false;
  destroyed = false;
  contextLost = false;

  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private viewMode: ViewMode = 'landing';
  private config: ConfigState | null = null;
  private prevConfig: ConfigState | null = null;
  private qualityMode: QualityLevel = 'auto';
  private effectiveQuality: 'high' | 'medium' | 'low' = 'high';
  private lowFpsSeconds = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private pausedRender = false;

  onFps?: (fps: number, effective: string) => void;
  onContextLost?: () => void;
  onTour?: (status: TourStatus) => void;
  onThemeChange?: (theme: SceneThemeId) => void;

  // Tour state
  private tourActive = false;
  private tourPlaying = false;
  private tourTime = 0;
  private tourBeatIdx = -1;
  private tourNotifyTimer = 0;

  private proxyMeshes: { mesh: THREE.Mesh; action: string }[] = [];
  private raycaster = new THREE.Raycaster();

  constructor(private container: HTMLElement) {
    this.cameraRig = new CameraRig(document.createElement('canvas'), 1);
  }

  async init(onProgress?: (stage: string, ratio: number) => void, initialConfig?: ConfigState): Promise<void> {
    onProgress?.('正在初始化渲染管线…', 0.04);
    // Replace temporary canvas with real WebGL canvas
    const probe = this.cameraRig.camera;
    void probe;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'webgl-canvas';
    renderer.domElement.setAttribute('aria-label', 'VELORA S1 交互式 3D 汽车画布，拖拽旋转视角');
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextLost?.();
    });
    this.renderer = renderer;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    this.container.appendChild(renderer.domElement);

    // Rebuild cameraRig bound to real canvas
    const camRig = new CameraRig(renderer.domElement, w / h);
    (this as { cameraRig: CameraRig }).cameraRig = camRig;

    this.scene = new THREE.Scene();
    this.showroom = new Showroom(this.scene, renderer);
    onProgress?.('正在装配 Class-A 车身与内饰…', 0.15);
    this.vehicle = await Vehicle.load((ratio) => {
      onProgress?.('正在加载金属清漆与皮革法线…', 0.15 + ratio * 0.65);
    });
    this.vehicle.setCarWorldTransform(new THREE.Vector3(0, 0, 0), 0);
    this.scene.add(this.vehicle.group);

    camRig.bindVehicleHooks({
      onWindowDrop: (active) => this.vehicle?.setWindowDrop(active),
    });

    // Post-processing composer with MSAA render target
    this.buildComposer(w, h);

    if (initialConfig) {
      this.config = initialConfig;
      this.vehicle.applyConfig(initialConfig, null, false);
      this.vehicle.setTwoToneState(initialConfig.twoTone);
    }

    // Invisible low-poly click proxies for 3D part selection (no triangle brute force)
    this.buildClickProxies();

    this.applyQualityMode(this.qualityMode);
    this.ready = true;
    onProgress?.('正在点亮展厅光环…', 0.94);

    // Warm up shaders by rendering one frame before revealing
    this.cameraRig.goToPreset('hero', { instant: true });
    this.composer.render();
    onProgress?.('展厅已就绪', 1);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildComposer(w: number, h: number) {
    const samples = this.effectiveQuality === 'high' ? 4 : 0;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.cameraRig.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.26, 0.42, 1.12);
    composer.addPass(this.bloomPass);
    composer.addPass(new OutputPass());
    this.composer?.dispose();
    this.composer = composer;
    this.composerTarget = rt;
    this.composer.setSize(w, h);
  }

  private buildClickProxies() {
    const mat = new THREE.MeshBasicMaterial({ visible: false });
    const add = (geo: THREE.BufferGeometry, pos: [number, number, number], action: string) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      m.userData.action = action;
      this.vehicle.group.add(m);
      this.proxyMeshes.push({ mesh: m, action });
    };
    add(new THREE.BoxGeometry(1.75, 0.52, 3.4), [0, 0.72, 0.05], 'paint');
    add(new THREE.CylinderGeometry(0.56, 0.56, 0.4, 20).rotateZ(Math.PI / 2), [1.08, 0.54, 1.24], 'wheel');
    add(new THREE.CylinderGeometry(0.56, 0.56, 0.4, 20).rotateZ(Math.PI / 2), [-1.08, 0.54, 1.24], 'wheel');
    add(new THREE.CylinderGeometry(0.56, 0.56, 0.4, 20).rotateZ(Math.PI / 2), [1.08, 0.54, -1.52], 'wheel');
    add(new THREE.CylinderGeometry(0.56, 0.56, 0.4, 20).rotateZ(Math.PI / 2), [-1.08, 0.54, -1.52], 'wheel');
    this.vehicle.group.updateMatrixWorld(true);
  }

  /** 画布点击选车部位（区分拖拽与点击） */
  hitTestAction(clientX: number, clientY: number): string | null {
    if (!this.ready || this.cameraRig.inInterior) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.cameraRig.camera);
    const hits = this.raycaster.intersectObjects(this.proxyMeshes.map(p => p.mesh), false);
    if (!hits.length) return null;
    return (hits[0].object.userData.action as string) || null;
  }

  setViewMode(mode: ViewMode) {
    this.viewMode = mode;
    this.showroom.setRoamNodesVisible(mode === 'showroom');
    if (mode === 'landing') {
      this.cameraRig.setLandingIdle(true);
      this.cameraRig.setShift(window.innerWidth >= 960 ? -175 : 0, window.innerWidth >= 960 ? 10 : 42);
    } else if (mode === 'showroom') {
      this.cameraRig.setLandingIdle(false);
      this.cameraRig.setShift(0);
    } else {
      this.cameraRig.setLandingIdle(false);
      this.setTurntableSpin(false);
      this.vehicle.setCarWorldTransform(this.vehicle.group.position, 0);
      this.updateStudioProjectionShift();
    }
  }

  setPanelCompact(compact: boolean) {
    this.panelCompact = compact;
    this.updateStudioProjectionShift();
  }
  private panelCompact = false;

  private mobileSheetRatio = 0.5;
  setMobileSheetRatio(r: number) {
    this.mobileSheetRatio = r;
    this.updateStudioProjectionShift();
  }

  updateStudioProjectionShift() {
    const w = window.innerWidth;
    if (this.viewMode !== 'studio') { this.cameraRig.setShift(0, 0); return; }
    if (w < 960) {
      // Shift car upward into visible stage area above bottom sheet
      const visibleCenterRatio = (1 - this.mobileSheetRatio) * 0.5;
      const py = Math.round((0.5 - visibleCenterRatio) * window.innerHeight * 1.25);
      this.cameraRig.setShift(0, Math.max(20, py));
      return;
    }
    // Shift projected car right so center lands at ~60% viewport width
    this.cameraRig.setShift(this.panelCompact ? 10 : -40, -24);
  }

  setConfig(cfg: ConfigState, animate = true) {
    if (!this.ready) { this.config = cfg; return; }
    this.prevConfig = this.config ? { ...this.config, packs: [...this.config.packs] } : null;
    this.config = cfg;
    this.vehicle.applyConfig(cfg, this.prevConfig, animate);
    this.vehicle.setTwoToneState(cfg.twoTone);
  }

  goCamera(id: CameraPresetId, opts?: { duration?: number; onDone?: () => void }) {
    if (!this.ready) return;
    let pos: [number, number, number] | undefined;
    let target: [number, number, number] | undefined;
    if (id === 'wheel') {
      const p = this.vehicle.getWheelMacroPose();
      const wp = this.vehicle.group.localToWorld(p.pos.clone());
      const wt = this.vehicle.group.localToWorld(p.target.clone());
      pos = [wp.x, wp.y, wp.z]; target = [wt.x, wt.y, wt.z];
    } else if (id === 'cockpit') {
      const p = this.vehicle.getInteriorPose('driver');
      const wp = this.vehicle.group.localToWorld(p.pos.clone());
      const wt = this.vehicle.group.localToWorld(p.target.clone());
      pos = [wp.x, wp.y, wp.z]; target = [wt.x, wt.y, wt.z];
    } else if (id === 'rearSeat') {
      const p = this.vehicle.getInteriorPose('rear');
      const wp = this.vehicle.group.localToWorld(p.pos.clone());
      const wt = this.vehicle.group.localToWorld(p.target.clone());
      pos = [wp.x, wp.y, wp.z]; target = [wt.x, wt.y, wt.z];
    }
    this.cameraRig.setShowcaseRotate(false);
    if (id === 'cockpit' || id === 'rearSeat' || id === 'wheel') {
      this.cameraRig.setShift(0, 0);
    } else if (this.viewMode === 'studio') {
      this.updateStudioProjectionShift();
    } else if (this.viewMode === 'landing') {
      this.cameraRig.setShift(window.innerWidth >= 960 ? -175 : 0, window.innerWidth >= 960 ? 10 : 42);
    }
    this.cameraRig.goToPreset(id, { ...opts, posOverride: pos, targetOverride: target });
  }

  setSceneTheme(theme: SceneThemeId, immediate = false) {
    if (!this.ready) return;
    this.showroom.setTheme(theme, immediate);
    this.vehicle.setHeadlightBase(this.showroom.targetHeadlightBase);
  }

  setInteriorCabinState(active: boolean) {
    this.vehicle?.setCabinFocus(active);
  }

  setTurntableSpin(on: boolean) {
    this.spinTurntable = on;
  }
  private spinTurntable = false;

  setAirStance(delta: number) {
    this.vehicle?.setAirStance(delta);
  }

  applyQualityMode(mode: QualityLevel) {
    this.qualityMode = mode;
    const effective: 'high' | 'medium' | 'low' = mode === 'auto' ? this.effectiveQuality : mode === 'low' ? 'low' : mode === 'medium' ? 'medium' : 'high';
    this.applyEffectiveQuality(effective);
  }

  get qualityLabel() {
    const map = { high: '高', medium: '均衡', low: '省电' } as const;
    return (this.qualityMode === 'auto' ? '自动·' : '') + map[this.effectiveQuality];
  }

  get currentEffectiveQuality() { return this.effectiveQuality; }

  private applyEffectiveQuality(level: 'high' | 'medium' | 'low') {
    if (!this.renderer) return;
    this.effectiveQuality = level;
    const dpr = level === 'high' ? Math.min(window.devicePixelRatio, 1.5) : level === 'medium' ? Math.min(window.devicePixelRatio, 1.2) : 1.0;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = level !== 'low';
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.showroom?.applyQuality(level);
    this.buildComposer(w, h);
    this.bloomPass.enabled = level !== 'low';
  }

  get fps() { return this.currentFps; }

  resize() {
    if (!this.ready || !this.renderer) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.cameraRig.resize(w, h);
    this.updateStudioProjectionShift();
  }

  // Guided tour control
  startTour() {
    this.tourActive = true; this.tourPlaying = true; this.tourTime = 0; this.tourBeatIdx = -1;
    this.showroom.setRoamNodesVisible(false);
    this.emitTour();
  }
  pauseTour() { this.tourPlaying = false; this.emitTour(); }
  resumeTour() { this.tourPlaying = true; this.emitTour(); }
  stopTour() {
    this.tourActive = false; this.tourPlaying = false;
    this.cameraRig.setShowcaseRotate(false);
    this.showroom.setRoamNodesVisible(this.viewMode === 'showroom');
    this.onTour?.({ active: false, playing: false, index: 0, elapsed: 0, total: TOUR_TOTAL, title: '', caption: '' });
  }
  jumpTour(index: number) {
    if (!this.tourActive) return;
    const i = Math.max(0, Math.min(TOUR_BEATS.length - 1, index));
    this.tourTime = TOUR_BEATS[i].start + 0.01;
    this.tourPlaying = true;
    this.applyTourBeat(i);
    this.emitTour();
  }

  private applyTourBeat(i: number) {
    this.tourBeatIdx = i;
    const b = TOUR_BEATS[i];
    if (b.theme && this.showroom.theme !== b.theme) this.setSceneTheme(b.theme);
    if (b.preset) this.goCamera(b.preset, { duration: 2.0 });
    this.cameraRig.setShowcaseRotate(!!b.rotate);
    if (b.sweep) this.vehicle.triggerSweep();
    if (b.lightshow) this.vehicle.triggerLightShow();
  }

  private emitTour() {
    this.onTour?.({
      active: this.tourActive, playing: this.tourPlaying, index: Math.max(0, this.tourBeatIdx),
      elapsed: this.tourTime, total: TOUR_TOTAL,
      title: this.tourBeatIdx >= 0 ? TOUR_BEATS[this.tourBeatIdx].title : '',
      caption: this.tourBeatIdx >= 0 ? TOUR_BEATS[this.tourBeatIdx].caption : '',
    });
  }

  private loop = (now: number) => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost || this.pausedRender) { this.lastTime = now; return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Tour progression
    if (this.tourActive && this.tourPlaying) {
      this.tourTime = Math.min(TOUR_TOTAL, this.tourTime + dt);
      const idx = TOUR_BEATS.findIndex(b => this.tourTime >= b.start && this.tourTime < b.end);
      const targetIdx = idx === -1 ? TOUR_BEATS.length - 1 : idx;
      if (targetIdx !== this.tourBeatIdx) this.applyTourBeat(targetIdx);
      this.tourNotifyTimer += dt;
      if (this.tourNotifyTimer > 0.12) { this.tourNotifyTimer = 0; this.emitTour(); }
      if (this.tourTime >= TOUR_TOTAL) {
        this.tourActive = false; this.tourPlaying = false;
        this.cameraRig.setShowcaseRotate(false);
        this.showroom.setRoamNodesVisible(this.viewMode === 'showroom');
        this.emitTour();
      }
    }

    // Turntable rotation (rotates car group around vertical axis)
    if (this.spinTurntable && !this.cameraRig.inInterior) {
      this.vehicle.group.rotation.y += dt * 0.14;
    }

    this.showroom.update(dt, this.elapsed);
    this.vehicle.update(dt, this.elapsed);
    this.cameraRig.update(dt);

    this.composer.render();

    // FPS & auto quality downgrade
    this.fpsFrames++; this.fpsTimer += dt;
    if (this.fpsTimer >= 1.0) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0; this.fpsTimer = 0;
      this.onFps?.(this.currentFps, this.qualityLabel);
      if (this.qualityMode === 'auto') {
        if (this.currentFps < 26 && this.effectiveQuality !== 'low') {
          this.lowFpsSeconds += 1;
          if (this.lowFpsSeconds >= 3.5) {
            this.lowFpsSeconds = 0;
            this.applyEffectiveQuality(this.effectiveQuality === 'high' ? 'medium' : 'low');
          }
        } else {
          this.lowFpsSeconds = Math.max(0, this.lowFpsSeconds - 1);
        }
      }
    }
  };

  /** 计算热点屏幕坐标（带车身盒体遮挡剔除与出画剔除） */
  getHotspots(): ProjectedPin[] {
    if (!this.ready) return [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const camPos = this.cameraRig.camera.position;
    const out: ProjectedPin[] = [];
    const defs: { id: string; kind: 'headlight' | 'wheel' | 'roof' | 'taillight' | 'cabin' }[] = [
      { id: 'headlight', kind: 'headlight' }, { id: 'wheel', kind: 'wheel' }, { id: 'roof', kind: 'roof' }, { id: 'taillight', kind: 'taillight' }, { id: 'cabin', kind: 'cabin' },
    ];
    for (const d of defs) {
      const world = this.vehicle.getHotspotWorld(d.kind);
      const projected = world.clone().project(this.cameraRig.camera);
      const x = (projected.x * 0.5 + 0.5) * w;
      const y = (-projected.y * 0.5 + 0.5) * h;
      let visible = projected.z < 1 && projected.z > -1 && x > 40 && x < w - 40 && y > 90 && y < h - 80;
      if (visible && d.id !== 'cabin' && this.vehicle.isPointOccludedByBody(world, camPos)) visible = false;
      // Interior view: hide exterior pins
      if (this.cameraRig.inInterior) visible = false;
      out.push({ id: d.id, x, y, visible });
    }
    return out;
  }

  getRoamNodes(): ProjectedNode[] {
    if (!this.ready || this.viewMode !== 'showroom' || this.tourActive || this.cameraRig.inInterior) return [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return this.showroom.getNodeScreenPositions(this.cameraRig.camera, w, h)
      .map(p => ({ id: p.id, label: p.label, sub: p.sub, x: p.x, y: p.y, visible: p.visible, theme: p.node.theme }));
  }

  /** 导出高清 3D 画面截图（不含 DOM UI） */
  captureCanvasDataUrl(): string {
    if (!this.ready) return '';
    const prevRatio = this.renderer.getPixelRatio();
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const w = prevSize.x, h = prevSize.y;
    const targetW = Math.min(2200, Math.round(w * 2));
    const targetH = Math.round(targetW * (h / w));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(targetW, targetH, false);
    this.composer.setSize(targetW, targetH);
    this.composer.render();
    const url = this.renderer.domElement.toDataURL('image/png');
    // Restore
    this.renderer.setPixelRatio(prevRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.render();
    return url;
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    this.renderer?.dispose();
  }
}
