// @ts-check
// Điền dữ liệu cửa hàng (store.json) vào các phần tĩnh của trang để chỉ phải sửa thông tin ở một nơi.

import { $, $$, h, clear } from '../lib/dom.js';
import { formatVND } from '../lib/format.js';
import { DAY_LABELS, DAY_ORDER, openStatus, zonedParts } from '../core/hours.js';
import { icon } from './icons.js';

const digits = (s) => String(s ?? '').replace(/\D/g, '');
const safeUrl = (u) => (/^https?:\/\//i.test(String(u)) ? String(u) : '');

/** @param {import('../core/catalog.js').Catalog} catalog */
function textValues(catalog, now) {
  const { shop, delivery } = catalog;
  const today = shop.hours[zonedParts(now, shop.timezone).dayKey];
  return {
    'shop.name': shop.name,
    'shop.tagline': shop.tagline,
    'shop.phone': shop.phone,
    'shop.address': shop.address,
    'shop.email': shop.email ?? '',
    'delivery.eta': `${delivery.etaMinutes[0]} đến ${delivery.etaMinutes[1]} phút`,
    'delivery.freeOver': formatVND(delivery.freeOver),
    'delivery.minOrder': formatVND(delivery.minOrder),
    'delivery.lead': `${delivery.leadMinutes} phút`,
    'delivery.feeFrom': formatVND(Math.min(...delivery.zones.map((z) => z.fee))),
    'delivery.maxItems': String(delivery.maxItems),
    'hours.today': today ? `Hôm nay mở ${today[0]} đến ${today[1]}` : 'Hôm nay cửa hàng nghỉ',
    year: String(now.getFullYear()),
  };
}

/** @param {import('../core/catalog.js').Catalog} catalog */
export function bindStatic(catalog, now = new Date()) {
  const values = textValues(catalog, now);
  for (const el of $$('[data-bind]')) {
    const v = values[/** @type {HTMLElement} */ (el).dataset.bind ?? ''];
    if (v !== undefined) el.textContent = v;
  }
  const { shop } = catalog;
  const hrefs = {
    tel: `tel:${digits(shop.phone)}`,
    mailto: shop.email ? `mailto:${shop.email}` : '',
    maps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.address)}`,
  };
  for (const el of $$('[data-bind-href]')) {
    const href = hrefs[/** @type {HTMLElement} */ (el).dataset.bindHref ?? ''];
    if (href) el.setAttribute('href', href);
  }
  const email = $('#contact-email');
  if (email) /** @type {HTMLElement} */ (email).hidden = !shop.email;
  const sample = $('#sample-note');
  if (sample) /** @type {HTMLElement} */ (sample).hidden = !shop.isSample;
  for (const btn of $$('[data-copy="shop.phone"]')) btn.setAttribute('data-copy-value', shop.phone);
}

/** Bảng giờ mở cửa, tô đậm hôm nay, cập nhật trạng thái mở/đóng. */
export function renderHours(catalog, now = new Date()) {
  const { shop } = catalog;
  const body = $('#hours-table tbody');
  if (!body) return;
  const todayKey = zonedParts(now, shop.timezone).dayKey;
  clear(body);
  for (const key of DAY_ORDER) {
    const hrs = shop.hours[key];
    body.append(h('tr', { class: key === todayKey ? 'is-today' : '', ...(key === todayKey ? { 'aria-current': 'date' } : {}) },
      h('td', null, DAY_LABELS[key]),
      h('td', null, hrs ? `${hrs[0]} - ${hrs[1]}` : 'Nghỉ')));
  }
  const note = $('#hours-status');
  if (note) note.textContent = openStatus(shop, now).label;
}

/** Ba thẻ giải thích cách nhận hàng và thanh toán, lấy số liệu từ cấu hình. */
export function renderDeliveryCards(catalog) {
  const root = $('#delivery-cards');
  if (!root) return;
  const { delivery, shop, promos } = catalog;
  const card = (iconName, title, items) => h('article', { class: 'info-card', 'data-reveal': '' },
    h('div', { class: 'info-card__icon' }, icon(iconName)),
    h('h3', null, title),
    h('ul', null, items.map((i) => h('li', null, i))));
  clear(root);
  root.append(
    card('bike', 'Giao tận nơi', [
      h('span', null, 'Giao dự kiến ', h('b', null, `${delivery.etaMinutes[0]} đến ${delivery.etaMinutes[1]} phút`)),
      ...delivery.zones.map((z) => h('span', null, `${z.label}: `, h('b', null, formatVND(z.fee)))),
      h('span', null, 'Miễn phí giao cho đơn từ ', h('b', null, formatVND(delivery.freeOver))),
      h('span', null, 'Đơn giao tối thiểu ', h('b', null, formatVND(delivery.minOrder))),
    ]),
    card('bag', 'Tự đến lấy', [
      h('span', null, 'Không mất phí giao hàng'),
      h('span', null, 'Lấy ngay khi cửa hàng đang mở, hoặc hẹn giờ trước ', h('b', null, `${delivery.leadMinutes} phút`)),
      h('span', null, shop.address),
    ]),
    card('wallet', 'Thanh toán và ưu đãi', [
      h('span', null, 'Tiền mặt khi nhận hàng'),
      ...(shop.bank ? [h('span', null, 'Chuyển khoản ngân hàng')] : []),
      ...promos.map((p) => h('span', null, h('b', null, p.code), `: ${p.label}`)),
    ]),
  );
}

/** Liên hệ ở chân trang, chỉ hiện những kênh đã khai báo. */
export function renderFooterContact(catalog) {
  const list = $('#footer-contact');
  if (!list) return;
  const { shop } = catalog;
  clear(list);
  const row = (iconName, child) => h('li', null, icon(iconName), child);
  list.append(row('phone', h('a', { href: `tel:${digits(shop.phone)}` }, shop.phone)));
  if (shop.email) list.append(row('mail', h('a', { href: `mailto:${shop.email}` }, shop.email)));
  list.append(row('pin', h('span', null, shop.address)));
  if (shop.zalo) list.append(row('chat', h('a', { href: `https://zalo.me/${digits(shop.zalo)}`, target: '_blank', rel: 'noopener' }, 'Nhắn Zalo')));
  const labels = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
  for (const [key, label] of Object.entries(labels)) {
    const url = safeUrl(shop.social?.[key]);
    if (url) list.append(row('arrow-right', h('a', { href: url, target: '_blank', rel: 'noopener' }, label)));
  }
}

/** Dữ liệu có cấu trúc cho công cụ tìm kiếm. Bỏ qua khi còn là dữ liệu mẫu để không đăng thông tin giả. */
export function injectStructuredData(catalog) {
  const { shop } = catalog;
  if (shop.isSample || $('script[type="application/ld+json"]')) return;
  const dayNames = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: shop.name,
    description: shop.tagline,
    telephone: shop.phone,
    ...(shop.email ? { email: shop.email } : {}),
    address: { '@type': 'PostalAddress', streetAddress: shop.address, addressCountry: 'VN' },
    servesCuisine: 'Vietnamese',
    url: location.origin + location.pathname,
    hasMenu: `${location.origin}${location.pathname}#thuc-don`,
    openingHoursSpecification: DAY_ORDER.filter((d) => shop.hours[d]).map((d) => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: dayNames[d], opens: shop.hours[d]?.[0], closes: shop.hours[d]?.[1],
    })),
  };
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(data);
  document.head.append(script);
}
