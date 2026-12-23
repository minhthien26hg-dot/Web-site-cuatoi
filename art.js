// @ts-check
// Hình minh họa món ăn vẽ bằng SVG: mỗi món ghép từ danh sách nhân trong dữ liệu (art.fillings),
// nên thêm món mới không cần ảnh. Muốn dùng ảnh thật, đặt product.image trong store.json.

let seq = 0;

/** Bộ sinh số ngẫu nhiên cố định theo chuỗi, để mỗi món luôn có cùng một hình. */
function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const n1 = (n) => Math.round(n * 10) / 10;
const spread = (count, x0, x1, r, fn) => Array.from({ length: count }, (_, i) => fn(n1(x0 + ((x1 - x0) * (i + 0.5)) / count + (r() - 0.5) * 8), i)).join('');
const slab = (x, y, w, hgt, rot, fill, stroke) =>
  `<rect x="${n1(x - w / 2)}" y="${n1(y - hgt / 2)}" width="${w}" height="${hgt}" rx="${hgt / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" transform="rotate(${n1(rot)} ${x} ${y})"/>`;
const sprig = (x, y, s, rot) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0 q-3 -10 -9 -17 M0 0 q2 -12 8 -19 M0 0 q-1 -13 0 -23" stroke="#2F7A3A" stroke-width="2.2" fill="none" stroke-linecap="round"/><circle cx="-10" cy="-19" r="6.5" fill="#3E9B4B"/><circle cx="9" cy="-21" r="6.5" fill="#4FAE5A"/><circle cx="0" cy="-26" r="7" fill="#3E9B4B"/><circle cx="-5" cy="-24" r="3" fill="#6CC477"/></g>`;
const chiliRing = (x, y) => `<g transform="translate(${x} ${y})"><circle r="7.5" fill="#D93A2B"/><circle r="3.2" fill="#FFC9BD"/><circle cx="-1" cy="-1" r="1" fill="#fff" opacity=".6"/></g>`;

