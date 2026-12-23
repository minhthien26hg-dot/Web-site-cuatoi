import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog, validOrder, MON_8AM } from './helpers.js';
import { validateOrder, normalizePhone, validateName } from '../public/js/core/validation.js';

const catalog = loadCatalog();
const check = (order, now = MON_8AM) => validateOrder(catalog, order, { now });

test('đơn hợp lệ: giá do máy chủ tính, bỏ qua giá do khách gửi', () => {
  const order = validOrder();
  order.items[0].price = 1;
  order.items[0].unitPrice = 1;
  order.total = 1;
  const r = check(order);
  assert.equal(r.ok, true);
  assert.equal(r.value.totals.subtotal, 2 * (32000 + 8000));
  assert.equal(r.value.totals.deliveryFee, 15000);
  assert.equal(r.value.totals.total, 80000 + 15000);
  assert.equal(r.value.customer.phone, '0912345678');
});

test('số điện thoại: chấp nhận +84 và dấu cách, từ chối số sai', () => {
  assert.equal(normalizePhone('+84 912 345 678'), '0912345678');
  assert.equal(normalizePhone('84912345678'), '0912345678');
  assert.equal(normalizePhone('0912.345.678'), '0912345678');
  assert.equal(normalizePhone('0123456789'), null);
  assert.equal(normalizePhone('091234567'), null);
  assert.equal(normalizePhone('<script>'), null);
});

test('họ tên: chữ có dấu hợp lệ, ký tự lạ bị từ chối', () => {
  assert.equal(validateName('Nguyễn Thị Hồng Ánh'), null);
  assert.equal(validateName("Trần O'Neil-Lê"), null);
  assert.ok(validateName('A'));
  assert.ok(validateName('<img src=x onerror=alert(1)>'));
  assert.ok(validateName('x'.repeat(61)));
});

test('thiếu trường bắt buộc trả về lỗi theo từng trường', () => {
  const r = check(validOrder({ customer: { name: '', phone: '123', address: 'ngắn' }, consent: false }));
  assert.equal(r.ok, false);
  for (const key of ['customer.name', 'customer.phone', 'customer.address', 'consent']) assert.ok(r.errors[key], key);
});

test('tự đến lấy không cần địa chỉ và khu vực', () => {
  const r = check(validOrder({ fulfillment: 'pickup', zoneId: null, customer: { name: 'Lê Minh', phone: '0987654321' } }));
  assert.equal(r.ok, true);
  assert.equal(r.value.totals.deliveryFee, 0);
  assert.equal(r.value.customer.address, '');
});

test('giao hàng cần khu vực hợp lệ và đạt mức tối thiểu', () => {
  assert.ok(check(validOrder({ zoneId: 'khong-co' })).errors.zoneId);
  const tiny = validOrder({ items: [{ productId: 'que-pate-cay', qty: 1, options: { cay: ['khong-cay'] } }] });
  assert.match(check(tiny).errors.minOrder, /30\.000₫/);
});

test('đơn có món sai, số lượng sai hoặc quá nhiều bị chặn', () => {
  assert.ok(check(validOrder({ items: [] })).errors.items);
  assert.ok(check(validOrder({ items: [{ productId: 'khong-co', qty: 1 }] })).errors.items);
  assert.ok(check(validOrder({ items: [{ productId: 'bm-thit-nguoi', qty: -3, options: { cay: ['khong-cay'] } }] })).errors.items);
  const many = Array.from({ length: 4 }, () => ({ productId: 'bm-thit-nguoi', qty: 20, options: { cay: ['khong-cay'] } }));
  assert.match(check(validOrder({ items: many })).errors.items, /Tối đa 60/);
});

test('mã giảm giá sai báo lỗi, đúng thì áp dụng', () => {
  assert.ok(check(validOrder({ promoCode: 'SAIMA' })).errors.promoCode);
  const r = check(validOrder({ promoCode: 'gionngay' }));
  assert.equal(r.ok, true);
  assert.equal(r.value.promoCode, 'GIONNGAY');
  assert.equal(r.value.totals.discount, 8000);
});

test('thời gian: giao ngay chỉ khi đang mở cửa, hẹn giờ phải trong giờ mở và đủ thời gian chuẩn bị', () => {
  const night = new Date('2026-12-21T15:00:00Z'); // 22:00 giờ VN, đã đóng cửa
  assert.ok(check(validOrder(), night).errors.schedule);
  const nearClose = new Date('2026-12-21T14:20:00Z'); // 21:20, còn 10 phút
  assert.ok(check(validOrder(), nearClose).errors.schedule);

  const ok = validOrder({ schedule: { mode: 'scheduled', at: '2026-12-21T02:30:00Z' } }); // 09:30
  assert.equal(check(ok).ok, true);
  const tooSoon = validOrder({ schedule: { mode: 'scheduled', at: '2026-12-21T01:10:00Z' } }); // 08:10
  assert.ok(check(tooSoon).errors.schedule);
  const closed = validOrder({ schedule: { mode: 'scheduled', at: '2026-12-21T20:00:00Z' } }); // 03:00 sáng hôm sau
  assert.ok(check(closed).errors.schedule);
  const tomorrow = validOrder({ schedule: { mode: 'scheduled', at: '2026-12-22T00:00:00Z' } }); // 07:00 ngày mai
  assert.equal(check(tomorrow).ok, true);
  assert.ok(check(validOrder({ schedule: { mode: 'scheduled', at: 'khong-phai-ngay' } })).errors.schedule);
  assert.ok(check(validOrder({ schedule: null })).errors.schedule);
});

test('chuyển khoản bị từ chối khi cửa hàng chưa cấu hình tài khoản', () => {
  assert.match(check(validOrder({ payment: 'bank' })).errors.payment, /chưa nhận chuyển khoản/);
  const withBank = structuredClone(catalog);
  withBank.shop.bank = { bankName: 'Ngân hàng mẫu', accountNumber: '000', accountName: 'CUA HANG MAU' };
  assert.equal(validateOrder(withBank, validOrder({ payment: 'bank' }), { now: MON_8AM }).ok, true);
});

test('ghi chú quá dài bị từ chối và ký tự điều khiển bị loại', () => {
  assert.ok(check(validOrder({ note: 'a'.repeat(301) })).errors.note);
  const r = check(validOrder({ note: 'it pate\u0000\u0007 nhé' }));
  assert.equal(r.value.note, 'it pate nhé');
});

test('dữ liệu rác không làm hàm bị lỗi', () => {
  for (const junk of [null, undefined, 'x', 42, [], { items: 'x' }, { items: [null] }]) {
    assert.equal(check(junk).ok, false);
  }
});
