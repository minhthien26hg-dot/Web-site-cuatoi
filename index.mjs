// Máy chủ Node không cần gói ngoài: phục vụ website và API đơn hàng.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { loadEnvFile, readConfig } from './config.mjs';
import { setSecurityHeaders } from './security.mjs';
import { OrdersStore } from './orders-store.mjs';
import { createApi, createCatalogProvider } from './api.mjs';
import { createStaticHandler } from './static.mjs';

/**
 * Tạo ứng dụng (tách khỏi việc lắng nghe cổng để test được).
 * @param {Partial<ReturnType<typeof readConfig>>} [overrides]
 * @param {{now?:()=>Date}} [deps]
 */
export function createApp(overrides = {}, deps = {}) {
  const config = readConfig(process.env, overrides);
  const catalogs = createCatalogProvider(config.storeFile);
  const orders = new OrdersStore(config.dataDir);
  const handleApi = createApi({ config, catalogs, orders, now: deps.now });
  const serveStatic = createStaticHandler(config.publicDir);

  const server = http.createServer((req, res) => {
    const secure = config.trustProxy && req.headers['x-forwarded-proto'] === 'https';
    setSecurityHeaders(res, secure);
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      handleApi(req, res, url);
      return;
    }
    try {
      serveStatic(req, res, url);
    } catch (err) {
      console.error('Lỗi khi phục vụ file tĩnh:', err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Máy chủ gặp lỗi.');
    }
  });
  // Chống kết nối treo kéo dài.
  server.headersTimeout = 15000;
  server.requestTimeout = 30000;

  return {
    server,
    config,
    orders,
    /** @param {number} [port] */
    listen(port = config.port) {
      return new Promise((resolve) => {
        server.listen(port, config.host, () => resolve(/** @type {import('node:net').AddressInfo} */ (server.address()).port));
      });
    },
    async close() {
      await new Promise((resolve) => {
        server.close(() => resolve(undefined));
        server.closeIdleConnections();
        // Cho các yêu cầu đang chạy một khoảng ngắn, sau đó đóng hẳn để tắt máy chủ không bị treo.
        setTimeout(() => server.closeAllConnections(), 1000).unref();
      });
      await orders.flush();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnvFile();
  const app = createApp();
  const { config } = app;
  app.listen().then((port) => {
    console.log(`\nWebsite đang chạy tại http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${port}`);
    console.log(`Nhận đơn hàng: bật. Dữ liệu đơn lưu trong: ${config.dataDir}`);
    if (config.adminToken) console.log(`Trang quản trị: http://localhost:${port}/admin/`);
    else if (config.adminTokenTooShort) console.log('Trang quản trị: TẮT (ADMIN_TOKEN phải dài ít nhất 12 ký tự).');
    else console.log('Trang quản trị: TẮT (đặt ADMIN_TOKEN trong file .env để bật).');
  });
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => app.close().then(() => process.exit(0)));
  }
}
