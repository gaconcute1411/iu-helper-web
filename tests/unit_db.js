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
  ok(db2.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n === D.MIGRATIONS.length, 'mở lại không chạy lại migration');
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

console.log('— giao dịch ngân hàng (bank_transactions)');
{
  // DB cũ chỉ có migration 1 → mở lại tự lên version 2, dữ liệu cũ còn nguyên
  const { DatabaseSync } = require('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iudb-v1-'));
  const raw = new DatabaseSync(path.join(dir, 'iu-helper.db'));
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);');
  raw.exec(D.MIGRATIONS[0].sql);
  raw.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(1, 1700000000000);
  D.insertOrder(raw, legacy.orders[2]);
  raw.close();
  const up = D.openDb(dir);
  ok(up.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version).join() === '1,2', 'DB bản 1 tự nâng lên bản 2');
  ok(util.isDeepStrictEqual(D.getOrder(up, legacy.orders[2].id), legacy.orders[2]) && D.listBankTx(up).length === 0, 'nâng cấp giữ nguyên dữ liệu cũ');
  up.close();
}
{
  const db = D.openDb(':memory:');
  ok(D.hasBankTx(db, 'sepay:101') === false, 'chưa có giao dịch');
  const ins = D.insertBankTx(db, { txId: 'sepay:101', provider: 'SePay', at: 1700000010000, amount: 50000, content: 'IUH 20260101AA01', orderId: null, status: 'unmatched', note: 'Ghi chú ban đầu', createdAt: 1700000010001, handledAt: null });
  ok(ins.txId === 'sepay:101' && ins.orderId === null && ins.handledAt === null && D.hasBankTx(db, 'sepay:101'), 'ghi giao dịch và hasBankTx');
  let threw = false; try { D.insertBankTx(db, { txId: 'sepay:101', provider: 'SePay', amount: 1, status: 'unmatched' }); } catch { threw = true; }
  ok(threw && D.listBankTx(db).length === 1, 'trùng mã giao dịch bị chặn');
  ok(D.updateBankTx(db, 'sepay:999', { status: 'matched' }) === null, 'sửa giao dịch không có → null');
  const up = D.updateBankTx(db, 'sepay:101', { status: 'matched', orderId: 'ORD-20260101-AA01', handledAt: 1700000020000, note: undefined });
  ok(up.status === 'matched' && up.orderId === 'ORD-20260101-AA01' && up.handledAt === 1700000020000 && up.note === 'Ghi chú ban đầu', 'sửa giữ note khi không truyền, ghi handledAt');
  ok(D.updateBankTx(db, 'sepay:101', { note: 'Đã gán tay' }).note === 'Đã gán tay', 'ghi note mới');
  db.close();
}
{
  const db = D.openDb(':memory:');
  for (let i = 1; i <= 5; i++) D.insertBankTx(db, { txId: `casso:${i}`, provider: 'Casso', at: 1700000000000 + i * 1000, amount: i * 10000, content: `GD ${i}`, status: 'unmatched', note: '', createdAt: 1700000000000 + i * 1000 }, 3);
  ok(D.BANK_TX_MAX === 5000 && D.listBankTx(db).map((r) => r.txId).join() === 'casso:3,casso:4,casso:5', 'giữ tối đa N giao dịch mới nhất');
  db.close();
}
{
  const bank = [
    { txId: 'sepay:201', provider: 'SePay', at: 1700000100000, amount: 50000, content: 'CK IUH 20260101BB01', orderId: 'ORD-20260101-BB01', status: 'matched', note: 'Khớp tự động', createdAt: 1700000100100, handledAt: 1700000100200 },
    { txId: 'casso:202', provider: 'Casso', at: 1700000200000, amount: 30000, content: 'Chuyen tien', orderId: null, status: 'unmatched', note: '', createdAt: 1700000200100, handledAt: null },
  ];
  const dir = freshDir(); fs.writeFileSync(path.join(dir, 'bank-tx.json'), JSON.stringify(bank));
  const db = D.openDb(dir);
  const c1 = D.migrateFromJson(db, dir), c2 = D.migrateFromJson(db, dir);
  ok(c1.bankTx === 2 && c2.bankTx === 0, 'chuyển bank-tx.json 1 lần, chạy lại không nhân đôi');
  ok(util.isDeepStrictEqual(D.listBankTx(db), bank), 'giao dịch đọc lại giống hệt');
  db.close();
  // store.js: tự chuyển bank-tx.json khi mở lần đầu, và các method dùng bởi webhook
  const dir2 = freshDir(); fs.writeFileSync(path.join(dir2, 'bank-tx.json'), JSON.stringify(bank));
  const s = new OrderStore(dir2).load();
  ok(s.listBankTx().length === 2 && s.hasBankTx('casso:202'), 'store tự chuyển bank-tx.json');
  const t = s.addBankTx({ txId: 'iuh:x1', provider: 'Khác', amount: 10000, content: 'IUH test', status: 'unmatched', note: 'thử' });
  ok(t.handledAt === null && s.listBankTx().at(-1).txId === 'iuh:x1', 'addBankTx ghi cuối danh sách');
  ok(s.updateBankTx('iuh:x1', { handledAt: 123, note: undefined }).note === 'thử' && s.updateBankTx('khong-co', { handledAt: 1 }) === null, 'updateBankTx như bản JSON');
  s.close();
  const s2 = new OrderStore(dir2).load();
  ok(s2.listBankTx().length === 3, 'mở lại không nhân đôi giao dịch');
  s2.close();
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'iudb-bad-')); fs.writeFileSync(path.join(dir3, 'bank-tx.json'), '{"a":1}');
  let bad = ''; try { new OrderStore(dir3).load(); } catch (e) { bad = e.message; }
  ok(bad === 'bank-tx.json hỏng.', 'bank-tx.json hỏng → báo lỗi');
}

console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
