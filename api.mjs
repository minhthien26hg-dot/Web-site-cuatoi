// Các điểm cuối /api: đặt đơn, tra cứu đơn, quản trị. Mọi dữ liệu từ khách đều được kiểm tra lại ở đây.
import fs from 'node:fs';
import { validateCatalog } from '../public/js/core/catalog.js';
import { validateOrder, normalizePhone } from '../public/js/core/validation.js';
import { STATUSES, isStatus } from '../public/js/core/status.js';
import { createRateLimiter, safeEqual } from './security.mjs';

const MAX_BODY = 64 * 1024;

class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/** Đọc store.json và tự nạp lại khi chủ quán sửa file, không cần khởi động lại máy chủ. */
export function createCatalogProvider(file) {
  let cached = null;
  let mtime = 0;
  const load = (strict) => {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const problems = validateCatalog(json);
    if (problems.length) {
      const msg = `File ${file} có lỗi:\n- ${problems.join('\n- ')}`;
      if (strict) throw new Error(msg);
      console.error(`${msg}\nĐang tiếp tục dùng bản dữ liệu trước đó.`);
      return null;
    }
    return json;
  };
  cached = load(true);
  mtime = fs.statSync(file).mtimeMs;
  return {
    get() {
      try {
        const m = fs.statSync(file).mtimeMs;
        if (m !== mtime) {
          mtime = m;
          cached = load(false) ?? cached;
        }
      } catch (err) {
        console.error('Không đọc được store.json:', err.message);
      }
      return cached;
    },
  };
}

/** Bản đơn hàng trả cho khách: không có số điện thoại và địa chỉ. */
export function publicView(o) {
  return {
    code: o.code,
    status: o.status,
    statusHistory: o.statusHistory,
    createdAt: o.createdAt,
    fulfillment: o.fulfillment,
    schedule: o.schedule,
    payment: o.payment,
    promoCode: o.promoCode,
    customerName: o.customer.name,
    lines: o.lines.map((l) => ({ name: l.name, qty: l.qty, summary: l.summary, note: l.note, lineTotal: l.lineTotal })),
    totals: o.totals,
  };
}

/**
 * @param {{config:any, catalogs:{get:()=>any}, orders:import('./orders-store.mjs').OrdersStore, now?:()=>Date}} deps
 */