/** Mỗi loại nhân: [tầng vẽ, hàm vẽ]. Tầng nhỏ vẽ trước (nằm dưới). */
const FILL = {
  pate: [0, () => '<path d="M46 127 q14 -12 28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 v9 H46z" fill="#C9A06E"/>'],
  nguoi: [1, (r) => spread(3, 62, 258, r, (x, i) => slab(x, 120 + (i % 2) * 2, 74, 15, (r() - 0.5) * 10, i % 2 ? '#EFB1AA' : '#E39893', '#C9726C'))],
  chalua: [1, (r) => spread(3, 70, 250, r, (x) => slab(x, 117, 70, 13, (r() - 0.5) * 8, '#F7E7CF', '#DDBF98'))],
  heoquay: [1, (r) => spread(5, 60, 260, r, (x) => `${slab(x, 119, 38, 19, (r() - 0.5) * 14, '#CC8B3A', '#9B6322')}<circle cx="${x - 6}" cy="114" r="2.2" fill="#F5CF7A"/><circle cx="${x + 7}" cy="116" r="2" fill="#F5CF7A"/>`)],
  xiumai: [1, (r) => spread(3, 76, 244, r, (x) => `<circle cx="${x}" cy="119" r="17" fill="#A8472A"/><circle cx="${x}" cy="119" r="17" fill="#D9442E" opacity=".5"/><circle cx="${x - 6}" cy="112" r="3.2" fill="#fff" opacity=".3"/>`)],
  nuong: [1, (r) => spread(4, 64, 256, r, (x) => `${slab(x, 119, 54, 16, (r() - 0.5) * 12, '#8A4A22', '#4B230D')}<path d="M${x - 14} 115 l8 7 M${x} 114 l8 7 M${x + 12} 115 l6 6" stroke="#2E1507" stroke-width="2" stroke-linecap="round"/>`)],
  ga: [1, (r) => spread(7, 56, 264, r, (x, i) => `<path d="M${x - 12} ${118 + (i % 2) * 4} q12 -14 24 0" stroke="${i % 2 ? '#C98B3C' : '#E0A850'}" stroke-width="8" fill="none" stroke-linecap="round"/>`)],
  bo: [1, (r) => spread(4, 64, 256, r, (x) => `${slab(x, 119, 52, 16, (r() - 0.5) * 10, '#6B3B22', '#3F2010')}<circle cx="${x - 10}" cy="117" r="1.7" fill="#1E1208"/><circle cx="${x + 4}" cy="121" r="1.7" fill="#1E1208"/><circle cx="${x + 14}" cy="116" r="1.7" fill="#1E1208"/>`)],
  chaca: [1, (r) => spread(3, 70, 250, r, (x) => `${slab(x, 119, 60, 18, (r() - 0.5) * 8, '#EBC25A', '#C99A2E')}<circle cx="${x - 12}" cy="117" r="2.4" fill="#9B6322" opacity=".7"/><circle cx="${x + 10}" cy="121" r="2.4" fill="#9B6322" opacity=".7"/>`)],
  trung: [1, () => '<path d="M62 126 c-8 -14 16 -22 30 -14 c14 -10 40 -4 38 12 c14 -2 22 10 8 16 H70 c-12 0 -14 -8 -8 -14z" fill="#FFFDF4" stroke="#EADFC2" stroke-width="1.5"/><circle cx="96" cy="120" r="10" fill="#FFB800"/><circle cx="93" cy="117" r="3" fill="#FFE27A"/><path d="M170 128 c-6 -12 14 -18 26 -10 c12 -8 34 -2 32 12 c12 -2 18 8 6 14 H176 c-10 0 -12 -6 -6 -16z" fill="#FFFDF4" stroke="#EADFC2" stroke-width="1.5"/><circle cx="200" cy="123" r="9" fill="#FFB800"/><circle cx="197" cy="120" r="2.6" fill="#FFE27A"/>'],
  dauhu: [1, (r) => spread(5, 58, 262, r, (x) => `<rect x="${x - 14}" y="108" width="28" height="22" rx="5" fill="#E8B55F" stroke="#C48A2F" stroke-width="1.5" transform="rotate(${n1((r() - 0.5) * 16)} ${x} 119)"/>`)],
  nam: [1, (r) => spread(5, 58, 262, r, (x) => `<rect x="${x - 4}" y="120" width="8" height="12" rx="3" fill="#EADBC0"/><path d="M${x - 16} 122 a16 14 0 0 1 32 0z" fill="#8C6A47"/><path d="M${x - 9} 114 q4 -4 9 -4" stroke="#B89468" stroke-width="2" fill="none" stroke-linecap="round"/>`)],
  dochua: [2, (r) => spread(6, 54, 266, r, (x, i) => `<path d="M${x - 14} 112 q8 -14 16 -2 t14 4" stroke="${i % 2 ? '#F4EEDF' : '#F28C38'}" stroke-width="5" fill="none" stroke-linecap="round"/>`)],
  dualeo: [2, (r) => spread(3, 70, 250, r, (x) => `${slab(x, 108, 66, 11, (r() - 0.5) * 8, '#79B25F', '#4E8C3B')}<path d="M${x - 24} 108 H${x + 24}" stroke="#D3EDB6" stroke-width="2.2" stroke-linecap="round"/>`)],
  hanh: [2, (r) => spread(9, 54, 266, r, (x) => `<circle cx="${x}" cy="${n1(104 + r() * 5)}" r="4.6" fill="none" stroke="#7DB84A" stroke-width="2.4"/>`)],
  chabong: [2, (r) => Array.from({ length: 70 }, () => { const x = 50 + r() * 220; const y = 98 + r() * 28; return `<path d="M${n1(x)} ${n1(y)} l${n1((r() - 0.5) * 12)} ${n1((r() - 0.5) * 8)}" stroke="${r() > 0.5 ? '#B9774B' : '#D9A06B'}" stroke-width="2.6" stroke-linecap="round"/>`; }).join('')],
  ngo: [3, () => `${sprig(62, 112, 1, -14)}${sprig(176, 108, 0.9, 8)}${sprig(276, 114, 1.05, 24)}`],
  ot: [3, () => `${chiliRing(112, 104)}${chiliRing(150, 108)}${chiliRing(214, 104)}<path d="M244 112 q28 0 44 -20" stroke="#D93A2B" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M243 111 q-6 -2 -9 -8" stroke="#2F7A3A" stroke-width="4" fill="none" stroke-linecap="round"/>`],
};

