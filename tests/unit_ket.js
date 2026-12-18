'use strict';
// Kiểm thử két mật khẩu (app/ket.js). Chạy: node tests/unit_ket.js
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { Ket, testProtector, dpapiProtector } = require('../app/ket');

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('  HỎNG ' + name + '\n       ' + (e && e.message)); } }
const tmp = () => fs.mkdtempSync(path.join(process.env.IUH_TEST_TMP || os.tmpdir(), 'ket-'));
const USER = 'ITITIU21999', PASS = 'Mat-Khau-Bi-Mat#42';

t('put rồi get đúng; has/list', () => {
  const k = Ket.open(tmp(), testProtector('s1'));
  assert.strictEqual(k.keyError, null);
  k.put('A1', USER, PASS, 5000);
  assert.deepStrictEqual(k.get('A1'), { user: USER, pass: PASS });
  assert.strictEqual(k.has('A1'), true); assert.strictEqual(k.has('Z'), false);
  assert.strictEqual(k.get('Z'), null);
  assert.deepStrictEqual(k.list(), [{ orderId: 'A1', deleteAfter: 5000 }]);
});
t('đọc thô mọi tệp: không có mật khẩu hay MSSV', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1')); k.put('A1', USER, PASS, 1);
  const files = fs.readdirSync(d); assert.ok(files.includes('khoa.dpapi') && files.includes('A1.ket'));
  for (const f of files) {
    const raw = fs.readFileSync(path.join(d, f));
    for (const needle of [USER, PASS, Buffer.from(PASS).toString('base64'), Buffer.from(USER).toString('base64')]) assert.ok(!raw.includes(needle), f + ' chứa dữ liệu rõ');
  }
  const j = JSON.parse(fs.readFileSync(path.join(d, 'A1.ket'), 'utf8'));
  assert.strictEqual(j.v, 1); assert.deepStrictEqual(Object.keys(j).sort(), ['ct', 'deleteAfter', 'iv', 'tag', 'v']);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(path.join(d, 'A1.ket')).mode & 0o777, 0o600);
});
t('mỗi lần ghi dùng IV mới', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1'));
  k.put('A1', USER, PASS, 1); const a = JSON.parse(fs.readFileSync(path.join(d, 'A1.ket'), 'utf8'));
  k.put('A1', USER, PASS, 1); const b = JSON.parse(fs.readFileSync(path.join(d, 'A1.ket'), 'utf8'));
  assert.notStrictEqual(a.iv, b.iv); assert.notStrictEqual(a.ct, b.ct);
});
t('protector khác: get null, has true, có keyError, không ghi đè khoá', () => {
  const d = tmp(); Ket.open(d, testProtector('s1')).put('A1', USER, PASS, 1);
  const before = fs.readFileSync(path.join(d, 'khoa.dpapi'));
  const k2 = Ket.open(d, testProtector('s2'));
  assert.ok(typeof k2.keyError === 'string' && k2.keyError.length > 5);
  assert.strictEqual(k2.get('A1'), null); assert.strictEqual(k2.has('A1'), true);
  assert.throws(() => k2.put('B', USER, PASS, 1), (e) => !e.message.includes(PASS) && !e.message.includes(USER) && /két/i.test(e.message));
  assert.ok(fs.readFileSync(path.join(d, 'khoa.dpapi')).equals(before), 'khoá bị ghi đè');
  assert.strictEqual(Ket.open(d, testProtector('s1')).get('A1').pass, PASS);
});
t('khoá hỏng: keyError, không ghi đè', () => {
  const d = tmp(); Ket.open(d, testProtector('s1')).put('A1', USER, PASS, 1);
  fs.writeFileSync(path.join(d, 'khoa.dpapi'), Buffer.from('rac'));
  const k = Ket.open(d, testProtector('s1')); assert.ok(k.keyError); assert.strictEqual(k.get('A1'), null);
  assert.strictEqual(fs.readFileSync(path.join(d, 'khoa.dpapi')).toString(), 'rac');
});
t('protector null: két tắt, báo lỗi rõ', () => {
  const k = Ket.open(tmp(), null); assert.ok(k.keyError); assert.strictEqual(k.get('A'), null);
  assert.throws(() => k.put('A', USER, PASS, 1));
});
t('remove: ghi đè ngẫu nhiên cùng độ dài rồi mới xoá; thiếu tệp không lỗi', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1')); k.put('A1', USER, PASS, 1);
  const f = path.join(d, 'A1.ket'); const orig = fs.readFileSync(f);
  const real = fs.unlinkSync; let seen = null;
  fs.unlinkSync = (p) => { if (p === f) seen = fs.readFileSync(p); return real(p); };
  try { k.remove('A1'); } finally { fs.unlinkSync = real; }
  assert.ok(seen && seen.length === orig.length && !seen.equals(orig), 'chưa ghi đè trước khi xoá');
  assert.ok(!fs.existsSync(f)); assert.strictEqual(k.has('A1'), false);
  k.remove('A1');
});
t('sweep xoá đúng các mục deleteAfter <= now', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1'));
  k.put('A', USER, PASS, 100); k.put('B', USER, PASS, 200); k.put('C', USER, PASS, 300);
  assert.deepStrictEqual(k.sweep(200).sort(), ['A', 'B']);
  assert.strictEqual(k.has('A'), false); assert.strictEqual(k.has('B'), false); assert.strictEqual(k.has('C'), true);
});
t('extend kéo dài hạn xoá, không cần giải mã, không rút ngắn', () => {
  const k = Ket.open(tmp(), testProtector('s1')); k.put('A', USER, PASS, 100);
  k.extend('A', 500); assert.strictEqual(k.list()[0].deleteAfter, 500);
  k.extend('A', 50); assert.strictEqual(k.list()[0].deleteAfter, 500);
  assert.strictEqual(k.get('A').pass, PASS); assert.deepStrictEqual(k.sweep(499), []);
});
t('đổi tên .ket của A thành B: get(B) null (AAD)', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1')); k.put('A', USER, PASS, 1);
  fs.renameSync(path.join(d, 'A.ket'), path.join(d, 'B.ket'));
  assert.strictEqual(k.get('B'), null);
});
t('sửa ct/tag: get null', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1')); k.put('A', USER, PASS, 1);
  const f = path.join(d, 'A.ket'); const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const ct = Buffer.from(j.ct, 'base64'); ct[0] ^= 1; j.ct = ct.toString('base64'); fs.writeFileSync(f, JSON.stringify(j));
  assert.strictEqual(k.get('A'), null);
});
t('orderId lạ (đường dẫn) bị từ chối; list không giải mã; không để tệp tạm', () => {
  const d = tmp(); const k = Ket.open(d, testProtector('s1'));
  assert.throws(() => k.put('../x', USER, PASS, 1)); assert.throws(() => k.put('', USER, PASS, 1));
  k.put('A', USER, PASS, 1); assert.deepStrictEqual(fs.readdirSync(d).sort(), ['A.ket', 'khoa.dpapi']);
  assert.strictEqual(Ket.open(d, testProtector('khac')).list().length, 1);
});
t('Nh3: DPAPI lỗi thoáng qua lúc mở → thử lại tối đa 3 lần rồi mở được; lỗi cả 3 lần → keyError, không ghi đè khoá', () => {
  const d = tmp(); Ket.open(d, testProtector('s1')).put('A1', USER, PASS, 1);
  const before = fs.readFileSync(path.join(d, 'khoa.dpapi'));
  const real = testProtector('s1'); let calls = 0;
  const flaky = { protect: real.protect, unprotect: (b) => { calls++; if (calls < 3) throw new Error('DPAPI tạm lỗi'); return real.unprotect(b); } };
  const k = Ket.open(d, flaky, { tries: 3, gapMs: 5 });
  assert.strictEqual(k.keyError, null); assert.strictEqual(calls, 3); assert.strictEqual(k.get('A1').pass, PASS);
  calls = -10;
  const k2 = Ket.open(d, flaky, { tries: 3, gapMs: 1 });
  assert.ok(k2.keyError && calls === -7, 'lỗi cả 3 lần phải ra keyError sau đúng 3 lần thử');
  assert.ok(fs.readFileSync(path.join(d, 'khoa.dpapi')).equals(before), 'khoá bị ghi đè');
});
t('Nh3: lúc mở app dùng 3 lần thử cách 2 giây (start-chrome-app.js)', () => {
  const { KET_OPEN_RETRY } = require('../app/ket');
  assert.deepStrictEqual(KET_OPEN_RETRY, { tries: 3, gapMs: 2000 });
  const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'start-chrome-app.js'), 'utf8');
  assert.ok(/Ket\.open\(path\.join\(dataDir, 'ket'\), ketProtector, KET_OPEN_RETRY\)/.test(src), 'start-chrome-app.js không truyền KET_OPEN_RETRY');
});
t('Nh3: mất khoa.dpapi mà két còn tệp .ket → keyError, KHÔNG sinh khoá mới', () => {
  const d = tmp(); Ket.open(d, testProtector('s1')).put('A1', USER, PASS, 1);
  fs.unlinkSync(path.join(d, 'khoa.dpapi'));
  const k = Ket.open(d, testProtector('s1'));
  assert.ok(k.keyError && /khoa\.dpapi/.test(k.keyError), 'phải báo keyError nêu tệp khoá');
  assert.strictEqual(fs.existsSync(path.join(d, 'khoa.dpapi')), false, 'đã sinh khoá mới');
  assert.throws(() => k.put('B', USER, PASS, 1)); assert.strictEqual(k.has('A1'), true);
  const e = tmp(); const k3 = Ket.open(e, testProtector('s1'));
  assert.strictEqual(k3.keyError, null); assert.ok(fs.existsSync(path.join(e, 'khoa.dpapi')), 'két trống → vẫn tạo khoá mới');
});
t('dpapiProtector có giao diện protect/unprotect', () => {
  const p = dpapiProtector(); assert.strictEqual(typeof p.protect, 'function'); assert.strictEqual(typeof p.unprotect, 'function');
});
console.log(`\n${pass} đạt, ${fail} hỏng`); process.exit(fail ? 1 : 0);
