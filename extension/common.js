// IU Helper – phần dùng chung (popup, content, background).
// Mô hình kế hoạch: [{ code, name, options: [{ group, tth, sessions: [[thứ, tiếtBĐ, sốTiết|null]], classCode }] }]

const IU_DAYS = ["Hai", "Ba", "Tư", "Năm", "Sáu", "Bảy", "CN"];
const IU_DAY_ALIAS = {
  "hai": "Hai", "2": "Hai", "t2": "Hai", "mon": "Hai", "monday": "Hai",
  "ba": "Ba", "3": "Ba", "t3": "Ba", "tue": "Ba", "tuesday": "Ba",
  "tư": "Tư", "tu": "Tư", "4": "Tư", "t4": "Tư", "wed": "Tư", "wednesday": "Tư",
  "năm": "Năm", "nam": "Năm", "5": "Năm", "t5": "Năm", "thu": "Năm", "thursday": "Năm",
  "sáu": "Sáu", "sau": "Sáu", "6": "Sáu", "t6": "Sáu", "fri": "Sáu", "friday": "Sáu",
  "bảy": "Bảy", "bay": "Bảy", "7": "Bảy", "t7": "Bảy", "sat": "Bảy", "saturday": "Bảy",
  "cn": "CN", "chủ nhật": "CN", "chu nhat": "CN", "sun": "CN", "sunday": "CN"
};
// Giờ tiết học HCMIU (thông báo ĐKHP HK2 2026–2027)
const IU_PERIOD_TIME = ["", "08:00", "08:50", "09:40", "10:35", "11:25", "12:15", "13:15", "14:05", "14:55", "15:50", "16:40", "17:30"];

function iuNormDay(s) {
  const k = String(s || "").trim().toLowerCase().replace(/^thứ\s+/, "");
  return IU_DAY_ALIAS[k] || null;
}
function iuDayIndex(d) { return IU_DAYS.indexOf(d); }

const IU_DEFAULT_PLAN = [];   // bản chia sẻ: tự dán từ Edusoft hoặc xếp lịch rồi chốt

const IU_DEFAULT_SETTINGS = {
  plan: IU_DEFAULT_PLAN,
  requireClass: "25",
  allowedExtra: "MP001IU",
  autoSave: false, saveEach: true,
  startTime: "",
  theme: "light"
};

// ---------------- Đọc danh sách môn dạng chữ ----------------
// Nhận 2 kiểu:
//  (1) "1. IS103IU – Deterministic Models in OR – Nhóm 02 – Thứ Năm, tiết 4–6 – Lớp IELS25IU11"
//      lớp 2 buổi: "... – Thứ Hai, tiết 1–3 + Thứ Tư, tiết 7–9 – ..." ; tổ thực hành: "Nhóm 01 – Tổ 02"
//  (2) "IS103IU: 02 Năm 4 | 01 Sáu 1"  (buổi 2: "01 Hai 1 + Tư 7", bỏ kiểm tra lịch: "01 *")
// Dòng cùng mã môn xuất hiện lần sau = nhóm dự phòng (theo thứ tự).
function iuParseSessions(text) {
  const out = [];
  const re = /(?:thứ\s*)?(hai|ba|tư|tu|năm|nam|sáu|sau|bảy|bay|chủ nhật|cn|[2-7]|mon|tue|wed|thu|fri|sat|sun)(?=[\s,:.]|$)[\s,:.]*(?:tiết|t\.?|period)?\s*(\d{1,2})(?:\s*[-–—>~]+\s*(\d{1,2}))?/giu;
  let m;
  while ((m = re.exec(text))) {
    const day = iuNormDay(m[1]);
    if (!day) continue;
    const s = parseInt(m[2], 10), e = m[3] ? parseInt(m[3], 10) : null;
    if (s < 1 || s > 16) continue;
    out.push([day, s, e && e >= s ? e - s + 1 : null]);
  }
  return out;
}