const COLOR = /^#[0-9a-fA-F]{6}$/;

/** @param {string} id */
function defs(id) {
  return `<linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6CB82"/><stop offset=".55" stop-color="#DE9440"/><stop offset="1" stop-color="#BE6E2B"/></linearGradient>
<linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EDB265"/><stop offset="1" stop-color="#C47A33"/></linearGradient>`;
}

/** Ổ bánh mì mở nắp, nhân nằm giữa hai nửa. @param {string[]} fillings @param {() => number} r @param {string} id */
function bread(fillings, r, id) {
  const specs = fillings.map((f) => FILL[f]).filter(Boolean).sort((a, b) => a[0] - b[0]);
  const layer = (n) => specs.filter((s) => s[0] === n).map((s) => s[1](r)).join('');
  return `<ellipse cx="160" cy="194" rx="118" ry="9" fill="#000" opacity=".13"/>
<path d="M44 130 C44 170 78 188 120 188 L200 188 C242 188 276 170 276 130 Z" fill="url(#${id}b)"/>
<path d="M62 166 C82 180 112 184 142 184" stroke="#fff" stroke-opacity=".3" stroke-width="5" stroke-linecap="round" fill="none"/>
<rect x="46" y="126" width="228" height="10" rx="5" fill="#FFEBC2"/>
${layer(0)}${layer(1)}${layer(2)}
<g transform="translate(0 -40) rotate(-3 160 134)">
<path d="M32 122 C26 82 72 54 160 52 C248 54 294 82 288 122 C287 130 276 134 262 134 L58 134 C44 134 33 130 32 122Z" fill="url(#${id}t)"/>
<rect x="34" y="120" width="252" height="12" rx="6" fill="#B8692A" opacity=".3"/>
<path d="M58 94 C82 70 122 62 160 62" stroke="#fff" stroke-opacity=".4" stroke-width="6" stroke-linecap="round" fill="none"/>
<g stroke="#FBD9A0" stroke-width="6" stroke-linecap="round"><path d="M104 74 l20 -3"/><path d="M148 68 l22 -1"/><path d="M194 70 l20 3"/></g>
</g>
${layer(3)}`;
}

/** Bánh mì que: ổ nhỏ dài, phết nhân ở vết cắt. */
function stick(fillings, r, id) {
  const spec = fillings.map((f) => FILL[f]).filter(Boolean).sort((a, b) => a[0] - b[0]);
  const inner = spec.map((s) => s[1](r)).join('');
  return `<ellipse cx="160" cy="176" rx="116" ry="8" fill="#000" opacity=".13"/>
<g transform="rotate(-10 160 120) translate(0 10)">
<path d="M34 118 C34 96 66 88 100 88 H220 C254 88 286 96 286 118 C286 140 254 148 220 148 H100 C66 148 34 140 34 118Z" fill="url(#${id}t)"/>
<path d="M60 102 C90 94 130 92 170 92" stroke="#fff" stroke-opacity=".4" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M54 122 C80 112 120 116 160 118 C200 120 244 112 268 122" stroke="#FFEBC2" stroke-width="9" stroke-linecap="round" fill="none"/>
<g transform="translate(0 4) scale(1 .5) translate(0 118)">${inner}</g>
<g stroke="#FBD9A0" stroke-width="5" stroke-linecap="round"><path d="M110 100 l16 -3"/><path d="M160 99 l16 -1"/><path d="M212 100 l14 3"/></g>
</g>`;
}

