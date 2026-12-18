'use strict';
// Ngày đăng ký chính thức khách nhập (YYYY-MM-DD) → giờ chạy 08:00 giờ Việt Nam (+07:00). Không phụ thuộc múi giờ máy.
const VN_OFFSET_MS = 7 * 3600e3, DAY_MS = 864e5;
const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const MAX_DAYS_AHEAD = 60;

function parseRegDate(dateStr, now) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return { ok: false, error: 'Ngày đăng ký sai định dạng (cần dạng năm-tháng-ngày, vd 2027-01-13).' };
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  const chk = new Date(utcMidnight);
  if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return { ok: false, error: 'Ngày đăng ký không hợp lệ.' };
  if (!Number.isFinite(now)) return { ok: false, error: 'Không xác định được giờ hiện tại.' };
  const scheduledAt = Date.parse(dateStr + 'T08:00:00+07:00');
  const cutoff = Date.parse(dateStr + 'T06:00:00+07:00');
  const nowVn = new Date(now + VN_OFFSET_MS);
  const todayMidnight = Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate());
  const daysAhead = Math.round((utcMidnight - todayMidnight) / DAY_MS);
  if (daysAhead < 0) return { ok: false, error: 'Ngày đăng ký đã qua.' };
  if (daysAhead > MAX_DAYS_AHEAD) return { ok: false, error: `Ngày đăng ký quá xa, chỉ nhận trong vòng ${MAX_DAYS_AHEAD} ngày tới.` };
  if (now > cutoff) return { ok: false, error: 'Đơn cho ngày hôm nay phải đặt trước 06:00 sáng; hiện đã quá giờ nhận.' };
  const label = `${WEEKDAYS[chk.getUTCDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} lúc 08:00`;
  return { ok: true, scheduledAt, label };
}
module.exports = { parseRegDate };
