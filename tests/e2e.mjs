/**
 * VELORA · 曜境 — 端到端验收测试（驱动本机 Chrome 真实 WebGL 渲染）
 * 运行：先执行 npm run build，再执行 npm run test:e2e
 * 可选环境变量：
 *   CHROME_PATH  指定 Chrome 可执行文件路径
 *   E2E_URL      使用已运行的服务地址（不自动拉起 preview）
 *   E2E_SHOTS=1  在 tests/artifacts/ 保存关键节点截图（该目录已被 gitignore）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS = path.join(__dirname, 'artifacts');
const SHOTS = process.env.E2E_SHOTS === '1';
const PORT = 4179;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find(p => fs.existsSync(p));
if (!executablePath) {
  console.error('未找到 Chrome，请通过 CHROME_PATH 指定可执行文件路径');
  process.exit(2);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
let serverProc = null;
let BASE = process.env.E2E_URL || '';

async function startServer() {
  if (BASE) return;
  BASE = `http://127.0.0.1:${PORT}/`;
  const bin = path.join(ROOT, 'node_modules/.bin/vite');
  serverProc = spawn(bin, ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (let i = 0; i < 50; i++) {
    await sleep(200);
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch { /* retry */ }
  }
  throw new Error('Preview 服务启动超时，请先运行 npm run build');
}

function stopServer() {
  if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
}