/** @param {string} kind @param {string} id */
function glass(kind, id) {
  const outline = 'M112 58 H208 L198 180 Q197 192 185 192 H135 Q123 192 122 180 Z';
  const liquid = {
    cafe: `<rect x="100" y="150" width="120" height="50" fill="#F1DDB8"/><rect x="100" y="70" width="120" height="86" fill="url(#${id}l)"/>`,
    tradao: `<rect x="100" y="70" width="120" height="130" fill="url(#${id}l)"/><path d="M130 130 a14 14 0 0 1 28 0 a10 10 0 0 0 -28 0z" fill="#FFC9A0"/><path d="M164 154 a14 14 0 0 1 28 0 a10 10 0 0 0 -28 0z" fill="#FFB78A"/>`,
    daunanh: `<rect x="100" y="70" width="120" height="130" fill="url(#${id}l)"/><rect x="100" y="70" width="120" height="14" fill="#fff" opacity=".6"/>`,
    mia: `<rect x="100" y="70" width="120" height="130" fill="url(#${id}l)"/>`,
  }[kind] ?? '';
  const stops = {
    cafe: ['#8A5A3A', '#4A2916'], tradao: ['#F8B878', '#E8743B'], daunanh: ['#F7EEDA', '#E6D5AE'], mia: ['#D6E586', '#A5C03A'],
  }[kind] ?? ['#ddd', '#bbb'];
  const garnish = {
    tradao: '<path d="M150 24 L186 160" stroke="#9BBB59" stroke-width="6" stroke-linecap="round"/><g transform="translate(206 60)"><circle r="17" fill="#FF9F1C"/><circle r="13" fill="#FFC56B"/><path d="M0 -13 V13 M-13 0 H13 M-9 -9 L9 9 M9 -9 L-9 9" stroke="#FF9F1C" stroke-width="1.6"/></g>',
    mia: '<g transform="translate(206 60)"><circle r="16" fill="#7CB342"/><circle r="12" fill="#C5E07A"/><path d="M0 -12 V12 M-12 0 H12 M-8 -8 L8 8 M8 -8 L-8 8" stroke="#7CB342" stroke-width="1.5"/></g>',
  }[kind] ?? '';
  const straw = kind === 'tradao' ? '' : `<path d="M176 26 L158 130" stroke="${kind === 'daunanh' ? '#7FB069' : '#E04A2F'}" stroke-width="7" stroke-linecap="round"/>`;
  return `<defs><clipPath id="${id}c"><path d="${outline}"/></clipPath>
<linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${stops[0]}"/><stop offset="1" stop-color="${stops[1]}"/></linearGradient></defs>
<ellipse cx="160" cy="196" rx="52" ry="7" fill="#000" opacity=".13"/>
<path d="${outline}" fill="#fff" fill-opacity=".45"/>
<g clip-path="url(#${id}c)">${liquid}
<g fill="#fff" fill-opacity=".5" stroke="#fff" stroke-opacity=".8" stroke-width="1.5"><rect x="124" y="84" width="26" height="26" rx="6" transform="rotate(-12 137 97)"/><rect x="164" y="96" width="28" height="28" rx="6" transform="rotate(10 178 110)"/><rect x="136" y="128" width="26" height="26" rx="6" transform="rotate(6 149 141)"/></g>
</g>
${straw}${garnish}
<path d="${outline}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="2.5"/>
<path d="M128 70 L134 170" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>`;
}

/**
 * Trả về nội dung <svg> (chuỗi) của món. Chỉ dùng giá trị đã kiểm tra, không chèn dữ liệu tự do.
 * @param {{kind?:string,accent?:string,fillings?:string[],drink?:string}|undefined} art
 * @param {string} seed
 */
