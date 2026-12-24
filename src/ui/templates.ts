import type { CameraPresetId, ConfigState, QuoteBreakdown, SceneThemeId, StepId } from '../types';
import {
  CALIPERS, CURATED_PRESETS, INTERIORS, PACKS, PAINTS, SCENES, STEPS, TRIMS, WHEELS,
  computeQuote, formatDelta, formatMoney, getCaliper, getInterior, getPaint, getTrim, getWheel, shortConfigCode,
} from '../data/config';
import { icon } from './icons';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

export function wheelSvg(style: number, size = 84): string {
  let spokes = '';
  if (style === 0) {
    for (let i = 0; i < 5; i++) {
      const a = i * 72;
      spokes += `<g transform="rotate(${a} 50 50)"><path d="M47 44 L44 12 L48 12 L49.5 44 Z M53 44 L56.5 12 L60 12 L53 44 Z" fill="currentColor"/></g>`;
    }
  } else if (style === 1) {
    for (let i = 0; i < 15; i++) {
      spokes += `<path transform="rotate(${i * 24} 50 50)" d="M47 42 Q40 24 30 10 L35 9 Q47 24 52 40 Z" fill="currentColor"/>`;
    }
  } else {
    for (let i = 0; i < 5; i++) {
      spokes += `<path transform="rotate(${i * 72} 50 50)" d="M46 44 Q45 30 34 14 L40 11 Q49 24 50 30 Q51 24 60 11 L66 14 Q55 30 54 44 Z" fill="currentColor"/>`;
    }
  }
  return `<svg class="wheel-svg" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="47" fill="#171B22" stroke="#2D333D" stroke-width="2"/>
    <circle cx="50" cy="50" r="36" fill="#232932" stroke="#B7C0CC" stroke-width="2.5"/>
    <g class="rim-spokes">${spokes}</g>
    <circle cx="50" cy="50" r="10" fill="#2B323D" stroke="#9EA8B6" stroke-width="1.5"/>
    <circle cx="50" cy="50" r="3.5" fill="#D4683A"/>
  </svg>`;
}

export function renderStepper(activeStep: StepId, mode: 'desktop' | 'mobile' = 'desktop'): string {
  const activeIdx = STEPS.findIndex(s => s.id === activeStep);
  return `<div class="stepper ${mode}" role="tablist" aria-label="选配步骤">
    ${STEPS.map((s, i) => `<button type="button" class="step-tab ${s.id === activeStep ? 'is-active' : ''} ${i < activeIdx ? 'is-done' : ''}" role="tab" aria-selected="${s.id === activeStep}" data-action="goto-step" data-step="${s.id}">
      <span class="step-idx">${i < activeIdx ? icon('check', 11) : s.num}</span><span class="step-name">${s.label}</span>
    </button>`).join('')}
  </div>`;
}

export function renderSceneRail(theme: SceneThemeId, dark = true): string {
  const thumb = (id: SceneThemeId) => id === 'halo' ? './scenes/s1-halo.jpg' : id === 'atelier' ? './scenes/s2-atelier.jpg' : './scenes/s3-coast.jpg';
  return `<div class="scene-rail ${dark ? 'dark' : 'light'}" aria-label="展厅场景切换">
    ${SCENES.map(s => `<button type="button" class="scene-rail-item ${theme === s.id ? 'is-active' : ''}" data-action="set-scene" data-scene="${s.id}" title="切换到${s.name}">
      <img src="${thumb(s.id)}" alt="${s.name}缩略图" loading="lazy"/>
      <span class="scene-rail-text"><b>${s.code} · ${s.name}</b><small>${s.en}</small></span>
      <span class="scene-active-dot"></span>
    </button>`).join('')}
  </div>`;
}

