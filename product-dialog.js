// @ts-check
// Hộp chọn món: tùy chọn bắt buộc/không bắt buộc, ghi chú, số lượng; giá cập nhật ngay khi chọn.

import { h, clear, announce } from '../lib/dom.js';
import { formatVND } from '../lib/format.js';
import { choicesFor, getProduct } from '../core/catalog.js';
import { resolveSelection } from '../core/pricing.js';
import { makeDialog } from './dialog.js';
import { icon } from './icons.js';
import { productArtHtml } from './art.js';
import { choice, qtyControl, productTags } from './widgets.js';
import { toast } from './toast.js';

/**
 * @param {{catalog:import('../core/catalog.js').Catalog, cart:ReturnType<typeof import('../core/cart.js').createCart>}} deps
 */
export function initProductDialog({ catalog, cart }) {
  const dlg = makeDialog({ id: 'dlg-product', hash: 'mon', labelledBy: 'pd-title' });
  const maxQty = catalog.delivery.maxQtyPerLine;

  /** @param {string} productId */
  function open(productId) {
    const product = getProduct(catalog, productId);
    if (!product) {
      toast('Món này hiện không còn trong thực đơn.', { type: 'error' });
      return;
    }
    clear(dlg.surface);

    const art = h('div', { class: 'pd__art' });
    art.innerHTML = productArtHtml(product); // chuỗi tự dựng từ dữ liệu đã kiểm tra
    const closeBtn = h('button', { class: 'icon-btn pd__close', type: 'button', 'aria-label': 'Đóng', onClick: () => dlg.close() }, icon('close'));
    art.prepend(closeBtn);

    const errorBox = h('div', { class: 'error-summary', role: 'alert', hidden: true });
    /** @type {Map<string, HTMLElement>} */
    const groupEls = new Map();

    const groups = (product.options ?? []).map((gid) => {
      const group = catalog.optionGroups[gid];
      const choices = choicesFor(catalog, product, gid);
      const single = group.type === 'single';
      const list = h('div', { class: `opt-list${choices.length > 4 ? ' opt-list--cols' : ''}` });
      for (const c of choices) {
        const { root } = choice({
          type: single ? 'radio' : 'checkbox', name: `opt-${gid}`, value: c.id, label: c.label, price: c.price,
          checked: single && group.default === c.id, onChange: refresh,
        });
        list.append(root);
      }
      const legend = h('legend', null, group.label,
        h('small', null, group.required ? 'Bắt buộc' : 'Không bắt buộc', group.hint ? ` · ${group.hint}` : ''));
      const fs = h('fieldset', { class: 'opt-group' }, legend, list);
      groupEls.set(gid, fs);
      return fs;
    });

    const note = /** @type {HTMLInputElement} */ (h('input', { class: 'field__input', id: 'pd-note', maxlength: 80, placeholder: 'Ví dụ: ít bơ, cắt đôi ổ bánh', autocomplete: 'off' }));
    const noteField = h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'pd-note' }, 'Ghi chú cho món ', h('small', null, '(không bắt buộc)')), note);

    const price = h('span', { class: 'num' }, formatVND(product.price));
    const addBtn = /** @type {HTMLButtonElement} */ (h('button', { class: 'btn btn--primary btn--lg', type: 'submit' }, 'Thêm vào giỏ · ', price));
    const qty = qtyControl({ value: 1, max: maxQty, label: product.name, onChange: refresh });

    const form = h('form', { class: 'pd__body', novalidate: true },
      h('div', null,
        h('div', { class: 'pd__title-row' }, h('h2', { id: 'pd-title' }, product.name), h('span', { class: 'pd__price' }, formatVND(product.price))),
        h('p', { class: 'pd__desc' }, product.description),
        h('div', { class: 'pd__ingredients' }, ...productTags(product),
          ...product.ingredients.map((i) => h('span', { class: 'tag' }, i)))),
      errorBox, ...groups, noteField);

    /** @returns {Record<string,string[]>} */
    function selection() {
      /** @type {Record<string,string[]>} */
      const out = {};
      for (const [gid, fs] of groupEls) {
        out[gid] = [...fs.querySelectorAll('input:checked')].map((i) => /** @type {HTMLInputElement} */ (i).value);
      }
      return out;
    }

    function refresh() {
      const sel = resolveSelection(catalog, product, selection());
      const unit = product.price + (sel.ok ? sel.extra : extraOnly(selection()));
      price.textContent = formatVND(unit * qty.value);
    }
    /** Phụ thu tạm tính khi lựa chọn chưa hợp lệ (ví dụ chưa chọn mức cay). */
    function extraOnly(sel) {
      let extra = 0;
      for (const [gid, ids] of Object.entries(sel)) {
        for (const c of choicesFor(catalog, product, gid)) if (/** @type {string[]} */ (ids).includes(c.id)) extra += c.price ?? 0;
      }
      return extra;
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const sel = resolveSelection(catalog, product, selection());
      if (!sel.ok) {
        const msgs = Object.entries(sel.errors);
        errorBox.hidden = false;
        clear(errorBox);
        errorBox.append(h('p', null, 'Vui lòng kiểm tra lại lựa chọn:'), h('ul', null, ...msgs.map(([, m]) => h('li', null, m))));
        const first = groupEls.get(msgs[0][0]);
        first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        first?.querySelector('input')?.focus({ preventScroll: true });
        return;
      }
      cart.add({ productId: product.id, qty: qty.value, options: sel.options, note: note.value });
      announce(`Đã thêm ${qty.value} ${product.name} vào giỏ hàng`);
      toast(`Đã thêm ${qty.value} × ${product.name} vào giỏ`);
      dlg.close();
    });

    const foot = h('div', { class: 'dlg__foot pd__foot' }, qty.root, addBtn);
    // Nút Thêm nằm ngoài <form> nên gắn lại bằng thuộc tính form
    const formId = 'pd-form';
    form.id = formId;
    addBtn.setAttribute('form', formId);

    const scroller = h('div', { class: 'dlg__body' }, form);
    dlg.surface.append(art, scroller, foot);
    refresh();
    dlg.open();
  }

  return { open, quickAdd: (/** @type {string} */ id) => {
    const p = getProduct(catalog, id);
    if (!p) return;
    cart.add({ productId: id, qty: 1 });
    toast(`Đã thêm 1 × ${p.name} vào giỏ`);
  } };
}
