'use strict';
// Kiểm thử bộ đọc dán bảng lớp kiểu IUGen (Task 1). Không cần Chrome. Chạy: node tests/unit_iugen.js
const fs = require('node:fs'), path = require('node:path');
const { parseClassTableAny } = require(path.join(__dirname, '..', 'app', 'parser'));
const MAU = path.join(__dirname, 'mau-dan');
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const J = JSON.stringify;
const flat = (t) => t.replace(/\r?\n/g, ' ');
const find = (r, code, group, tth = '') => (r.pool[code] || []).find((c) => c.group === group && c.tth === tth);
const rd = (f) => fs.readFileSync(path.join(MAU, f), 'utf8');

console.log('— Mẫu thật IS103IU (Edusoft, Chrome)');
for (const [ten, text] of [['dán thô nhiều dòng', rd('edusoft-chrome-IS103IU.txt')], ['xuống dòng đổi thành dấu cách', flat(rd('edusoft-chrome-IS103IU.txt'))]]) {
  const r = parseClassTableAny(text);
  ok(r.count === 4 && r.errors.length === 0 && Object.keys(r.pool).join() === 'IS103IU', `${ten}: 4 lớp, không lỗi`);
  const c = find(r, 'IS103IU', '01');
  ok(c && J(c.sessions) === J([['Sáu', 1, 3]]) && c.room === 'A2.402' && J(c.rooms) === J(['A2.402']), `${ten}: nhóm 01 → Sáu tiết 1 dài 3, phòng A2.402`);
  ok(J(find(r, 'IS103IU', '04').sessions) === J([['Bảy', 1, 3]]) && J(find(r, 'IS103IU', '02').sessions) === J([['Năm', 4, 3]]), `${ten}: nhóm 04 và 02 đúng`);
  ok(c.name === 'Deterministic models in OR' && c.classCode === 'IELS25IU11' && c.size === '90' && c.cl === '38' && c.tth === '', `${ten}: tên, mã lớp, sĩ số, còn lại`);
}

console.log('— Mẫu thật IT069IU (có tổ thực hành)');
for (const [ten, text] of [['dán thô', rd('edusoft-chrome-IT069IU-co-lab.txt')], ['một dòng', flat(rd('edusoft-chrome-IT069IU-co-lab.txt'))]]) {
  const r = parseClassTableAny(text);
  ok(r.count === 4 && r.errors.length === 0, `${ten}: 4 lớp, không lỗi`);
  ok(J(find(r, 'IT069IU', '02', '02').sessions) === J([['Năm', 1, 3], ['Ba', 7, 3]]), `${ten}: 02-02 → Năm 1/3, Ba 7/3`);
  ok(J(find(r, 'IT069IU', '01', '02').sessions) === J([['Hai', 7, 3], ['Ba', 1, 3]]), `${ten}: 01-02 → Hai 7/3, Ba 1/3`);
  ok(J(find(r, 'IT069IU', '01', '01').sessions) === J([['Sáu', 1, 3], ['Ba', 1, 3]]) && J(find(r, 'IT069IU', '02', '01').sessions) === J([['Bảy', 1, 3], ['Ba', 7, 3]]), `${ten}: 01-01 và 02-01 đúng`);
  ok(J(find(r, 'IT069IU', '02', '02').rooms) === J(['LA1.608', 'A2.401']), `${ten}: giữ cả phòng học lẫn phòng thực hành`);
}