export function renderCamDock(activeCam: CameraPresetId | null, orbitOn: boolean, compact = false, hotspotsOn = true): string {
  const list: { id: CameraPresetId; label: string }[] = compact
    ? [{ id: 'hero', label: '前3/4' }, { id: 'side', label: '正侧' }, { id: 'rear', label: '车尾' }, { id: 'wheel', label: '轮毂' }, { id: 'top', label: '俯视' }]
    : [{ id: 'hero', label: '主视角' }, { id: 'side', label: '正侧' }, { id: 'front', label: '车头' }, { id: 'rear', label: '车尾' }, { id: 'wheel', label: '轮毂' }, { id: 'cockpit', label: '座舱' }, { id: 'top', label: '俯视' }];
  return `<div class="cam-dock" role="group" aria-label="镜头预设">
    ${list.map(c => `<button type="button" class="cam-pill ${activeCam === c.id ? 'is-active' : ''}" data-action="camera" data-cam="${c.id}">${c.label}</button>`).join('')}
    <span class="dock-sep"></span>
    <button type="button" class="cam-pill orbit-btn ${orbitOn ? 'is-orbit' : ''}" data-action="toggle-orbit" title="自动环绕车身">${icon('rotate', 14)}<span>环绕</span></button>
    ${compact ? '' : `<button type="button" class="cam-pill hs-toggle-btn ${hotspotsOn ? 'hs-on' : ''}" data-action="toggle-hotspots" title="显示或隐藏 3D 设计热点">${icon('info', 13)}<span>热点</span></button>`}
  </div>`;
}

function presetStrip(): string {
  return `<div class="preset-strip">
    <div class="section-mini-head">✦ 一键灵感套装</div>
    <div class="preset-row">
      ${CURATED_PRESETS.map(p => `<button type="button" class="preset-chip" data-action="apply-preset" data-id="${p.id}">
        <span class="preset-dots">${[getPaint(p.config.paint).color, '#C7CED7', getInterior(p.config.interior).leatherAccent].map(c => `<i style="background:${c}"></i>`).join('')}</span>
        <span>${esc(p.name)}</span>
      </button>`).join('')}
    </div>
  </div>`;
}

