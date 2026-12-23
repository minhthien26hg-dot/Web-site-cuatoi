// @ts-check
// Gửi và tra cứu đơn hàng. Có hai chế độ, tự nhận biết khi mở trang:
//  - "api":   có máy chủ (server/index.mjs) -> đơn thật sự được gửi tới cửa hàng và theo dõi được trạng thái.
//  - "local": chỉ có file tĩnh -> đơn chỉ lưu trên thiết bị này; khách phải gửi đơn cho cửa hàng qua Zalo, SMS hoặc điện thoại.

import { computeTotals } from '../core/pricing.js';
import { normalizePhone, validateOrder } from '../core/validation.js';

const HISTORY_KEY = 'og.orders.v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class OrderError extends Error {
  /** @param {string} code @param {string} message @param {Record<string,any>} [extra] */
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

/** Hỏi máy chủ có nhận đơn không. Trang tĩnh trả về HTML/404 nên coi là chế độ local. */
export async function detectMode() {
  try {
    const res = await fetch('api/health', { cache: 'no-store', signal: AbortSignal.timeout(2500) });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return 'local';
    const body = await res.json();
    return body?.orders === true ? 'api' : 'local';
  } catch {
    return 'local';
  }
}

function randomCode(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}-${[...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`;
}

/**
 * @param {{mode:'api'|'local',catalog:import('../core/catalog.js').Catalog,store:import('../lib/storage.js').Store}} deps
 */
export function createOrderService({ mode, catalog, store }) {
  /** @returns {any[]} */
  const history = () => store.get(HISTORY_KEY, []);
  const remember = (order) => {
    const list = history().filter((o) => o.code !== order.code);
    list.unshift(order);
    store.set(HISTORY_KEY, list.slice(0, 10));
  };

  /** Thông tin gọn lưu trên máy để tra cứu lại, không lưu địa chỉ. */
  const summarize = (o) => ({
    code: o.code, phone: o.customer?.phone ?? o.phone, createdAt: o.createdAt, total: o.totals.total, mode,
    fulfillment: o.fulfillment, status: o.status ?? 'received',
  });

  return {
    mode,
    history,

    /**
     * @param {any} input đơn đã gồm requestId và expectedTotal
     * @returns {Promise<{order:any, delivered:boolean}>}
     */
    async submit(input) {
      const checked = validateOrder(catalog, input);
      if (!checked.ok) throw new OrderError('VALIDATION', 'Thông tin đơn hàng chưa hợp lệ.', { fields: checked.errors });

      if (mode === 'local') {
        const v = checked.value;
        const order = {
          code: randomCode(catalog.shop.codePrefix),
          status: 'received',
          createdAt: new Date().toISOString(),
          statusHistory: [{ status: 'received', at: new Date().toISOString() }],
          ...v,
        };
        remember(summarize(order));
        return { order, delivered: false };
      }

      let res;
      try {
        res = await fetch('api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(15000),
        });
      } catch {
        throw new OrderError('NETWORK', 'Không kết nối được tới cửa hàng. Hãy kiểm tra mạng rồi thử lại, đơn của bạn vẫn còn trong giỏ.');
      }
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        const o = body.order;
        // Máy chủ chỉ trả bản công khai, ghép thêm thông tin khách đã nhập để hiển thị và lưu lịch sử.
        const order = { ...o, customer: checked.value.customer, zoneId: checked.value.zoneId, note: checked.value.note, lines: checked.value.lines.map((l, i) => ({ ...l, ...o.lines?.[i] })) };
        remember(summarize(order));
        return { order, delivered: true };
      }
      const err = body?.error ?? {};
      throw new OrderError(err.code ?? 'SERVER', err.message ?? 'Máy chủ gặp lỗi, vui lòng thử lại sau.', { fields: err.fields, totals: err.totals, status: res.status });
    },

    /** @param {string} code @param {string} phone */
    async lookup(code, phone) {
      const cleanCode = code.trim().toUpperCase();
      const cleanPhone = normalizePhone(phone);
      if (!cleanPhone) throw new OrderError('VALIDATION', 'Số điện thoại chưa đúng.');
      if (!cleanCode) throw new OrderError('VALIDATION', 'Vui lòng nhập mã đơn.');
      if (mode === 'local') {
        const found = history().find((o) => o.code === cleanCode && o.phone === cleanPhone);
        if (!found) throw new OrderError('NOT_FOUND', 'Không có đơn này trên thiết bị. Ở chế độ thử nghiệm chỉ tra cứu được đơn đặt từ chính trình duyệt này.');
        return { local: true, order: { code: found.code, status: found.status, createdAt: found.createdAt, fulfillment: found.fulfillment, statusHistory: [{ status: found.status, at: found.createdAt }], totals: { total: found.total }, lines: [] } };
      }
      let res;
      try {
        res = await fetch('api/orders/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanCode, phone: cleanPhone }),
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        throw new OrderError('NETWORK', 'Không kết nối được tới cửa hàng, vui lòng thử lại.');
      }
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { local: false, order: body.order };
      throw new OrderError(body?.error?.code ?? 'SERVER', body?.error?.message ?? 'Không tra cứu được đơn, vui lòng thử lại.');
    },

    /** Tính tổng để hiển thị trước khi đặt. */
    preview: (lines, fulfillment, zoneId, promoCode) => computeTotals(catalog, { lines, fulfillment, zoneId, promoCode }),
  };
}