function iuParseText(text) {
  const byCode = new Map(), errors = [];
  String(text || "").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) return;
    const codeM = line.match(/\b([A-Za-z]{2,5}\d{3}[A-Za-z]{0,3})\b/);
    if (!codeM) { errors.push(`Dòng ${i + 1}: không thấy mã môn – ${line}`); return; }
    const code = codeM[1].toUpperCase();
    if (!byCode.has(code)) byCode.set(code, { code, name: "", options: [] });
    const course = byCode.get(code);

    const compact = line.match(/^\s*[A-Za-z]{2,5}\d{3}[A-Za-z]{0,3}\s*:\s*(.+)$/);
    if (compact) {
      compact[1].split("|").forEach((o) => {
        const om = o.trim().match(/^(\d{1,2})(?:\s*[-/]\s*(\d{1,2}))?\s*(.*)$/);
        if (!om) { errors.push(`Dòng ${i + 1}: phương án "${o.trim()}" phải bắt đầu bằng số nhóm`); return; }
        const rest = om[3].trim();
        const sessions = !rest || rest === "*" ? [] : iuParseSessions(rest.replace(/\+/g, " ; "));
        if (rest && rest !== "*" && !sessions.length) { errors.push(`Dòng ${i + 1}: lịch "${rest}" không hiểu (vd: Năm 4)`); return; }
        course.options.push({ group: om[1].padStart(2, "0"), tth: om[2] ? om[2].padStart(2, "0") : "", sessions, classCode: "" });
      });
      return;
    }
    // Kiểu danh sách có chữ "Nhóm"
    const parts = line.replace(/^\s*\d+[.)]\s*/, "").split(/\s+[–—-]\s+/);
    const gm = line.match(/(?:nhóm|nhom|group|gp)\s*(\d{1,2})/i);
    if (!gm) { errors.push(`Dòng ${i + 1}: thiếu "Nhóm xx" – ${line}`); return; }
    const tm = line.match(/(?:tổ|to|tth|lab)\s*(\d{1,2})/i);
    const lm = line.match(/(?:lớp|lop|class)\s*([A-Za-z]{2,}\d{2}[A-Za-z0-9]*)/i);
    const schedPart = parts.filter((p) => /thứ|tiết|chủ nhật/i.test(p)).join(" ; ");
    const sessions = iuParseSessions(schedPart);
    if (!course.name) {
      const nm = parts.find((p, k) => k > 0 && !/nhóm|thứ|tiết|lớp|tổ/i.test(p) && !/^[A-Za-z]{2,5}\d{3}/.test(p.trim()));
      if (nm) course.name = nm.trim();
    }
    course.options.push({ group: gm[1].padStart(2, "0"), tth: tm ? tm[1].padStart(2, "0") : "", sessions, classCode: lm ? lm[1].toUpperCase() : "" });
  });
  const plan = [...byCode.values()].filter((c) => c.options.length);
  return { plan, errors };
}

function iuPlanToText(plan) {
  return (plan || []).map((c) => c.options.map((o, k) =>
    `${c.code}${c.name ? " – " + c.name : ""} – Nhóm ${o.group}${o.tth ? " – Tổ " + o.tth : ""} – ` +
    (o.sessions.length ? o.sessions.map(([d, s, l]) => `Thứ ${d}, tiết ${s}${l ? "–" + (s + l - 1) : ""}`).join(" + ") : "lịch: không kiểm tra") +
    (o.classCode ? ` – Lớp ${o.classCode}` : "") + (k ? "   (dự phòng)" : "")).join("\n")).join("\n");
}

function iuFmtSessions(sessions) {
  if (!sessions || !sessions.length) return "không kiểm tra lịch";
  return [...new Set(sessions.map(([d, s, l]) => `${d === "CN" ? "CN" : "T" + (iuDayIndex(d) + 2)} tiết ${s}${l ? "–" + (s + l - 1) : ""}`))].join(" + ");
}

// ---------------- Lịch: trùng giờ ----------------
function iuClash(a, b) {
  return a.some(([d1, s1, l1]) => b.some(([d2, s2, l2]) => d1 === d2 && s1 < s2 + (l2 || 3) && s2 < s1 + (l1 || 3)));
}

