import * as THREE from 'three';

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, ctx: c.getContext('2d')! };
}

function toTex(c: HTMLCanvasElement, srgb = true, repeat?: [number, number]): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

export function concreteTexture(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const { c, ctx } = canvas(1024, 1024);
  const { c: rc, ctx: rctx } = canvas(1024, 1024);
  const rand = seeded(41);
  ctx.fillStyle = '#5C6067'; ctx.fillRect(0, 0, 1024, 1024);
  rctx.fillStyle = '#B8B8B8'; rctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    const x = rand() * 1024, y = rand() * 1024, r = rand() * 2.4 + 0.4;
    const v = Math.floor(76 + rand() * 36);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.12 + rand() * 0.2})`;
    ctx.fillRect(x, y, r, r);
    const rv = Math.floor(155 + rand() * 55);
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.35)`;
    rctx.fillRect(x, y, r * 2, r * 2);
  }
  // Panel joints & form tie holes
  ctx.strokeStyle = 'rgba(25,28,33,0.55)'; ctx.lineWidth = 2;
  rctx.strokeStyle = 'rgba(90,90,90,0.8)'; rctx.lineWidth = 3;
  for (const p of [256, 512, 768, 0]) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 1024); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(1024, p); ctx.stroke();
    rctx.beginPath(); rctx.moveTo(p, 0); rctx.lineTo(p, 1024); rctx.stroke();
    rctx.beginPath(); rctx.moveTo(0, p); rctx.lineTo(1024, p); rctx.stroke();
  }
  for (let gx = 0; gx < 4; gx++) for (let gy = 0; gy < 4; gy++) {
    for (const ox of [56, 200]) for (const oy of [56, 200]) {
      const x = gx * 256 + ox, y = gy * 256 + oy;
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(35,38,44,0.55)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(110,115,122,0.5)'; ctx.fill();
    }
  }
  return { map: toTex(c, true), rough: toTex(rc, false) };
}

export function travertineTexture(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const { c, ctx } = canvas(1024, 1024);
  const { c: rc, ctx: rctx } = canvas(512, 512);
  const rand = seeded(77);
  ctx.fillStyle = '#DDD2BF'; ctx.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 1024; y += 2) {
    const v = Math.sin(y * 0.05) * 6 + Math.sin(y * 0.013) * 9 + (rand() - 0.5) * 10;
    ctx.fillStyle = `rgba(${Math.round(206 + v)},${Math.round(192 + v)},${Math.round(171 + v)},0.65)`;
    ctx.fillRect(0, y, 1024, 2);
  }
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 1024, y = rand() * 1024, w = 2 + rand() * 18, h = 0.6 + rand() * 1.4;
    ctx.fillStyle = `rgba(150,132,106,${0.12 + rand() * 0.2})`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.strokeStyle = 'rgba(145,132,112,0.28)'; ctx.lineWidth = 2;
  for (const p of [341, 682]) { ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(1024, p); ctx.stroke(); ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 1024); ctx.stroke(); }
  rctx.fillStyle = '#9E9E9E'; rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5000; i++) { const v = 130 + rand() * 50; rctx.fillStyle = `rgb(${v},${v},${v})`; rctx.fillRect(rand() * 512, rand() * 512, 3, 1.5); }
  return { map: toTex(c, true, [3, 2]), rough: toTex(rc, false, [4, 4]) };
}

export function floorTexture(kind: 'basalt' | 'limestone' | 'slate'): THREE.CanvasTexture {
  const { c, ctx } = canvas(1024, 1024);
  const rand = seeded(kind === 'basalt' ? 11 : kind === 'limestone' ? 23 : 37);
  const base = kind === 'basalt' ? '#202329' : kind === 'limestone' ? '#CFC7B8' : '#2A323C';
  ctx.fillStyle = base; ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 30000; i++) {
    const x = rand() * 1024, y = rand() * 1024, r = 0.5 + rand() * 2.2;
    const a = kind === 'limestone' ? 0.06 + rand() * 0.1 : 0.08 + rand() * 0.14;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, r, r);
  }
  ctx.strokeStyle = kind === 'limestone' ? 'rgba(110,98,82,0.22)' : 'rgba(5,8,12,0.55)';
  ctx.lineWidth = 3;
  for (const p of [0, 256, 512, 768]) { ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 1024); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(1024, p); ctx.stroke(); }
  return toTex(c, true, [10, 10]);
}

