'use strict';
// Kiểm thử ngày đăng ký (08:00 +07), cấu hình giỏ hàng và đơn kiểu giỏ hàng.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), cp = require('node:child_process');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore, InputError } = require(path.join(APP, 'store'));
const { parseRegDate } = require(path.join(APP, 'regdate'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const throwsInput = (fn) => { try { fn(); return false; } catch (e) { return e instanceof InputError; } };

console.log('Ngày đăng ký');
const NOW = Date.parse('2027-01-12T05:59:00+07:00');
let r = parseRegDate('2027-01-12', NOW);
ok(r.ok && r.scheduledAt === Date.parse('2027-01-12T08:00:00+07:00'), 'hôm nay lúc 05:59 hợp lệ, chạy 08:00 +07');
ok(r.ok && r.label === 'Thứ Ba, 12/01/2027 lúc 08:00', 'nhãn: ' + r.label);
r = parseRegDate('2027-01-13', NOW);
ok(r.ok && r.label === 'Thứ Tư, 13/01/2027 lúc 08:00', 'nhãn ngày mai: ' + r.label);
r = parseRegDate('2027-01-12', Date.parse('2027-01-12T06:00:01+07:00'));
ok(!r.ok && /trước 06:00/.test(r.error), 'sau 06:00 cùng ngày bị từ chối: ' + r.error);
r = parseRegDate('2027-01-12', Date.parse('2027-01-12T07:30:00+07:00'));
ok(!r.ok && /trước 06:00/.test(r.error), '07:30 cùng ngày bị từ chối');
r = parseRegDate('2027-01-12', Date.parse('2027-01-12T06:00:00+07:00'));
ok(r.ok, 'đúng 06:00:00 còn nhận (chậm nhất 06:00)');
r = parseRegDate('2027-01-11', NOW);
ok(!r.ok && /đã qua/.test(r.error), 'ngày hôm qua: ' + r.error);
r = parseRegDate('2027-03-20', NOW);
ok(!r.ok && /60 ngày/.test(r.error), 'quá 60 ngày: ' + (r.error || ''));
r = parseRegDate('2027-03-13', NOW);
ok(r.ok, 'đúng 60 ngày vẫn nhận');
r = parseRegDate('2027-03-14', NOW);
ok(!r.ok && /60 ngày/.test(r.error), '61 ngày bị từ chối');
for (const bad of ['12/01/2027', '2027-1-12', '', null, undefined, 20270112, '2027-02-30', '2027-13-01', '2027-01-12 ']) {
  r = parseRegDate(bad, NOW);
  ok(!r.ok && /định dạng|không hợp lệ/.test(r.error), 'định dạng sai bị từ chối: ' + JSON.stringify(bad));
}
// Cận sáng sớm theo giờ VN dù now ở ngày UTC khác
r = parseRegDate('2027-01-12', Date.parse('2027-01-11T23:30:00+07:00'));
ok(r.ok, 'now 23:30 hôm trước (VN) → ngày mai hợp lệ');
r = parseRegDate('2027-01-11', Date.parse('2027-01-11T23:30:00+07:00'));
ok(!r.ok, 'now 23:30 VN, cùng ngày đó đã quá 06:00');

console.log('Múi giờ máy không ảnh hưởng');
for (const tz of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
  const out = cp.execFileSync(process.execPath, ['-e',
    `const {parseRegDate}=require(${JSON.stringify(path.join(APP, 'regdate'))});const a=parseRegDate('2027-01-12',${NOW}),b=parseRegDate('2027-01-12',${Date.parse('2027-01-12T06:00:01+07:00')});console.log(JSON.stringify([a,b]))`],
    { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
  const [a, b] = JSON.parse(out);
  ok(a.ok && a.scheduledAt === Date.parse('2027-01-12T08:00:00+07:00') && a.label === 'Thứ Ba, 12/01/2027 lúc 08:00' && !b.ok, `TZ=${tz}: scheduledAt, nhãn, hạn 06:00 không đổi`);
}

console.log('Kho: cấu hình');
const dir = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'gio-'));
const store = new OrderStore(dir).load();
const cfg = store.getConfig();
ok(cfg.pricePerCourse === 0 && cfg.pricePerImprove === 0 && cfg.dailyCap === 25 && cfg.cartPayExpireMin === 30 && cfg.ctdtReadEnabled === true && cfg.precheckEnabled === true, 'mặc định cấu hình giỏ hàng');
ok(store.updateConfig({ pricePerCourse: 15000, dailyCap: 10, cartPayExpireMin: 45, precheckEnabled: false }).dailyCap === 10, 'cập nhật cấu hình hợp lệ');
ok(throwsInput(() => store.updateConfig({ dailyCap: 0 })) && throwsInput(() => store.updateConfig({ dailyCap: 501 })), 'dailyCap ngoài 1..500 bị từ chối');
ok(throwsInput(() => store.updateConfig({ cartPayExpireMin: 4 })) && throwsInput(() => store.updateConfig({ cartPayExpireMin: 241 })), 'cartPayExpireMin ngoài 5..240 bị từ chối');
ok(throwsInput(() => store.updateConfig({ pricePerCourse: -1 })) && throwsInput(() => store.updateConfig({ pricePerImprove: 1.5 })), 'giá âm/không nguyên bị từ chối');
ok(throwsInput(() => store.updateConfig({ ctdtReadEnabled: 'yes' })), 'cờ không phải boolean bị từ chối');

console.log('Kho: đơn kiểu giỏ hàng');
const cart = [{ code: 'IS103IU', name: 'Hệ thống thông tin', tc: 3, kind: 'main' }, { code: 'IT069IU', name: 'Cấu trúc dữ liệu', tc: 4, kind: 'improve' }];
const plan = [{ code: 'IS103IU', name: '', options: [{ group: '01', tth: '', sessions: [], classCode: '' }] }];
const mk = (extra = {}) => ({ kind: 'register', studentCode: 'ITITIU24001', contact: 'a@b.c', cart, regDate: '2027-01-13', parsedPlan: plan, ...extra });
const o1 = store.createOrder(mk(), { startStatus: 'awaiting_payment', pay: { payStatus: 'paid' } });
ok(o1.regDate === '2027-01-13' && o1.cart.length === 2 && o1.wrongDate === false && o1.ketUntil === 0, 'đơn giỏ có regDate/cart/wrongDate/ketUntil, không cần rawPlanText');
ok(JSON.stringify(o1.parsedPlan) === JSON.stringify(plan), 'parsedPlan lấy từ input.parsedPlan');
store.createOrder(mk({ studentCode: 'ITITIU24002' }), { startStatus: 'awaiting_payment' });
const o3 = store.createOrder(mk({ studentCode: 'ITITIU24003' }), { startStatus: 'awaiting_payment', pay: { payStatus: 'free' } });
store.createOrder(mk({ studentCode: 'ITITIU24004', regDate: '2027-01-14' }), { pay: { payStatus: 'paid' } });
ok(store.countPaidForDate('2027-01-13') === 2, 'countPaidForDate: paid + free = 2, chưa trả không đếm');
store.updateOrder(o3.id, { status: 'cancelled' });
ok(store.countPaidForDate('2027-01-13') === 1, 'đơn đã huỷ không đếm');
ok(store.countPaidForDate('2027-01-14') === 1 && store.countPaidForDate('2030-01-01') === 0, 'đếm theo ngày');
ok(throwsInput(() => store.createOrder(mk({ cart: [{ code: 'abc', name: 'x', tc: 3, kind: 'main' }] }))), 'mã môn sai dạng → InputError');
ok(throwsInput(() => store.createOrder(mk({ cart: [{ code: 'IS103IU', name: 'x', tc: 16, kind: 'main' }] }))), 'tc > 15 → InputError');
ok(throwsInput(() => store.createOrder(mk({ cart: [{ code: 'IS103IU', name: 'x', tc: 2.5, kind: 'main' }] }))), 'tc không nguyên → InputError');
ok(throwsInput(() => store.createOrder(mk({ cart: [{ code: 'IS103IU', name: 'x', tc: 3, kind: 'other' }] }))), 'kind lạ → InputError');
ok(throwsInput(() => store.createOrder(mk({ cart: [] }))), 'giỏ trống → InputError');
const big = Array.from({ length: 16 }, (_, i) => ({ code: 'IS1' + String(i).padStart(2, '0') + 'IU', name: 'm', tc: 3, kind: 'main' }));
ok(throwsInput(() => store.createOrder(mk({ cart: big }))), 'giỏ > 15 môn → InputError');
ok(throwsInput(() => store.createOrder(mk({ cart: [cart[0], cart[0]] }))), 'trùng mã môn → InputError');
ok(throwsInput(() => store.createOrder(mk({ regDate: '13/01/2027' }))), 'regDate sai dạng → InputError');
ok(throwsInput(() => store.createOrder(mk({ cart: [{ code: 'IS103IU', name: 'mật khẩu: abc', tc: 3, kind: 'main' }] }))), 'tên môn chứa mật khẩu → InputError');
ok(throwsInput(() => store.createOrder(mk({ parsedPlan: 'x' }))), 'parsedPlan không phải mảng → InputError');
const old = store.createOrder({ kind: 'register', studentCode: 'ITITIU24009', contact: '', rawPlanText: 'IS103IU: 01' });
ok(old.regDate === '' && Array.isArray(old.cart) && old.cart.length === 0 && old.parsedPlan.length === 1, 'đơn kiểu cũ vẫn chạy, regDate rỗng');
// Giữ nguyên các trường khi cập nhật đơn giỏ
const upd = store.updateOrder(o1.id, { studentCode: 'ITITIU24001', wrongDate: true, ketUntil: 123 });
ok(upd.cart.length === 2 && upd.regDate === '2027-01-13' && upd.wrongDate === true && upd.ketUntil === 123, 'updateOrder giữ giỏ và nhận wrongDate/ketUntil');
ok(JSON.stringify(upd.parsedPlan) === JSON.stringify(plan), 'updateOrder không làm mất parsedPlan của đơn giỏ');

const m = /const IU_CODE_RE = (\/.*\/);/.exec(fs.readFileSync(path.join(__dirname, '..', 'extension', 'common.js'), 'utf8'));
const m2 = /const IU_CODE_RE = (\/.*\/);/.exec(fs.readFileSync(path.join(APP, 'store.js'), 'utf8'));
ok(m && m2 && m[1] === m2[1], 'IU_CODE_RE của store khớp extension/common.js');
// Nh12: một nguồn cho mẫu mã môn và số môn tối đa phía máy chủ; tệp .cmd giữ CRLF
for (const f of ['chrome-orchestrator.js', 'server.js']) {
  const src = fs.readFileSync(path.join(APP, f), 'utf8');
  ok(!/const IU_CODE_RE\s*=/.test(src) && !/const CART_MAX\s*=/.test(src), `Nh12: ${f} dùng IU_CODE_RE/CART_MAX của store (không chép tay)`);
}
{ const cmd = fs.readFileSync(path.join(__dirname, '..', 'Chay-Kiem-Thu.cmd'), 'utf8');
  ok(cmd.includes('\r\n') && !/[^\r]\n/.test(cmd), 'Nh12: Chay-Kiem-Thu.cmd dùng CRLF');
  ok(/^\*\.cmd -text$/m.test(fs.readFileSync(path.join(__dirname, '..', '.gitattributes'), 'utf8')), 'Nh12: .gitattributes giữ nguyên CRLF cho *.cmd'); }

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} đạt, ${failN} hỏng`);
process.exit(failN ? 1 : 0);
