// @ts-check
// Trang quản lý đơn: xem đơn mới, đổi trạng thái. Mã quản trị chỉ lưu trong sessionStorage của tab này.

import { $, h, clear } from '../js/lib/dom.js';
import { formatVND, formatPhone } from '../js/lib/format.js';
import { STATUSES, PROGRESS_STEPS, statusLabel } from '../js/core/status.js';
import { toast } from '../js/ui/toast.js';

const KEY = 'og.admin.token';
const REFRESH_MS = 15000;

/** sessionStorage có thể bị chặn: khi đó chỉ giữ mã trong bộ nhớ của trang. */
let memoryToken = '';
const tokenStore = {
  get() { try { return sessionStorage.getItem(KEY) ?? memoryToken; } catch { return memoryToken; } },
  set(v) { memoryToken = v; try { sessionStorage.setItem(KEY, v); } catch { /* bỏ qua */ } },
  clear() { memoryToken = ''; try { sessionStorage.removeItem(KEY); } catch { /* bỏ qua */ } },
};

/** @type {any[]} */
let orders = [];
let filter = 'all';
/** @type {Set<string>} */
let knownCodes = new Set();
let firstLoad = true;
let timer = 0;
const baseTitle = document.title;

const el = {
  login: /** @type {HTMLElement} */ ($('#login')),
  form: /** @type {HTMLFormElement} */ ($('#login-form')),
  token: /** @type {HTMLInputElement} */ ($('#token')),
  loginErr: /** @type {HTMLElement} */ ($('#login-error')),
  loginBtn: /** @type {HTMLButtonElement} */ ($('#login-btn')),
  board: /** @type {HTMLElement} */ ($('#board')),
  tools: /** @type {HTMLElement} */ ($('#bar-tools')),
  updated: /** @type {HTMLElement} */ ($('#updated')),
  filters: /** @type {HTMLElement} */ ($('#filters')),
  count: /** @type {HTMLElement} */ ($('#count')),
  notice: /** @type {HTMLElement} */ ($('#notice')),
  list: /** @type {HTMLElement} */ ($('#orders')),
};

