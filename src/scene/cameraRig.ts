import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraPreset, CameraPresetId } from '../types';
import { CAMERA_PRESETS } from '../data/config';

interface TweenState {
  startPos: THREE.Vector3; endPos: THREE.Vector3; ctrlPos: THREE.Vector3;
  startTarget: THREE.Vector3; endTarget: THREE.Vector3;
  startFov: number; endFov: number;
  duration: number; elapsed: number;
  targetInterior: boolean; entering: boolean;
  onDone?: () => void;
}

const EASE = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private tween: TweenState | null = null;
  private interiorMode = false;
  private currentBaseFov = 35;
  private shiftPx = 0;
  private shiftYpx = 0;
  private reducedMotion = false;
  private showcaseRotate = false;
  private landingIdleRotate = false;
  private baseInteriorAzimuth = 0;
  private minDistOverride: number | null = null;
  onUserInteract?: () => void;

  constructor(private canvas: HTMLElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(35, aspect, 0.08, 500);
    this.camera.position.set(5.4, 1.85, 6.5);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0.62, 0.1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.3;
    this.controls.maxDistance = 11.5;
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(54);
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(87.5);
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;
    this.controls.autoRotateSpeed = 0.65;
    this.controls.update();

    const stopTween = () => {
      if (this.tween) { this.tween = null; this.onUserInteract?.(); }
    };
    canvas.addEventListener('pointerdown', stopTween, { capture: true, passive: true });
    canvas.addEventListener('wheel', stopTween, { capture: true, passive: true });

    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  get inInterior() { return this.interiorMode; }
  get isTweening() { return this.tween !== null; }

  getPresetList() { return CAMERA_PRESETS; }

  getPreset(id: CameraPresetId): CameraPreset {
    return CAMERA_PRESETS.find(p => p.id === id) || CAMERA_PRESETS[0];
  }

  setLandingIdle(on: boolean) {
    this.landingIdleRotate = on;
    this.updateAutoRotate();
  }

  setShowcaseRotate(on: boolean) {
    this.showcaseRotate = on;
    this.updateAutoRotate();
  }

  get showcaseOn() { return this.showcaseRotate; }

  private updateAutoRotate() {
    this.controls.autoRotate = !this.interiorMode && (this.showcaseRotate || this.landingIdleRotate);
  }

  setShift(px: number, py = this.shiftYpx) {
    if (Math.abs(this.shiftPx - px) < 1 && Math.abs(this.shiftYpx - py) < 1) return;
    this.shiftPx = px;
    this.shiftYpx = py;
    this.applyViewOffset();
  }

  setVerticalShift(py: number) {
    this.setShift(this.shiftPx, py);
  }

  private applyViewOffset(w?: number, h?: number) {
    const width = w || this.canvas.clientWidth || window.innerWidth;
    const height = h || this.canvas.clientHeight || window.innerHeight;
    if (this.shiftPx === 0 && this.shiftYpx === 0) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(width, height, this.shiftPx, this.shiftYpx, width, height);
    }
    this.camera.updateProjectionMatrix();
  }

  private computeFov(baseFov: number): number {
    const aspect = this.camera.aspect || 1.6;
    if (aspect >= 1.15 || this.interiorMode) return baseFov;
    const factor = Math.min(1.85, 1.45 / Math.max(0.38, aspect));
    return Math.min(68, baseFov * factor);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    if (!this.tween) this.camera.fov = this.computeFov(this.currentBaseFov);
    this.applyViewOffset(w, h);
  }

  goToPreset(idOrPreset: CameraPresetId | CameraPreset, opts?: { duration?: number; instant?: boolean; onDone?: () => void; targetOverride?: [number, number, number]; posOverride?: [number, number, number] }) {
    const p = typeof idOrPreset === 'string' ? this.getPreset(idOrPreset) : idOrPreset;
    const targetPos = opts?.posOverride ? new THREE.Vector3(...opts.posOverride) : new THREE.Vector3(...p.pos);
    const targetLook = opts?.targetOverride ? new THREE.Vector3(...opts.targetOverride) : new THREE.Vector3(...p.target);
    const targetInterior = !!p.interior;
    this.minDistOverride = !targetInterior && (typeof idOrPreset === 'string' ? idOrPreset : idOrPreset.id) === 'wheel' ? 1.15 : null;
    this.currentBaseFov = p.fov;
    const resolvedFov = this.computeFov(p.fov);
    const dur = this.reducedMotion ? Math.min(0.35, p.duration) : opts?.duration ?? p.duration;

    if (opts?.instant || dur <= 0.01) {
      this.tween = null;
      this.camera.position.copy(targetPos);
      this.controls.target.copy(targetLook);
      this.camera.fov = resolvedFov;
      this.interiorMode = targetInterior;
      this.applyNearAndOrbit();
      this.controls.update();
      opts?.onDone?.();
      return;
    }

    const entering = targetInterior && !this.interiorMode;
    const exiting = !targetInterior && this.interiorMode;
    const startPos = this.camera.position.clone();
    const mid = startPos.clone().add(targetPos).multiplyScalar(0.5);
    // Curve path outward so fly-through passes cleanly through side window
    const ctrlPos = mid.clone();
    if (entering || exiting) {
      ctrlPos.x += 1.25;
      ctrlPos.y += 0.55;
      ctrlPos.z += 0.15;
    } else {
      // Gentle orbital arc lift for exterior moves
      ctrlPos.y += Math.min(1.2, startPos.distanceTo(targetPos) * 0.08);
      const lateral = new THREE.Vector3().subVectors(targetPos, startPos).cross(new THREE.Vector3(0, 1, 0)).normalize();
      if (startPos.distanceTo(targetPos) > 2) ctrlPos.addScaledVector(lateral, Math.min(1.1, startPos.distanceTo(targetPos) * 0.06));
    }

    this.tween = {
      startPos, endPos: targetPos, ctrlPos,
      startTarget: this.controls.target.clone(), endTarget: targetLook,
      startFov: this.camera.fov, endFov: resolvedFov,
      duration: dur, elapsed: 0, targetInterior, entering,
      onDone: opts?.onDone,
    };
    // Switch interior orbit constraints halfway when entering, immediately when exiting
    if (entering) { this.tween.onDone = opts?.onDone; }
  }

  goToPose(pos: [number, number, number], target: [number, number, number], fov = 46, duration = 2.0, onDone?: () => void) {
    this.goToPreset({ id: 'hero', label: '', shortLabel: '', pos, target, fov, duration }, { duration, onDone });
  }

  private applyNearAndOrbit() {
    this.camera.near = this.interiorMode ? 0.025 : 0.08;
    this.camera.updateProjectionMatrix();
    if (this.interiorMode) {
      this.controls.minDistance = 0.15;
      this.controls.maxDistance = 2.8;
      this.controls.minPolarAngle = THREE.MathUtils.degToRad(42);
      this.controls.maxPolarAngle = THREE.MathUtils.degToRad(108);
      const dx = this.camera.position.x - this.controls.target.x;
      const dz = this.camera.position.z - this.controls.target.z;
      this.baseInteriorAzimuth = Math.atan2(dx, dz);
    } else {
      this.controls.minDistance = this.minDistOverride ?? 4.3;
      this.controls.maxDistance = 11.5;
      this.controls.minPolarAngle = THREE.MathUtils.degToRad(54);
      this.controls.maxPolarAngle = THREE.MathUtils.degToRad(87.5);
    }
    this.updateAutoRotate();
  }

  private onWindowDrop?: (active: boolean) => void;
  bindVehicleHooks(hooks: { onWindowDrop: (active: boolean) => void; onNearChange?: (near: number) => void }) {
    this.onWindowDrop = hooks.onWindowDrop;
  }

  update(dt: number): boolean {
    let moving = false;
    if (this.tween) {
      moving = true;
      const tw = this.tween;
      tw.elapsed += dt;
      const rawT = Math.min(1, tw.elapsed / tw.duration);
      const e = EASE(rawT);

      // Quadratic Bezier position
      const inv = 1 - e;
      this.camera.position.set(0, 0, 0)
        .addScaledVector(tw.startPos, inv * inv)
        .addScaledVector(tw.ctrlPos, 2 * inv * e)
        .addScaledVector(tw.endPos, e * e);
      this.controls.target.copy(tw.startTarget).lerp(tw.endTarget, e);
      this.camera.fov = THREE.MathUtils.lerp(tw.startFov, tw.endFov, e);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.controls.target);

      if (tw.entering) {
        if (rawT > 0.04) this.onWindowDrop?.(true);
      } else if (this.interiorMode && !tw.targetInterior) {
        if (rawT >= 0.62) this.onWindowDrop?.(false);
      }

      if (rawT >= 1) {
        const done = tw.onDone;
        this.tween = null;
        this.interiorMode = tw.targetInterior;
        if (!this.interiorMode) this.onWindowDrop?.(false);
        this.camera.fov = tw.endFov;
        this.camera.updateProjectionMatrix();
        this.applyNearAndOrbit();
        this.camera.position.copy(tw.endPos);
        this.controls.target.copy(tw.endTarget);
        this.camera.lookAt(this.controls.target);
        this.controls.update();
        this.camera.position.copy(tw.endPos);
        this.camera.lookAt(tw.endTarget);
        done?.();
      }
    }

    if (!this.tween) this.controls.update();

    // Keep interior view rotation comfortable around forward view
    if (this.interiorMode && !this.tween) {
      const az = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
      let delta = az - this.baseInteriorAzimuth;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > 1.15) {
        const clamped = this.baseInteriorAzimuth + Math.sign(delta) * 1.15;
        const r = this.camera.position.distanceTo(this.controls.target);
        const yOff = this.camera.position.y - this.controls.target.y;
        const horiz = Math.sqrt(Math.max(0.01, r * r - yOff * yOff));
        this.camera.position.set(this.controls.target.x + Math.sin(clamped) * horiz, this.controls.target.y + yOff, this.controls.target.z + Math.cos(clamped) * horiz);
        this.camera.lookAt(this.controls.target);
      }
    }

    // Hall wall containment for exterior camera
    if (!this.interiorMode) {
      const hx = this.camera.position.x, hz = this.camera.position.z;
      const r = Math.hypot(hx, hz);
      if (r > 13.4) { this.camera.position.x = (hx / r) * 13.4; this.camera.position.z = (hz / r) * 13.4; }
      if (this.camera.position.y < 0.3) this.camera.position.y = 0.3;
    }
    return moving;
  }
}