export function artMarkup(art, seed) {
  seq += 1;
  const id = `a${seq}`;
  const r = rng(seed);
  const accent = COLOR.test(art?.accent ?? '') ? /** @type {string} */ (art?.accent) : '#E9A23B';
  const fillings = (art?.fillings ?? []).filter((f) => f in FILL);
  const kind = art?.kind ?? 'bread';
  const drink = ['cafe', 'tradao', 'daunanh', 'mia'].includes(art?.drink ?? '') ? /** @type {string} */ (art?.drink) : 'cafe';
  let body;
  if (kind === 'drink') body = glass(drink, id);
  else if (kind === 'stick') body = stick(fillings, r, id);
  else if (kind === 'combo') {
    body = `<g transform="translate(6 32) scale(.84)">${bread(fillings, r, id)}</g><g transform="translate(150 74) scale(.62)">${glass(drink, `${id}g`)}</g>`;
  } else body = bread(fillings, r, id);
  return `<defs>${defs(id)}</defs>
<circle cx="160" cy="118" r="98" fill="${accent}" opacity=".24"/><circle cx="160" cy="118" r="72" fill="${accent}" opacity=".2"/>
<g transform="translate(0 14)">${body}</g>`;
}

/**
 * @param {Parameters<typeof artMarkup>[0]} art
 * @param {string} seed
 * @param {{label?:string,className?:string}} [opts] label: mô tả cho trình đọc màn hình; bỏ trống nếu chỉ để trang trí
 */
export function artSvg(art, seed, { label = '', className = 'art' } = {}) {
  const a11y = label ? `role="img" aria-label="${label.replace(/[<>&"]/g, '')}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="${className}" viewBox="0 0 320 232" ${a11y} xmlns="http://www.w3.org/2000/svg">${artMarkup(art, seed)}</svg>`;
}

/** Hình lớn cho phần đầu trang: ổ bánh mì đầy đặn cùng rau, ớt bay quanh. */
export function heroArtSvg() {
  seq += 1;
  const id = `h${seq}`;
  const r = rng('hero');
  const rest = ['pate', 'nguoi', 'chalua', 'dualeo', 'dochua', 'hanh', 'ngo', 'ot'];
  const cuke = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><circle r="17" fill="#8CC06C"/><circle r="13" fill="#D7EDBC"/><circle cx="-4" cy="-3" r="2.4" fill="#A9D37E"/><circle cx="4" cy="3" r="2.4" fill="#A9D37E"/><circle cx="3" cy="-5" r="2" fill="#A9D37E"/></g>`;
  return `<svg class="art art--hero" viewBox="0 0 480 400" role="img" aria-label="Minh họa ổ bánh mì giòn nhân đầy đặn với rau, đồ chua và ớt" xmlns="http://www.w3.org/2000/svg">
<defs>${defs(id)}</defs>
<g transform="translate(18 62) scale(1.4)">${bread(rest, r, id)}</g>
<g class="art__float">${cuke(64, 92, 1.1)}${cuke(420, 300, 0.9)}${sprig(404, 120, 1.5, 24)}${sprig(70, 330, 1.3, -30)}${chiliRing(430, 214)}${chiliRing(44, 214)}
<path d="M352 60 q10 -22 28 -8 t26 -6" stroke="#F28C38" stroke-width="7" fill="none" stroke-linecap="round"/></g>
</svg>`;
}

/**
 * Hình đại diện của một món: ảnh thật nếu store.json có product.image (đường dẫn images/... hoặc https://...),
 * ngược lại dùng hình SVG tự vẽ.
 * @param {{id:string,name:string,image?:string,art?:any}} product
 */
export function productArtHtml(product) {
  if (typeof product.image === 'string' && /^(images\/|https:\/\/)[^"'<>\s]+$/.test(product.image)) {
    return `<img class="art art--photo" src="${product.image}" alt="" loading="lazy" decoding="async">`;
  }
  return artSvg(product.art, product.id);
}
