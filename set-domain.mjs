// Thay tên miền mẫu https://example.com bằng tên miền thật trong canonical, Open Graph, sitemap và robots.
// Dùng: npm run set-domain -- https://tiembanhmi.vn

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = process.argv[2];
if (!arg || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(arg)) {
  console.error('Cách dùng: npm run set-domain -- https://ten-mien-cua-ban.vn   (bắt buộc https, không có dấu / ở cuối)');
  process.exit(1);
}
const files = ['index.html', 'chinh-sach.html', 'robots.txt', 'sitemap.xml'];
for (const f of files) {
  const url = new URL(`../public/${f}`, import.meta.url);
  const before = readFileSync(url, 'utf8');
  const after = before.replaceAll(/https:\/\/[a-z0-9.-]+(:\d+)?(?=\/|")/gi, (m) => (/fonts\.(googleapis|gstatic)\.com|schema\.org|sitemaps\.org|www\.w3\.org/.test(m) ? m : arg));
  if (after !== before) writeFileSync(url, after);
  console.log(`${after !== before ? 'đã sửa' : 'không đổi'}  ${fileURLToPath(url).split('/public/')[1]}`);
}
console.log(`\nXong. Tên miền: ${arg}. Nhớ đặt isSample=false và điền thông tin thật trong public/data/store.json.`);