// ---------------- Bộ xếp lịch (ý tưởng như IUGen) ----------------
// pool: { CODE: [{ code, name, group, tth, classCode, cl, sessions:[[d,s,l]], room, lecturer }] }
// opts: { codes, noAdjacent, avoidDays:[], avoidMorning, avoidAfternoon, onlyOpen, requireClass, limit }
function iuGenerate(pool, opts) {
  const codes = (opts.codes || Object.keys(pool)).filter((c) => pool[c] && pool[c].length);
  const cand = codes.map((code) => pool[code].filter((x) => {
    if (x.locked) return true;   // lớp đã đăng ký thật: giữ cố định, không lọc
    if (opts.onlyOpen && /^(hết|full)$/i.test(String(x.cl).trim())) return false;
    if (opts.requireClass && !String(x.classCode || "").includes(opts.requireClass)) return false;
    for (const [d, s, l] of x.sessions) {
      if ((opts.avoidDays || []).includes(d)) return false;
      if (opts.avoidMorning && s <= 6) return false;
      if (opts.avoidAfternoon && s + (l || 3) - 1 >= 7) return false;
    }
    return true;
  }));
  const empty = codes.filter((c, i) => !cand[i].length);
  // môn ít lựa chọn xếp trước cho nhanh
  const order = codes.map((c, i) => i).sort((a, b) => cand[a].length - cand[b].length);
  const results = [], limit = opts.limit || 5000;
  const chosen = new Array(codes.length);
  const adjacent = (a, b) => a.some(([d1, s1, l1]) => b.some(([d2, s2, l2]) =>
    d1 === d2 && (s1 + (l1 || 3) === s2 || s2 + (l2 || 3) === s1)));
  const maxSteps = opts.maxSteps > 0 ? opts.maxSteps : 0;   // tuỳ chọn: giới hạn số bước quay lui
  let steps = 0, stepsExceeded = false;
  (function bt(k) {
    if (results.length >= limit || stepsExceeded) return;
    if (maxSteps && ++steps > maxSteps) { stepsExceeded = true; return; }
    if (k === order.length) { results.push(chosen.slice()); return; }
    const i = order[k];
    for (const x of cand[i]) {
      let ok = true;
      for (let j = 0; j < k && ok; j++) {
        const y = chosen[order[j]];
        if (iuClash(x.sessions, y.sessions)) ok = false;
        else if (opts.noAdjacent && adjacent(x.sessions, y.sessions)) ok = false;
      }
      if (!ok) continue;
      chosen[i] = x; bt(k + 1); chosen[i] = undefined;
    }
  })(0);
  const scored = results.map((picks) => {
    const days = new Set(), perDay = {};
    picks.forEach((p) => p.sessions.forEach(([d, s, l]) => { days.add(d); (perDay[d] = perDay[d] || []).push([s, s + (l || 3) - 1]); }));
    let gaps = 0;
    Object.values(perDay).forEach((arr) => { arr.sort((a, b) => a[0] - b[0]); for (let i = 1; i < arr.length; i++) gaps += Math.max(0, arr[i][0] - arr[i - 1][1] - 1); });
    return { picks: Object.fromEntries(picks.map((p, i) => [codes[i], p])), days: days.size, dayList: IU_DAYS.filter((d) => days.has(d)), gaps };
  });
  // Ưu tiên: "few" = ít ngày học nhất (mặc định) · "alternate" = học xen kẽ, tránh 2 ngày học liền nhau
  //           "spread" = rải đều nhiều ngày, mỗi ngày nhẹ · luôn ưu tiên ít tiết trống
  scored.forEach((x) => { const idx = x.dayList.map((d) => IU_DAYS.indexOf(d)); x.consec = idx.filter((v, i) => i && v - idx[i - 1] === 1).length; });
  const pref = opts.prefer || "few";
  scored.sort((a, b) => pref === "alternate" ? (a.consec - b.consec || a.days - b.days || a.gaps - b.gaps)
    : pref === "spread" ? (b.days - a.days || a.gaps - b.gaps) : (a.days - b.days || a.gaps - b.gaps));
  const out = { schedules: scored, empty, truncated: results.length >= limit, codes };
  if (maxSteps) { out.stepsExceeded = stepsExceeded; if (stepsExceeded) out.truncated = true; }
  return out;
}

// Biến một lịch đã chọn thành kế hoạch: nhóm chọn là chính, các nhóm xuất hiện ở lịch tốt kế tiếp là dự phòng.
function iuScheduleToPlan(schedule, allSchedules, pool, maxBackups = 2) {
  return Object.entries(schedule.picks).map(([code, main]) => {
    const opts = [main];
    for (const s of allSchedules) {
      const x = s.picks[code];
      if (x && !opts.some((o) => o.group === x.group && o.tth === x.tth)) opts.push(x);
      if (opts.length > maxBackups) break;
    }
    return {
      code, name: main.name || "",
      options: opts.map((x) => ({ group: x.group, tth: x.tth || "", sessions: x.sessions.map(([d, s, l]) => [d, s, l]), classCode: x.classCode || "" }))
    };
  });
}



// Edusoft tách 1 buổi thành nhiều dòng theo khoảng ngày (vd Tư tiết 1: 4 tiết đến 23/05, 5 tiết tuần cuối).
// Gộp các dòng cùng thứ + tiết bắt đầu, giữ số tiết lớn nhất để kiểm tra trùng giờ cho chắc.
function iuMergeSessions(ss) {
  const m = new Map();
  for (const [d, s, l] of ss || []) { const k = d + "|" + s; if (!m.has(k) || m.get(k)[2] < l) m.set(k, [d, s, l]); }
  return [...m.values()];
}

