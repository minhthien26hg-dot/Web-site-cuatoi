// @ts-check
// Bọc localStorage an toàn: nếu bị chặn (chế độ riêng tư, iframe) thì dùng bộ nhớ tạm trong trang.

/**
 * @typedef {{get:(key:string,fallback?:any)=>any,set:(key:string,value:any)=>void,remove:(key:string)=>void}} Store
 */

/**
 * @param {Storage|null|undefined} [backend]
 * @returns {Store}
 */
export function createStore(backend) {
  /** @type {Map<string,string>} */
  const memory = new Map();
  /** @type {Storage|null} */
  let area = null;
  try {
    area = backend === undefined ? globalThis.localStorage : backend;
    if (area) {
      area.setItem('__probe__', '1');
      area.removeItem('__probe__');
    }
  } catch {
    area = null;
  }
  return {
    get(key, fallback = null) {
      try {
        const raw = area ? area.getItem(key) : memory.get(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      const raw = JSON.stringify(value);
      try {
        if (area) area.setItem(key, raw);
        else memory.set(key, raw);
      } catch {
        memory.set(key, raw);
      }
    },
    remove(key) {
      try {
        if (area) area.removeItem(key);
      } catch { /* bỏ qua */ }
      memory.delete(key);
    },
  };
}
