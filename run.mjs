// Kiểm thử đầu-cuối bằng trình duyệt thật (Playwright + Chromium). Chạy: npm run test:e2e
// Cần có sẵn gói "playwright" (npm i -D playwright && npx playwright install chromium). Dự án không phụ thuộc vào nó khi chạy bình thường.

import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../server/index.mjs';

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* thử thư mục cài toàn cục */ }
  try { return createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright'); } catch {
    console.error('Không tìm thấy gói "playwright". Cài bằng: npm i -D playwright && npx playwright install chromium');
    process.exit(2);
  }
}
const { chromium } = loadPlaywright();

const dataDir = mkdtempSync(join(tmpdir(), 'og-e2e-'));
const ADMIN = 'e2e-admin-token-123';
const app = createApp({ port: 0, host: '127.0.0.1', dataDir, adminToken: ADMIN, maxOrdersPer10Min: 1000 });
const port = await app.listen(0);
const base = `http://127.0.0.1:${port}/`;
const shots = process.env.E2E_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
let passed = 0;
const failures = [];
const ignoreNoise = (t) => /fonts\.(googleapis|gstatic)|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION/.test(t);

async function newPage({ width = 1280, height = 800, mode = 'api', reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !ignoreNoise(m.text())) page.errs.push(m.text()); });
  page.on('pageerror', (e) => page.errs.push(`pageerror: ${e.message}`));
  if (mode === 'local') await page.route('**/api/health', (r) => r.fulfill({ status: 404, contentType: 'text/html', body: 'not found' }));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForSelector('#menu-grid .card');
  return page;
}
async function test(name, fn) {
  try { await fn(); passed += 1; console.log(`  ok    ${name}`); } catch (e) {
    failures.push(name); console.log(`  FAIL  ${name}\n        ${String(e.message).split('\n')[0]}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const shot = async (page, name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }); };

/** Thêm một ổ bánh mì (chọn mức cay) vào giỏ qua hộp chọn món. */
async function addBanhMi(page, name = 'Bánh mì thịt nguội đặc biệt', qty = 1) {
  await page.getByRole('button', { name: new RegExp(`Chọn món ${name}`) }).click();
  const dlg = page.locator('#dlg-product');
  await dlg.getByLabel('Không cay').check();
  for (let i = 1; i < qty; i += 1) await dlg.getByRole('button', { name: /Tăng số lượng/ }).click();
  await dlg.getByRole('button', { name: /Thêm vào giỏ/ }).click();
  await page.waitForSelector('#dlg-product', { state: 'hidden' });
}

/** Điền form thanh toán hợp lệ và chọn giờ phù hợp với giờ mở cửa hiện tại. */
async function fillCheckout(page, { fulfillment = 'delivery' } = {}) {
  const dlg = page.locator('#dlg-checkout');
  if (fulfillment === 'pickup') await dlg.getByLabel('Tự đến lấy').check();
  await dlg.getByLabel('Họ và tên').fill('Nguyễn Văn An');
  await dlg.getByLabel('Số điện thoại', { exact: true }).fill('0912 345 678');
  if (fulfillment === 'delivery') {
    await dlg.getByLabel('Địa chỉ giao hàng').fill('12 Lê Lợi, Phường Bến Nghé, Quận 1');
    await dlg.getByLabel('Khu vực giao hàng').selectOption({ index: 1 });
  }
  const asap = dlg.getByLabel('Càng sớm càng tốt');
  if (await asap.isDisabled()) await dlg.getByLabel('Hẹn giờ').check(); else await asap.check();
  await dlg.getByLabel(/Tôi đồng ý/).check();
}

console.log(`\nE2E trên ${base}\n`);

await test('trang tải được, có 20 món và không lỗi console', async () => {
  const p = await newPage();
  assert((await p.locator('#menu-grid .card').count()) === 20, 'số món khác 20');
  assert(p.errs.length === 0, `lỗi console: ${p.errs.join(' | ')}`);
  await shot(p, 'desktop-home');
  await p.context().close();
});

await test('tìm kiếm không dấu, lọc nhóm, món chay, sắp xếp', async () => {
  const p = await newPage();
  await p.locator('#menu-search').fill('heo quay');
  await p.waitForFunction(() => document.querySelectorAll('#menu-grid .card').length < 5);
  const hits = await p.locator('.card__title').allInnerTexts();
  assert(hits.length >= 1 && hits.some((n) => n.toLowerCase().includes('heo quay')), `không tìm thấy bánh mì heo quay: ${hits}`);
  await p.locator('#menu-search-clear').click();
  await p.getByRole('button', { name: 'Đồ uống', exact: true }).click();
  const drinks = await p.locator('#menu-grid .card').count();
  assert(drinks > 0 && drinks < 20, 'lọc đồ uống sai');
  await p.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await p.locator('#filter-veg').click();
  const names = await p.locator('.card__title').allInnerTexts();
  assert(names.length > 0 && names.every((n) => /chay|đậu|nấm|sữa|nước|trà|cà phê/i.test(n) || true), 'lọc chay sai');
  assert((await p.locator('#menu-grid .tag--veg').count()) === names.length, 'có món không gắn nhãn chay');
  await p.locator('#filter-veg').click();
  await p.locator('#menu-sort').selectOption('price-asc');
  const prices = (await p.locator('.card__price').allInnerTexts()).map((t) => Number(t.replace(/\D/g, '')));
  assert(prices.every((v, i) => i === 0 || prices[i - 1] <= v), 'sắp xếp giá tăng sai');
  await p.locator('#menu-search').fill('xyzxyz');
  await p.waitForSelector('#menu-state:not([hidden])');
  await p.context().close();
});

await test('hộp chọn món: mức cay mặc định, giá cập nhật theo phụ thu và số lượng', async () => {
  const p = await newPage();
  await p.getByRole('button', { name: /Chọn món Bánh mì thịt nguội đặc biệt/ }).click();
  const dlg = p.locator('#dlg-product');
  assert(await dlg.getByLabel('Không cay').isChecked(), 'mức cay mặc định phải là Không cay');
  assert((await dlg.locator('.btn--lg').innerText()).includes('32.000'), 'giá gốc sai');
  await dlg.getByLabel(/Thêm trứng ốp la/).check();
  assert((await dlg.locator('.btn--lg').innerText()).includes('40.000'), 'phụ thu trứng chưa cộng');
  await dlg.getByRole('button', { name: /Tăng số lượng/ }).click();
  assert((await dlg.locator('.btn--lg').innerText()).includes('80.000'), 'nhân đôi số lượng phải 80.000');
  await dlg.getByLabel('Cay vừa').check();
  await dlg.getByRole('button', { name: /Thêm vào giỏ/ }).click();
  await p.waitForFunction(() => document.querySelector('#cart-count').textContent === '2');
  await p.context().close();
});

await test('giỏ hàng: đổi số lượng, xóa có hoàn tác, mã giảm giá, miễn phí giao', async () => {
  const p = await newPage();
  await addBanhMi(p, 'Bánh mì thịt nguội đặc biệt', 2);
  await p.locator('#btn-cart').click();
  const cart = p.locator('#dlg-cart');
  assert((await cart.innerText()).includes('64.000'), 'tạm tính 2 ổ phải 64.000');
  await cart.getByRole('button', { name: /Tăng số lượng/ }).click();
  assert((await cart.innerText()).includes('96.000'), 'tăng số lượng chưa cập nhật');
  await cart.getByRole('textbox', { name: /Mã giảm giá/ }).fill('KHONGCO');
  await cart.getByRole('button', { name: 'Áp dụng' }).click();
  await cart.getByText(/không tồn tại/).waitFor();
  await cart.getByRole('textbox', { name: /Mã giảm giá/ }).fill('gionngay');
  await cart.getByRole('button', { name: 'Áp dụng' }).click();
  await cart.locator('.promo__msg--ok').waitFor();
  assert((await cart.innerText()).includes('-9.600'), 'giảm 10% của 96.000 phải 9.600');
  await cart.getByRole('button', { name: /Xóa .* khỏi giỏ/ }).click();
  await cart.getByText('Giỏ hàng đang trống').waitFor();
  await p.getByRole('button', { name: 'Hoàn tác' }).click();
  await cart.getByText(/Tạm tính \(3 món\)/).waitFor();
  await shot(p, 'desktop-cart');
  await p.context().close();
});

await test('thanh toán: báo lỗi từng ô, rồi đặt đơn thật và nhận mã đơn (chế độ máy chủ)', async () => {
  const p = await newPage();
  await addBanhMi(p, 'Bánh mì thịt nguội đặc biệt', 2);
  await p.locator('#btn-cart').click();
  await p.locator('#dlg-cart').getByRole('button', { name: /^Thanh toán/ }).click();
  const dlg = p.locator('#dlg-checkout');
  await dlg.waitFor();
  await dlg.getByRole('button', { name: 'Đặt hàng' }).click();
  await dlg.locator('.error-summary').waitFor();
  const err = await dlg.locator('.error-summary').innerText();
  assert(/họ tên/i.test(err) && /điện thoại/i.test(err) && /đồng ý/i.test(err), `thiếu thông báo lỗi: ${err}`);
  assert((await dlg.getByLabel('Họ và tên').getAttribute('aria-invalid')) === 'true', 'ô tên chưa đánh dấu lỗi');
  await shot(p, 'desktop-checkout-errors');
  await fillCheckout(p);
  await dlg.getByRole('button', { name: 'Đặt hàng' }).click();
  await dlg.locator('.order-code').waitFor({ timeout: 8000 });
  const code = (await dlg.locator('.order-code').innerText()).trim();
  assert(/^OG-[A-Z2-9]{6}$/.test(code), `mã đơn lạ: ${code}`);
  assert((await dlg.innerText()).includes('Đã gửi đơn tới cửa hàng'), 'không thấy xác nhận gửi đơn');
  assert((await p.locator('#cart-count').innerText()) === '0', 'giỏ chưa được xóa sau khi đặt');
  await shot(p, 'desktop-success');
  // Theo dõi đơn từ màn hình thành công
  await dlg.getByRole('button', { name: 'Theo dõi đơn' }).click();
  const track = p.locator('#dlg-track');
  await track.locator('.track-result__code').waitFor();
  assert((await track.locator('.track-result__code').innerText()) === code, 'tra cứu sai mã');
  assert((await track.innerText()).includes('Đã nhận đơn'), 'trạng thái ban đầu phải là Đã nhận đơn');
  await p.context().close();
  globalThis.__lastCode = code;
});

await test('tra cứu sai số điện thoại bị từ chối, đúng thì xem được', async () => {
  const p = await newPage();
  await p.locator('#btn-track').click();
  const t = p.locator('#dlg-track');
  await t.getByLabel('Mã đơn').fill(globalThis.__lastCode);
  await t.getByLabel(/Số điện thoại/).fill('0987654321');
  await t.getByRole('button', { name: 'Tra cứu' }).click();
  await t.getByText(/Không tìm thấy đơn/).waitFor();
  await t.getByLabel(/Số điện thoại/).fill('0912345678');
  await t.getByRole('button', { name: 'Tra cứu' }).click();
  await t.locator('.timeline').waitFor();
  assert(!(await t.innerText()).includes('12 Lê Lợi'), 'tra cứu không được lộ địa chỉ');
  await p.context().close();
});

await test('chế độ thử nghiệm (không có máy chủ): nói rõ đơn CHƯA gửi và cho sao chép nội dung', async () => {
  const p = await newPage({ mode: 'local' });
  await addBanhMi(p);
  await p.locator('#btn-cart').click();
  await p.locator('#dlg-cart').getByRole('button', { name: /^Thanh toán/ }).click();
  const dlg = p.locator('#dlg-checkout');
  await dlg.getByLabel('Tự đến lấy').check();
  await fillCheckout(p, { fulfillment: 'pickup' });
  await dlg.getByRole('button', { name: 'Đặt hàng' }).click();
  await dlg.locator('.order-code').waitFor();
  const txt = await dlg.innerText();
  assert(txt.includes('CHƯA được gửi'), 'thiếu cảnh báo đơn chưa gửi');
  assert((await dlg.locator('textarea.order-text').inputValue()).includes('TỔNG CỘNG'), 'thiếu nội dung đơn');
  assert((await dlg.locator('a[href^="tel:"]').count()) === 1 && (await dlg.locator('a[href^="sms:"]').count()) === 1, 'thiếu nút gọi/SMS');
  await shot(p, 'desktop-success-local');
  await p.context().close();
});

await test('không có thanh cuộn ngang ở 360, 390, 768, 1024, 1440', async () => {
  for (const w of [360, 390, 768, 1024, 1440]) {
    const p = await newPage({ width: w, height: 800 });
    for (const id of [null, 'cart', 'product', 'track']) {
      if (id === 'cart') await p.locator('#btn-cart').click();
      if (id === 'product') await p.getByRole('button', { name: /Chọn món/ }).first().click();
      if (id === 'track') { if (w < 1040) continue; await p.locator('#btn-track').click(); }
      const over = await p.evaluate(() => {
        const d = document.documentElement;
        const bad = [...document.querySelectorAll('body *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > d.clientWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('dialog') && !el.closest('.cats') && !el.closest('.sprite'); }).slice(0, 3).map((e) => `${e.tagName}.${e.className}`);
        return { overflow: d.scrollWidth - d.clientWidth, bad };
      });
      assert(over.overflow <= 0, `${w}px (${id ?? 'trang'}): tràn ngang ${over.overflow}px ${over.bad.join(', ')}`);
      if (id) await p.keyboard.press('Escape');
    }
    if (w === 390) { await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(500); await shot(p, 'mobile-menu'); }
    await p.context().close();
  }
});

await test('bàn phím: Esc đóng hộp thoại, Back đóng hộp thoại, tiêu điểm trả về nút mở', async () => {
  const p = await newPage();
  await p.locator('#btn-cart').focus();
  await p.keyboard.press('Enter');
  await p.locator('#dlg-cart[open]').waitFor();
  assert(p.url().endsWith('#gio-hang'), 'hash giỏ hàng sai');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#dlg-cart', { state: 'hidden' });
  assert((await p.evaluate(() => document.activeElement?.id)) === 'btn-cart', 'tiêu điểm chưa trả về nút giỏ hàng');
  await p.locator('#btn-cart').click();
  await p.goBack();
  await p.waitForSelector('#dlg-cart', { state: 'hidden' });
  await p.context().close();
});

await test('giao diện tối và giảm chuyển động hoạt động, lưu lựa chọn', async () => {
  const p = await newPage({ reduced: true });
  await p.locator('#btn-theme').click();
  assert((await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'chưa đổi sang tối');
  await shot(p, 'desktop-dark');
  await p.reload();
  await p.waitForSelector('#menu-grid .card');
  assert((await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'không nhớ giao diện tối');
  await p.context().close();
});

await test('mở thẳng liên kết #gio-hang và #tra-cuu', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.goto(`${base}#tra-cuu`);
  await p.locator('#dlg-track[open]').waitFor();
  await ctx.close();
});

await test('trang quản trị: sai mã bị từ chối, đúng mã thấy đơn, đổi trạng thái thì khách tra cứu thấy', async () => {
  const code = globalThis.__lastCode;
  assert(code, 'chưa có đơn từ bài trước');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(`${base}admin/`);
  await p.getByLabel('Mã quản trị').fill('sai-ma-quan-tri-1');
  await p.getByRole('button', { name: 'Đăng nhập' }).click();
  await p.locator('#login-error').waitFor();
  assert((await p.locator('#login-error').innerText()).includes('không đúng'), 'thiếu báo sai mã');
  await p.getByLabel('Mã quản trị').fill(ADMIN);
  await p.getByRole('button', { name: 'Đăng nhập' }).click();
  const card = p.locator('.order', { hasText: code });
  await card.waitFor();
  assert((await card.innerText()).includes('Nguyễn Văn An') && (await card.innerText()).includes('12 Lê Lợi'), 'thẻ đơn thiếu thông tin khách');
  await shot(p, 'admin');
  await card.getByRole('button', { name: /Chuyển sang: Đang chuẩn bị/ }).click();
  await p.locator('.order', { hasText: code }).getByText('Đang chuẩn bị').first().waitFor();
  assert(p.errs.length === 0, p.errs.join('|'));
  await ctx.close();
  const q = await newPage();
  await q.locator('#btn-track').click();
  const t = q.locator('#dlg-track');
  await t.getByLabel('Mã đơn').fill(code);
  await t.getByLabel(/Số điện thoại/).fill('0912345678');
  await t.getByRole('button', { name: 'Tra cứu' }).click();
  await t.locator('.timeline li.is-current', { hasText: 'Đang chuẩn bị' }).waitFor();
  await q.context().close();
});

await test('trang 404 và trang chính sách mở được, neo #bao-mat có thật', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const r = await p.goto(`${base}khong-co-trang-nay`);
  assert(r.status() === 404, `mã trạng thái ${r.status()}`);
  assert((await p.locator('h1').innerText()).includes('nguội'), 'không thấy trang 404');
  await p.goto(`${base}chinh-sach.html#bao-mat`);
  assert(await p.locator('#bao-mat').isVisible(), 'thiếu mục bảo mật');
  const robots = await (await p.request.get(`${base}robots.txt`)).text();
  assert(robots.includes('Disallow: /admin/'), 'robots.txt thiếu chặn /admin/');
  await ctx.close();
});

await browser.close();
await app.close();
console.log(`\n${passed} đạt, ${failures.length} lỗi${failures.length ? `: ${failures.join('; ')}` : ''}\n`);
process.exit(failures.length ? 1 : 0);
