import * as THREE from 'three';
import type { CameraPresetId, ConfigState, QualityLevel, SavedConfig, SceneThemeId, StepId, ViewMode } from '../types';
import {
  CALIPERS, CURATED_PRESETS, DEFAULT_CONFIG, INTERIORS, PACKS, PAINTS, SCENES, STEPS, TRIMS, WHEELS,
  applyPatch, computeQuote, configSignature, decodeConfig, detectConflict, encodeConfig, formatDelta, formatMoney,
  getCaliper, getInterior, getPaint, getTrim, getWheel, normalizeConfig, shortConfigCode, viewFromHash,
} from '../data/config';
import { Engine } from '../scene/engine';
import { sound } from '../audio/sound';
import { brandLogo, icon } from './icons';
import { renderCamDock, renderLandingHud, renderShowroomHud, renderStepBody, renderStudioHud, renderStudioSummaryCard } from './templates';
import {
  CITY_STORES, TIME_SLOTS, getBookingDates, modalShell, renderBookingModal, renderConflictModal, renderSavedModal, renderSettingsModal, renderShareModal,
  type BookingForm, type BookingRecord,
} from './modalTemplates';
import { composePoster } from './poster';
import { esc } from './templates';

const LS_SAVED = 'velora.saved.v1';
const LS_BOOKINGS = 'velora.bookings.v1';

interface HotspotMeta {
  id: string; title: string; sub: string; body: string; step: StepId; cam: CameraPresetId; cta: string;
}
const HOTSPOT_META: Record<string, HotspotMeta> = {
  headlight: { id: 'headlight', title: '冰刃晶体大灯', sub: '多层棱镜折射灯腔', body: '独立 LED 导光条与熏黑底座分层建模，近看可见剔透折光细节。', step: 'paint', cam: 'front', cta: '定制外观车漆' },
  wheel: { id: 'wheel', title: '锻造轮毂与制动', sub: '20 / 21 / 22" · 4 色卡钳', body: 'CNC 锻造铝圈配打孔通风盘与烤漆卡钳，换装时带空悬举升动画。', step: 'wheel', cam: 'wheel', cta: '定制轮毂卡钳' },
  roof: { id: 'roof', title: '低风阻猎装车顶', sub: '一体化天幕 · 双拼顶可选', body: '溜背曲线与隐藏式激光雷达基座融为一体，支持高光黑悬浮顶选装。', step: 'interior', cam: 'top', cta: '设置车顶与内饰' },
  cabin: { id: 'cabin', title: 'Nappa 真皮与木饰', sub: '3 套主题 · 环抱氛围灯', body: '半苯胺真皮保留细腻颗粒法线，搭配开孔木饰与拉丝金属饰条。', step: 'interior', cam: 'cockpit', cta: '定制内饰主题' },
  taillight: { id: 'taillight', title: '贯穿式尾灯带', sub: '超红光导光条', body: '解锁流水点亮序列，在海岸暮色与暗钛展厅中尤为醒目。', step: 'pack', cam: 'rear', cta: '查看灯光套件' },
};

type ModalState =
  | { type: 'share'; tab: 'link' | 'poster' }
  | { type: 'saved' }
  | { type: 'booking'; view: 'form' | 'success' | 'records'; record?: BookingRecord }
  | { type: 'conflict' }
  | { type: 'settings' }
  | null;

function cloneCfg(c: ConfigState): ConfigState { return { ...c, packs: [...c.packs] }; }

export class VeloraApp {
  root: HTMLElement;
  engine: Engine | null = null;
  view: ViewMode = 'landing';
  step: StepId = 'trim';
  theme: SceneThemeId = 'halo';
  config: ConfigState = cloneCfg(DEFAULT_CONFIG);
  undoStack: ConfigState[] = [];
  redoStack: ConfigState[] = [];

  activeCam: CameraPresetId | null = 'hero';
  orbitOn = false;
  hotspotsVisible = true;
  activeHotspot: string | null = null;
  spinTurntable = false;
  panelCompact = false;
  mobileDetent: 'peek' | 'half' | 'full' = 'half';
  expandedPack: string | null = null;
  stance = 0;
  financeRatio = 0.3;
  financeTerm = 36;
  sceneMenuOpen = false;
  qualityMenuOpen = false;
  snapshotBanner = false;
  fallbackMode = false;
  reduceMotion = false;

  modal: ModalState = null;
  private conflictPatch: Partial<ConfigState> | null = null;
  private conflictPrompt: ReturnType<typeof detectConflict> = null;
  private savedList: SavedConfig[] = [];
  private confirmDeleteId: string | null = null;
  private compareMode = false;
  private compareIds: string[] = [];
  private shareTab: 'link' | 'poster' = 'link';
  private posterUrl: string | null = null;
  private posterLoading = false;
  private bookingForm: BookingForm = { city: '上海', store: CITY_STORES['上海'][0], date: getBookingDates()[0].value, slot: '14:00', name: '', phone: '', agree: false };
  private bookingErrors: Partial<Record<string, string>> = {};
  private bookingRecords: BookingRecord[] = [];
  private privacyOpen = false;
  private bookingBusy = false;

