import type { ConfigState, ConflictPrompt, QualityLevel, SavedConfig } from '../types';
import {
  computeQuote, formatMoney, getCaliper, getInterior, getPaint, getTrim, getWheel,
} from '../data/config';
import { icon, brandLogo } from './icons';
import { esc } from './templates';

export interface BookingForm {
  city: string; store: string; date: string; slot: string; name: string; phone: string; agree: boolean;
}
export interface BookingRecord extends BookingForm {
  id: string; createdAt: number; configCode: string; modelName: string; totalPrice: number; status: '已确认' | '已取消';
}

export const CITY_STORES: Record<string, string[]> = {
  上海: ['上海前滩太古里旗舰中心', '上海北外滩来福士体验空间', '上海虹桥万象城交付中心'],
  北京: ['北京三里屯太古里品牌中心', '北京朝阳合生汇体验店', '北京中关村汽车展厅'],
  深圳: ['深圳湾万象城旗舰空间', '深圳前海壹方城体验店', '深圳南山海岸城中心'],
  杭州: ['杭州湖滨银泰 in77 旗舰中心', '杭州钱江新城万象城体验空间'],
  成都: ['成都太古里晶融汇旗舰中心', '成都金融城悠方体验空间'],
  广州: ['广州珠江新城 K11 旗舰中心', '广州天环 Parc Central 体验店'],
};

export function getBookingDates(): { value: string; top: string; sub: string }[] {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const out: { value: string; top: string; sub: string }[] = [];
  const base = new Date();
  for (let i = 1; i <= 10; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    out.push({ value: val, top: i === 1 ? '明天' : days[d.getDay()], sub: `${d.getMonth() + 1}/${d.getDate()}` });
  }
  return out;
}

export const TIME_SLOTS = ['10:00', '11:30', '13:30', '14:00', '15:30', '17:00'];

export function modalShell(title: string, subtitle: string, inner: string, size: 'md' | 'lg' | 'xl' = 'md'): string {
  return `<div class="modal-backdrop" data-action="backdrop-close"></div>
  <div class="modal-dialog modal-${size} glass-light" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head">
      <div><div class="micro-label">VELORA · 曜境</div><h3>${title}</h3>${subtitle ? `<p class="modal-sub">${subtitle}</p>` : ''}</div>
      <button type="button" class="icon-btn modal-close" data-action="close-modal" aria-label="关闭弹窗">${icon('close', 20)}</button>
    </div>
    <div class="modal-body">${inner}</div>
  </div>`;
}

export function renderShareModal(tab: 'link' | 'poster', shareUrl: string, code: string, cfg: ConfigState, posterUrl: string | null, posterLoading: boolean): string {
  const paint = getPaint(cfg.paint), wheel = getWheel(cfg.wheel), interior = getInterior(cfg.interior), trim = getTrim(cfg.trim);
  const q = computeQuote(cfg);
  const tabs = `<div class="modal-tabs"><button type="button" class="mtab ${tab === 'link' ? 'is-on' : ''}" data-action="share-tab" data-tab="link">分享链接</button><button type="button" class="mtab ${tab === 'poster' ? 'is-on' : ''}" data-action="share-tab" data-tab="poster">高清分享海报</button></div>`;
  if (tab === 'link') {
    const inner = `${tabs}
      <div class="share-preview-card">
        <div class="share-car-art" style="background:${paint.swatch}"><span>${brandLogo(28)}</span><div class="share-car-silhouette"></div></div>
        <div class="share-preview-info">
          <div class="share-code-pill">${code}</div>
          <h4>${trim.name}</h4>
          <p>${paint.name} · ${wheel.size}" 轮毂 · ${interior.name}</p>
          <b class="copper">${formatMoney(q.total)}</b>
        </div>
      </div>
      <label class="field-label">专属配置分享链接（打开即可完整复刻当前配置与舞台）</label>
      <div class="copy-field"><input type="text" readonly value="${esc(shareUrl)}" id="share-url-input" aria-label="分享链接"/><button type="button" class="btn-dark-soft" data-action="copy-share-url">${icon('copy', 15)}复制</button></div>
      <div class="modal-btn-row">
        <button type="button" class="btn-primary" data-action="save-current">${icon('bookmark', 15)}保存到我的方案</button>
        <a class="btn-subtle as-link" href="${esc(shareUrl)}" target="_blank" rel="noopener">新窗口预览 ${icon('external', 14)}</a>
      </div>
      <p class="modal-footnote">无需登录即可查看。对方可一键「以此为模板继续修改」，你修改配置后原链接不受影响。</p>`;
    return modalShell('分享我的方案', '把这台车的每一处细节，交给朋友点评或收藏', inner, 'md');
  }
  const inner = `${tabs}
    <div class="poster-preview-wrap">
      ${posterLoading ? `<div class="poster-skeleton"><div class="ring-loader"></div><p>正在渲染 3D 车身高清画面并合成海报…</p></div>` : posterUrl ? `<img class="poster-img" src="${posterUrl}" alt="VELORA 定制方案分享海报"/>` : `<div class="poster-skeleton"><p>海报暂未生成</p></div>`}
    </div>
    <div class="modal-btn-row center">
      <button type="button" class="btn-primary" data-action="download-poster" ${posterLoading || !posterUrl ? 'disabled' : ''}>${icon('download', 16)}下载高清海报 PNG</button>
      <button type="button" class="btn-subtle" data-action="regen-poster" ${posterLoading ? 'disabled' : ''}>${icon('reset', 15)}重新生成</button>
    </div>
    <p class="modal-footnote">海报包含当前 3D 实时车漆与轮毂效果、配置清单、总价与可扫码的专属二维码。</p>`;
  return modalShell('高清分享海报', '', inner, 'md');
}

