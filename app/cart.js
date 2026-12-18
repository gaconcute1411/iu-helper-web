'use strict';
// Giỏ hàng: tính tiền, thời khoá biểu dự kiến, dựng kế hoạch cho IU Helper.
// Dùng đúng bộ xếp lịch của IU Helper (extension/common.js) để web, app và slot cùng một kết quả.
const path = require('node:path');
const { iuGenerate, iuScheduleToPlan, iuClash } = require(path.join(__dirname, '..', 'extension', 'common.js'));

const hasClasses = (pool, code) => !!(pool && Array.isArray(pool[code]) && pool[code].length);
const price = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
// maxSteps: giỏ lớn (nhiều môn x nhiều nhóm) làm quay lui nổ theo luỹ thừa; lúc 08:00 không được phép đơ.
const GEN = { onlyOpen: false, prefer: 'few', limit: 2000, maxSteps: 100000 };
const sameGroup = (x, p) => !!p && x.group === p.group && (x.tth || '') === (p.tth || '');
const clashesAny = (x, list) => list.some((y) => iuClash(x.sessions, y.sessions));
const toOption = (x) => ({ group: x.group, tth: x.tth || '', sessions: x.sessions.map(([d, s, l]) => [d, s, l]), classCode: x.classCode || '' });

// Kế hoạch tham lam (không quay lui, O(n*m)): môn ít lựa chọn trước; nhóm khách ưu tiên nếu còn và không trùng,
// không thì nhóm đầu không trùng, không thì nhóm đầu; rồi tối đa 2 nhóm dự phòng (không trùng trước).
function greedyPick(codes, pool, preferred) {
  const order = codes.slice().sort((a, b) => pool[a].length - pool[b].length);
  const mains = {}, picked = [];
  for (const c of order) {
    const list = pool[c];
    const pref = list.find((x) => sameGroup(x, preferred[c]));
    const x = (pref && !clashesAny(pref, picked) && pref) || list.find((y) => !clashesAny(y, picked)) || list[0];
    mains[c] = x; picked.push(x);
  }
  const plan = {};
  for (const c of codes) {
    const others = codes.filter((o) => o !== c).map((o) => mains[o]);
    const rest = pool[c].filter((x) => x !== mains[c]);
    const backups = rest.filter((x) => !clashesAny(x, others)).concat(rest.filter((x) => clashesAny(x, others))).slice(0, 2);
    plan[c] = { code: c, name: mains[c].name || '', options: [mains[c]].concat(backups).map(toOption) };
  }
  return { mains, plan };
}

// Chắc chắn trùng giờ: có một cặp môn mà MỌI nhóm của môn này đều trùng MỌI nhóm của môn kia (điều kiện đủ, rẻ O(n²m²)).
function provenClash(codes, pool) {
  for (let a = 0; a < codes.length; a++) for (let b = a + 1; b < codes.length; b++) {
    if (pool[codes[a]].every((x) => pool[codes[b]].every((y) => iuClash(x.sessions, y.sessions)))) return true;
  }
  return false;
}

function quoteCart({ items, pool, cfg }) {
  items = Array.isArray(items) ? items : [];
  cfg = cfg || {};
  const rows = items.map((i) => ({
    code: i.code, name: i.name || (pool && pool[i.code] && pool[i.code][0] && pool[i.code][0].name) || '',
    tc: Number(i.tc) || 0, kind: i.kind === 'improve' ? 'improve' : 'main', hasClasses: hasClasses(pool, i.code)
  }));
  const main = rows.filter((r) => r.kind === 'main').length, improve = rows.length - main;
  // Giá cải thiện hiệu lực: để trống (0) = tính như môn chính – không bao giờ ra môn miễn phí vì quên điền ô này
  const improvePrice = price(cfg.pricePerImprove) > 0 ? price(cfg.pricePerImprove) : price(cfg.pricePerCourse);
  const amount = main * price(cfg.pricePerCourse) + improve * improvePrice;
  const auto = rows.filter((r) => !r.hasClasses).map((r) => r.code);
  const codes = rows.filter((r) => r.hasClasses).map((r) => r.code);
  let picks = null, clash = false, truncated = false;
  if (codes.length) {
    const g = iuGenerate(pool, Object.assign({ codes }, GEN));
    truncated = !!g.stepsExceeded;
    if (g.schedules.length) picks = g.schedules[0].picks;
    else if (truncated && !provenClash([...new Set(codes)], pool)) picks = greedyPick([...new Set(codes)], pool, {}).mains;   // chưa tìm hết: không khẳng định trùng giờ
    else clash = true;
  } else picks = {};
  const out = { items: rows, totalTc: rows.reduce((s, r) => s + r.tc, 0), amount, picks, clash, auto };
  if (truncated) out.truncated = true;
  return out;
}

function buildPlan({ items, pool, preferred }) {
  items = Array.isArray(items) ? items : [];
  preferred = preferred || {};
  const nameOf = (i) => i.name || (pool && pool[i.code] && pool[i.code][0] && pool[i.code][0].name) || '';
  const withCls = items.filter((i) => hasClasses(pool, i.code));
  const codes = [...new Set(withCls.map((i) => i.code))];
  let byCode = {};
  const all = codes.length ? iuGenerate(pool, Object.assign({ codes }, GEN)) : null;
  if (all && all.stepsExceeded) {
    // Tìm kiếm quá ngân sách bước: dựng tham lam ngay, không chạy thêm vòng quay lui nào nữa.
    byCode = greedyPick(codes, pool, preferred).plan;
  } else if (all) {
    // Thu hẹp theo nhóm khách ưu tiên (chỉ khi nhóm đó còn trong pool); nếu thành trùng giờ thì bỏ ưu tiên.
    const narrowed = Object.assign({}, pool);
    for (const c of codes) {
      const p = preferred[c];
      const hit = p && pool[c].find((x) => x.group === p.group && (x.tth || '') === (p.tth || ''));
      if (hit) narrowed[c] = [hit];
    }
    let first = null;
    if (Object.keys(narrowed).some((c) => narrowed[c] !== pool[c])) {
      const n = iuGenerate(narrowed, Object.assign({ codes }, GEN));
      if (n.schedules.length) first = n.schedules[0];
    }
    if (!first && all.schedules.length) first = all.schedules[0];
    if (first) {
      for (const p of iuScheduleToPlan(first, all.schedules, pool)) byCode[p.code] = p;
    } else {
      // Trùng giờ không tránh được: vẫn dựng nhóm cho từng môn (ưu tiên trước) để slot tự xử lý.
      for (const c of codes) {
        const p = preferred[c];
        const list = pool[c].slice().sort((a, b) => (p && b.group === p.group && (b.tth || '') === (p.tth || '')) - (p && a.group === p.group && (a.tth || '') === (p.tth || '')));
        byCode[c] = { code: c, name: list[0].name || '', options: list.slice(0, 3).map((x) => ({ group: x.group, tth: x.tth || '', sessions: x.sessions.map(([d, s, l]) => [d, s, l]), classCode: x.classCode || '' })) };
      }
    }
  }
  return items.map((i) => {
    const p = byCode[i.code];
    return p ? { code: i.code, name: p.name || nameOf(i), options: p.options } : { code: i.code, name: nameOf(i), options: [] };
  });
}

module.exports = { quoteCart, buildPlan };
