'use strict';
// Đọc danh sách môn bằng ĐÚNG bộ đọc của IU Helper (extension/common.js) → web, app và slot dùng chung một định dạng.
const path = require('node:path');
const { parseClassTableAny: iugenParse } = require('./iugen-parse');
const { iuParseText, iuPlanToText, iuParseClassTable } = require(path.join(__dirname, '..', 'extension', 'common.js'));
// Không nhận dòng có dạng gán thông tin đăng nhập trong danh sách môn (vd "mật khẩu: ...").
const CREDENTIAL_ASSIGNMENT = /(?:^|[^\p{L}\p{N}])(?:password|passwd|pwd|passcode|mat[\s_-]*khau|user[\s_-]*name|token|api[\s_-]*key|secret|cookie)[\s"']*[:=]/iu;
function hasCredentialAssignment(text) {
  return CREDENTIAL_ASSIGNMENT.test(String(text).normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, ''));
}
function parsePlanText(raw) {
  if (typeof raw !== 'string' || raw.length > 65536) return { courses: [], errors: ['Danh sách môn không hợp lệ.'] };
  const errors = [];
  const lines = raw.split(/\r?\n/).map((l, i) => {
    if (hasCredentialAssignment(l)) { errors.push(`Dòng ${i + 1}: không nhận thông tin đăng nhập trong danh sách môn.`); return ''; }
    return l;
  });
  const { plan, errors: e2 } = iuParseText(lines.join('\n'));
  return { courses: plan.slice(0, 40), errors: errors.concat(e2) };
}
// Đọc bảng lớp dán từ mọi nguồn: IUGen (Chromium/Firefox, một dòng hay nhiều dòng) hoặc chép thô từ Edusoft.
// Thử lần lượt, nhận kết quả đầu tiên không lỗi và có lớp; không được thì trả count 0 kèm các lỗi đã gom.
const MAX_PASTE = 1_500_000;
function parseClassTableAny(text) {
  const empty = (errors) => ({ pool: {}, count: 0, errors, format: '' });
  if (typeof text !== 'string' || !text.trim()) return empty(['Bảng trống, không đúng kiểu hoặc quá lớn.']);
  if (text.length > MAX_PASTE) return empty(['Bảng dán quá lớn.']);
  const errors = [];
  const note = (r) => { for (const e of r.errors) if (errors.length < 50 && !errors.includes(e)) errors.push(e); };
  const good = (r) => r.count > 0 && !r.errors.length;
  const plain = (x) => ({ ...x, pool: { ...x.pool } });
  let r = iugenParse(text);
  if (good(r)) return plain(r);
  note(r);
  const flat = text.replace(/\r?\n/g, ' ');
  if (flat !== text) { r = iugenParse(flat); if (good(r)) return plain(r); note(r); }
  try {
    const raw = iuParseClassTable(text);
    if (raw.count > 0 && !raw.errors.length) return { pool: raw.pool, count: raw.count, errors: [], format: 'edusoft-raw' };
    if (raw.errors.length) for (const e of raw.errors) if (errors.length < 50) errors.push(e);
  } catch (e) { errors.push('Không đọc được bảng: ' + e.message); }
  if (!errors.length) errors.push('Không tìm thấy lớp hợp lệ trong dữ liệu dán.');
  return empty(errors);
}
module.exports = { parseClassTableAny, parsePlanText, hasCredentialAssignment, iuPlanToText, iuParseClassTable };
