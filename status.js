// @ts-check
// Trạng thái đơn hàng, dùng chung cho trang tra cứu, trang quản trị và máy chủ.

export const STATUSES = ['received', 'preparing', 'ready', 'done', 'cancelled'];

/** Các bước hiển thị trên thanh tiến trình (không gồm "đã hủy"). */
export const PROGRESS_STEPS = ['received', 'preparing', 'ready', 'done'];

/**
 * @param {string} status
 * @param {'delivery'|'pickup'} [fulfillment]
 */
export function statusLabel(status, fulfillment = 'delivery') {
  switch (status) {
    case 'received': return 'Đã nhận đơn';
    case 'preparing': return 'Đang chuẩn bị';
    case 'ready': return fulfillment === 'pickup' ? 'Sẵn sàng để lấy' : 'Đang giao';
    case 'done': return 'Hoàn tất';
    case 'cancelled': return 'Đã hủy';
    default: return status;
  }
}

/** @param {unknown} s */
export const isStatus = (s) => typeof s === 'string' && STATUSES.includes(s);
