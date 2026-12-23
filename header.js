// @ts-check
// Đầu trang: chuyển giao diện sáng/tối, menu điện thoại, làm nổi mục đang xem, trạng thái mở cửa, số món trong giỏ.

import { $, $$ } from '../lib/dom.js';
import { openStatus } from '../core/hours.js';

const SECTIONS = ['thuc-don', 'quy-trinh', 'giao-hang', 'hoi-dap', 'lien-he'];

/** @param {import('../core/catalog.js').Catalog|null} initialCatalog  có thể null khi dữ liệu chưa tải xong; gọi setCatalog sau */
export function initHeader(initialCatalog = null) {
  let catalog = initialCatalog;
  const root = document.documentElement;
  const header = /** @type {HTMLElement} */ ($('.site-header'));

  /* Giao diện sáng/tối */
  const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const themeButtons = [$('#btn-theme'), $('#btn-theme-m')].filter(Boolean);
  function paintThemeButtons() {
    const dark = isDark();
    for (const btn of themeButtons) {
      const use = btn?.querySelector('use');
      use?.setAttribute('href', dark ? '#i-sun' : '#i-moon');
      if (btn?.id === 'btn-theme') btn.setAttribute('aria-label', dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
    }
  }
  for (const btn of themeButtons) {
    btn?.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('og.theme', next); } catch { /* trình duyệt chặn lưu trữ: lần sau theo hệ điều hành */ }
      paintThemeButtons();
    });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintThemeButtons);
  paintThemeButtons();

  /* Menu điện thoại */
  const menuBtn = /** @type {HTMLButtonElement} */ ($('#btn-menu'));
  const mobileNav = /** @type {HTMLElement} */ ($('#mobile-nav'));
  const setMenu = (open) => {
    mobileNav.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
    menuBtn.querySelector('use')?.setAttribute('href', open ? '#i-close' : '#i-menu');
    mobileNav.toggleAttribute('inert', !open);
  };
  setMenu(false);
  menuBtn.addEventListener('click', () => setMenu(!mobileNav.classList.contains('is-open')));
  for (const a of $$('.mobile-nav__link')) a.addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mobileNav.classList.contains('is-open')) { setMenu(false); menuBtn.focus(); }
  });
  matchMedia('(min-width: 1040px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

  /* Bóng đổ khi cuộn */
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* Làm nổi mục menu theo phần đang xem */
  if ('IntersectionObserver' in window) {
    const links = new Map($$('.nav__link').map((a) => [a.getAttribute('href')?.slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const [id, a] of links) {
          if (id === entry.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        }
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const id of SECTIONS) { const el = document.getElementById(id); if (el) io.observe(el); }
  }

  /* Trạng thái mở cửa, làm mới mỗi phút */
  const pill = $('#open-status');
  const mobileStatus = $('#open-status-mobile');
  function paintStatus() {
    if (!catalog) return;
    const s = openStatus(catalog.shop);
    if (pill) {
      pill.setAttribute('data-open', String(s.open));
      const text = pill.querySelector('.status-pill__text');
      if (text) text.textContent = s.label;
    }
    if (mobileStatus) mobileStatus.textContent = s.label;
  }
  paintStatus();
  window.setInterval(paintStatus, 60000);

  /* Số món trên nút giỏ hàng */
  const cartBtn = /** @type {HTMLElement} */ ($('#btn-cart'));
  const countEl = /** @type {HTMLElement} */ ($('#cart-count'));
  let last = 0;
  return {
    /** @param {import('../core/catalog.js').Catalog} c */
    setCatalog(c) { catalog = c; paintStatus(); },
    /** @param {number} n */
    setCartCount(n) {
      countEl.textContent = String(n);
      cartBtn.setAttribute('aria-label', n ? `Mở giỏ hàng, ${n} món` : 'Mở giỏ hàng, chưa có món nào');
      if (n > last) {
        cartBtn.classList.remove('is-bump');
        void cartBtn.offsetWidth; // khởi động lại hoạt ảnh
        cartBtn.classList.add('is-bump');
      }
      last = n;
    },
  };
}
