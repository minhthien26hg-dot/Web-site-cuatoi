// @ts-check
// Thanh toán: nhận hàng, thông tin khách, giờ nhận, thanh toán. Kiểm tra bằng đúng hàm mà máy chủ dùng,
// rồi gửi đơn; máy chủ tính lại toàn bộ giá nên giá ở trình duyệt chỉ để hiển thị.

import { h, clear, announce, append } from '../lib/dom.js';
import { formatVND, formatPhone, cleanText } from '../lib/format.js';
import { computeTotals } from '../core/pricing.js';
import { buildSlots, isOpenAt, openingOfDay } from '../core/hours.js';
import { normalizePhone, validateAddress, validateName, validateOrder, validatePhone } from '../core/validation.js';
import { makeDialog } from './dialog.js';
import { icon } from './icons.js';
import { choice, field, setLoading } from './widgets.js';
import { renderSuccess } from './checkout-success.js';
import { toast } from './toast.js';

const SAVED_KEY = 'og.customer.v1';

/**
 * @param {{
 *   catalog:import('../core/catalog.js').Catalog,
 *   cart:ReturnType<typeof import('../core/cart.js').createCart>,
 *   orders:ReturnType<typeof import('../services/orders.js').createOrderService>,
 *   store:import('../lib/storage.js').Store,
 *   onBackToCart:()=>void, onTrack:(code:string, phone:string)=>void
 * }} deps
 */
