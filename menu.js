// @ts-check
// Thực đơn: tìm kiếm không dấu, lọc theo nhóm, món chay, sắp xếp; có khung chờ khi tải và màn hình lỗi có nút thử lại.

import { $, h, clear, debounce, announce } from '../lib/dom.js';
import { formatVND, normalizeText } from '../lib/format.js';
import { productArtHtml } from './art.js';
import { icon } from './icons.js';
import { reveal } from './effects.js';
import { productTags } from './widgets.js';

const grid = () => /** @type {HTMLElement} */ ($('#menu-grid'));
const stateBox = () => /** @type {HTMLElement} */ ($('#menu-state'));

/** Hiện các thẻ khung chờ trong lúc tải dữ liệu. */
export function showMenuSkeleton(count = 6) {
  const g = grid();
  g.setAttribute('aria-busy', 'true');
  stateBox().hidden = true;
  clear(g);
  for (let i = 0; i < count; i += 1) {
    g.append(h('li', { class: 'card card--skeleton', 'aria-hidden': 'true' },
      h('div', { class: 'card__art' }, h('div', { class: 'skeleton' })),
      h('div', { class: 'card__body' },
        h('div', { class: 'skeleton' }, h('span', { class: 'sr-only' }, ' ')),
        h('div', { class: 'skeleton' }, h('span', { class: 'sr-only' }, ' ')),
        h('div', { class: 'skeleton' }, h('span', { class: 'sr-only' }, ' ')))));
  }
  const count0 = $('#menu-count');
  if (count0) count0.textContent = 'Đang tải thực đơn...';
}

/** @param {string} message @param {()=>void} retry */
export function showMenuError(message, retry) {
  const g = grid();
  g.setAttribute('aria-busy', 'false');
  clear(g);
  const box = stateBox();
  box.hidden = false;
  clear(box);
  box.append(icon('alert'), h('h3', null, 'Chưa tải được thực đơn'), h('p', null, message),
    h('button', { class: 'btn btn--primary', type: 'button', onClick: () => { retry(); } }, 'Thử lại'));
  const c = $('#menu-count');
  if (c) c.textContent = '';
}

/**
 * @param {{catalog:import('../core/catalog.js').Catalog, openProduct:(id:string)=>void, quickAdd:(id:string)=>void}} deps
 */