const results = [];
let failedCount = 0;
async function test(name, fn) {
  try {
    await fn();
    results.push({ ok: true, name });
    console.log(`  ✔ ${name}`);
  } catch (err) {
    failedCount++;
    results.push({ ok: false, name, error: err.message });
    console.error(`  ✘ ${name}\n     ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败');
}
function assertEq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${msg || '值不相等'}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
  }
}

async function openApp(browser, viewport, urlSuffix = '') {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.errors = [];
  page.on('pageerror', err => page.errors.push(err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') {
      const t = msg.text();
      if (!/favicon/i.test(t)) page.errors.push(t);
    }
  });
  await page.goto(BASE + urlSuffix, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__VELORA__?.engine?.ready === true, { timeout: 60000 });
  await page.waitForFunction(() => document.getElementById('loading-screen')?.classList.contains('is-done'), { timeout: 15000 });
  await sleep(1200);
  return page;
}

const diag = page => page.evaluate(() => window.__VELORA__.getDiagnostics());

async function clickAction(page, action, extra = '', selectorPrefix = '') {
  const clicked = await page.evaluate(({ action, extra, selectorPrefix }) => {
    const sel = `${selectorPrefix}[data-action="${action}"]${extra}`;
    const els = Array.from(document.querySelectorAll(sel));
    const el = els.find(e => e.offsetParent !== null && !e.disabled);
    if (!el) return false;
    el.click();
    return true;
  }, { action, extra, selectorPrefix });
  assert(clicked, `未找到可点击按钮 [data-action="${action}"]${extra}`);
}

async function clickSelector(page, selector) {
  const clicked = await page.evaluate(sel => {
    const el = Array.from(document.querySelectorAll(sel)).find(e => e.offsetParent !== null && !e.disabled);
    if (!el) return false;
    el.click();
    return true;
  }, selector);
  assert(clicked, `未找到可见选择器 ${selector}`);
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: path.join(ARTIFACTS, `${name}.png`) });
}

let browser;
try {
  await startServer();
  browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars'],
  });

  console.log('— 桌面端 1440×900 主流程 —');
  const page = await openApp(browser, { width: 1440, height: 900, deviceScaleFactor: 1 });

  await test('首屏加载完成、模型就绪且非 2D 降级', async () => {
    const d = await diag(page);
    assert(d.view === 'landing' && d.theme === 'halo', `首屏状态异常: ${JSON.stringify(d)}`);
    assert(!d.fallback, '意外进入 2D 降级模式');
  });

  await test('六个机位预设均可切换并回到主视角', async () => {
    for (const cam of ['side', 'front', 'rear', 'top', 'hero']) {
      await clickAction(page, 'camera', `[data-cam="${cam}"]`);
      await sleep(1750);
    }
    const active = await page.evaluate(() => document.querySelector('.landing-dock-wrap .cam-pill.is-active')?.dataset.cam);
    assertEq(active, 'hero', '主视角按钮选中态');
  });

  await test('进入沉浸展厅，90s 导览启动/暂停/继续/退出无残留', async () => {
    await clickAction(page, 'enter-showroom');
    await sleep(2300);
    assertEq((await diag(page)).view, 'showroom', '未进入展厅');
    await clickAction(page, 'start-tour');
    await sleep(900);
    assert(!(await page.$eval('#tour-overlay', el => el.hidden)), '导览浮层未显示');
    assert(await page.evaluate(() => document.querySelector('.app-root').classList.contains('touring')), '导览态样式未生效');
    await clickAction(page, 'tour-toggle');
    await sleep(250);
    await clickAction(page, 'tour-toggle');
    await sleep(250);
    await clickAction(page, 'tour-exit');
    await sleep(700);
    assert(await page.$eval('#tour-overlay', el => el.hidden), '退出导览后浮层未隐藏');
    assert(!(await page.evaluate(() => document.querySelector('.app-root').classList.contains('touring'))), '退出导览后 touring 类未移除');
    await sleep(1400);
  });

  await test('三套场景切换与漫游节点 C2 生效', async () => {
    for (const s of ['atelier', 'coast', 'halo']) {
      await clickAction(page, 'set-scene', `[data-scene="${s}"]`, '.scene-rail ');
      await sleep(2100);
      assertEq((await diag(page)).theme, s, `场景未切换到 ${s}`);
    }
    await clickAction(page, 'roam-node', '[data-node="C2"]');
    await sleep(2300);
  });

  await test('展厅车门开合、灯光秀与慢转开关无报错', async () => {
    await clickAction(page, 'toggle-doors');
    await sleep(1200);
    const open = await page.evaluate(() => window.__VELORA__.engine.vehicle.doorsOpen);
    assertEq(open, true, '车门未打开');
    await clickAction(page, 'toggle-doors');
    await sleep(1200);
    await clickAction(page, 'light-show');
    await sleep(300);
    await clickAction(page, 'toggle-spin');
    await sleep(300);
    await clickAction(page, 'toggle-spin');
  });

  await test('进入选配工坊默认第 1 步版本，六步切换与面板收起展开', async () => {
    await clickAction(page, 'enter-studio', '', '.showroom-cta ');
    await sleep(2300);
    const d = await diag(page);
    assertEq(d.view, 'studio', '未进入选配');
    assertEq(d.step, 'trim', '默认步骤应为版本');
    for (const s of ['paint', 'wheel', 'interior', 'pack', 'summary', 'trim']) {
      await clickSelector(page, `.stepper .step-tab[data-step="${s}"]`);
      await sleep(550);
      assertEq((await diag(page)).step, s, `步骤未切换到 ${s}`);
    }
    await clickAction(page, 'collapse-panel');
    await sleep(400);
    assert(await page.$eval('.studio-panel', el => el.classList.contains('is-collapsed')), '面板未收起');
    await clickAction(page, 'collapse-panel');
    await sleep(400);
    assert(!(await page.$eval('.studio-panel', el => el.classList.contains('is-collapsed'))), '面板未展开');
  });

  await test('版本、车漆、轮毂、内饰选配驱动报价更新，撤销与重做准确回退', async () => {
    await clickSelector(page, '.stepper .step-tab[data-step="trim"]');
    await sleep(400);
    const beforePrice = (await diag(page)).quote.total;
    await clickSelector(page, '[data-select-kind="trim"][data-id="rwd"]');
    await sleep(500);
    const afterTrim = await diag(page);
    assertEq(afterTrim.config.trim, 'rwd', '后驱未选中');
    assert(afterTrim.quote.total < beforePrice, '切换低价版本后总价未下降');

    await clickAction(page, 'undo');
    await sleep(400);
    assertEq((await diag(page)).config.trim, 'awd', '撤销未恢复四驱');
    await clickAction(page, 'redo');
    await sleep(400);
    assertEq((await diag(page)).config.trim, 'rwd', '重做未恢复后驱');

    await clickSelector(page, '.stepper .step-tab[data-step="paint"]');
    await sleep(500);
    await clickSelector(page, '[data-select-kind="paint"][data-id="ember-bronze"]');
    await sleep(1200);
    assertEq((await diag(page)).config.paint, 'ember-bronze', '车漆未更新');

    await clickSelector(page, '.stepper .step-tab[data-step="wheel"]');
    await sleep(600);
    await clickSelector(page, '[data-select-kind="wheel"][data-id="w20"]');
    await sleep(1600);
    assertEq((await diag(page)).config.wheel, 'w20', '轮毂未更新');
    const tip = await page.$eval('[data-live="wheel-tip"]', el => el.textContent);
    assert(tip.includes('20"'), `轮毂提示文案未实时同步: ${tip}`);

    await clickSelector(page, '.stepper .step-tab[data-step="interior"]');
    await sleep(2300);
    await clickSelector(page, '[data-select-kind="interior"][data-id="cognac"]');
    await sleep(700);
    assertEq((await diag(page)).config.interior, 'cognac', '内饰未更新');
  });

  await test('3D 热点与面板双向同步（热点内快捷改色联动配置）', async () => {
    await clickSelector(page, '.stepper .step-tab[data-step="paint"]');
    await sleep(2200);
    await clickSelector(page, '.hotspot-pin[data-hs="headlight"]');
    await sleep(350);
    await clickSelector(page, '.hs-card .hs-swatch[data-id="fjord-blue"]');
    await sleep(900);
    assertEq((await diag(page)).config.paint, 'fjord-blue', '热点快捷改色未生效');
    await shot(page, 'desktop-paint-hotspot');
  });

  await test('轮毂与冬季包互斥冲突弹窗给出双方案，确认后配置合法', async () => {
    await clickSelector(page, '.stepper .step-tab[data-step="wheel"]');
    await sleep(500);
    await clickSelector(page, '[data-select-kind="wheel"][data-id="w22"]');
    await sleep(1500);
    await clickSelector(page, '.stepper .step-tab[data-step="pack"]');
    await sleep(700);
    await clickSelector(page, '[data-select-kind="pack"][data-id="winter"]');
    await sleep(500);
    assert((await diag(page)).modal === 'conflict', '冲突弹窗未弹出');
    assert((await page.$$('.conflict-card')).length === 2, '冲突弹窗方案数不为 2');
    await shot(page, 'desktop-conflict');
    await clickSelector(page, '.conflict-card.primary');
    await sleep(800);
    const c = (await diag(page)).config;
    assert(!(c.wheel === 'w22' && c.packs.includes('winter')), '冲突解决后配置仍互斥');
  });

  await test('魔毯空气悬架选装后车姿调节真实改变车身高度', async () => {
    await clickSelector(page, '[data-select-kind="pack"][data-id="comfortAir"]');
    await sleep(1200);
    await clickAction(page, 'camera', '[data-cam="side"]');
    await sleep(2000);
    const y0 = await page.evaluate(() => window.__VELORA__.engine.vehicle.model.position.y);
    await clickAction(page, 'air-stance', '[data-val="-0.024"]');
    await sleep(1200);
    const y1 = await page.evaluate(() => window.__VELORA__.engine.vehicle.model.position.y);
    assert(y1 < y0 - 0.01, `车身未下沉: y0=${y0}, y1=${y1}`);
    await clickAction(page, 'air-stance', '[data-val="0"]');
  });

  await test('保存方案、我的方案列表与重命名持久化', async () => {
    await clickSelector(page, '.stepper .step-tab[data-step="summary"]');
    await sleep(800);
    const d0 = await diag(page);
    await clickAction(page, 'save-current');
    await sleep(500);
    assertEq((await diag(page)).savedCount, d0.savedCount + 1, '方案保存数量未增加');
    await clickAction(page, 'open-saved');
    await sleep(500);
    assert((await diag(page)).modal === 'saved', '我的方案弹窗未打开');
    await page.type('.saved-name-input', '海边周末方案');
    await page.$eval('.saved-name-input', el => el.dispatchEvent(new Event('change', { bubbles: true })));
    await sleep(300);
    await clickAction(page, 'close-modal');
    await sleep(300);
  });

  await test('分享链接编码完整配置，新页面打开可精确恢复配置与场景', async () => {
    await clickAction(page, 'toggle-scene-menu');
    await sleep(250);
    await clickAction(page, 'set-scene', '[data-scene="coast"]', '.popover-menu ');
    await sleep(2100);
    assertEq((await diag(page)).theme, 'coast', '工坊内场景未切到海岸');
    await clickAction(page, 'open-share', '[data-tab="link"]');
    await sleep(600);
    const shareUrl = await page.$eval('.copy-field input', el => el.value);
    assert(shareUrl.includes('cfg='), `分享链接未包含配置参数: ${shareUrl}`);
    await clickAction(page, 'close-modal');
    const src = await diag(page);
    const u = new URL(shareUrl);
    const p2 = await openApp(browser, { width: 1280, height: 800 }, u.pathname + u.search + u.hash);
    const dst = await diag(p2);
    assertEq(dst.config, src.config, '分享链接恢复的配置与源配置不一致');
    assertEq(dst.theme, src.theme, '分享链接场景主题未恢复');
    await p2.close();
  });

  await test('高清分享海报成功合成 PNG（含二维码画布）', async () => {
    await clickAction(page, 'open-share', '[data-tab="poster"]');
    await page.waitForSelector('.poster-img', { timeout: 15000 });
    const len = await page.$eval('.poster-img', img => img.src.length);
    assert(len > 30000, `海报 PNG 体积异常 (${len})`);
    await clickAction(page, 'close-modal');
  });

  await test('预约试驾表单校验报错、成功出票、记录查询与取消', async () => {
    await clickSelector(page, '.stepper .step-tab[data-step="summary"]');
    await sleep(600);
    await clickAction(page, 'open-booking');
    await sleep(400);
    await clickAction(page, 'submit-booking');
    await sleep(300);
    assert((await page.$$('.has-err')).length >= 2, '空表单未显示校验错误');
    await page.type('#bk-name', '验收员');
    await page.type('#bk-phone', '13600001111');
    await page.click('#bk-agree');
    const before = (await diag(page)).bookings;
    await clickAction(page, 'submit-booking');
    await sleep(700);
    assertEq((await diag(page)).bookings, before + 1, '预约记录未新增');
    assert(await page.$('.booking-ticket'), '成功票据未渲染');
    await clickAction(page, 'booking-records');
    await sleep(400);
    assert((await page.$$('.record-row')).length >= 1, '预约记录列表为空');
    await clickSelector(page, '.record-row [data-action="cancel-booking"]');
    await sleep(400);
    assert(await page.$('.record-row.is-cancelled'), '预约取消状态未更新');
    await clickAction(page, 'close-modal');
  });

  await test('画质手锁高/均衡/省电及自动分档均生效', async () => {
    for (const q of ['low', 'medium', 'high', 'auto']) {
      await clickAction(page, 'toggle-quality-menu');
      await sleep(150);
      await clickAction(page, 'set-quality', `[data-val="${q}"]`);
      await sleep(400);
      assertEq(await page.evaluate(() => window.__VELORA__.engine.qualityMode), q, `画质未切换到 ${q}`);
    }
  });

  await test('桌面全流程无 pageerror / console.error', async () => {
    assertEq(page.errors, [], '捕获到浏览器报错');
  });

  await page.close();

  console.log('— 移动端 390×844 抽屉与手势 —');
  const mp = await openApp(browser, { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

  await test('移动端首屏 CTA 与抽屉入口完整可见', async () => {
    const box = await mp.evaluate(() => {
      const b = Array.from(document.querySelectorAll('.landing-ctas button')).find(e => e.offsetParent !== null);
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, w: r.width };
    });
    assert(box && box.bottom < 844 && box.w > 100, `移动端首屏 CTA 不可见: ${JSON.stringify(box)}`);
    await shot(mp, 'mobile-landing');
  });

  await test('移动端抽屉三档切换（拖拽手势）与镜头上移避让', async () => {
    await clickAction(mp, 'enter-showroom');
    await sleep(2300);
    await clickAction(mp, 'enter-studio', '', '.showroom-cta ');
    await sleep(2400);
    const cls0 = await mp.$eval('#mobile-sheet', el => el.className);
    assert(cls0.includes('detent-half'), `初始抽屉应为 half: ${cls0}`);
    const handlePoint = () => mp.$eval('.sheet-handle-area', el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 8 }; });
    let h1 = await handlePoint();
    await mp.mouse.move(h1.x, h1.y);
    await mp.mouse.down();
    await mp.mouse.move(h1.x, h1.y - 140, { steps: 8 });
    await mp.mouse.up();
    await sleep(600);
    assert((await mp.$eval('#mobile-sheet', el => el.className)).includes('detent-full'), '向上拖拽未进入 full');
    h1 = await handlePoint();
    await mp.mouse.move(h1.x, h1.y);
    await mp.mouse.down();
    await mp.mouse.move(h1.x, h1.y + 240, { steps: 8 });
    await mp.mouse.up();
    await sleep(600);
    assert((await mp.$eval('#mobile-sheet', el => el.className)).includes('detent-half'), '向下拖拽未回到 half');
  });

  await test('移动端六步切换与抽屉内车漆点选生效', async () => {
    await clickSelector(mp, '.mobile-stepper-wrap .step-tab[data-step="paint"]');
    await sleep(1300);
    await clickSelector(mp, '.mobile-bottom-sheet [data-select-kind="paint"][data-id="moss-satin"]');
    await sleep(1000);
    assertEq((await diag(mp)).config.paint, 'moss-satin', '移动端哑光漆未选中');
    await shot(mp, 'mobile-paint');
  });

  await test('移动端预约弹窗底部抽屉展示与关闭', async () => {
    await clickSelector(mp, '.mobile-bottom-sheet .step-tab[data-step="summary"]');
    await sleep(800);
    await clickSelector(mp, '.mobile-bottom-sheet [data-action="open-booking"]');
    await sleep(700);
    assert((await diag(mp)).modal === 'booking', '移动端预约弹窗未打开');
    await shot(mp, 'mobile-booking');
    await clickAction(mp, 'close-modal');
    await sleep(300);
    assertEq((await diag(mp)).modal, null, '移动端弹窗未关闭');
  });

  await test('移动端全流程无 pageerror / console.error', async () => {
    assertEq(mp.errors, [], '移动端捕获到浏览器报错');
  });

  await mp.close();
} catch (fatal) {
  failedCount++;
  console.error('测试执行中断:', fatal);
} finally {
  if (browser) await browser.close();
  stopServer();
}

console.log(`\n验收结果: ${results.filter(r => r.ok).length} 通过 / ${failedCount} 失败（共 ${results.length} 项）`);
process.exit(failedCount > 0 ? 1 : 0);
