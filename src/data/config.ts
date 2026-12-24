import type { CameraPreset, ConfigState, ConflictPrompt, QuoteBreakdown, SceneThemeId, StepId, ViewMode } from '../types';

export interface PaintDef {
  id: string; name: string; en: string; price: number;
  color: string; metalness: number; roughness: number; clearcoat: number; ccRough: number;
  flake: number; satin?: boolean; swatch: string; desc: string;
}

export const PAINTS: PaintDef[] = [
  { id: 'liquid-silver', name: '液态钛银', en: 'Liquid Titanium', price: 0, color: '#C8CDD3', metalness: 0.86, roughness: 0.22, clearcoat: 1.0, ccRough: 0.045, flake: 0.045, swatch: 'linear-gradient(135deg,#EEF0F3,#B2B8C0 55%,#7B838E)', desc: '双层清漆冷钛金属漆，随角泛出细腻银粉光泽，在暗钛光环下立体感最佳。' },
  { id: 'glacier-white', name: '冰川珠光白', en: 'Glacier Pearl', price: 6000, color: '#E9ECE7', metalness: 0.32, roughness: 0.24, clearcoat: 1.0, ccRough: 0.055, flake: 0.02, swatch: 'linear-gradient(135deg,#FFFFFF,#EBEEE9 60%,#CFD5D5)', desc: '三层云母珠光工艺，日光下纯净温润，侧光下带有柔和暖白折射。' },
  { id: 'obsidian-black', name: '曜石黑', en: 'Obsidian Black', price: 0, color: '#14181E', metalness: 0.78, roughness: 0.19, clearcoat: 1.0, ccRough: 0.035, flake: 0.035, swatch: 'linear-gradient(135deg,#4C5562,#161B22 58%,#080A0E)', desc: '高亮深黑底漆搭配超平清漆镜面，像一整块被打磨过的黑曜石。' },
  { id: 'fjord-blue', name: '海湾蓝', en: 'Fjord Blue', price: 8000, color: '#3A6E96', metalness: 0.8, roughness: 0.22, clearcoat: 1.0, ccRough: 0.045, flake: 0.05, swatch: 'linear-gradient(135deg,#86B9DF,#3E6C8E 58%,#22435E)', desc: '灵感源自北欧峡湾深水色，冷蓝金属随角在青灰与深海蓝之间流转。' },
  { id: 'ember-bronze', name: '熔岩铜', en: 'Ember Bronze', price: 8000, color: '#95573B', metalness: 0.84, roughness: 0.23, clearcoat: 1.0, ccRough: 0.05, flake: 0.055, swatch: 'linear-gradient(135deg,#D18F69,#93563B 58%,#592F20)', desc: '暖铜云母与铝粉双层混色，复古 GT 气息与熔铜卡钳形成天然呼应。' },
  { id: 'moss-satin', name: '苔原绿 · 哑光', en: 'Moss Sage Satin', price: 12000, color: '#647263', metalness: 0.58, roughness: 0.43, clearcoat: 0.32, ccRough: 0.38, flake: 0.025, satin: true, swatch: 'linear-gradient(135deg,#8B9986,#636F63 60%,#444F45)', desc: '柔雾消光清漆工艺，弱化镜面反射，让猎装车身曲面回归雕塑本身。' },
];

export interface WheelDef {
  id: string; name: string; en: string; size: number; style: number;
  delta: Record<string, number>; rangeDelta: number; priceLabelBase: number;
  finish: 'dark' | 'silver' | 'forged'; desc: string; tag: string;
}

