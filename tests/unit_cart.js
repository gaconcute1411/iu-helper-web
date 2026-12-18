'use strict';
const fs = require('node:fs'), path = require('node:path');
const { quoteCart, buildPlan } = require(path.join(__dirname, '..', 'app', 'cart'));
const { iuParseClassTable, iuClash } = require(path.join(__dirname, '..', 'extension', 'common.js'));
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const read = (f) => fs.readFileSync(path.join(__dirname, 'mau-dan', f), 'utf8');
const pool = Object.assign({}, iuParseClassTable(read('edusoft-chrome-IS103IU.txt')).pool, iuParseClassTable(read('edusoft-chrome-IT069IU-co-lab.txt')).pool);
const cfg = { pricePerCourse: 50000, pricePerImprove: 30000 };
const it = (code, kind = 'main', tc = 3) => ({ code, name: code + ' name', tc, kind });

ok(pool.IS103IU && pool.IS103IU.length && pool.IT069IU && pool.IT069IU.length, 'pool mẫu có IS103IU và IT069IU');
let q = quoteCart({ items: [it('IS103IU'), it('IT069IU')], pool, cfg });
ok(q.clash === false && q.picks && q.picks.IS103IU && q.picks.IT069IU, 'giỏ 2 môn: không trùng, có picks');
ok(!iuClash(q.picks.IS103IU.sessions, q.picks.IT069IU.sessions), 'picks không trùng tiết');
ok(q.totalTc === 6 && q.items.length === 2 && q.items.every((x) => x.hasClasses), 'tổng tín chỉ, hasClasses');
ok(q.auto.length === 0, 'auto rỗng');
q = quoteCart({ items: [it('IS103IU'), it('IT069IU'), it('IS999IU', 'improve')], pool, cfg });
ok(q.amount === 130000, 'giá 2 chính + 1 cải thiện = 130000');
ok(q.auto.length === 1 && q.auto[0] === 'IS999IU' && q.items[2].hasClasses === false, 'IS999IU vào auto');
ok(q.picks && !q.picks.IS999IU && q.clash === false, 'môn không lớp không làm hỏng picks');
ok(quoteCart({ items: [it('IS103IU')], pool, cfg: {} }).amount === 0, 'thiếu cfg giá -> 0');
// N1: để trống giá cải thiện (0) → môn cải thiện tính bằng giá môn chính, không bao giờ miễn phí
ok(quoteCart({ items: [it('IS103IU', 'improve'), it('IT069IU', 'improve')], pool, cfg: { pricePerCourse: 50000, pricePerImprove: 0 } }).amount === 100000, 'N1: giá cải thiện 0 → 2 môn cải thiện tính giá môn chính = 100000');
ok(quoteCart({ items: [it('IS103IU', 'improve')], pool, cfg: { pricePerCourse: 50000, pricePerImprove: 30000 } }).amount === 30000, 'N1: có giá cải thiện riêng → dùng giá đó');
let plan = buildPlan({ items: [it('IS103IU'), it('IS999IU')], pool });
ok(plan.length === 2 && plan[1].code === 'IS999IU' && plan[1].options.length === 0, 'buildPlan: môn thiếu options rỗng');
ok(plan[0].options.length >= 1 && plan[0].options.length <= 3 && plan[0].options[0].sessions.length, 'buildPlan: nhóm chính + dự phòng <= 2');
// trùng giờ
const mk = (code, g) => ({ code, name: code, group: g, tth: '', classCode: 'X' + g, sessions: [['Hai', 1, 3]] });
const cp = { AA101: [mk('AA101', '01'), mk('AA101', '02')], BB101: [mk('BB101', '01')] };
q = quoteCart({ items: [it('AA101'), it('BB101')], pool: cp, cfg });
ok(q.clash === true && q.picks === null, 'mọi lớp trùng giờ -> clash, picks null');
// preferred
const second = pool.IS103IU[1];
plan = buildPlan({ items: [it('IS103IU')], pool, preferred: { IS103IU: { group: second.group, tth: second.tth } } });
ok(plan[0].options[0].group === second.group && plan[0].options[0].tth === second.tth, 'preferred còn trong pool được dùng làm nhóm chính');
plan = buildPlan({ items: [it('IS103IU')], pool, preferred: { IS103IU: { group: '99', tth: '' } } });
ok(plan[0].options.length >= 1 && plan[0].options[0].group !== '99', 'preferred không còn -> nhóm khác, không lỗi');
plan = buildPlan({ items: [it('IS103IU')], pool, preferred: { IS103IU: { group: second.group, tth: second.tth } } });
ok(new Set(plan[0].options.map((o) => o.group + '|' + o.tth)).size === plan[0].options.length, 'không lặp nhóm');
plan = buildPlan({ items: [it('AA101'), it('BB101')], pool: cp });
ok(plan.length === 2 && plan.every((p) => p.options.length >= 1), 'buildPlan khi trùng giờ vẫn ra kế hoạch');

