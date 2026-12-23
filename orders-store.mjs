// Lưu đơn hàng vào một file JSON. Ghi theo hàng đợi và đổi tên file để không bao giờ để file dở dang.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ I, O, 0, 1 cho dễ đọc qua điện thoại

export function randomCode(prefix) {
  let s = '';
  for (let i = 0; i < 6; i += 1) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `${prefix}-${s}`;
}

export class OrdersStore {
  /** @param {string} dir */
  constructor(dir) {
    this.file = path.join(dir, 'orders.json');
    fs.mkdirSync(dir, { recursive: true });
    /** @type {Map<string, any>} */
    this.orders = new Map();
    this.queue = Promise.resolve();
    if (fs.existsSync(this.file)) {
      const list = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const o of list) this.orders.set(o.code, o);
    }
  }

  /** @param {string} code */
  get(code) {
    return this.orders.get(String(code).toUpperCase()) ?? null;
  }

  /** @param {string} requestId */
  findByRequestId(requestId) {
    for (const o of this.orders.values()) if (o.requestId === requestId) return o;
    return null;
  }

  /** @param {string} prefix @param {(code:string)=>any} build */
  create(prefix, build) {
    let code = randomCode(prefix);
    while (this.orders.has(code)) code = randomCode(prefix);
    const order = build(code);
    this.orders.set(code, order);
    this.persist();
    return order;
  }

  /** @param {string} code @param {(o:any)=>void} mutate */
  update(code, mutate) {
    const order = this.get(code);
    if (!order) return null;
    mutate(order);
    this.persist();
    return order;
  }

  /** @param {{status?:string,limit?:number}} [filter] */
  list({ status, limit = 200 } = {}) {
    return [...this.orders.values()]
      .filter((o) => !status || o.status === status)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, limit);
  }

  persist() {
    const data = JSON.stringify([...this.orders.values()], null, 2);
    this.queue = this.queue.then(async () => {
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmp, data, { mode: 0o600 });
      await fs.promises.rename(tmp, this.file);
    }).catch((err) => console.error('Không ghi được file đơn hàng:', err));
    return this.queue;
  }

  /** Chờ các lần ghi đang chạy hoàn tất (dùng khi tắt máy chủ và trong test). */
  flush() {
    return this.queue;
  }
}
