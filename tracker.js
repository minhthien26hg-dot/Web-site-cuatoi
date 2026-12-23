// @ts-check
// Tra cứu đơn bằng mã đơn + số điện thoại. Chế độ máy chủ: tự cập nhật trạng thái mỗi 20 giây khi đang mở.

import { h, clear, announce, append } from '../lib/dom.js';
import { formatVND, formatPhone } from '../lib/format.js';
import { formatClock, formatDayLabel } from '../core/hours.js';
import { PROGRESS_STEPS, statusLabel } from '../core/status.js';
import { OrderError } from '../services/orders.js';
import { makeDialog } from './dialog.js';
import { icon } from './icons.js';
import { field, setLoading } from './widgets.js';

/**
 * @param {{catalog:import('../core/catalog.js').Catalog, orders:ReturnType<typeof import('../services/orders.js').createOrderService>}} deps
 */
export function initTracker({ catalog, orders }) {
  const tz = catalog.shop.timezone;
  const dlg = makeDialog({ id: 'dlg-track', hash: 'tra-cuu', labelledBy: 'track-title', onClose: stopPolling });
  let timer = 0;
  /** @type {{code:string,phone:string}|null} */
  let current = null;

  function stopPolling() { clearInterval(timer); timer = 0; }

  const when = (iso) => {
    const d = new Date(iso);
    return `${formatDayLabel(d, tz)} lúc ${formatClock(d, tz)}`;
  };

  function build() {
    clear(dlg.surface);
    const fCode = field({ name: 'code', label: 'Mã đơn', autocomplete: 'off', maxlength: 20, placeholder: `${catalog.shop.codePrefix}-XXXXXX` });
    const fPhone = field({ name: 'phone', label: 'Số điện thoại đặt hàng', type: 'tel', autocomplete: 'tel', inputmode: 'tel', maxlength: 16 });
    fCode.input.style.textTransform = 'uppercase';
    const btn = /** @type {HTMLButtonElement} */ (h('button', { class: 'btn btn--primary', type: 'submit' }, icon('search'), 'Tra cứu'));
    const result = h('div', { 'aria-live': 'polite' });
    const form = h('form', { class: 'track-form', novalidate: true }, fCode.root, fPhone.root, btn);

    async function run(code, phone, { silent = false } = {}) {
      fCode.setError(null); fPhone.setError(null);
      if (!silent) { setLoading(btn, true); clear(result); }
      try {
        const { order, local } = await orders.lookup(code, phone);
        current = { code: order.code, phone };
        renderResult(order, local);
        if (!silent) announce(`Đơn ${order.code}: ${statusLabel(order.status, order.fulfillment)}`);
        stopPolling();
        if (!local && order.status !== 'done' && order.status !== 'cancelled') {
          timer = window.setInterval(() => { if (current) run(current.code, current.phone, { silent: true }); }, 20000);
        }
      } catch (err) {
        if (silent) return;
        const e = /** @type {OrderError} */ (err);
        if (e.code === 'VALIDATION') {
          if (/mã đơn/i.test(e.message)) fCode.setError(e.message); else fPhone.setError(e.message);
        } else {
          clear(result);
          result.append(h('div', { class: 'notice notice--error', role: 'alert' }, icon('alert'), h('span', null, e.message)));
        }
      } finally {
        if (!silent) setLoading(btn, false);
      }
    }

    function renderResult(order, local) {
      const status = order.status;
      const cancelled = status === 'cancelled';
      const reached = new Map((order.statusHistory ?? []).map((s) => [s.status, s.at]));
      const idx = PROGRESS_STEPS.indexOf(status);
      const steps = cancelled
        ? [{ s: 'received', cls: 'is-done' }, { s: 'cancelled', cls: 'is-cancelled' }]
        : PROGRESS_STEPS.map((s, i) => ({ s, cls: i < idx || status === 'done' ? 'is-done' : i === idx ? 'is-current' : '' }));
      const timeline = h('ol', { class: 'timeline', 'aria-label': 'Tiến trình đơn hàng' },
        ...steps.map(({ s, cls }) => h('li', { class: cls, 'aria-current': cls === 'is-current' ? 'step' : null },
          h('span', { class: 'timeline__dot', 'aria-hidden': 'true' }, cls === 'is-cancelled' ? icon('close') : icon('check')),
          h('span', { class: 'timeline__label' }, statusLabel(s, order.fulfillment),
            reached.get(s) ? h('span', { class: 'timeline__time' }, when(reached.get(s))) : null,
            cls === 'is-done' ? h('span', { class: 'sr-only' }, ' (đã xong)') : cls === 'is-current' ? h('span', { class: 'sr-only' }, ' (hiện tại)') : null))));
      const lines = (order.lines ?? []).length
        ? h('ul', { class: 'mini-lines' }, ...order.lines.map((l) => h('li', null,
          h('span', null, `${l.qty} × ${l.name}`, l.summary?.length ? h('small', null, l.summary.join(' · ')) : null), h('span', { class: 'num' }, formatVND(l.lineTotal)))))
        : null;
      clear(result);
      result.append(h('div', { class: 'track-result' },
        h('div', { class: 'track-result__head' }, h('span', { class: 'track-result__code' }, order.code),
          h('span', { class: `tag ${cancelled ? 'tag--spicy' : 'tag--pick'}` }, statusLabel(status, order.fulfillment))),
        order.createdAt ? h('p', { class: 'field__hint' }, `Đặt lúc ${when(order.createdAt)}`) : null,
        local ? h('div', { class: 'notice notice--warning' }, icon('info'), h('span', null, 'Đơn này chỉ được lưu trên thiết bị của bạn nên trạng thái sẽ không tự cập nhật. Hãy gọi cửa hàng để biết tình hình đơn.')) : null,
        timeline, lines,
        order.totals ? h('p', null, h('b', null, `Tổng cộng ${formatVND(order.totals.total)}`)) : null,
        h('p', { class: 'field__hint' }, `Cần đổi hoặc hủy đơn? Gọi ${formatPhone(catalog.shop.phone)}.`)));
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); run(fCode.input.value, fPhone.input.value); });

    const recent = orders.history();
    const recentBox = recent.length
      ? h('div', { class: 'recent' }, h('h3', null, 'Đơn gần đây trên thiết bị này'),
        h('ul', null, ...recent.slice(0, 5).map((o) => h('li', null, h('button', { type: 'button', onClick: () => {
          fCode.input.value = o.code; fPhone.input.value = formatPhone(o.phone); run(o.code, o.phone);
        } }, h('b', null, o.code), h('small', null, `${formatVND(o.total)} · ${when(o.createdAt)}`))))))
      : null;

    append(dlg.surface, [
      h('div', { class: 'dlg__head' }, h('h2', { id: 'track-title' }, 'Tra cứu đơn hàng'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Đóng', onClick: () => dlg.close() }, icon('close'))),
      h('div', { class: 'dlg__body' },
        h('p', { class: 'field__hint' }, orders.mode === 'api' ? 'Nhập mã đơn và số điện thoại bạn đã dùng khi đặt.' : 'Chế độ thử nghiệm: chỉ tra cứu được đơn đã đặt từ chính trình duyệt này.'),
        form, result, recentBox)]);
    return { fCode, fPhone, run };
  }

  /** @param {{code?:string,phone?:string}} [prefill] */
  function open(prefill = {}) {
    const ui = build();
    if (prefill.code) ui.fCode.input.value = prefill.code;
    if (prefill.phone) ui.fPhone.input.value = formatPhone(prefill.phone);
    dlg.open();
    if (prefill.code && prefill.phone) ui.run(prefill.code, prefill.phone);
  }

  return { open };
}
