// @ts-check
// Quản lý hộp thoại bằng thẻ <dialog> gốc: tự khóa tiêu điểm, đóng bằng Esc hoặc bấm nền tối.
// Nút Back của điện thoại đóng hộp thoại thay vì rời khỏi trang (mỗi hộp thoại có một mục trong lịch sử, dạng #ten).

import { h, prefersReducedMotion } from '../lib/dom.js';

/**
 * @typedef {{
 *   id:string, hash:string, el:HTMLDialogElement, surface:HTMLElement,
 *   readonly isOpen:boolean, open:()=>void, close:()=>void
 * }} DialogController
 */

/** @type {Map<string, any>} */
const registry = new Map();
/** @type {any[]} */
const stack = [];

/**
 * Hộp thoại kiểu modal làm mọi thứ bên ngoài nó không bấm được và nằm đè lên phía trên,
 * nên vùng thông báo (toast, có nút "Hoàn tác") được chuyển vào hộp thoại đang mở rồi trả về <body> khi đóng.
 */
function hostToasts(ctl) {
  const region = document.getElementById('toasts');
  if (region) (ctl ? ctl.el : document.body).append(region);
}

function syncScrollLock() {
  document.documentElement.classList.toggle('has-dialog', stack.length > 0);
}

/** Đóng ngay (có hiệu ứng trừ khi `instant`). */
function closeNow(ctl, instant = false) {
  if (!ctl.el.open || ctl.closing) return;
  const finish = () => {
    ctl.closing = false;
    ctl.el.removeAttribute('data-closing');
    const i = stack.indexOf(ctl);
    if (i >= 0) stack.splice(i, 1);
    hostToasts(stack.at(-1) ?? null);
    ctl.el.close();
    syncScrollLock();
    ctl.onClose?.();
  };
  if (instant || prefersReducedMotion()) {
    finish();
    return;
  }
  ctl.closing = true;
  ctl.el.setAttribute('data-closing', '');
  let done = false;
  const once = () => { if (!done) { done = true; finish(); } };
  ctl.surface.addEventListener('animationend', once, { once: true });
  window.setTimeout(once, 320);
}

/** Người dùng yêu cầu đóng: lùi một bước lịch sử nếu hộp thoại đang là mục trên cùng. */
function requestClose(ctl) {
  let viaHistory = false;
  try {
    viaHistory = history.state?.dlg === ctl.id;
    if (viaHistory) history.back();
  } catch { viaHistory = false; }
  if (!viaHistory) closeNow(ctl);
}

function openDialog(ctl) {
  if (ctl.el.open) return;
  const prev = stack.at(-1);
  if (prev && prev !== ctl) closeNow(prev, true); // chỉ một hộp thoại tại một thời điểm
  ctl.el.showModal();
  stack.push(ctl);
  hostToasts(ctl);
  syncScrollLock();
  try {
    const state = { dlg: ctl.id };
    if (prev || history.state?.dlg) history.replaceState(state, '', `#${ctl.hash}`);
    else history.pushState(state, '', `#${ctl.hash}`);
  } catch { /* môi trường chặn history API: vẫn dùng được, chỉ mất nút Back */ }
}

window.addEventListener('popstate', () => {
  const top = stack.at(-1);
  if (top && history.state?.dlg !== top.id) closeNow(top);
});

/**
 * @param {{id:string,hash:string,className?:string,labelledBy?:string,onClose?:()=>void}} opts
 * @returns {DialogController}
 */
export function makeDialog({ id, hash, className = '', labelledBy, onClose }) {
  const el = /** @type {HTMLDialogElement} */ (h('dialog', { id, class: `dlg ${className}`.trim(), 'aria-labelledby': labelledBy }));
  const surface = h('div', { class: 'dlg__surface' });
  el.append(surface);
  document.body.append(el);
  const ctl = {
    id, hash, el, surface, onClose, closing: false,
    get isOpen() { return el.open; },
    open: () => openDialog(ctl),
    close: () => requestClose(ctl),
  };
  el.addEventListener('cancel', (e) => { e.preventDefault(); requestClose(ctl); });
  el.addEventListener('click', (e) => { if (e.target === el) requestClose(ctl); });
  registry.set(id, ctl);
  return ctl;
}

/** Hộp thoại đang mở (nếu có). */
export const openDialogId = () => stack.at(-1)?.id ?? null;
