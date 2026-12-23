// Đọc cấu hình từ biến môi trường và file .env (không cần gói dotenv).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Nạp file .env nếu có. Biến đã đặt sẵn trong môi trường luôn được ưu tiên. */
export function loadEnvFile(file = path.join(ROOT, '.env'), env = process.env) {
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (env[key] === undefined) env[key] = value;
  }
}

/**
 * @param {Record<string,string|undefined>} [env]
 * @param {Partial<ReturnType<typeof readConfig>>} [overrides]
 */
export function readConfig(env = process.env, overrides = {}) {
  const { adminToken: tokenOverride, ...rest } = overrides;
  const adminToken = tokenOverride ?? env.ADMIN_TOKEN ?? '';
  return {
    root: ROOT,
    publicDir: path.join(ROOT, 'public'),
    storeFile: path.join(ROOT, 'public', 'data', 'store.json'),
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '127.0.0.1',
    dataDir: path.resolve(ROOT, env.DATA_DIR ?? '.data'),
    allowedOrigin: env.ALLOWED_ORIGIN ?? '',
    trustProxy: env.TRUST_PROXY === '1',
    /** Số đơn tối đa mỗi địa chỉ IP trong 10 phút. */
    maxOrdersPer10Min: 10,
    ...rest,
    // Chỉ bật trang quản trị khi token đủ dài, dù token đến từ .env hay từ nơi khác,
    // để không vô tình mở cửa với mật khẩu yếu.
    adminToken: adminToken.length >= 12 ? adminToken : '',
    adminTokenTooShort: adminToken.length > 0 && adminToken.length < 12,
  };
}
