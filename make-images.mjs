// Tạo apple-touch-icon.png và og-image.png từ hình vẽ SVG của trang (cần playwright, chỉ chạy khi muốn đổi hình).
// Cách chạy: node scripts/make-images.mjs  (máy chủ phải đang chạy ở http://localhost:3000 hoặc đặt BASE_URL)

import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
let pw;
try { pw = req('playwright'); } catch { pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright'); }
const base = process.env.BASE_URL ?? 'http://localhost:3000/';
const out = (f) => fileURLToPath(new URL(`../public/${f}`, import.meta.url));

const browser = await pw.chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, bypassCSP: true })).newPage();
await page.goto(base, { waitUntil: 'load' });
await page.waitForSelector('#hero-art svg');
await page.evaluate(() => {
  const art = document.querySelector('#hero-art svg').cloneNode(true);
  const logo = document.querySelector('#logo').cloneNode(true);
  document.documentElement.removeAttribute('data-theme');
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;width:1200px;height:630px;background:#1f5b45;color:#fff8e7;display:flex;align-items:center;overflow:hidden;font-family:"Bricolage Grotesque","Be Vietnam Pro",system-ui,"Segoe UI",Arial,sans-serif;';
  const left = document.createElement('div');
  left.style.cssText = 'padding:0 0 0 72px;width:640px;';
  left.innerHTML = '<div style="color:#ffc83d;font-weight:800;letter-spacing:.14em;font-size:24px;margin-bottom:18px">NƯỚNG MỚI MỖI NGÀY</div><div style="font-size:104px;line-height:1;font-weight:800;letter-spacing:-.03em">Ổ Giòn</div><div style="font-size:40px;line-height:1.25;margin-top:22px;color:#cfe3d8">Bánh mì nướng giòn, nhân đầy tay. Đặt online, giao tận nơi.</div>';
  art.style.cssText = 'width:560px;height:auto;margin-left:auto;margin-right:20px;';
  document.body.append(left, art);
});
await page.screenshot({ path: out('og-image.png') });

await page.setViewportSize({ width: 180, height: 180 });
await page.evaluate(() => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="180" height="180"><rect width="48" height="48" fill="#c8281a"/><g transform="rotate(-35 24 24)"><rect x="5" y="16" width="38" height="16" rx="8" fill="#ffc83d"/><path d="M15 20l4 8M23 19l4 10M31 20l4 8" stroke="#c8281a" stroke-width="2.6" stroke-linecap="round" opacity=".85"/></g></svg>';
  document.body.style.cssText = 'margin:0;width:180px;height:180px;overflow:hidden;background:#c8281a';
});
await page.screenshot({ path: out('apple-touch-icon.png') });
await browser.close();
console.log('Đã tạo og-image.png và apple-touch-icon.png');
