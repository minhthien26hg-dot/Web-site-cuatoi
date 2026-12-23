// @ts-check
// Truy vấn và kiểm tra dữ liệu thực đơn (data/store.json). Không phụ thuộc DOM.

/**
 * @typedef {{id:string,label:string,price?:number}} Choice
 * @typedef {{label:string,hint?:string,type:'single'|'multiple',required?:boolean,default?:string,choices:Choice[]}} OptionGroup
 * @typedef {{id:string,category:string,name:string,price:number,description:string,ingredients:string[],tags:string[],spicy:number,vegetarian:boolean,featured:boolean,options?:string[],optionOverrides?:Record<string,string[]>,available?:boolean,art:any}} Product
 * @typedef {{code:string,type:'percent'|'fixed'|'freeship',value?:number,maxDiscount?:number,minSubtotal?:number,label:string}} Promo
 * @typedef {{id:string,label:string,fee:number}} Zone
 * @typedef {{
 *   version:number,
 *   shop:{isSample?:boolean,name:string,tagline:string,codePrefix:string,phone:string,zalo?:string,email?:string,address:string,timezone:string,hours:Record<string,[string,string]|null>,social:Record<string,string>,bank:null|{bankName:string,accountNumber:string,accountName:string}},
 *   delivery:{etaMinutes:[number,number],leadMinutes:number,minOrder:number,freeOver:number,maxQtyPerLine:number,maxItems:number,zones:Zone[]},
 *   promos:Promo[],
 *   categories:{id:string,label:string}[],
 *   optionGroups:Record<string,OptionGroup>,
 *   products:Product[]
 * }} Catalog
 */

/** @type {WeakMap<Catalog, Map<string, Product>>} */
const productIndex = new WeakMap();

/**
 * @param {Catalog} catalog
 * @param {string} id
 * @returns {Product|undefined}
 */
export function getProduct(catalog, id) {
  let idx = productIndex.get(catalog);
  if (!idx) {
    idx = new Map(catalog.products.map((p) => [p.id, p]));
    productIndex.set(catalog, idx);
  }
  const product = idx.get(id);
  return product && product.available !== false ? product : undefined;
}

/**
 * Các lựa chọn khả dụng của một nhóm tùy chọn cho một món (áp dụng optionOverrides).
 * @param {Catalog} catalog
 * @param {Product} product
 * @param {string} groupId
 * @returns {Choice[]}
 */
export function choicesFor(catalog, product, groupId) {
  const group = catalog.optionGroups[groupId];
  if (!group) return [];
  const allowed = product.optionOverrides?.[groupId];
  return allowed ? group.choices.filter((c) => allowed.includes(c.id)) : group.choices;
}

/**
 * Kiểm tra cấu trúc dữ liệu để báo lỗi dễ hiểu khi chủ quán sửa file JSON sai.
 * @param {any} c
 * @returns {string[]} danh sách lỗi (rỗng nghĩa là hợp lệ)
 */
export function validateCatalog(c) {
  /** @type {string[]} */
  const problems = [];
  const isInt = (n) => Number.isInteger(n) && n >= 0;
  if (!c || typeof c !== 'object') return ['Dữ liệu cửa hàng không phải là một đối tượng JSON.'];
  if (!c.shop || typeof c.shop.name !== 'string') problems.push('Thiếu shop.name.');
  for (const key of ['timezone', 'phone', 'address', 'codePrefix']) {
    if (c.shop && typeof c.shop[key] !== 'string') problems.push(`Thiếu shop.${key}.`);
  }
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  for (const d of days) {
    const h = c.shop?.hours?.[d];
    if (h === undefined) problems.push(`Thiếu giờ mở cửa shop.hours.${d} (dùng null nếu nghỉ).`);
    else if (h !== null && !(Array.isArray(h) && /^\d{2}:\d{2}$/.test(h[0]) && /^\d{2}:\d{2}$/.test(h[1]) && h[0] < h[1])) {
      problems.push(`shop.hours.${d} phải có dạng ["06:00","21:30"] hoặc null.`);
    }
  }
  const d = c.delivery;
  if (!d) problems.push('Thiếu mục delivery.');
  else {
    for (const key of ['leadMinutes', 'minOrder', 'freeOver', 'maxQtyPerLine', 'maxItems']) {
      if (!isInt(d[key])) problems.push(`delivery.${key} phải là số nguyên không âm.`);
    }
    if (!Array.isArray(d.zones) || d.zones.length === 0) problems.push('delivery.zones cần ít nhất một khu vực.');
    else for (const z of d.zones) if (!z.id || !isInt(z.fee)) problems.push(`Khu vực giao "${z.id}" không hợp lệ.`);
  }
  const catIds = new Set((c.categories ?? []).map((x) => x.id));
  const groups = c.optionGroups ?? {};
  for (const [gid, g] of Object.entries(groups)) {
    const ids = new Set();
    for (const ch of g.choices ?? []) {
      if (ids.has(ch.id)) problems.push(`Nhóm "${gid}" có lựa chọn trùng id "${ch.id}".`);
      ids.add(ch.id);
      if (!isInt(ch.price ?? 0)) problems.push(`Lựa chọn "${gid}.${ch.id}" có giá không hợp lệ.`);
    }
    if (g.required && g.type === 'single' && !ids.has(g.default)) problems.push(`Nhóm "${gid}" thiếu default hợp lệ.`);
  }
  const seen = new Set();
  if (!Array.isArray(c.products) || c.products.length === 0) problems.push('Chưa có món nào trong products.');
  for (const p of c.products ?? []) {
    if (!/^[a-z0-9-]+$/.test(p.id ?? '')) problems.push(`Món có id không hợp lệ: "${p.id}" (chỉ dùng a-z, 0-9, dấu gạch ngang).`);
    if (seen.has(p.id)) problems.push(`Trùng id món: "${p.id}".`);
    seen.add(p.id);
    if (!isInt(p.price)) problems.push(`Món "${p.id}" có giá không hợp lệ (phải là số nguyên VND).`);
    if (!catIds.has(p.category)) problems.push(`Món "${p.id}" thuộc nhóm không tồn tại: "${p.category}".`);
    for (const gid of p.options ?? []) {
      if (!groups[gid]) problems.push(`Món "${p.id}" dùng nhóm tùy chọn không tồn tại: "${gid}".`);
    }
  }
  const codes = new Set();
  for (const pr of c.promos ?? []) {
    if (!/^[A-Z0-9]{3,20}$/.test(pr.code ?? '')) problems.push(`Mã giảm giá "${pr.code}" phải viết hoa, 3 đến 20 ký tự chữ hoặc số.`);
    if (codes.has(pr.code)) problems.push(`Trùng mã giảm giá: "${pr.code}".`);
    codes.add(pr.code);
    if (!['percent', 'fixed', 'freeship'].includes(pr.type)) problems.push(`Mã "${pr.code}" có loại không hợp lệ.`);
  }
  return problems;
}
