// @ts-check
// Giỏ hàng dạng ngăn kéo: đổi số lượng, xóa có hoàn tác, mã giảm giá, thanh tiến độ miễn phí giao hàng.

import { h, clear, announce } from '../lib/dom.js';
import { formatVND } from '../lib/format.js';
import { computeTotals, priceLine } from '../core/pricing.js';
import { makeDialog } from './dialog.js';
import { icon } from './icons.js';
import { productArtHtml } from './art.js';
import { qtyControl, field } from './widgets.js';
import { getProduct } from '../core/catalog.js';
import { toast } from './toast.js';

/**
 * @param {{catalog:import('../core/catalog.js').Catalog, cart:ReturnType<typeof import('../core/cart.js').createCart>, onCheckout:()=>void, onBrowse:()=>void}} deps
 */
export function initCartDrawer({ catalog, cart, onCheckout, onBrowse }) {
  const dlg = makeDialog({ id: 'dlg-cart', hash: 'gio-hang', className: 'dlg--drawer', labelledBy: 'cart-title' });
  const maxQty = catalog.delivery.maxQtyPerLine;
  let promoMessage = /** @type {{ok:boolean,text:string}|null} */ (null);

  function render() {
    const focusKey = /** @type {HTMLElement|null} */ (dlg.el.querySelector(':focus'))?.dataset.fk;
    const state = cart.getState();
    clear(dlg.surface);

    const head = h('div', { class: 'dlg__head' },
      h('h2', { id: 'cart-title' }, 'Giỏ hàng'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Đóng giỏ hàng', onClick: () => dlg.close(), dataset: { fk: 'close' } }, icon('close')));

    if (state.lines.length === 0) {
      dlg.surface.append(head, h('div', { class: 'dlg__body' },
        h('div', { class: 'cart-empty' }, icon('bag'),
          h('h3', null, 'Giỏ hàng đang trống'),
          h('p', null, 'Chọn vài ổ bánh mì giòn rụm để bắt đầu nhé.'),
          h('button', { class: 'btn btn--primary', type: 'button', onClick: () => { dlg.close(); onBrowse(); } }, 'Xem thực đơn', icon('arrow-right')))));
      return;
    }

    const lines = state.lines.map((l) => ({ l, p: priceLine(catalog, l), product: getProduct(catalog, l.productId) }));
    const totals = computeTotals(catalog, { lines: state.lines, fulfillment: 'delivery', promoCode: state.promoCode });
    const list = h('ul', { class: 'cart-list' });
    for (const { l, p, product } of lines) {
      if (!p.ok || !product) continue;
      const thumb = h('div', { class: 'cart-line__thumb' });
      thumb.innerHTML = productArtHtml(product); // chuỗi tự dựng từ dữ liệu đã kiểm tra
      const detail = [...p.summary, ...(p.note ? [`Ghi chú: ${p.note}`] : [])].join(' · ');
      const q = qtyControl({ value: l.qty, max: maxQty, label: p.name, onChange: (v) => cart.setQty(l.key, v) });
      q.root.querySelectorAll('button').forEach((b, i) => { b.dataset.fk = `${i ? 'inc' : 'dec'}:${l.key}`; });
      const remove = h('button', {
        class: 'icon-btn cart-line__remove', type: 'button', 'aria-label': `Xóa ${p.name} khỏi giỏ`, dataset: { fk: `rm:${l.key}` },
        onClick: () => {
          const r = cart.remove(l.key);
          announce(`Đã xóa ${p.name}`);
          if (r) toast(`Đã xóa ${p.name}`, { action: { label: 'Hoàn tác', onClick: () => cart.restore(r.line, r.index) } });
        },
      }, icon('trash'));
      list.append(h('li', { class: 'cart-line' }, thumb,
        h('div', null,
          h('div', { class: 'cart-line__name' }, p.name),
          detail ? h('div', { class: 'cart-line__opts' }, detail) : null,
          h('div', { class: 'cart-line__bottom' }, q.root,
            h('span', { class: 'cart-line__price' }, formatVND(p.lineTotal)), remove))));
    }

    // Tiến độ miễn phí giao hàng
    const free = h('div', { class: 'freeship' });
    const bar = h('div', { class: 'freeship__bar', 'aria-hidden': 'true' }, h('span'));
    const pct = Math.min(100, Math.round((totals.subtotal / catalog.delivery.freeOver) * 100));
    /** @type {HTMLElement} */ (bar.firstElementChild).style.width = `${pct}%`;
    free.append(
      h('span', null, totals.freeShip || totals.subtotal >= catalog.delivery.freeOver
        ? 'Đơn giao tận nơi của bạn được miễn phí giao hàng.'
        : `Mua thêm ${formatVND(totals.freeShipRemaining)} để được miễn phí giao hàng.`), bar);

    // Mã giảm giá
    const promoField = field({ name: 'promo', label: 'Mã giảm giá', optionalNote: 'không bắt buộc', required: false, autocomplete: 'off', maxlength: 20 });
    promoField.input.value = '';
    const applyBtn = h('button', { class: 'btn btn--secondary', type: 'submit' }, 'Áp dụng');
    const promoForm = h('form', { class: 'promo', novalidate: true });
    const applied = state.promoCode;
    if (applied) {
      const ok = !totals.promoError;
      promoForm.append(h('p', { class: `promo__msg ${ok ? 'promo__msg--ok' : 'promo__msg--bad'}`, role: 'status' },
        ok ? `Đã áp dụng mã ${applied}: ${totals.promo?.label ?? ''}` : totals.promoError),
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onClick: () => { promoMessage = null; cart.setPromo(null); }, dataset: { fk: 'promo-remove' } }, 'Bỏ mã'));
    } else {
      promoField.root.querySelector('label')?.setAttribute('class', 'field__label');
      promoForm.append(h('div', { class: 'promo__row' }, h('div', null, promoField.root), applyBtn),
        ...(promoMessage ? [h('p', { class: `promo__msg ${promoMessage.ok ? 'promo__msg--ok' : 'promo__msg--bad'}`, role: 'status' }, promoMessage.text)] : []),
        h('div', { class: 'promo__codes', role: 'group', 'aria-label': 'Mã đang có' },
          ...catalog.promos.map((p) => h('button', {
            class: 'chip', type: 'button', title: p.label,
            onClick: () => { promoField.input.value = p.code; apply(promoField.input.value); },
          }, p.code))));
      promoForm.addEventListener('submit', (e) => { e.preventDefault(); apply(promoField.input.value); });
    }
    function apply(raw) {
      const code = raw.trim().toUpperCase();
      if (!code) { promoMessage = { ok: false, text: 'Hãy nhập mã giảm giá.' }; render(); return; }
      const t = computeTotals(catalog, { lines: state.lines, fulfillment: 'delivery', promoCode: code });
      if (t.promoError) { promoMessage = { ok: false, text: t.promoError }; render(); return; }
      promoMessage = null;
      cart.setPromo(code);
      toast(`Đã áp dụng mã ${code}`);
    }

    const summary = h('dl', { class: 'summary' },
      h('div', { class: 'summary__row' }, h('dt', null, `Tạm tính (${totals.itemCount} món)`), h('dd', null, formatVND(totals.subtotal))),
      totals.discount ? h('div', { class: 'summary__row summary__row--discount' }, h('dt', null, 'Giảm giá'), h('dd', null, `-${formatVND(totals.discount)}`)) : null,
      h('div', { class: 'summary__row' }, h('dt', null, 'Phí giao hàng'), h('dd', null, 'Tính khi thanh toán')),
      h('div', { class: 'summary__row summary__row--total' }, h('dt', null, 'Cộng (chưa gồm phí giao)'), h('dd', null, formatVND(totals.subtotal - totals.discount))));

    const clearBtn = h('button', {
      class: 'btn btn--ghost btn--sm', type: 'button', dataset: { fk: 'clear' },
      onClick: () => {
        const saved = cart.getState();
        cart.clear();
        toast('Đã xóa toàn bộ giỏ hàng', { action: { label: 'Hoàn tác', onClick: () => { saved.lines.forEach((ln, i) => cart.restore(ln, i)); if (saved.promoCode) cart.setPromo(saved.promoCode); } } });
      },
    }, icon('trash'), 'Xóa tất cả');

    const needMin = totals.subtotal < catalog.delivery.minOrder;
    const foot = h('div', { class: 'dlg__foot' },
      needMin ? h('p', { class: 'field__hint' }, `Giao tận nơi từ ${formatVND(catalog.delivery.minOrder)}. Tự đến lấy thì không giới hạn.`) : null,
      h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'button', onClick: () => onCheckout(), dataset: { fk: 'checkout' } }, 'Thanh toán', icon('arrow-right')));

    dlg.surface.append(head, h('div', { class: 'dlg__body' }, free, list, promoForm, h('div', null, clearBtn), h('hr'), summary), foot);

    if (focusKey) {
      const target = /** @type {HTMLElement|null} */ (dlg.el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`));
      if (target && !(/** @type {HTMLButtonElement} */ (target)).disabled) target.focus({ preventScroll: true });
      else if (focusKey !== 'close') /** @type {HTMLElement|null} */ (dlg.el.querySelector('[data-fk="checkout"], [data-fk="close"]'))?.focus({ preventScroll: true });
    }
  }

  cart.subscribe(() => { if (dlg.isOpen) render(); });

  return { open: () => { promoMessage = null; render(); dlg.open(); }, close: () => dlg.close(), isOpen: () => dlg.isOpen };
}
