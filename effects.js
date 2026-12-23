// @ts-check
// Hiệu ứng nhẹ: hiện dần khi cuộn tới, hỏi đáp mở/đóng.

import { $$ } from '../lib/dom.js';

/** @type {IntersectionObserver|null} */
let io = null;

/** Gắn hiệu ứng "hiện dần" cho phần tử. Không có IntersectionObserver thì hiện luôn. */
export function reveal(el) {
  if (!('IntersectionObserver' in window)) {
    el.classList.add('is-visible');
    return;
  }
  io ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      io?.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  io.observe(el);
}

export function initReveal() {
  for (const el of $$('[data-reveal]')) reveal(el);
}

/** Hỏi đáp dạng accordion: mỗi lần chỉ mở một mục. */
export function initFaq() {
  const buttons = /** @type {HTMLButtonElement[]} */ ($$('.faq__q'));
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const willOpen = btn.getAttribute('aria-expanded') !== 'true';
      for (const other of buttons) other.setAttribute('aria-expanded', String(other === btn && willOpen));
    });
  }
}
