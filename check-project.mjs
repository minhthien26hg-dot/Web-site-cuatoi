// Kiểm tra tĩnh cả dự án: liên kết và tài nguyên có tồn tại, id không trùng, tham chiếu aria hợp lệ,
// import JS đúng đường dẫn, không có style/script nội tuyến (CSP), dữ liệu thực đơn hợp lệ.
// Chạy: npm run check

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const problems = [];
const bad = (file, msg) => problems.push(`${path.relative(ROOT, file)}: ${msg}`);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}
const files = walk(PUB);
const htmls = files.filter((f) => f.endsWith('.html'));
const idsOf = (src) => [...src.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const htmlIds = new Map(htmls.map((f) => [f, new Set(idsOf(readFileSync(f, 'utf8')))]));

/** Đường dẫn trong HTML -> file trong public/ (null nếu là liên kết ngoài). */
function resolveLocal(from, ref) {
  if (/^(https?:|mailto:|tel:|sms:|data:|javascript:)/i.test(ref)) return null;
  const [p] = ref.split('#')[0].split('?');
  if (!p) return from;
  const target = p.startsWith('/') ? path.join(PUB, p) : path.resolve(path.dirname(from), p);
  if (existsSync(target) && statSync(target).isDirectory()) return path.join(target, 'index.html');
  return existsSync(target) ? target : existsSync(`${target}.html`) ? `${target}.html` : target;
}

for (const file of htmls) {
  const src = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const ids = idsOf(src);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) bad(file, `id bị trùng: ${[...new Set(dup)].join(', ')}`);

  for (const m of src.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const ref = m[1];
    if (ref === '#' || ref === '') continue;
    const target = resolveLocal(file, ref);
    if (!target) continue;
    if (/^\/?api\//.test(ref)) continue;
    if (!existsSync(target)) { bad(file, `liên kết hỏng: ${ref}`); continue; }
    const hash = ref.split('#')[1];
    if (hash && target.endsWith('.html') && !(htmlIds.get(target)?.has(hash))) bad(file, `neo không tồn tại: ${ref}`);
  }
  for (const m of src.matchAll(/\s(aria-controls|aria-labelledby|aria-describedby|for)="([^"]+)"/g)) {
    for (const id of m[2].split(/\s+/)) if (!ids.includes(id)) bad(file, `${m[1]} trỏ tới id không có: ${id}`);
  }
  for (const m of src.matchAll(/<use\s+href="#([^"]+)"/g)) if (!ids.includes(m[1])) bad(file, `<use> trỏ tới biểu tượng không có: ${m[1]}`);
  if (/\sstyle="/.test(src)) bad(file, 'có thuộc tính style nội tuyến (CSP chặn)');
  if (/<script(?![^>]*\ssrc=)[^>]*>[\s\S]*?<\/script>/i.test(src)) bad(file, 'có <script> nội tuyến (CSP chặn)');
  if (/<img(?![^>]*\salt=)[^>]*>/i.test(src)) bad(file, 'có <img> thiếu alt');
  if (!/<title>[^<]+<\/title>/.test(src)) bad(file, 'thiếu <title>');
  if (!/<html[^>]*\slang=/.test(src)) bad(file, 'thiếu lang trên <html>');
  if ((src.match(/<h1[\s>]/g) ?? []).length !== 1) bad(file, 'phải có đúng một <h1>');
}

// Import trong JS phải trỏ đúng file
for (const file of files.filter((f) => /\.m?js$/.test(f))) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/(?:import|export)[^'"`]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
    const ref = m[1] ?? m[2];
    if (!existsSync(path.resolve(path.dirname(file), ref))) bad(file, `import hỏng: ${ref}`);
  }
}
for (const file of walk(path.join(ROOT, 'server')).concat(walk(path.join(ROOT, 'tests')), walk(path.join(ROOT, 'scripts')))) {
  if (!/\.m?js$/.test(file)) continue;
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) if (!existsSync(path.resolve(path.dirname(file), m[1]))) bad(file, `import hỏng: ${m[1]}`);
}

// Mọi selector #id mà mã giao diện tìm phải có trong trang tương ứng
const pageIds = htmlIds.get(path.join(PUB, 'index.html'));
const adminIds = htmlIds.get(path.join(PUB, 'admin/index.html'));
for (const file of files.filter((f) => f.includes(`${path.sep}js${path.sep}`) && f.endsWith('.js'))) {
  const src = readFileSync(file, 'utf8');
  const dynamic = new Set(src.matchAll(/\bid:\s*'([^']+)'/g).map((m) => m[1]));
  for (const m of src.matchAll(/\$\('#([\w-]+)'\)|getElementById\('([\w-]+)'\)/g)) {
    const id = m[1] ?? m[2];
    const set = file.includes(`${path.sep}admin${path.sep}`) ? adminIds : pageIds;
    if (!set.has(id) && !dynamic.has(id)) bad(file, `mã tìm #${id} nhưng trang không có phần tử này`);
  }
}
{
  const src = readFileSync(path.join(PUB, 'admin/admin.js'), 'utf8');
  for (const m of src.matchAll(/\$\('#([\w-]+)'\)/g)) if (!adminIds.has(m[1])) bad(path.join(PUB, 'admin/admin.js'), `trang quản trị không có #${m[1]}`);
}

// Dữ liệu thực đơn
const { validateCatalog } = await import(pathToFileURL(path.join(PUB, 'js/core/catalog.js')).href);
const catalog = JSON.parse(readFileSync(path.join(PUB, 'data/store.json'), 'utf8'));
for (const p of validateCatalog(catalog)) bad(path.join(PUB, 'data/store.json'), p);
for (const p of catalog.products) if (p.image && !existsSync(path.join(PUB, p.image)) && !/^https:/.test(p.image)) bad(path.join(PUB, 'data/store.json'), `ảnh không tồn tại: ${p.image}`);

console.log(`Đã kiểm tra ${htmls.length} trang HTML, ${files.filter((f) => /\.m?js$/.test(f)).length} file JS, ${catalog.products.length} món.`);
if (problems.length) {
  console.error(`\nCó ${problems.length} vấn đề:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Không phát hiện vấn đề.');
