import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.mjs';
import { OrdersStore } from '../server/orders-store.mjs';
import { validOrder, MON_8AM } from './helpers.js';

const ADMIN = 'test-admin-token-123';
let app;
let base;
let dir;

const newApp = async (overrides = {}) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'og-test-'));
  const a = createApp({ port: 0, host: '127.0.0.1', dataDir: d, adminToken: ADMIN, ...overrides }, { now: () => MON_8AM });
  const port = await a.listen(0);
  return { app: a, base: `http://127.0.0.1:${port}`, dir: d };
};

before(async () => {
  // App chính nâng giới hạn đơn để các test không đụng trần 10 đơn; test giới hạn dùng app riêng với mặc định.
  ({ app, base, dir } = await newApp({ maxOrdersPer10Min: 1000 }));
});
after(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const post = (url, body, headers = {}) => fetch(base + url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const order = (extra = {}) => ({ requestId: crypto.randomUUID(), ...validOrder(), ...extra });

test('health báo máy chủ nhận đơn và trạng thái trang quản trị', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, orders: true, admin: true });
});

test('đặt đơn hợp lệ: giá do máy chủ tính, trả mã đơn, không lộ số điện thoại và địa chỉ', async () => {
  const body = order();
  body.items[0].unitPrice = 1;
  body.total = 1;
  const r = await post('/api/orders', body);
  assert.equal(r.status, 201);
  const { order: o } = await r.json();
  assert.match(o.code, /^OG-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(o.status, 'received');
  assert.equal(o.totals.total, 2 * 40000 + 15000);
  assert.equal(o.customerName, 'Nguyễn Văn An');
  const text = JSON.stringify(o);
  assert.ok(!text.includes('0912345678') && !text.includes('Lê Lợi'));
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('gửi lại cùng requestId không tạo đơn thứ hai', async () => {
  const body = order();
  const a = await (await post('/api/orders', body)).json();
  const second = await post('/api/orders', body);
  assert.equal(second.status, 200);
  const b = await second.json();
  assert.equal(b.duplicate, true);
  assert.equal(b.order.code, a.order.code);
});

test('dữ liệu sai trả 422 kèm lỗi từng trường', async () => {
  const r = await post('/api/orders', order({ customer: { name: 'An', phone: '12345', address: 'x' } }));
  assert.equal(r.status, 422);
  const { error } = await r.json();
  assert.equal(error.code, 'VALIDATION');
  assert.ok(error.fields['customer.phone'] && error.fields['customer.address']);
});

test('giá thay đổi so với lúc khách xem thì trả 409 để khách xác nhận lại', async () => {
  const r = await post('/api/orders', order({ expectedTotal: 1000 }));
  assert.equal(r.status, 409);
  const { error } = await r.json();
  assert.equal(error.code, 'PRICE_CHANGED');
  assert.equal(error.totals.total, 95000);
  const ok = await post('/api/orders', order({ expectedTotal: 95000 }));
  assert.equal(ok.status, 201);
});

test('ô bẫy bot, JSON hỏng, sai Content-Type và body quá lớn đều bị từ chối', async () => {
  assert.equal((await post('/api/orders', order({ website: 'http://spam.example' }))).status, 400);
  assert.equal((await post('/api/orders', '{khong-phai-json')).status, 400);
  const wrongType = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
  const big = await post('/api/orders', JSON.stringify({ note: 'x'.repeat(70 * 1024) }));
  assert.equal(big.status, 413);
  assert.equal((await fetch(`${base}/api/orders`)).status, 405);
  assert.equal((await fetch(`${base}/api/khong-co`)).status, 404);
});

test('tra cứu cần đúng cả mã đơn lẫn số điện thoại, và báo lỗi giống nhau khi sai', async () => {
  const { order: o } = await (await post('/api/orders', order())).json();
  const good = await post('/api/orders/lookup', { code: o.code.toLowerCase(), phone: '+84 912 345 678' });
  assert.equal(good.status, 200);
  assert.equal((await good.json()).order.code, o.code);

  const wrongPhone = await post('/api/orders/lookup', { code: o.code, phone: '0987654321' });
  const wrongCode = await post('/api/orders/lookup', { code: 'OG-ZZZZZZ', phone: '0912345678' });
  assert.equal(wrongPhone.status, 404);
  assert.equal(wrongCode.status, 404);
  assert.deepEqual(await wrongPhone.json(), await wrongCode.json());
});

test('quản trị: cần token đúng, đổi trạng thái được khách nhìn thấy khi tra cứu', async () => {
  const { order: o } = await (await post('/api/orders', order())).json();
  assert.equal((await fetch(`${base}/api/admin/orders`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/orders`, { headers: { Authorization: 'Bearer sai-token' } })).status, 401);

  const auth = { Authorization: `Bearer ${ADMIN}` };
  const list = await (await fetch(`${base}/api/admin/orders`, { headers: auth })).json();
  const found = list.orders.find((x) => x.code === o.code);
  assert.equal(found.customer.phone, '0912345678', 'quản trị thấy đủ thông tin liên hệ');

  const patched = await fetch(`${base}/api/admin/orders/${o.code}`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'preparing' }) });
  assert.equal(patched.status, 200);
  const bad = await fetch(`${base}/api/admin/orders/${o.code}`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'bay-mat' }) });
  assert.equal(bad.status, 400);
  const missing = await fetch(`${base}/api/admin/orders/OG-NOPE22`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'done' }) });
  assert.equal(missing.status, 404);

  const view = await (await post('/api/orders/lookup', { code: o.code, phone: '0912345678' })).json();
  assert.equal(view.order.status, 'preparing');
  assert.deepEqual(view.order.statusHistory.map((h) => h.status), ['received', 'preparing']);

  const onlyPreparing = await (await fetch(`${base}/api/admin/orders?status=preparing`, { headers: auth })).json();
  assert.ok(onlyPreparing.orders.every((x) => x.status === 'preparing'));
});

test('đơn được ghi ra file và đọc lại được sau khi khởi động lại', async () => {
  const { order: o } = await (await post('/api/orders', order())).json();
  await app.orders.flush();
  const reopened = new OrdersStore(dir);
  assert.equal(reopened.get(o.code).customer.name, 'Nguyễn Văn An');
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')).length, 0);
});

test('không có ADMIN_TOKEN (hoặc quá ngắn) thì trang quản trị tắt hoàn toàn', async () => {
  for (const adminToken of ['', 'ngan']) {
    const x = await newApp({ adminToken });
    const r = await fetch(`${x.base}/api/admin/orders`, { headers: { Authorization: `Bearer ${adminToken || 'bat-ky-gi'}` } });
    assert.equal(r.status, 404);
    assert.equal((await (await fetch(`${x.base}/api/health`)).json()).admin, false);
    await x.app.close();
    fs.rmSync(x.dir, { recursive: true, force: true });
  }
});

test('giới hạn tần suất: quá 10 đơn trong 10 phút từ một địa chỉ bị chặn', async () => {
  const x = await newApp();
  const statuses = [];
  for (let i = 0; i < 12; i += 1) {
    const r = await fetch(`${x.base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order()) });
    statuses.push(r.status);
    if (r.status === 429) assert.ok(Number(r.headers.get('retry-after')) > 0);
  }
  assert.deepEqual(statuses.slice(0, 10).every((s) => s === 201), true);
  assert.deepEqual(statuses.slice(10), [429, 429]);
  await x.app.close();
  fs.rmSync(x.dir, { recursive: true, force: true });
});

test('khóa quản trị bị thử sai quá nhiều lần thì bị khóa tạm thời', async () => {
  const x = await newApp();
  const codes = [];
  for (let i = 0; i < 12; i += 1) codes.push((await fetch(`${x.base}/api/admin/orders`, { headers: { Authorization: 'Bearer doan-sai-lan-nua' } })).status);
  assert.equal(codes[0], 401);
  assert.equal(codes.at(-1), 429);
  // đúng token vẫn vào được, chỉ các lần sai mới bị đếm
  assert.equal((await fetch(`${x.base}/api/admin/orders`, { headers: { Authorization: `Bearer ${ADMIN}` } })).status, 200);
  await x.app.close();
  fs.rmSync(x.dir, { recursive: true, force: true });
});

test('CORS chỉ mở cho đúng nguồn được khai báo', async () => {
  const x = await newApp({ allowedOrigin: 'https://tiem-banh-mi.example' });
  const ok = await fetch(`${x.base}/api/orders`, { method: 'OPTIONS', headers: { Origin: 'https://tiem-banh-mi.example' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://tiem-banh-mi.example');
  const other = await fetch(`${x.base}/api/orders`, { method: 'OPTIONS', headers: { Origin: 'https://ke-xau.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(`${base}/api/health`, { headers: { Origin: 'https://ke-xau.example' } })).headers.get('access-control-allow-origin'), null);
  await x.app.close();
  fs.rmSync(x.dir, { recursive: true, force: true });
});

const raw = (rawPath) => new Promise((resolve, reject) => {
  const u = new URL(base);
  http.get({ host: u.hostname, port: u.port, path: rawPath }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
  }).on('error', reject);
});

test('file tĩnh: phục vụ đúng kiểu nội dung, có tiêu đề bảo mật, ETag trả 304', async () => {
  const r = await fetch(`${base}/data/store.json`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/json/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  const again = await fetch(`${base}/data/store.json`, { headers: { 'If-None-Match': r.headers.get('etag') } });
  assert.equal(again.status, 304);
  const js = await fetch(`${base}/js/core/pricing.js`);
  assert.match(js.headers.get('content-type'), /text\/javascript/);
});

test('file tĩnh: chặn truy cập ra ngoài thư mục public và file ẩn', async () => {
  for (const p of ['/../server/config.mjs', '/%2e%2e/server/config.mjs', '/..%2fserver%2fconfig.mjs', '/%00', '/.env', '/data/../../package.json', '/js/%2e%2e/%2e%2e/package.json']) {
    const r = await raw(p);
    assert.ok([400, 404].includes(r.status), `${p} -> ${r.status}`);
    assert.ok(!r.body.includes('adminToken') && !r.body.includes('"name": "banh-mi-shop"'), p);
  }
  assert.equal((await fetch(`${base}/khong-co-trang-nay`)).status, 404);
});