const fmtTime = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`../api/${path}`, {
      method,
      headers: { Authorization: `Bearer ${tokenStore.get()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new ApiError(0, 'Không kết nối được tới máy chủ.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Máy chủ gặp lỗi.');
  return data;
}

function showLogin(message = '') {
  clearInterval(timer);
  el.login.hidden = false;
  el.board.hidden = true;
  el.tools.hidden = true;
  document.title = baseTitle;
  el.loginErr.hidden = !message;
  el.loginErr.textContent = message;
  el.token.toggleAttribute('aria-invalid', !!message);
  el.token.focus();
}

function showNotice(message) {
  el.notice.hidden = !message;
  clear(el.notice);
  if (message) el.notice.append(h('div', { class: 'notice notice--error', role: 'alert' }, message));
}

async function load({ initial = false } = {}) {
  try {
    const data = await api('admin/orders');
    orders = data.orders ?? [];
    showNotice('');
    el.login.hidden = true;
    el.board.hidden = false;
    el.tools.hidden = false;
    const fresh = orders.filter((o) => !knownCodes.has(o.code));
    if (!firstLoad && fresh.length) toast(`Có ${fresh.length} đơn mới`);
    const freshSet = new Set(firstLoad ? [] : fresh.map((o) => o.code));
    knownCodes = new Set(orders.map((o) => o.code));
    firstLoad = false;
    render(freshSet);
    el.updated.textContent = `Cập nhật ${new Date().toLocaleTimeString('vi-VN')}`;
    const pending = orders.filter((o) => o.status === 'received').length;
    document.title = pending ? `(${pending}) ${baseTitle}` : baseTitle;
    return true;
  } catch (err) {
    const e = /** @type {ApiError} */ (err);
    if (e.status === 401) { tokenStore.clear(); showLogin(e.message); return false; }
    if (e.status === 404 && /chưa được bật/.test(e.message)) { tokenStore.clear(); showLogin(e.message); return false; }
    if (initial) { showLogin(e.message); return false; }
    showNotice(`${e.message} Sẽ tự thử lại sau ít giây.`);
    return false;
  }
}

function startPolling() {
  clearInterval(timer);
  timer = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
}

function renderFilters() {
  clear(el.filters);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, orders.filter((o) => o.status === s).length]));
  const items = [['all', `Tất cả (${orders.length})`], ...STATUSES.map((s) => [s, `${statusLabel(s, 'pickup').replace('Sẵn sàng để lấy', 'Sẵn sàng / đang giao')} (${counts[s]})`])];
  for (const [id, label] of items) {
    el.filters.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === id), onClick: () => { filter = id; render(); } }, label));
  }
}

/** @param {Set<string>} [freshCodes] */
function render(freshCodes = new Set()) {
  renderFilters();
  const shown = orders.filter((o) => filter === 'all' || o.status === filter);
  el.count.textContent = shown.length ? `Hiển thị ${shown.length} đơn, mới nhất ở trên` : 'Chưa có đơn nào';
  clear(el.list);
  if (!shown.length) {
    el.list.append(h('li', { class: 'orders-empty' }, filter === 'all' ? 'Chưa có đơn nào. Trang tự cập nhật mỗi 15 giây.' : 'Không có đơn ở trạng thái này.'));
    return;
  }
  for (const o of shown) el.list.append(card(o, freshCodes.has(o.code)));
}

/** @param {string} code @param {string} status */
async function setStatus(code, status, controls) {
  for (const c of controls) c.disabled = true;
  try {
    const { order } = await api(`admin/orders/${encodeURIComponent(code)}`, { method: 'PATCH', body: { status } });
    const i = orders.findIndex((x) => x.code === code);
    if (i >= 0) orders[i] = order;
    toast(`${code}: ${statusLabel(status, order.fulfillment)}`);
    render();
  } catch (err) {
    const e = /** @type {ApiError} */ (err);
    if (e.status === 401) { tokenStore.clear(); showLogin(e.message); return; }
    toast(e.message, { type: 'error' });
    for (const c of controls) c.disabled = false;
  }
}

function card(o, isNew) {
  const nextIdx = PROGRESS_STEPS.indexOf(o.status) + 1;
  const next = o.status !== 'cancelled' && nextIdx > 0 && nextIdx < PROGRESS_STEPS.length ? PROGRESS_STEPS[nextIdx] : null;
  const select = /** @type {HTMLSelectElement} */ (h('select', { class: 'field__input', 'aria-label': `Trạng thái đơn ${o.code}` },
    ...STATUSES.map((s) => h('option', { value: s }, statusLabel(s, o.fulfillment)))));
  select.value = o.status;
  const controls = [select];
  select.addEventListener('change', () => setStatus(o.code, select.value, controls));
  const nextBtn = next ? /** @type {HTMLButtonElement} */ (h('button', { class: 'btn btn--primary', type: 'button', onClick: () => setStatus(o.code, next, controls) }, `Chuyển sang: ${statusLabel(next, o.fulfillment)}`)) : null;
  if (nextBtn) controls.push(nextBtn);

  let cancelArmed = 0;
  const cancelBtn = o.status !== 'cancelled' && o.status !== 'done'
    ? /** @type {HTMLButtonElement} */ (h('button', { class: 'btn btn--secondary', type: 'button' }, 'Hủy đơn'))
    : null;
  if (cancelBtn) {
    controls.push(cancelBtn);
    cancelBtn.addEventListener('click', () => {
      if (!cancelArmed) {
        cancelBtn.textContent = 'Bấm lần nữa để hủy';
        cancelArmed = window.setTimeout(() => { cancelArmed = 0; cancelBtn.textContent = 'Hủy đơn'; }, 4000);
        return;
      }
      clearTimeout(cancelArmed);
      setStatus(o.code, 'cancelled', controls);
    });
  }

  const when = o.schedule?.mode === 'scheduled' ? `Hẹn lúc ${fmtTime(o.schedule.at)}` : 'Càng sớm càng tốt';
  const zone = o.zoneId ? ` (${o.zoneId})` : '';
  const li = h('li', { class: `order${isNew ? ' order--new' : ''}` },
    h('div', { class: 'order__head' },
      h('span', { class: 'order__code' }, o.code),
      h('span', { class: `tag ${o.status === 'cancelled' ? 'tag--spicy' : o.status === 'received' ? 'tag--new' : 'tag--pick'}` }, statusLabel(o.status, o.fulfillment))),
    h('p', { class: 'order__meta' }, `Đặt ${fmtTime(o.createdAt)} · ${o.fulfillment === 'delivery' ? 'Giao tận nơi' : 'Tự đến lấy'} · ${when}`),
    h('div', { class: 'order__who' },
      h('span', null, o.customer.name),
      h('a', { href: `tel:${o.customer.phone}` }, formatPhone(o.customer.phone)),
      o.fulfillment === 'delivery' ? h('span', null, `${o.customer.address}${zone}`) : null),
    o.note ? h('p', { class: 'order__note' }, `Ghi chú: ${o.note}`) : null,
    h('ul', { class: 'order__lines' }, ...o.lines.map((l) => h('li', null,
      h('span', null, `${l.qty} × ${l.name}`, (l.summary?.length || l.note) ? h('small', null, [...(l.summary ?? []), ...(l.note ? [`Ghi chú: ${l.note}`] : [])].join(' · ')) : null),
      h('span', null, formatVND(l.lineTotal))))),
    h('div', { class: 'order__total' }, h('span', null, `Tổng (${o.payment === 'bank' ? 'chuyển khoản' : 'tiền mặt'}${o.promoCode ? `, mã ${o.promoCode}` : ''})`), h('span', null, formatVND(o.totals.total))),
    h('div', { class: 'order__actions' },
      select,
      h('div', { class: 'order__row' }, nextBtn, cancelBtn)));
  return li;
}

el.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = el.token.value.trim();
  if (!value) { showLogin('Vui lòng nhập mã quản trị.'); return; }
  tokenStore.set(value);
  el.loginBtn.disabled = true;
  el.loginBtn.textContent = 'Đang kiểm tra...';
  const ok = await load({ initial: true });
  el.loginBtn.disabled = false;
  el.loginBtn.textContent = 'Đăng nhập';
  if (ok) { el.token.value = ''; startPolling(); }
});
$('#btn-refresh')?.addEventListener('click', () => load());
$('#btn-logout')?.addEventListener('click', () => { tokenStore.clear(); orders = []; knownCodes = new Set(); firstLoad = true; showLogin(''); });

if (tokenStore.get()) load({ initial: true }).then((ok) => { if (ok) startPolling(); });
else showLogin('');