console.log('— 5 mẫu gốc của IUGen2');
const mau = JSON.parse(rd('iugen-tests.json')), byCase = Object.fromEntries(mau.map((m) => [m.case, m]));
const IT = [['Hai', 7, 4], ['Bảy', 4, 3]];
for (const k of ['it-pe-firefox', 'it-pe-firefox-gsheet', 'it-pe-chromium']) {
  const r = parseClassTableAny(byCase[k].text);
  ok(r.count === 2 && r.errors.length === 0, `${k}: 2 lớp (${r.format})`);
  const a = find(r, 'IT134IU', '01', '01'), b = find(r, 'PE018IU', '10');
  ok(a && J(a.sessions) === J(IT), `${k}: IT134IU 01-01 → Hai 7/4, Bảy 4/3`);
  ok(J(a.rooms) === J(['LA1.607', 'L201']) && a.lecturer === 'L.D.Tân', `${k}: phòng và giảng viên`);
  ok(b && b.tth === '' && b.group === '10' && J(b.sessions) === J([['Tư', 9, 2]]) && b.room === 'ONLINE', `${k}: PE018IU nhóm '10', Tư 9/2, ONLINE`);
}
ok(parseClassTableAny(byCase['it-pe-firefox'].text).format === 'iugen-firefox' && parseClassTableAny(byCase['it-pe-chromium'].text).format === 'iugen-chromium', 'nhận đúng nhãn định dạng Firefox / Chromium');
for (const k of ['bm-firefox', 'bm-chromium']) {
  const r = parseClassTableAny(byCase[k].text);
  ok(r.count === 2 && r.errors.length === 0, `${k}: 2 lớp`);
  const b = find(r, 'BM093IU', '01', '01');
  // Bản gốc có 3 dòng lịch (Tư tiết 7, Tư tiết 7 tuần khác, Sáu tiết 4); cùng thứ + tiết thì gộp, như bộ đọc thô.
  ok(b && J(b.sessions) === J([['Tư', 7, 4], ['Sáu', 4, 3]]), `${k}: BM093IU 3 dòng lịch → 2 buổi khác nhau (Tư 7/4, Sáu 4/3)`);
  ok(b && J(b.rooms) === J(['LA2.413', 'LA2.210', 'A2.510']) && b.lecturer === 'T.N.Thùy', `${k}: BM093IU đủ 3 phòng, một giảng viên`);
  ok(J(find(r, 'BM092IU', '01', '01').sessions) === J([['Tư', 1, 4], ['Sáu', 1, 3]]), `${k}: BM092IU đúng`);
}

console.log('— Dữ liệu không phải bảng lớp');
let r = parseClassTableAny('Hello? :V');
ok(r.count === 0 && r.errors.length > 0 && r.format === '', 'Hello? :V → count 0 kèm lỗi');
for (const bad of ['', '   ', null, undefined, 42]) { r = parseClassTableAny(bad); ok(r.count === 0 && r.errors.length > 0, `đầu vào ${J(bad)} → count 0 kèm lỗi`); }
r = parseClassTableAny(flat(rd('edusoft-chrome-IS103IU.txt')).replace('Sáu 1 3', 'Sáu 1 99'));
ok(r.count === 0 && r.errors.length > 0, 'tiết không hợp lệ → count 0, có lỗi (không trả lớp hỏng)');
r = parseClassTableAny(rd('edusoft-chrome-IS103IU.txt'));
ok(Object.getPrototypeOf(r.pool) === Object.prototype && typeof r.pool.hasOwnProperty === 'function', 'pool là object thường');

console.log('— Giới hạn kích thước và tốc độ');
const timed = (s) => { const t = Date.now(); const x = parseClassTableAny(s); return { x, ms: Date.now() - t }; };
for (const [ten, s] of [['1 MB rác chữ', 'Hello? :V '.repeat(1e5)], ['1 MB dấu tab', '\t'.repeat(1e6)], ['1 MB dấu cách', 'a' + ' '.repeat(1e6) + 'IS103IU'], ['1 MB mã môn lặp', 'IS103IU\t'.repeat(1.2e5)], ['1 MB dòng nhiều ô', ('IS103IU\tIS103IU\tTên\t01\t'.repeat(3) + '\n').repeat(2e4)]]) {
  const { x, ms } = timed(s);
  ok(x.count === 0 && x.errors.length > 0 && ms < 1000, `${ten}: trả về trong ${ms} ms (< 1000), count 0`);
}
const big = timed('x'.repeat(1_600_000));
ok(big.x.count === 0 && big.x.errors.length > 0 && big.ms < 1000, 'trên 1,5 MB bị từ chối ngay');
ok(parseClassTableAny('IS103IU\t'.repeat(1e5)).errors.length <= 50, 'số lỗi trả về bị chặn ở 50');

console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
process.exit(failN ? 1 : 0);
