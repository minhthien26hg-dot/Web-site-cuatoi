// @ts-check
// Tiện ích dựng DOM an toàn: mọi chuỗi đi vào trang qua textContent, không dùng innerHTML với dữ liệu động.

/**
 * @param {string} tag
 * @param {Record<string, any>|null} [props]
 * @param {...any} children
 * @returns {HTMLElement}
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'value') /** @type {any} */ (el).value = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

/** @param {Node} parent @param {any[]} children */
export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** @param {Node} el */
export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** @param {string} sel @param {ParentNode} [root] */
export const $ = (sel, root = document) => root.querySelector(sel);
/** @param {string} sel @param {ParentNode} [root] */
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Trì hoãn gọi hàm đến khi người dùng ngừng thao tác (dùng cho ô tìm kiếm). */
export function debounce(fn, wait = 160) {
  let t = 0;
  return (...args) => {
    clearTimeout(t);
    t = window.setTimeout(() => fn(...args), wait);
  };
}

/** Đọc thông báo cho trình đọc màn hình mà không hiện lên giao diện. */
export function announce(message) {
  const live = document.getElementById('sr-live');
  if (!live) return;
  live.textContent = '';
  window.setTimeout(() => { live.textContent = message; }, 40);
}

/** Người dùng có yêu cầu giảm chuyển động không. */
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let counter = 0;
/** @param {string} [prefix] */
export const uid = (prefix = 'id') => `${prefix}-${(counter += 1)}`;

/** Sao chép văn bản; trả về false nếu trình duyệt từ chối (ví dụ trong iframe). */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = h('textarea', { 'aria-hidden': 'true', tabindex: '-1', readonly: true });
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