export function renderStepBody(step: StepId, cfg: ConfigState, quote: QuoteBreakdown, ui: { expandedPack: string | null; stance: number; financeRatio: number; financeTerm: number; activeCam: CameraPresetId | null }): string {
  const stepDef = STEPS.find(s => s.id === step)!;
  switch (step) {
    case 'trim': {
      return `<div class="trim-list">
        ${TRIMS.map(t => {
          const sel = cfg.trim === t.id;
          return `<button type="button" class="trim-card ${sel ? 'is-selected' : ''}" data-select-kind="trim" data-id="${t.id}" aria-pressed="${sel}">
            <div class="trim-top"><span class="trim-badge ${t.id === 'awd' ? 'accent' : ''}">${t.badge}</span><b class="price">${formatMoney(t.price)}</b></div>
            <div class="trim-title-row"><h4>${t.short}</h4><span class="sel-check">${icon('check', 13)}</span></div>
            <p class="muted small-text">${t.power}</p>
            <div class="trim-specs"><div><b>${t.range}</b><span>km CLTC</span></div><div><b>${t.accel}</b><span>s 零百</span></div><div><b>${t.drive}</b><span>驱动</span></div></div>
            <ul class="feature-list">${t.highlights.map(h => `<li>${icon('check', 12)}${esc(h)}</li>`).join('')}</ul>
          </button>`;
        }).join('')}
      </div>
      <div class="tip-box">${icon('info', 15)}<span>切换版本会自动重算轮毂标配抵扣与续航加速，已选车漆、内饰与套件保持不变。</span></div>`;
    }
    case 'paint': {
      const p = getPaint(cfg.paint);
      const finishTag = p.satin ? '哑光清漆' : p.id === 'glacier-white' ? '云母珠光漆' : '双层金属清漆';
      return `<div class="paint-grid">
        ${PAINTS.map(item => {
          const sel = item.id === cfg.paint;
          return `<button type="button" class="paint-card ${sel ? 'is-selected' : ''}" data-select-kind="paint" data-id="${item.id}" aria-pressed="${sel}" title="${esc(item.name)}">
            <span class="paint-orb" style="background:${item.swatch}"><i></i></span>
            <span class="paint-card-name">${item.name.replace(' · 哑光', '')}</span>
            <span class="paint-card-price">${formatDelta(item.price)}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="detail-card paint-detail" data-live="paint-detail">
        <div class="detail-head"><div><b>${p.name}</b><span class="en-sub">${p.en}</span></div><span class="pill-tag">${finishTag}</span></div>
        <p class="detail-desc">${esc(p.desc)}</p>
        <div class="detail-foot"><span class="muted small-text">选装价格</span><b class="copper">${formatDelta(p.price)}</b></div>
      </div>
      <div class="action-grid-2">
        <button type="button" class="btn-subtle" data-action="paint-sweep">${icon('sparkles', 15)}掠光演示</button>
        <button type="button" class="btn-subtle" data-action="toggle-daylight">${icon('contrast', 15)}日光 / 暗钛对比</button>
      </div>
      <div class="switch-row">
        <div><b>高光黑悬浮车顶</b><small>黑化 A/B/C 柱与车顶，+¥3,000</small></div>
        <button type="button" class="switch-toggle ${cfg.twoTone ? 'is-on' : ''}" role="switch" aria-checked="${cfg.twoTone}" aria-label="高光黑悬浮车顶" data-action="toggle-twotone"><i></i></button>
      </div>
      ${presetStrip()}`;
    }
    case 'wheel': {
      const w = getWheel(cfg.wheel);
      return `<div class="wheel-list">
        ${WHEELS.map(item => {
          const sel = item.id === cfg.wheel;
          const d = item.delta[cfg.trim] ?? item.delta.rwd;
          return `<button type="button" class="wheel-card ${sel ? 'is-selected' : ''}" data-select-kind="wheel" data-id="${item.id}" aria-pressed="${sel}">
            <div class="wheel-thumb">${wheelSvg(item.style, 80)}</div>
            <div class="wheel-info">
              <div class="wheel-title"><b>${item.name}</b></div>
              <p class="muted small-text">${item.tag} · ${item.desc.slice(0, 24)}…</p>
              <div class="wheel-meta"><span class="price-inline ${d < 0 ? 'saving' : ''}" data-wheel-delta="${item.id}">${formatDelta(d)}</span><span class="range-chip ${item.rangeDelta < 0 ? 'down' : 'up'}">续航 ${item.rangeDelta > 0 ? '+' : ''}${item.rangeDelta}km</span></div>
            </div>
          </button>`;
        }).join('')}
      </div>
      <div class="section-mini-head">制动卡钳配色 <span class="copper">${esc(getCaliper(cfg.caliper).name)}</span></div>
      <div class="caliper-row">
        ${CALIPERS.map(c => `<button type="button" class="caliper-btn ${c.id === cfg.caliper ? 'is-selected' : ''}" data-select-kind="caliper" data-id="${c.id}" aria-pressed="${c.id === cfg.caliper}">
          <i class="caliper-dot" style="background:${c.swatch}"></i><span>${c.name.replace('卡钳', '')}</span><small>${formatDelta(c.price)}</small>
        </button>`).join('')}
      </div>
      <div class="tip-box">${icon('info', 15)}<span data-live="wheel-tip">更换轮毂触发空悬举升与新旧轮毂替换动画；当前选装 ${w.size}" 轮毂。</span></div>
      <button type="button" class="btn-subtle full" data-action="camera" data-cam="wheel">${icon('wheel', 15)}查看轮毂微距特写</button>`;
    }
    case 'interior': {
      return `<div class="interior-list">
        ${INTERIORS.map(item => {
          const sel = item.id === cfg.interior;
          return `<button type="button" class="interior-card ${sel ? 'is-selected' : ''}" data-select-kind="interior" data-id="${item.id}" aria-pressed="${sel}">
            <div class="cm-strip">${item.swatches.map(c => `<i style="background:${c}"></i>`).join('')}</div>
            <div class="interior-title"><b>${item.name}</b><span class="copper">${formatDelta(item.price)}</span></div>
            <span class="en-sub">${item.en}</span>
            <p class="detail-desc">${item.desc}</p>
          </button>`;
        }).join('')}
      </div>
      <div class="section-mini-head">座舱观察视角</div>
      <div class="seg-group three">
        <button type="button" class="seg-btn ${ui.activeCam === 'cockpit' ? 'is-on' : ''}" data-action="camera" data-cam="cockpit">驾驶位</button>
        <button type="button" class="seg-btn ${ui.activeCam === 'rearSeat' ? 'is-on' : ''}" data-action="camera" data-cam="rearSeat">后排视角</button>
        <button type="button" class="seg-btn ${ui.activeCam === 'hero' ? 'is-on' : ''}" data-action="camera" data-cam="hero">外观</button>
      </div>
      <button type="button" class="btn-subtle full" data-action="toggle-doors">${icon('eye', 15)}<span>切换车门开合演示</span></button>`;
    }
    case 'pack': {
      const selectedCount = cfg.packs.length;
      return `<div class="pack-head-row"><span class="muted small-text">已选 <b class="copper">${selectedCount}</b> / ${PACKS.length} 项选装包</span>${selectedCount ? `<button type="button" class="text-btn" data-action="clear-packs">清空套件</button>` : ''}</div>
      <div class="pack-list">
        ${PACKS.map(p => {
          const sel = cfg.packs.includes(p.id);
          const expanded = ui.expandedPack === p.id;
          const warn = (p.id === 'winter' && cfg.wheel === 'w22') || (p.id === 'aeroCarbon' && cfg.trim === 'rwd');
          return `<div class="pack-card ${sel ? 'is-selected' : ''}" data-pack-card="${p.id}">
            <div class="pack-main-row">
              <button type="button" class="pack-main" data-select-kind="pack" data-id="${p.id}" aria-pressed="${sel}">
                <span class="pack-icon">${icon(p.icon, 20)}</span>
                <span class="pack-text"><b>${p.name}</b><small>${p.summary}</small>${warn ? `<em class="warn-tag">与当前轮毂/版本需调整</em>` : ''}</span>
                <span class="pack-right"><b class="price-inline">${formatDelta(p.price)}</b><i class="pack-check">${icon('check', 12)}</i></span>
              </button>
              <button type="button" class="pack-expand" data-action="expand-pack" data-id="${p.id}" aria-expanded="${expanded}" aria-label="查看${p.name}详情">${icon(expanded ? 'chevronUp' : 'chevronDown', 15)}</button>
            </div>
            ${expanded ? `<div class="pack-detail"><p>${p.detail}</p><ul>${p.points.map(pt => `<li>${icon('check', 12)}${esc(pt)}</li>`).join('')}</ul></div>` : ''}
          </div>`;
        }).join('')}
      </div>
      ${cfg.packs.includes('comfortAir') ? `<div class="stance-box"><div class="section-mini-head">空气悬架车身姿态</div><div class="seg-group three">
        <button type="button" class="seg-btn ${ui.stance === 0 ? 'is-on' : ''}" data-action="air-stance" data-val="0">标准</button>
        <button type="button" class="seg-btn ${ui.stance === -0.024 ? 'is-on' : ''}" data-action="air-stance" data-val="-0.024">低趴</button>
        <button type="button" class="seg-btn ${ui.stance === 0.026 ? 'is-on' : ''}" data-action="air-stance" data-val="0.026">举升</button>
      </div></div>` : ''}
      ${presetStrip()}`;
    }
    case 'summary': {
      const trim = getTrim(cfg.trim), paint = getPaint(cfg.paint), wheel = getWheel(cfg.wheel), interior = getInterior(cfg.interior), cal = getCaliper(cfg.caliper);
      const down = Math.round(quote.total * ui.financeRatio / 100) * 100;
      const loan = quote.total - down;
      const r = 0.0299 / 12, n = ui.financeTerm;
      const monthly = Math.round(loan * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
      const line = (label: string, val: string, price: string, step: StepId) => `<div class="manifest-row"><span class="m-label">${label}</span><span class="m-val">${esc(val)}</span><span class="m-price">${price}</span><button type="button" class="text-btn" data-action="goto-step" data-step="${step}">修改</button></div>`;
      return `<div class="manifest card-block">
        ${line('车型版本', trim.short, formatMoney(quote.basePrice), 'trim')}
        ${line('外观车漆', paint.name, formatDelta(quote.paintPrice), 'paint')}
        ${line('锻造轮毂', wheel.name, formatDelta(quote.wheelDelta), 'wheel')}
        ${line('制动卡钳', cal.name, formatDelta(quote.caliperPrice), 'wheel')}
        ${line('内饰主题', interior.name, formatDelta(quote.interiorPrice), 'interior')}
        ${line('双拼车顶', cfg.twoTone ? '高光黑悬浮顶' : '车身同色', formatDelta(quote.twoTonePrice), 'paint')}
        ${quote.packItems.length ? quote.packItems.map(p => line('功能套件', p.name, formatMoney(p.price), 'pack')).join('') : `<div class="manifest-row"><span class="m-label">功能套件</span><span class="m-val muted">未选装</span><span class="m-price">¥0</span><button type="button" class="text-btn" data-action="goto-step" data-step="pack">添加</button></div>`}
      </div>
      <div class="finance-box card-block">
        <div class="section-mini-head">${icon('zap', 14)} 金融方案试算</div>
        <div class="seg-group four"><span class="seg-label">首付</span>${[0.3, 0.4, 0.5].map(v => `<button type="button" class="seg-btn ${Math.abs(ui.financeRatio - v) < 0.01 ? 'is-on' : ''}" data-action="finance-ratio" data-val="${v}">${v * 100}%</button>`).join('')}</div>
        <div class="seg-group four"><span class="seg-label">期数</span>${[24, 36, 60].map(v => `<button type="button" class="seg-btn ${ui.financeTerm === v ? 'is-on' : ''}" data-action="finance-term" data-val="${v}">${v} 期</button>`).join('')}</div>
        <div class="finance-out"><div><span class="muted small-text">首付约 ${formatMoney(down)}</span><small class="muted">年化费率约 2.99% · 仅供参考</small></div><div class="finance-monthly"><b>${formatMoney(monthly)}</b><span>/月</span></div></div>
      </div>
      <div class="summary-cta-stack">
        <button type="button" class="btn-primary full lg" data-action="open-booking">预约试驾体验 ${icon('arrowRight', 16)}</button>
        <div class="action-grid-2">
          <button type="button" class="btn-dark-soft" data-action="open-share" data-tab="poster">${icon('camera', 15)}分享海报</button>
          <button type="button" class="btn-subtle" data-action="save-current">${icon('bookmark', 15)}保存方案</button>
        </div>
      </div>`;
    }
  }
  void stepDef;
  return '';
}

export function renderStudioSummaryCard(cfg: ConfigState, q: QuoteBreakdown): string {
  const trim = getTrim(cfg.trim);
  return `<div class="summary-head"><span>当前方案</span><button type="button" class="code-chip" data-action="open-share" data-tab="link" title="复制分享链接">${shortConfigCode(cfg)}</button></div>
    <div class="summary-model">${trim.name}</div>
    <div class="metric-chips"><span data-live-metric="range">${q.range} km CLTC</span><span data-live-metric="accel">${q.accel} s 零百</span></div>
    <div class="price-lines">
      <div><span>基础车价</span><b data-live-price="base">${formatMoney(q.basePrice)}</b></div>
      <div><span>选装合计</span><b data-live-price="options">${q.optionsTotal === 0 ? '¥0' : (q.optionsTotal > 0 ? '+¥' : '-¥') + Math.abs(q.optionsTotal).toLocaleString('zh-CN')}</b></div>
    </div>
    <div class="total-row"><span>预估含税总价</span><b class="total-price" data-live-price="total" data-value="${q.total}">${formatMoney(q.total)}</b></div>
    <div class="summary-actions">
      <button type="button" class="btn-subtle" data-action="goto-step" data-step="summary">明细与试算</button>
      <button type="button" class="btn-dark-soft" data-action="open-share" data-tab="poster">海报分享</button>
    </div>`;
}

export function renderLandingHud(cfg: ConfigState, q: QuoteBreakdown, theme: SceneThemeId, activeCam: CameraPresetId | null, orbitOn: boolean): string {
  const p = getPaint(cfg.paint), w = getWheel(cfg.wheel), it = getInterior(cfg.interior);
  return `<div class="landing-hud">
    <div class="landing-copy">
      <div class="eyebrow"><i></i>VELORA S1 · SPORT GT</div>
      <h1>光落成境，<br/><span>车如其人</span></h1>
      <p class="landing-lead">一座可步入的品牌光影美术馆，一间精准可信的在线定制工坊。<br/>双层清漆金属车身、静谧豪华座舱与 800V 高压平台。</p>
      <div class="landing-specs">
        <div><b>${TRIMS[2].accel}<small>s</small></b><span>零百加速</span></div>
        <div><b>720<small>km</small></b><span>CLTC 续航</span></div>
        <div><b>800<small>V</small></b><span>高压架构</span></div>
      </div>
      <div class="landing-ctas">
        <button type="button" class="btn-primary xl" data-action="enter-studio">开始定制 ${icon('arrowRight', 17)}</button>
        <button type="button" class="btn-glass xl" data-action="enter-showroom">展厅漫游</button>
      </div>
    </div>
    <div class="landing-scene-card glass-dark">
      <div class="mini-card-label">展厅光影氛围</div>
      ${renderSceneRail(theme, true)}
    </div>
    <div class="landing-config glass-dark">
      <div class="mini-card-label">当前展车配置 <button type="button" class="text-btn light" data-action="reset-config" title="恢复默认配置">重置</button></div>
      <div class="mini-config-name">${esc(p.name)} · ${w.size}" 轮毂</div>
      <div class="mini-config-sub"><i class="dot-swatch" style="background:${p.color}"></i>${esc(it.name)}内饰 · 预估 ${formatMoney(q.total)}</div>
    </div>
    <div class="landing-dock-wrap">${renderCamDock(activeCam, orbitOn, window.innerWidth < 960)}</div>
  </div>`;
}

export function renderShowroomHud(cfg: ConfigState, theme: SceneThemeId, activeCam: CameraPresetId | null, orbitOn: boolean, ui: { doorsOpen: boolean; hotspotsVisible: boolean; spinTurntable: boolean }): string {
  const p = getPaint(cfg.paint);
  const nodeDots = [
    { id: 'C1', x: 82, y: 34, label: '光环主环' }, { id: 'C2', x: 92, y: 80, label: '灯影长廊' },
    { id: 'C3', x: 64, y: 42, label: '光环近赏' }, { id: 'C4', x: 22, y: 62, label: '幕墙观景' }, { id: 'C5', x: 36, y: 116, label: '海岸露台' },
  ];
  return `<div class="showroom-hud">
    <div class="showroom-left">
      <div class="glass-dark scene-rail-box">
        <div class="mini-card-label">光影展厅 <span>3 座主题空间</span></div>
        ${renderSceneRail(theme, true)}
      </div>
      <div class="glass-dark curator-card">
        <div class="mini-card-label">展厅体验</div>
        <button type="button" class="btn-copper-soft full" data-action="start-tour">${icon('play', 13)} 90s 策展导览</button>
        <div class="curator-grid">
          <button type="button" class="mini-tool-btn" data-action="light-show">${icon('zap', 15)}<span>灯光秀</span></button>
          <button type="button" class="mini-tool-btn ${ui.doorsOpen ? 'is-on' : ''}" data-action="toggle-doors">${icon('eye', 15)}<span>${ui.doorsOpen ? '关闭车门' : '车门开合'}</span></button>
          <button type="button" class="mini-tool-btn ${ui.hotspotsVisible ? 'is-on' : ''}" data-action="toggle-hotspots">${icon('info', 15)}<span>热点标注</span></button>
          <button type="button" class="mini-tool-btn ${ui.spinTurntable ? 'is-on' : ''}" data-action="toggle-spin">${icon('rotate', 15)}<span>展台慢转</span></button>
        </div>
      </div>
    </div>
    <div class="minimap-card glass-dark">
      <div class="mini-card-label">漫游导览图 <span>点选移动</span></div>
      <svg viewBox="0 0 124 138" class="minimap-svg" aria-label="展厅漫游小地图">
        <circle cx="62" cy="70" r="52" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.16)"/>
        <circle cx="62" cy="70" r="30" fill="none" stroke="rgba(240,180,142,0.35)" stroke-dasharray="3 3"/>
        <circle cx="62" cy="70" r="19" fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.25)"/>
        <rect x="52" y="65" width="20" height="9" rx="3" fill="#C8CDD3" transform="rotate(-25 62 70)"/>
        ${nodeDots.map(n => `<g class="map-node" data-action="roam-node" data-node="${n.id}" tabindex="0" role="button" aria-label="前往${n.label}"><circle cx="${n.x}" cy="${n.y}" r="10" fill="transparent"/><circle class="map-dot" cx="${n.x}" cy="${n.y}" r="4.5" fill="#D4683A"/><text x="${n.x + 7}" y="${n.y - 5}" font-size="7.5" fill="#D8DEE8">${n.id}</text></g>`).join('')}
      </svg>
      <div class="minimap-foot">当前展车：<b>${esc(p.name)}</b></div>
    </div>
    <div class="showroom-bottom">
      <div class="showroom-cta glass-dark">
        <div><small>喜欢现在的搭配？</small><b>${esc(p.name)} · ${formatMoney(computeQuote(cfg).total)}</b></div>
        <button type="button" class="btn-primary" data-action="enter-studio">进入选配工坊 ${icon('arrowRight', 15)}</button>
      </div>
      ${renderCamDock(activeCam, orbitOn, window.innerWidth < 960)}
    </div>
  </div>`;
}

export function renderStudioHud(step: StepId, cfg: ConfigState, q: QuoteBreakdown, theme: SceneThemeId, ui: { panelCompact: boolean; activeCam: CameraPresetId | null; orbitOn: boolean; bodyHtml: string; mobileDetent: string }): string {
  const sIdx = STEPS.findIndex(s => s.id === step);
  const stepDef = STEPS[sIdx];
  const nextLabel = sIdx < STEPS.length - 1 ? `下一步：${STEPS[sIdx + 1].label}` : '预约试驾体验';
  const isMobile = window.innerWidth < 960;
  const nextAction = sIdx < STEPS.length - 1 ? 'next-step' : 'open-booking';

  if (isMobile) {
    return `<div class="studio-mobile">
      <div class="mobile-top-tools">
        <div class="scene-compact-menu-wrap">
          <button type="button" class="glass-dark scene-cycle-pill" data-action="toggle-scene-menu">${icon('sun', 14)}<span>${SCENES.find(s => s.id === theme)?.short}舞台</span>${icon('chevronDown', 12)}</button>
          ${uiSceneMenu(theme)}
        </div>
        <button type="button" class="glass-dark cam-reset-pill" data-action="camera" data-cam="hero">${icon('camera', 14)}视角</button>
      </div>
      <div class="mobile-bottom-sheet glass-light detent-${ui.mobileDetent}" id="mobile-sheet">
        <div class="sheet-handle-area" data-action="sheet-tap">
          <div class="sheet-handle"></div>
          <div class="sheet-mini-head"><b>${stepDef.title}</b><span class="copper">${stepDef.num} / 06</span></div>
        </div>
        <div class="mobile-stepper-wrap">${renderStepper(step, 'mobile')}</div>
        <div class="sheet-scroll" id="studio-scroll">${ui.bodyHtml}</div>
        <div class="sheet-footer">
          <div class="sheet-total"><small>预估总价</small><b class="total-price" data-live-price="total" data-value="${q.total}">${formatMoney(q.total)}</b></div>
          <button type="button" class="btn-primary sheet-next" data-action="${nextAction}">${sIdx < STEPS.length - 1 ? '下一步：' + STEPS[sIdx + 1].label : '预约试驾'} ${icon('arrowRight', 14)}</button>
        </div>
      </div>
    </div>`;
  }

  return `<div class="studio-desktop">
    <aside class="studio-panel glass-light ${ui.panelCompact ? 'is-collapsed' : ''}" id="studio-panel">
      <div class="panel-head">
        <div><div class="micro-label">VELORA ATELIER · 在线定制</div><h3 class="panel-title">${stepDef.title}</h3></div>
        <div class="panel-head-right"><span class="step-badge">${stepDef.num} / 06</span><button type="button" class="icon-btn dark-hover" data-action="collapse-panel" title="${ui.panelCompact ? '展开选配面板' : '收起选配面板'}">${icon(ui.panelCompact ? 'menu' : 'chevronDown', 17)}</button></div>
      </div>
      <div class="stepper-wrap">${renderStepper(step, 'desktop')}</div>
      <div class="panel-scroll" id="studio-scroll">${ui.bodyHtml}</div>
      <div class="panel-footer">
        <button type="button" class="btn-prev" data-action="prev-step" ${sIdx === 0 ? 'disabled' : ''} title="上一步">${icon('arrowLeft', 16)}</button>
        <button type="button" class="btn-primary panel-next" data-action="${nextAction}"><span>${nextLabel}</span>${icon('arrowRight', 15)}</button>
      </div>
    </aside>
    <div class="studio-stage-tools">
      <div class="scene-compact-menu-wrap">
        <button type="button" class="glass-light scene-cycle-pill desktop-scene-pill" data-action="toggle-scene-menu"><span class="theme-dot ${theme}"></span><span>舞台：${SCENES.find(s => s.id === theme)?.name}</span>${icon('chevronDown', 12)}</button>
        ${uiSceneMenu(theme, true)}
      </div>
      ${renderCamDock(ui.activeCam, ui.orbitOn, true)}
    </div>
    <div class="summary-card glass-light" id="summary-card">${renderStudioSummaryCard(cfg, q)}</div>
  </div>`;
}

function uiSceneMenu(theme: SceneThemeId, light = false): string {
  return `<div class="popover-menu scene-menu ${light ? 'light' : 'dark'}" data-scene-menu hidden>
    ${SCENES.map(s => `<button type="button" class="menu-item ${s.id === theme ? 'is-active' : ''}" data-action="set-scene" data-scene="${s.id}">
      <img src="${s.id === 'halo' ? './scenes/s1-halo.jpg' : s.id === 'atelier' ? './scenes/s2-atelier.jpg' : './scenes/s3-coast.jpg'}" alt=""/>
      <span><b>${s.name}</b><small>${s.desc.slice(0, 16)}…</small></span>
      ${s.id === theme ? icon('check', 15) : ''}
    </button>`).join('')}
  </div>`;
}

export function renderStepHotspotHint(step: StepId): string | null {
  const map: Partial<Record<StepId, string>> = { paint: 'paint', wheel: 'wheel', interior: 'cabin', pack: 'roof' };
  return map[step] || null;
}
