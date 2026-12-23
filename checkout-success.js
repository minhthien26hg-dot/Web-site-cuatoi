// @ts-check
// Màn hình sau khi đặt hàng. Nói rõ đơn đã tới cửa hàng hay mới chỉ lưu trên thiết bị (chế độ thử nghiệm).

import { h, clear, copyText } from '../lib/dom.js';
import { formatVND, formatPhone } from '../lib/format.js';
import { formatClock, formatDayLabel } from '../core/hours.js';
import { orderToText } from '../core/order-text.js';
import { icon } from './icons.js';
import { toast } from './toast.js';

const digits = (s) => String(s ?? '').replace(/\D/g, '');

/**
 * @param {{
 *   container:HTMLElement, order:any, delivered:boolean, catalog:import('../core/catalog.js').Catalog,
 *   onTrack:(code:string, phone:string)=>void, onDone:()=>void
 * }} o
 */
export function renderSuccess({ container, order, delivered, catalog, onTrack, onDone }) {
  const { shop, delivery } = catalog;
  const text = orderToText(order, catalog);
  const phoneDigits = digits(shop.phone);
  const when = order.schedule?.mode === 'scheduled'
    ? `Giờ hẹn: ${formatDayLabel(new Date(order.schedule.at), shop.timezone)} lúc ${formatClock(new Date(order.schedule.at), shop.timezone)}.`
    : order.fulfillment === 'delivery'
      ? `Dự kiến giao sau ${delivery.etaMinutes[0]} đến ${delivery.etaMinutes[1]} phút.`
      : 'Bánh sẽ sẵn sàng sau khoảng 10 đến 15 phút.';

  const copyCode = h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onClick: async () => {
    toast((await copyText(order.code)) ? 'Đã sao chép mã đơn' : 'Không sao chép được, hãy chọn và chép mã thủ công.', { type: 'info' });
  } }, icon('copy'), 'Sao chép mã');

  const bank = order.payment === 'bank' && shop.bank
    ? h('div', { class: 'bank-box' },
      h('b', null, 'Chuyển khoản'),
      h('span', null, `Ngân hàng: ${shop.bank.bankName}`),
      h('span', null, `Số tài khoản: ${shop.bank.accountNumber}`),
      h('span', null, `Chủ tài khoản: ${shop.bank.accountName}`),
      h('span', null, `Số tiền: ${formatVND(order.totals.total)}`),
      h('span', null, `Nội dung: ${order.code}`))
    : null;

  const children = [
    h('div', { class: 'success__tick', 'aria-hidden': 'true' }, icon('check')),
    h('h2', { id: 'co-title', tabindex: '-1' }, delivered ? 'Đã gửi đơn tới cửa hàng' : 'Đơn đã được ghi trên thiết bị này'),
    h('div', { class: 'order-code', 'aria-label': `Mã đơn ${order.code.split('').join(' ')}` }, order.code),
  ];

  if (delivered) {
    children.push(
      h('p', { class: 'success__text' }, `${when} Tổng thanh toán ${formatVND(order.totals.total)}${order.payment === 'bank' ? ' bằng chuyển khoản.' : ', trả tiền mặt khi nhận.'}`),
      bank,
      h('p', { class: 'success__text' }, 'Hãy lưu mã đơn. Bạn cần mã đơn và số điện thoại để tra cứu trạng thái.'),
      h('div', { class: 'success__actions' }, copyCode,
        h('button', { class: 'btn btn--primary', type: 'button', onClick: () => onTrack(order.code, order.customer.phone) }, icon('receipt'), 'Theo dõi đơn'),
        h('button', { class: 'btn btn--ghost', type: 'button', onClick: onDone }, 'Đóng')));
  } else {
    const smsHref = `sms:${phoneDigits}?&body=${encodeURIComponent(text)}`;
    const zaloHref = `https://zalo.me/${phoneDigits}`;
    const textarea = /** @type {HTMLTextAreaElement} */ (h('textarea', { class: 'order-text', readonly: true, rows: 8, 'aria-label': 'Nội dung đơn hàng để gửi cho cửa hàng' }));
    textarea.value = text;
    children.push(
      h('div', { class: 'notice notice--warning' }, icon('alert'), h('div', null,
        h('b', null, 'Đơn CHƯA được gửi tới cửa hàng. '),
        'Bản website này đang chạy ở chế độ thử nghiệm, chưa có máy chủ nhận đơn. Để cửa hàng nhận được đơn, hãy gửi nội dung bên dưới qua Zalo, tin nhắn hoặc gọi điện.')),
      textarea,
      h('div', { class: 'success__actions' },
        h('button', { class: 'btn btn--primary', type: 'button', onClick: async () => {
          toast((await copyText(text)) ? 'Đã sao chép nội dung đơn' : 'Không sao chép được, hãy chọn nội dung và chép thủ công.');
        } }, icon('copy'), 'Sao chép nội dung đơn'),
        h('a', { class: 'btn btn--secondary', href: zaloHref, target: '_blank', rel: 'noopener' }, icon('chat'), 'Mở Zalo cửa hàng'),
        h('a', { class: 'btn btn--secondary', href: smsHref }, icon('mail'), 'Soạn tin nhắn'),
        h('a', { class: 'btn btn--secondary', href: `tel:${phoneDigits}` }, icon('phone'), `Gọi ${formatPhone(shop.phone)}`)),
      h('p', { class: 'success__text' }, `Số cửa hàng: ${formatPhone(shop.phone)}. Mã ${order.code} chỉ có ý nghĩa trên thiết bị này.`),
      h('div', { class: 'success__actions' }, copyCode, h('button', { class: 'btn btn--ghost', type: 'button', onClick: onDone }, 'Đóng')));
  }

  clear(container);
  container.append(h('div', { class: 'success' }, ...children));
  /** @type {HTMLElement|null} */ (container.querySelector('#co-title'))?.focus();
}
