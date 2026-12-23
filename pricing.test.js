import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './helpers.js';
import { computeTotals, priceLine, applyPromo, lineKey } from '../public/js/core/pricing.js';
import { validateCatalog } from '../public/js/core/catalog.js';
import { formatVND, normalizeText } from '../public/js/lib/format.js';

const catalog = loadCatalog();

test('thực đơn mặc định hợp lệ và không có lỗi cấu trúc', () => {
  assert.deepEqual(validateCatalog(catalog), []);
});

test('validateCatalog báo lỗi khi sửa file sai', () => {
  const bad = structuredClone(catalog);
  bad.products[0].price = 32.5;
  bad.products[1].id = bad.products[0].id;
  bad.products[2].options = ['khong-co'];
  bad.promos[0].code = 'abc';
  const problems = validateCatalog(bad).join('\n');
  assert.match(problems, /giá không hợp lệ/);
  assert.match(problems, /Trùng id món/);
  assert.match(problems, /không tồn tại: "khong-co"/);
  assert.match(problems, /viết hoa/);
});

test('giá một dòng = (giá món + phụ thu tùy chọn) x số lượng', () => {
  const r = priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 2, options: { cay: ['cay-vua'], them: ['trung', 'pate'] } });
  assert.equal(r.ok, true);
  assert.equal(r.unitPrice, 32000 + 8000 + 5000);
  assert.equal(r.lineTotal, 90000);
  assert.deepEqual(r.summary, ['Cay vừa', 'Thêm trứng ốp la', 'Thêm pate']);
});

test('nhóm bắt buộc phải được chọn, lựa chọn lạ bị từ chối', () => {
  const missing = priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 1, options: {} });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.cay);
  const unknown = priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 1, options: { cay: ['sieu-cay'] } });
  assert.equal(unknown.ok, false);
  const notAllowed = priceLine(catalog, { productId: 'bm-op-la', qty: 1, options: { cay: ['khong-cay'], 'bo-bot': ['dua-leo'] } });
  assert.equal(notAllowed.ok, false, 'bánh mì ốp la không có dưa leo để bỏ');
  const twoSingles = priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 1, options: { cay: ['khong-cay', 'cay-vua'] } });
  assert.equal(twoSingles.ok, false);
});

test('số lượng và món không tồn tại bị từ chối', () => {
  const base = { options: { cay: ['khong-cay'] } };
  assert.equal(priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 0, ...base }).ok, false);
  assert.equal(priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 21, ...base }).ok, false);
  assert.equal(priceLine(catalog, { productId: 'bm-thit-nguoi', qty: 1.5, ...base }).ok, false);
  assert.equal(priceLine(catalog, { productId: 'khong-co', qty: 1 }).ok, false);
});

test('khóa dòng giỏ không phụ thuộc thứ tự tùy chọn', () => {
  const a = lineKey('x', { them: ['pate', 'trung'], cay: ['cay-vua'] });
  const b = lineKey('x', { cay: ['cay-vua'], them: ['trung', 'pate'] });
  assert.equal(a, b);
  assert.notEqual(a, lineKey('x', { cay: ['cay-vua'] }));
});

test('mã giảm phần trăm có trần và có mức tối thiểu', () => {
  assert.equal(applyPromo(catalog, 'gionngay', 100000).discount, 10000);
  assert.equal(applyPromo(catalog, 'GIONNGAY', 300000).discount, 20000);
  const low = applyPromo(catalog, 'GIONNGAY', 59000);
  assert.equal(low.ok, false);
  assert.match(low.message, /60\.000₫/);
  assert.equal(applyPromo(catalog, 'SAIMA', 100000).ok, false);
});

test('mã giảm cố định và mã miễn phí giao', () => {
  assert.equal(applyPromo(catalog, 'CHAOBAN', 90000).discount, 15000);
  assert.equal(applyPromo(catalog, 'CHAOBAN', 89000).ok, false);
  assert.equal(applyPromo(catalog, 'FREESHIP', 50000, 'delivery').freeShip, true);
  assert.equal(applyPromo(catalog, 'FREESHIP', 50000, 'pickup').ok, false);
});

const line = (qty, productId = 'bm-thit-nguoi') => ({ productId, qty, options: { cay: ['khong-cay'] } });

test('tổng tiền: phí giao theo khu vực, miễn phí từ ngưỡng, tự lấy không mất phí', () => {
  const small = computeTotals(catalog, { lines: [line(1)], fulfillment: 'delivery', zoneId: 'xa' });
  assert.equal(small.subtotal, 32000);
  assert.equal(small.deliveryFee, 25000);
  assert.equal(small.total, 57000);

  const free = computeTotals(catalog, { lines: [line(4)], fulfillment: 'delivery', zoneId: 'xa' });
  assert.equal(free.subtotal, 128000);
  assert.equal(free.freeShip, true);
  assert.equal(free.total, 128000);

  const pickup = computeTotals(catalog, { lines: [line(1)], fulfillment: 'pickup' });
  assert.equal(pickup.deliveryFee, 0);
  assert.equal(pickup.minOrder, 0);
});

test('tổng tiền: giảm giá và đơn tối thiểu khi giao', () => {
  const t = computeTotals(catalog, { lines: [line(2)], fulfillment: 'delivery', zoneId: 'gan', promoCode: 'GIONNGAY' });
  assert.equal(t.subtotal, 64000);
  assert.equal(t.discount, 6400);
  assert.equal(t.deliveryFee, 15000);
  assert.equal(t.total, 64000 - 6400 + 15000);
  const tiny = computeTotals(catalog, { lines: [line(1, 'que-pate-cay')].map((l) => ({ ...l, options: { cay: ['khong-cay'] } })), fulfillment: 'delivery', zoneId: 'gan' });
  assert.equal(tiny.meetsMinOrder, false);
  assert.equal(computeTotals(catalog, { lines: [line(1)], fulfillment: 'delivery', zoneId: 'gan', promoCode: 'SAIMA' }).promoError !== null, true);
});

test('định dạng tiền và bỏ dấu tìm kiếm', () => {
  assert.equal(formatVND(32000), '32.000₫');
  assert.equal(formatVND(1234567), '1.234.567₫');
  assert.equal(normalizeText('  Bánh   Mì ĐẶC biệt '), 'banh mi dac biet');
});