export function initCheckout({ catalog, cart, orders, store, onBackToCart, onTrack }) {
  const dlg = makeDialog({ id: 'dlg-checkout', hash: 'thanh-toan', className: 'dlg--wide', labelledBy: 'co-title' });
  const { shop, delivery } = catalog;
  /** Giữ nguyên mã yêu cầu cho tới khi đặt xong, để bấm lại sau lỗi mạng không tạo đơn thứ hai. */
  let requestId = /** @type {string|null} */ (null);
  let unsubscribe = () => {};

  function open() {
    if (cart.count() === 0) { toast('Giỏ hàng đang trống.', { type: 'error' }); return; }
    renderForm();
    dlg.open();
  }

  function renderForm() {
    unsubscribe();
    clear(dlg.surface);
    const saved = store.get(SAVED_KEY, null) ?? {};

    const head = h('div', { class: 'dlg__head' },
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onClick: () => onBackToCart() }, icon('arrow-right', 'icon icon--flip'), 'Giỏ hàng'),
      h('h2', { id: 'co-title', tabindex: '-1' }, 'Thanh toán'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Đóng', onClick: () => dlg.close() }, icon('close')));

    const errorBox = h('div', { class: 'error-summary', role: 'alert', hidden: true });
    const banner = h('div', { hidden: true });

    // 1. Nhận hàng
    let fulfillment = /** @type {'delivery'|'pickup'} */ (saved.fulfillment === 'pickup' ? 'pickup' : 'delivery');
    const fulfilRadios = [
      choice({ type: 'radio', name: 'fulfillment', value: 'delivery', label: 'Giao tận nơi', hint: `${delivery.etaMinutes[0]} đến ${delivery.etaMinutes[1]} phút`, checked: fulfillment === 'delivery', onChange: onFulfilment }),
      choice({ type: 'radio', name: 'fulfillment', value: 'pickup', label: 'Tự đến lấy', hint: 'Không phí giao, không giới hạn đơn tối thiểu', checked: fulfillment === 'pickup', onChange: onFulfilment }),
    ];
    const sec1 = h('fieldset', { class: 'co-section' }, h('legend', null, h('span', { class: 'num-badge', 'aria-hidden': 'true' }, '1'), 'Cách nhận hàng'),
      h('div', { class: 'opt-list opt-list--cols' }, ...fulfilRadios.map((r) => r.root)));

    // 2. Thông tin
    const fName = field({ name: 'name', label: 'Họ và tên', autocomplete: 'name', maxlength: 60 });
    const fPhone = field({ name: 'phone', label: 'Số điện thoại', type: 'tel', autocomplete: 'tel', inputmode: 'tel', maxlength: 16, hint: 'Dùng để cửa hàng liên hệ và để bạn tra cứu đơn.' });
    const fAddress = field({ name: 'address', label: 'Địa chỉ giao hàng', autocomplete: 'street-address', maxlength: 200, hint: 'Số nhà, tên đường, phường/quận.' });
    fName.input.value = saved.name ?? '';
    fPhone.input.value = saved.phone ?? '';
    fAddress.input.value = saved.address ?? '';
    fPhone.input.addEventListener('blur', () => {
      const p = normalizePhone(fPhone.input.value);
      if (p) fPhone.input.value = formatPhone(p);
    });
    fName.input.addEventListener('blur', () => fName.setError(fName.input.value ? validateName(fName.input.value) : null));
    fPhone.input.addEventListener('blur', () => fPhone.setError(fPhone.input.value ? validatePhone(fPhone.input.value) : null));

    const zoneId = 'co-zone';
    const zoneSelect = /** @type {HTMLSelectElement} */ (h('select', { id: zoneId, name: 'zone', 'aria-describedby': `${zoneId}-err`, onChange: refreshSummary },
      h('option', { value: '' }, 'Chọn khu vực'),
      ...delivery.zones.map((z) => h('option', { value: z.id }, `${z.label} (phí ${formatVND(z.fee)})`))));
    zoneSelect.value = delivery.zones.some((z) => z.id === saved.zoneId) ? saved.zoneId : '';
    const zoneErr = h('p', { class: 'field__error', id: `${zoneId}-err`, hidden: true });
    const zoneField = h('div', { class: 'field' }, h('label', { class: 'field__label', for: zoneId }, 'Khu vực giao hàng'),
      h('div', { class: 'select' }, zoneSelect, icon('chevron-down')), zoneErr);
    const deliveryOnly = h('div', { class: 'co-section' }, fAddress.root, zoneField);

    const honey = h('div', { class: 'field field--honey', 'aria-hidden': 'true' },
      h('label', { for: 'co-website' }, 'Để trống ô này'), h('input', { id: 'co-website', name: 'website', tabindex: '-1', autocomplete: 'off' }));
    const sec2 = h('fieldset', { class: 'co-section' }, h('legend', null, h('span', { class: 'num-badge', 'aria-hidden': 'true' }, '2'), 'Thông tin của bạn'),
      h('div', { class: 'grid-2' }, fName.root, fPhone.root), deliveryOnly, honey);

    // 3. Thời gian
    const shopOpenNow = () => {
      const now = new Date();
      const day = openingOfDay(shop, now);
      return isOpenAt(shop, now) && !!day && day.close.getTime() - now.getTime() >= 20 * 60000;
    };
    let slots = buildSlots(shop, delivery.leadMinutes);
    const slotSelect = /** @type {HTMLSelectElement} */ (h('select', { id: 'co-slot', name: 'slot', 'aria-label': 'Chọn giờ hẹn' }));
    const fillSlots = () => {
      slots = buildSlots(shop, delivery.leadMinutes);
      clear(slotSelect);
      for (const s of slots) slotSelect.append(h('option', { value: s.value }, s.label));
    };
    fillSlots();
    const asapOk = shopOpenNow();
    const asapRadio = choice({ type: 'radio', name: 'when', value: 'asap', label: 'Càng sớm càng tốt', hint: asapOk ? 'Cửa hàng đang mở cửa' : 'Cửa hàng đang đóng cửa, hãy hẹn giờ', checked: asapOk, onChange: onWhen });
    asapRadio.input.disabled = !asapOk;
    const schedRadio = choice({ type: 'radio', name: 'when', value: 'scheduled', label: 'Hẹn giờ', hint: `Cách hiện tại ít nhất ${delivery.leadMinutes} phút`, checked: !asapOk, onChange: onWhen });
    schedRadio.input.disabled = slots.length === 0;
    const slotWrap = h('div', { class: 'field' }, h('div', { class: 'select' }, slotSelect, icon('chevron-down')));
    const whenErr = h('p', { class: 'field__error', id: 'co-when-err', hidden: true });
    const sec3 = h('fieldset', { class: 'co-section', 'aria-describedby': 'co-when-err' }, h('legend', null, h('span', { class: 'num-badge', 'aria-hidden': 'true' }, '3'), 'Thời gian nhận'),
      h('div', { class: 'opt-list opt-list--cols' }, asapRadio.root, schedRadio.root), slotWrap, whenErr);

    // 4. Thanh toán
    const payRadios = [choice({ type: 'radio', name: 'payment', value: 'cod', label: 'Tiền mặt khi nhận hàng', checked: saved.payment !== 'bank' || !shop.bank, onChange: refreshSummary })];
    if (shop.bank) payRadios.push(choice({ type: 'radio', name: 'payment', value: 'bank', label: 'Chuyển khoản ngân hàng', hint: 'Thông tin tài khoản hiện sau khi đặt', checked: saved.payment === 'bank', onChange: refreshSummary }));
    const sec4 = h('fieldset', { class: 'co-section' }, h('legend', null, h('span', { class: 'num-badge', 'aria-hidden': 'true' }, '4'), 'Thanh toán'),
      h('div', { class: 'opt-list opt-list--cols' }, ...payRadios.map((r) => r.root)));

    // 5. Ghi chú, đồng ý
    const fNote = field({ name: 'note', label: 'Ghi chú cho đơn', optionalNote: 'không bắt buộc', required: false, rows: 2, maxlength: 300, hint: 'Ví dụ: dị ứng, gọi trước khi đến, để ở bảo vệ.' });
    const consent = choice({ type: 'checkbox', name: 'consent', value: 'yes', label: 'Tôi đồng ý cho cửa hàng dùng họ tên, số điện thoại và địa chỉ để xử lý đơn này.', hint: 'Xem Chính sách bảo mật ở cuối trang.' });
    const consentErr = h('p', { class: 'field__error', id: 'co-consent-err', hidden: true });
    const remember = choice({ type: 'checkbox', name: 'remember', value: 'yes', label: 'Nhớ thông tin giao hàng trên thiết bị này cho lần sau', checked: !!saved.name });
    const sec5 = h('div', { class: 'co-section' }, fNote.root, consent.root, consentErr, remember.root);

    // Tóm tắt (cột phải)
    const miniLines = h('ul', { class: 'mini-lines' });
    const sumBox = h('dl', { class: 'summary' });
    const submitBtn = /** @type {HTMLButtonElement} */ (h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit' }, 'Đặt hàng'));
    submitBtn.setAttribute('form', 'co-form');
    const aside = h('aside', { class: 'checkout__aside', 'aria-label': 'Tóm tắt đơn hàng' },
      h('h3', null, 'Đơn của bạn'), miniLines, sumBox,
      submitBtn,
      h('p', { class: 'field__hint' }, mode() === 'api' ? 'Bấm Đặt hàng là bạn gửi đơn tới cửa hàng.' : 'Chế độ thử nghiệm: đơn chỉ lưu trên thiết bị này, bạn sẽ gửi cho cửa hàng ở bước sau.'));

    const form = h('form', { class: 'checkout__form', id: 'co-form', novalidate: true }, errorBox, sec1, sec2, sec3, sec4, sec5);
    const body = h('div', { class: 'dlg__body' }, banner, h('div', { class: 'checkout' }, form, aside));
    dlg.surface.append(head, body);

    function mode() { return orders.mode; }
    function currentFulfillment() { return /** @type {'delivery'|'pickup'} */ (form.querySelector('input[name="fulfillment"]:checked') instanceof HTMLInputElement ? /** @type {HTMLInputElement} */ (form.querySelector('input[name="fulfillment"]:checked')).value : 'delivery'); }
    function radioValue(name) { return /** @type {HTMLInputElement|null} */ (form.querySelector(`input[name="${name}"]:checked`))?.value ?? ''; }

    function onFulfilment() {
      fulfillment = currentFulfillment();
      deliveryOnly.hidden = fulfillment !== 'delivery';
      refreshSummary();
    }
    function onWhen() { slotWrap.hidden = radioValue('when') !== 'scheduled'; }

    function totalsNow() {
      const state = cart.getState();
      return computeTotals(catalog, { lines: state.lines, fulfillment, zoneId: zoneSelect.value || null, promoCode: state.promoCode });
    }

    function refreshSummary() {
      const t = totalsNow();
      clear(miniLines);
      for (const l of t.lines) {
        miniLines.append(h('li', null, h('span', null, `${l.qty} × ${l.name}`, l.summary.length ? h('small', null, l.summary.join(' · ')) : null), h('span', { class: 'num' }, formatVND(l.lineTotal))));
      }
      const needZone = fulfillment === 'delivery' && !zoneSelect.value && !t.freeShip;
      clear(sumBox);
      append(sumBox, [
        h('div', { class: 'summary__row' }, h('dt', null, 'Tạm tính'), h('dd', null, formatVND(t.subtotal))),
        t.discount ? h('div', { class: 'summary__row summary__row--discount' }, h('dt', null, `Giảm giá${t.promo ? ` (${t.promo.code})` : ''}`), h('dd', null, `-${formatVND(t.discount)}`)) : null,
        fulfillment === 'delivery'
          ? h('div', { class: 'summary__row' }, h('dt', null, 'Phí giao hàng'), h('dd', null, t.freeShip ? 'Miễn phí' : needZone ? 'Chọn khu vực' : formatVND(t.deliveryFee)))
          : null,
        h('div', { class: 'summary__row summary__row--total' }, h('dt', null, needZone ? 'Tổng (từ)' : 'Tổng cộng'), h('dd', null, formatVND(t.total)))]);
      if (t.promoError) {
        banner.hidden = false;
        clear(banner);
        banner.append(h('div', { class: 'notice notice--error' }, icon('alert'), h('span', null, `${t.promoError} Hãy quay lại giỏ hàng để đổi mã.`)));
      } else if (!banner.dataset.sticky) banner.hidden = true;
    }
    unsubscribe = cart.subscribe(() => { if (dlg.isOpen && !dlg.el.querySelector('.success')) { if (cart.count() === 0) dlg.close(); else refreshSummary(); } });

    const clearErrors = () => {
      errorBox.hidden = true; clear(errorBox);
      for (const f of [fName, fPhone, fAddress, fNote]) f.setError(null);
      zoneErr.hidden = true; zoneSelect.removeAttribute('aria-invalid');
      whenErr.hidden = true; consentErr.hidden = true;
    };

    /** @param {Record<string,string>} errors */
    function showErrors(errors) {
      clearErrors();
      const place = (el, msg) => { el.hidden = false; clear(el); el.append(icon('alert'), h('span', null, msg)); };
      /** @type {HTMLElement[]} */ const order = [];
      const map = {
        'customer.name': [fName, () => fName.input], 'customer.phone': [fPhone, () => fPhone.input], 'customer.address': [fAddress, () => fAddress.input], note: [fNote, () => fNote.input],
      };
      const general = [];
      for (const [key, msg] of Object.entries(errors)) {
        if (map[key]) { map[key][0].setError(msg); order.push(map[key][1]()); }
        else if (key === 'zoneId') { place(zoneErr, msg); zoneSelect.setAttribute('aria-invalid', 'true'); order.push(zoneSelect); }
        else if (key === 'schedule') { place(whenErr, msg); order.push(/** @type {HTMLElement} */ (form.querySelector('input[name="when"]:not(:disabled)') ?? sec3)); fillSlots(); }
        else if (key === 'consent') { place(consentErr, msg); order.push(consent.input); }
        general.push(msg);
      }
      errorBox.hidden = false;
      errorBox.append(h('p', null, 'Đơn chưa gửi được, vui lòng kiểm tra:'), h('ul', null, ...[...new Set(general)].map((m) => h('li', null, m))));
      // Đưa người dùng tới ô lỗi đầu tiên theo thứ tự trên trang
      const first = order.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
      (first ?? errorBox).scrollIntoView({ block: 'center', behavior: 'smooth' });
      /** @type {HTMLElement|undefined} */ (first)?.focus({ preventScroll: true });
      announce('Đơn chưa gửi được, vui lòng kiểm tra các ô báo lỗi.');
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitBtn.disabled) return;
      const honeypot = /** @type {HTMLInputElement} */ (honey.querySelector('input')).value;
      const t = totalsNow();
      const state = cart.getState();
      requestId ??= crypto.randomUUID();
      const when = radioValue('when');
      const input = {
        items: state.lines.map((l) => ({ productId: l.productId, qty: l.qty, options: l.options, note: l.note })),
        fulfillment, zoneId: fulfillment === 'delivery' ? zoneSelect.value || null : null,
        customer: { name: fName.input.value, phone: fPhone.input.value, address: fulfillment === 'delivery' ? fAddress.input.value : '' },
        schedule: when === 'scheduled' ? { mode: 'scheduled', at: slotSelect.value } : { mode: 'asap' },
        payment: radioValue('payment') || 'cod', promoCode: state.promoCode, note: cleanText(fNote.input.value),
        consent: consent.input.checked, requestId, expectedTotal: t.total, website: honeypot,
      };
      if (!when) { showErrors({ schedule: 'Hãy chọn thời gian nhận hàng.' }); return; }
      const checked = validateOrder(catalog, input);
      if (!checked.ok) { showErrors(checked.errors); return; }
      clearErrors();
      setLoading(submitBtn, true);
      submitBtn.textContent = 'Đang gửi đơn...';
      try {
        const { order, delivered } = await orders.submit(input);
        if (remember.input.checked) store.set(SAVED_KEY, { name: fName.input.value, phone: fPhone.input.value, address: fAddress.input.value, zoneId: zoneSelect.value, fulfillment, payment: input.payment });
        else store.remove(SAVED_KEY);
        requestId = null;
        unsubscribe(); // trước khi xóa giỏ, kẻo bộ lắng nghe giỏ trống sẽ đóng hộp thoại
        cart.clear();
        renderSuccess({
          container: body, order, delivered, catalog,
          onTrack: (code, phone) => onTrack(code, phone), onDone: () => dlg.close(),
        });
        body.scrollTop = 0;
        head.querySelector('.btn')?.setAttribute('hidden', ''); // sau khi đặt xong không còn "quay lại giỏ hàng"
      } catch (err) {
        setLoading(submitBtn, false);
        submitBtn.textContent = 'Đặt hàng';
        handleError(/** @type {any} */ (err));
      }
    });

    /** @param {any} err */
    function handleError(err) {
      if (err?.code === 'VALIDATION' || err?.code === 'RATE_LIMITED') {
        if (err.fields) { showErrors(err.fields); return; }
      }
      if (err?.code === 'PRICE_CHANGED') {
        banner.hidden = false; banner.dataset.sticky = '1';
        clear(banner);
        banner.append(h('div', { class: 'notice notice--warning' }, icon('alert'), h('div', null,
          h('b', null, 'Giá hoặc phí giao đã thay đổi. '),
          `Tổng mới theo cửa hàng là ${formatVND(err.totals?.total ?? 0)}. Hãy tải lại trang để xem giá mới (giỏ hàng được giữ nguyên) rồi đặt lại. `,
          h('button', { class: 'link-btn', type: 'button', onClick: () => location.reload() }, 'Tải lại trang'))));
        body.scrollTop = 0;
        return;
      }
      // Lỗi mạng: giữ nguyên requestId để bấm thử lại không tạo đơn trùng. Máy chủ từ chối hẳn thì tạo mã mới.
      if (err?.status && err.status < 500) requestId = null;
      clearErrors();
      errorBox.hidden = false;
      errorBox.append(h('p', null, err?.message ?? 'Có lỗi xảy ra, vui lòng thử lại.'));
      errorBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    deliveryOnly.hidden = fulfillment !== 'delivery';
    onWhen();
    refreshSummary();
  }

  return { open };
}
