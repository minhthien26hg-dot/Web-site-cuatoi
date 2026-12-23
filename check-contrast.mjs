// Tính tỷ lệ tương phản (WCAG 2.x) của các cặp màu chữ/nền trong tokens.css cho giao diện sáng và tối.
// Chạy: node scripts/check-contrast.mjs   (thoát với mã 1 nếu có cặp chữ dưới 4.5:1 hoặc thành phần giao diện dưới 3:1)

import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/css/tokens.css', import.meta.url), 'utf8');
const block = (selector) => {
  const i = css.indexOf(selector);
  if (i < 0) throw new Error(`Không thấy ${selector}`);
  const body = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
};
const light = block(':root {');
const dark = { ...light, ...block(':root[data-theme="dark"]') };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const TEXT = [
  ['--text', '--bg'], ['--text', '--surface'], ['--text', '--surface-2'],
  ['--text-2', '--bg'], ['--text-2', '--surface'], ['--text-2', '--surface-2'],
  ['--primary-text', '--bg'], ['--primary-text', '--surface'], ['--on-primary', '--primary'], ['--on-primary', '--primary-hover'],
  ['--secondary-text', '--bg'], ['--secondary-text', '--surface'], ['--on-secondary', '--secondary'], ['--on-secondary-2', '--secondary'],
  ['--on-accent', '--accent'], ['--success', '--success-bg'], ['--warning', '--warning-bg'], ['--error', '--error-bg'],
  ['--success', '--bg'], ['--error', '--bg'], ['--error', '--surface'],
];
const UI = [['--focus', '--bg'], ['--focus', '--surface'], ['--control-border', '--surface'], ['--control-border', '--bg']];

let fail = 0;
for (const [name, t] of [['sáng', light], ['tối', dark]]) {
  console.log(`\nGiao diện ${name}`);
  for (const [fg, bg, min] of [...TEXT.map((p) => [...p, 4.5]), ...UI.map((p) => [...p, 3])]) {
    if (!t[fg] || !t[bg]) continue;
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min;
    if (!ok) fail += 1;
    console.log(`  ${ok ? 'ok  ' : 'LỖI'} ${r.toFixed(2).padStart(5)}:1 (cần ${min})  ${fg} trên ${bg}  ${t[fg]} / ${t[bg]}`);
  }
}
console.log(fail ? `\n${fail} cặp không đạt.` : '\nChữ đạt 4.5:1; viền ô nhập và vòng tiêu điểm đạt 3:1.');
process.exit(fail ? 1 : 0);