export function renderSavedModal(saved: SavedConfig[], cfg: ConfigState, currentPrice: number, ui: { compareMode: boolean; compareIds: string[]; confirmDeleteId: string | null }): string {
  const headBtns = `<div class="saved-toolbar"><span class="muted small-text">已保存 ${saved.length} / 6 套</span><div class="row-gap-8"><button type="button" class="btn-subtle sm" data-action="save-current">${icon('plus', 14)}保存当前</button><button type="button" class="btn-dark-soft sm ${ui.compareMode ? 'is-active' : ''}" data-action="toggle-compare-mode">${icon('contrast', 14)}${ui.compareMode ? '退出对比' : '方案对比'}</button></div></div>`;
  let content = '';
  if (ui.compareMode) {
    const chosen = saved.filter(s => ui.compareIds.includes(s.id)).slice(0, 2);
    if (chosen.length === 0) {
      content = `<div class="compare-hint-box">${icon('info', 20)}<div><b>勾选下方方案加入对比</b><p class="muted small-text">先勾选一个或多个已保存方案（最多 2 个），即可与当前方案并排对比。</p></div></div>`;
    } else {
      const cols = [ { name: '当前方案', config: cfg, isCurrent: true }, ...chosen.map(c => ({ name: c.name, config: c.config, isCurrent: false })) ];
      const row = (label: string, fn: (c: ConfigState) => string, raw?: (c: ConfigState) => string | number | boolean) => {
        const vals = cols.map(x => fn(x.config));
        const raws = raw ? cols.map(x => raw!(x.config)) : vals;
        return `<tr><th>${label}</th>${vals.map((v, i) => `<td class="${i > 0 && raws[i] !== raws[0] ? 'diff-cell' : ''}">${esc(String(v))}</td>`).join('')}</tr>`;
      };
      content += `<div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>对比项目</th>${cols.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>
        ${row('车型版本', c => getTrim(c.trim).short)}
        ${row('车漆', c => getPaint(c.paint).name)}
        ${row('轮毂', c => `${getWheel(c.wheel).size}" 锻造轮毂`)}
        ${row('卡钳', c => getCaliper(c.caliper).name)}
        ${row('内饰', c => getInterior(c.interior).name)}
        ${row('双拼车顶', c => c.twoTone ? '高光黑悬浮顶' : '同色车顶', c => c.twoTone)}
        ${row('选装套件', c => `${c.packs.length} 项`)}
        ${row('CLTC 续航', c => `${computeQuote(c).range} km`, c => computeQuote(c).range)}
        ${row('零百加速', c => `${computeQuote(c).accel}s`, c => computeQuote(c).accel)}
        ${row('预估总价', c => formatMoney(computeQuote(c).total), c => computeQuote(c).total)}
      </tbody></table></div>`;
    }
  }

  const cards = saved.length === 0 ? `<div class="empty-state">${icon('bookmark', 32)}<h4>还没有保存的方案</h4><p class="muted">把你喜欢的车漆、轮毂与内饰搭配存下来，随时可以一键载入或横向对比。</p><button type="button" class="btn-primary" data-action="save-current">保存当前方案</button></div>` : `
    <div class="saved-list">
      ${saved.map(s => {
        const p = getPaint(s.config.paint), w = getWheel(s.config.wheel), it = getInterior(s.config.interior), t = getTrim(s.config.trim);
        const checked = ui.compareIds.includes(s.id);
        return `<div class="saved-item">
          ${ui.compareMode ? `<label class="compare-check"><input type="checkbox" data-compare-id="${s.id}" ${checked ? 'checked' : ''}/></label>` : ''}
          <div class="saved-color-stack"><i style="background:${p.swatch}"></i><span>${w.size}"</span></div>
          <div class="saved-info">
            <input class="saved-name-input" type="text" maxlength="20" value="${esc(s.name)}" data-rename-id="${s.id}" aria-label="方案名称"/>
            <div class="saved-meta">${t.short} · ${p.name} · ${it.name}</div>
          </div>
          <div class="saved-price"><b>${formatMoney(s.price)}</b><small>${new Date(s.createdAt).toLocaleDateString('zh-CN')}</small></div>
          <div class="saved-actions">
            <button type="button" class="btn-dark-soft sm" data-action="load-saved" data-id="${s.id}">载入</button>
            ${ui.confirmDeleteId === s.id
              ? `<button type="button" class="btn-danger sm" data-action="confirm-delete-saved" data-id="${s.id}">确认删除</button>`
              : `<button type="button" class="icon-btn danger-hover" data-action="delete-saved" data-id="${s.id}" aria-label="删除${esc(s.name)}" title="删除方案">${icon('trash', 16)}</button>`}
          </div>
        </div>`;
      }).join('')}
    </div>`;
  return modalShell('我的方案与对比', '本地保存在此浏览器，可随时载入、重命名或对比差异（高亮列代表与当前方案不同）', headBtns + content + cards, ui.compareMode ? 'xl' : 'lg');
}

export function renderBookingModal(cfg: ConfigState, form: BookingForm, errors: Partial<Record<string, string>>, view: 'form' | 'success' | 'records', record: BookingRecord | null, records: BookingRecord[], privacyOpen: boolean): string {
  if (view === 'success' && record) {
    return modalShell('预约已确认', '专属顾问将在 30 分钟内与你电话确认到店细节', `<div class="booking-success">
      <div class="success-ring">${icon('check', 34)}</div>
      <h3>期待在展厅与你相见</h3>
      <p class="muted">预约编号 <b class="mono">${record.id}</b> · 已为你保留专属试驾时段</p>
      <div class="booking-ticket">
        <div><span>试驾门店</span><b>${esc(record.store)}</b></div>
        <div><span>到店时间</span><b>${record.date} ${record.slot}</b></div>
        <div><span>试驾车型</span><b>${esc(record.modelName)}</b></div>
        <div><span>专属配置编码</span><b class="copper mono">${record.configCode}</b></div>
        <div><span>联系人</span><b>${esc(record.name)} · ${record.phone.slice(0, 3)}****${record.phone.slice(-4)}</b></div>
      </div>
      <div class="modal-btn-row center">
        <button type="button" class="btn-primary" data-action="close-modal">完成，返回我的座驾</button>
        <button type="button" class="btn-subtle" data-action="booking-records">查看我的预约</button>
      </div>
    </div>`, 'lg');
  }
  if (view === 'records') {
    return modalShell('我的试驾预约', '保存在当前浏览器中的预约记录', `<div class="booking-records-list">
      ${records.length === 0 ? `<div class="empty-state">${icon('calendar', 30)}<p class="muted">暂无预约记录</p><button type="button" class="btn-primary" data-action="booking-new">新建试驾预约</button></div>` : records.map(r => `
        <div class="record-row ${r.status === '已取消' ? 'is-cancelled' : ''}">
          <div><b>${esc(r.store)}</b><p class="muted small-text">${r.date} ${r.slot} · ${esc(r.modelName)}</p><small class="mono">${r.id}</small></div>
          <div class="record-right"><span class="status-pill ${r.status === '已取消' ? 'off' : ''}">${r.status}</span>${r.status === '已确认' ? `<button type="button" class="text-btn danger" data-action="cancel-booking" data-id="${r.id}">取消预约</button>` : ''}</div>
        </div>`).join('')}
    </div><div class="modal-btn-row center"><button type="button" class="btn-primary" data-action="booking-new">${icon('plus', 15)}预约新试驾</button></div>`, 'lg');
  }

  const q = computeQuote(cfg);
  const trim = getTrim(cfg.trim), p = getPaint(cfg.paint), w = getWheel(cfg.wheel), it = getInterior(cfg.interior);
  const stores = CITY_STORES[form.city] || CITY_STORES['上海'];
  const dates = getBookingDates();
  const inner = `<div class="booking-grid">
    <aside class="booking-aside">
      <div class="booking-hero-img" style="background-image:url('./scenes/s1-halo.jpg')">
        <div class="booking-car-tag">${brandLogo(20)}<span>${esc(p.name)}</span></div>
      </div>
      <div class="booking-aside-body">
        <h4>${trim.name}</h4>
        <p class="muted small-text">${p.name} · ${w.name} · ${it.name}</p>
        <div class="booking-price-row"><b class="copper">${formatMoney(q.total)}</b><span>预估总价</span></div>
        <ul class="feature-list">
          <li>${icon('check', 13)}30 分钟城市深度道路试驾</li>
          <li>${icon('check', 13)}按你的配置方案讲解亮点功能</li>
          <li>${icon('check', 13)}到店试驾赠 VELORA 金属徽章礼</li>
        </ul>
      </div>
    </aside>
    <div class="booking-form-col">
      <div class="form-section-title">${icon('mapPin', 15)} 选择门店与日期</div>
      <div class="form-grid-2">
        <label class="field-block"><span>所在城市</span><select id="bk-city" name="city" data-bk-field="city">${Object.keys(CITY_STORES).map(c => `<option value="${c}" ${c === form.city ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="field-block"><span>体验中心</span><select id="bk-store" name="store" data-bk-field="store">${stores.map(s => `<option value="${esc(s)}" ${s === form.store ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
      </div>
      <div class="field-label-inline">试驾日期</div>
      <div class="date-grid">${dates.map(d => `<button type="button" class="date-chip ${d.value === form.date ? 'is-on' : ''}" data-action="bk-date" data-val="${d.value}"><b>${d.top}</b><small>${d.sub}</small></button>`).join('')}</div>
      <div class="field-label-inline">到店时段</div>
      <div class="slot-row">${TIME_SLOTS.map(s => `<button type="button" class="slot-chip ${s === form.slot ? 'is-on' : ''}" data-action="bk-slot" data-val="${s}">${s}</button>`).join('')}</div>

      <div class="form-section-title">${icon('user', 15)} 联系人信息</div>
      <div class="form-grid-2">
        <div><label class="field-block"><span>称呼</span><input type="text" id="bk-name" maxlength="16" placeholder="如：林先生 / 陈女士" value="${esc(form.name)}" data-bk-field="name" class="${errors.name ? 'has-err' : ''}"/></label>${errors.name ? `<p class="field-err">${errors.name}</p>` : ''}</div>
        <div><label class="field-block"><span>手机号码</span><input type="tel" id="bk-phone" maxlength="11" inputmode="numeric" placeholder="11 位大陆手机号" value="${esc(form.phone)}" data-bk-field="phone" class="${errors.phone ? 'has-err' : ''}"/></label>${errors.phone ? `<p class="field-err">${errors.phone}</p>` : ''}</div>
      </div>
      <label class="agree-row"><input type="checkbox" id="bk-agree" data-bk-field="agree" ${form.agree ? 'checked' : ''}/><span>我已阅读并同意</span><button type="button" class="text-btn" data-action="toggle-privacy">《隐私与试驾服务说明》</button></label>
      ${errors.agree ? `<p class="field-err">${errors.agree}</p>` : ''}
      ${privacyOpen ? `<div class="privacy-note">我们仅将你的姓名与手机号用于本次试驾联络与门店接待确认，不会用于未经授权的第三方营销。预约数据保存在本机浏览器中，可随时在「查看预约」中取消。</div>` : ''}
      <div class="booking-submit-row">
        <button type="button" class="btn-primary xl full" data-action="submit-booking" id="bk-submit">确认预约试驾 ${icon('arrowRight', 16)}</button>
        <button type="button" class="text-btn block" data-action="booking-records">查看已有预约记录</button>
      </div>
    </div>
  </div>`;
  return modalShell('预约试驾', '选一家离你最近的体验中心，亲自开一遍你刚配好的车', inner, 'xl');
}

export function renderConflictModal(prompt: ConflictPrompt): string {
  return modalShell('配置搭配需要确认', '我们检测到一个硬件互斥规则，请选择如何处理', `
    <div class="conflict-banner">${icon('info', 22)}<div><h4>${esc(prompt.title)}</h4><p>${esc(prompt.reason)}</p></div></div>
    <div class="conflict-options">
      <button type="button" class="conflict-card primary" data-action="resolve-conflict" data-which="primary">
        <div class="conflict-card-head"><span class="rec-pill">推荐方案</span><span class="copper">应用此调整</span></div>
        <h4>${esc(prompt.primary.label)}</h4><p>${esc(prompt.primary.sub)}</p>
      </button>
      <button type="button" class="conflict-card" data-action="resolve-conflict" data-which="secondary">
        <div class="conflict-card-head"><span class="alt-pill">备选方案</span><span class="muted">保留你的另一选择</span></div>
        <h4>${esc(prompt.secondary.label)}</h4><p>${esc(prompt.secondary.sub)}</p>
      </button>
    </div>
    <div class="conflict-foot"><span class="muted small-text">${icon('info', 13)} ${esc(prompt.keepNote)}</span><button type="button" class="btn-subtle" data-action="close-modal">取消，保持原配置</button></div>
  `, 'md');
}

export function renderSettingsModal(ui: { quality: QualityLevel; soundOn: boolean; hotspotsVisible: boolean; reduceMotion: boolean; qualityLabel: string; fps: number }): string {
  const qOpts: { id: QualityLevel; name: string; sub: string }[] = [
    { id: 'auto', name: '自动分档', sub: '根据帧率智能升降画质（推荐）' },
    { id: 'high', name: '极致画质', sub: '高分辨率阴影 + 实时地面倒影 + MSAA' },
    { id: 'medium', name: '均衡模式', sub: '烘焙环境反射，流畅优先' },
    { id: 'low', name: '省电模式', sub: '关闭实时阴影与后处理，低功耗设备适用' },
  ];
  return modalShell('体验设置与快捷键', `当前帧率约 ${ui.fps} FPS · 生效画质：${ui.qualityLabel}`, `
    <div class="section-mini-head">渲染画质档位</div>
    <div class="quality-grid">${qOpts.map(q => `<button type="button" class="quality-opt ${ui.quality === q.id ? 'is-on' : ''}" data-action="set-quality" data-val="${q.id}"><b>${q.name}</b><small>${q.sub}</small><i class="q-radio"></i></button>`).join('')}</div>
    <div class="settings-toggles">
      <div class="switch-row"><div><b>环境与交互音效</b><small>开启展厅低频环境声与材质切换提示音</small></div><button type="button" class="switch-toggle ${ui.soundOn ? 'is-on' : ''}" data-action="toggle-sound" role="switch" aria-checked="${ui.soundOn}"><i></i></button></div>
      <div class="switch-row"><div><b>3D 设计热点标注</b><small>在车身大灯、轮毂、车顶与尾部显示可点选热点</small></div><button type="button" class="switch-toggle ${ui.hotspotsVisible ? 'is-on' : ''}" data-action="toggle-hotspots" role="switch" aria-checked="${ui.hotspotsVisible}"><i></i></button></div>
      <div class="switch-row"><div><b>减少镜头动态效果</b><small>镜头切换改为短距离淡入淡出，适合易晕眩用户</small></div><button type="button" class="switch-toggle ${ui.reduceMotion ? 'is-on' : ''}" data-action="toggle-reduce-motion" role="switch" aria-checked="${ui.reduceMotion}"><i></i></button></div>
    </div>
    <div class="section-mini-head">键盘快捷键</div>
    <div class="shortcut-grid">
      <div><span>切换标准机位</span><kbd>1</kbd> – <kbd>8</kbd></div>
      <div><span>上 / 下一步选配</span><kbd>←</kbd> <kbd>→</kbd></div>
      <div><span>撤销配置修改</span><kbd>⌘ / Ctrl</kbd> + <kbd>Z</kbd></div>
      <div><span>暂停 / 继续导览</span><kbd>Space</kbd></div>
      <div><span>关闭弹窗 / 退出导览</span><kbd>ESC</kbd></div>
      <div><span>全屏切换</span><kbd>F</kbd></div>
    </div>
    <div class="credits-box">
      <b>模型与素材致谢</b>
      <p>基础车模 <b>CarConcept</b>：© 2024 Darmstadt Graphics Group GmbH（原模型 Unity Fan CC0），依据 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> 许可使用。本项目进行了压缩、材质重制、徽标替换与定制部件建模。展厅概念渲染图为 VELORA 设计提案视觉参考。</p>
    </div>
    <div class="modal-btn-row space-between"><button type="button" class="btn-subtle" data-action="reset-config">${icon('reset', 15)}恢复默认配置</button><button type="button" class="btn-primary" data-action="close-modal">完成</button></div>
  `, 'lg');
}
