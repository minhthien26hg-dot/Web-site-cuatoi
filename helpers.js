import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Đọc thực đơn thật của dự án để test chạy trên đúng dữ liệu đang giao. */
export function loadCatalog() {
  const file = fileURLToPath(new URL('../public/data/store.json', import.meta.url));
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Thứ Hai 21/12/2026, 08:00 giờ Việt Nam. */
export const MON_8AM = new Date('2026-12-21T01:00:00Z');

/** Một đơn hợp lệ để các test sửa lại từng trường. */
export function validOrder(overrides = {}) {
  return {
    items: [{ productId: 'bm-thit-nguoi', qty: 2, options: { cay: ['cay-vua'], 'bo-bot': ['ngo'], them: ['trung'] } }],
    fulfillment: 'delivery',
    zoneId: 'gan',
    customer: { name: 'Nguyễn Văn An', phone: '0912 345 678', address: '12 Lê Lợi, Phường Bến Thành, Quận 1' },
    schedule: { mode: 'asap' },
    payment: 'cod',
    promoCode: null,
    note: '',
    consent: true,
    ...overrides,
  };
}
