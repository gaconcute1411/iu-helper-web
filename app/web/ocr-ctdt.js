// IU Helper – Gửi ảnh CTĐT: quét chữ (OCR) NGAY TRÊN MÁY KHÁCH bằng Tesseract.js (/vendor/ocr/, cùng bản với IU Helper).
// Ảnh không bao giờ rời trình duyệt: không fetch/POST ảnh, không lưu ảnh hay chữ đọc được vào bộ nhớ trình duyệt.
// Phần thuần (ocrRowsFromText…) chạy được cả trong Node để kiểm thử: tests/unit_ocr_ctdt.js.
// Cách chuẩn bị ảnh và đọc 2 lượt lấy từ extension/schedule/ocr.js (IU Helper 3.1), mở rộng để đọc cả dòng CTĐT.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IUOcrCtdt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // ================= Phần thuần: chữ OCR → các dòng CTĐT =================
  // Trang Xem CTĐT: STT | Mã môn học | Tên môn học | Số TC | Số TCHP | Năm | Học kỳ | BB tự chọn (0101…0505) | Đã học ("X" hoặc mã môn thay thế, hoặc trống)
  // Mã HCMIU: 2–4 chữ + 3–4 số + IU/UN (IS103IU, MAFE207IU, ENEE2001IU, IT007UN).
  // Ký tự Tesseract hay đọc nhầm (đo trên ảnh Xem CTĐT thật): 0→O/Q/D/G, 1→I/L/|, 5→S, 8→S/B, IU→1U/I1U/lu, chữ S→$, thêm một ký tự lặp (ISO045IU).
  // Mỗi chỗ nhầm có "giá": cách đọc ít giá nhất thắng; nhiều lần đọc (2 lượt OCR, cột Đã học ghi lại mã) cùng bỏ phiếu.
  const AS_LETTER = { '0': ['O', 1], '1': ['I', 1], '|': ['I', 1], '!': ['I', 1], '5': ['S', 1], '8': ['B', 1.5], '6': ['G', 1.5], '4': ['A', 1.5], '7': ['T', 1.5], '2': ['Z', 2] };
  const AS_DIGIT = { O: [['0', 0.4]], Q: [['0', 0.6]], D: [['0', 0.8]], U: [['0', 1.2]], C: [['0', 1.2]], G: [['6', 1], ['0', 1.3]], I: [['1', 0.4]], L: [['1', 0.5]], '|': [['1', 0.5]], '!': [['1', 0.8]],
    J: [['1', 1.2]], T: [['7', 1]], Z: [['2', 1]], S: [['5', 0.6], ['8', 1.2]], B: [['8', 0.8]], A: [['4', 1.2]] };
  // Tiền tố đã gặp ở HCMIU (chỉ để chọn giữa các cách tách mơ hồ, vd "SISLO9IU" → IS109IU; không bao giờ tự thêm mã)
  const PREFIXES = new Set(['AC', 'BA', 'BM', 'BT', 'CE', 'CH', 'CHE', 'EE', 'EL', 'EN', 'ENEE', 'IS', 'IT', 'MA', 'MAFE', 'MP', 'PE', 'PH', 'PT']);
  const SUFFIX = /^(?:IU|UN|[1LI|!]{1,2}U|I[1LI|]U|IV|[1LI|]N|U[NM])$/;
  // Một từ OCR → các cách đọc thành mã môn [{ code, cost }], rẻ nhất trước.
  function codeCands(word, prefixes = PREFIXES) {
    const w = String(word || '').normalize('NFKC').toUpperCase().replace(/\$/g, 'S').replace(/[\]}]/g, '|').replace(/[^A-Z0-9|!]/g, '');
    const out = new Map();
    const add = (code, cost) => { if (!out.has(code) || out.get(code) > cost) out.set(code, cost); };
    if (w.length < 7 || w.length > 14) return [];
    for (let s = 0; s <= 2; s++) for (let sl = 2; sl <= 3; sl++) {
      const sub = w.slice(s), suf = sub.slice(-sl);
      if (sub.length - sl < 5 || !SUFFIX.test(suf)) continue;
      const tail = /N$/.test(suf) || suf === 'UM' ? 'UN' : 'IU', sufCost = suf === 'IU' || suf === 'UN' ? 0 : 0.6;
      const body = sub.slice(0, -sl);
      for (let p = 2; p <= 4; p++) {
        const rawPre = body.slice(0, p), rawNum = body.slice(p);
        if (rawNum.length < 3 || rawNum.length > 5) continue;
        let pre = '', pc = 0, bad = false;
        for (const ch of rawPre) { if (/[A-Z]/.test(ch)) pre += ch; else if (AS_LETTER[ch]) { pre += AS_LETTER[ch][0]; pc += AS_LETTER[ch][1]; } else bad = true; }
        if (bad) continue;
        pre = pre.replace(/^L(?=[ST]$)/, 'I');
        const base = s * 1.0 + pc + sufCost + (prefixes.has(pre) ? 0 : 1.5) + (p === 2 && /^[A-Z]{2}$/.test(rawPre) ? 0 : 0.2);
        // phần số: mọi cách đổi chữ → số (S có thể là 5 hoặc 8, G là 6 hoặc 0)
        let nums = [['', 0]];
        for (const ch of rawNum) {
          const opts = /\d/.test(ch) ? [[ch, 0]] : AS_DIGIT[ch];
          if (!opts) { nums = []; break; }
          nums = nums.flatMap(([d, c]) => opts.map(([x, k]) => [d + x, c + k]));
        }
        for (const [num, nc] of nums) {
          if (num.length === 3) add(pre + num + tail, base + nc);
          else if (num.length === 4) {
            // mã 2 chữ luôn có 3 số: 4 số là OCR đọc lặp một ký tự → bỏ ký tự lặp (O0, OQ, S5…) hoặc số 1 dính chữ I của IU
            add(pre + num + tail, base + nc + (pre.length === 2 ? 3 : 0));
            for (let i = 0; i < 3; i++) if (num[i] === num[i + 1] && !(/\d/.test(rawNum[i]) && /\d/.test(rawNum[i + 1]))) add(pre + num.slice(0, i) + num.slice(i + 1) + tail, base + nc + 0.8);
            if (/^[0OQD]{2}/.test(rawNum)) add(pre + num.slice(1) + tail, base + nc + 0.8);
            if (num[3] === '1') add(pre + num.slice(0, 3) + tail, base + nc + 1);
          } else if (num.length === 5 && pre.length >= 3) add(pre + num.slice(0, 4) + tail, base + nc + 2);
        }
      }
    }
    return [...out.entries()].map(([code, cost]) => ({ code, cost: Math.round(cost * 100) / 100 })).sort((a, b) => a.cost - b.cost || a.code.length - b.code.length);
  }
  const codeOf = (word, prefixes) => { const c = codeCands(word, prefixes)[0]; return c && c.cost < 4 ? c.code : ''; };

  // Sửa mã bằng danh sách mã đã biết (danh sách lớp của kỳ…): chỉ đổi giữa các ký tự hay nhầm, không bao giờ thêm mã không đọc được.
  const LOOK = { O: 'O0QDG', '0': '0OQDG', Q: 'Q0O', D: 'D0O', G: 'G06', I: 'I1L', '1': '1IL', L: 'L1I', S: 'S58', '5': '5S', '8': '8SB', B: 'B8', Z: 'Z2', '2': '2Z', '6': '6G', A: 'A4', '4': '4A', T: 'T7', '7': '7T' };
  function viaKnown(code, known) {
    if (!known || !known.size || known.has(code)) return code;
    let hit = '';
    for (const k of known) {
      if (k.length !== code.length) continue;
      let ok = true;
      for (let i = 0; i < k.length && ok; i++) ok = k[i] === code[i] || (LOOK[code[i]] || '').includes(k[i]);
      if (ok) { if (hit && hit !== k) return code; hit = k; }       // nhiều mã cùng khớp → không đoán
    }
    return hit || code;
  }

  const JUNK = /^[^A-Za-z0-9$×✕✗✘&]+$/;
  const digitsOf = (t) => String(t).replace(/[^0-9]/g, '');
  // Số nhỏ (Số TC, Số TCHP): "3", "10", "O"→0, "l"→1
  const small = (t) => { const s = String(t).replace(/^[^0-9A-Za-z|]+|[^0-9A-Za-z|]+$/g, ''); if (/^[Oo]{1,2}$/.test(s)) return 0; if (!/^[0-9OoIl|]{1,3}$/.test(s) || !/\d/.test(s)) return null; const n = Number(s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1')); return n <= 300 ? n : null; };
  // Cột Năm: "2025", "20251" (dính Học kỳ), hoặc đọc thiếu/sai ("202", "202%") – vẫn dùng làm mốc cột, năm thì để trống
  const yearOf = (t) => { const m = /^[^0-9A-Za-z]*(20[0-9]{1,4})([^0-9A-Za-z]{0,2})$/.exec(String(t)); return m ? m[1] : null; };
  const alnum = (t) => String(t).replace(/[^0-9A-Za-z]/g, '');
  const isGroup = (t) => /^0[1-9]0[1-9]$/.test(alnum(t).replace(/[OoQD]/g, '0'));
  // "X" ở cột Đã học: X, x, xX, ×… (chắc); K, %, *, ¥ (đọc mờ → vẫn tính đã học nhưng chưa chắc)
  const markOf = (t) => (/^[Xx×✕✗✘]{1,3}[.,;:'"`]?$/.test(t) ? 2 : /^(?:[Kk%*¥]|><|\)\()$/.test(t) ? 1 : 0);

  // Một dòng chữ → một lần đọc dòng CTĐT (hoặc null). Neo theo mã môn ở đầu dòng và cột Năm (20xx) ở cuối dòng.
  function parseLine(line, prefixes = PREFIXES) {
    let words = String(line || '').normalize('NFKC').replace(/[\u2010-\u2015]/g, '-').trim().split(/[\s_]+/).filter((t) => t && !JUNK.test(t));
    if (words.length < 2) return null;
    // STT: số ở đầu dòng (có thể dính rác: "49s", "57‘", "33,")
    let stt = null;
    const s0 = /^[^0-9A-Za-z]*(\d{1,3})(?:[^0-9A-Za-z]*|[a-z])$/.exec(words[0]);
    if (s0 && !codeCands(words[0]).length) { stt = Number(s0[1]); words = words.slice(1); }
    // mã môn: một trong 2 từ đầu
    let ci = -1, cands = [];
    for (let i = 0; i < Math.min(2, words.length); i++) { const c = codeCands(words[i], prefixes); if (c.length && c[0].cost < 4) { ci = i; cands = c; break; } }
    if (ci < 0) return null;
    const rest = words.slice(ci + 1);
    const r = { stt, cands, doneCands: null, name: '', tc: null, done: null, weak: false, full: false, group: '', year: '', term: '' };
    // Cột Năm: từ cuối cùng có dạng 20xx (có thể dính Học kỳ: "202822")
    let yi = -1; for (let i = rest.length - 1; i >= 0; i--) if (yearOf(rest[i])) { yi = i; break; }
    if (yi < 0) {                                         // không thấy cột Năm: chỉ chắc mã
      r.name = cleanName(rest.join(' '));
      return r;
    }
    const yd = yearOf(rest[yi]), y = yd.length >= 4 ? Number(yd.slice(0, 4)) : 0;
    r.year = y >= 2015 && y <= 2045 ? y : '';
    r.full = true;
    // Trước Năm: Tên môn | Số TC | Số TCHP
    const before = rest.slice(0, yi);
    const n1 = before.length ? small(before[before.length - 1]) : null, n2 = before.length > 1 ? small(before[before.length - 2]) : null;
    const junk1 = before.length && n1 === null && /^[^A-Z]{1,2}$/.test(before[before.length - 1].replace(/[^A-Za-z0-9]/g, '') || '.');
    let cut = before.length;
    if (n1 !== null && n1 <= 9 && n2 !== null && n2 <= 15) { r.tc = n2; cut -= 2; }              // "3 0"
    else if (n1 !== null && n1 >= 10 && n1 <= 150 && n1 % 10 === 0) { r.tc = n1 / 10; cut -= 1; r.tcWeak = n2 !== null; }    // "30" = TC 3 + TCHP 0 dính nhau ("100" = Thesis 10 TC); trước nó lại có số → mơ hồ
    else if ((junk1 || (n1 !== null && n1 > 150)) && n2 !== null && n2 <= 15) { r.tc = n2; cut -= 2; }   // TCHP đọc thành rác ("3 i)", "10 300")
    else if (n1 !== null && n1 > 0 && n1 <= 15) { r.tc = n1; cut -= 1; r.weak = true; }        // thiếu một cột: tạm coi là TC
    r.name = cleanName(before.slice(0, cut).join(' '));
    // Sau Năm: Học kỳ | BB tự chọn | Đã học
    let after = rest.slice(yi + 1);
    if (yd.length >= 5 && /[1-3]/.test(yd[4])) r.term = Number(yd[4]);
    else if (after.length && /^[^0-9]*[1-3][^0-9]*$/.test(after[0]) && digitsOf(after[0]).length === 1) { r.term = Number(digitsOf(after[0])); after = after.slice(1); }
    if (after.length && isGroup(after[0])) { r.group = alnum(after[0]).replace(/[OoQD]/g, '0'); after = after.slice(1); }
    else if (after.length && /^[^A-Za-z0-9]{0,2}[0-9OS]{2,4}[^A-Za-z0-9]{0,2}$/.test(after[0]) && !markOf(after[0])) after = after.slice(1);     // nhóm bị cắt/đọc sai ("05", "2805")
    const marks = after.map(markOf), codes = after.map((t) => codeCands(t, prefixes)).filter((c) => c.length && c[0].cost < 4);
    const other = after.filter((t, i) => !marks[i] && !codeCands(t, prefixes).length);
    if (codes.length) { r.done = true; r.doneCands = codes[0]; }
    else if (marks.some((m) => m === 2)) r.done = true;
    else if (marks.some((m) => m === 1)) { r.done = true; r.weak = true; }
    else if (!after.length) r.done = false;
    if (other.length && r.done !== null) r.weak = true;            // có chữ lạ cạnh cột Đã học (bị che, cắt…) → chưa chắc
    return r;
  }
  // Tên môn: bỏ ký tự rác ở hai đầu (kẻ bảng đọc thành | [ ] …)
  const cleanName = (s) => {
    let n = String(s || '').replace(/^[\s|[\]{}_.,:;'"`~«»‘’“”=—-]+|[\s|[\]{}_.,:;'"`~«»‘’“”=—-]+$/g, '').replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ');
    const bal = () => (n.match(/\(/g) || []).length - (n.match(/\)/g) || []).length;
    while (n.endsWith(')') && bal() < 0) n = n.slice(0, -1).trim();          // ngoặc thừa do kẻ bảng
    while (n.startsWith('(') && bal() > 0) n = n.slice(1).trim();
    return n.slice(0, 200);
  };

  // Chọn mã cho một nhóm lần đọc: tổng giá rẻ nhất; mã có trong danh sách đã biết được ưu tiên.
  function pickCode(reads, known) {
    // Mã ở cột Đã học chỉ giúp chọn giữa các cách đọc mã của chính dòng đó (mã thay thế khác hẳn thì không ảnh hưởng)
    const lists = reads.flatMap((r) => [r.cands, r.doneCands].filter(Boolean));
    const all = new Map();
    for (const r of reads) for (const c of r.cands) all.set(c.code, 0);
    let best = null, second = null;
    for (const code of all.keys()) {
      let cost = 0;
      for (const l of lists) { const hit = l.find((c) => c.code === code); cost += hit ? hit.cost : 3; }
      if (known.has(code)) cost -= 2.5 * lists.length;
      if (!best || cost < best.cost) { second = best; best = { code, cost }; } else if (!second || cost < second.cost) second = { code, cost };
    }
    if (!best) return null;
    const code = viaKnown(best.code, known);
    const gap = second ? second.cost - best.cost : 9;
    return { code, sure: known.has(code) || (reads.length >= 2 && gap >= 0.5 && reads.every((r) => r.cands[0].code === best.code || (r.doneCands && r.doneCands[0].code === best.code))) || (lists.length >= 2 && gap >= 1.5) };
  }
  // Gộp các lần đọc của cùng một dòng: mỗi cột lấy giá trị nhiều phiếu nhất; mâu thuẫn ở Đã học/TC → chưa chắc
  function vote(list, key) {
    const n = new Map();
    for (const r of list) if (r[key] !== null && r[key] !== '' && r[key] !== undefined) n.set(r[key], (n.get(r[key]) || 0) + 1);
    const top = [...n.entries()].sort((a, b) => b[1] - a[1]);
    return { v: top.length ? top[0][0] : null, tie: top.length > 1 && top[1][1] === top[0][1], many: top.length > 1 };
  }
  function mergeReads(reads, known) {
    const pc = pickCode(reads, known); if (!pc) return null;
    const firm = reads.filter((r) => !r.weak), tcFirm = firm.filter((r) => !r.tcWeak);
    const tc = vote(tcFirm.length ? tcFirm : firm.length ? firm : reads, 'tc'), done = vote(reads, 'done'), term = vote(reads, 'term'), year = vote(reads, 'year'), group = vote(reads, 'group');
    // Tên: lấy từ các lần đọc thấy đủ cột (không lẫn số TC/năm), tên đọc giống nhau nhiều nhất, rồi tên dài nhất
    const good = reads.filter((r) => r.full && r.name), agree = good.filter((r) => r.tc === tc.v);
    const names = (agree.length ? agree : good.length ? good : reads).map((r) => r.name).filter(Boolean);
    const cnt = (n) => names.filter((x) => x === n).length;
    const name = names.sort((a, b) => cnt(b) - cnt(a) || b.length - a.length)[0] || '';
    const doneV = done.tie ? null : done.v;
    const sure = pc.sure && !!firm.length && doneV !== null && tc.v !== null && !done.many && !tc.many && reads.every((r) => r.done !== null);
    return { code: pc.code, name, tc: tc.v, done: doneV, failed: false, group: group.v || '', year: year.v || '', term: term.v || '', sure, codeSure: pc.sure };
  }
  // Chữ OCR (một ảnh; có thể là nhiều lượt đọc nối nhau) → các dòng CTĐT, mỗi mã một dòng.
  // Các lần đọc cùng STT (hoặc cùng mã khi không đọc được STT) là cùng một dòng.
  // sure = mã chắc (có trong danh sách đã biết, hoặc các lần đọc cùng ra một mã) VÀ đọc được TC + Đã học, các lần đọc không mâu thuẫn.
  // text: chữ một ảnh, hoặc mảng chữ các lượt đọc của cùng một ảnh (lượt cách nhau bằng \f).
  function ocrRowsFromText(text, known) {
    const K = known instanceof Set ? known : new Set(Array.isArray(known) ? known : []);
    const prefixes = new Set([...PREFIXES, ...[...K].map((c) => (/^[A-Z]+/.exec(c) || [''])[0]).filter((p) => p.length >= 2 && p.length <= 4)]);
    // Lượt đọc: STT quay về đầu (hoặc dòng có \f) = sang lượt sau. Mỗi nhóm (một dòng của bảng) nhận tối đa một lần đọc mỗi lượt:
    // cùng STT, hoặc cùng mã đọc được. Cùng STT ở hai lượt mà mã khác hẳn → vẫn là một dòng (chọn mã rẻ nhất, ⚠).
    const groups = [];
    let pass = 0, lastStt = null;
    const src = (Array.isArray(text) ? text.map((t) => String(t == null ? '' : t)).join('\n\f\n') : String(text == null ? '' : text)).slice(0, 400000);
    for (const line of src.split(/\r?\n/)) {
      if (line.includes('\f')) { pass++; lastStt = null; }
      const r = parseLine(line, prefixes); if (!r) continue;
      if (r.stt !== null) { if (lastStt !== null && r.stt + 3 < lastStt) pass++; lastStt = r.stt; }
      r.pass = pass;
      const free = (x) => !x.reads.some((y) => y.pass === pass);
      const g = groups.find((x) => free(x) && r.stt !== null && x.stt === r.stt) || groups.find((x) => free(x) && x.reads[0].cands[0].code === r.cands[0].code);
      if (g) { g.reads.push(r); if (g.stt === null) g.stt = r.stt; } else groups.push({ stt: r.stt, reads: [r] });
    }
    const out = new Map();
    for (const g of groups) {
      const row = mergeReads(g.reads, K); if (!row) continue;
      const x = out.get(row.code);
      if (!x) out.set(row.code, row);
      else if (x.done !== row.done) { x.done = x.done || row.done; x.sure = false; }        // cùng mã ở hai dòng khác nhau
    }
    return [...out.values()];
  }
  // Gộp các dòng đọc từ nhiều ảnh (ảnh chụp chồng mép nhau): một mã một dòng, ưu tiên bản chắc chắn
  function mergeRows(lists) {
    const out = new Map();
    for (const rows of lists) for (const r of rows || []) {
      const x = out.get(r.code);
      if (!x) { out.set(r.code, { ...r }); continue; }
      if (!x.sure && r.sure) { out.set(r.code, { ...r }); continue; }
      if (x.sure && r.sure) { if (x.done !== r.done) { x.sure = false; x.done = null; } }     // hai ảnh "chắc" mà ngược nhau → ⚠
      else if (!x.sure && x.done === null && r.done !== null) x.done = r.done;                 // cả hai chưa chắc: lấy bản đọc được
      if (x.tc === null && r.tc !== null) x.tc = r.tc;
      if (!x.name && r.name) x.name = r.name;
    }
    return [...out.values()];
  }

  // ================= Phần trình duyệt: chuẩn bị ảnh + Tesseract =================
  const VENDOR = '/vendor/ocr/';
  const LIMITS = { files: 6, bytes: 8 * 1024 * 1024 };
  const TARGETS = [26, 22], EXTRA = 34;     // cỡ dòng chữ (px) của 2 lượt đọc (đo trên ảnh Xem CTĐT thật: 26 và 22 đọc mã tốt hơn 34); lượt 3 khi 2 lượt chưa khớp
  const abs = (name) => new URL(VENDOR + name, root.location.href).href;
  const viErr = (m) => Object.assign(new Error(m), { vi: true });          // lỗi đã viết sẵn cho khách (tiếng Việt)
  let runtime = null;
  function loadRuntime() {
    if (!runtime) runtime = new Promise((resolve, reject) => {
      if (root.Tesseract) return resolve(root.Tesseract);
      const js = document.createElement('script');
      js.src = VENDOR + 'tesseract.min.js';
      js.onload = () => (root.Tesseract ? resolve(root.Tesseract) : (runtime = null, reject(viErr('Không tải được bộ đọc ảnh – tải lại trang rồi thử lại.'))));
      js.onerror = () => { runtime = null; reject(viErr('Không tải được bộ đọc ảnh – kiểm tra mạng rồi thử lại.')); };
      document.head.append(js);
    });
    return runtime;
  }
  // Đặt nền trắng, đưa chữ về cỡ dòng mong muốn, bỏ các đường kẻ liền của bảng và chấm lẻ (lấy từ extension/schedule/ocr.js).
  function binarize(bitmap, factor, lineH = 0) {
    const w = bitmap.width, h = bitmap.height;
    const frame = document.createElement('canvas');
    frame.width = Math.round(w * factor) + 28;
    frame.height = Math.round(h * factor) + 28;
    const ctx = frame.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, frame.width, frame.height);
    ctx.drawImage(bitmap, 14, 14, frame.width - 28, frame.height - 28);
    const W = frame.width - 28, H = frame.height - 28;
    const img = ctx.getImageData(14, 14, W, H), pixels = img.data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 128) sum += pixels[i + 1];
    const dark = sum < Math.ceil(pixels.length / 128) * 112;
    const white = (i) => { pixels[i] = pixels[i + 1] = pixels[i + 2] = 255; };
    for (let i = 0; i < pixels.length; i += 4) {
      let n = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4;
      if (dark) n = 255 - n;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = n < 160 ? 0 : 255;
    }
    // Xoá đường kẻ liền (≥ threshold) và cả viền mờ ±pad điểm hai bên nó: chỗ giao nhau của kẻ ngang/dọc khi phóng to
    // để lại chấm đen, Tesseract đọc thành ~ . @ làm hỏng cả dòng (đo trên bảng CTĐT vẽ bằng phông DejaVu/Tahoma).
    const pad = Math.min(3, Math.max(1, Math.round(factor)));
    function rule(count, length, step, stride, threshold) {
      const cuts = [];
      for (let a = 0; a < count; a++) {
        let run = 0;
        for (let b = 0; b <= length; b++) {
          if (b < length && !pixels[(a * stride + b * step) * 4]) { run++; continue; }
          if (run >= threshold) cuts.push(a, b - run, b);
          run = 0;
        }
      }
      for (let i = 0; i < cuts.length; i += 3) {
        for (let a = Math.max(0, cuts[i] - pad); a <= Math.min(count - 1, cuts[i] + pad); a++)
          for (let b = cuts[i + 1]; b < cuts[i + 2]; b++) white((a * stride + b * step) * 4);
      }
    }
    if (lineH) {   // đã biết cỡ chữ: xoá mọi nét dọc cao hơn ~1,35 dòng và nét ngang dài hơn ~3 dòng (kẻ ô bảng)
      rule(H, W, 1, W, Math.max(40, lineH * 3));
      rule(W, H, W, 1, Math.max(12, lineH * 1.35));
      specks(Math.max(2, Math.round(lineH * 0.2)));
    } else {
      rule(H, W, 1, W, Math.max(60 * factor, W * 0.18));
      rule(W, H, W, 1, Math.max(40 * factor, Math.min(H * 0.4, 60 * factor)));
    }
    // Xoá chấm đen lẻ nhỏ hơn ~1/5 dòng chữ (giao điểm kẻ ô mờ còn sót): Tesseract hay đọc chúng thành — ~ @ và làm hỏng cả dòng.
    // Mất dấu chấm của chữ i/dấu "." trong tên môn không ảnh hưởng mã môn, số TC hay dấu X.
    function specks(size) {
      const seen = new Uint8Array(W * H), stack = [];
      for (let p0 = 0; p0 < W * H; p0++) {
        if (seen[p0] || pixels[p0 * 4]) continue;
        let x0 = p0 % W, x1 = x0, y0 = (p0 / W) | 0, y1 = y0, n = 0;
        const comp = []; stack.push(p0); seen[p0] = 1;
        while (stack.length) {
          const q = stack.pop(), x = q % W, y = (q / W) | 0; n++;
          if (n <= size * size * 4) comp.push(q);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const r = ny * W + nx; if (!seen[r] && !pixels[r * 4]) { seen[r] = 1; stack.push(r); }
          }
        }
        if (x1 - x0 < size && y1 - y0 < size) for (const q of comp) white(q * 4);
      }
    }
    ctx.putImageData(img, 14, 14);
    return { frame, pixels, W, H };
  }
  // Chiều cao dòng chữ (trung vị các dải hàng có chữ), tính trên ảnh đã bỏ kẻ bảng.
  function lineHeight({ pixels, W, H }) {
    const rows = new Array(H).fill(0);
    for (let y = 0; y < H; y++) { let c = 0; for (let x = 0, i = y * W * 4; x < W; x++, i += 4) if (!pixels[i]) c++; rows[y] = c; }
    const sorted = rows.filter(Boolean).sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const thr = Math.max(2, sorted[Math.floor(sorted.length * 0.9)] * 0.12);
    const runs = []; let run = 0;
    for (let y = 0; y <= H; y++) { if (y < H && rows[y] >= thr) run++; else { if (run >= 5) runs.push(run); run = 0; } }
    if (!runs.length) return 0;
    runs.sort((a, b) => a - b);
    return runs[Math.floor(runs.length / 2)];
  }
  function checkFile(file) {
    if (!file || !/^image\//i.test(file.type || '')) throw viErr('Chỉ nhận tệp ảnh (PNG, JPG, WebP).');
    if (file.size > LIMITS.bytes) throw viErr('Ảnh lớn hơn 8 MB – hãy chụp màn hình hoặc cắt bớt ảnh.');
  }
  // target: cỡ dòng chữ muốn có (px); avoid: hệ số phóng của lượt trước (lượt sau phải khác cỡ để bù chữ đọc sai).
  async function prepare(file, target = 34, avoid = 0) {
    checkFile(file);
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch (_) { throw viErr('Trình duyệt không mở được ảnh này – hãy dùng ảnh chụp màn hình PNG hoặc JPG.'); }
    const w = bitmap.width, h = bitmap.height;
    if (!w || !h || w * h > 24000000 || w > 12000 || h > 12000) { bitmap.close(); throw viErr('Ảnh quá lớn – hãy cắt vừa phần bảng CTĐT.'); }
    const cap = Math.min(4, Math.sqrt(9000000 / (w * h)), 6000 / w, 6000 / h);
    const lh = lineHeight(binarize(bitmap, 1));
    let factor = lh ? target / lh : 2 * target / 34;
    factor = Math.max(0.35, Math.min(cap, factor));
    if (avoid && Math.abs(factor - avoid) < avoid * 0.08) factor = Math.max(0.35, avoid * 0.8);    // ảnh nhỏ chạm trần phóng to: lượt sau nhỏ hơn để khác lượt trước
    const out = binarize(bitmap, factor, lh ? lh * factor : 0).frame;
    bitmap.close();
    out.factor = factor;
    return out;
  }
  // Một bộ đọc dùng chung cho cả lượt gửi (1–6 ảnh): nạp Tesseract một lần. read(file) → [chữ lượt 1, chữ lượt 2(, lượt 3)]
  // known: mã đã biết (danh sách lớp của kỳ) – chỉ để quyết định có cần lượt đọc thứ 3 không.
  function createReader({ timeoutMs = 150000, known = null } = {}) {
    let worker = null, booting = null, report = () => {};
    async function ensure() {
      if (worker) return worker;
      if (!booting) booting = (async () => {
        const T = await loadRuntime();
        const w = await T.createWorker('eng', 1, {
          workerPath: abs('worker.min.js'), corePath: abs('tesseract-core-lstm.js'), langPath: abs('').replace(/\/$/, ''),
          gzip: false, cacheMethod: 'none', workerBlobURL: false, errorHandler: () => {},
          logger: (m) => { if (m && m.status === 'recognizing text') report(m.progress); }
        });
        await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1', user_defined_dpi: '300' });
        worker = w; return w;
      })().finally(() => { booting = null; });
      return booting;
    }
    async function read(file, onProgress = () => {}, targets = TARGETS) {
      let timer;
      const run = async () => {
        onProgress(3);
        checkFile(file);
        const w = await ensure();
        onProgress(12);
        const texts = [], span = 68 / targets.length;
        let last = 0;
        for (let i = 0; i < targets.length; i++) {
          const image = await prepare(file, targets[i], last);
          last = image.factor;
          report = (p) => onProgress(12 + Math.round(span * (i + p)));
          texts.push((await w.recognize(image)).data.text);
          image.width = image.height = 0;
        }
        // Hai lượt chưa thống nhất mã ở dòng nào đó → đọc thêm một lượt cỡ chữ lớn hơn để bỏ phiếu
        if (texts.length >= 2 && ocrRowsFromText(texts, known).some((r) => !r.codeSure)) {
          const image = await prepare(file, EXTRA, last);
          report = (p) => onProgress(Math.min(99, 80 + Math.round(18 * p)));
          texts.push((await w.recognize(image)).data.text);
          image.width = image.height = 0;
        }
        if (!texts.some((t) => ocrRowsFromText(t).length)) {            // không ra mã nào: thử chế độ chữ rời rạc
          await w.setParameters({ tessedit_pageseg_mode: '11' });
          try { texts.push((await w.recognize(await prepare(file))).data.text); } finally { await w.setParameters({ tessedit_pageseg_mode: '6' }); }
        }
        report = () => {};
        onProgress(100);
        return texts;
      };
      try {
        return await Promise.race([run(), new Promise((_, no) => { timer = setTimeout(() => no(viErr('Đọc ảnh quá lâu – hãy cắt ảnh vừa phần bảng rồi thử lại.')), timeoutMs); })]);
      } catch (e) {
        if (worker) { try { await worker.terminate(); } catch (_) {} worker = null; }      // hỏng giữa chừng → lần sau nạp lại
        // Lỗi lạ (thường là trình duyệt cũ không chạy được WebAssembly/Worker) → câu dễ hiểu cho khách
        throw e && e.vi ? e : viErr('Trình duyệt này chưa chạy được bộ đọc ảnh – thử Chrome/Edge/Safari bản mới, hoặc dùng ⭐ Đọc CTĐT tự động.');
      } finally { clearTimeout(timer); }
    }
    async function close() { report = () => {}; const w = worker || (booting && await booting.catch(() => null)); worker = null; if (w) { try { await w.terminate(); } catch (_) {} } }
    return { read, close };
  }

  return { ocrRowsFromText, mergeRows, codeOf, codeCands, parseLine, createReader, checkFile, LIMITS };
});