export function initMenu({ catalog, openProduct, quickAdd }) {
  const search = /** @type {HTMLInputElement} */ ($('#menu-search'));
  const clearBtn = /** @type {HTMLButtonElement} */ ($('#menu-search-clear'));
  const catsBox = /** @type {HTMLElement} */ ($('#menu-cats'));
  const veg = /** @type {HTMLButtonElement} */ ($('#filter-veg'));
  const sort = /** @type {HTMLSelectElement} */ ($('#menu-sort'));
  const count = /** @type {HTMLElement} */ ($('#menu-count'));

  const view = { query: '', category: 'all', veg: false, sort: 'featured' };
  const index = new Map(catalog.products.filter((p) => p.available !== false).map((p) => [
    p.id, normalizeText([p.name, p.description, ...p.ingredients, catalog.categories.find((c) => c.id === p.category)?.label ?? ''].join(' ')),
  ]));

  // Nút nhóm món
  clear(catsBox);
  const catButtons = [{ id: 'all', label: 'Tất cả' }, ...catalog.categories].map((c) => {
    const btn = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c.id === 'all'), dataset: { cat: c.id } }, c.label);
    btn.addEventListener('click', () => setCategory(c.id));
    catsBox.append(btn);
    return btn;
  });

  function setCategory(id) {
    view.category = id;
    for (const b of catButtons) b.setAttribute('aria-pressed', String(b.dataset.cat === id));
    render();
  }

  /** Mở thực đơn ở một nhóm (dùng cho liên kết "Combo tiết kiệm"). */
  function filterTo(id) {
    if (id !== 'all' && !catalog.categories.some((c) => c.id === id)) return;
    search.value = '';
    view.query = '';
    clearBtn.hidden = true;
    setCategory(id);
  }

  function visible() {
    const q = normalizeText(view.query);
    const words = q.split(' ').filter(Boolean);
    const list = catalog.products.filter((p) => {
      if (p.available === false) return false;
      if (view.category !== 'all' && p.category !== view.category) return false;
      if (view.veg && !p.vegetarian) return false;
      if (words.length) {
        const hay = index.get(p.id) ?? '';
        return words.every((w) => hay.includes(w));
      }
      return true;
    });
    const catOrder = new Map(catalog.categories.map((c, i) => [c.id, i]));
    const byName = (a, b) => a.name.localeCompare(b.name, 'vi');
    switch (view.sort) {
      case 'price-asc': return list.sort((a, b) => a.price - b.price || byName(a, b));
      case 'price-desc': return list.sort((a, b) => b.price - a.price || byName(a, b));
      case 'name': return list.sort(byName);
      default: return list.sort((a, b) => Number(b.featured) - Number(a.featured) || (catOrder.get(a.category) ?? 0) - (catOrder.get(b.category) ?? 0));
    }
  }

  /** @param {import('../core/catalog.js').Product} p */
  function card(p) {
    const hasOptions = (p.options ?? []).length > 0;
    const art = h('div', { class: 'card__art' });
    art.innerHTML = productArtHtml(p); // chuỗi do mã nguồn tự dựng từ giá trị đã kiểm tra, không chứa văn bản người dùng
    const title = h('h3', { class: 'card__title' }, p.name);
    const li = h('li', { class: 'card', 'data-reveal': '' },
      art,
      h('div', { class: 'card__body' },
        h('div', { class: 'card__tags' }, ...productTags(p)),
        title,
        h('p', { class: 'card__desc' }, p.description),
        h('div', { class: 'card__foot' },
          h('span', { class: 'card__price' }, formatVND(p.price)),
          h('button', {
            class: 'btn btn--primary btn--sm', type: 'button',
            'aria-label': `${hasOptions ? 'Chọn món' : 'Thêm vào giỏ'} ${p.name}, ${formatVND(p.price)}`,
            onClick: () => (hasOptions ? openProduct(p.id) : quickAdd(p.id)),
          }, icon(hasOptions ? 'plus' : 'bag'), hasOptions ? 'Chọn món' : 'Thêm'))));
    return li;
  }

  function render() {
    const list = visible();
    const g = grid();
    g.setAttribute('aria-busy', 'false');
    clear(g);
    const box = stateBox();
    box.hidden = list.length > 0;
    clear(box);
    if (!list.length) {
      box.append(icon('search'), h('h3', null, 'Không tìm thấy món phù hợp'),
        h('p', null, 'Thử bỏ bớt bộ lọc hoặc tìm bằng từ khóa khác, ví dụ "heo quay", "chay", "cà phê".'),
        h('button', { class: 'btn btn--secondary', type: 'button', onClick: resetAll }, 'Xóa bộ lọc'));
    }
    for (const p of list) {
      const el = card(p);
      g.append(el);
      reveal(el);
    }
    const text = list.length ? `Hiển thị ${list.length} món` : 'Không có món nào';
    count.textContent = text;
    announce(text);
  }

  function resetAll() {
    search.value = '';
    view.query = '';
    view.veg = false;
    view.sort = 'featured';
    sort.value = 'featured';
    veg.setAttribute('aria-pressed', 'false');
    clearBtn.hidden = true;
    setCategory('all');
  }

  const onSearch = debounce(() => { view.query = search.value; render(); }, 140);
  search.addEventListener('input', () => { clearBtn.hidden = !search.value; onSearch(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { search.value = ''; clearBtn.hidden = true; view.query = ''; render(); } });
  clearBtn.addEventListener('click', () => { search.value = ''; clearBtn.hidden = true; view.query = ''; render(); search.focus(); });
  veg.addEventListener('click', () => {
    view.veg = !view.veg;
    veg.setAttribute('aria-pressed', String(view.veg));
    render();
  });
  sort.addEventListener('change', () => { view.sort = sort.value; render(); });

  render();
  return { filterTo, render };
}
