"use strict";
// IU Helper 3.2 – dải thú cưng: Cua IU + bạn đồng hành biết đi, nhảy, múa; cấp độ (tối đa 3) và trứng phục sinh.
// Quy tắc: không bao giờ chặn thao tác (canvas pointer-events:none, chỉ chính thân thú nhận chuột, và chỉ trong dải),
// ẩn hết khi đang chạy đăng ký hoặc trong khoảng −10 đến +30 phút quanh giờ mở cổng; xu chỉ cộng cho việc thật (iu:pet-reward confirmed).
(() => {
  const ground = document.getElementById("iu-pet");
  const SP = globalThis.IUSprites, ST = globalThis.IUPetState;
  if (!ground || !SP || !ST || ground.dataset.petsReady) return;
  ground.dataset.petsReady = "1";
  const theme = () => globalThis.IUTheme;
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const motion = globalThis.IUMotionQuery || matchMedia("(prefers-reduced-motion: reduce)");   // 3.3.1: theo công tắc Chuyển động
  const reduced = () => motion.matches;
  const STRIP_H = 58, SKY = 26, STAGE_H = STRIP_H + SKY, GROUND = STAGE_H - 5, SCALE = .96, FPS = 30, MARGIN = 34;
  const SEASONS = { none: "Đã tắt", tet: "Tết Nguyên đán", newyear: "Năm mới", spring: "Mùa xuân", summer: "Mùa hè",
    moon: "Trung thu", halloween: "Halloween", autumn: "Mùa thu", winter: "Mùa đông", christmas: "Giáng sinh" };
  const LV_NAMES = ST.levelNames || ["Tân sinh viên", "Sinh viên chăm", "Cử nhân"];
  const LEVELS = [
    { name: LV_NAMES[0], unlock: "Cua IU đi dạo khắp dải, nhảy lò cò, vẫy tay chào bạn.", hint: "Bí mật: bấm 5 lần liên tiếp vào Cua IU…", egg: "egg1", eggName: "Điệu nhảy Cua Ngang" },
    { name: LV_NAMES[1], unlock: "Cú Bác Học gia nhập + điệu nhảy mới: đi ngang, vỗ càng, moonwalk, xoay vòng.", hint: "Bí mật: gõ chữ I rồi U (hoặc ↑↑↓↓←→←→BA) khi không gõ trong ô nhập…", egg: "egg2", eggName: "Đoàn Conga IU" },
    { name: LV_NAMES[2], unlock: "Forky gia nhập + tua mũ vàng lấp lánh cho Cua IU.", hint: "Bí mật: bấm đúp vào Cua IU…", egg: "egg3", eggName: "Cua bay phản lực" },
  ];
  const LINES = {
    cua: ["Chào bạn! Hôm nay học gì nè?", "Nhớ uống nước nha 💧", "Đăng ký môn suôn sẻ nhé!", "Hehe, nhột quá!", "IU cố lên! 💙",
      "Deadline sợ bạn chứ bạn đâu sợ deadline!", "Tín chỉ ơi, về đây nào!", "Cua đi ngang, bạn cứ đi thẳng tới bằng giỏi!"],
    owl: ["Hú hú! Đọc sách chưa nè?", "Kiến thức là sức mạnh 📚", "Ngủ sớm cho đầu óc tỉnh táo nha!", "GPA đẹp như kính của tớ!", "Ôn bài chút rồi chơi tiếp nhé!"],
    forky: ["Bíp bíp! Hàng tới rồi!", "Logistics là đỉnh nhất! 📦", "Đang nâng… tinh thần của bạn!", "Tuyến đường tối ưu đã sẵn sàng!", "Kho gọn, lịch học cũng gọn!"],
  };
  const SLEEPY = ["Ưm… khuya rồi, ngủ sớm nha 😴", "Zzz… mai học tiếp nhé…", "Cho tớ ngủ thêm 5 phút…"];
  const TAB_LINES = { reg: "Đăng ký thôi! ✍️", gen: "Xếp lịch đẹp nào! 🗓️", road: "Xem lộ trình nè 🗺️", svy: "Khảo sát nhanh gọn! ✅" };
  const SPEED = { cua: 22, owl: 15, forky: 30 };
  const ZORDER = { forky: 0, owl: 1, cua: 2 };
  const LOOP = new Set(["idle", "walk", "sit", "sleep", "type", "look", "dance", "sidestep", "clap", "moonwalk", "wave", "cheer", "peek", "think", "oops", "fly", "carry"]);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = k => k * k * (3 - 2 * k);
  const nameOf = id => (SP.list.find(p => p.id === id) || { name: id }).name;

  // ---------- trạng thái ----------
  let st = { xp: 0, pet: "cua", on: true, edusoft: true, fx: true, seen: {} };
  let level = 1, season = document.body.dataset.season || "none";
  let firstRead = false, activeRun = false, openingAt = 0, shown = false;
  const busy = new Set();
  let clock = 0, raf = 0, lastFrame = 0, hideTimer = 0, W = 420, dpr = 1;
  const actors = new Map();
  const parts = [], skyParts = [];
  let huntAt = -Infinity, flight = null, card = null, cardTimer = 0;

  // ---------- sân khấu ----------
  const stage = el("canvas"); stage.id = "iu-pet-stage"; stage.setAttribute("aria-hidden", "true");
  ground.append(stage);
  const sctx = stage.getContext("2d");
  function fit() {
    W = Math.max(200, Math.round(ground.clientWidth || innerWidth || 420));
    dpr = devicePixelRatio || 1;
    const pw = Math.round(W * dpr), ph = Math.round(STAGE_H * dpr);
    if (stage.width !== pw || stage.height !== ph) { stage.width = pw; stage.height = ph; }
  }
  const vnHour = () => new Date(Date.now() + 7 * 3600000).getUTCHours();
  function mode() {
    const h = vnHour();
    if (h >= 23 || h < 6) return "night";
    if (busy.size) return "busy";
    if (openingAt > Date.now()) return "wait";
    return "day";
  }
  const petsOn = () => st.on && firstRead && !protectedTime();

  // ---------- diễn viên ----------
  function makeActor(id) {
    const hit = el("div", "iu-pet-hit"); hit.dataset.pet = id; hit.title = nameOf(id) + " – bấm để chơi";
    const a = { id, x: W * ({ cua: .3, owl: .6, forky: .8 }[id] || .5), dir: Math.random() < .5 ? -1 : 1, air: 0, steps: [], cur: null,
      seed: Math.random() * 9, hit, say: null, sayUntil: 0, sayW: 0, sayH: 0, lockUntil: 0, hidden: false, hitKey: "" };
    hit.addEventListener("click", () => onPetClick(a));
    ground.append(hit);
    actors.set(id, a);
    return a;
  }
  function removeActor(a) { if (a.id === "cua") resetTaps(); clearTimeout(a.sayTimer); a.hit.remove(); a.say && a.say.remove(); actors.delete(a.id); }
  function syncActors(entrance) {
    const want = petsOn() ? ST.unlocked(st.xp) : [];
    for (const a of [...actors.values()]) if (!want.includes(a.id)) removeActor(a);
    for (const id of want) if (!actors.has(id)) {
      const a = makeActor(id);
      if (entrance && id !== "cua" && !reduced()) enter(a);
      else plan(a, [{ pose: "idle", dur: rand(.4, 1.6) }]);
    }
  }
  function enter(a) {
    if (a.id === "owl") { a.x = -24; plan(a, [{ pose: "fly", to: spot(a), arc: 18, ease: true, dur: 1.8, free: true }, { pose: "wave", dur: 1.8, say: "Chào cả nhà! Tớ là Cú Bác Học 🦉" }]); }
    else { a.x = W + 30; plan(a, [{ pose: "carry", to: spot(a), free: true }, { pose: "wave", dur: 1.6, say: "Bíp bíp! Forky có mặt 📦" }]); }
  }
  function order() { // thú dẫn đầu trước
    const list = [...actors.values()].filter(a => !a.hidden);
    return list.sort((p, q) => (q.id === st.pet) - (p.id === st.pet) || ZORDER[q.id] - ZORDER[p.id]);
  }
  function spot(a) { // chỗ trống xa các bạn khác
    let best = a.x, bestD = -1;
    for (let i = 0; i < 7; i++) {
      const x = rand(MARGIN, W - MARGIN);
      let d = Math.abs(x - a.x) < 30 ? 0 : 999;
      for (const b of actors.values()) if (b !== a) d = Math.min(d, Math.abs(x - b.x), Math.abs(x - (b.cur && b.cur.to != null ? b.cur.to : b.x)));
      if (d > bestD) { bestD = d; best = x; }
    }
    return best;
  }
  // Mỗi hành vi là một dãy bước: { pose, dur?, to?, speed?, arc?, bounce?, back?, face?, toward?, at?, say?, run? }
  function plan(a, steps) { a.steps = steps.filter(Boolean); a.cur = null; next(a); }
  function next(a) {
    const s = a.steps.shift();
    if (!s) { a.steps = brain(a); const f = a.steps.shift(); if (!f) return; return begin(a, f); }
    begin(a, s);
  }
  function begin(a, s) {
    a.cur = s; s.t0 = clock;
    if (s.at != null) a.x = s.at;
    s.x0 = a.x;
    if (s.to != null) {
      if (!s.free) s.to = clamp(s.to, MARGIN, W - MARGIN);
      const d = s.to - a.x;
      if (Math.abs(d) > .5) a.dir = (s.back ? -1 : 1) * Math.sign(d);
      if (s.dur == null) s.dur = Math.max(.05, Math.abs(d) / (s.speed || SPEED[a.id]));
    }
    if (s.face) a.dir = s.face;
    if (s.toward != null) a.dir = s.toward >= a.x ? 1 : -1;
    if (s.dur == null) s.dur = 1;
    if (s.say) say(a, s.say, s.sayMs);
    if (s.run) try { s.run(a); } catch { /* hiệu ứng phụ không được làm hỏng vòng lặp */ }
  }
  function tick(a) {
    const s = a.cur; if (!s) return next(a);
    if (s.pose === "crabStep") {
      const t = (performance.now() - s.start) / 1000;
      if (a.id === "cua") {
        // Ba lượt đi-về. Phanh nhẹ ở hai đầu, giữ mặt hướng ra trước.
        const u = Math.min(t, 6);
        a.x = clamp(s.x0 + s.travel * (1 - Math.cos(Math.PI * u)) / 2, MARGIN, W - MARGIN);
        if (t >= 6.25 && !s.fired) {
          s.fired = true;
          const point = clientOf(a); fx("confetti", point.x, point.y);
        }
      }
      if (s.slot != null) a.x = s.x0 + (s.slot - s.x0) * smooth(Math.min(1, t / .55));
      if (t >= s.dur) {
        a.lockUntil = 0; next(a);
        if (a.id === "cua" && !st.seen.egg4) say(a, "Gõ CUA để mở quà nhé!", 3200);
      }
      return;
    }
    const k = s.dur > 0 ? clamp((clock - s.t0) / s.dur, 0, 1) : 1;
    if (s.to != null) a.x = s.x0 + (s.to - s.x0) * (s.ease ? smooth(k) : k);
    a.air = (s.arc ? Math.sin(Math.PI * k) * s.arc : 0) + (s.bounce ? Math.abs(Math.sin((clock - s.t0) * Math.PI * 2.2)) * s.bounce : 0);
    if (k >= 1) next(a);
  }
  function weighted(opts) {
    let sum = 0; for (const [w] of opts) sum += w;
    let r = Math.random() * sum;
    for (const [w, f] of opts) if ((r -= w) <= 0) return f;
    return opts[0][1];
  }
  function busyPlan(a) {
    const kind = [...busy][0];
    if (a.id === "cua") return [{ pose: kind === "sync" ? "look" : "type", dur: 3 }];
    if (a.id === "owl") return [{ pose: "type", dur: 3 }];
    return [{ pose: "think", dur: 3 }];
  }
  function dancePlan(a) {
    const moves = level >= 2 ? ["dance", "sidestep", "clap", "moonwalk", "spin"] : ["dance"];
    const out = [];
    for (let i = 0, n = level >= 2 ? 2 : 1; i < n; i++) {
      const mv = pick(moves);
      if (mv === "moonwalk") out.push({ pose: "moonwalk", to: a.x + (a.x > W / 2 ? -1 : 1) * rand(30, 60), back: true, speed: 16 });
      else if (mv === "spin") out.push({ pose: "spin", dur: SP.durations.spin * 2 });
      else out.push({ pose: mv, dur: rand(2.2, 3.4) });
    }
    out.push({ pose: "idle", dur: .6 });
    return out;
  }
  function peekPlan(a) {
    const left = a.x < W / 2, out = left ? -40 : W + 40, edge = left ? 2 : W - 2;
    return [{ pose: "walk", to: out, free: true }, { pose: "idle", dur: rand(1, 2.2) },
      { pose: "peek", at: edge, dur: 2.6, face: left ? 1 : -1, say: Math.random() < .4 ? "Ú òa! 👀" : null },
      { pose: "walk", to: rand(W * .25, W * .75) }, { pose: "idle", dur: .6 }];
  }
  function meetPlan(a, b) {
    const side = a.x < b.x ? -1 : 1, to = clamp(b.x + side * 42, MARGIN, W - MARGIN);
    return [{ pose: a.id === "forky" ? "carry" : "walk", to }, { pose: "wave", dur: 1.6, toward: b.x, run: () => greet(b, a) }, { pose: "idle", dur: .8, toward: b.x }];
  }
  function greet(b, a) {
    if (b.lockUntil > clock || !b.cur || b.cur.pose === "sleep" || b.hidden) return;
    const hi = { cua: "Chào cậu! 👋", owl: "Hú hú, chào! 🦉", forky: "Bíp! Xin chào!" };
    plan(b, [{ pose: "wave", dur: 1.6, toward: a.x, say: Math.random() < .35 ? hi[b.id] : null, sayMs: 1800 }, { pose: Math.random() < .5 ? "hop" : "idle", dur: SP.durations.hop * 2 }]);
  }
  function brain(a) {
    const m = mode();
    if (m === "night") return [{ pose: "sleep", dur: rand(12, 24) }];
    if (m === "busy") return busyPlan(a);
    if (m === "wait") return [{ pose: Math.random() < .55 ? "sit" : "sleep", dur: rand(6, 12) }];
    const others = [...actors.values()].filter(b => b !== a && !b.hidden);
    const opts = [
      [34, () => [{ pose: a.id === "forky" ? "carry" : "walk", to: spot(a) }, { pose: "idle", dur: rand(.5, 1.4) }]],
      [12, () => [{ pose: "idle", dur: rand(1.4, 3.4) }]],
      [7, () => [{ pose: "hop", dur: SP.durations.hop * (2 + (Math.random() * 2 | 0)) }, { pose: "idle", dur: .4 }]],
      [5, () => [{ pose: "jump", dur: SP.durations.jump }, { pose: "idle", dur: .5 }]],
      [7, () => [{ pose: "wave", dur: 1.8, toward: W / 2 }]],
      [level >= 2 ? 11 : 7, () => dancePlan(a)],
      [6, () => [{ pose: "sit", dur: rand(3, 6) }]],
    ];
    if (a.id === "cua") {
      opts.push([6, () => [{ pose: "hop", to: a.x + (Math.random() < .5 ? -1 : 1) * rand(30, 70), dur: SP.durations.hop * 3 }, { pose: "idle", dur: .5 }]]);
      opts.push([4, () => peekPlan(a)]);
    }
    if (a.id === "owl") {
      opts.push([12, () => [{ pose: "fly", to: spot(a), arc: rand(10, 17), ease: true, dur: rand(1.2, 1.8) }, { pose: "idle", dur: .6 }]]);
      opts.push([9, () => [{ pose: "type", dur: rand(3, 6) }]]);
    }
    if (a.id === "forky") opts.push([8, () => [{ pose: "wave", dur: 1.4 }, { pose: "carry", to: spot(a) }]]);
    if (others.length) opts.push([7, () => meetPlan(a, pick(others))]);
    return weighted(opts)();
  }

  // ---------- lời thoại ----------
  function say(a, text, ms = 2600) {
    if (!text || !shown) return;
    if (!a.say) { a.say = el("div", "iu-pet-say"); a.say.setAttribute("aria-hidden", "true"); ground.append(a.say); }
    a.say.textContent = text;
    if (/^[1-5]\/5/.test(text)) {
      const heart = el("span", "iu-tap-heart", "♥");
      heart.style.fontSize = (9 + 2 * Number(text[0])) + "px"; a.say.append(heart);
    } a.say.classList.add("show");
    a.sayW = a.say.offsetWidth; a.sayH = a.say.offsetHeight; a.sayUntil = clock + ms / 1000;
    clearTimeout(a.sayTimer); a.sayTimer = setTimeout(() => { if (a.say) a.say.classList.remove("show"); }, ms + 150);
    placeSay(a);
  }
  function placeSay(a) {
    if (!a.say) return;
    if (clock > a.sayUntil || a.hidden || !shown) { if (a.say.classList.contains("show")) a.say.classList.remove("show"); return; }
    // Bóng thoại nằm cạnh đầu thú, trong dải (không che dòng trạng thái hay nội dung phía trên).
    const b = SP.bounds(a.id), w = b.w * SCALE * .5, h = b.h * SCALE, head = -SKY + GROUND - a.air - h;
    const right = a.x + w + 6 + a.sayW <= W - 4 || a.x < W / 2;
    const left = right ? Math.min(a.x + w + 6, W - a.sayW - 4) : Math.max(4, a.x - w - 6 - a.sayW);
    const top = clamp(head + 6, -SKY + 2, STRIP_H - a.sayH - 2);
    if (a.say.dataset.side !== (right ? "r" : "l")) a.say.dataset.side = right ? "r" : "l";
    a.say.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
    a.say.style.setProperty("--tail", clamp(head + h * .35 - top, 8, a.sayH - 8).toFixed(1) + "px");
  }
  // Vùng bấm = thân cua + 10px, chỉ phần nằm trong dải (không bao giờ đè lên nội dung hay chân trang).
  function placeHit(a) {
    const b = SP.bounds(a.id), w = b.w * SCALE, h = b.h * SCALE;
    let x0 = a.x - w / 2, x1 = a.x + w / 2, y0 = -SKY + GROUND - a.air - h, y1 = y0 + h;
    if (a.id === "cua") { x0 -= 10; x1 += 10; y0 -= 10; y1 += 10; }
    x0 = Math.max(0, x0); x1 = Math.min(W, x1); y0 = Math.max(0, y0); y1 = Math.min(STRIP_H, y1);
    const off = !shown || a.hidden || x1 - x0 < 6 || y1 - y0 < 6;
    const key = off ? "off" : `${x0 | 0},${y0 | 0},${(x1 - x0) | 0},${(y1 - y0) | 0}`;
    if (key === a.hitKey) return;
    a.hitKey = key; a.hit.hidden = off;
    if (!off) { const s = a.hit.style; s.transform = `translate(${x0 | 0}px,${y0 | 0}px)`; s.width = ((x1 - x0) | 0) + "px"; s.height = ((y1 - y0) | 0) + "px"; }
  }

  // ---------- hạt nhỏ (tim, xu, lấp lánh) ----------
  function emit(list, k, x, y, n, o = {}) {
    for (let i = 0; i < n; i++) list.push({ k, x: x + rand(-(o.sx || 8), o.sx || 8), y: y + rand(-(o.sy || 4), o.sy || 4),
      vx: rand(-(o.vx || 14), o.vx || 14), vy: rand(o.vy0 || -40, o.vy1 || -22), g: o.g != null ? o.g : -6, age: 0, life: rand(.9, 1.4) * (o.life || 1),
      s: rand(.8, 1.25) * (o.s || 1), r: Math.random() * 6, c: o.colors ? pick(o.colors) : null });
    if (list.length > 220) list.splice(0, list.length - 220);
  }
  function stepParts(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]; p.age += dt;
      if (p.age > p.life) { list.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 6;
    }
  }
  function drawParts(c, list) {
    for (const p of list) {
      const a = Math.min(1, (p.life - p.age) / .35, p.age / .08), s = p.s;
      c.save(); c.globalAlpha = Math.max(0, a); c.translate(p.x, p.y);
      if (p.k === "heart") {
        c.scale(s, s); c.beginPath(); c.moveTo(0, 3); c.bezierCurveTo(-5.5, -.5, -3, -4.6, 0, -1.6); c.bezierCurveTo(3, -4.6, 5.5, -.5, 0, 3); c.closePath();
        c.fillStyle = "#ff5f8f"; c.fill(); c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(-1.9, -1.4, .9, 0, 6.3); c.fill();
      } else if (p.k === "coin") {
        c.scale(s * Math.max(.15, Math.abs(Math.cos(p.r))), s);
        c.beginPath(); c.arc(0, 0, 4, 0, 6.3); c.fillStyle = "#e3a21a"; c.fill();
        c.beginPath(); c.arc(0, 0, 3, 0, 6.3); c.fillStyle = "#ffd447"; c.fill();
        c.fillStyle = "rgba(255,255,255,.8)"; c.fillRect(-1.6, -2, 1, 3);
      } else if (p.k === "confetti") {
        c.rotate(p.r); c.fillStyle = p.c || "#ffd447"; c.fillRect(-2.5 * s, -1.2 * s, 5 * s, 2.4 * s);
      } else {
        const r = 3.2 * s; c.rotate(p.r * .3); c.fillStyle = p.c || "#fff4b8";
        c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(0, 0, r, 0); c.quadraticCurveTo(0, 0, 0, r); c.quadraticCurveTo(0, 0, -r, 0); c.quadraticCurveTo(0, 0, 0, -r); c.fill();
      }
      c.restore();
    }
  }
  const CONFETTI = ["#ff5f8f", "#ffd447", "#3fc2e5", "#7d7ae3", "#43b35a", "#ff8a2b"];
  // Hiệu ứng lớn của nhóm A (fx.js) nếu có; không có thì tự vẽ ít hạt trên lớp trời.
  function fx(kind, x, y) {
    const F = globalThis.IUFx;
    const f = F && F.version !== "stub" ? (typeof F.burst === "function" ? F.burst : F.popup && typeof F.popup.burst === "function" ? F.popup.burst.bind(F.popup) : null) : null;
    if (f) { try { if (f.call(F, kind, x, y) !== false) return; } catch { /* rơi xuống bản dự phòng */ } }
    if (reduced()) return;
    if (kind === "coins") emit(skyParts, "coin", x, y, 10, { vx: 60, vy0: -170, vy1: -90, g: 320, life: 1.1 });
    else if (kind === "fireworks") emit(skyParts, "spark", x, y, 22, { vx: 120, vy0: -120, vy1: 60, g: 40, colors: CONFETTI, s: 1.2 });
    else emit(skyParts, "confetti", x, y, 34, { sx: 30, vx: 110, vy0: -220, vy1: -80, g: 260, colors: CONFETTI, life: 1.6 });
    openSky();
  }
  function clientOf(a, dy = 0) {
    const r = stage.getBoundingClientRect();
    return { x: r.left + a.x, y: r.top + GROUND - a.air - SP.bounds(a.id).h * SCALE * .5 + dy };
  }

  // ---------- lớp trời (bay phản lực, pháo giấy dự phòng) ----------
  let sky = null, kctx = null;
  function openSky() {
    if (sky) return;
    sky = el("canvas"); sky.id = "iu-pet-sky"; sky.setAttribute("aria-hidden", "true");
    document.body.append(sky); kctx = sky.getContext("2d"); fitSky(); kick();
  }
  function fitSky() {
    if (!sky) return;
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; }
  }
  function closeSky() { if (sky && !flight && !skyParts.length) { sky.remove(); sky = null; kctx = null; } }
  const bez = (p0, p1, p2, p3, k) => { const u = 1 - k; return u * u * u * p0 + 3 * u * u * k * p1 + 3 * u * k * k * p2 + k * k * k * p3; };
  function stepFlight() {
    const f = flight; if (!f) return;
    const k = clamp((clock - f.t0) / f.dur, 0, 1), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const P = f.pts, x = bez(P[0].x, P[1].x, P[2].x, P[3].x, e), y = bez(P[0].y, P[1].y, P[2].y, P[3].y, e) - Math.sin(k * Math.PI * 3) * 14 * Math.sin(k * Math.PI);
    f.dir = x >= (f.x ?? x) ? 1 : -1; f.x = x; f.y = y;
    if (Math.random() < .9) emit(skyParts, "spark", x - f.dir * 10, y + 8, 2, { vx: 20, vy0: 10, vy1: 40, g: 10, colors: ["#fff4b8", "#ffd447", "#ff9f43", "#ffffff"], s: .9, life: .8 });
    for (const [at, kind] of [[.3, "fireworks"], [.55, "fireworks"], [.82, "fireworks"]]) if (k >= at && !f.fired.includes(at)) { f.fired.push(at); fx(kind, x + rand(-50, 50), y - rand(30, 70)); }
    if (k >= 1) endFlight(true);
  }
  function drawSky() {
    if (!sky) return;
    fitSky();
    kctx.setTransform(dpr, 0, 0, dpr, 0, 0); kctx.clearRect(0, 0, innerWidth, innerHeight);
    drawParts(kctx, skyParts);
    if (flight && flight.x != null) {
      const s = 1.15;
      kctx.save(); kctx.translate(flight.x, flight.y); kctx.rotate(flight.dir * .12);
      SP.draw(kctx, "cua", "fly", clock, { x: -SP.W * s / 2, y: -SP.H * s * .6, scale: s, flip: flight.dir < 0, season, level, shadow: false });
      kctx.restore();
    }
  }
  function endFlight(landed) {
    const f = flight; if (!f) return;
    flight = null;
    const a = actors.get("cua");
    if (a) {
      a.hidden = false; a.lockUntil = 0;
      const r = stage.getBoundingClientRect();
      a.x = clamp((f.x ?? f.pts[3].x) - r.left, MARGIN, W - MARGIN);
      if (landed) { plan(a, [{ pose: "cheer", dur: 1.8, say: "Cử nhân bay cao! 🎓🚀", sayMs: 2600 }, { pose: "idle", dur: .5 }]); emit(parts, "spark", a.x, GROUND - 20, 10, { vx: 40, colors: ["#ffd447", "#fff4b8"] }); }
      else plan(a, [{ pose: "idle", dur: 1 }]);
    }
  }

  // ---------- phản ứng ----------
  let burst = [], burstTimer = 0;
  function resetTaps() { clearTimeout(burstTimer); burst = []; }
  function onPetClick(a) {
    if (!shown || a.hidden || flight || protectedTime()) return;
    if (a.id !== "cua") return react(a);
    if (!reduced() && (a.cur?.pose === "crabStep" || (a.lockUntil > clock && !a.cur?.waiting))) return;
    const now = performance.now();
    if (burst.length && now - burst.at(-1) > 1200) resetTaps();
    clearTimeout(burstTimer); burst.push(now);
    if (burst.length === 1) {
      a.air = 0; a.lockUntil = clock + 4;
      plan(a, [{ pose: "idle", dur: 4, face: 1, waiting: true }]);
    }
    a.cur.tap = now;
    say(a, burst.length + "/5", burst.length === 5 ? 650 : 1200);
    if (burst.length === 5) { resetTaps(); egg1(); return; }
    // Chờ hết cửa sổ nhận cú kế tiếp mới quyết định đây là bấm đúp.
    burstTimer = setTimeout(() => {
      const double = burst.length === 2 && burst[1] - burst[0] < 400;
      resetTaps();
      if (double && level >= 3 && shown && actors.get("cua") === a) egg3();
    }, 1201);
    if (reduced()) renderStatic();
  }
  function react(a) {
    if (reduced()) { say(a, pick(LINES[a.id])); renderStatic(); return; }
    emit(parts, "heart", a.x, GROUND - SP.bounds(a.id).h * SCALE - a.air, 3, { vx: 16, vy0: -38, vy1: -20 });
    if (a.lockUntil > clock) return;
    if (a.cur && a.cur.pose === "sleep") { plan(a, [{ pose: "jump", dur: SP.durations.jump, say: pick(SLEEPY) }, { pose: "sit", dur: 2 }, { pose: "sleep", dur: rand(10, 20) }]); return; }
    if (a.cur && a.cur.pose === "jump" && clock - a.cur.t0 < .7) return;
    const line = clock > a.sayUntil ? pick(LINES[a.id]) : null;
    plan(a, [{ pose: "jump", dur: SP.durations.jump, say: line }, { pose: "love", dur: 1.2 }, { pose: "idle", dur: .6 }]);
  }
  // 3.3.1: bí mật mở được nhưng đang tắt chuyển động → nói rõ lý do + chỗ bật (trước đây chỉ hiện chữ, cua đứng yên)
  function stillWhy(name) {
    const M = globalThis.IUMotionQuery;
    return name + " – đang tắt chuyển động" + (M && M.pref === "auto" && M.os ? " (Windows tắt Hiệu ứng động)" : "") + ". Bấm biểu tượng thú → Chuyển động → Luôn chuyển động.";
  }
  function markEgg(key) {
    if (st.seen[key]) return false;
    st.seen = { ...st.seen, [key]: Date.now() };
    void ST.set({ seen: { [key]: Date.now() } });
    return true;
  }
  function egg1() {
    const a = actors.get("cua"); if (!a || flight) return;
    markEgg("egg1");
    if (reduced()) { a.lockUntil = 0; say(a, "5/5 · " + stillWhy("Điệu nhảy Cua Ngang"), 5200); renderStatic(); return; }
    const start = performance.now(), dur = SP.durations.crabStep;
    const toRight = a.x < W / 2;
    const spots = [MARGIN, W - MARGIN, W / 2, W * .26, W * .74].filter(x =>
      x < a.x - (toRight ? 58 : 146) || x > a.x + (toRight ? 146 : 58));
    for (const b of actors.values()) {
      if (b !== a && b.lockUntil > clock) continue;
      b.air = 0; b.lockUntil = clock + dur;
      const slot = b === a ? null : spots.sort((x, y) => Math.abs(x - b.x) - Math.abs(y - b.x)).shift();
      plan(b, [{ pose: "crabStep", dur, start, face: 1, slot, travel: toRight ? 88 : -88 },
        { pose: "idle", dur: .45 }]);
    }
    kick();
  }
  function egg2() { // Cấp 2: gõ "IU" hoặc Konami → đoàn conga
    if (level < 2 || !shown || flight) return;
    const team = order(); if (!team.length || team.some(a => a.cur?.pose === "crabStep")) return;
    resetTaps();
    const first = markEgg("egg2");
    if (reduced()) { say(team[0], stillWhy("Conga IU! 💃"), 5200); renderStatic(); return; }
    const gap = 44, n = team.length, startX = MARGIN + 14 + (n - 1) * gap, endX = W - MARGIN - 6, span = endX - startX;
    const meet = Math.max(...team.map((a, i) => Math.abs(a.x - (startX - i * gap)))) / 110 + .25;
    team.forEach((a, i) => {
      const slot = startX - i * gap, travel = Math.abs(a.x - slot) / 110;
      a.lockUntil = clock + 60;
      plan(a, [
        { pose: a.id === "owl" ? "fly" : "walk", to: slot, speed: 110, arc: a.id === "owl" ? 10 : 0 },
        { pose: "idle", dur: Math.max(.05, meet - travel), face: 1 },
        { pose: "dance", to: slot + span, speed: 62, bounce: 3, say: i === 0 ? (first ? "🥚 Bí mật cấp 2! Conga IU! 💃🕺" : "Conga IU! 💃🕺") : null, sayMs: 3000,
          run: i === 0 ? () => { for (const d of [0, 1300, 2600]) setTimeout(() => { if (shown) { const p = clientOf(a); fx("confetti", p.x, p.y - 20); } }, d); } : null },
        { pose: "spin", dur: SP.durations.spin },
        { pose: "dance", to: slot + span - 110, speed: 62, bounce: 3 },
        { pose: "cheer", dur: 1.4, face: i % 2 ? -1 : 1 },
        { pose: "idle", dur: .3, run: () => { a.lockUntil = 0; } }]);
    });
  }
  function egg3() { // Cấp 3: bấm đúp Cua IU → bay phản lực khắp popup
    const a = actors.get("cua"); if (!a || level < 3 || flight || !shown) return;
    const first = markEgg("egg3");
    if (reduced()) { say(a, stillWhy("Cử nhân bay cao! 🎓🚀"), 5200); renderStatic(); return; }
    const r = stage.getBoundingClientRect(), x0 = r.left + a.x, y0 = r.top + GROUND - a.air - 14;
    const vw = innerWidth, xe = clamp(vw - x0, 40, vw - 40);
    flight = { t0: clock, dur: 3.9, fired: [], x: null, y: null, dir: 1,
      pts: [{ x: x0, y: y0 }, { x: x0 < vw / 2 ? vw * .1 : vw * .9, y: innerHeight * .1 }, { x: x0 < vw / 2 ? vw * .95 : vw * .05, y: innerHeight * .25 }, { x: xe, y: y0 }] };
    a.hidden = true; a.lockUntil = clock + 60; placeHit(a);
    if (first) setTimeout(() => { const b = actors.get("cua"); if (b) say(b, "🥚 Bí mật cấp 3! Cua bay phản lực!", 3000); }, 4000);
    openSky();
  }

  // ---------- thẻ lên cấp ----------
  function closeCard() {
    clearTimeout(cardTimer);
    if (card) { card.remove(); card = null; }
  }
  function showCard(lv) {
    if (!shown) return;
    closeCard();
    const L = LEVELS[lv - 1]; if (!L) return;
    card = el("div"); card.id = "iu-pet-card"; card.className = "lv" + lv;
    card.setAttribute("role", "status"); card.setAttribute("aria-live", "polite");
    const art = el("div", "card-art"), img = el("img"); img.src = "pets/img/cua-iu.png"; img.alt = ""; img.width = 96; img.height = 96;
    art.append(img);
    if (lv >= 2) { const cv = el("canvas", "card-pal"); cv.setAttribute("aria-hidden", "true"); art.append(cv); card.pal = { cv, id: lv === 2 ? "owl" : "forky" }; }
    const txt = el("div", "card-text");
    txt.append(el("small", "card-kicker", lv === 1 ? "Bạn đồng hành mới!" : "🎉 Lên cấp!"), el("h3", null, `Cấp ${lv} · ${L.name}`), el("p", null, L.unlock), el("p", "card-egg", "🥚 " + L.hint), el("small", "card-close", "Bấm bất kỳ đâu để đóng"));
    card.append(art, txt);
    document.body.append(card);
    cardTimer = setTimeout(closeCard, 10000);
    if (!st.seen.lvl || st.seen.lvl < lv) { st.seen = { ...st.seen, lvl: lv }; void ST.set({ seen: { lvl: lv } }); }
    const r = card.getBoundingClientRect();
    if (lv > 1) { fx("confetti", r.left + 60, r.top + 20); if (lv === 3) setTimeout(() => fx("fireworks", r.left + r.width - 50, r.top), 500); }
    for (const a of actors.values()) if (a.lockUntil < clock && !reduced()) plan(a, [{ pose: "cheer", dur: 2 }, { pose: "idle", dur: .4 }]);
    renderCard(); kick();
  }
  function renderCard() {
    if (!card || !card.pal) return;
    const { cv, id } = card.pal, s = 1.5, w = 76, h = 66;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    SP.draw(c, id, reduced() ? "idle" : "cheer", reduced() ? 0 : clock, { x: w / 2 - SP.W * s / 2, y: h - 2 - SP.H * s, scale: s, season, level });
  }
  document.addEventListener("pointerdown", e => { if (card && !card.contains(e.target)) closeCard(); }, true);
  document.addEventListener("keydown", () => { if (card) closeCard(); }, true);

  // ---------- hộp chọn thú (picker) ----------
  const dialog = el("dialog"); dialog.id = "iu-pet-dialog"; dialog.setAttribute("aria-labelledby", "iu-pet-title");
  const head = el("div", "pet-head"), title = el("h2", null, "Bạn đồng hành"); title.id = "iu-pet-title";
  const closeBtn = el("button", "ico", "×"); closeBtn.type = "button"; closeBtn.id = "iu-pet-close"; closeBtn.title = "Đóng"; closeBtn.setAttribute("aria-label", "Đóng");
  head.append(title, closeBtn);
  const lvBox = el("div", "pet-level"), lvTop = el("div", "pet-lv-top"), lvName = el("b"), lvXp = el("span", "pet-xp");
  const bar = el("div", "pet-bar"), barFill = el("i"), lvNext = el("small", "pet-next");
  bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-label", "Tiến độ lên cấp"); bar.append(barFill);
  lvTop.append(lvName, lvXp); lvBox.append(lvTop, bar, lvNext);
  const picker = el("div", "pet-picker"), prev = el("button", null, "‹"), nextBtn = el("button", null, "›");
  prev.type = nextBtn.type = "button"; prev.id = "iu-pet-prev"; nextBtn.id = "iu-pet-next";
  prev.setAttribute("aria-label", "Thú trước"); nextBtn.setAttribute("aria-label", "Thú tiếp theo");
  const petCard = el("div", "pet-card"), preview = el("canvas", "pet-preview"), petName = el("strong"), petDesc = el("small");
  preview.setAttribute("aria-hidden", "true"); petName.setAttribute("aria-live", "polite");
  petCard.append(preview, petName, petDesc); picker.append(prev, petCard, nextBtn);
  const choose = el("button", "primary wide"); choose.type = "button"; choose.id = "iu-pet-choose";
  const lvList = el("ol", "pet-levels");
  const toggles = el("div", "pet-toggles");
  const tog = (id, label) => { const l = el("label", "pet-line"), span = el("span", null, label), small = el("small"), inp = el("input"); inp.type = "checkbox"; inp.id = id; span.append(small); l.append(span, inp); toggles.append(l); return { inp, small }; };
  const togOn = tog("iu-pet-on", "Hiện thú cưng trong popup"), togEdu = tog("iu-pet-edusoft", "Thú cưng trên Edusoft"), togSeason = tog("iu-seasons", "Hiệu ứng mùa ");
  // 3.3.1: Chuyển động – luôn / theo Windows / tắt
  const motLine = el("label", "pet-line"), motSpan = el("span", null, "Chuyển động "), motSmall = el("small"), motSel = el("select");
  motSel.id = "iu-motion";
  for (const [v, t] of [["on", "Luôn chuyển động"], ["auto", "Theo Windows"], ["off", "Đứng yên"]]) { const o = el("option", null, t); o.value = v; motSel.append(o); }
  motSpan.append(motSmall); motLine.append(motSpan, motSel); toggles.append(motLine);
  motSel.addEventListener("change", async () => { const M = globalThis.IUMotionQuery; if (M) await M.set(motSel.value); syncPicker(); });
  const howTo = el("p", "hint", "Nhận xu khi: đăng ký thành công một môn (+5), khảo sát xong một phiếu (+2), hoàn thành một kỳ trong lộ trình (+3), đọc dữ liệu học vụ (+1). Xu chỉ lưu trên máy này.");
  dialog.append(head, lvBox, picker, choose, lvList, toggles, howTo);
  document.body.append(dialog);
  let draft = 0;
  function syncPicker() {
    const xp = st.xp, T = ST.thresholds;
    lvName.textContent = `Cấp ${level} · ${LEVELS[level - 1].name}`;
    lvXp.textContent = xp + " xu";
    if (level < 3) {
      const lo = T[level - 1], hi = T[level], k = clamp((xp - lo) / (hi - lo), 0, 1);
      barFill.style.width = (k * 100).toFixed(1) + "%"; bar.classList.remove("max");
      bar.setAttribute("aria-valuenow", String(Math.round(k * 100)));
      lvNext.textContent = `Còn ${hi - xp} xu nữa lên Cấp ${level + 1} · ${LEVELS[level].name}`;
    } else { barFill.style.width = "100%"; bar.classList.add("max"); bar.setAttribute("aria-valuenow", "100"); lvNext.textContent = "Cấp tối đa – bạn đã là Cử nhân! 🎓"; }
    const p = SP.list[draft], locked = p.unlockLevel > level;
    petName.textContent = p.name + (locked ? " · 🔒 Cấp " + p.unlockLevel : p.id === st.pet ? " · Đang dẫn đầu" : "");
    petDesc.textContent = locked ? `Mở khoá ở Cấp ${p.unlockLevel} (${T[p.unlockLevel - 1]} xu).` : p.desc;
    petCard.classList.toggle("locked", locked);
    choose.disabled = locked || p.id === st.pet;
    choose.textContent = locked ? `🔒 Mở ở Cấp ${p.unlockLevel}` : p.id === st.pet ? "Đang dẫn đầu ✓" : "Chọn làm thú dẫn đầu";
    lvList.replaceChildren(...LEVELS.map((L, i) => {
      const n = i + 1, got = level >= n, li = el("li", got ? "got" : "locked");
      const badge = el("span", "pet-lv-badge", got ? String(n) : "🔒"), body = el("div");
      body.append(el("b", null, `Cấp ${n} · ${L.name}` + (n > 1 ? ` – ${T[i]} xu` : "")), el("p", null, L.unlock));
      body.append(el("p", "egg", got ? (st.seen[L.egg] ? `✓ Đã tìm ra: ${L.eggName}` : "🥚 " + L.hint) : `Cần ${T[i]} xu (còn ${T[i] - xp} xu) để mở khoá.`));
      li.append(badge, body); return li;
    }));
    togOn.inp.checked = st.on; togEdu.inp.checked = st.edusoft;
    { const M = globalThis.IUMotionQuery; motLine.hidden = !M;
      if (M) { motSel.value = M.pref; motSmall.textContent = M.os ? (M.pref === "auto" ? "(Windows đang tắt Hiệu ứng động → thú, tuyết đứng yên)" : "(Windows tắt Hiệu ứng động – IU Helper vẫn chạy)") : ""; } }
    const th = theme();
    togSeason.inp.checked = th ? !!th.decorate : season !== "none";
    togSeason.small.textContent = th && th.decorate ? "(" + (SEASONS[season] || season) + ")" : "";
    drawPreview();
  }
  function drawLock(c, x, y) {
    c.save(); c.translate(x, y);
    c.fillStyle = "rgba(30,40,90,.85)"; c.beginPath(); c.roundRect ? c.roundRect(-11, -4, 22, 17, 4) : c.rect(-11, -4, 22, 17); c.fill();
    c.strokeStyle = "rgba(30,40,90,.85)"; c.lineWidth = 3.4; c.beginPath(); c.arc(0, -4, 7, Math.PI, 0); c.stroke();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 3, 2.4, 0, 6.3); c.fill(); c.fillRect(-1, 3, 2, 5);
    c.restore();
  }
  function drawPreview() {
    if (!dialog.open) return;
    const w = preview.clientWidth || 180, h = preview.clientHeight || 112, s = Math.min(1.9, w / 70);
    if (preview.width !== Math.round(w * dpr) || preview.height !== Math.round(h * dpr)) { preview.width = Math.round(w * dpr); preview.height = Math.round(h * dpr); }
    const c = preview.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const p = SP.list[draft], locked = p.unlockLevel > level, poses = ["idle", "wave", "dance", "hop", "cheer"];
    const pose = reduced() || locked ? "idle" : poses[Math.floor(clock / 2.4) % poses.length];
    c.save(); if (locked) { c.filter = "grayscale(1) brightness(1.1)"; c.globalAlpha = .45; }
    SP.draw(c, p.id, pose, reduced() || locked ? .5 : clock, { x: w / 2 - SP.W * s / 2, y: h - 4 - SP.H * s, scale: s, season, level });
    c.restore();
    if (locked) drawLock(c, w / 2, h / 2 - 6);
  }
  document.addEventListener("click", e => {
    const b = e.target && e.target.closest && e.target.closest("#iu-pet-open");
    if (!b) return;
    draft = Math.max(0, SP.list.findIndex(p => p.id === st.pet));
    if (!dialog.open) dialog.showModal();
    syncPicker(); kick();
  });
  closeBtn.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => refresh());
  prev.addEventListener("click", () => { draft = (draft + SP.list.length - 1) % SP.list.length; syncPicker(); });
  nextBtn.addEventListener("click", () => { draft = (draft + 1) % SP.list.length; syncPicker(); });
  choose.addEventListener("click", async () => {
    const p = SP.list[draft]; if (p.unlockLevel > level) return;
    st = await ST.set({ pet: p.id }); syncPicker(); refresh();
  });
  togOn.inp.addEventListener("change", async () => { st = await ST.set({ on: togOn.inp.checked }); refresh(); });
  togEdu.inp.addEventListener("change", async () => { st = await ST.set({ edusoft: togEdu.inp.checked }); syncPicker(); });
  togSeason.inp.addEventListener("change", async () => {
    const on = togSeason.inp.checked, th = theme();
    if (th && typeof th.setSeasons === "function") th.setSeasons(on);
    st = await ST.set({ fx: on }); syncPicker();
  });

  // ---------- vòng vẽ (1 rAF cho mọi canvas, ≤ 30 fps, dừng khi ẩn) ----------
  // T3. Chỉ dàn dựng chuyển động: không tạo iu:pet-reward, không ghi XP hoặc storage.
  document.addEventListener("iu:scene", ({ detail: e }) => {
    if (!e || e.season !== season || !shown || reduced() || document.hidden || !st.fx ||
        protectedTime() || busy.size || mode() !== "day" || flight || burst.length || card || dialog.open) return;
    const pals = [...actors.values()].filter(a => !a.hidden && a.lockUntil <= clock &&
      a.x > 0 && a.x < W && !a.cur?.waiting && a.cur?.pose !== "crabStep");
    if (!pals.length) return;
    const x = clamp(Math.round(e.target * W), MARGIN + 8, W - MARGIN - 8);
    const pickUp = e.id === "lixi" || e.id === "gift";
    const chase = e.id === "butterfly" || e.id === "bees";
    const escape = e.id === "dolphin" || e.id === "surf";
    for (const [i,a] of pals.entries()) {
      const lead = i === 0, offset = i*46, wait = .33 + i*.12;
      const watch = {pose:"look", toward:chase || escape ? 0 : x, dur:wait};
      if (lead && pickUp) {
        plan(a,[watch,{ pose:"walk", to:x, dur:e.duration*.6-wait, ease:true },
          {pose:"hop", dur:.52, run: p => emit(parts,"spark",p.x,GROUND-30,13,{vx:30,colors:["#ffe688","#fffad6"]})},
          {pose:"cheer",dur:1.13}]);
      } else if (chase || escape) {
        const to = W*(escape ? .91 : .79)-offset;
        plan(a,[watch,{pose:escape?"hop":a.id==="owl"?"fly":"walk",
          to, dur:escape?1.7:2.92, arc:escape?9:4, ease:true, bounce:escape?3:1},
          {pose:escape?"oops":"wave",dur:.92,toward:escape?0:W}]);
      } else if (e.id === "shower") {
        const spot = W*.32+offset;
        plan(a,[watch,{pose:"walk",to:spot,dur:.72,ease:true},
          {pose:"sit",shelter:true,dur:1.95},{pose:"cheer",toward:x,dur:1.3}]);
      } else {
        const pal = pals[(i+1)%pals.length];
        plan(a,[watch, {pose:lead?"wave":"clap",dur:1.64,toward:x},
          {pose:lead?"look":"wave",toward:pal===a?W:pal.x,dur:1.1}, {pose:"hop",dur:.65}]);
      }
    }
  });
  function drawUmbrella(g,a) {
    const y=GROUND-48;
    g.save();g.translate(Math.round(a.x),y);g.rotate(.065*Math.sin(clock*7));
    g.strokeStyle="#42536a";g.lineWidth=1.6;g.beginPath();g.moveTo(13,-6);g.lineTo(13,17);g.stroke();
    for(let i=0;i<4;i++){
      g.beginPath(); g.moveTo(-25+12.5*i,0);g.quadraticCurveTo(-18.75+12.5*i,-5,-12.5+12.5*i,0);
      g.quadraticCurveTo((-12.5+12.5*i)*.87,-14,0,-14);
      g.quadraticCurveTo((-25+12.5*i)*.87,-14,-25+12.5*i,0);
      g.fillStyle=i%2?"#ffcf64":"#dd3d6a";g.fill();
    }
    g.restore();
  }

  function renderStage() {
    fit();
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0); sctx.clearRect(0, 0, W, STAGE_H);
    if (!shown) return;
    const still = reduced();
    const hunt = clock - huntAt;
    if (!still && st.fx !== false) SP.festival(sctx, W, GROUND, clock, season, hunt < 6 ? hunt : -1, true);
    const list = [...actors.values()].filter(a => !a.hidden).sort((p, q) => (p.air > 2) - (q.air > 2) || ZORDER[p.id] - ZORDER[q.id]);
    for (const a of list) {
      const s = a.cur, pose = s ? s.pose : "idle";
      const t = still || s?.waiting ? 0 : pose === "crabStep" ? (performance.now() - s.start) / 1000 :
        LOOP.has(pose) ? clock + a.seed : clock - (s ? s.t0 : 0);
      SP.draw(sctx, a.id, still ? "idle" : pose, t, { x: Math.round(a.x * dpr) / dpr - SP.W * SCALE / 2, y: GROUND - SP.H * SCALE, scale: SCALE, flip: a.dir < 0, front: s?.waiting,
        season, level, air: still ? 0 : s?.waiting ? 3 * Math.sin(Math.min(1, (performance.now() - s.tap) / 190) * Math.PI) : a.air, seed: a.seed, reduced: still });
      if (!still && st.fx && s?.shelter && season === "summer") drawUmbrella(sctx,a);
    }
    drawParts(sctx, parts);
  }
  function renderStatic() {
    renderStage();
    for (const a of actors.values()) { placeHit(a); placeSay(a); }
    if (dialog.open) drawPreview();
    renderCard();
  }
  const wantsFrames = () => !document.hidden && !reduced() && ((shown && actors.size) || parts.length || dialog.open || card || flight || skyParts.length);
  function kick() { if (!raf && wantsFrames()) { lastFrame = performance.now(); raf = requestAnimationFrame(loop); } }
  function loop(now) {
    raf = 0;
    if (!wantsFrames()) { closeSky(); return; }
    raf = requestAnimationFrame(loop);
    if (now - lastFrame < 1000 / FPS - 2) return;
    const dt = Math.min(.1, (now - lastFrame) / 1000); lastFrame = now; clock += dt;
    if (shown) for (const a of actors.values()) if (!a.hidden) tick(a);
    stepParts(parts, dt); stepParts(skyParts, dt); stepFlight();
    renderStage();
    for (const a of actors.values()) { placeHit(a); placeSay(a); }
    if (dialog.open) drawPreview();
    renderCard();
    if (sky) { drawSky(); if (!flight && !skyParts.length) closeSky(); }
    const m = shown ? (busy.size ? "work" : mode()) : "off";
    if (ground.dataset.mode !== m) ground.dataset.mode = m;
  }

  // ---------- giờ đăng ký: ẩn hết ----------
  function protectedTime() {
    const left = openingAt - Date.now();
    return !firstRead || activeRun || busy.has("registration") || (openingAt && left >= -1800000 && left <= 600000);
  }
  function refresh() {
    clearTimeout(hideTimer);
    const left = openingAt - Date.now();
    if (openingAt && left >= -1800000) hideTimer = setTimeout(refresh, Math.min(2147483646, left > 600000 ? left - 600000 : left + 1800001));
    const hidden = protectedTime(), th = theme();
    ground.hidden = hidden || (!st.on && !(th && th.decorate));
    shown = !ground.hidden && st.on;
    if (hidden) { huntAt = -Infinity; closeCard(); if (flight) endFlight(false); skyParts.length = 0; closeSky(); }
    if (!shown) for (const a of actors.values()) if (a.say) a.say.classList.remove("show");
    level = ST.levelOf(st.xp);
    syncActors(false);
    for (const a of actors.values()) { a.hitKey = ""; placeHit(a); }
    if (dialog.open) syncPicker();
    if (reduced()) renderStatic(); else { renderStage(); kick(); }
  }

  // ---------- sự kiện ứng dụng ----------
  const GAIN = { registered: 5, survey: 2, roadmap: 3, "academic-read": 1 };
  let rewarding = 0; // phần thưởng đang xử lý trong popup này → bỏ qua tiếng vọng từ storage.onChanged
  async function reward(detail) {
    // Xu chỉ cho việc thật: đăng ký thành công, khảo sát xong, hoàn thành kỳ trong lộ trình, đọc dữ liệu học vụ.
    const gain = GAIN[detail && detail.kind];
    if (!detail || detail.confirmed !== true || !gain) return;
    const n = clamp(Math.floor(Number(detail.count) || 1), 1, 20);
    rewarding++;
    let r = null;
    try { r = await ST.add(gain * n); } finally { setTimeout(() => { rewarding--; }, 50); }
    if (!r) return;
    st = r.state;
    const before = ST.levelOf(r.before), after = ST.levelOf(r.after);
    level = after;
    celebrate(gain * n);
    if (after > before) { syncActors(true); setTimeout(() => showCard(after), 700); }
    if (dialog.open) syncPicker();
  }
  function celebrate(amount) {
    if (!shown) return;
    const lead = actors.get("cua") || order()[0];
    for (const a of actors.values()) if (a.lockUntil < clock && !reduced()) plan(a, [{ pose: "cheer", dur: 2.2 }, { pose: "idle", dur: .4 }]);
    if (lead) {
      say(lead, `+${amount} xu! 🎉`, 2400);
      if (!reduced()) { emit(parts, "coin", lead.x, GROUND - 30, 8, { vx: 34, vy0: -110, vy1: -70, g: 240, life: 1.1 }); const p = clientOf(lead); fx("coins", p.x, p.y - 10); }
    }
    if (reduced()) renderStatic(); else kick();
  }
  function onActivity({ detail: d }) {
    if (!d || !["registration", "schedule", "survey", "sync", "roadmap"].includes(d.kind)) return;
    const was = busy.size;
    if (d.active === true) busy.add(d.kind);
    if (d.active === false) busy.delete(d.kind);
    refresh();
    if (!shown || reduced()) return;
    const crab = actors.get("cua");
    if (d.active === true && !was) { for (const a of actors.values()) if (a.lockUntil < clock) plan(a, busyPlan(a)); }
    if (d.error) { if (crab && crab.lockUntil < clock) plan(crab, [{ pose: "oops", dur: 2.4, say: "Ối, có lỗi rồi… thử lại nha!" }, { pose: "idle", dur: .5 }]); }
    else if (d.hint) { if (crab && crab.lockUntil < clock) plan(crab, [{ pose: "cheer", dur: 1.8, say: "Xong rồi nè! ✨" }, { pose: "idle", dur: .5 }]); }
    else if (d.active === false && !busy.size) for (const a of actors.values()) if (a.lockUntil < clock) plan(a, [{ pose: "idle", dur: rand(.3, 1) }]);
  }
  function onTab(e) {
    if (!shown || reduced() || busy.size) return;
    const tab = e.detail && e.detail.tab, btn = tab && document.querySelector(`.tabs .tab[data-tab="${CSS.escape(tab)}"]`);
    const r = stage.getBoundingClientRect(), tx = btn ? btn.getBoundingClientRect().left + btn.offsetWidth / 2 - r.left : W / 2;
    for (const a of actors.values()) {
      if (a.lockUntil > clock || a.hidden || (a.cur && a.cur.pose === "sleep")) continue;
      if (a.id === "cua") {
        const d = clamp(tx - a.x, -60, 60);
        plan(a, [{ pose: "hop", to: a.x + d, dur: SP.durations.hop * 2, toward: tx }, { pose: "look", dur: 1.2, toward: tx, say: Math.random() < .5 ? TAB_LINES[tab] : null, sayMs: 1800 }, { pose: "idle", dur: .4 }]);
      } else plan(a, [{ pose: "look", dur: 1.1, toward: tx }, { pose: "idle", dur: .3 }]);
    }
  }
  document.addEventListener("iu:pet-reward", e => { void reward(e.detail); });
  document.addEventListener("iu:activity", onActivity);
  document.addEventListener("iu:roadmap-semester", () => {
    const crab = actors.get("cua");
    if (shown && crab && crab.lockUntil < clock && !reduced()) plan(crab, [{ pose: "think", dur: 2.2, say: "Kỳ này học gì ta? 📚" }, { pose: "idle", dur: .4 }]);
  });
  document.addEventListener("iu:tab-change", onTab);
  document.addEventListener("iu:theme", e => {
    const s = (e.detail && e.detail.season) || document.body.dataset.season || "none";
    season = s; if (dialog.open) syncPicker(); if (reduced()) renderStatic(); else renderStage();
  });
  const KONAMI = ["arrowup", "arrowup", "arrowdown", "arrowdown", "arrowleft", "arrowright", "arrowleft", "arrowright", "b", "a"];
  let keys = [], lastKey = 0;
  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const tg = e.target;
    if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
    const k = String(e.key || "").toLowerCase(); if (!k) return;
    const now = performance.now(); if (now - lastKey > 1800) keys = []; lastKey = now;
    keys.push(k); if (keys.length > 10) keys.shift();
    const iu = keys.length >= 2 && keys[keys.length - 2] === "i" && k === "u";
    const kon = keys.length === 10 && KONAMI.every((x, i) => keys[i] === x);
    if (iu || kon) { keys = []; egg2(); }
    if (keys.slice(-3).join("") === "cua") {
      keys = [];
      const a = actors.get("cua");
      if (!a || !shown || busy.size || protectedTime() || flight || burst.length || a.lockUntil > clock) return;
      markEgg("egg4");
      if (reduced() || st.fx === false) { say(a, "Trứng bí mật · Ba thỏ IU!", 3000); renderStatic(); return; }
      huntAt = clock;
      if (a.say) a.say.classList.remove("show");
      const slots = { cua: .34, owl: .66, forky: .93 };
      for (const b of actors.values()) {
        b.lockUntil = clock + 6;
        plan(b, [{ pose: "walk", to: W * slots[b.id], dur: 1.1, ease: true },
          { pose: "think", dur: .65 }, { pose: "cheer", dur: 1.25 }, { pose: "wave", dur: 3 }]);
      }
      kick();
    }
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else { refresh(); } });
  motion.addEventListener("change", () => {
    resetTaps(); huntAt = -Infinity;
    if (flight) endFlight(false);
    parts.length = skyParts.length = 0; closeSky();
    for (const a of actors.values()) { a.air = a.lockUntil = 0; plan(a, [{ pose: "idle", dur: .6 }]); }
    refresh();
  });
  addEventListener("resize", () => { fit(); fitSky(); refresh(); });
  if (globalThis.ResizeObserver) new ResizeObserver(() => { const w = ground.clientWidth; if (w && Math.abs(w - W) > 1) { fit(); refresh(); } }).observe(ground);
  addEventListener("pagehide", () => { cancelAnimationFrame(raf); clearTimeout(hideTimer); clearTimeout(cardTimer); clearTimeout(burstTimer); });

  const storage = globalThis.chrome && chrome.storage;
  let changedRun = false, changedTime = false;
  storage && storage.onChanged && storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.eds_run) { changedRun = true; activeRun = !!(changes.eds_run.newValue && changes.eds_run.newValue.active); }
    if (changes.eds_settings) { changedTime = true; setDeadline(changes.eds_settings.newValue); }
    if (changes[ST.key || "iu_pet"] && !rewarding) {
      void ST.get().then(v => {
        if (rewarding) return;
        const before = level; st = v; level = ST.levelOf(v.xp);
        if (firstRead) { refresh(); if (level > before && (!st.seen.lvl || st.seen.lvl < level)) showCard(level); }
      });
    }
    if (changes.eds_run || changes.eds_settings) refresh();
  });
  function setDeadline(settings) {
    const v = settings && settings.startTime;
    openingAt = (typeof v === "number" ? v : Date.parse(v || "")) || 0;
  }
  async function boot() {
    ground.hidden = true; fit();
    try { st = await ST.get(); } catch { /* dùng mặc định */ }
    level = ST.levelOf(st.xp);
    if (storage && storage.local) {
      try {
        const data = await storage.local.get(["eds_run", "eds_settings"]);
        if (!changedRun) activeRun = !!(data.eds_run && data.eds_run.active);
        if (!changedTime) setDeadline(data.eds_settings);
      } catch { return; } // Không đọc được trạng thái đăng ký thì không vẽ gì.
    }
    firstRead = true;
    season = document.body.dataset.season || season;
    refresh();
    if ((st.seen.lvl || 0) < level) setTimeout(() => { if (shown && !card && !dialog.open) showCard(level); }, 1200);
  }
  void boot();
})();