export const WHEELS: WheelDef[] = [
  { id: 'w20', name: '20" 星芒低风阻轮毂', en: '20" Aero Star', size: 20, style: 0, delta: { rwd: 0, awd: -8000, gt: -12000 }, rangeDelta: 12, priceLabelBase: 0, finish: 'dark', tag: '标配舒适向', desc: '10 辐暗钛半抛光造型，低风阻导风槽设计，簧下质量轻，续航最优。' },
  { id: 'w21', name: '21" 涡轮锻造轮毂', en: '21" Turbine Forged', size: 21, style: 1, delta: { rwd: 12000, awd: 0, gt: 0 }, rangeDelta: 0, priceLabelBase: 12000, finish: 'silver', tag: '热销选装', desc: '15 道钻石切割旋压涡轮叶片，高亮银切面与深钛内凹形成强烈对比。' },
  { id: 'w22', name: '22" 锻造五瓣轮毂', en: '22" Petal Monoblock', size: 22, style: 2, delta: { rwd: 28000, awd: 20000, gt: 20000 }, rangeDelta: -24, priceLabelBase: 28000, finish: 'forged', tag: '旗舰性能', desc: '五瓣 Y 型锻造结构，高光黑辐条配精铣切面，搭配大打孔盘极具力量感。' },
];

export interface CaliperDef { id: string; name: string; color: string; price: number; swatch: string; }
export const CALIPERS: CaliperDef[] = [
  { id: 'copper', name: '熔铜卡钳', color: '#C8683E', price: 0, swatch: '#C8683E' },
  { id: 'red', name: '竞速红卡钳', color: '#C22B27', price: 2500, swatch: '#C22B27' },
  { id: 'gold', name: '竞速金卡钳', color: '#D5A53B', price: 2500, swatch: '#D5A53B' },
  { id: 'titanium', name: '钛银灰卡钳', color: '#7E8793', price: 0, swatch: '#7E8793' },
];

export interface InteriorDef {
  id: string; name: string; en: string; price: number; desc: string;
  leatherAccent: string; leatherMain: string; insert: string; trimColor: string; trimRough: number; trimMetal: number;
  ambient: string; clusterAccent: string; swatches: string[];
}
export const INTERIORS: InteriorDef[] = [
  { id: 'oat', name: '晨雾米灰', en: 'Morning Oat', price: 0, desc: '燕麦米灰半苯胺 Nappa 座椅，暖棕开孔木饰板与哑光拉丝钛饰条。', leatherAccent: '#CBBFAB', leatherMain: '#3A3836', insert: '#A99E8E', trimColor: '#7C6853', trimRough: 0.5, trimMetal: 0.05, ambient: '#F0A36E', clusterAccent: '#8FD4E8', swatches: ['#CBBFAB', '#7C6853', '#CBD0D6', '#E07845'] },
  { id: 'obsidian', name: '曜石黑钛', en: 'Obsidian Titanium', price: 6000, desc: '炭黑半苯胺真皮与枪灰金属饰板，冰川青氛围灯带，纯粹驾驶者座舱。', leatherAccent: '#242A33', leatherMain: '#171B21', insert: '#303742', trimColor: '#6F7988', trimRough: 0.28, trimMetal: 0.9, ambient: '#78D4EE', clusterAccent: '#8FD4E8', swatches: ['#242A33', '#151920', '#6F7988', '#78D4EE'] },
  { id: 'cognac', name: '琥珀干邑', en: 'Cognac Amber', price: 12000, desc: '干邑棕头层真皮配烟熏胡桃木与古铜拉丝铝，GT 长途巡航的豪华温度。', leatherAccent: '#9A5234', leatherMain: '#2A231F', insert: '#75402A', trimColor: '#4F3625', trimRough: 0.46, trimMetal: 0.12, ambient: '#F2A268', clusterAccent: '#F0B48E', swatches: ['#9A5234', '#4F3625', '#B08D57', '#F2A268'] },
];

