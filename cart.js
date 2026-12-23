// @ts-check
// Giỏ hàng: chỉ lưu id món, tùy chọn và số lượng. Giá luôn tính lại từ thực đơn hiện tại.

import { lineKey, normalizeOptions } from './pricing.js';
import { getProduct } from './catalog.js';

/**
 * @typedef {{key:string,productId:string,qty:number,options:Record<string,string[]>,note:string}} CartLine
 * @typedef {{lines:CartLine[],promoCode:string|null}} CartState
 */

const STORAGE_KEY = 'og.cart.v1';

/**
 * @param {{store:import('../lib/storage.js').Store,maxQty?:number}} deps
 */
export function createCart({ store, maxQty = 20 }) {
  /** @type {CartState} */
  let state = load();
  /** @type {Set<(s:CartState)=>void>} */
  const listeners = new Set();

  function load() {
    const saved = store.get(STORAGE_KEY, null);
    /** @type {CartState} */
    const empty = { lines: [], promoCode: null };
    if (!saved || !Array.isArray(saved.lines)) return empty;
    const lines = saved.lines
      .filter((l) => l && typeof l.productId === 'string' && Number.isInteger(l.qty) && l.qty > 0)
      .map((l) => {
        const options = normalizeOptions(l.options);
        const note = typeof l.note === 'string' ? l.note.slice(0, 80) : '';
        return { key: lineKey(l.productId, options, note), productId: l.productId, qty: Math.min(l.qty, maxQty), options, note };
      });
    return { lines, promoCode: typeof saved.promoCode === 'string' ? saved.promoCode : null };
  }

  /** @param {CartState} next */
  function commit(next) {
    state = next;
    store.set(STORAGE_KEY, state);
    for (const fn of listeners) fn(state);
  }

  return {
    getState: () => state,
    count: () => state.lines.reduce((n, l) => n + l.qty, 0),
    /** @param {(s:CartState)=>void} fn */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** @param {{productId:string,qty?:number,options?:Record<string,string[]|string>,note?:string}} item */
    add({ productId, qty = 1, options = {}, note = '' }) {
      const opts = normalizeOptions(options);
      const cleanNote = note.trim().slice(0, 80);
      const key = lineKey(productId, opts, cleanNote);
      const existing = state.lines.find((l) => l.key === key);
      const lines = existing
        ? state.lines.map((l) => (l.key === key ? { ...l, qty: Math.min(maxQty, l.qty + qty) } : l))
        : [...state.lines, { key, productId, qty: Math.min(maxQty, Math.max(1, qty)), options: opts, note: cleanNote }];
      commit({ ...state, lines });
    },
    /** @param {string} key @param {number} qty */
    setQty(key, qty) {
      const q = Math.min(maxQty, Math.floor(qty));
      const lines = q <= 0 ? state.lines.filter((l) => l.key !== key) : state.lines.map((l) => (l.key === key ? { ...l, qty: q } : l));
      commit({ ...state, lines });
    },
    /** @param {string} key */
    remove(key) {
      const index = state.lines.findIndex((l) => l.key === key);
      if (index < 0) return null;
      const line = state.lines[index];
      commit({ ...state, lines: state.lines.filter((l) => l.key !== key) });
      return { line, index };
    },
    /** Hoàn tác thao tác xóa. @param {CartLine} line @param {number} index */
    restore(line, index) {
      if (state.lines.some((l) => l.key === line.key)) return;
      const lines = [...state.lines];
      lines.splice(Math.min(index, lines.length), 0, line);
      commit({ ...state, lines });
    },
    clear() {
      commit({ lines: [], promoCode: null });
    },
    /** @param {string|null} code */
    setPromo(code) {
      commit({ ...state, promoCode: code ? code.trim().toUpperCase() : null });
    },
    /**
     * Loại các món không còn trong thực đơn.
     * @param {import('./catalog.js').Catalog} catalog
     * @returns {number} số dòng bị loại
     */
    reconcile(catalog) {
      const lines = state.lines.filter((l) => getProduct(catalog, l.productId));
      const removed = state.lines.length - lines.length;
      if (removed) commit({ ...state, lines });
      return removed;
    },
  };
}
