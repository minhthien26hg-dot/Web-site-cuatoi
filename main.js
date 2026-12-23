// @ts-check
// Điểm khởi động của trang: tải dữ liệu, dựng thực đơn, nối các nút với giỏ hàng, thanh toán và tra cứu đơn.

import { $, $$, copyText } from './lib/dom.js';
import { createStore } from './lib/storage.js';
import { createCart } from './core/cart.js';
import { loadCatalog } from './services/catalog.js';
import { createOrderService, detectMode } from './services/orders.js';
import { bindStatic, renderHours, renderDeliveryCards, renderFooterContact, injectStructuredData } from './ui/bind.js';
import { initHeader } from './ui/header.js';
import { initReveal, initFaq } from './ui/effects.js';
import { heroArtSvg } from './ui/art.js';
import { initMenu, showMenuSkeleton, showMenuError } from './ui/menu.js';
import { initProductDialog } from './ui/product-dialog.js';
import { initCartDrawer } from './ui/cart-drawer.js';
import { initCheckout } from './ui/checkout.js';
import { initTracker } from './ui/tracker.js';
import { toast } from './ui/toast.js';

const store = createStore();
const header = initHeader(null);
initFaq();

const heroBox = $('#hero-art');
if (heroBox) heroBox.innerHTML = heroArtSvg(); // chuỗi cố định trong mã nguồn, không chứa dữ liệu người dùng

async function boot() {
  showMenuSkeleton();
  /** @type {import('./core/catalog.js').Catalog} */
  let catalog;
  /** @type {'api'|'local'} */
  let mode;
  try {
    [catalog, mode] = await Promise.all([loadCatalog(), detectMode()]);
  } catch (err) {
    showMenuError(err instanceof Error ? err.message : 'Đã có lỗi khi tải dữ liệu.', boot);
    initReveal();
    return;
  }

  bindStatic(catalog);
  renderHours(catalog);
  renderDeliveryCards(catalog);
  renderFooterContact(catalog);
  injectStructuredData(catalog);
  header.setCatalog(catalog);
  window.setInterval(() => renderHours(catalog), 60000);

  const cart = createCart({ store, maxQty: catalog.delivery.maxQtyPerLine });
  const removed = cart.reconcile(catalog);
  if (removed) toast(`${removed} món trong giỏ không còn trong thực đơn nên đã được bỏ ra.`, { type: 'error' });
  cart.subscribe(() => header.setCartCount(cart.count()));
  header.setCartCount(cart.count());

  const orders = createOrderService({ mode, catalog, store });
  const product = initProductDialog({ catalog, cart });
  const menu = initMenu({ catalog, openProduct: product.open, quickAdd: product.quickAdd });

  /** @type {ReturnType<typeof initCartDrawer>} */
  let drawer;
  /** @type {ReturnType<typeof initCheckout>} */
  let checkout;
  const tracker = initTracker({ catalog, orders });
  drawer = initCartDrawer({
    catalog, cart,
    onCheckout: () => checkout.open(),
    onBrowse: () => { location.hash = 'thuc-don'; },
  });
  checkout = initCheckout({
    catalog, cart, orders, store,
    onBackToCart: () => drawer.open(),
    onTrack: (code, phone) => tracker.open({ code, phone }),
  });

  const closeMobileMenu = () => {
    const btn = /** @type {HTMLElement|null} */ ($('#btn-menu'));
    if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
  };
  $('#btn-cart')?.addEventListener('click', () => drawer.open());
  for (const id of ['btn-track', 'btn-track-m']) {
    $(`#${id}`)?.addEventListener('click', () => { closeMobileMenu(); tracker.open(); });
  }
  for (const link of $$('[data-filter-link]')) {
    link.addEventListener('click', () => menu.filterTo(/** @type {HTMLElement} */ (link).dataset.filterLink ?? 'all'));
  }
  for (const btn of $$('[data-copy]')) {
    btn.addEventListener('click', async () => {
      const value = /** @type {HTMLElement} */ (btn).dataset.copyValue ?? '';
      toast((await copyText(value)) ? 'Đã sao chép' : 'Không sao chép được, hãy chọn số và chép thủ công.');
    });
  }

  /** Mở hộp thoại theo phần #hash của địa chỉ (liên kết chia sẻ, nút Tiến/Lùi). */
  function route() {
    const hash = location.hash.slice(1);
    if (hash === 'gio-hang' && !drawer.isOpen()) drawer.open();
    else if (hash === 'thanh-toan') { if (cart.count() > 0) checkout.open(); else drawer.open(); }
    else if (hash === 'tra-cuu') tracker.open();
  }
  window.addEventListener('hashchange', route);
  route();

  initReveal();
}

boot();
