// @ts-check
// Hàm định dạng và chuẩn hóa văn bản dùng chung cho trình duyệt và máy chủ.

const vnd = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/** Định dạng số tiền: 32000 -> "32.000₫". */
export function formatVND(amount) {
  return `${vnd.format(Math.round(Number(amount) || 0))}₫`;
}

/**
 * Bỏ dấu tiếng Việt, hạ chữ thường: dùng cho tìm kiếm không phân biệt dấu.
 * @param {unknown} value
 */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Làm sạch chuỗi người dùng nhập: bỏ ký tự điều khiển, gộp khoảng trắng.
 * Việc thoát HTML vẫn do tầng hiển thị đảm nhiệm (chỉ dùng textContent).
 * @param {unknown} value
 */
export function cleanText(value) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** "0912345678" -> "0912 345 678" để hiển thị. */
export function formatPhone(phone) {
  const d = String(phone ?? '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : String(phone ?? '');
}