// ---------------- Đọc bảng lớp chép từ Edusoft (giống cách IUGen) ----------------
// Bôi đen các dòng lớp trên trang Đăng ký môn học → Ctrl+C → dán. Chịu được cả 2 kiểu hiển thị
// lớp 2 buổi: (a) 2 dòng riêng, (b) 1 ô có xuống dòng. Trả về { pool: {MÃMÔN: [lớp]}, count, errors }.
const IU_CODE_RE = /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
function iuParseClassTable(text) {
  const pool = {}, errors = [];
  const isDay = (t) => !!iuNormDay(t) && !/^\d+$/.test(t);
  const isNum = (t) => /^\d{1,2}$/.test(t);
  const pushSessions = (tokens, cls) => {
    for (let i = 0; i < tokens.length; i++) {
      let k = 0; while (i + k < tokens.length && isDay(tokens[i + k])) k++;
      if (!k) continue;
      const st = tokens.slice(i + k, i + 2 * k), ln = tokens.slice(i + 2 * k, i + 3 * k);
      if (st.length === k && st.every(isNum)) {
        for (let j = 0; j < k; j++) {
          const sess = [iuNormDay(tokens[i + j]), parseInt(st[j], 10), isNum(ln[j] || "") ? parseInt(ln[j], 10) : 3];
          cls.sessions = iuMergeSessions(cls.sessions.concat([sess]));
        }
        i += 3 * k - 1;
      } else i += k - 1;
    }
  };
  // Gom theo khối: một khối bắt đầu ở dòng có mã môn + nhóm, kéo dài tới khối sau
  // (gồm dòng buổi 2 và phần ô bị xuống dòng). Lịch đọc từ chuỗi token sau cột Mã lớp.
  const blocks = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const cells = raw.split("\t").map((c) => c.trim());
    let m = cells.findIndex((c) => IU_CODE_RE.test(c.toUpperCase()));
    if (m >= 0 && IU_CODE_RE.test((cells[m + 1] || "").toUpperCase())) m++;          // Mã MHBĐ rồi Mã MH
    if (m >= 0 && /^\d{1,2}$/.test(cells[m + 2] || "")) blocks.push({ cells, m, more: [] });
    else if (blocks.length) blocks[blocks.length - 1].more.push(...cells.filter(Boolean));
  }
  for (const { cells, m, more } of blocks) {
    const code = cells[m].toUpperCase();
    const lopIdx = cells.findIndex((c, i) => i > m + 2 && /^[A-Z]{2,}\d{2}[A-Z0-9]*$/i.test(c) && !IU_CODE_RE.test(c.toUpperCase()));
    const cls = {
      code, name: cells[m + 1] || "", group: cells[m + 2].padStart(2, "0"),
      tth: /^\d{1,2}$/.test(cells[m + 3] || "") ? cells[m + 3].padStart(2, "0") : "",
      classCode: lopIdx > 0 ? cells[lopIdx].toUpperCase() : "",
      size: lopIdx > 0 ? cells[lopIdx + 1] || "" : "", cl: lopIdx > 0 ? cells[lopIdx + 2] || "" : "",
      room: "", lecturer: "", sessions: []
    };
    pushSessions(cells.slice(lopIdx > 0 ? lopIdx + 3 : m + 3).filter(Boolean).concat(more), cls);
    const list = (pool[code] = pool[code] || []);
    const dup = list.find((x) => x.group === cls.group && x.tth === cls.tth);
    if (dup) dup.sessions = iuMergeSessions(dup.sessions.concat(cls.sessions));
    else list.push(cls);
  }
  let count = 0;
  for (const code of Object.keys(pool)) {
    pool[code] = pool[code].filter((x) => { if (!x.sessions.length) { errors.push(`${code} nhóm ${x.group}: không đọc được lịch`); return false; } return true; });
    count += pool[code].length; if (!pool[code].length) delete pool[code];
  }
  return { pool, count, errors };
}

if (typeof module !== "undefined") module.exports = { iuMergeSessions, iuParseClassTable, iuParseText, iuPlanToText, iuGenerate, iuScheduleToPlan, iuClash, iuParseSessions, iuFmtSessions, IU_DEFAULT_PLAN };

// Môn đã đăng ký thật trên Edusoft (đọc khi bạn mở trang Đăng ký môn học). Bỏ qua dữ liệu cũ hơn 150 ngày.
function iuRegisteredSet(reg) {
  if (!reg || !Array.isArray(reg.codes) || !reg.at || Date.now() - reg.at > 150 * 864e5) return new Set();
  return new Set(reg.codes);
}

// MSSV mặc định cho ô khảo sát (bản chia sẻ: rỗng)
const IU_DEFAULT_SID = "";
// Bản: "personal" = bản cá nhân · "guest" = bản khách (lộ trình chỉ theo CTĐT của người dùng)
const IU_EDITION = "guest";
