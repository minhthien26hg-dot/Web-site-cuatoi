// @ts-check
// Thông báo nổi ở cuối màn hình. Có thể kèm nút hành động (ví dụ "Hoàn tác").

import { h } from '../lib/dom.js';

/**
 * @param {string} message
 * @param {{type?:'info'|'error',action?:{label:string,onClick:()=>void},duration?:number}} [opts]
 */
export function toast(message, { type = 'info', action, duration } = {}) {
  const region = document.getElementById('toasts');
  if (!region) return;
  while (region.children.length >= 3) region.firstElementChild?.remove();

  const el = h('div', { class: `toast${type === 'error' ? ' toast--error' : ''}`, role: type === 'error' ? 'alert' : 'status' },
    h('span', { class: 'toast__text' }, message));
  let timer = 0;
  const dismiss = () => {
    clearTimeout(timer);
    el.setAttribute('data-leaving', '');
    window.setTimeout(() => el.remove(), 220);
  };
  if (action) {
    el.append(h('button', { class: 'toast__action', type: 'button', onClick: () => { action.onClick(); dismiss(); } }, action.label));
  }
  const ms = duration ?? (action || type === 'error' ? 7000 : 3800);
  const start = () => { timer = window.setTimeout(dismiss, ms); };
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', start);
  el.addEventListener('focusin', () => clearTimeout(timer));
  el.addEventListener('focusout', start);
  region.append(el);
  start();
}
