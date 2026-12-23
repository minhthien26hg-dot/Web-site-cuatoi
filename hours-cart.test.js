import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog, MON_8AM } from './helpers.js';
import { zonedParts, isOpenAt, openStatus, buildSlots, isValidSlot, zonedToDate } from '../public/js/core/hours.js';
import { createCart } from '../public/js/core/cart.js';
import { createStore } from '../public/js/lib/storage.js';
import { orderToText } from '../public/js/core/order-text.js';

const { shop, delivery } = loadCatalog();

test('đổi giờ theo múi giờ cửa hàng, không phụ thuộc máy chạy', () => {
  const z = zonedParts(MON_8AM, shop.timezone);
  assert.deepEqual([z.hour, z.minute, z.dayKey], [8, 0, 'mon']);
  assert.equal(zonedToDate(2026, 12, 21, 6, 0, shop.timezone).toISOString(), '2026-12-20T23:00:00.000Z');
});

test('trạng thái mở cửa và đóng cửa', () => {
  assert.equal(isOpenAt(shop, MON_8AM), true);
  assert.match(openStatus(shop, MON_8AM).label, /đóng lúc 21:30/);
  const night = new Date('2026-12-21T15:00:00Z');
  assert.equal(isOpenAt(shop, night), false);
  assert.match(openStatus(shop, night).label, /mở lại 06:00 ngày mai/);
  const dawn = new Date('2026-12-20T22:00:00Z'); // 05:00 thứ Hai
  assert.match(openStatus(shop, dawn).label, /Mở cửa lúc 06:00 hôm nay/);
  assert.equal(isOpenAt(shop, new Date('2026-12-21T14:30:00Z')), false, '21:30 đúng giờ đóng cửa thì đã đóng');
});

test('Chủ nhật mở muộn hơn và đóng sớm hơn', () => {
  const sunEarly = new Date('2026-12-26T23:10:00Z'); // 06:10 Chủ nhật 27/12
  assert.equal(isOpenAt(shop, sunEarly), false);
  assert.equal(isOpenAt(shop, new Date('2026-12-27T00:00:00Z')), true); // 07:00
  assert.equal(isOpenAt(shop, new Date('2026-12-27T14:30:00Z')), false); // 21:30
});

test('khung giờ hẹn: cách bước 30 phút, chừa thời gian chuẩn bị', () => {
  const now = new Date('2026-12-21T01:10:00Z'); // 08:10
  const slots = buildSlots(shop, delivery.leadMinutes, now);
  assert.equal(slots[0].label, 'Hôm nay lúc 09:00');
  assert.equal(slots.length, 24, 'mặc định chỉ liệt kê tối đa 24 khung giờ');
  assert.ok(slots.every((s) => isValidSlot(shop, new Date(s.value), delivery.leadMinutes, now)));
  const all = buildSlots(shop, delivery.leadMinutes, now, 100);
  assert.equal(all.at(-1).label, 'Hôm nay lúc 21:00', 'khung cuối cách giờ đóng cửa (21:30) ít nhất 15 phút');
});

test('hết giờ trong ngày thì gợi ý khung giờ ngày mai', () => {
  const late = new Date('2026-12-21T14:00:00Z'); // 21:00
  const slots = buildSlots(shop, delivery.leadMinutes, late);
  assert.equal(slots[0].label, 'Ngày mai lúc 06:00');
});

test('giỏ hàng: gộp dòng giống nhau, tách dòng khác tùy chọn, lưu và đọc lại', () => {
  const store = createStore(null);
  const cart = createCart({ store });
  cart.add({ productId: 'bm-thit-nguoi', qty: 1, options: { cay: ['cay-vua'] } });
  cart.add({ productId: 'bm-thit-nguoi', qty: 2, options: { cay: ['cay-vua'] } });
  cart.add({ productId: 'bm-thit-nguoi', qty: 1, options: { cay: ['khong-cay'] } });
  assert.equal(cart.getState().lines.length, 2);
  assert.equal(cart.count(), 4);

  const reloaded = createCart({ store });
  assert.equal(reloaded.count(), 4);
});

test('giỏ hàng: giới hạn số lượng, xóa, hoàn tác và loại món đã bỏ', () => {
  const catalog = loadCatalog();
  const cart = createCart({ store: createStore(null), maxQty: 20 });
  cart.add({ productId: 'ca-phe-sua-da', qty: 15, options: { da: ['vua'], duong: ['100'] } });
  cart.add({ productId: 'ca-phe-sua-da', qty: 15, options: { da: ['vua'], duong: ['100'] } });
  assert.equal(cart.count(), 20);

  const key = cart.getState().lines[0].key;
  cart.setQty(key, 3);
  assert.equal(cart.count(), 3);
  const removed = cart.remove(key);
  assert.equal(cart.count(), 0);
  cart.restore(removed.line, removed.index);
  assert.equal(cart.count(), 3);

  cart.add({ productId: 'mon-da-bi-xoa', qty: 1 });
  assert.equal(cart.reconcile(catalog), 1);
  assert.equal(cart.getState().lines.length, 1);
});

test('giỏ hàng: dữ liệu hỏng trong bộ nhớ không làm sập', () => {
  const store = createStore(null);
  store.set('og.cart.v1', { lines: [null, { productId: 5 }, { productId: 'x', qty: -1 }, { productId: 'bm-op-la', qty: 2, options: 'rac' }], promoCode: 7 });
  const cart = createCart({ store });
  assert.equal(cart.getState().lines.length, 1);
  assert.equal(cart.getState().promoCode, null);
});

test('mã giảm giá trong giỏ được viết hoa và lưu lại', () => {
  const store = createStore(null);
  const cart = createCart({ store });
  cart.setPromo(' gionngay ');
  assert.equal(createCart({ store }).getState().promoCode, 'GIONNGAY');
  cart.setPromo(null);
  assert.equal(cart.getState().promoCode, null);
});

test('nội dung đơn dạng văn bản có đủ thông tin để gửi cho cửa hàng', () => {
  const catalog = loadCatalog();
  const text = orderToText({
    code: 'OG-ABC234', fulfillment: 'delivery', zoneId: 'gan', promoCode: 'GIONNGAY', payment: 'cod', note: 'Gọi trước khi tới',
    customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi, Quận 1' },
    schedule: { mode: 'asap' },
    lines: [{ name: 'Bánh mì ốp la', qty: 2, summary: ['Không cay'], note: 'ít pate', lineTotal: 44000 }],
    totals: { subtotal: 44000, discount: 0, deliveryFee: 15000, total: 59000 },
  }, catalog);
  for (const part of ['OG-ABC234', '0912 345 678', '12 Lê Lợi', '2 x Bánh mì ốp la', 'ghi chú: ít pate', '59.000₫', 'Gọi trước khi tới']) {
    assert.ok(text.includes(part), part);
  }
});