export function createApi({ config, catalogs, orders, now = () => new Date() }) {
  const orderLimit = createRateLimiter({ windowMs: 10 * 60000, max: config.maxOrdersPer10Min });
  const lookupLimit = createRateLimiter({ windowMs: 10 * 60000, max: 30 });
  const adminFailLimit = createRateLimiter({ windowMs: 10 * 60000, max: 10 });

  /** @param {import('node:http').IncomingMessage} req */
  function clientIp(req) {
    if (config.trustProxy) {
      const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
      if (fwd) return fwd;
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  /** @param {import('node:http').IncomingMessage} req */
  async function readJson(req) {
    if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
      throw new HttpError(415, 'BAD_CONTENT_TYPE', 'Yêu cầu phải có Content-Type: application/json.');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) throw new HttpError(413, 'TOO_LARGE', 'Dữ liệu gửi lên quá lớn.');
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new HttpError(400, 'BAD_JSON', 'Dữ liệu gửi lên không phải JSON hợp lệ.');
    }
  }

  function limit(limiter, key) {
    const r = limiter.hit(key);
    if (!r.allowed) throw new HttpError(429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.', { retryAfter: r.retryAfterSec });
  }

  function requireAdmin(req) {
    if (!config.adminToken) throw new HttpError(404, 'ADMIN_DISABLED', 'Trang quản trị chưa được bật trên máy chủ này.');
    const ip = clientIp(req);
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token || !safeEqual(token, config.adminToken)) {
      limit(adminFailLimit, ip);
      throw new HttpError(401, 'UNAUTHORIZED', 'Mã quản trị không đúng.');
    }
  }

  const routes = {
    'GET /api/health': async () => ({ status: 200, body: { ok: true, orders: true, admin: Boolean(config.adminToken) } }),

    'POST /api/orders': async (req) => {
      limit(orderLimit, clientIp(req));
      const body = await readJson(req);
      if (body && typeof body.website === 'string' && body.website.trim() !== '') {
        throw new HttpError(400, 'BAD_REQUEST', 'Yêu cầu không hợp lệ.'); // ô bẫy dành cho bot
      }
      const requestId = typeof body?.requestId === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(body.requestId) ? body.requestId : null;
      if (requestId) {
        const dup = orders.findByRequestId(requestId);
        if (dup) return { status: 200, body: { order: publicView(dup), duplicate: true } };
      }
      const catalog = catalogs.get();
      const result = validateOrder(catalog, body, { now: now() });
      if (!result.ok) {
        throw new HttpError(422, 'VALIDATION', 'Thông tin đơn hàng chưa hợp lệ.', { fields: result.errors });
      }
      const v = result.value;
      if (typeof body.expectedTotal === 'number' && body.expectedTotal !== v.totals.total) {
        throw new HttpError(409, 'PRICE_CHANGED', 'Giá hoặc phí giao đã thay đổi, vui lòng xem lại đơn.', { totals: v.totals });
      }
      const createdAt = now().toISOString();
      const order = orders.create(catalog.shop.codePrefix, (code) => ({
        code,
        requestId,
        status: 'received',
        statusHistory: [{ status: 'received', at: createdAt }],
        createdAt,
        ...v,
      }));
      return { status: 201, body: { order: publicView(order) } };
    },

    'POST /api/orders/lookup': async (req) => {
      limit(lookupLimit, clientIp(req));
      const body = await readJson(req);
      const code = String(body?.code ?? '').trim().toUpperCase();
      const phone = normalizePhone(body?.phone);
      const order = code && phone ? orders.get(code) : null;
      // Cùng một thông báo cho "sai mã" và "sai số điện thoại" để không lộ mã nào đang tồn tại.
      if (!order || !safeEqual(order.customer.phone, phone)) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn. Hãy kiểm tra lại mã đơn và số điện thoại đặt hàng.');
      }
      return { status: 200, body: { order: publicView(order) } };
    },

    'GET /api/admin/orders': async (req, url) => {
      requireAdmin(req);
      const status = url.searchParams.get('status') || undefined;
      if (status && !isStatus(status)) throw new HttpError(400, 'BAD_REQUEST', 'Trạng thái lọc không hợp lệ.');
      return { status: 200, body: { orders: orders.list({ status }), statuses: STATUSES } };
    },
  };

  /** Các route có tham số trong đường dẫn. */
  async function patchOrder(req, url) {
    requireAdmin(req);
    const code = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    const body = await readJson(req);
    if (!isStatus(body?.status)) throw new HttpError(400, 'BAD_REQUEST', 'Trạng thái không hợp lệ.');
    const order = orders.update(code, (o) => {
      if (o.status === body.status) return;
      o.status = body.status;
      o.statusHistory.push({ status: body.status, at: now().toISOString() });
    });
    if (!order) throw new HttpError(404, 'NOT_FOUND', 'Không có đơn này.');
    return { status: 200, body: { order } };
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   */
  return async function handleApi(req, res, url) {
    const send = (status, body, headers = {}) => {
      const data = JSON.stringify(body);
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(data),
        'Cache-Control': 'no-store',
        ...headers,
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    };
    // CORS chỉ mở khi chủ quán khai báo ALLOWED_ORIGIN (web và API ở hai tên miền khác nhau).
    const origin = req.headers.origin;
    if (origin && config.allowedOrigin && origin === config.allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      const handler = req.method === 'PATCH' && /^\/api\/admin\/orders\/[^/]+$/.test(url.pathname)
        ? patchOrder
        : routes[`${req.method} ${url.pathname}`];
      if (!handler) {
        const known = Object.keys(routes).some((k) => k.endsWith(` ${url.pathname}`));
        throw new HttpError(known ? 405 : 404, known ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND', known ? 'Phương thức không được hỗ trợ.' : 'Không tìm thấy.');
      }
      const out = await handler(req, url);
      send(out.status, out.body);
    } catch (err) {
      if (err instanceof HttpError) {
        send(err.status, { error: { code: err.code, message: err.message, ...(err.extra.fields ? { fields: err.extra.fields } : {}), ...(err.extra.totals ? { totals: err.extra.totals } : {}) } },
          {
            ...(err.extra.retryAfter ? { 'Retry-After': String(err.extra.retryAfter) } : {}),
            // Body quá lớn chưa đọc hết: đóng kết nối thay vì giữ nó treo.
            ...(err.status === 413 ? { Connection: 'close' } : {}),
          });
      } else {
        console.error('Lỗi không mong đợi:', err);
        send(500, { error: { code: 'INTERNAL', message: 'Máy chủ gặp lỗi, vui lòng thử lại sau.' } });
      }
    }
  };
}
