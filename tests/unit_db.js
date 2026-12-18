'use strict';
// Kiểm thử lớp SQLite (app/db.js) và việc store.js tự chuyển dữ liệu JSON cũ sang SQLite.
// Chạy: node tests/unit_db.js   (cần Node >= 22.13)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), util = require('node:util');
const D = require('../app/db');
const { OrderStore } = require('../app/store');
const FX = path.join(__dirname, 'fixtures', 'legacy-json');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const read = (f) => JSON.parse(fs.readFileSync(path.join(FX, f), 'utf8'));
function freshDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iudb-'));
  for (const f of ['orders.json', 'invites.json', 'ledger.json']) fs.copyFileSync(path.join(FX, f), path.join(dir, f));
  return dir;
}
const legacy = { orders: read('orders.json'), invites: read('invites.json'), ledger: read('ledger.json') };

console.log('— db.js: chuyển JSON → SQLite');
{
  const dir = freshDir(), db = D.openDb(dir);
  const c1 = D.migrateFromJson(db, dir), c2 = D.migrateFromJson(db, dir);
  ok(c1.orders === legacy.orders.length && c1.invites === legacy.invites.length && c1.ledger === legacy.ledger.length && c1.invitesLinked === 1, 'lần 1 chuyển đủ dòng');
  ok(c2.orders === 0 && c2.invites === 0 && c2.ledger === 0 && c2.payments === 0, 'chạy lại lần 2 không thêm dòng');
  for (const o of legacy.orders) ok(util.isDeepStrictEqual(D.getOrder(db, o.id), o), 'đọc lại đơn giống hệt ' + o.id);
  ok(util.isDeepStrictEqual(D.listInvites(db), legacy.invites), 'mã mời giống hệt, đúng thứ tự');
  ok(util.isDeepStrictEqual(D.listLedger(db), legacy.ledger), 'sổ thu chi giống hệt, đúng thứ tự');
  let threw = false; try { D.updateOrder(db, legacy.orders[0].id, { status: 'bogus' }); } catch { threw = true; }
  ok(threw, 'CHECK chặn trạng thái lạ');
  ok(D.listOrders(db, { q: "%' OR 1=1 --" }).length === 0, 'tìm kiếm có ký tự lạ không rò dữ liệu');
  ok(D.listOrders(db, { needPassword: false }).length === legacy.orders.length, 'lọc theo trường không có cột riêng vẫn chạy');
  db.close();
  const db2 = D.openDb(dir);
  ok(db2.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n === 1, 'mở lại không chạy lại migration');
  db2.close();
}

console.log('— store.js trên SQLite');
{
  const dir = freshDir();
  const s = new OrderStore(dir).load();
  const [survey, register, done] = legacy.orders;
  ok(s.listOrders().map((o) => o.id).join() === legacy.orders.map((o) => o.id).join(), 'đơn giữ thứ tự tạo');
  ok(s.getOrder(survey.id).status === 'queued' && s.getOrder(survey.id).logs.at(-1).includes('khởi động lại'), 'đơn khảo sát đang chờ → xếp lại');
  ok(s.getOrder(register.id).status === 'needs_attention' && s.getOrder(register.id).needPassword === true, 'đơn đăng ký → cần nhập lại mật khẩu');
  ok(s.consumeRecovered().map((o) => o.id).join() === register.id, 'consumeRecovered trả đúng đơn đăng ký');
  ok(util.isDeepStrictEqual(s.getOrder(done.id), done), 'đơn đã xong giữ nguyên từng trường (kể cả thanh toán)');
  s.close();
  const s2 = new OrderStore(dir).load();
  ok(s2.listOrders().length === legacy.orders.length && s2.listInvites().length === legacy.invites.length && s2.listLedger().length === legacy.ledger.length, 'mở lại không nhân đôi');
  const nInv = s2.listInvites().length, nLed = s2.listLedger().length;
  const orig = s2.addLedger.bind(s2); let k = 0;
  s2.addLedger = (e) => { if (++k === 2) throw new Error('boom'); return orig(e); };
  try { s2.createInvites(3, 'any', 'b', { price: 1000, paid: true }); } catch {}
  s2.addLedger = orig;
  ok(s2.listInvites().length === nInv && s2.listLedger().length === nLed, 'createInvites lỗi giữa chừng → không ghi gì (transaction)');
  ok(s2.activeFor(survey.studentCode, 'survey') === true && s2.activeFor(done.studentCode, 'survey') === false, 'activeFor đúng');
  ok(s2.deleteInvite(legacy.invites[0].code) === false && s2.deleteInvite(legacy.invites[1].code) === true, 'không xoá mã đã dùng, xoá được mã chưa dùng');
  const t = 't'.repeat(30), oL = s2.createOrder({ kind: 'survey', studentCode: 'ITITIU24009', surveyKinds: ['service'] }, { lookupToken: t, source: 'web' });
  ok(s2.checkLookup(oL.id, t)?.id === oL.id && s2.checkLookup(oL.id, 'u'.repeat(30)) === null, 'checkLookup đúng/sai token');
  ok(s2.getInvite("x' OR '1'='1") === null && s2.checkInvite("' OR 1=1 --", 'any') === false, 'mã mời lạ không lọt');
  s2.close();
}

console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