export interface TrimDef {
  id: string; name: string; short: string; badge: string; price: number;
  range: number; accel: number; power: string; drive: string; desc: string; highlights: string[];
}
export const TRIMS: TrimDef[] = [
  { id: 'rwd', name: '曜境 S1 · 后驱长续航', short: '后驱长续航', badge: '都市长途首选', price: 289800, range: 720, accel: 5.9, power: '310 kW · 单电机后驱', drive: '后置后驱', desc: '为城市通勤与周末远行而生，超长续航与平顺质感兼得。', highlights: ['CLTC 720 km 超长续航', '800V 高压快充 15 分钟补能 400km', '20" 低风阻星芒轮毂标配'] },
  { id: 'awd', name: '曜境 S1 · 四驱性能', short: '四驱性能', badge: '均衡推荐', price: 329800, range: 680, accel: 4.5, power: '480 kW · 双电机四驱', drive: '智能电动四驱', desc: '动力与优雅的最佳平衡点，21" 涡轮锻造轮毂原厂标配。', highlights: ['双电机 480 kW 智能四驱', '4.5s 零百加速 · 680km 续航', '21" 涡轮锻造轮毂标配'] },
  { id: 'gt', name: '曜境 S1 · 猎装旗舰 GT', short: '猎装旗舰 GT', badge: '满配旗舰', price: 369800, range: 640, accel: 3.4, power: '620 kW · 高性能三电机', drive: '扭矩矢量四驱', desc: '旗舰动力与全套碳纤维运动基因，解锁赛道级驾控体验。', highlights: ['3.4s 零百加速 · 620 kW 峰值功率', '后轮主动转向 + 碳陶制动预置', '21" 锻造轮毂与运动排气声浪'] },
];

export interface PackDef {
  id: string; name: string; en: string; price: number; icon: string; summary: string; detail: string; points: string[]; camera: string;
}
export const PACKS: PackDef[] = [
  { id: 'drivePro', name: '曜境高阶智驾包', en: 'Velora Pilot Max', price: 18800, icon: 'radar', summary: '车顶激光雷达模块 · 高速/城区领航辅助', detail: '新增车顶前缘流线型激光雷达模组与侧翼感知摄像头装饰件，支持高阶领航辅助硬件预埋。', points: ['车顶隐藏式激光雷达模组', '侧翼高清感知摄像头组件', '5 年城市 + 高速领航服务订阅'], camera: 'hero' },
  { id: 'aeroCarbon', name: '碳纤维空气动力包', en: 'Carbon Aero Dynamics', price: 22000, icon: 'aero', summary: '碳纤维前唇 / 侧裙导流刃 / 猎装尾翼', detail: '干碳编织纹理空气动力学套件，降低高速升力并强化车身侧面雕塑张力。适配四驱与旗舰宽体底盘。', points: ['干碳纤维竞技前唇', '车身同色侧裙碳纤维导流刃', '尾门一体式碳纤维扰流尾翼'], camera: 'side' },
  { id: 'comfortAir', name: '魔毯空气悬架包', en: 'Magic Carpet Air', price: 14800, icon: 'suspension', summary: '双腔空气悬架 · 车身高低可调', detail: '支持「标准巡航」与「运动低趴」两种车身姿态切换，选装后在 3D 车身上实时呈现悬挂高度变化。', points: ['双腔空气弹簧 + CDC 连续阻尼', '运动低趴姿态（车身下降 22mm）', '非铺装路面举升模式（+25mm）'], camera: 'side' },
  { id: 'winter', name: '冬季畅行包', en: 'Winter Touring Pack', price: 8800, icon: 'snow', summary: '20" 冬季胎套装 · 座椅/方向盘极速加热', detail: '包含 20" 冬季胎套装、前后排座椅快速加热与方向盘加热（内含 20" 冬季胎，因此与 22" 轮毂互斥）。', points: ['20" 专用冬季胎四轮套装', '三档极速座椅与方向盘加热', '热泵电池低温预加热策略'], camera: 'wheel' },
  { id: 'ambience', name: '光影律动座舱包', en: 'Luminous Cabin Pack', price: 6800, icon: 'sparkles', summary: '环抱式仪表氛围灯 · 迎宾光毯投影', detail: '在仪表台与四门内板加入连续柔光导光条，并在地面投射品牌光环迎宾光毯，夜晚仪式感拉满。', points: ['仪表台与四门隐藏式导光条', '外后视镜 VELORA 光环迎宾光毯', '与内饰主题联动的动态灯语'], camera: 'cockpit' },
];