export function turntableTexture(): THREE.CanvasTexture {
  const { c, ctx } = canvas(1024, 1024);
  const g = ctx.createRadialGradient(512, 512, 40, 512, 512, 512);
  g.addColorStop(0, '#2C313A'); g.addColorStop(0.72, '#20252D'); g.addColorStop(1, '#151920');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 1024);
  ctx.translate(512, 512);
  for (let i = 0; i < 720; i++) {
    const a = (i / 720) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 80, Math.sin(a) * 80); ctx.lineTo(Math.cos(a) * 512, Math.sin(a) * 512); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(200,210,222,0.14)'; ctx.lineWidth = 2;
  for (const r of [456, 464, 492]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
  return toTex(c, true);
}

export function woodGrainTexture(baseHex: string): THREE.CanvasTexture {
  const { c, ctx } = canvas(512, 256);
  ctx.fillStyle = baseHex; ctx.fillRect(0, 0, 512, 256);
  const rand = seeded(91);
  for (let y = 0; y < 256; y++) {
    const a = 0.04 + 0.05 * Math.abs(Math.sin(y * 0.11 + Math.sin(y * 0.03) * 3));
    ctx.fillStyle = `rgba(20,12,6,${a})`;
    ctx.fillRect(0, y, 512, 1);
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = `rgba(255,235,205,${rand() * 0.04})`;
      ctx.fillRect(rand() * 512, y, 20 + rand() * 120, 1);
    }
  }
  return toTex(c, true, [2, 1]);
}

export function carbonFiberTexture(): THREE.CanvasTexture {
  const { c, ctx } = canvas(128, 128);
  ctx.fillStyle = '#16191E'; ctx.fillRect(0, 0, 128, 128);
  const cell = 16;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const over = (x + y) % 2 === 0;
    const g = ctx.createLinearGradient(x * cell, y * cell, x * cell + cell, y * cell + cell);
    if (over) { g.addColorStop(0, '#262B33'); g.addColorStop(0.5, '#3E4550'); g.addColorStop(1, '#1C2026'); }
    else { g.addColorStop(0, '#1A1E24'); g.addColorStop(0.5, '#2C323B'); g.addColorStop(1, '#14171C'); }
    ctx.fillStyle = g; ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
  }
  return toTex(c, true, [14, 14]);
}

export function contactShadowTexture(): THREE.CanvasTexture {
  const { c, ctx } = canvas(512, 1024);
  ctx.clearRect(0, 0, 512, 1024);
  ctx.filter = 'blur(22px)';
  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  ctx.beginPath(); ctx.ellipse(256, 512, 178, 405, 0, 0, Math.PI * 2); ctx.fill();
  ctx.filter = 'blur(12px)';
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.beginPath(); ctx.ellipse(256, 512, 120, 330, 0, 0, Math.PI * 2); ctx.fill();
  for (const [x, y] of [[118, 250], [394, 250], [118, 770], [394, 770]]) {
    ctx.fillStyle = 'rgba(0,0,0,0.9)';
    ctx.beginPath(); ctx.ellipse(x, y, 34, 58, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.filter = 'none';
  return toTex(c, true);
}

export function createPlateCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(640, 180);
  const g = ctx.createLinearGradient(0, 0, 0, 180);
  g.addColorStop(0, '#1B212B'); g.addColorStop(1, '#0F131A');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 640, 180);
  ctx.strokeStyle = '#B7C0CC'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, 620, 160);
  ctx.fillStyle = '#D4683A'; ctx.fillRect(22, 22, 18, 136);
  ctx.strokeStyle = '#F0B48E'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(94, 90, 38, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#F4F6F9';
  ctx.font = '700 66px "Inter", "SF Pro Display", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('VELORA', 158, 84);
  ctx.font = '500 22px "PingFang SC", sans-serif';
  ctx.fillStyle = '#B8C1CE';
  ctx.fillText('曜境 · S1 EDITION', 162, 136);
  return c;
}