// ---- Giới hạn bước: giỏ lớn không được làm đơ ----
const DAYS6 = ['Hai', 'Ba', 'Tu', 'Nam', 'Sau', 'Bay'];
const big = {}, bigItems = [];
for (let c = 1; c <= 13; c++) {
  const code = 'BG' + String(c).padStart(3, '0');
  big[code] = DAYS6.map((d, g) => ({ code, name: code, group: String(g + 1).padStart(2, '0'), tth: '', classCode: 'K' + c + g, sessions: [[d, c, 1]] }));
  bigItems.push(it(code));
}
for (const code of ['CL001', 'CL002']) {   // 2 môn luôn trùng nhau, xếp cuối
  big[code] = DAYS6.map((d, g) => ({ code, name: code, group: String(g + 1).padStart(2, '0'), tth: '', classCode: 'Z' + code + g, sessions: [['Hai', 20, 3]] }));
  bigItems.push(it(code));
}
let t0 = Date.now();
const bp = buildPlan({ items: bigItems, pool: big });
const dtPlan = Date.now() - t0;
ok(dtPlan < 1000, `buildPlan 15 môn x 6 nhóm (2 môn luôn trùng) xong < 1s (${dtPlan}ms)`);
ok(bp.length === 15 && bp.every((p, i) => p.code === bigItems[i].code && p.options.length >= 1 && p.options.length <= 3), 'buildPlan lớn: đủ 15 môn, mỗi môn có nhóm');
ok(bp.every((p) => new Set(p.options.map((o) => o.group + '|' + o.tth)).size === p.options.length), 'buildPlan lớn: không lặp nhóm');
const pref = { BG003: { group: '04', tth: '' }, BG010: { group: '06', tth: '' } };
t0 = Date.now();
const bp2 = buildPlan({ items: bigItems, pool: big, preferred: pref });
ok(Date.now() - t0 < 1000, 'buildPlan lớn có preferred xong < 1s');
ok(bp2.find((p) => p.code === 'BG003').options[0].group === '04' && bp2.find((p) => p.code === 'BG010').options[0].group === '06', 'buildPlan lớn: preferred không trùng được giữ làm nhóm chính');
t0 = Date.now();
const bq = quoteCart({ items: bigItems, pool: big, cfg });
const dtQuote = Date.now() - t0;
ok(dtQuote < 1000, `quoteCart giỏ lớn xong < 1s (${dtQuote}ms)`);
ok(bq.truncated === true && bq.clash === true && bq.picks === null, 'quoteCart giỏ lớn: 2 môn chắc chắn trùng mọi nhóm -> truncated + clash đúng');
// trùng giờ KHÔNG chứng minh được từng cặp (3 môn chỉ có 2 khung giờ): không được khẳng định clash
const PG = { X1: ['Hai', 20, 3], X2: ['Ba', 20, 3] };
const big2 = Object.assign({}, big);
const unk = [];
for (const code of ['PG001', 'PG002', 'PG003']) {
  big2[code] = Array.from({ length: 7 }, (_, g) => ({ code, name: code, group: '0' + (g + 1), tth: '', classCode: 'P' + code + g, sessions: [PG[g % 2 ? 'X1' : 'X2']] }));
  unk.push(it(code));
}
const items3 = bigItems.slice(0, 13).concat(unk);
t0 = Date.now();
const bq3 = quoteCart({ items: items3, pool: big2, cfg });
ok(Date.now() - t0 < 1000 && bq3.truncated === true && bq3.clash === false && bq3.picks && Object.keys(bq3.picks).length === 16, 'quoteCart không chứng minh được trùng giờ: truncated, clash=false, picks tham lam');
const bp3 = buildPlan({ items: items3, pool: big2 });
ok(bp3.length === 16 && bp3.every((p) => p.options.length >= 1), 'buildPlan cùng giỏ: đủ 16 môn, đều có nhóm');
// giỏ lớn không trùng: vẫn có kết quả hợp lệ
const bigOk = bigItems.slice(0, 13);
t0 = Date.now();
const bq2 = quoteCart({ items: bigOk, pool: big, cfg });
ok(Date.now() - t0 < 1000 && bq2.clash === false && bq2.picks, 'quoteCart 13 môn x 6 nhóm không trùng: nhanh, có picks');
const codes13 = bigOk.map((x) => x.code);
let clash13 = false;
for (let a = 0; a < 13; a++) for (let b = a + 1; b < 13; b++) if (iuClash(bq2.picks[codes13[a]].sessions, bq2.picks[codes13[b]].sessions)) clash13 = true;
ok(!clash13, 'picks tham lam/giới hạn không trùng giờ khi còn cách tránh');
// iuGenerate không maxSteps: kết quả cũ y nguyên; có maxSteps nhỏ thì truncated
const { iuGenerate } = require(path.join(__dirname, '..', 'extension', 'common.js'));
const g1 = iuGenerate(pool, { codes: ['IS103IU', 'IT069IU'], onlyOpen: false, prefer: 'few', limit: 2000 });
const g2 = iuGenerate(pool, { codes: ['IS103IU', 'IT069IU'], onlyOpen: false, prefer: 'few', limit: 2000, maxSteps: 1e9 });
const sig = (g) => JSON.stringify(g.schedules.map((s) => Object.fromEntries(Object.entries(s.picks).map(([k, v]) => [k, v.group + '|' + v.tth]))));
ok(g1.schedules.length > 0 && sig(g1) === sig(g2) && g1.truncated === false && g2.truncated === false, 'iuGenerate: maxSteps đủ lớn cho kết quả y hệt bản không giới hạn');
ok(!('stepsExceeded' in g1) && g1.truncated === false, 'iuGenerate không maxSteps: hình dạng kết quả như cũ');
const g3 = iuGenerate(big, { codes: bigItems.map((x) => x.code), maxSteps: 1000 });
ok(g3.truncated === true && g3.stepsExceeded === true, 'iuGenerate maxSteps nhỏ: truncated + stepsExceeded');

console.log(`\n${pass} đạt, ${failN} hỏng`); process.exit(failN ? 1 : 0);
