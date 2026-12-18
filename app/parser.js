'use strict';
// Đọc danh sách môn bằng ĐÚNG bộ đọc của IU Helper (extension/common.js) → web, app và slot dùng chung một định dạng.
const path = require('node:path');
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
module.exports = { parsePlanText, hasCredentialAssignment, iuPlanToText, iuParseClassTable };
