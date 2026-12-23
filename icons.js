// @ts-check
// Biểu tượng lấy từ sprite <svg> nằm đầu trang index.html (mỗi biểu tượng là một <symbol id="i-...">).

const NS = 'http://www.w3.org/2000/svg';

/**
 * @param {string} name tên biểu tượng, ví dụ "cart"
 * @param {string} [className]
 * @returns {SVGSVGElement}
 */
export function icon(name, className = 'icon') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}
