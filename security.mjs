// Giới hạn tần suất, tiêu đề bảo mật, so sánh token an toàn.
import crypto from 'node:crypto';

/**
 * Bộ đếm theo cửa sổ thời gian, lưu trong bộ nhớ (đủ cho một máy chủ nhỏ).
 * @param {{windowMs:number,max:number}} opts
 */
export function createRateLimiter({ windowMs, max }) {
  /** @type {Map<string,{count:number,reset:number}>} */
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, Math.min(windowMs, 60000));
  timer.unref();
  return {
    /** @param {string} key */
    hit(key, now = Date.now()) {
      let entry = hits.get(key);
      if (!entry || entry.reset <= now) {
        entry = { count: 0, reset: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      return { allowed: entry.count <= max, retryAfterSec: Math.ceil((entry.reset - now) / 1000) };
    },
    stop: () => clearInterval(timer),
  };
}

/** So sánh hai chuỗi bí mật mà không lộ độ dài hay vị trí khác biệt qua thời gian phản hồi. */
export function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** @param {import('node:http').ServerResponse} res @param {boolean} secure */
export function setSecurityHeaders(res, secure) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