export function drawClusterCanvas(accent = '#8FD4E8', speed = 0): HTMLCanvasElement {
  const { c, ctx } = canvas(1024, 360);
  ctx.fillStyle = '#0A0E14'; ctx.fillRect(0, 0, 1024, 360);
  ctx.strokeStyle = accent; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(40, 64); ctx.quadraticCurveTo(512, 20, 984, 64); ctx.stroke();
  // Speed arc
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath(); ctx.arc(250, 205, 105, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.beginPath(); ctx.arc(250, 205, 105, Math.PI * 0.85, Math.PI * 1.35); ctx.stroke();
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.font = '700 76px Inter, Arial';
  ctx.fillText(String(speed), 250, 222);
  ctx.font = '500 24px Inter, Arial'; ctx.fillStyle = '#98A3B2'; ctx.fillText('km/h · READY', 250, 264);
  // Center nav
  ctx.fillStyle = '#121A25'; ctx.beginPath(); ctx.roundRect(420, 92, 250, 210, 22); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(455, 280); ctx.bezierCurveTo(460, 200, 620, 220, 625, 118); ctx.stroke();
  ctx.fillStyle = '#FFFFFF'; ctx.font = '600 20px "PingFang SC", sans-serif'; ctx.fillText('光环圆厅 · 420 m', 545, 128);
  // Range
  ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'; ctx.font = '700 54px Inter, Arial'; ctx.fillText('680', 940, 185);
  ctx.font = '500 22px "PingFang SC", sans-serif'; ctx.fillStyle = accent; ctx.fillText('km 续航  96%', 940, 226);
  return c;
}

export interface ScreenInfo { paintName: string; paintColor: string; wheelName: string; interiorName: string; price: string; }

export function drawInfotainmentCanvas(info: ScreenInfo): HTMLCanvasElement {
  const { c, ctx } = canvas(1024, 600);
  const g = ctx.createLinearGradient(0, 0, 1024, 600);
  g.addColorStop(0, '#101720'); g.addColorStop(1, '#1A2431');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 600);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '600 34px "PingFang SC", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('曜境定制工坊', 48, 72);
  ctx.fillStyle = '#8FD4E8'; ctx.font = '600 26px Inter, sans-serif'; ctx.fillText('21°C   ·   CLTC 680 km', 730, 70);
  // 3D-like car preview silhouette
  ctx.fillStyle = '#1B2634'; ctx.beginPath(); ctx.roundRect(42, 110, 560, 310, 28); ctx.fill();
  ctx.save(); ctx.translate(90, 190);
  ctx.fillStyle = info.paintColor;
  ctx.beginPath(); ctx.moveTo(20, 130); ctx.bezierCurveTo(40, 85, 120, 70, 180, 45); ctx.bezierCurveTo(250, 12, 350, 16, 405, 58); ctx.lineTo(450, 105); ctx.quadraticCurveTo(465, 132, 448, 140); ctx.lineTo(24, 140); ctx.quadraticCurveTo(8, 138, 20, 130); ctx.fill();
  ctx.fillStyle = '#10151D';
  for (const wx of [105, 365]) { ctx.beginPath(); ctx.arc(wx, 140, 34, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#B8C2CE'; ctx.lineWidth = 6; ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#FFFFFF'; ctx.font = '700 40px "PingFang SC", sans-serif'; ctx.fillText(info.paintName, 48, 478);
  ctx.fillStyle = '#9AA6B5'; ctx.font = '500 26px "PingFang SC", sans-serif'; ctx.fillText(info.wheelName + ' · ' + info.interiorName, 48, 524);
  // Right panel swatches
  const sw = [info.paintColor, '#ECEEE9', '#161A20', '#3E6C8E', '#93563B', '#636F63'];
  sw.forEach((col, i) => {
    const x = 656 + (i % 3) * 108, y = 130 + Math.floor(i / 3) * 110;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 36, y + 36, 36, 0, Math.PI * 2); ctx.fill();
    if (i === 0) { ctx.strokeStyle = '#D4683A'; ctx.lineWidth = 6; ctx.stroke(); }
  });
  ctx.fillStyle = '#D4683A'; ctx.beginPath(); ctx.roundRect(648, 390, 328, 104, 24); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.font = '700 38px Inter, "PingFang SC", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(info.price, 812, 456);
  return c;
}

export function welcomeCarpetTexture(accent = '#F0B48E'): THREE.CanvasTexture {
  const { c, ctx } = canvas(512, 1024);
  ctx.clearRect(0, 0, 512, 1024);
  ctx.shadowColor = accent; ctx.shadowBlur = 24;
  ctx.strokeStyle = accent; ctx.lineWidth = 5;
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.roundRect(40, 60, 432, 904, 210); ctx.stroke();
  ctx.globalAlpha = 0.35; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(66, 86, 380, 852, 184); ctx.stroke();
  ctx.globalAlpha = 0.7; ctx.fillStyle = accent;
  ctx.font = '700 38px Inter, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('VELORA', 256, 910);
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  return toTex(c, true);
}
