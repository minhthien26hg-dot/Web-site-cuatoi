// @ts-check
// Thành phần nhỏ dùng chung: bộ chọn số lượng, ô lựa chọn, ô nhập có nhãn và thông báo lỗi.

import { h, uid } from '../lib/dom.js';
import { formatVND } from '../lib/format.js';
import { icon } from './icons.js';

/**
 * Bộ tăng giảm số lượng.
 * @param {{value:number,min?:number,max:number,label:string,onChange:(v:number)=>void}} opts
 */
export function qtyControl({ value, min = 1, max, label, onChange }) {
  let current = value;
  const out = /** @type {HTMLOutputElement} */ (h('output', { 'aria-live': 'polite', 'aria-label': `Số lượng ${label}` }, String(current)));
  const dec = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', 'aria-label': `Giảm số lượng ${label}` }, icon('minus')));
  const inc = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', 'aria-label': `Tăng số lượng ${label}` }, icon('plus')));
  const sync = () => {
    out.textContent = String(current);
    dec.disabled = current <= min;
    inc.disabled = current >= max;
  };
  dec.addEventListener('click', () => { if (current > min) { current -= 1; sync(); onChange(current); } });
  inc.addEventListener('click', () => { if (current < max) { current += 1; sync(); onChange(current); } });
  sync();
  const root = h('div', { class: 'qty', role: 'group', 'aria-label': `Số lượng ${label}` }, dec, out, inc);
  return { root, get value() { return current; }, set(v) { current = Math.min(max, Math.max(min, v)); sync(); } };
}

/**
 * Ô chọn dạng radio hoặc checkbox.
 * @param {{type:'radio'|'checkbox',name:string,value:string,label:string,hint?:string,price?:number,checked?:boolean,onChange?:()=>void}} o
 */
export function choice({ type, name, value, label, hint, price, checked = false, onChange }) {
  const input = /** @type {HTMLInputElement} */ (h('input', { type, name, value, checked, onChange }));
  input.checked = checked;
  const mark = h('span', { class: 'choice__mark', 'aria-hidden': 'true' }, icon('check'));
  const text = h('span', { class: 'choice__text' }, label, hint ? h('small', null, hint) : null);
  const box = h('span', { class: 'choice__box' }, mark, text, price ? h('span', { class: 'choice__price' }, `+${formatVND(price)}`) : null);
  const root = h('label', { class: `choice${type === 'checkbox' ? ' choice--check' : ''}` }, input, box);
  return { root, input };
}

/**
 * Ô nhập liệu có nhãn, gợi ý và vùng báo lỗi gắn với aria-describedby.
 * @param {{name:string,label:string,optionalNote?:string,type?:string,hint?:string,autocomplete?:string,inputmode?:string,maxlength?:number,rows?:number,required?:boolean,placeholder?:string}} o
 */
export function field({ name, label, optionalNote, type = 'text', hint, autocomplete, inputmode, maxlength, rows, required = true, placeholder }) {
  const id = uid(`f-${name.replace(/\W/g, '')}`);
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const props = {
    id, name, class: 'field__input', autocomplete, inputmode, maxlength, placeholder,
    'aria-required': required ? 'true' : null,
    'aria-describedby': hint ? `${hintId} ${errId}` : errId,
  };
  const input = /** @type {HTMLInputElement|HTMLTextAreaElement} */ (rows ? h('textarea', { ...props, rows }) : h('input', { ...props, type }));
  const error = h('p', { class: 'field__error', id: errId, hidden: true });
  const root = h('div', { class: 'field' },
    h('label', { class: 'field__label', for: id }, label, optionalNote ? h('small', null, ` (${optionalNote})`) : null),
    input,
    hint ? h('p', { class: 'field__hint', id: hintId }, hint) : null,
    error);
  return {
    root, input, id,
    /** @param {string|null|undefined} message */
    setError(message) {
      error.hidden = !message;
      error.replaceChildren();
      if (message) error.append(icon('alert'), h('span', null, message));
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    },
  };
}

/** @param {HTMLElement} el @param {boolean} on */
export function setLoading(el, on) {
  el.classList.toggle('is-loading', on);
  if (on) el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
  /** @type {HTMLButtonElement} */ (el).disabled = on;
}

/** Thẻ nhỏ ("Chay", "Cay"...) cho một món. @param {import('../core/catalog.js').Product} p */
export function productTags(p) {
  const tags = [];
  if (p.vegetarian) tags.push(h('span', { class: 'tag tag--veg' }, icon('leaf'), 'Chay'));
  if (p.spicy > 0) tags.push(h('span', { class: 'tag tag--spicy' }, icon('flame'), p.spicy > 1 ? 'Rất cay' : 'Hơi cay'));
  if (p.tags?.includes('moi')) tags.push(h('span', { class: 'tag tag--new' }, 'Mới'));
  if (p.featured) tags.push(h('span', { class: 'tag tag--pick' }, 'Được chọn nhiều'));
  return tags;
}
