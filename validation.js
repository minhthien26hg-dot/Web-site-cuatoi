// @ts-check
// Kiểm tra dữ liệu một đơn hàng. Máy chủ chạy lại đúng hàm này nên không tin dữ liệu từ trình duyệt.

import { cleanText } from '../lib/format.js';
import { computeTotals } from './pricing.js';
import { isOpenAt, isValidSlot, openingOfDay } from './hours.js';

/**
 * @typedef {import('./catalog.js').Catalog} Catalog
 * @typedef {{
 *   items:{productId:string,qty:number,options?:Record<string,string[]|string>,note?:string}[],
 *   fulfillment:'delivery'|'pickup', zoneId?:string|null,
 *   customer:{name:string,phone:string,address?:string},
 *   schedule:{mode:'asap'}|{mode:'scheduled',at:string},
 *   payment:'cod'|'bank', promoCode?:string|null, note?:string, consent?:boolean
 * }} OrderInput
 */

/**
 * Chuẩn hóa số điện thoại di động Việt Nam về dạng 0xxxxxxxxx. Trả về null nếu không hợp lệ.
 * @param {unknown} input
 */
export function normalizePhone(input) {
  let d = String(input ?? '').replace(/[\s.\-()]/g, '');
  if (d.startsWith('+84')) d = `0${d.slice(3)}`;
  else if (d.startsWith('84') && d.length === 11) d = `0${d.slice(2)}`;
  return /^0[35789]\d{8}$/.test(d) ? d : null;
}

/** @param {unknown} v */
export function validateName(v) {
  const s = cleanText(v);
  if (s.length < 2) return 'Vui lòng nhập họ tên (ít nhất 2 ký tự).';
  if (s.length > 60) return 'Họ tên tối đa 60 ký tự.';
  if (!/^[\p{L}\p{M}][\p{L}\p{M}\s'.-]*$/u.test(s)) return 'Họ tên chỉ gồm chữ cái và khoảng trắng.';
  return null;
}

/** @param {unknown} v */
export function validatePhone(v) {
  return normalizePhone(v) ? null : 'Số điện thoại chưa đúng (ví dụ 0912 345 678).';
}

/** @param {unknown} v */
export function validateAddress(v) {
  const s = cleanText(v);
  if (s.length < 8) return 'Vui lòng nhập địa chỉ đầy đủ: số nhà, đường, phường/quận.';
  if (s.length > 200) return 'Địa chỉ tối đa 200 ký tự.';
  return null;
}

/**
 * Kiểm tra toàn bộ đơn. Trả về dữ liệu đã làm sạch và tổng tiền do chính hàm này tính.
 * @param {Catalog} catalog
 * @param {any} raw
 * @param {{now?:Date}} [opts]
 * @returns {{ok:true,value:any}|{ok:false,errors:Record<string,string>}}
 */
export function validateOrder(catalog, raw, { now = new Date() } = {}) {
  /** @type {Record<string,string>} */
  const errors = {};
  const input = raw && typeof raw === 'object' ? raw : {};
  const fulfillment = input.fulfillment === 'pickup' ? 'pickup' : input.fulfillment === 'delivery' ? 'delivery' : null;
  if (!fulfillment) errors.fulfillment = 'Hãy chọn giao tận nơi hoặc tự đến lấy.';

  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) errors.items = 'Giỏ hàng đang trống.';
  if (items.length > 40) errors.items = 'Đơn có quá nhiều dòng món, vui lòng gọi cửa hàng.';

  const zoneId = typeof input.zoneId === 'string' ? input.zoneId : null;
  if (fulfillment === 'delivery' && !catalog.delivery.zones.some((z) => z.id === zoneId)) {
    errors.zoneId = 'Vui lòng chọn khu vực giao hàng.';
  }

  const totals = computeTotals(catalog, {
    lines: items.map((i) => ({ productId: String(i?.productId ?? ''), qty: Number(i?.qty), options: i?.options, note: cleanText(i?.note).slice(0, 80) })),
    fulfillment: fulfillment ?? 'delivery',
    zoneId,
    promoCode: typeof input.promoCode === 'string' ? input.promoCode : null,
  });
  if (totals.invalid.length) errors.items = totals.invalid[0].error;
  const totalQty = totals.itemCount;
  if (totalQty > catalog.delivery.maxItems) errors.items = `Tối đa ${catalog.delivery.maxItems} món mỗi đơn. Đặt số lượng lớn vui lòng gọi cửa hàng.`;
  if (input.promoCode && totals.promoError) errors.promoCode = totals.promoError;
  if (fulfillment === 'delivery' && !totals.meetsMinOrder && !errors.items) {
    errors.minOrder = `Đơn giao tận nơi tối thiểu ${new Intl.NumberFormat('vi-VN').format(totals.minOrder)}₫.`;
  }

  const name = cleanText(input.customer?.name);
  const phone = normalizePhone(input.customer?.phone);
  const address = cleanText(input.customer?.address);
  const nameErr = validateName(name);
  if (nameErr) errors['customer.name'] = nameErr;
  if (!phone) errors['customer.phone'] = validatePhone(input.customer?.phone) ?? 'Số điện thoại chưa đúng.';
  if (fulfillment === 'delivery') {
    const addrErr = validateAddress(address);
    if (addrErr) errors['customer.address'] = addrErr;
  }

  /** @type {{mode:'asap'}|{mode:'scheduled',at:string}|null} */
  let schedule = null;
  const s = input.schedule;
  if (s?.mode === 'asap') {
    if (!isOpenAt(catalog.shop, now)) errors.schedule = 'Cửa hàng đang đóng cửa, vui lòng hẹn giờ nhận.';
    else {
      const day = openingOfDay(catalog.shop, now);
      if (day && day.close.getTime() - now.getTime() < 20 * 60000) errors.schedule = 'Sắp đến giờ đóng cửa, vui lòng hẹn giờ vào ngày khác.';
      else schedule = { mode: 'asap' };
    }
  } else if (s?.mode === 'scheduled' && typeof s.at === 'string') {
    const at = new Date(s.at);
    if (!isValidSlot(catalog.shop, at, catalog.delivery.leadMinutes, now)) errors.schedule = 'Giờ hẹn không còn hợp lệ, vui lòng chọn lại.';
    else schedule = { mode: 'scheduled', at: at.toISOString() };
  } else errors.schedule = 'Hãy chọn thời gian nhận hàng.';

  const payment = input.payment === 'bank' ? 'bank' : input.payment === 'cod' ? 'cod' : null;
  if (!payment) errors.payment = 'Hãy chọn cách thanh toán.';
  else if (payment === 'bank' && !catalog.shop.bank) errors.payment = 'Cửa hàng chưa nhận chuyển khoản.';

  const note = cleanText(input.note);
  if (note.length > 300) errors.note = 'Ghi chú tối đa 300 ký tự.';
  if (input.consent !== true) errors.consent = 'Bạn cần đồng ý cho cửa hàng dùng thông tin để xử lý đơn.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      lines: totals.lines.map((l) => ({
        productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice, lineTotal: l.lineTotal,
        options: l.options, summary: l.summary, note: l.note,
      })),
      fulfillment,
      zoneId: fulfillment === 'delivery' ? zoneId : null,
      customer: { name, phone, address: fulfillment === 'delivery' ? address : '' },
      schedule,
      payment,
      note,
      promoCode: totals.promo?.code ?? null,
      totals: {
        subtotal: totals.subtotal, discount: totals.discount, deliveryFee: totals.deliveryFee, total: totals.total, itemCount: totals.itemCount,
      },
    },
  };
}
