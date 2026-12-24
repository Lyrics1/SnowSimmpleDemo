import qrcode from 'qrcode-generator';
import type { ConfigState } from '../types';
import { computeQuote, getInterior, getPaint, getTrim, getWheel } from '../data/config';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function drawTextSpaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cur = x;
  for (const ch of text) {
    ctx.fillText(ch, cur, y);
    cur += ctx.measureText(ch).width + spacing;
  }
}

function drawQr(ctx: CanvasRenderingContext2D, url: string, x: number, y: number, size: number) {
  const qr = qrcode(0, 'M');
  qr.addData(url.length > 180 ? url.slice(0, 180) : url);
  qr.make();
  const count = qr.getModuleCount();
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, x, y, size, size, 16); ctx.fill();
  const pad = 12;
  const cell = (size - pad * 2) / count;
  ctx.fillStyle = '#11161E';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, cell + 0.35, cell + 0.35);
    }
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function composePoster(opts: { carImage: string; config: ConfigState; code: string; shareUrl: string; themeLabel: string }): Promise<string> {
  const { carImage, config, code, shareUrl, themeLabel } = opts;
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1600;
  const ctx = c.getContext('2d')!;

  // Backdrop gradient + ambient copper glow + architectural arcs
  const bg = ctx.createLinearGradient(0, 0, 1080, 1600);
  bg.addColorStop(0, '#0E131B'); bg.addColorStop(0.6, '#17202C'); bg.addColorStop(1, '#0D1118');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1600);
  const glow = ctx.createRadialGradient(540, 560, 60, 540, 560, 680);
  glow.addColorStop(0, 'rgba(212,104,58,0.24)'); glow.addColorStop(1, 'rgba(212,104,58,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 1080, 1600);
  ctx.strokeStyle = 'rgba(240,180,142,0.08)'; ctx.lineWidth = 2;
  for (const r of [360, 470, 580]) { ctx.beginPath(); ctx.arc(540, 520, r, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke(); }

  // Header brand
  ctx.strokeStyle = '#E8A87E'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(86, 88, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(86, 88, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#FFFFFF'; ctx.font = '700 30px Inter, Arial, sans-serif';
  drawTextSpaced(ctx, 'VELORA', 132, 100, 7);
  ctx.fillStyle = '#9BA6B5'; ctx.font = '500 22px "PingFang SC", sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('曜境 · 3D 定制工坊', 1024, 98);
  ctx.textAlign = 'left';

  // Title & subtitle
  const trim = getTrim(config.trim);
  ctx.fillStyle = '#F5F2EC'; ctx.font = '700 58px "PingFang SC", sans-serif';
  ctx.fillText('我的专属猎装 GT', 64, 208);
  ctx.fillStyle = '#E8A87E'; ctx.font = '500 24px "PingFang SC", sans-serif';
  ctx.fillText(trim.name + ' · 拍摄于「' + themeLabel + '」', 64, 252);

  // Car render card
  ctx.save();
  roundRect(ctx, 64, 292, 952, 610, 28); ctx.clip();
  ctx.fillStyle = '#18202B'; ctx.fillRect(64, 292, 952, 610);
  const img = await loadImage(carImage);
  // Cover draw image centered
  const scale = Math.max(952 / img.width, 610 / img.height);
  const dw = img.width * scale, dh = img.height * scale;
  ctx.drawImage(img, 64 + (952 - dw) / 2, 292 + (610 - dh) / 2, dw, dh);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2;
  roundRect(ctx, 64, 292, 952, 610, 28); ctx.stroke();

  // Config spec cards (4)
  const paint = getPaint(config.paint), wheel = getWheel(config.wheel), interior = getInterior(config.interior);
  const q = computeQuote(config);
  const cards = [
    { label: '外观车漆', val: paint.name, sub: paint.en, dot: '#' + paint.color.replace('#', '') },
    { label: '锻造轮毂', val: `${wheel.size}" 轮毂`, sub: wheel.name.replace(/^\d+"\s*/, ''), dot: wheel.finish === 'silver' ? '#C9D0D8' : '#3B424D' },
    { label: '内饰主题', val: interior.name, sub: interior.en, dot: interior.leatherAccent },
    { label: '动力性能', val: `${q.range} km 续航`, sub: `${q.accel}s 零百加速`, dot: '#D4683A' },
  ];
  cards.forEach((card, i) => {
    const x = 64 + i * 242, y = 930, w = 226, h = 132;
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    roundRect(ctx, x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#8F99A8'; ctx.font = '500 20px "PingFang SC", sans-serif'; ctx.fillText(card.label, x + 20, y + 34);
    ctx.fillStyle = card.dot; ctx.beginPath(); ctx.arc(x + 28, y + 70, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.font = '700 27px "PingFang SC", sans-serif'; ctx.fillText(card.val, x + 48, y + 79);
    ctx.fillStyle = '#8F99A8'; ctx.font = '400 17px Inter, sans-serif'; ctx.fillText(card.sub.slice(0, 17), x + 20, y + 112);
  });

  // Footer price + QR
  ctx.fillStyle = '#9BA6B5'; ctx.font = '500 22px "PingFang SC", sans-serif';
  ctx.fillText('预估含税总价', 64, 1148);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '700 68px Inter, Arial, sans-serif';
  ctx.fillText('¥' + q.total.toLocaleString('zh-CN'), 64, 1236);
  ctx.fillStyle = '#F0B48E'; ctx.font = '600 26px Inter, monospace';
  ctx.fillText('方案编码  ' + code, 64, 1296);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(ctx, 64, 1344, 952, 1, 0); ctx.fill();

  drawQr(ctx, shareUrl, 784, 1340, 232);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '600 26px "PingFang SC", sans-serif';
  ctx.fillText('扫码复刻同款定制', 64, 1418);
  ctx.fillStyle = '#8F99A8'; ctx.font = '400 20px "PingFang SC", sans-serif';
  ctx.fillText('VELORA · 曜境  |  光落成境，车如其人', 64, 1466);
  ctx.fillStyle = '#7D8796'; ctx.font = '400 18px Inter, sans-serif';
  ctx.fillText('3D 实时渲染 · 参数与价格以官方最终发布为准', 64, 1524);

  return c.toDataURL('image/png');
}