export interface StepDef { id: StepId; label: string; num: string; title: string; subtitle: string; }
export const STEPS: StepDef[] = [
  { id: 'trim', label: '版本', num: '01', title: '选择车型版本', subtitle: '动力形式与基础配置的起点' },
  { id: 'paint', label: '车漆', num: '02', title: '外观车漆', subtitle: '双层清漆金属漆 · 6 款可选' },
  { id: 'wheel', label: '轮毂', num: '03', title: '轮毂与制动', subtitle: '锻造轮毂 × 制动卡钳配色' },
  { id: 'interior', label: '内饰', num: '04', title: '内饰座舱', subtitle: '可持续材质与 CMF 主题' },
  { id: 'pack', label: '套件', num: '05', title: '科技与功能套件', subtitle: '按需选装，所见即所得' },
  { id: 'summary', label: '确认', num: '06', title: '确认你的专属方案', subtitle: '核对清单，分享或预约品鉴' },
];

export const SCENES: { id: SceneThemeId; code: string; short: string; name: string; en: string; desc: string }[] = [
  { id: 'halo', code: 'S1', short: '暗钛', name: '暗钛光环圆厅', en: 'Dark Halo', desc: '3200K 暖铜光环吊灯与冷蓝轮廓光交织，凸显金属清漆与车身雕塑感。' },
  { id: 'atelier', code: 'S2', short: '日光', name: '穹顶日光工坊', en: 'Sun Atelier', desc: '5600K 柔光天窗与米白洞石墙面，色彩还原最准确，适合细看选装。' },
  { id: 'coast', code: 'S3', short: '海岸', name: '海岸暮色露台', en: 'Blue Hour Coast', desc: '蓝调天际线、悬挑混凝土屋檐与暖色灯带，GT 远行情绪此刻拉满。' },
];

export const DEFAULT_CONFIG: ConfigState = {
  trim: 'awd', paint: 'liquid-silver', wheel: 'w21', caliper: 'copper', interior: 'oat', twoTone: false, packs: [],
};

export const CURATED_PRESETS: { id: string; name: string; desc: string; config: ConfigState }[] = [
  { id: 'coast-muse', name: '海岸暮色', desc: '海湾蓝 · 21" 涡轮 · 琥珀干邑内饰', config: { trim: 'awd', paint: 'fjord-blue', wheel: 'w21', caliper: 'copper', interior: 'cognac', twoTone: true, packs: ['ambience'] } },
  { id: 'black-knight', name: '黑武士', desc: '曜石黑 · 22" 五瓣 · 碳纤维外观包', config: { trim: 'gt', paint: 'obsidian-black', wheel: 'w22', caliper: 'red', interior: 'obsidian', twoTone: false, packs: ['aeroCarbon', 'drivePro', 'ambience'] } },
  { id: 'morning-city', name: '都市晨雾', desc: '冰川白 · 20" 星芒 · 晨雾米灰内饰', config: { trim: 'rwd', paint: 'glacier-white', wheel: 'w20', caliper: 'titanium', interior: 'oat', twoTone: true, packs: ['comfortAir', 'ambience'] } },
];

export function getTrim(id: string): TrimDef { return TRIMS.find(t => t.id === id) || TRIMS[1]; }
export function getPaint(id: string): PaintDef { return PAINTS.find(p => p.id === id) || PAINTS[0]; }
export function getWheel(id: string): WheelDef { return WHEELS.find(w => w.id === id) || WHEELS[1]; }
export function getCaliper(id: string): CaliperDef { return CALIPERS.find(c => c.id === id) || CALIPERS[0]; }
export function getInterior(id: string): InteriorDef { return INTERIORS.find(i => i.id === id) || INTERIORS[0]; }

