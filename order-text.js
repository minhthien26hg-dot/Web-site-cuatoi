// @ts-check
// Soạn nội dung đơn hàng dạng văn bản để sao chép, gửi Zalo hoặc SMS khi chưa có máy chủ nhận đơn.

import { formatVND, formatPhone } from '../lib/format.js';
import { formatClock, formatDayLabel } from './hours.js';

/**
 * @param {any} order  đơn đã lưu (có code, lines, customer, totals, fulfillment, schedule, payment, note)
 * @param {import('./catalog.js').Catalog} catalog
 */
export function orderToText(order, catalog) {
  const tz = catalog.shop.timezone;
  const lines = [`ĐƠN HÀNG ${order.code} - ${catalog.shop.name}`];
  lines.push(`Khách: ${order.customer.name} - ${formatPhone(order.customer.phone)}`);
  if (order.fulfillment === 'delivery') {
    const zone = catalog.delivery.zones.find((z) => z.id === order.zoneId);
    lines.push(`Giao tận nơi: ${order.customer.address}${zone ? ` (${zone.label})` : ''}`);
  } else lines.push('Tự đến lấy tại cửa hàng');
  if (order.schedule.mode === 'asap') lines.push('Thời gian: càng sớm càng tốt');
  else {
    const at = new Date(order.schedule.at);
    lines.push(`Thời gian: ${formatDayLabel(at, tz)} lúc ${formatClock(at, tz)}`);
  }
  lines.push('');
  for (const l of order.lines) {
    const extra = [...l.summary, ...(l.note ? [`ghi chú: ${l.note}`] : [])];
    lines.push(`- ${l.qty} x ${l.name}${extra.length ? ` (${extra.join('; ')})` : ''}: ${formatVND(l.lineTotal)}`);
  }
  lines.push('');
  lines.push(`Tạm tính: ${formatVND(order.totals.subtotal)}`);
  if (order.totals.discount) lines.push(`Giảm giá${order.promoCode ? ` (${order.promoCode})` : ''}: -${formatVND(order.totals.discount)}`);
  lines.push(`Phí giao: ${order.totals.deliveryFee ? formatVND(order.totals.deliveryFee) : 'miễn phí'}`);
  lines.push(`TỔNG CỘNG: ${formatVND(order.totals.total)}`);
  lines.push(`Thanh toán: ${order.payment === 'bank' ? 'chuyển khoản' : 'tiền mặt khi nhận'}`);
  if (order.note) lines.push(`Ghi chú: ${order.note}`);
  return lines.join('\n');
}