  private currentQuality: QualityLevel = 'auto';
  private currentFps = 60;
  private displayedTotal = 0;
  private priceRaf = 0;
  private overlayRaf = 0;
  private lastTourActive = false;
  private pinCache: { id: string; el: HTMLElement }[] = [];
  private nodeCache: { id: string; el: HTMLElement }[] = [];
  private loadedFromShare = false;
  private bookingSubmitting = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.displayedTotal = computeQuote(this.config).total;
    this.loadLocalData();
    this.restoreFromUrl(true);
    this.mountShell();
    this.renderAllStatic();
    this.bindEvents();
    this.startOverlayLoop();
  }

  private loadLocalData() {
    try {
      const raw = localStorage.getItem(LS_SAVED);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) this.savedList = arr.filter(x => x && x.id && x.config).map(x => ({ ...x, config: normalizeConfig(x.config) })).slice(0, 6);
      }
      const rb = localStorage.getItem(LS_BOOKINGS);
      if (rb) { const arr = JSON.parse(rb); if (Array.isArray(arr)) this.bookingRecords = arr; }
    } catch { /* ignore storage errors */ }
  }

  private persistSaved() { try { localStorage.setItem(LS_SAVED, JSON.stringify(this.savedList)); } catch { /* ignore */ } }
  private persistBookings() { try { localStorage.setItem(LS_BOOKINGS, JSON.stringify(this.bookingRecords)); } catch { /* ignore */ } }

  private restoreFromUrl(initial = false) {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('cfg');
    if (code) {
      const decoded = decodeConfig(code);
      if (decoded) {
        this.config = decoded.config;
        this.theme = decoded.theme || 'atelier';
        if (initial) {
          this.view = 'studio';
          this.snapshotBanner = true;
          this.loadedFromShare = true;
        }
        return;
      }
    }
    const route = viewFromHash(window.location.hash);
    this.view = route.view;
    if (route.step) this.step = route.step;
    if (this.view === 'studio' && !initial) this.theme = this.theme === 'halo' ? 'atelier' : this.theme;
    else if (this.view !== 'studio' && initial && !code) this.theme = 'halo';
  }

  private buildShareUrl(): string {
    const base = window.location.origin === 'null' ? window.location.href.split('#')[0] : window.location.origin + window.location.pathname;
    return `${base}?cfg=${encodeConfig(this.config, this.theme)}#/studio`;
  }

  private mountShell() {
    this.root.innerHTML = `<div class="app-root view-${this.view} theme-${this.theme}" id="app-root">
      <div id="stage-container" class="stage-container"></div>
      <div class="stage-scrim" id="stage-scrim"></div>
      <div class="fallback-stage" id="fallback-stage" hidden><img id="fallback-img" src="./scenes/s1-halo.jpg" alt="展车视觉展示"/><div class="fallback-notice">${icon('info', 14)} 2D 展示模式 · 当前设备未启用 WebGL 加速，选配、价格与预约功能照常可用</div></div>
      <div class="roam-layer" id="roam-layer"></div>
      <div class="hotspot-layer" id="hotspot-layer"></div>
      <header class="topbar" id="topbar"></header>
      <div class="snapshot-banner-wrap" id="snapshot-banner-wrap"></div>
      <main class="hud-root" id="hud-root"></main>
      <section class="tour-overlay" id="tour-overlay" hidden></section>
      <div class="toast-stack" id="toast-stack" aria-live="polite"></div>
      <div class="modal-root" id="modal-root" hidden></div>
      <div class="loading-screen" id="loading-screen">
        <div class="loader-inner">
          <div class="loader-brand">${brandLogo(52)}</div>
          <div class="loader-wordmark">VELORA <span>曜境</span></div>
          <div class="loader-tagline">光落成境，车如其人</div>
          <svg class="loader-car" viewBox="0 0 360 90" aria-hidden="true"><path class="car-path" d="M16 62 C20 48 36 44 70 40 C102 36 124 33 146 22 C170 10 220 10 252 20 C282 29 318 38 336 48 C346 54 344 63 336 64 L300 65 A24 24 0 0 0 252 65 L112 65 A24 24 0 0 0 64 65 L22 65 Z" fill="none" stroke="url(#lg)" stroke-width="2"/><defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#E8A87E"/><stop offset="1" stop-color="#8FD4E8"/></linearGradient></defs><circle cx="88" cy="65" r="16" fill="none" stroke="#E8A87E" stroke-opacity=".5"/><circle cx="276" cy="65" r="16" fill="none" stroke="#E8A87E" stroke-opacity=".5"/></svg>
          <div class="loader-bar-track"><div class="loader-bar-fill" id="load-bar"></div></div>
          <div class="loader-status"><span id="load-label">正在准备展厅光影…</span><b id="load-pct">0%</b></div>
        </div>
      </div>
    </div>`;
  }

  async bootEngine() {
    const start = performance.now();
    const updateLoad = (label: string, ratio: number) => {
      const bar = document.getElementById('load-bar'), pct = document.getElementById('load-pct'), lab = document.getElementById('load-label');
      if (bar) bar.style.width = `${Math.round(ratio * 100)}%`;
      if (pct) pct.textContent = `${Math.round(ratio * 100)}%`;
      if (lab) lab.textContent = label;
    };
    try {
      const engine = new Engine(document.getElementById('stage-container')!);
      this.engine = engine;
      engine.onFps = (fps) => { this.currentFps = fps; };
      engine.onContextLost = () => {
        this.toast('检测到显卡 3D 上下文丢失，已平滑切换至 2D 展示模式', 'info');
        this.enableFallback();
      };
      engine.onTour = (st) => this.updateTourOverlay(st);
      await engine.init(updateLoad, this.config);
      engine.setSceneTheme(this.theme, true);
      engine.vehicle.setHeadlightBase(this.theme === 'halo' ? 1.6 : this.theme === 'coast' ? 2.4 : 0.7);
      this.applyViewSideEffects(false);
      // Minimum polish hold so loading animation never flashes
      const elapsed = performance.now() - start;
      if (elapsed < 900) await new Promise(r => setTimeout(r, 900 - elapsed));
      this.hideLoader();
      // Camera framing after everything settled
      if (this.view === 'landing') engine.cameraRig.goToPreset('hero', { instant: true });
      if (this.view === 'studio') engine.goCamera('hero', { duration: 0.01 });
      this.loadedFromShare = false;
    } catch (err) {
      console.error('3D init failed, switching to 2D mode:', err);
      this.hideLoader();
      this.enableFallback();
      this.toast('当前浏览器未能启动 WebGL 3D，已进入 2D 视觉模式', 'info');
    }
  }

  private hideLoader() {
    const el = document.getElementById('loading-screen');
    if (!el) return;
    el.classList.add('is-done');
    setTimeout(() => { el.hidden = true; }, 700);
  }

  private enableFallback() {
    if (this.fallbackMode) return;
    this.fallbackMode = true;
    if (this.engine) {
      try { this.engine.destroy(); } catch { /* noop */ }
      const c = this.root.querySelector('canvas.webgl-canvas'); c?.remove();
    }
    const fs = document.getElementById('fallback-stage');
    if (fs) fs.hidden = false;
    this.syncFallbackVisual();
    this.renderHud();
  }

  private syncFallbackVisual() {
    const img = document.getElementById('fallback-img') as HTMLImageElement | null;
    if (!img) return;
    img.src = this.theme === 'halo' ? './scenes/s1-halo.jpg' : this.theme === 'atelier' ? './scenes/s2-atelier.jpg' : './scenes/s3-coast.jpg';
    const transforms: Record<string, string> = {
      hero: 'scale(1.02) translate(0px, 0px)', side: 'scale(1.08) translate(-2%, 2%)', front: 'scale(1.35) translate(-6%, 8%)',
      rear: 'scale(1.05) translate(0px, 2%)', wheel: 'scale(1.9) translate(-16%, 14%)', cockpit: 'scale(1.12) translate(0px, -2%)',
      rearSeat: 'scale(1.12) translate(0px, -2%)', top: 'scale(1.04) translate(0px, -3%)',
    };
    img.style.transform = transforms[this.activeCam || 'hero'] || transforms.hero;
  }

  // ---------- Rendering ----------

  private renderAllStatic() {
    this.renderTopbar();
    this.renderHud();
    this.renderSnapshotBanner();
    this.renderHotspotsSkeleton();
    if (this.modal) this.renderModal();
  }

  private renderTopbar() {
    const el = document.getElementById('topbar')!;
    const isStudio = this.view === 'studio';
    el.innerHTML = `
      <div class="topbar-left">
        <button type="button" class="brand-btn" data-action="go-landing" aria-label="返回 VELORA 首屏">${brandLogo(30)}<span class="brand-word">VELORA</span><span class="brand-cn">曜境</span></button>
      </div>
      <nav class="center-nav" aria-label="主导航">
        <button type="button" class="nav-item ${this.view === 'showroom' ? 'is-on' : ''}" data-action="go-showroom">沉浸展厅</button>
        <button type="button" class="nav-item ${isStudio ? 'is-on' : ''}" data-action="go-studio">在线选配</button>
        <button type="button" class="nav-item" data-action="open-saved">我的方案${this.savedList.length ? `<span class="nav-count">${this.savedList.length}</span>` : ''}</button>
      </nav>
      <div class="topbar-right">
        ${isStudio ? `<div class="undo-group">
          <button type="button" class="icon-btn glass-tool" data-action="undo" ${this.undoStack.length ? '' : 'disabled'} aria-label="撤销" title="撤销 (⌘Z)">${icon('undo', 17)}</button>
          <button type="button" class="icon-btn glass-tool" data-action="redo" ${this.redoStack.length ? '' : 'disabled'} aria-label="重做" title="重做 (⇧⌘Z)">${icon('redo', 17)}</button>
        </div>` : ''}
        <button type="button" class="icon-btn glass-tool sound-btn" data-action="toggle-sound" aria-label="${sound.isEnabled ? '关闭音效' : '开启音效'}" title="${sound.isEnabled ? '关闭音效' : '开启音效'}">${icon(sound.isEnabled ? 'volumeOn' : 'volumeOff', 17)}</button>
        <div class="quality-popover-wrap">
          <button type="button" class="quality-btn glass-tool" data-action="toggle-quality-menu" title="画质设置">${icon('settings', 14)}<span>${this.engine ? this.engine.qualityLabel : '自动·高'}</span></button>
          <div class="popover-menu quality-menu" id="quality-menu" ${this.qualityMenuOpen ? '' : 'hidden'}>
            ${(['auto', 'high', 'medium', 'low'] as QualityLevel[]).map(q => `<button type="button" class="menu-item ${this.currentQuality === q ? 'is-active' : ''}" data-action="set-quality" data-val="${q}"><b>${q === 'auto' ? '自动分档' : q === 'high' ? '极致画质' : q === 'medium' ? '均衡模式' : '省电模式'}</b>${this.currentQuality === q ? icon('check', 14) : ''}</button>`).join('')}
            <div class="menu-foot">更多设置请点「体验设置」</div>
            <button type="button" class="menu-item" data-action="open-settings"><b>体验设置与快捷键</b>${icon('chevronDown', 13)}</button>
          </div>
        </div>
        <button type="button" class="icon-btn glass-tool fs-btn" data-action="toggle-fullscreen" aria-label="全屏" title="全屏 (F)">${icon('fullscreen', 17)}</button>
        <button type="button" class="icon-btn glass-tool mobile-only saved-mobile-btn" data-action="open-saved" aria-label="我的方案" title="我的方案">${icon('bookmark', 17)}</button>
        <button type="button" class="icon-btn glass-tool share-top-btn" data-action="open-share" data-tab="link" aria-label="分享方案" title="分享方案">${icon('share', 17)}</button>
      </div>`;
  }

  private renderHud() {
    const rootEl = document.getElementById('app-root')!;
    rootEl.className = `app-root view-${this.view} theme-${this.theme} ${this.modal ? 'has-modal' : ''} ${this.lastTourActive ? 'touring' : ''}`;
    const hud = document.getElementById('hud-root')!;
    const q = computeQuote(this.config);
    if (this.view === 'landing') {
      hud.innerHTML = renderLandingHud(this.config, q, this.theme, this.activeCam, this.orbitOn);
    } else if (this.view === 'showroom') {
      hud.innerHTML = renderShowroomHud(this.config, this.theme, this.activeCam, this.orbitOn, {
        doorsOpen: this.engine ? this.engine.vehicle.doorsOpen : false, hotspotsVisible: this.hotspotsVisible, spinTurntable: this.spinTurntable,
      });
    } else {
      const bodyHtml = renderStepBody(this.step, this.config, q, {
        expandedPack: this.expandedPack, stance: this.stance, financeRatio: this.financeRatio, financeTerm: this.financeTerm, activeCam: this.activeCam,
      });
      hud.innerHTML = renderStudioHud(this.step, this.config, q, this.theme, {
        panelCompact: this.panelCompact, activeCam: this.activeCam, orbitOn: this.orbitOn, bodyHtml, mobileDetent: this.mobileDetent,
      });
      if (this.sceneMenuOpen) {
        hud.querySelectorAll('[data-scene-menu]').forEach(m => (m as HTMLElement).hidden = false);
      }
    }
    this.renderHotspotsSkeleton();
    this.renderRoamNodes();
    this.displayedTotal = q.total;
  }

  private renderHudSoft() {
    // Re-render only HUD containers that depend on state while preserving scroll & focus
    const scrollEl = document.getElementById('studio-scroll');
    const prevScroll = scrollEl ? scrollEl.scrollTop : 0;
    const active = document.activeElement as HTMLElement | null;
    const focusId = active?.dataset?.id || null;
    const focusAction = active?.dataset?.action || null;
    this.renderHud();
    const nextScroll = document.getElementById('studio-scroll');
    if (nextScroll) nextScroll.scrollTop = prevScroll;
    if (focusId) {
      const cand = document.querySelector(`[data-id="${focusId}"]`) as HTMLElement | null;
      cand?.focus({ preventScroll: true });
    } else if (focusAction) {
      const cand = document.querySelector(`[data-action="${focusAction}"]`) as HTMLElement | null;
      cand?.focus({ preventScroll: true });
    }
  }

  private renderSnapshotBanner() {
    const el = document.getElementById('snapshot-banner-wrap')!;
    if (!this.snapshotBanner) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="snapshot-banner">${icon('sparkles', 15)}<span>正在浏览好友分享的方案 <b class="mono">${shortConfigCode(this.config)}</b></span><button type="button" class="text-btn" data-action="dismiss-snapshot">以此为模板修改 ${icon('arrowRight', 13)}</button><button type="button" class="icon-btn sm" data-action="dismiss-snapshot" aria-label="关闭提示">${icon('close', 14)}</button></div>`;
  }

  private renderHotspotsSkeleton() {
    const layer = document.getElementById('hotspot-layer')!;
    const showBase = this.hotspotsVisible && !this.lastTourActive && !this.cameraInInterior();
    if (!showBase) {
      layer.innerHTML = ''; this.pinCache = []; return;
    }
    let ids: string[] = [];
    if (this.view === 'showroom') ids = ['headlight', 'wheel', 'roof'];
    else if (this.view === 'studio') {
      const map: Partial<Record<StepId, string>> = { trim: 'taillight', paint: 'headlight', wheel: 'wheel', interior: 'cabin', pack: 'roof' };
      const id = map[this.step];
      if (id) ids = [id];
    }
    layer.innerHTML = ids.map(id => {
      const m = HOTSPOT_META[id];
      return `<div class="hotspot-anchor" data-pin-id="${id}">
        <button type="button" class="hotspot-pin" data-action="hotspot-tap" data-hs="${id}" aria-label="${m.title}"><span>+</span></button>
        ${this.activeHotspot === id ? this.renderHotspotCard(id) : ''}
      </div>`;
    }).join('');
    this.pinCache = Array.from(layer.querySelectorAll('.hotspot-anchor')).map(el => ({ id: (el as HTMLElement).dataset.pinId!, el: el as HTMLElement }));
  }

  private renderHotspotCard(id: string): string {
    const m = HOTSPOT_META[id];
    if (!m) return '';
    if (this.view === 'showroom' || this.view === 'landing') {
      return `<div class="hs-card glass-dark">
        <div class="hs-title">${m.title}</div><div class="hs-sub">${m.sub}</div><p>${m.body}</p>
        <div class="hs-actions"><button type="button" class="hs-link" data-action="hs-camera" data-cam="${m.cam}">近看细节</button><button type="button" class="hs-cta" data-action="hs-config" data-step="${m.step}">${m.cta} ${icon('arrowRight', 12)}</button></div>
      </div>`;
    }
    // Studio quick-pick card
    if (id === 'headlight') {
      return `<div class="hs-card hs-picker glass-light">
        <div class="hs-title dark">快捷改色 <span>共 ${PAINTS.length} 款</span></div>
        <div class="hs-swatches">${PAINTS.map(p => `<button type="button" class="hs-swatch ${p.id === this.config.paint ? 'is-on' : ''}" style="background:${p.swatch}" data-action="quick-select" data-kind="paint" data-id="${p.id}" title="${esc(p.name)}"></button>`).join('')}</div>
        <button type="button" class="hs-link dark" data-action="hs-focus-panel">展开左侧色板 →</button>
      </div>`;
    }
    if (id === 'wheel') {
      return `<div class="hs-card hs-picker glass-light">
        <div class="hs-title dark">快捷选轮毂</div>
        <div class="hs-chip-row">${WHEELS.map(w => `<button type="button" class="hs-mini-chip ${w.id === this.config.wheel ? 'is-on' : ''}" data-action="quick-select" data-kind="wheel" data-id="${w.id}">${w.size}"</button>`).join('')}</div>
        <div class="hs-mini-calipers">${CALIPERS.map(c => `<button type="button" class="hs-dot ${c.id === this.config.caliper ? 'is-on' : ''}" style="background:${c.swatch}" data-action="quick-select" data-kind="caliper" data-id="${c.id}" title="${c.name}"></button>`).join('')}</div>
      </div>`;
    }
    if (id === 'taillight' && this.view === 'studio') {
      return `<div class="hs-card hs-picker glass-light">
        <div class="hs-title dark">快捷切换动力版本 <span>驱动形式</span></div>
        ${TRIMS.map(t => `<button type="button" class="hs-theme-row ${t.id === this.config.trim ? 'is-on' : ''}" data-action="quick-select" data-kind="trim" data-id="${t.id}"><span>${t.short}</span><i class="mini-pill">${t.accel}s · ${t.range}km</i></button>`).join('')}
      </div>`;
    }
    if (id === 'cabin') {
      return `<div class="hs-card hs-picker glass-light">
        <div class="hs-title dark">快捷切换内饰主题</div>
        ${INTERIORS.map(it => `<button type="button" class="hs-theme-row ${it.id === this.config.interior ? 'is-on' : ''}" data-action="quick-select" data-kind="interior" data-id="${it.id}"><i style="background:${it.leatherAccent}"></i><span>${it.name}</span>${it.id === this.config.interior ? icon('check', 13) : ''}</button>`).join('')}
      </div>`;
    }
    // roof / pack quick toggle
    return `<div class="hs-card hs-picker glass-light">
      <div class="hs-title dark">车顶与硬件</div>
      <button type="button" class="hs-theme-row ${this.config.twoTone ? 'is-on' : ''}" data-action="toggle-twotone"><span>高光黑悬浮车顶</span><i class="mini-pill">${this.config.twoTone ? '已开启' : '选装'}</i></button>
      <button type="button" class="hs-theme-row ${this.config.packs.includes('drivePro') ? 'is-on' : ''}" data-action="quick-select" data-kind="pack" data-id="drivePro"><span>激光雷达智驾包</span><i class="mini-pill">${this.config.packs.includes('drivePro') ? '已选' : '选装'}</i></button>
    </div>`;
  }

  private renderRoamNodes() {
    const layer = document.getElementById('roam-layer')!;
    if (this.view !== 'showroom' || this.fallbackMode || this.lastTourActive || this.cameraInInterior()) {
      layer.innerHTML = ''; this.nodeCache = []; return;
    }
    const nodes = [
      { id: 'C1', label: '光环主环' }, { id: 'C2', label: '灯影长廊' }, { id: 'C3', label: '光环近赏' }, { id: 'C4', label: '幕墙观景' }, { id: 'C5', label: '海岸露台' },
    ];
    layer.innerHTML = nodes.map(n => `<button type="button" class="roam-node-chip glass-dark" data-node-chip="${n.id}" data-action="roam-node" data-node="${n.id}"><span class="roam-ring">${n.id.slice(1)}</span>${n.id} · ${n.label}</button>`).join('');
    this.nodeCache = Array.from(layer.querySelectorAll('.roam-node-chip')).map(el => ({ id: (el as HTMLElement).dataset.nodeChip!, el: el as HTMLElement }));
  }

  private cameraInInterior(): boolean {
    return this.activeCam === 'cockpit' || this.activeCam === 'rearSeat';
  }

  private startOverlayLoop() {
    const tick = () => {
      this.overlayRaf = requestAnimationFrame(tick);
      if (this.engine && !this.fallbackMode) {
        if (this.pinCache.length) {
          const map = new Map(this.engine.getHotspots().map(p => [p.id, p]));
          const vw = window.innerWidth, vh = window.innerHeight;
          const placed: { x: number; y: number }[] = [];
          const leftSafe = this.view === 'studio' ? (this.panelCompact ? 180 : 396) : this.view === 'showroom' ? 272 : 16;
          const rightSafe = this.view === 'studio' && vw >= 960 ? 304 : 0;
          for (const p of this.pinCache) {
            const d = map.get(p.id);
            if (!d || !d.visible) { p.el.classList.add('is-hidden'); continue; }
            let hide = d.y < 88 || (vw >= 960 && d.x < leftSafe) || (rightSafe > 0 && d.x > vw - rightSafe && d.y > vh - 320);
            if (!hide) {
              for (const q of placed) if (Math.hypot(q.x - d.x, q.y - d.y) < 56) { hide = true; break; }
            }
            if (hide) { p.el.classList.add('is-hidden'); continue; }
            placed.push({ x: d.x, y: d.y });
            p.el.classList.remove('is-hidden');
            p.el.style.transform = `translate3d(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px, 0)`;
            p.el.classList.toggle('align-left', d.x > vw * 0.62);
            p.el.classList.toggle('align-below', d.y < 210);
          }
        }
        if (this.nodeCache.length) {
          const list = this.engine.getRoamNodes();
          const map = new Map(list.map(n => [n.id, n]));
          for (const n of this.nodeCache) {
            const d = map.get(n.id);
            if (!d || !d.visible) { n.el.classList.add('is-hidden'); continue; }
            n.el.classList.remove('is-hidden');
            n.el.style.transform = `translate3d(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          }
        }
      } else if (this.fallbackMode && this.pinCache.length) {
        const coords: Record<string, [number, number]> = { headlight: [0.3, 0.52], wheel: [0.42, 0.64], roof: [0.55, 0.4], cabin: [0.52, 0.46] };
        const vw = window.innerWidth, vh = window.innerHeight;
        for (const p of this.pinCache) {
          const c = coords[p.id] || [0.5, 0.5];
          p.el.classList.remove('is-hidden');
          p.el.style.transform = `translate3d(${c[0] * vw}px, ${c[1] * vh}px, 0)`;
          p.el.classList.toggle('align-left', c[0] > 0.62);
          p.el.classList.toggle('align-below', c[1] < 0.24);
        }
      }
    };
    this.overlayRaf = requestAnimationFrame(tick);
  }

  // ---------- State & Navigation ----------

  setMode(view: ViewMode, opts?: { fromHistory?: boolean; step?: StepId }) {
    this.closeAllMenus();
    if (this.modal?.type === 'conflict') this.closeModal();
    if (this.view === view && opts?.step) { this.gotoStep(opts.step); return; }
    this.view = view;
    this.activeHotspot = null;
    this.sceneMenuOpen = false;
    if (view === 'landing') {
      if (this.theme !== 'halo') this.setTheme('halo', true);
      this.goCam('hero', true);
    } else if (view === 'showroom') {
      if (this.engine && this.engine.cameraRig.inInterior) this.goCam('hero', true);
      this.cameraRigCleanOrbit();
      this.goCam('hero', false);
    } else if (view === 'studio') {
      this.step = opts?.step || this.step || 'trim';
      if (!opts?.fromHistory && this.theme !== 'atelier') this.setTheme('atelier', true);
      else this.applyViewSideEffects(false);
      const camForStep = this.stepCamera(this.step);
      this.goCam(camForStep, false);
    }

    this.engine?.setViewMode(view);
    if (view !== 'showroom') this.engine?.setTurntableSpin(false);
    if (view !== 'showroom') { this.spinTurntable = false; this.vehicleDoorResetIfNeeded(); }
    this.applyViewSideEffects(true);
    this.renderTopbar();
    this.renderHud();

    if (!opts?.fromHistory) {
      const hash = view === 'studio' ? '#/studio' : view === 'showroom' ? '#/showroom' : '#/';
      try { history.pushState({ view }, '', window.location.pathname + window.location.search + hash); } catch { location.hash = hash; }
    }
  }

  private vehicleDoorResetIfNeeded() {
    if (this.engine?.vehicle.doorsOpen) this.engine.vehicle.toggleDoors(false);
  }

  private cameraRigCleanOrbit() {
    this.orbitOn = false;
    this.engine?.cameraRig.setShowcaseRotate(false);
  }

  private stepCamera(step: StepId): CameraPresetId {
    const map: Record<StepId, CameraPresetId> = { trim: 'hero', paint: 'hero', wheel: 'wheel', interior: 'cockpit', pack: 'hero', summary: 'hero' };
    return map[step];
  }

  private goCam(id: CameraPresetId, instant = false) {
    this.activeCam = id;
    this.orbitOn = false;
    if (this.engine) {
      this.engine.goCamera(id, { duration: this.reduceMotion ? 0.25 : undefined, ...(instant ? { duration: 0.01 } : {}) });
      this.engine.setInteriorCabinState(id === 'cockpit' || id === 'rearSeat');
    }
    this.syncFallbackVisual();
    this.syncActiveCamButtons();
  }

  private syncActiveCamButtons() {
    this.root.querySelectorAll('.cam-pill[data-cam]').forEach(b => {
      (b as HTMLElement).classList.toggle('is-active', (b as HTMLElement).dataset.cam === this.activeCam);
    });
    this.root.querySelectorAll('.seg-btn[data-cam]').forEach(b => {
      (b as HTMLElement).classList.toggle('is-on', (b as HTMLElement).dataset.cam === this.activeCam);
    });
    // Hotspots should hide when camera enters cabin
    const layer = document.getElementById('hotspot-layer');
    if (layer && (this.cameraInInterior() || this.lastTourActive)) {
      layer.classList.add('hide-for-interior');
    } else if (layer) {
      layer.classList.remove('hide-for-interior');
      this.renderHotspotsSkeleton();
    }
  }

  gotoStep(step: StepId, opts?: { camera?: boolean }) {
    if (this.step === step && this.view === 'studio') {
      if (opts?.camera !== false) this.goCam(this.stepCamera(step));
      return;
    }
    this.step = step;
    this.activeHotspot = null;
    if (this.view !== 'studio') {
      this.setMode('studio', { step });
      return;
    }
    const cam = this.stepCamera(step);
    if (opts?.camera !== false) this.goCam(cam);
    this.renderHud();
  }

  setTheme(theme: SceneThemeId, fromUser = false) {
    this.theme = theme;
    this.sceneMenuOpen = false;
    if (this.engine) {
      this.engine.setSceneTheme(theme);
      this.engine.vehicle.setHeadlightBase(this.showroomHeadlightLevel(theme));
    }
    if (this.fallbackMode) this.syncFallbackVisual();
    this.applyViewSideEffects(true);
    // Update scene rail active states without full re-render
    this.root.querySelectorAll('.scene-rail-item[data-scene]').forEach(b => {
      (b as HTMLElement).classList.toggle('is-active', (b as HTMLElement).dataset.scene === theme);
    });
    const pill = this.root.querySelector('.desktop-scene-pill span:nth-child(2)');
    if (pill) pill.textContent = `舞台：${SCENES.find(s => s.id === theme)?.name}`;
    const dot = this.root.querySelector('.desktop-scene-pill .theme-dot');
    if (dot) dot.className = `theme-dot ${theme}`;
    const mp = this.root.querySelector('.mobile-top-tools .scene-cycle-pill span');
    if (mp) mp.textContent = `${SCENES.find(s => s.id === theme)?.short}舞台`;
    this.root.querySelectorAll('[data-scene-menu]').forEach(m => (m as HTMLElement).hidden = true);
    void fromUser;
  }

  private showroomHeadlightLevel(theme: SceneThemeId) { return theme === 'halo' ? 1.6 : theme === 'coast' ? 2.4 : 0.7; }

  private applyViewSideEffects(redrawThemeClass: boolean) {
    const appRoot = document.getElementById('app-root');
    if (appRoot && redrawThemeClass) {
      appRoot.classList.remove('theme-halo', 'theme-atelier', 'theme-coast');
      appRoot.classList.add(`theme-${this.theme}`);
    }
    this.engine?.setViewMode(this.view);
    if (this.engine && this.view === 'landing') this.engine.cameraRig.setLandingIdle(true);
    else if (this.engine) this.engine.cameraRig.setLandingIdle(false);
  }

  requestChange(patch: Partial<ConfigState>, opts?: { toast?: string; skipConflict?: boolean }) {
    if (!opts?.skipConflict) {
      const conflict = detectConflict(this.config, patch);
      if (conflict) {
        this.conflictPatch = patch;
        this.conflictPrompt = conflict;
        this.openModal({ type: 'conflict' });
        return false;
      }
    }
    const next = applyPatch(this.config, patch);
    if (configSignature(next) === configSignature(this.config)) return true;

    this.undoStack.push(cloneCfg(this.config));
    if (this.undoStack.length > 20) this.undoStack.shift();
    this.redoStack = [];
    this.config = next;

    if (this.engine) {
      this.engine.setConfig(next, true);
      this.engine.vehicle.setTwoToneState(next.twoTone);
      this.engine.setAirStance(this.config.packs.includes('comfortAir') ? this.stance : 0);
    }

    // Smart camera choreography (never fight user's free orbit)
    if (patch.trim && !['hero', 'side', 'front', 'rear'].includes(this.activeCam || '')) this.goCam('hero');
    else if (patch.paint && this.cameraInInterior()) this.goCam('hero');
    else if (patch.wheel && this.activeCam !== 'wheel' && this.activeCam !== 'side') this.goCam('wheel');
    if (patch.packs) {
      const hasAir = next.packs.includes('comfortAir');
      if (!hasAir) { this.stance = 0; this.engine?.setAirStance(0); }
      this.prevPacksRef = [...next.packs];
    }

    sound.chime('apply');
    this.refreshAfterConfig(patch);
    if (opts?.toast) this.toast(opts.toast, 'success');
    return true;
  }
  private prevPacksRef: string[] = [];


  private refreshAfterConfig(patch: Partial<ConfigState>) {
    const q = computeQuote(this.config);
    // Sync selected classes in place
    this.root.querySelectorAll('[data-select-kind]').forEach(el => {
      const elH = el as HTMLElement;
      const kind = elH.dataset.selectKind, id = elH.dataset.id;
      let sel = false;
      if (kind === 'trim') sel = this.config.trim === id;
      else if (kind === 'paint') sel = this.config.paint === id;
      else if (kind === 'wheel') sel = this.config.wheel === id;
      else if (kind === 'caliper') sel = this.config.caliper === id;
      else if (kind === 'interior') sel = this.config.interior === id;
      else if (kind === 'pack') sel = this.config.packs.includes(id!);
      elH.classList.toggle('is-selected', sel);
      elH.setAttribute('aria-pressed', String(sel));
    });

    // Update paint detail block live
    const pd = this.root.querySelector('[data-live="paint-detail"]');
    if (pd && patch.paint) {
      const p = getPaint(this.config.paint);
      const finishTag = p.satin ? '哑光清漆' : p.id === 'glacier-white' ? '云母珠光漆' : '双层金属清漆';
      pd.innerHTML = `<div class="detail-head"><div><b>${p.name}</b><span class="en-sub">${p.en}</span></div><span class="pill-tag">${finishTag}</span></div><p class="detail-desc">${esc(p.desc)}</p><div class="detail-foot"><span class="muted small-text">选装价格</span><b class="copper">${formatDelta(p.price)}</b></div>`;
    }
    if (patch.trim || patch.wheel) {
      this.root.querySelectorAll('[data-wheel-delta]').forEach(el => {
        const e = el as HTMLElement;
        const w = WHEELS.find(x => x.id === e.dataset.wheelDelta);
        if (w) {
          const d = w.delta[this.config.trim] ?? 0;
          e.textContent = formatDelta(d);
          e.classList.toggle('saving', d < 0);
        }
      });
      const wt = this.root.querySelector('[data-live="wheel-tip"]');
      if (wt) wt.textContent = `更换轮毂触发空悬举升与新旧轮毂替换动画；当前选装 ${getWheel(this.config.wheel).size}" 轮毂。`;
    }
    if (patch.twoTone !== undefined) {
      this.root.querySelectorAll('[data-action="toggle-twotone"].switch-toggle').forEach(b => {
        b.classList.toggle('is-on', this.config.twoTone);
        b.setAttribute('aria-checked', String(this.config.twoTone));
      });
    }

    // Pack list warnings & air stance subpanel visibility may need pack body refresh
    if (patch.packs || patch.trim) {
      const scroll = document.getElementById('studio-scroll');
      if (scroll && this.step === 'pack') {
        const keepTop = scroll.scrollTop;
        scroll.innerHTML = renderStepBody('pack', this.config, q, { expandedPack: this.expandedPack, stance: this.stance, financeRatio: this.financeRatio, financeTerm: this.financeTerm, activeCam: this.activeCam });
        scroll.scrollTop = keepTop;
      } else if (scroll && this.step === 'trim' && this.step === 'trim' as StepId) {
        // trim step body has no interdependent inner fields except quotes; keep cards intact
      }
    }
    if (this.step === 'summary' && (this.financeRatio !== this._lastFinanceR || this.financeTerm !== this._lastFinanceT || patch)) {
      this._lastFinanceR = this.financeRatio; this._lastFinanceT = this.financeTerm;
      const scroll = document.getElementById('studio-scroll');
      if (scroll) {
        const keepTop = scroll.scrollTop;
        scroll.innerHTML = renderStepBody('summary', this.config, q, { expandedPack: this.expandedPack, stance: this.stance, financeRatio: this.financeRatio, financeTerm: this.financeTerm, activeCam: this.activeCam });
        scroll.scrollTop = keepTop;
      }
    }

    // Summary card & metrics
    const sc = document.getElementById('summary-card');
    if (sc) sc.innerHTML = renderStudioSummaryCard(this.config, q);
    this.root.querySelectorAll('[data-live-metric="range"]').forEach(e => { e.textContent = `${q.range} km CLTC`; this.flashEl(e as HTMLElement); });
    this.root.querySelectorAll('[data-live-metric="accel"]').forEach(e => { e.textContent = `${q.accel} s 零百`; this.flashEl(e as HTMLElement); });
    this.animatePriceTo(q.total);

    // Landing config mini card & undo buttons
    if (this.view !== 'studio' || patch) this.refreshTopbarUndoAndPrice();
    if (patch.interior || patch.twoTone) this.renderHotspotsSkeleton();
  }
  private _lastFinanceR = -1;
  private _lastFinanceT = -1;

  private refreshTopbarUndoAndPrice() {
    const undoBtn = this.root.querySelector('[data-action="undo"]') as HTMLButtonElement | null;
    const redoBtn = this.root.querySelector('[data-action="redo"]') as HTMLButtonElement | null;
    if (undoBtn) undoBtn.disabled = this.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = this.redoStack.length === 0;
    if (this.view === 'landing') {
      const p = getPaint(this.config.paint), w = getWheel(this.config.wheel), it = getInterior(this.config.interior), q = computeQuote(this.config);
      const nm = this.root.querySelector('.mini-config-name'); if (nm) nm.textContent = `${p.name} · ${w.size}" 轮毂`;
      const sub = this.root.querySelector('.mini-config-sub'); if (sub) sub.innerHTML = `<i class="dot-swatch" style="background:${p.color}"></i>${esc(it.name)}内饰 · 预估 ${formatMoney(q.total)}`;
      const showPrice = this.root.querySelector('.showroom-cta b'); if (showPrice) showPrice.textContent = `${p.name} · ${formatMoney(q.total)}`;
    }
    if (this.view === 'showroom') {
      const p = getPaint(this.config.paint), q = computeQuote(this.config);
      const mp = this.root.querySelector('.minimap-foot b'); if (mp) mp.textContent = p.name;
      const sp = this.root.querySelector('.showroom-cta b'); if (sp) sp.textContent = `${p.name} · ${formatMoney(q.total)}`;
    }
  }

  private flashEl(el: HTMLElement) {
    el.classList.remove('metric-flash');
    void el.offsetWidth;
    el.classList.add('metric-flash');
  }

  private animatePriceTo(target: number) {
    cancelAnimationFrame(this.priceRaf);
    const from = this.displayedTotal;
    this.displayedTotal = target;
    if (from === target) return;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 420);
      const e = 1 - Math.pow(1 - t, 3);
      const v = Math.round(from + (target - from) * e);
      this.root.querySelectorAll('[data-live-price="total"]').forEach(el => { el.textContent = formatMoney(v); });
      if (t < 1) this.priceRaf = requestAnimationFrame(tick);
    };
    this.priceRaf = requestAnimationFrame(tick);
  }

  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(cloneCfg(this.config));
    this.config = this.undoStack.pop()!;
    this.applyRestoredConfig();
    this.toast('已撤销上一步修改', 'info');
  }
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(cloneCfg(this.config));
    this.config = this.redoStack.pop()!;
    this.applyRestoredConfig();
  }
  private applyRestoredConfig() {
    this.prevPacksRef = [...this.config.packs];
    this.engine?.setConfig(this.config, true);
    this.engine?.vehicle.setTwoToneState(this.config.twoTone);
    this.refreshAfterConfig({ trim: this.config.trim, paint: this.config.paint, packs: [...this.config.packs], interior: this.config.interior, twoTone: this.config.twoTone });
    this.renderTopbar();
    sound.chime('soft');
  }

  // ---------- Modals & Feedback ----------

  private openModal(state: NonNullable<ModalState>) {
    this.closeAllMenus();
    this.modal = state;
    if (state.type === 'share') this.shareTab = state.tab;
    if (state.type === 'booking' && state.view === 'form') {
      this.bookingForm.date = getBookingDates().some(d => d.value === this.bookingForm.date) ? this.bookingForm.date : getBookingDates()[0].value;
      if (!CITY_STORES[this.bookingForm.city]?.includes(this.bookingForm.store)) this.bookingForm.store = CITY_STORES[this.bookingForm.city][0];
    }
    this.renderModal();
    this.renderTopbar();
    const dialog = document.querySelector('.modal-dialog') as HTMLElement | null;
    dialog?.focus?.();
  }

  closeModal() {
    this.modal = null;
    this.privacyOpen = false;
    this.bookingErrors = {};
    const root = document.getElementById('modal-root');
    if (root) { root.hidden = true; root.innerHTML = ''; }
    document.body.classList.remove('modal-open');
    this.renderTopbar();
    this.renderHotspotsSkeleton();
  }

  private renderModal() {
    const root = document.getElementById('modal-root')!;
    if (!this.modal) { root.hidden = true; root.innerHTML = ''; document.body.classList.remove('modal-open'); return; }
    document.body.classList.add('modal-open');
    root.hidden = false;
    let html = '';
    if (this.modal.type === 'share') html = renderShareModal(this.shareTab, this.buildShareUrl(), shortConfigCode(this.config), this.config, this.posterUrl, this.posterLoading);
    else if (this.modal.type === 'saved') html = renderSavedModal(this.savedList, this.config, computeQuote(this.config).total, { compareMode: this.compareMode, compareIds: this.compareIds, confirmDeleteId: this.confirmDeleteId });
    else if (this.modal.type === 'booking') html = renderBookingModal(this.config, this.bookingForm, this.bookingErrors, this.modal.view, this.modal.record || null, this.bookingRecords, this.privacyOpen);
    else if (this.modal.type === 'conflict' && this.conflictPrompt) html = renderConflictModal(this.conflictPrompt);
    else if (this.modal.type === 'settings') html = renderSettingsModal({ quality: this.currentQuality, soundOn: sound.isEnabled, hotspotsVisible: this.hotspotsVisible, reduceMotion: this.reduceMotion, qualityLabel: this.engine?.qualityLabel || '自动·高', fps: this.currentFps });
    root.innerHTML = html;
    if (this.modal?.type === 'share' && this.shareTab === 'poster' && !this.posterUrl && !this.posterLoading) {
      void this.generatePoster();
    }
  }

  private saveCurrentConfig() {
    if (this.savedList.length >= 6) { this.toast('最多保存 6 套方案，请先删除一套再保存', 'warn'); return; }
    const q = computeQuote(this.config);
    const p = getPaint(this.config.paint), w = getWheel(this.config.wheel);
    const item: SavedConfig = {
      id: 'sv_' + Date.now().toString(36), name: `${p.name.replace(' · 哑光', '')} · ${w.size}"方案`, createdAt: Date.now(),
      config: cloneCfg(this.config), price: q.total, theme: this.theme,
    };
    this.savedList.unshift(item);
    this.persistSaved();
    sound.chime('success');
    this.toast(`已保存「${item.name}」到「我的方案」`, 'success');
    this.renderTopbar();
    if (this.modal?.type === 'saved') this.renderModal();
  }

  private async generatePoster() {
    if (this.posterLoading) return;
    this.posterLoading = true;
    if (this.modal?.type === 'share' && this.shareTab === 'poster') this.renderModal();
    try {
      // Ensure latest frame rendered before capture
      await new Promise(r => setTimeout(r, 80));
      const carImg = this.fallbackMode || !this.engine
        ? (this.theme === 'halo' ? new URL('./scenes/s1-halo.jpg', location.href).href : this.theme === 'atelier' ? new URL('./scenes/s2-atelier.jpg', location.href).href : new URL('./scenes/s3-coast.jpg', location.href).href)
        : this.engine.captureCanvasDataUrl();
      const themeLabel = SCENES.find(s => s.id === this.theme)?.name || '';
      this.posterUrl = await composePoster({ carImage: carImg, config: this.config, code: shortConfigCode(this.config), shareUrl: this.buildShareUrl(), themeLabel });
    } catch (e) {
      console.error('Poster error', e);
      this.toast('海报生成失败，请重试或复制分享链接', 'warn');
    } finally {
      this.posterLoading = false;
      if (this.modal?.type === 'share') this.renderModal();
    }
  }

  private copyText(text: string, okMsg = '已复制到剪贴板') {
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch { /* noop */ }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => this.toast(okMsg, 'success')).catch(() => { fallback(); this.toast(okMsg, 'success'); });
    else { fallback(); this.toast(okMsg, 'success'); }
  }

  toast(message: string, type: 'info' | 'success' | 'warn' = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    while (stack.children.length >= 3) stack.firstElementChild?.remove();
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    const ic = type === 'success' ? icon('check', 15) : type === 'warn' ? icon('info', 15) : icon('sparkles', 15);
    el.innerHTML = `<span class="toast-ico">${ic}</span><span class="toast-msg">${esc(message)}</span><button type="button" class="toast-close" aria-label="关闭提示">${icon('close', 12)}</button>`;
    el.querySelector('.toast-close')?.addEventListener('click', () => el.remove());
    stack.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 320); }, type === 'warn' ? 4400 : 3200);
  }

  private closeAllMenus() {
    this.qualityMenuOpen = false; this.sceneMenuOpen = false;
    document.getElementById('quality-menu')?.setAttribute('hidden', '');
    document.querySelectorAll('[data-scene-menu]').forEach(m => ((m as HTMLElement).hidden = true));
  }

  // ---------- Guided Tour ----------

  private startTour() {
    if (!this.engine || this.fallbackMode) { this.toast('2D 模式下暂不支持 3D 策展运镜导览', 'info'); return; }
    this.closeAllMenus();
    this.engine.setViewMode('showroom');
    this.engine.startTour();
  }

  private updateTourOverlay(st: { active: boolean; playing: boolean; index: number; elapsed: number; total: number; title: string; caption: string }) {
    const overlay = document.getElementById('tour-overlay')!;
    const appRoot = document.getElementById('app-root')!;
    if (st.active) {
      if (!this.lastTourActive) {
        this.lastTourActive = true;
        appRoot.classList.add('touring');
        this.spinTurntable = false; this.engine?.setTurntableSpin(false);
      }
      overlay.hidden = false;
      if (!overlay.firstElementChild) {
        overlay.innerHTML = `
          <div class="tour-top-pill glass-dark"><span class="tour-live-dot"></span><span id="tour-idx">策展导览 · 01 / 06</span><button type="button" class="text-btn light" data-action="tour-exit">退出导览 ${icon('close', 12)}</button></div>
          <div class="tour-caption glass-dark">
            <div class="tour-prog-track"><div class="tour-prog-fill" id="tour-prog"></div></div>
            <div class="tour-caption-body">
              <div class="tour-text"><h4 id="tour-title"></h4><p id="tour-caption"></p></div>
              <div class="tour-controls">
                <button type="button" class="icon-btn glass-tool" data-action="tour-prev" title="上一章节">${icon('skipBack', 18)}</button>
                <button type="button" class="tour-play-btn" data-action="tour-toggle" id="tour-play-btn">${icon('pause', 20)}</button>
                <button type="button" class="icon-btn glass-tool" data-action="tour-next" title="下一章节">${icon('skipForward', 18)}</button>
              </div>
            </div>
            <button type="button" class="btn-primary tour-cta" id="tour-cta" data-action="tour-go-studio" hidden>现在，开始定制我的车 ${icon('arrowRight', 15)}</button>
          </div>`;
      }
      (overlay.querySelector('#tour-idx') as HTMLElement).textContent = `策展导览 · 0${st.index + 1} / 06`;
      (overlay.querySelector('#tour-prog') as HTMLElement).style.width = `${(st.elapsed / st.total) * 100}%`;
      (overlay.querySelector('#tour-title') as HTMLElement).textContent = st.title;
      (overlay.querySelector('#tour-caption') as HTMLElement).textContent = st.caption;
      const pb = overlay.querySelector('#tour-play-btn') as HTMLElement;
      pb.innerHTML = icon(st.playing ? 'pause' : 'play', 20);
      (overlay.querySelector('#tour-cta') as HTMLElement).hidden = st.index < 5;
      this.renderHotspotsSkeletonIfTourChanged();
    } else if (this.lastTourActive) {
      this.lastTourActive = false;
      appRoot.classList.remove('touring');
      overlay.hidden = true; overlay.innerHTML = '';
      this.renderHotspotsSkeleton();
    }
  }

  private renderHotspotsSkeletonIfTourChanged() {
    const layer = document.getElementById('hotspot-layer');
    if (layer) layer.classList.add('hide-for-interior');
  }

  // ---------- Booking ----------

  private submitBooking() {
    if (this.bookingSubmitting) return;
    this.syncBookingTextInputs();
    const f = this.bookingForm;
    const errs: Partial<Record<string, string>> = {};
    if (!f.name.trim() || f.name.trim().length < 2) errs.name = '请填写至少 2 个字的称呼';
    if (!/^1[3-9]\d{9}$/.test(f.phone.trim())) errs.phone = '请输入正确的 11 位手机号';
    if (!f.date) errs.date = '请选择试驾日期';
    if (!f.agree) errs.agree = '请阅读并勾选同意试驾服务说明';
    this.bookingErrors = errs;
    if (Object.keys(errs).length) { this.renderModal(); return; }

    this.bookingSubmitting = true;
    const btn = document.getElementById('bk-submit') as HTMLButtonElement | null;
    if (btn) { btn.disabled = true; btn.innerHTML = `<span class="btn-spinner"></span> 正在锁定试驾时段…`; }

    setTimeout(() => {
      this.bookingSubmitting = false;
      const q = computeQuote(this.config);
      const rec: BookingRecord = {
        ...f, id: 'VL-2026-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
        createdAt: Date.now(), configCode: shortConfigCode(this.config),
        modelName: getTrim(this.config.trim).short, totalPrice: q.total, status: '已确认',
      };
      this.bookingRecords.unshift(rec);
      this.persistBookings();
      sound.chime('success');
      this.openModal({ type: 'booking', view: 'success', record: rec });
    }, 650);
  }

  private syncBookingTextInputs() {
    const n = document.getElementById('bk-name') as HTMLInputElement | null;
    const p = document.getElementById('bk-phone') as HTMLInputElement | null;
    const a = document.getElementById('bk-agree') as HTMLInputElement | null;
    if (n) this.bookingForm.name = n.value;
    if (p) this.bookingForm.phone = p.value.replace(/\D/g, '').slice(0, 11);
    if (a) this.bookingForm.agree = a.checked;
  }

  // ---------- Event Binding ----------

  private bindEvents() {
    window.addEventListener('resize', () => {
      this.engine?.resize();
      // Re-render HUD if crossing desktop/mobile breakpoint
      const mobile = window.innerWidth < 960;
      if (mobile !== this._lastMobileFlag) { this._lastMobileFlag = mobile; this.renderHud(); }
    });
    this._lastMobileFlag = window.innerWidth < 960;

    window.addEventListener('popstate', () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('cfg');
      if (code) {
        const dec = decodeConfig(code);
        if (dec) { this.config = dec.config; this.engine?.setConfig(this.config, false); this.snapshotBanner = true; this.renderSnapshotBanner(); }
      }
      const r = viewFromHash(window.location.hash);
      this.setMode(r.view, { fromHistory: true, step: r.step });
      this.refreshAfterConfig({ paint: this.config.paint, trim: this.config.trim, packs: [...this.config.packs], interior: this.config.interior, twoTone: this.config.twoTone });
    });

    document.addEventListener('keydown', (e) => this.handleKey(e));

    // Delegated click actions
    this.root.addEventListener('click', (e) => this.handleClick(e));
    this.root.addEventListener('change', (e) => this.handleChange(e));
    this.root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.bkField === 'name') this.bookingForm.name = t.value;
      if (t.dataset.bkField === 'phone') { t.value = t.value.replace(/\D/g, '').slice(0, 11); this.bookingForm.phone = t.value; }
    });

    // Canvas click for 3D parts & hotspot dismiss
    const stage = document.getElementById('stage-container')!;
    let downX = 0, downY = 0;
    stage.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
    stage.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      if (this.fallbackMode || !this.engine || this.modal || this.lastTourActive) return;
      const act = this.engine.hitTestAction(e.clientX, e.clientY);
      if (act === 'wheel') { if (this.view !== 'studio') this.setMode('studio', { step: 'wheel' }); else this.gotoStep('wheel'); }
      else if (act === 'paint') { if (this.view !== 'studio') this.setMode('studio', { step: 'paint' }); else this.gotoStep('paint'); }
      if (this.activeHotspot) { this.activeHotspot = null; this.renderHotspotsSkeleton(); }
    });

    // Mobile bottom sheet drag gesture on handle
    let dragStartY = 0, dragging = false;
    this.root.addEventListener('pointerdown', (e) => {
      const t = (e.target as HTMLElement).closest('.sheet-handle-area');
      if (!t) return;
      dragStartY = e.clientY; dragging = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      const dy = e.clientY - dragStartY;
      if (Math.abs(dy) < 12) {
        this.mobileDetent = this.mobileDetent === 'peek' ? 'half' : this.mobileDetent === 'half' ? 'full' : 'peek';
      } else if (dy < 0) {
        this.mobileDetent = this.mobileDetent === 'peek' ? 'half' : 'full';
      } else {
        this.mobileDetent = this.mobileDetent === 'full' ? 'half' : 'peek';
      }
      this.updateSheetDetentClass();
    });
  }

  private _lastMobileFlag = false;

  private updateSheetDetentClass() {
    const sheet = document.getElementById('mobile-sheet');
    if (!sheet) return;
    sheet.classList.remove('detent-peek', 'detent-half', 'detent-full');
    sheet.classList.add(`detent-${this.mobileDetent}`);
    const ratio = this.mobileDetent === 'peek' ? 0.34 : this.mobileDetent === 'half' ? 0.52 : 0.86;
    this.engine?.setMobileSheetRatio(ratio);
  }

  private handleChange(e: Event) {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.bkField === 'city') {
      const city = t.value;
      this.bookingForm.city = city;
      this.bookingForm.store = CITY_STORES[city][0];
      this.renderModal();
      return;
    }
    if (t.dataset.bkField === 'store') { this.bookingForm.store = t.value; return; }
    if (t.dataset.bkField === 'agree') { this.bookingForm.agree = (t as HTMLInputElement).checked; return; }
    if (t.dataset.compareId) {
      const id = t.dataset.compareId;
      const checked = (t as HTMLInputElement).checked;
      if (checked && !this.compareIds.includes(id)) this.compareIds.push(id);
      if (!checked) this.compareIds = this.compareIds.filter(x => x !== id);
      if (this.compareIds.length > 2) {
        this.toast('最多同时对比 2 套已保存方案', 'info');
      }
      this.renderModal();
      return;
    }
    if (t.dataset.renameId) {
      const s = this.savedList.find(x => x.id === t.dataset.renameId);
      if (s && t.value.trim()) { s.name = t.value.trim(); this.persistSaved(); this.toast('方案名称已更新', 'success'); }
    }
  }

  private handleKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (e.key === 'Escape') {
      if (this.modal) { this.closeModal(); return; }
      if (this.qualityMenuOpen || this.sceneMenuOpen) { this.closeAllMenus(); return; }
      if (this.lastTourActive) { this.engine?.stopTour(); return; }
      if (this.activeHotspot) { this.activeHotspot = null; this.renderHotspotsSkeleton(); return; }
      if (this.cameraInInterior()) { this.goCam('hero'); return; }
      return;
    }
    if (typing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return;
    }
    if (this.modal) return;
    const camKeys: CameraPresetId[] = ['hero', 'side', 'front', 'rear', 'wheel', 'cockpit', 'rearSeat', 'top'];
    const num = parseInt(e.key, 10);
    if (num >= 1 && num <= 8) { this.goCam(camKeys[num - 1]); this.toast(`镜头：${this.engine?.cameraRig.getPreset(camKeys[num - 1]).label || ''}`, 'info'); return; }
    if (e.key === ' ' && this.lastTourActive) { e.preventDefault(); this.toggleTourPlay(); return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && this.view === 'studio') {
      e.preventDefault();
      if (e.key === 'ArrowRight') this.stepNext(); else this.stepPrev();
    }
    if (e.key.toLowerCase() === 'f') this.toggleFullscreen();
  }

  private toggleTourPlay() {
    if (!this.engine) return;
    const btn = document.getElementById('tour-play-btn');
    const isPause = btn?.querySelector('rect');
    if (isPause) this.engine.pauseTour(); else this.engine.resumeTour();
  }

  private stepNext() {
    const idx = STEPS.findIndex(s => s.id === this.step);
    if (idx < STEPS.length - 1) this.gotoStep(STEPS[idx + 1].id);
    else this.openModal({ type: 'booking', view: 'form' });
  }
  private stepPrev() {
    const idx = STEPS.findIndex(s => s.id === this.step);
    if (idx > 0) this.gotoStep(STEPS[idx - 1].id);
  }

  private toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => this.toast('当前环境不支持浏览器全屏', 'info'));
    else document.exitFullscreen?.().catch(() => {});
  }

  private closeModalAndClear() { this.closeModal(); }

  private handleClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    // Select-kind option cards
    const selEl = target.closest('[data-select-kind]') as HTMLElement | null;
    if (selEl && !this.bookingBusy) {
      const kind = selEl.dataset.selectKind, id = selEl.dataset.id || '';
      if (kind === 'trim') { this.requestChange({ trim: id }); }
      else if (kind === 'paint') { this.requestChange({ paint: id }); }
      else if (kind === 'wheel') { this.requestChange({ wheel: id }); if (this.activeCam !== 'wheel' && this.activeCam !== 'side') this.goCam('wheel'); }
      else if (kind === 'caliper') { this.requestChange({ caliper: id }); }
      else if (kind === 'interior') { this.requestChange({ interior: id }); }
      else if (kind === 'pack') {
        const has = this.config.packs.includes(id);
        this.prevPacksRef = [...this.config.packs];
        const ok = this.requestChange({ packs: has ? this.config.packs.filter(p => p !== id) : [...this.config.packs, id] });
        if (ok && !has) {
          const map: Record<string, CameraPresetId> = { drivePro: 'hero', aeroCarbon: 'side', winter: 'wheel', ambience: 'cockpit', comfortAir: 'side' };
          const cam = map[id];
          if (cam) this.goCam(cam);
        }
      }
      return;
    }

    const actEl = target.closest('[data-action]') as HTMLElement | null;
    if (!actEl) {
      // Close dropdowns when clicking outside
      if (!target.closest('.quality-popover-wrap') && !target.closest('.scene-compact-menu-wrap')) this.closeAllMenus();
      return;
    }
    const action = actEl.dataset.action!;
    const d = actEl.dataset;

    switch (action) {
      case 'go-landing': this.setMode('landing'); break;
      case 'go-showroom': case 'enter-showroom': this.setMode('showroom'); break;
      case 'go-studio': case 'enter-studio': this.setMode('studio', { step: this.step || 'trim' }); break;
      case 'goto-step': this.gotoStep(d.step as StepId); break;
      case 'next-step': this.stepNext(); break;
      case 'prev-step': this.stepPrev(); break;
      case 'set-scene': this.setTheme(d.scene as SceneThemeId, true); break;
      case 'camera': this.goCam(d.cam as CameraPresetId); break;
      case 'toggle-orbit':
        this.orbitOn = !this.orbitOn;
        this.engine?.cameraRig.setShowcaseRotate(this.orbitOn);
        this.renderHudSoft();
        break;
      case 'paint-sweep':
        this.engine?.vehicle.triggerSweep();
        sound.chime('light');
        this.toast('掠光高光演示：一道柔光带正掠过清漆肩线', 'info');
        break;
      case 'toggle-daylight': {
        const nextTheme: SceneThemeId = this.theme === 'atelier' ? 'halo' : 'atelier';
        this.setTheme(nextTheme, true);
        this.toast(`已切换至「${SCENES.find(s => s.id === nextTheme)?.name}」检验车漆光泽`, 'info');
        break;
      }
      case 'toggle-twotone': this.requestChange({ twoTone: !this.config.twoTone }); break;
      case 'toggle-doors': {
        if (!this.engine || this.fallbackMode) { this.toast('2D 模式下不显示车门 3D 开合', 'info'); break; }
        const open = this.engine.vehicle.toggleDoors();
        this.renderHudSoft();
        this.toast(open ? '前车门已开启，可旋转至侧面近看内饰' : '车门已关闭', 'info');
        break;
      }
      case 'expand-pack':
        this.expandedPack = this.expandedPack === d.id ? null : d.id!;
        this.renderHudSoft();
        break;
      case 'air-stance': {
        const next = parseFloat(d.val || '0');
        if (next !== 0 && !this.config.packs.includes('comfortAir')) {
          this.stance = 0;
          this.engine?.setAirStance(0);
          this.renderHudSoft();
          this.toast('请先选装「魔毯空气悬架包」，即可解锁高低车姿实时调节', 'warn');
          break;
        }
        this.stance = next;
        this.engine?.setAirStance(next);
        this.renderHudSoft();
        this.toast(next < 0 ? '车身已进入运动低趴姿态（-22mm）' : next > 0 ? '车身已举升至非铺装模式（+25mm）' : '已恢复标准巡航车高', 'info');
        break;
      }
      case 'clear-packs':
        if (this.config.packs.includes('winter') || this.config.packs.includes('aeroCarbon')) this.stance = 0;
        this.requestChange({ packs: [] });
        break;
      case 'apply-preset': {
        const p = CURATED_PRESETS.find(x => x.id === d.id);
        if (p) {
          this.undoStack.push(cloneCfg(this.config));
          this.config = cloneCfg(p.config);
          this.engine?.setConfig(this.config, true);
          this.engine?.vehicle.setTwoToneState(this.config.twoTone);
          this.renderHudSoft();
          this.goCam('hero');
          sound.chime('success');
          this.toast(`已试穿灵感套装「${p.name}」`, 'success');
        }
        break;
      }
      case 'finance-ratio':
        this.financeRatio = parseFloat(d.val || '0.3');
        this.renderHudSoft();
        break;
      case 'finance-term':
        this.financeTerm = parseInt(d.val || '36', 10);
        this.renderHudSoft();
        break;
      case 'undo': this.undo(); break;
      case 'redo': this.redo(); break;
      case 'reset-config':
        this.undoStack.push(cloneCfg(this.config));
        this.config = cloneCfg(DEFAULT_CONFIG);
        this.stance = 0;
        this.engine?.setAirStance(0);
        this.engine?.setConfig(this.config, true);
        this.engine?.vehicle.setTwoToneState(false);
        this.renderHudSoft();
        this.renderTopbar();
        this.goCam('hero');
        this.toast('已恢复默认展车配置（可点撤销找回）', 'info');
        if (this.modal?.type === 'settings') this.closeModal();
        break;
      case 'collapse-panel':
        this.panelCompact = !this.panelCompact;
        this.renderHud();
        this.engine?.setPanelCompact(this.panelCompact);
        break;
      case 'toggle-scene-menu': {
        this.sceneMenuOpen = !this.sceneMenuOpen;
        this.root.querySelectorAll('[data-scene-menu]').forEach(m => ((m as HTMLElement).hidden = !this.sceneMenuOpen));
        break;
      }
      case 'sheet-tap': break; // handled by pointerup drag logic
      case 'start-tour': this.startTour(); break;
      case 'light-show':
        if (this.engine && !this.fallbackMode) {
          this.engine.vehicle.triggerLightShow();
          sound.chime('light');
          this.toast('灯光秀开始：环厅呼吸与大灯流水点亮', 'info');
        } else this.toast('2D 模式暂不支持实时灯光秀', 'info');
        break;
      case 'toggle-hotspots':
        this.hotspotsVisible = !this.hotspotsVisible;
        this.renderHotspotsSkeleton();
        this.root.querySelectorAll('.hs-toggle-btn').forEach(b => b.classList.toggle('hs-on', this.hotspotsVisible));
        if (this.modal?.type === 'settings') this.renderModal();
        break;
      case 'toggle-spin':
        this.spinTurntable = !this.spinTurntable;
        this.engine?.setTurntableSpin(this.spinTurntable);
        this.renderHudSoft();
        break;
      case 'roam-node': {
        const nodes = [
          { id: 'C1', cam: [6.4, 1.65, 7.6] as [number, number, number], target: [0, 0.62, 0] as [number, number, number] },
          { id: 'C2', cam: [10.2, 1.65, 2.2] as [number, number, number], target: [0, 0.66, 0.2] as [number, number, number] },
          { id: 'C3', cam: [4.2, 1.5, 4.6] as [number, number, number], target: [0, 0.64, 0] as [number, number, number] },
          { id: 'C4', cam: [-9.2, 1.65, 5.6] as [number, number, number], target: [0, 0.68, 0] as [number, number, number] },
          { id: 'C5', cam: [6.8, 1.65, -7.4] as [number, number, number], target: [0, 0.72, 0] as [number, number, number], theme: 'coast' as SceneThemeId },
        ];
        const node = nodes.find(n => n.id === d.node);
        if (node && this.engine) {
          this.activeCam = null;
          if (node.theme) this.setTheme(node.theme, true);
          this.engine.cameraRig.goToPose(node.cam, node.target, 46, this.reduceMotion ? 0.35 : 2.0);
          this.renderHudSoft();
          this.toast(`漫游至 ${node.id} · ${node.id === 'C5' ? '海岸露台' : '展厅观景点'}`, 'info');
        }
        break;
      }
      case 'hs-focus-panel':
        this.activeHotspot = null;
        this.renderHotspotsSkeleton();
        document.getElementById('studio-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        break;
      case 'hotspot-tap':
        this.activeHotspot = this.activeHotspot === d.hs ? null : d.hs!;
        this.renderHotspotsSkeleton();
        break;
      case 'hs-camera':
        this.activeHotspot = null;
        this.goCam(d.cam as CameraPresetId);
        break;
      case 'hs-config':
        this.activeHotspot = null;
        this.gotoStep(d.step as StepId);
        break;
      case 'quick-select': {
        const kind = d.kind, id = d.id!;
        if (kind === 'trim') this.requestChange({ trim: id });
        else if (kind === 'paint') this.requestChange({ paint: id });
        else if (kind === 'wheel') this.requestChange({ wheel: id });
        else if (kind === 'caliper') this.requestChange({ caliper: id });
        else if (kind === 'interior') this.requestChange({ interior: id });
        else if (kind === 'pack') {
          const has = this.config.packs.includes(id);
          this.requestChange({ packs: has ? this.config.packs.filter(x => x !== id) : [...this.config.packs, id] });
        }
        // Re-open hotspot card with updated selected state
        const cur = this.activeHotspot;
        this.activeHotspot = cur;
        this.renderHotspotsSkeleton();
        break;
      }
      case 'toggle-sound': {
        const on = sound.toggle();
        this.toast(on ? '环境音效已开启' : '环境音效已关闭', 'info');
        this.renderTopbar();
        if (this.modal?.type === 'settings') this.renderModal();
        break;
      }
      case 'toggle-quality-menu':
        this.qualityMenuOpen = !this.qualityMenuOpen;
        const qm = document.getElementById('quality-menu');
        if (qm) qm.hidden = !this.qualityMenuOpen;
        break;
      case 'set-quality':
        this.setQuality(d.val as QualityLevel);
        break;
      case 'open-settings':
        this.closeAllMenus();
        this.openModal({ type: 'settings' });
        break;
      case 'toggle-reduce-motion':
        this.reduceMotion = !this.reduceMotion;
        this.renderModal();
        break;
      case 'toggle-fullscreen': this.toggleFullscreen(); break;
      case 'open-saved': this.openModal({ type: 'saved' }); break;
      case 'save-current': this.saveCurrentConfig(); break;
      case 'open-share': this.openModal({ type: 'share', tab: (d.tab as 'link' | 'poster') || 'link' }); break;
      case 'share-tab':
        this.shareTab = (d.tab as 'link' | 'poster') || 'link';
        if (this.modal?.type === 'share') this.modal.tab = this.shareTab;
        this.renderModal();
        break;
      case 'copy-share-url': this.copyText(this.buildShareUrl(), '分享链接已复制，粘贴给好友即可复刻同款车'); break;
      case 'download-poster': {
        if (!this.posterUrl) break;
        const a = document.createElement('a');
        a.href = this.posterUrl;
        a.download = `VELORA_${shortConfigCode(this.config)}_定制海报.png`;
        document.body.appendChild(a); a.click(); a.remove();
        this.toast('海报 PNG 已开始下载', 'success');
        break;
      }
      case 'regen-poster':
        this.posterUrl = null;
        void this.generatePoster();
        break;
      case 'toggle-compare-mode':
        this.compareMode = !this.compareMode;
        if (this.compareMode) this.compareIds = this.savedList.slice(0, 1).map(s => s.id);
        this.renderModal();
        break;
      case 'load-saved': {
        const s = this.savedList.find(x => x.id === d.id);
        if (s) {
          this.undoStack.push(cloneCfg(this.config));
          this.config = cloneCfg(s.config);
          this.engine?.setConfig(this.config, true);
          this.engine?.vehicle.setTwoToneState(this.config.twoTone);
          if (s.theme) this.setTheme(s.theme, false);
          this.closeModal();
          if (this.view !== 'studio') this.setMode('studio'); else this.renderHud();
          this.goCam('hero');
          this.toast(`已载入「${s.name}」`, 'success');
        }
        break;
      }
      case 'delete-saved':
        this.confirmDeleteId = d.id!;
        this.renderModal();
        break;
      case 'confirm-delete-saved':
        this.savedList = this.savedList.filter(x => x.id !== d.id);
        this.confirmDeleteId = null;
        this.persistSaved();
        this.renderModal();
        this.renderTopbar();
        this.toast('方案已删除', 'info');
        break;
      case 'open-booking':
        this.bookingErrors = {};
        this.openModal({ type: 'booking', view: 'form' });
        break;
      case 'bk-date':
        this.bookingForm.date = d.val!;
        this.renderModal();
        break;
      case 'bk-slot':
        this.bookingForm.slot = d.val || '14:00';
        this.renderModal();
        break;
      case 'toggle-privacy':
        this.privacyOpen = !this.privacyOpen;
        this.renderModal();
        break;
      case 'submit-booking': this.submitBooking(); break;
      case 'booking-records': {
        this.syncBookingTextInputs();
        this.openModal({ type: 'booking', view: 'records' });
        break;
      }
      case 'booking-new':
        this.openModal({ type: 'booking', view: 'form' });
        break;
      case 'cancel-booking': {
        const r = this.bookingRecords.find(x => x.id === d.id);
        if (r) { r.status = '已取消'; this.persistBookings(); this.renderModal(); this.toast('该试驾预约已取消', 'info'); }
        break;
      }
      case 'resolve-conflict': {
        const opt = this.conflictPrompt?.[d.which === 'secondary' ? 'secondary' : 'primary'];
        const basePatch = this.conflictPatch || {};
        this.closeModal();
        if (opt) {
          this.requestChange({ ...basePatch, ...opt.patch }, { skipConflict: true, toast: '已按推荐调整并应用' });
          // Ensure specific field feedback consistent
          void basePatch;
        }
        break;
      }
      case 'dismiss-snapshot':
        this.snapshotBanner = false;
        this.renderSnapshotBanner();
        this.toast('已解锁编辑，现在可以自由修改这台车的配置', 'info');
        break;
      case 'tour-exit':
        this.engine?.stopTour();
        this.engine?.setViewMode(this.view);
        break;
      case 'tour-toggle': this.toggleTourPlay(); break;
      case 'tour-prev': this.jumpTourRelative(-1); break;
      case 'tour-next': this.jumpTourRelative(1); break;
      case 'tour-go-studio':
        this.engine?.stopTour();
        this.setMode('studio');
        break;
      case 'close-modal': case 'backdrop-close':
        // Confirm delete state resets on close
        this.confirmDeleteId = null;
        this.closeModalAndClear();
        break;
    }
  }

  private jumpTourRelative(delta: number) {
    if (!this.engine) return;
    // Read current beat from tour overlay idx text
    const txt = document.getElementById('tour-idx')?.textContent || '';
    const m = txt.match(/0(\d)/);
    const cur = m ? parseInt(m[1], 10) - 1 : 0;
    this.engine.jumpTour(cur + delta);
  }

  private setQuality(q: QualityLevel) {
    this.currentQuality = q;
    this.qualityMenuOpen = false;
    this.engine?.applyQualityMode(q);
    const menu = document.getElementById('quality-menu'); if (menu) menu.hidden = true;
    this.renderTopbar();
    if (this.modal?.type === 'settings') this.renderModal();
    this.toast(`画质已设为「${this.engine?.qualityLabel || '自动'}」`, 'info');
  }

  /** 外部可查询的只读状态快照（用于自动化验收） */
  getDiagnostics() {
    return {
      view: this.view, step: this.step, theme: this.theme, config: this.config,
      quote: computeQuote(this.config), modal: this.modal?.type || null,
      fallback: this.fallbackMode, ready: !!this.engine?.ready,
      fps: this.currentFps, savedCount: this.savedList.length, bookings: this.bookingRecords.length,
    };
  }
}