export function computeQuote(cfg: ConfigState): QuoteBreakdown {
  const trim = getTrim(cfg.trim);
  const wheel = getWheel(cfg.wheel);
  const paint = getPaint(cfg.paint);
  const caliper = getCaliper(cfg.caliper);
  const interior = getInterior(cfg.interior);
  const wheelDelta = wheel.delta[trim.id] ?? 0;
  const packItems = PACKS.filter(p => cfg.packs.includes(p.id)).map(p => ({ id: p.id, name: p.name, price: p.price }));
  const packsSum = packItems.reduce((s, p) => s + p.price, 0);
  const twoTonePrice = cfg.twoTone ? 3000 : 0;
  const optionsTotal = wheelDelta + paint.price + caliper.price + interior.price + twoTonePrice + packsSum;
  return {
    basePrice: trim.price, wheelDelta, paintPrice: paint.price, caliperPrice: caliper.price,
    interiorPrice: interior.price, twoTonePrice, packItems, optionsTotal,
    total: trim.price + optionsTotal,
    range: Math.max(320, trim.range + wheel.rangeDelta),
    accel: +(trim.accel + (cfg.wheel === 'w22' ? 0.1 : 0) - (cfg.packs.includes('aeroCarbon') ? 0.1 : 0)).toFixed(1),
  };
}

export function formatMoney(n: number): string {
  const abs = Math.abs(Math.round(n));
  const s = abs.toLocaleString('zh-CN');
  return (n < 0 ? '-¥' : '¥') + s;
}
export function formatDelta(n: number): string {
  if (n === 0) return '标配';
  return (n > 0 ? '+' : '-') + '¥' + Math.abs(n).toLocaleString('zh-CN');
}

export function findStepIndex(step: StepId): number { return Math.max(0, STEPS.findIndex(s => s.id === step)); }

export function normalizeConfig(raw: unknown): ConfigState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const strIn = (v: unknown, list: { id: string }[], fallback: string) =>
    typeof v === 'string' && list.some(x => x.id === v) ? v : fallback;
  const packs = Array.isArray(r.packs) ? Array.from(new Set(r.packs.filter((p): p is string => typeof p === 'string' && PACKS.some(x => x.id === p)))) : [];
  return {
    trim: strIn(r.trim, TRIMS, DEFAULT_CONFIG.trim),
    paint: strIn(r.paint, PAINTS, DEFAULT_CONFIG.paint),
    wheel: strIn(r.wheel, WHEELS, DEFAULT_CONFIG.wheel),
    caliper: strIn(r.caliper, CALIPERS, DEFAULT_CONFIG.caliper),
    interior: strIn(r.interior, INTERIORS, DEFAULT_CONFIG.interior),
    twoTone: typeof r.twoTone === 'boolean' ? r.twoTone : DEFAULT_CONFIG.twoTone,
    packs,
  };
}

/** 返回候选配置若冲突时的提示；无冲突返回 null */
export function detectConflict(current: ConfigState, patch: Partial<ConfigState>): ConflictPrompt | null {
  const next: ConfigState = { ...current, ...patch, packs: patch.packs ? [...patch.packs] : [...current.packs] };
  if (next.wheel === 'w22' && next.packs.includes('winter')) {
    const changedWheel = patch.wheel === 'w22';
    return {
      title: '22" 轮毂与冬季胎套装互斥',
      reason: '冬季畅行包含 20" 冬季胎四轮套装，无法安装在 22" 锻造轮毂上。请选择保留哪一项，或交由系统推荐搭配。',
      keepNote: '你的其他已选配置不会改变，且该操作可随时撤销。',
      primary: changedWheel
        ? { label: '保留 22" 轮毂，移除冬季畅行包', sub: '冬季畅行包将取消，退还 ¥8,800', patch: { packs: next.packs.filter(p => p !== 'winter') } }
        : { label: '安装冬季包，换装 20" 星芒轮毂', sub: '自动将轮毂调整为 20"，同步退还轮毂差价', patch: { wheel: 'w20' } },
      secondary: changedWheel
        ? { label: '保留冬季包，改用 20" 轮毂', sub: '轮毂切换为 20" 星芒低风阻轮毂', patch: { wheel: 'w20' } }
        : { label: '保留 22" 轮毂，取消冬季包', sub: '不加入冬季畅行包', patch: { packs: next.packs.filter(p => p !== 'winter') } },
    };
  }
  if (next.packs.includes('aeroCarbon') && next.trim === 'rwd') {
    return {
      title: '碳纤维空气动力包需宽体底盘',
      reason: '碳纤维前唇与尾翼按四驱/旗舰版加宽底盘气动标定，后驱长续航版无法直接装配。',
      keepNote: '升级版本会保留你当前的内饰、车漆与轮毂选择（轮毂差价自动重算）。',
      primary: { label: '升级四驱性能版并装配', sub: '基础车价补差价 ¥40,000，轮毂标准同步升级', patch: { trim: 'awd' } },
      secondary: { label: '保留后驱版本，移除空气动力包', sub: '不加入碳纤维空气动力包，取消 ¥22,000', patch: { packs: next.packs.filter(p => p !== 'aeroCarbon') } },
    };
  }
  return null;
}

