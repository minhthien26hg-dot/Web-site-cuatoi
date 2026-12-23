// @ts-check
// Tính giá một dòng, mã giảm giá, phí giao và tổng tiền. Dùng chung cho trình duyệt và máy chủ,
// nên máy khách và máy chủ luôn ra cùng một kết quả. Mọi số tiền là số nguyên VND.

import { getProduct, choicesFor } from './catalog.js';

/**
 * @typedef {import('./catalog.js').Catalog} Catalog
 * @typedef {{productId:string,qty:number,options?:Record<string,string[]|string>,note?:string}} LineInput
 * @typedef {{
 *   ok:true, productId:string, name:string, qty:number, unitPrice:number, lineTotal:number,
 *   options:Record<string,string[]>, summary:string[], note:string, art:any, category:string
 * }} PricedLine
 */

/**
 * Chuẩn hóa lựa chọn: mỗi nhóm là mảng id, đã sắp xếp, bỏ trùng.
 * @param {Record<string,string[]|string>|undefined} options
 * @returns {Record<string,string[]>}
 */
export function normalizeOptions(options) {
  /** @type {Record<string,string[]>} */
  const out = {};
  for (const [group, value] of Object.entries(options ?? {})) {
    const list = [...new Set(Array.isArray(value) ? value : [value])].filter((v) => typeof v === 'string' && v).sort();
    if (list.length) out[group] = list;
  }
  return out;
}

/** Khóa ổn định để gộp các dòng giống hệt nhau trong giỏ. */
export function lineKey(productId, options, note = '') {
  const opts = normalizeOptions(options);
  const parts = Object.keys(opts).sort().map((g) => `${g}=${opts[g].join('+')}`);
  return [productId, ...parts, note.trim().toLowerCase()].join('|');
}

/**
 * Kiểm tra lựa chọn của một món và tính phụ thu.
 * @param {Catalog} catalog
 * @param {import('./catalog.js').Product} product
 * @param {Record<string,string[]|string>|undefined} selection
 * @returns {{ok:true,options:Record<string,string[]>,extra:number,summary:string[]}|{ok:false,errors:Record<string,string>}}
 */
export function resolveSelection(catalog, product, selection) {
  const options = normalizeOptions(selection);
  /** @type {Record<string,string>} */
  const errors = {};
  const allowedGroups = product.options ?? [];
  for (const g of Object.keys(options)) {
    if (!allowedGroups.includes(g)) errors[g] = 'Tùy chọn này không áp dụng cho món.';
  }
  let extra = 0;
  /** @type {string[]} */
  const summary = [];
  for (const gid of allowedGroups) {
    const group = catalog.optionGroups[gid];
    const choices = choicesFor(catalog, product, gid);
    const picked = options[gid] ?? [];
    if (group.type === 'single' && picked.length > 1) errors[gid] = `Chỉ chọn một mục cho "${group.label}".`;
    if (group.required && picked.length === 0) errors[gid] = `Vui lòng chọn "${group.label}".`;
    if (picked.some((id) => !choices.some((c) => c.id === id))) errors[gid] = `Lựa chọn của "${group.label}" không hợp lệ.`;
    // Duyệt theo thứ tự trong thực đơn để phần tóm tắt luôn hiển thị nhất quán.
    for (const choice of choices) {
      if (!picked.includes(choice.id)) continue;
      extra += choice.price ?? 0;
      summary.push(choice.label);
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, options, extra, summary };
}

/**
 * @param {Catalog} catalog
 * @param {LineInput} line
 * @returns {PricedLine|{ok:false,error:string,errors?:Record<string,string>}}
 */
export function priceLine(catalog, line) {
  const product = getProduct(catalog, line.productId);
  if (!product) return { ok: false, error: 'Món này không còn trong thực đơn.' };
  const max = catalog.delivery.maxQtyPerLine;
  if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > max) {
    return { ok: false, error: `Số lượng phải từ 1 đến ${max}.` };
  }
  const sel = resolveSelection(catalog, product, line.options);
  if (!sel.ok) return { ok: false, error: 'Tùy chọn món chưa hợp lệ.', errors: sel.errors };
  const unitPrice = product.price + sel.extra;
  return {
    ok: true,
    productId: product.id,
    name: product.name,
    qty: line.qty,
    unitPrice,
    lineTotal: unitPrice * line.qty,
    options: sel.options,
    summary: sel.summary,
    note: (line.note ?? '').trim(),
    art: product.art,
    category: product.category,
  };
}

