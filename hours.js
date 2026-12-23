// @ts-check
// Giờ mở cửa và khung giờ hẹn, tính theo múi giờ của cửa hàng (không phụ thuộc múi giờ máy khách).

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_LABELS = { mon: 'Thứ Hai', tue: 'Thứ Ba', wed: 'Thứ Tư', thu: 'Thứ Năm', fri: 'Thứ Sáu', sat: 'Thứ Bảy', sun: 'Chủ nhật' };
export const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** @param {string} hhmm */

/**
 * Tách thời điểm thành các phần theo múi giờ.
 * @param {Date} date
 * @param {string} timeZone
 */
export function zonedParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  });
  /** @type {Record<string,string>} */
  const p = {};
  for (const part of fmt.formatToParts(date)) p[part.type] = part.value;
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return {
    year: +p.year, month: +p.month, day: +p.day,
    hour: +p.hour, minute: +p.minute, second: +p.second,
    dayKey: DAY_KEYS[weekdays.indexOf(p.weekday)],
  };
}

/** Chênh lệch (phút) giữa múi giờ và UTC tại thời điểm đã cho. */
export function tzOffsetMinutes(date, timeZone) {
  const z = zonedParts(date, timeZone);
  const asUTC = Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second);
  return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** Đổi giờ địa phương của cửa hàng sang Date (UTC). */
export function zonedToDate(year, month, day, hour, minute, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  return new Date(guess - tzOffsetMinutes(new Date(guess), timeZone) * 60000);
}

/**
 * @param {{hours:Record<string,[string,string]|null>,timezone:string}} shop
 * @param {Date} date
 * @returns {{open:Date,close:Date,dayKey:string}|null} khoảng mở cửa của ngày (theo giờ cửa hàng) chứa `date`
 */
export function openingOfDay(shop, date) {
  const z = zonedParts(date, shop.timezone);
  const h = shop.hours[z.dayKey];
  if (!h) return null;
  const [oh, om] = [Number(h[0].slice(0, 2)), Number(h[0].slice(3, 5))];
  const [ch, cm] = [Number(h[1].slice(0, 2)), Number(h[1].slice(3, 5))];
  return {
    dayKey: z.dayKey,
    open: zonedToDate(z.year, z.month, z.day, oh, om, shop.timezone),
    close: zonedToDate(z.year, z.month, z.day, ch, cm, shop.timezone),
  };
}

/** @param {{hours:Record<string,[string,string]|null>,timezone:string}} shop @param {Date} [now] */
export function isOpenAt(shop, now = new Date()) {
  const o = openingOfDay(shop, now);
  return !!o && now >= o.open && now < o.close;
}

/**
 * Trạng thái hiển thị trên giao diện.
 * @param {{hours:Record<string,[string,string]|null>,timezone:string}} shop
 * @param {Date} [now]
 * @returns {{open:boolean,label:string}}
 */
export function openStatus(shop, now = new Date()) {
  const o = openingOfDay(shop, now);
  if (o && now >= o.open && now < o.close) {
    return { open: true, label: `Đang mở cửa, đóng lúc ${formatClock(o.close, shop.timezone)}` };
  }
  if (o && now < o.open) return { open: false, label: `Mở cửa lúc ${formatClock(o.open, shop.timezone)} hôm nay` };
  for (let i = 1; i <= 7; i += 1) {
    const next = openingOfDay(shop, new Date(now.getTime() + i * 86400000));
    if (next) {
      const when = i === 1 ? 'ngày mai' : DAY_LABELS[next.dayKey];
      return { open: false, label: `Đã đóng cửa, mở lại ${formatClock(next.open, shop.timezone)} ${when}` };
    }
  }
  return { open: false, label: 'Tạm đóng cửa' };
}

/** @param {Date} date @param {string} timeZone */
export function formatClock(date, timeZone) {
  const z = zonedParts(date, timeZone);
  return `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}`;
}

/** @param {Date} date @param {string} timeZone */
export function formatDayLabel(date, timeZone, now = new Date()) {
  const a = zonedParts(date, timeZone);
  const b = zonedParts(now, timeZone);
  const key = (z) => z.year * 10000 + z.month * 100 + z.day;
  const tomorrow = zonedParts(new Date(now.getTime() + 86400000), timeZone);
  if (key(a) === key(b)) return 'Hôm nay';
  if (key(a) === key(tomorrow)) return 'Ngày mai';
  return `${String(a.day).padStart(2, '0')}/${String(a.month).padStart(2, '0')}`;
}

/**
 * Giờ có thể hẹn: bước 30 phút, cách hiện tại ít nhất `leadMinutes`, kết thúc trước giờ đóng cửa 15 phút.
 * Nếu hôm nay không còn khung giờ thì lấy sang ngày hôm sau.
 * @param {{hours:Record<string,[string,string]|null>,timezone:string}} shop
 * @param {number} leadMinutes
 * @param {Date} [now]
 * @param {number} [max]
 * @returns {{value:string,label:string}[]}
 */
export function buildSlots(shop, leadMinutes, now = new Date(), max = 24) {
  const STEP = 30;
  const earliest = now.getTime() + leadMinutes * 60000;
  /** @type {{value:string,label:string}[]} */
  const out = [];
  for (let dayOffset = 0; dayOffset <= 2 && out.length < max; dayOffset += 1) {
    const day = openingOfDay(shop, new Date(now.getTime() + dayOffset * 86400000));
    if (!day) continue;
    const lastStart = day.close.getTime() - 15 * 60000;
    // làm tròn lên bội số 30 phút tính từ giờ mở cửa
    let t = Math.max(day.open.getTime(), earliest);
    const over = (t - day.open.getTime()) % (STEP * 60000);
    if (over) t += STEP * 60000 - over;
    for (; t <= lastStart && out.length < max; t += STEP * 60000) {
      const d = new Date(t);
      out.push({
        value: d.toISOString(),
        label: `${formatDayLabel(d, shop.timezone, now)} lúc ${formatClock(d, shop.timezone)}`,
      });
    }
    if (out.length) break; // chỉ lấy ngày gần nhất còn khung giờ
  }
  return out;
}

/**
 * Kiểm tra một thời điểm hẹn có hợp lệ không.
 * @param {{hours:Record<string,[string,string]|null>,timezone:string}} shop
 * @param {Date} at
 * @param {number} leadMinutes
 * @param {Date} [now]
 */
export function isValidSlot(shop, at, leadMinutes, now = new Date()) {
  if (Number.isNaN(at.getTime())) return false;
  if (at.getTime() < now.getTime() + (leadMinutes - 1) * 60000) return false;
  if (at.getTime() > now.getTime() + 48 * 3600000) return false;
  const day = openingOfDay(shop, at);
  return !!day && at >= day.open && at.getTime() <= day.close.getTime() - 15 * 60000;
}