export function applyPatch(cfg: ConfigState, patch: Partial<ConfigState>): ConfigState {
  return { ...cfg, ...patch, packs: patch.packs ? [...patch.packs] : [...cfg.packs] };
}

export function configSignature(cfg: ConfigState): string {
  return JSON.stringify({ t: cfg.trim, p: cfg.paint, w: cfg.wheel, c: cfg.caliper, i: cfg.interior, r: cfg.twoTone ? 1 : 0, k: [...cfg.packs].sort() });
}

export function shortConfigCode(cfg: ConfigState): string {
  const s = configSignature(cfg);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) { out += alphabet[h & 31]; h = (h >>> 5) ^ (h << 3); }
  return 'VLR-' + out;
}

export function encodeConfig(cfg: ConfigState, theme?: SceneThemeId): string {
  const payload = JSON.stringify({ v: 1, c: normalizeConfig(cfg), s: theme || undefined });
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(payload))) : '';
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeConfig(code: string): { config: ConfigState; theme?: SceneThemeId } | null {
  try {
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(padded)));
    const obj = JSON.parse(json);
    if (!obj || obj.v !== 1) return null;
    const theme = obj.s === 'halo' || obj.s === 'atelier' || obj.s === 'coast' ? obj.s : undefined;
    return { config: normalizeConfig(obj.c), theme };
  } catch { return null; }
}

export function viewFromHash(hash: string): { view: ViewMode; step?: StepId; code?: string } {
  const h = hash.replace(/^#\/?/, '');
  if (h.startsWith('studio')) {
    const q = h.split('?')[1];
    if (q) {
      const params = new URLSearchParams(q);
      const step = params.get('step') as StepId | null;
      return { view: 'studio', step: STEPS.some(s => s.id === step) ? step! : undefined };
    }
    return { view: 'studio' };
  }
  if (h.startsWith('showroom')) return { view: 'showroom' };
  return { view: 'landing' };
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'hero', label: '前 3/4 主视觉', shortLabel: '主视角', pos: [5.4, 1.85, 6.5], target: [0, 0.62, 0.1], fov: 35, duration: 1.6 },
  { id: 'side', label: '雕塑正侧颜', shortLabel: '正侧', pos: [8.7, 1.22, 0.15], target: [0, 0.62, 0], fov: 31, duration: 1.4 },
  { id: 'front', label: '低趴车头', shortLabel: '车头', pos: [2.3, 0.78, 7.2], target: [0, 0.56, 0.6], fov: 38, duration: 1.2 },
  { id: 'rear', label: '贯穿尾灯后 3/4', shortLabel: '车尾', pos: [5.6, 1.8, -6.3], target: [0, 0.66, -0.25], fov: 36, duration: 1.5 },
  { id: 'wheel', label: '轮毂微距', shortLabel: '轮毂', pos: [2.7, 0.56, 2.42], target: [0.98, 0.4, 1.46], fov: 28, duration: 1.2 },
  { id: 'cockpit', label: '驾驶位座舱', shortLabel: '座舱', pos: [0.38, 0.97, 0.12], target: [0.0, 0.76, 1.75], fov: 54, duration: 1.3, interior: true },
  { id: 'rearSeat', label: '后排尊享视角', shortLabel: '后排', pos: [-0.3, 0.98, -0.78], target: [0.05, 0.78, 1.6], fov: 58, duration: 1.3, interior: true },
  { id: 'top', label: '高顶俯视轮廓', shortLabel: '俯视', pos: [0.05, 9.8, 0.85], target: [0, 0, 0], fov: 30, duration: 1.5 },
];