/**
 * @param {Catalog} catalog
 * @param {string|null|undefined} code
 * @param {number} subtotal
 * @param {'delivery'|'pickup'} fulfillment
 * @returns {{ok:true,promo:import('./catalog.js').Promo,discount:number,freeShip:boolean}|{ok:false,message:string}}
 */
export function applyPromo(catalog, code, subtotal, fulfillment = 'delivery') {
  const wanted = String(code ?? '').trim().toUpperCase();
  if (!wanted) return { ok: false, message: 'Hãy nhập mã giảm giá.' };
  const promo = catalog.promos.find((p) => p.code === wanted);
  if (!promo) return { ok: false, message: 'Mã giảm giá không tồn tại hoặc đã hết hạn.' };
  const min = promo.minSubtotal ?? 0;
  if (subtotal < min) {
    return { ok: false, message: `Mã ${promo.code} áp dụng cho đơn từ ${new Intl.NumberFormat('vi-VN').format(min)}₫.` };
  }
  if (promo.type === 'freeship') {
    if (fulfillment === 'pickup') return { ok: false, message: 'Mã miễn phí giao hàng chỉ dùng khi chọn giao tận nơi.' };
    return { ok: true, promo, discount: 0, freeShip: true };
  }
  let discount = promo.type === 'percent' ? Math.floor((subtotal * (promo.value ?? 0)) / 100) : (promo.value ?? 0);
  if (promo.maxDiscount) discount = Math.min(discount, promo.maxDiscount);
  discount = Math.max(0, Math.min(discount, subtotal));
  return { ok: true, promo, discount, freeShip: false };
}

/**
 * @param {Catalog} catalog
 * @param {{lines:LineInput[],fulfillment?:'delivery'|'pickup',zoneId?:string|null,promoCode?:string|null}} input
 */
export function computeTotals(catalog, { lines, fulfillment = 'delivery', zoneId = null, promoCode = null }) {
  /** @type {PricedLine[]} */
  const priced = [];
  /** @type {{index:number,error:string,errors?:Record<string,string>}[]} */
  const invalid = [];
  lines.forEach((line, index) => {
    const r = priceLine(catalog, line);
    if (r.ok) priced.push(r);
    else invalid.push({ index, error: r.error, errors: 'errors' in r ? r.errors : undefined });
  });

  const subtotal = priced.reduce((s, l) => s + l.lineTotal, 0);
  const itemCount = priced.reduce((s, l) => s + l.qty, 0);

  let discount = 0;
  let freeShipByPromo = false;
  /** @type {import('./catalog.js').Promo|null} */
  let promo = null;
  /** @type {string|null} */
  let promoError = null;
  if (promoCode) {
    const r = applyPromo(catalog, promoCode, subtotal, fulfillment);
    if (r.ok) ({ promo, discount, freeShip: freeShipByPromo } = r);
    else promoError = r.message;
  }

  const zone = catalog.delivery.zones.find((z) => z.id === zoneId) ?? null;
  const freeShipByThreshold = fulfillment === 'delivery' && subtotal >= catalog.delivery.freeOver;
  const freeShip = freeShipByPromo || freeShipByThreshold;
  const baseFee = fulfillment === 'delivery' ? (zone ? zone.fee : catalog.delivery.zones[0].fee) : 0;
  const deliveryFee = freeShip ? 0 : baseFee;

  const total = subtotal - discount + deliveryFee;
  const minOrder = fulfillment === 'delivery' ? catalog.delivery.minOrder : 0;
  return {
    lines: priced,
    invalid,
    itemCount,
    subtotal,
    discount,
    promo,
    promoError,
    deliveryFee,
    freeShip,
    freeShipRemaining: Math.max(0, catalog.delivery.freeOver - subtotal),
    total,
    minOrder,
    meetsMinOrder: subtotal >= minOrder,
  };
}
