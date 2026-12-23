// Phục vụ file tĩnh trong public/: chống truy cập ra ngoài thư mục, ETag, nén gzip.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.xml', '.webmanifest']);

/** @param {string} publicDir */
export function createStaticHandler(publicDir) {
  const root = path.resolve(publicDir);
  /** @type {Map<string,{etag:string,buf:Buffer}>} */
  const gzipCache = new Map();

  /** Đổi đường dẫn URL thành đường dẫn file an toàn, hoặc null nếu không hợp lệ. */
  function resolve(urlPath) {
    let decoded;
    try {
      decoded = decodeURIComponent(urlPath);
    } catch {
      return null;
    }
    if (decoded.includes('\0')) return null;
    const rel = path.normalize(decoded).replace(/^([/\\])+/, '');
    const full = path.join(root, rel);
    if (full !== root && !full.startsWith(root + path.sep)) return null;
    if (rel.split(path.sep).some((part) => part.startsWith('.'))) return null; // chặn file ẩn
    return full;
  }

  function candidates(full) {
    return [full, `${full}.html`, path.join(full, 'index.html')];
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   */
  return function serve(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    const full = resolve(url.pathname);
    let file = null;
    let stat = null;
    if (full) {
      for (const c of candidates(full)) {
        try {
          const s = fs.statSync(c);
          if (s.isFile()) { file = c; stat = s; break; }
        } catch { /* thử ứng viên tiếp theo */ }
      }
    }
    let status = 200;
    if (!file || !stat) {
      status = 404;
      file = path.join(root, '404.html');
      try { stat = fs.statSync(file); } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Không tìm thấy trang.');
        return;
      }
    }
    const ext = path.extname(file).toLowerCase();
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      // Không có tên file băm nên luôn hỏi lại bằng ETag: sửa nội dung là thấy ngay, không bị kẹt cache cũ.
      'Cache-Control': ['.png', '.jpg', '.jpeg', '.webp', '.woff2', '.ico'].includes(ext) ? 'public, max-age=86400' : 'no-cache',
      ETag: etag,
      Vary: 'Accept-Encoding',
    };
    if (status === 200 && req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    let body = fs.readFileSync(file);
    if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) && body.length > 1024) {
      let hit = gzipCache.get(file);
      if (!hit || hit.etag !== etag) {
        hit = { etag, buf: zlib.gzipSync(body) };
        gzipCache.set(file, hit);
      }
      body = hit.buf;
      headers['Content-Encoding'] = 'gzip';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
