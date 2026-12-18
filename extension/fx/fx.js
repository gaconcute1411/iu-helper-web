"use strict";
// IU Helper 3.2 – hiệu ứng mùa bằng canvas: tuyết rơi, bãi biển, Tết, Trung thu, Halloween…
// API (CONTRACT.md): globalThis.IUFx.mount(host, {season, mode:"popup"|"page", density, zIndex}) → ctl
//   ctl = {setSeason, setDark, setDensity, pause, resume, destroy, burst(kind, x, y)}
// Không gửi mạng, không nhận chuột/phím (pointer-events:none), ≤30 khung/giây,
// dừng khi tab ẩn, khi đang đăng ký môn (eds_run.active) và sát giờ mở cổng.
// Mọi hình vẽ là hình học tự vẽ (không dùng nhân vật có bản quyền).
(() => {
  const prior = globalThis.IUFx;
  if (prior && prior.version && prior.version !== "stub") return;
  const doc = globalThis.document;
  if (!doc) return;

  const TAU = Math.PI * 2;
  const R = Math.random;
  const rnd = (a, b) => a + R() * (b - a);
  const pick = list => list[(R() * list.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SEASONS = Object.freeze(["christmas", "winter", "tet", "newyear", "spring", "summer", "moon", "halloween", "autumn"]);
  const norm = name => (SEASONS.includes(name) ? name : "none");
  const SNOWY = new Set(["christmas", "winter"]);
  function seeded(seed) {
    let s = seed | 0;
    return () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function canvasEl(w, h) {
    const c = doc.createElement("canvas");
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // ───────────────────────── Ảnh nhỏ vẽ sẵn (drawImage cho nhẹ) ─────────────────────────
  const cache = new Map();
  function sprite(key, px, paint) {
    let c = cache.get(key);
    if (!c) {
      c = canvasEl(px, px);
      const g = c.getContext("2d");
      paint(g, px);
      cache.set(key, c);
    }
    return c;
  }
  const flakeDot = dark => sprite("fd" + dark, 32, (g, p) => {
    const r = p / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    if (dark) {
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.45, "rgba(240,248,255,.85)");
      gr.addColorStop(1, "rgba(200,225,255,0)");
    } else {
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.38, "rgba(246,250,255,.97)");
      gr.addColorStop(0.6, "rgba(112,156,210,.85)"); gr.addColorStop(1, "rgba(112,156,210,0)");
    }
    g.fillStyle = gr; g.fillRect(0, 0, p, p);
  });
  const flakeStar = dark => sprite("fs" + dark, 48, (g, p) => {
    const c = p / 2;
    g.translate(c, c); g.lineCap = "round";
    const arms = (w, col) => {
      g.strokeStyle = col; g.lineWidth = w;
      for (let i = 0; i < 6; i++) {
        g.save(); g.rotate(i * TAU / 6); g.beginPath();
        g.moveTo(0, 0); g.lineTo(0, -c * 0.86);
        g.moveTo(0, -c * 0.5); g.lineTo(-c * 0.24, -c * 0.7); g.moveTo(0, -c * 0.5); g.lineTo(c * 0.24, -c * 0.7);
        g.moveTo(0, -c * 0.26); g.lineTo(-c * 0.15, -c * 0.38); g.moveTo(0, -c * 0.26); g.lineTo(c * 0.15, -c * 0.38);
        g.stroke(); g.restore();
      }
    };
    arms(p * (dark ? 0.12 : 0.13), dark ? "rgba(190,220,255,.35)" : "rgba(106,150,204,.85)");
    arms(p * 0.06, "#ffffff");
  });
  const blossom = kind => sprite("bl" + kind, 48, (g, p) => {
    const c = p / 2, mai = kind === "mai";
    const pet = mai ? ["#fff27a", "#ffcb1f", "#e99a00"] : ["#ffe2ec", "#ffa3c4", "#e86593"];
    g.translate(c, c);
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate(i * TAU / 5);
      const gr = g.createRadialGradient(0, -c * 0.3, 1, 0, -c * 0.45, c * 0.52);
      gr.addColorStop(0, pet[0]); gr.addColorStop(0.65, pet[1]); gr.addColorStop(1, pet[2]);
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, -c * 0.46, c * 0.34, c * 0.45, 0, 0, TAU); g.fill();
      g.restore();
    }
    g.strokeStyle = mai ? "#c2410c" : "#b4235a"; g.lineWidth = p * 0.03; g.fillStyle = g.strokeStyle;
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9, x = Math.cos(a) * c * 0.34, y = Math.sin(a) * c * 0.34;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.stroke();
      g.beginPath(); g.arc(x, y, p * 0.03, 0, TAU); g.fill();
    }
    g.fillStyle = mai ? "#f59e0b" : "#e0457b"; g.beginPath(); g.arc(0, 0, c * 0.17, 0, TAU); g.fill();
  });
  const petal = col => sprite("pt" + col, 32, (g, p) => {
    g.translate(p / 2, p / 2);
    g.fillStyle = col; g.beginPath(); g.moveTo(0, -p * 0.44);
    g.bezierCurveTo(p * 0.34, -p * 0.22, p * 0.26, p * 0.32, 0, p * 0.44);
    g.bezierCurveTo(-p * 0.26, p * 0.32, -p * 0.34, -p * 0.22, 0, -p * 0.44); g.fill();
    g.strokeStyle = shade(col, -0.25); g.lineWidth = p * 0.035; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = p * 0.05;
    g.beginPath(); g.moveTo(0, -p * 0.3); g.lineTo(0, p * 0.3); g.stroke();
  });
  function maplePath(g, s) {
    g.beginPath();
    for (let i = 0; i <= 90; i++) {
      const th = i / 90 * TAU;
      const lobe = Math.pow(0.5 + 0.5 * Math.cos(5 * th), 2.2), serr = Math.pow(0.5 + 0.5 * Math.cos(15 * th), 5);
      let r = 0.42 + 0.5 * lobe + 0.07 * serr;
      if (Math.abs(th - Math.PI) < 0.32) r *= 0.55; // khuyết chỗ cuống
      const x = Math.sin(th) * r * s, y = -Math.cos(th) * r * s;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
  }
  const leaf = (col, kind) => sprite("lf" + col + kind, 40, (g, p) => {
    const c = p / 2;
    g.translate(c, c);
    const gr = g.createLinearGradient(-c, -c, c, c);
    gr.addColorStop(0, col); gr.addColorStop(1, shade(col, -0.18));
    g.fillStyle = gr;
    if (kind === "maple") { maplePath(g, c * 0.92); g.fill(); }
    else {
      g.beginPath(); g.moveTo(0, -c * 0.9);
      g.bezierCurveTo(c * 0.62, -c * 0.5, c * 0.5, c * 0.5, 0, c * 0.72);
      g.bezierCurveTo(-c * 0.5, c * 0.5, -c * 0.62, -c * 0.5, 0, -c * 0.9); g.fill();
    }
    g.strokeStyle = shade(col, -0.32); g.lineWidth = p * 0.035; g.lineCap = "round";
    g.beginPath(); g.moveTo(0, c * 0.95); g.lineTo(0, -c * 0.55);
    if (kind === "maple") {
      for (const a of [-1.15, 1.15, -2.3, 2.3]) { g.moveTo(0, c * 0.1); g.lineTo(Math.sin(a) * c * 0.6, -Math.cos(a) * c * 0.6); }
    } else {
      for (const y of [-0.3, 0, 0.3]) { g.moveTo(0, y * c); g.lineTo(c * 0.32, (y - 0.22) * c); g.moveTo(0, y * c); g.lineTo(-c * 0.32, (y - 0.22) * c); }
    }
    g.stroke();
  });
  const glow = col => sprite("gl" + col, 32, (g, p) => {
    const r = p / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, col); gr.addColorStop(0.25, withAlpha(col, 0.55)); gr.addColorStop(1, withAlpha(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, p, p);
  });
  const heart = col => sprite("ht" + col, 32, (g, p) => {
    g.translate(p / 2, p / 2 + p * 0.04);
    const s = p * 0.42;
    g.beginPath(); g.moveTo(0, s * 0.85);
    g.bezierCurveTo(-s * 1.25, 0, -s * 0.75, -s * 1.05, 0, -s * 0.4);
    g.bezierCurveTo(s * 0.75, -s * 1.05, s * 1.25, 0, 0, s * 0.85);
    const gr = g.createLinearGradient(0, -s, 0, s); gr.addColorStop(0, shade(col, 0.25)); gr.addColorStop(1, col);
    g.fillStyle = gr; g.fill();
    g.fillStyle = "rgba(255,255,255,.65)"; g.beginPath(); g.ellipse(-s * 0.42, -s * 0.4, s * 0.16, s * 0.24, -0.6, 0, TAU); g.fill();
  });
  const coin = () => sprite("coin", 40, (g, p) => {
    const c = p / 2;
    g.translate(c, c);
    let gr = g.createLinearGradient(-c, -c, c, c);
    gr.addColorStop(0, "#fff1a8"); gr.addColorStop(0.5, "#ffc928"); gr.addColorStop(1, "#d88a06");
    g.fillStyle = "#b86e00"; g.beginPath(); g.arc(0, 0, c * 0.92, 0, TAU); g.fill();
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, c * 0.8, 0, TAU); g.fill();
    g.strokeStyle = "#e09a12"; g.lineWidth = p * 0.05; g.beginPath(); g.arc(0, 0, c * 0.58, 0, TAU); g.stroke();
    g.fillStyle = "#c97c00"; starPath(g, 0, 0, c * 0.4, c * 0.17, -Math.PI / 2); g.fill();
    g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(-c * 0.35, -c * 0.38, c * 0.14, c * 0.24, 0.7, 0, TAU); g.fill();
  });
  const starLantern = col => sprite("sl" + col, 64, (g, p) => {
    const c = p / 2;
    g.translate(c, c * 0.92);
    const gl = g.createRadialGradient(0, 0, 0, 0, 0, c * 0.95);
    gl.addColorStop(0, "rgba(255,206,110,.5)"); gl.addColorStop(1, "rgba(255,170,60,0)");
    g.fillStyle = gl; g.fillRect(-c, -c, p, p);
    const gr = g.createRadialGradient(0, 0, 1, 0, 0, c * 0.6);
    gr.addColorStop(0, "#fff2b0"); gr.addColorStop(0.35, col); gr.addColorStop(1, shade(col, -0.25));
    g.fillStyle = gr; starPath(g, 0, 0, c * 0.6, c * 0.27, -Math.PI / 2); g.fill();
    g.strokeStyle = "#ffd34d"; g.lineWidth = p * 0.03; g.stroke();
    g.strokeStyle = "rgba(255,220,120,.8)"; g.lineWidth = p * 0.018; g.beginPath();
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; g.moveTo(0, 0); g.lineTo(Math.cos(a) * c * 0.55, Math.sin(a) * c * 0.55); }
    g.stroke();
    g.strokeStyle = "#ffcf3f"; g.lineWidth = p * 0.025; g.beginPath();
    for (const dx of [-0.06, 0, 0.06]) { g.moveTo(dx * p, c * 0.46); g.lineTo(dx * p * 1.6, c * 0.95); }
    g.stroke();
  });
  const bubble = dark => sprite("bb" + dark, 40, (g, p) => {
    const c = p / 2, r = c * 0.9;
    const fill = g.createRadialGradient(c, c, r * 0.6, c, c, r);
    fill.addColorStop(0, "rgba(255,255,255,0)"); fill.addColorStop(1, dark ? "rgba(190,230,255,.35)" : "rgba(120,190,235,.3)");
    g.fillStyle = fill; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
    const rim = g.createLinearGradient(0, 0, p, p);
    for (const [k, col] of [[0, "#9be7ff"], [0.35, "#c9a7ff"], [0.65, "#ffb3d9"], [1, "#a7ffd9"]]) rim.addColorStop(k, col);
    g.strokeStyle = rim; g.lineWidth = p * 0.05; g.globalAlpha = dark ? 0.8 : 0.95; g.beginPath(); g.arc(c, c, r - p * 0.03, 0, TAU); g.stroke();
    g.globalAlpha = 1; g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.ellipse(c - r * 0.38, c - r * 0.4, r * 0.18, r * 0.1, -0.7, 0, TAU); g.fill();
  });
  const cloudSprite = dark => sprite("cl" + dark, 96, (g, p) => {
    const puffs = [[0.3, 0.6, 0.2], [0.48, 0.48, 0.26], [0.67, 0.56, 0.2], [0.82, 0.66, 0.13], [0.17, 0.7, 0.13], [0.5, 0.68, 0.2]];
    const bottom = dark ? "rgba(52,74,110,.9)" : "#c3d6ec", top = dark ? "rgba(92,116,156,.9)" : "#ffffff";
    const gr = g.createLinearGradient(0, p * 0.25, 0, p * 0.85);
    gr.addColorStop(0, top); gr.addColorStop(1, bottom);
    g.fillStyle = gr; g.beginPath();
    for (const [x, y, r] of puffs) { g.moveTo(x * p + r * p, y * p); g.arc(x * p, y * p, r * p, 0, TAU); }
    g.fill();
  });

  // ───────────────────────── Màu & hình học dùng chung ─────────────────────────
  function hexRgb(hex) {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, f) {
    const [r, g, b] = hexRgb(hex), t = f < 0 ? 0 : 255, k = Math.abs(f);
    const mix = v => Math.round(v + (t - v) * k).toString(16).padStart(2, "0");
    return "#" + mix(r) + mix(g) + mix(b);
  }
  function withAlpha(col, a) {
    if (col.startsWith("#")) { const [r, g, b] = hexRgb(col); return `rgba(${r},${g},${b},${a})`; }
    return col.replace(/rgba?\(([^)]+)\)/, (m, inner) => { const p = inner.split(","); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; });
  }
  function starPath(g, x, y, r1, r2, rot) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? r2 : r1, a = rot + i * Math.PI / 5;
      if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.closePath();
  }
  function vgrad(g, x, y0, w, y1, stops) {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c));
    g.fillStyle = gr; g.fillRect(x, y0, w, y1 - y0);
  }
  // Dãy đồi/núi: sóng sin chồng nhau, cố định theo seed.
  function ridgePath(g, W, base, amp, seed, waves = [1.3, 3.1, 7.3], step = 3, bottom = 48) {
    const rr = seeded(seed), ph = [rr() * TAU, rr() * TAU, rr() * TAU];
    g.beginPath(); g.moveTo(-2, bottom);
    for (let x = -2; x <= W + step; x += step) {
      const u = x / 120;
      const y = base - amp * (0.55 * Math.sin(u * waves[0] + ph[0]) + 0.3 * Math.sin(u * waves[1] + ph[1]) + 0.15 * Math.sin(u * waves[2] + ph[2]));
      g.lineTo(x, y);
    }
    g.lineTo(W + step, bottom); g.closePath();
  }
  function ridge(g, W, base, amp, seed, color, waves, step) {
    ridgePath(g, W, base, amp, seed, waves, step); g.fillStyle = color; g.fill();
  }
  // Dãy núi có đỉnh rõ + mũ tuyết (Sa Pa): tam giác chồng nhau, thấp vẽ trước, cao vẽ sau.
  function mountains(g, W, base, hMin, hMax, wMin, wMax, seed, col, capCol) {
    const rr = seeded(seed), peaks = [];
    for (let x = -rr() * wMax * 0.5; x < W + wMax * 0.5;) {
      const w = wMin + rr() * (wMax - wMin);
      peaks.push({ x: x + w / 2, w, h: hMin + rr() * (hMax - hMin), k: rr() });
      x += w * (0.45 + rr() * 0.25);
    }
    peaks.sort((a, b) => a.h - b.h);
    const shadow = shade(col, -0.12);
    for (const p of peaks) {
      const l = p.x - p.w / 2, r = p.x + p.w / 2, ax = p.x + (p.k - 0.5) * p.w * 0.25, ay = base - p.h;
      g.fillStyle = col; g.beginPath(); g.moveTo(l, base + 1); g.lineTo(ax, ay); g.lineTo(r, base + 1); g.closePath(); g.fill();
      g.fillStyle = shadow; g.beginPath(); g.moveTo(ax, ay); g.lineTo(r, base + 1); g.lineTo(ax + (r - ax) * 0.35, base + 1); g.closePath(); g.fill();
      if (capCol && p.h > hMin + (hMax - hMin) * 0.25) {
        const f = 0.36, cy = ay + p.h * f, lx = ax + (l - ax) * f, rx = ax + (r - ax) * f, n = 5;
        g.fillStyle = capCol; g.beginPath(); g.moveTo(ax, ay - 0.2); g.lineTo(rx, cy);
        for (let i = n - 1; i > 0; i--) { const x = lx + (rx - lx) * i / n; g.lineTo(x, cy + (i % 2 ? -1.1 : 0.9)); }
        g.lineTo(lx, cy); g.closePath(); g.fill();
      }
    }
  }
  function disc(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  function ell(g, x, y, rx, ry, col, rot = 0) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); }
  function line(g, x1, y1, x2, y2, col, w) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  function flower5(g, x, y, r, col, mid) {
    g.fillStyle = col;
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.52, 0, TAU); g.fill(); }
    disc(g, x, y, r * 0.34, mid);
  }
  // Cây có cành (mai, đào, mận, cây khô): cành đệ quy, gọi tip(x,y) ở đầu cành.
  function branchTree(g, x, y, len, ang, depth, rr, col, width, tip) {
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    g.strokeStyle = col; g.lineWidth = width; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(ang + 0.4) * len * 0.5, y + Math.sin(ang + 0.4) * len * 0.5, x2, y2); g.stroke();
    if (depth <= 0) { if (tip) tip(x2, y2); return; }
    const n = depth > 2 ? 2 : 2 + (rr() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = ang + (i - (n - 1) / 2) * rnd2(rr, 0.45, 0.8) + rnd2(rr, -0.15, 0.15);
      branchTree(g, x2, y2, len * rnd2(rr, 0.62, 0.8), a, depth - 1, rr, col, Math.max(0.5, width * 0.66), tip);
    }
    if (tip && depth <= 2) tip(x2, y2);
  }
  function rnd2(rr, a, b) { return a + rr() * (b - a); }
  function pine(g, x, yb, h, leafCol, trunkCol, snowCol) {
    g.fillStyle = trunkCol; g.fillRect(x - h * 0.05, yb - h * 0.2, h * 0.1, h * 0.2);
    for (let i = 0; i < 3; i++) {
      const by = yb - h * 0.14 - i * h * 0.25, w = h * (0.4 - i * 0.09), top = by - h * 0.4;
      g.fillStyle = leafCol; g.beginPath(); g.moveTo(x, top); g.lineTo(x + w, by); g.lineTo(x - w, by); g.closePath(); g.fill();
      g.fillStyle = shade(leafCol, -0.2); g.beginPath(); g.moveTo(x, top); g.lineTo(x + w, by); g.lineTo(x + w * 0.2, by); g.closePath(); g.fill();
      if (snowCol) {
        g.fillStyle = snowCol; g.beginPath(); g.moveTo(x, top - 0.3);
        g.lineTo(x + w * 0.34, top + (by - top) * 0.36); g.quadraticCurveTo(x + w * 0.1, top + (by - top) * 0.48, x, top + (by - top) * 0.36);
        g.quadraticCurveTo(x - w * 0.12, top + (by - top) * 0.48, x - w * 0.34, top + (by - top) * 0.36); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(x - w, by);
        for (let k = 0; k <= 6; k++) { const px = x - w + (2 * w * k) / 6; g.lineTo(px, by - (k % 2 ? 1.4 : 0.4)); }
        g.lineTo(x + w, by + 0.8); g.lineTo(x - w, by + 0.8); g.closePath(); g.fill();
      }
    }
  }
  function lanternRound(g, x, y, s, col, lit, dark) {
    // Đèn lồng tròn: dây, chóp vàng, thân đỏ có sọc, tua.
    if (lit && dark) { const gw = glow("rgba(255,170,80,1)"); g.globalAlpha *= 0.5; g.drawImage(gw, x - s * 2.2, y - s * 1.6, s * 4.4, s * 4.4); g.globalAlpha /= 0.5; }
    const gr = g.createRadialGradient(x - s * 0.25, y + s * 0.1, s * 0.1, x, y + s * 0.5, s * 1.1);
    gr.addColorStop(0, shade(col, 0.35)); gr.addColorStop(0.6, col); gr.addColorStop(1, shade(col, -0.3));
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y + s * 0.55, s * 0.62, s * 0.55, 0, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,214,90,.75)"; g.lineWidth = s * 0.07;
    for (const k of [-0.32, 0, 0.32]) { g.beginPath(); g.ellipse(x, y + s * 0.55, s * Math.abs(k) * 1.6 + 0.01, s * 0.55, 0, 0, TAU); g.stroke(); }
    g.fillStyle = "#e9b530"; g.fillRect(x - s * 0.28, y - s * 0.06, s * 0.56, s * 0.12); g.fillRect(x - s * 0.24, y + s * 1.04, s * 0.48, s * 0.12);
    g.strokeStyle = "#e9b530"; g.lineWidth = s * 0.08; g.beginPath();
    for (const dx of [-0.12, 0, 0.12]) { g.moveTo(x + dx * s, y + s * 1.14); g.lineTo(x + dx * s * 1.4, y + s * 1.62); }
    g.stroke();
  }

  // ───────────────────────── Dải cảnh chân popup (mỗi mùa) ─────────────────────────
  // Hệ toạ độ logic cao 48, rộng W (W = rộng thật / (cao thật/48)).
  // back/front: vẽ một lần (ảnh tĩnh); mid/top: vẽ mỗi khung. s = trạng thái riêng của cảnh.
  const GROUND = 41;
  const Scenes = {};

  // ── Mùa hè: bãi biển, sóng, bọt, dừa, dù, thúng chai, hòn đảo kiểu Hạ Long ──
  Scenes.summer = {
    init(s, W) {
      const rr = seeded(7);
      s.dash = Array.from({ length: Math.ceil(W / 12) }, () => ({ row: (rr() * 5) | 0, x: rr() * W, len: 4 + rr() * 9, ph: rr() * TAU, sp: 2 + rr() * 4 }));
      s.glints = [];
      s.fish = { t: -1, next: 5 + R() * 6, x: 0 };
    },
    back(g, W, d) {
      vgrad(g, 0, 0, W, 20, d ? ["#0e1e33", "#1d3d63"] : ["#eaf7fd", "#bfe7f8"]);
      // Hòn đá vôi ngoài khơi
      const kc = d ? "#284b70" : "#9cc8d9";
      for (const [fx, w, h] of [[0.5, 9, 7], [0.54, 7, 11], [0.585, 10, 8], [0.63, 6, 5]]) {
        const x = W * fx;
        g.fillStyle = kc; g.beginPath(); g.moveTo(x - w / 2, 20);
        g.bezierCurveTo(x - w * 0.7, 20 - h * 0.7, x - w * 0.35, 20 - h * 1.15, x, 20 - h);
        g.bezierCurveTo(x + w * 0.4, 20 - h * 1.1, x + w * 0.7, 20 - h * 0.6, x + w / 2, 20); g.fill();
      }
      vgrad(g, 0, 20, W, 37, d ? ["#1f4d78", "#173f66", "#12355a"] : ["#8cd8f0", "#4cb8e3", "#2f9fd8"]);
      g.fillStyle = d ? "rgba(150,200,255,.25)" : "rgba(255,255,255,.75)"; g.fillRect(0, 20, W, 0.7);
      vgrad(g, 0, 33, W, 48, d ? ["#6b604e", "#564c3e"] : ["#f8e3b0", "#efcf8e"]);
      const rr = seeded(11);
      for (let i = 0; i < W * 0.5; i++) {
        g.fillStyle = rr() < 0.5 ? (d ? "rgba(255,240,210,.12)" : "rgba(255,255,255,.55)") : (d ? "rgba(0,0,0,.18)" : "rgba(196,150,80,.35)");
        g.fillRect(rr() * W, 36 + rr() * 12, 0.8, 0.8);
      }
    },
    mid(g, W, t, d, s) {
      // vệt sóng lấp lánh
      g.fillStyle = d ? "rgba(150,200,255,.28)" : "rgba(255,255,255,.6)";
      for (const k of s.dash) {
        const y = 22 + k.row * 2.6, x = (k.x + t * k.sp * (k.row + 1) * 0.6) % (W + 20) - 10;
        const a = 0.5 + 0.5 * Math.sin(t * 1.7 + k.ph);
        g.globalAlpha = a; g.fillRect(x, y, k.len * (0.7 + 0.4 * k.row / 4), 0.8);
      }
      g.globalAlpha = 1;
      if (d) { // ánh trăng trên mặt nước
        for (let i = 0; i < 7; i++) {
          const y = 21.5 + i * 1.9, w = 10 - i * 0.6 + Math.sin(t * 2.3 + i) * 3;
          g.fillStyle = `rgba(255,240,200,${0.42 - i * 0.04})`; g.fillRect(W - 48 - w / 2 + Math.sin(t + i) * 1.5, y, w, 0.8);
        }
      }
      // lấp lánh ngẫu nhiên
      if (R() < 0.18 * s.dt * 30 && s.glints.length < 7) s.glints.push({ x: R() * W, y: 21 + R() * 12, t: 0 });
      for (let i = s.glints.length - 1; i >= 0; i--) {
        const k = s.glints[i]; k.t += s.dt;
        if (k.t > 0.7) { s.glints.splice(i, 1); continue; }
        const a = Math.sin(k.t / 0.7 * Math.PI), r = 1.6 * a;
        g.fillStyle = d ? `rgba(170,240,255,${a})` : `rgba(255,255,255,${a})`;
        g.fillRect(k.x - r, k.y - 0.3, r * 2, 0.6); g.fillRect(k.x - 0.3, k.y - r, 0.6, r * 2);
      }
      // Thúng chai bập bềnh, ông lão đội nón lá
      const bx = W * 0.68, by = 27.5 + Math.sin(t * 1.5) * 0.7, tilt = Math.sin(t * 1.1) * 0.07;
      g.save(); g.translate(bx, by); g.rotate(tilt);
      g.strokeStyle = d ? "rgba(160,200,255,.3)" : "rgba(255,255,255,.7)"; g.lineWidth = 0.6;
      g.beginPath(); g.ellipse(0, 2.6, 9 + Math.sin(t * 2) * 0.8, 1.4, 0, 0, TAU); g.stroke();
      if (d) { g.globalAlpha = 0.85; g.drawImage(glow("rgba(255,190,90,1)"), 1, -12, 12, 12); g.globalAlpha = 1; }
      g.fillStyle = d ? "#4a3a2c" : "#3f4f5f"; g.fillRect(-1.2, -5.5, 2.6, 4.5); // người
      g.fillStyle = d ? "#cdbb8c" : "#f2dfa6"; g.beginPath(); g.moveTo(-4, -5); g.lineTo(0.2, -9); g.lineTo(4.4, -5); g.closePath(); g.fill(); // nón lá
      line(g, 2, -3.5, 7, 1.5, d ? "#7a6248" : "#8a6a44", 0.6); // mái chèo
      if (d) disc(g, 7, -6, 0.9, "#ffd27a");
      g.fillStyle = d ? "#5c4630" : "#8b5a2b"; g.beginPath(); g.ellipse(0, -0.5, 6.2, 3, 0, 0, Math.PI); g.fill();
      g.fillStyle = d ? "#7a5c3e" : "#b07a44"; g.fillRect(-6.2, -1.3, 12.4, 1.2);
      g.strokeStyle = d ? "rgba(0,0,0,.3)" : "rgba(90,50,20,.45)"; g.lineWidth = 0.4;
      for (let i = -4; i <= 4; i += 2) { g.beginPath(); g.moveTo(i, -0.2); g.lineTo(i * 0.8, 2.2); g.stroke(); }
      g.restore();
      // Cá nhảy lên khỏi mặt nước thỉnh thoảng
      const f = s.fish; f.next -= s.dt;
      if (f.t < 0 && f.next <= 0) { f.t = 0; f.x = W * (0.25 + R() * 0.3); f.dir = R() < 0.5 ? -1 : 1; }
      if (f.t >= 0) {
        f.t += s.dt;
        const u = f.t / 1.1;
        if (u > 1.35) { f.t = -1; f.next = 7 + R() * 9; }
        else {
          if (u <= 1) {
            const fx = f.x + f.dir * u * 14, fy = 27 - Math.sin(u * Math.PI) * 9, a = Math.atan2(-Math.cos(u * Math.PI) * 9 * Math.PI, f.dir * 14);
            g.save(); g.translate(fx, fy); g.rotate(f.dir > 0 ? -a : Math.PI + a); g.scale(1, f.dir > 0 ? 1 : -1);
            ell(g, 0, 0, 3, 1.3, d ? "#a9c7e8" : "#6f9fc8");
            g.fillStyle = d ? "#a9c7e8" : "#6f9fc8"; g.beginPath(); g.moveTo(-2.4, 0); g.lineTo(-4.6, -1.6); g.lineTo(-4.6, 1.6); g.closePath(); g.fill();
            disc(g, 1.8, -0.3, 0.35, "#123"); g.restore();
          }
          for (const [ox, oo] of [[0, 0], [14, 0.55]]) {
            const age = u - oo;
            if (age > 0 && age < 0.8) {
              g.strokeStyle = d ? `rgba(180,220,255,${0.6 - age * 0.7})` : `rgba(255,255,255,${0.9 - age})`; g.lineWidth = 0.6;
              g.beginPath(); g.ellipse(f.x + f.dir * ox, 27.5, 1 + age * 6, 0.5 + age * 1.5, 0, 0, TAU); g.stroke();
            }
          }
        }
      }
      // Mép sóng vỗ bờ: nước tràn lên rồi rút, để lại cát ướt và bọt
      const wash = Math.sin(t * 0.75) * 1.5, edge = x => 34.6 + wash + 1.3 * Math.sin(x * 0.045 + t * 1.1) + 0.7 * Math.sin(x * 0.12 - t * 1.6);
      g.fillStyle = d ? "rgba(40,30,20,.35)" : "rgba(170,125,60,.28)";
      g.beginPath(); g.moveTo(0, 33);
      for (let x = 0; x <= W + 6; x += 6) g.lineTo(x, edge(x) + 2.2 + Math.max(0, -wash) * 0.9);
      g.lineTo(W + 6, 33); g.closePath(); g.fill();
      g.fillStyle = d ? "#163b60" : "#3aa9dc";
      g.beginPath(); g.moveTo(0, 32);
      for (let x = 0; x <= W + 6; x += 6) g.lineTo(x, edge(x));
      g.lineTo(W + 6, 32); g.closePath(); g.fill();
      g.strokeStyle = d ? "rgba(215,235,255,.75)" : "rgba(255,255,255,.95)"; g.lineWidth = 1.3; g.lineJoin = "round";
      g.beginPath();
      for (let x = 0; x <= W + 6; x += 6) { if (x) g.lineTo(x, edge(x)); else g.moveTo(x, edge(x)); }
      g.stroke();
      g.strokeStyle = d ? "rgba(215,235,255,.35)" : "rgba(255,255,255,.6)"; g.lineWidth = 0.8;
      g.beginPath();
      const crest = x => 31.2 + Math.sin(t * 0.75 - 1.2) * 1.2 + 0.9 * Math.sin(x * 0.06 - t * 1.3);
      for (let x = 0; x <= W + 6; x += 6) { if (x) g.lineTo(x, crest(x)); else g.moveTo(x, crest(x)); }
      g.stroke();
      g.fillStyle = d ? "rgba(200,240,255,.7)" : "rgba(255,255,255,.95)";
      const chunk = Math.floor(t * 3);
      for (let x = 3; x < W; x += 7) {
        const rr = ((x * 9301 + chunk * 49297) % 233280) / 233280;
        if (rr < 0.55) { g.beginPath(); g.arc(x + rr * 4, edge(x) + 0.6 + rr * 1.2, 0.45 + rr * 0.5, 0, TAU); g.fill(); }
      }
      if (d) { // sinh vật phát quang ở mép sóng
        for (let x = 5; x < W; x += 23) {
          const a = 0.5 + 0.5 * Math.sin(t * 3 + x);
          g.fillStyle = `rgba(110,240,255,${a * 0.7})`; g.fillRect(x, edge(x) - 0.4, 1, 0.8);
        }
      }
    },
    front(g, W, d) {
      // Lâu đài cát
      const cx = W - 98, sand = d ? "#7d6e55" : "#e3bd76", sandD = d ? "#5f533f" : "#c99d52";
      g.fillStyle = sand; g.fillRect(cx - 7, 38, 14, 6); g.fillRect(cx - 8, 35, 4, 4); g.fillRect(cx + 4, 35, 4, 4); g.fillRect(cx - 2.5, 33, 5, 6);
      g.fillStyle = sandD; for (const x of [cx - 8, cx - 6, cx + 4, cx + 6.5, cx - 2.5, cx + 1.5]) g.fillRect(x, x === cx - 2.5 || x === cx + 1.5 ? 32 : 34, 1.2, 1.2);
      g.fillStyle = sandD; g.fillRect(cx - 1.2, 40.5, 2.4, 3.5);
      line(g, cx, 33, cx, 28, d ? "#6b5b4a" : "#7a5a3a", 0.5);
      // Sao biển, vỏ ốc
      g.fillStyle = d ? "#a5603e" : "#ff8c5a"; starPath(g, W * 0.42, 44, 2.2, 0.9, -0.3); g.fill();
      g.fillStyle = d ? "#b6a2a0" : "#ffd3c4"; g.beginPath(); g.moveTo(W * 0.5, 46.5); g.arc(W * 0.5, 46.5, 1.8, Math.PI, 0); g.closePath(); g.fill();
      g.strokeStyle = d ? "#8d7a78" : "#e8a493"; g.lineWidth = 0.35;
      for (const a of [-0.7, 0, 0.7]) { g.beginPath(); g.moveTo(W * 0.5, 46.5); g.lineTo(W * 0.5 + Math.sin(a) * 1.7, 46.5 - Math.cos(a) * 1.7); g.stroke(); }
      // Khăn tắm và dù
      const ux = W - 40;
      g.save(); g.translate(ux - 6, 43.5); g.transform(1, 0, -0.6, 1, 0, 0);
      for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? (d ? "#8aa0b8" : "#ffffff") : (d ? "#3d5f86" : "#3b82f6"); g.fillRect(i * 2.4 - 7, -2, 2.4, 4); }
      g.restore();
      line(g, ux + 4, 46, ux, 13, d ? "#9a948a" : "#f5f5f5", 1);
      line(g, ux + 4, 46, ux, 13, d ? "rgba(0,0,0,.25)" : "rgba(0,0,0,.15)", 0.3);
      g.save(); g.translate(ux, 14); g.rotate(-0.16);
      const segs = 6, rx = 17, ry = 8;
      for (let i = 0; i < segs; i++) {
        const a0 = Math.PI + (i / segs) * Math.PI, a1 = Math.PI + ((i + 1) / segs) * Math.PI;
        g.fillStyle = i % 2 ? (d ? "#c8bfb3" : "#fff7ec") : (d ? "#9c3b45" : "#ef4444");
        g.beginPath(); g.moveTo(0, 0); g.ellipse(0, 0, rx, ry, 0, a0, a1); g.closePath(); g.fill();
      }
      g.fillStyle = d ? "#7a2e37" : "#c92a2a";
      for (let i = 0; i < segs; i++) { const xa = -rx + (i + 0.5) * (2 * rx / segs); g.beginPath(); g.arc(xa, 0, rx / segs, 0, Math.PI); g.fill(); }
      disc(g, 0, -ry, 0.9, d ? "#c8bfb3" : "#fff");
      g.restore();
      // Bóng biển
      const bx = W - 70, byy = 43;
      disc(g, bx, byy, 3.4, d ? "#c9c3bb" : "#ffffff");
      g.fillStyle = d ? "#9c3b45" : "#ef4444"; g.beginPath(); g.moveTo(bx, byy); g.arc(bx, byy, 3.4, -2.2, -1.1); g.closePath(); g.fill();
      g.fillStyle = d ? "#3d5f86" : "#3b82f6"; g.beginPath(); g.moveTo(bx, byy); g.arc(bx, byy, 3.4, 0, 1.1); g.closePath(); g.fill();
      g.fillStyle = d ? "#a08a3c" : "#facc15"; g.beginPath(); g.moveTo(bx, byy); g.arc(bx, byy, 3.4, 2.1, 3.2); g.closePath(); g.fill();
      ell(g, bx, byy + 3.6, 3.2, 0.7, d ? "rgba(0,0,0,.25)" : "rgba(150,100,40,.22)");
      // Thân dừa cong, có đốt
      const trunk = d ? "#4e3d30" : "#a0703f", ring = d ? "#3a2d23" : "#7b5230";
      g.fillStyle = trunk; g.beginPath(); g.moveTo(25, 47); g.quadraticCurveTo(29, 25, 17, 7); g.lineTo(20, 7.5); g.quadraticCurveTo(33, 25, 30, 47); g.closePath(); g.fill();
      g.strokeStyle = ring; g.lineWidth = 0.6;
      for (let i = 1; i < 12; i++) {
        const u = i / 12, x = (1 - u) * (1 - u) * 27.5 + 2 * (1 - u) * u * 31 + u * u * 18.5, y = (1 - u) * (1 - u) * 47 + 2 * (1 - u) * u * 25 + u * u * 7.2;
        g.beginPath(); g.moveTo(x - 2.4 + u, y + 0.3); g.lineTo(x + 2.2 - u, y - 0.3); g.stroke();
      }
      ell(g, 30, 47.3, 7, 0.9, d ? "rgba(0,0,0,.25)" : "rgba(150,100,40,.25)");
    },
    top(g, W, t, d) {
      // Tàu lá dừa đung đưa + trái dừa
      const cx = 18.5, cy = 7.2, leafC = d ? "#24563e" : "#2f9e57", leafD = d ? "#1a4030" : "#1f7a43";
      const fronds = [[-2.75, 17], [-2.25, 15], [-1.75, 12], [-1.25, 13], [-0.7, 16], [-0.15, 18], [0.35, 15], [0.85, 12]];
      fronds.forEach(([a0, len], i) => {
        const a = a0 + Math.sin(t * 1.3 + i * 0.7) * 0.06 + Math.sin(t * 0.4) * 0.03;
        const ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len * 0.75 + len * 0.28;
        const mx = cx + Math.cos(a) * len * 0.5, my = cy + Math.sin(a) * len * 0.5 - 2.5;
        const nx = -Math.sin(a), ny = Math.cos(a);
        g.fillStyle = i % 2 ? leafC : leafD;
        g.beginPath(); g.moveTo(cx, cy);
        g.quadraticCurveTo(mx + nx * 2.6, my + ny * 2.6, ex, ey);
        g.quadraticCurveTo(mx - nx * 1.2, my - ny * 1.2 + 1.5, cx, cy); g.fill();
        g.strokeStyle = d ? "rgba(140,200,150,.25)" : "rgba(230,255,200,.45)"; g.lineWidth = 0.35;
        g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(mx, my + 0.5, ex, ey); g.stroke();
      });
      for (const [dx, dy] of [[-1.5, 1.5], [1, 2], [0, 0.5]]) disc(g, cx + dx, cy + dy, 1.5, d ? "#4a3b22" : "#7a5a1e");
      // Cờ nhỏ trên lâu đài cát
      const fx = W - 98, wav = Math.sin(t * 6) * 0.8;
      g.fillStyle = d ? "#b0464f" : "#ef4444"; g.beginPath(); g.moveTo(fx, 28); g.lineTo(fx + 4.5, 29 + wav * 0.5); g.lineTo(fx, 30.5); g.closePath(); g.fill();
    },
  };

  // ── Giáng sinh: nhà thờ Đức Bà xa xa, đồi tuyết, thông trang trí, người tuyết, dây đèn ──
  function snowGround(g, W, d) {
    vgrad(g, 0, GROUND - 1, W, 48, d ? ["#c4d4e6", "#a9bdd5"] : ["#ffffff", "#e3edf8"]);
  }
  function drift(g, W, s, d) {
    const h = s.drift, n = h.length;
    g.beginPath(); g.moveTo(-2, 48); g.lineTo(-2, GROUND - h[0]);
    for (let i = 0; i < n - 1; i++) { const x = i * 2, xm = x + 1, ym = GROUND - (h[i] + h[i + 1]) / 2; g.quadraticCurveTo(x, GROUND - h[i], xm, ym); }
    g.lineTo(W + 2, GROUND - h[n - 1]); g.lineTo(W + 2, 48); g.closePath();
    const gr = g.createLinearGradient(0, GROUND - 7, 0, 48);
    gr.addColorStop(0, d ? "#e4eefa" : "#ffffff"); gr.addColorStop(1, d ? "#a6bad3" : "#dfe9f6");
    g.fillStyle = gr; g.fill();
    g.strokeStyle = d ? "rgba(255,255,255,.55)" : "rgba(150,180,215,.55)"; g.lineWidth = 0.5; g.stroke();
  }
  function initDrift(s, W) {
    const n = Math.ceil(W / 2) + 2, rr = seeded(3);
    s.drift = new Float32Array(n); s.floor = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = 1.2 + 1.1 * Math.sin(i * 0.11 + 1) + 0.6 * Math.sin(i * 0.37) + rr() * 0.3;
      s.floor[i] = Math.max(0.4, v * 0.7); s.drift[i] = Math.max(0.6, v);
    }
    s.smooth = 0;
  }
  function settle(s, dt) {
    const h = s.drift, f = s.floor, n = h.length;
    for (let i = 0; i < n; i++) if (h[i] > f[i]) h[i] = Math.max(f[i], h[i] - dt * 0.035);
    s.smooth += dt;
    if (s.smooth > 0.4) {
      s.smooth = 0;
      for (let i = 1; i < n - 1; i++) h[i] = h[i] * 0.6 + (h[i - 1] + h[i + 1]) * 0.2;
    }
  }
  function church(g, cx, d) {
    const body = d ? "#4b3b55" : "#dcae9e", dark = d ? "#3a2e46" : "#c08f80", win = d ? "#ffcf6b" : "#ffe08a", snow = d ? "#c8d6e8" : "#ffffff";
    g.fillStyle = body;
    g.fillRect(cx - 6, 20, 12, 16);                    // gian giữa
    g.beginPath(); g.moveTo(cx - 6.5, 20); g.lineTo(cx, 15); g.lineTo(cx + 6.5, 20); g.closePath(); g.fill();
    for (const tx of [cx - 9.5, cx + 9.5]) {
      g.fillStyle = body; g.fillRect(tx - 3.6, 12, 7.2, 24);
      g.fillStyle = dark; g.beginPath(); g.moveTo(tx - 3.8, 12.2); g.lineTo(tx, 2.6); g.lineTo(tx + 3.8, 12.2); g.closePath(); g.fill();
      g.fillStyle = snow; g.beginPath(); g.moveTo(tx - 1.2, 6); g.lineTo(tx, 2.6); g.lineTo(tx + 1.2, 6); g.closePath(); g.fill();
      g.fillRect(tx - 3.9, 11.6, 7.8, 0.9);
      line(g, tx, 2.8, tx, 0.4, dark, 0.45); line(g, tx - 0.8, 1.2, tx + 0.8, 1.2, dark, 0.45);
      g.fillStyle = win; for (const wy of [15, 21, 27]) { g.fillRect(tx - 1.6, wy, 1.2, 2.4); g.fillRect(tx + 0.4, wy, 1.2, 2.4); }
    }
    g.fillStyle = snow; g.beginPath(); g.moveTo(cx - 6.8, 20.2); g.lineTo(cx, 14.6); g.lineTo(cx + 6.8, 20.2); g.lineTo(cx + 5.5, 20.4); g.lineTo(cx, 16); g.lineTo(cx - 5.5, 20.4); g.closePath(); g.fill();
    disc(g, cx, 22.5, 2, win); disc(g, cx, 22.5, 0.8, body);
    g.fillStyle = d ? "#2a2234" : "#9c6e62"; g.beginPath(); g.moveTo(cx - 2, 36); g.lineTo(cx - 2, 31); g.arc(cx, 31, 2, Math.PI, 0); g.lineTo(cx + 2, 36); g.fill();
    g.fillStyle = win; for (const wx of [cx - 4.5, cx + 3.3]) g.fillRect(wx, 27, 1.2, 2.6);
  }
  function snowman(g, x, d, hat) {
    const body = d ? "#e8f0fa" : "#ffffff", edge = d ? "rgba(120,150,190,.6)" : "rgba(130,165,205,.75)";
    for (const [y, r] of [[37.5, 5.2], [29.8, 3.9], [24, 2.9]]) {
      disc(g, x, y, r, body);
      g.strokeStyle = edge; g.lineWidth = 0.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    }
    disc(g, x - 1, 23.4, 0.45, "#1e293b"); disc(g, x + 1, 23.4, 0.45, "#1e293b");
    g.fillStyle = "#f97316"; g.beginPath(); g.moveTo(x, 24.2); g.lineTo(x + 3.2, 24.8); g.lineTo(x, 25.2); g.closePath(); g.fill();
    for (const y of [28.6, 30.6, 32.6]) disc(g, x, y, 0.45, "#1e293b");
    line(g, x - 3.6, 29.2, x - 7.5, 26.2, "#7a5236", 0.6); line(g, x + 3.6, 29.2, x + 7.5, 26.5, "#7a5236", 0.6);
    line(g, x - 6.6, 26.9, x - 7.6, 25.2, "#7a5236", 0.45);
    if (hat === "non") { // nón lá + khăn rằn – người tuyết Việt Nam
      g.fillStyle = d ? "#cdb98a" : "#f3dea3"; g.beginPath(); g.moveTo(x - 5.4, 21.9); g.lineTo(x, 17); g.lineTo(x + 5.4, 21.9); g.closePath(); g.fill();
      g.strokeStyle = d ? "#a8925f" : "#d9bd73"; g.lineWidth = 0.35;
      for (const k of [0.35, 0.65]) { g.beginPath(); g.moveTo(x - 5.4 * k, 21.9 - 4.9 * (1 - k)); g.lineTo(x + 5.4 * k, 21.9 - 4.9 * (1 - k)); g.stroke(); }
    } else {
      g.fillStyle = "#1f2937"; g.fillRect(x - 3.6, 21.2, 7.2, 1); g.fillRect(x - 2.3, 17, 4.6, 4.4);
      g.fillStyle = "#dc2626"; g.fillRect(x - 2.3, 20, 4.6, 0.9);
    }
  }
  function scarf(g, x, t, col, col2) {
    g.fillStyle = col; g.fillRect(x - 3.1, 26.4, 6.2, 1.5);
    const wav = Math.sin(t * 3) * 0.9;
    g.beginPath(); g.moveTo(x + 1.5, 27.4); g.lineTo(x + 3.2 + wav * 0.3, 31.5); g.lineTo(x + 4.6 + wav, 31); g.lineTo(x + 3, 27.2); g.closePath(); g.fill();
    if (col2) { g.fillStyle = col2; g.fillRect(x - 2, 26.4, 1, 1.5); g.fillRect(x + 0.5, 26.4, 1, 1.5); }
  }
  function fairyLights(g, W, t, d, still, y0 = 0.6, sag = 4.5, span = 56, bulbs = ["#ff4d6d", "#ffd23f", "#3ddc84", "#4dabff", "#ff8ad8"]) {
    const n = Math.ceil(W / span), cat = x => { const i = Math.floor(x / span), u = (x - i * span) / span; return y0 + sag * 4 * u * (1 - u); };
    g.strokeStyle = d ? "rgba(200,210,230,.55)" : "rgba(70,85,105,.55)"; g.lineWidth = 0.45;
    g.beginPath();
    for (let x = 0; x <= n * span; x += 2) { if (x) g.lineTo(x, cat(x)); else g.moveTo(x, cat(x)); }
    g.stroke();
    let k = 0;
    for (let x = 5; x < W; x += 9, k++) {
      const col = bulbs[k % bulbs.length], y = cat(x) + 0.6;
      const b = still ? 0.9 : 0.55 + 0.45 * Math.sin(t * 2.4 + k * 1.9) * Math.sin(t * 0.9 + k);
      g.globalAlpha = (d ? 0.95 : 0.55) * b;
      g.drawImage(glow(col), x - 5, y - 3, 10, 10);
      g.globalAlpha = 1;
      g.fillStyle = d ? "#9aa5b5" : "#4b5563"; g.fillRect(x - 0.6, y - 0.6, 1.2, 0.9);
      g.fillStyle = b > 0.5 ? shade(col, 0.25 * b) : shade(col, -0.25);
      g.beginPath(); g.ellipse(x, y + 1.4, 1, 1.5, 0, 0, TAU); g.fill();
    }
  }
  Scenes.christmas = {
    init(s, W) { initDrift(s, W); },
    snow: true,
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#0e1d33", "#1a3252"] : ["#f2f7fd", "#d9e7f6"]);
      ridge(g, W, 27, 5, 21, d ? "#21395a" : "#d4e2f0");
      church(g, W / 2, d);
      ridge(g, W, 35, 3, 22, d ? "#9fb3cc" : "#f6faff", [1.1, 2.7, 6.1]);
      g.strokeStyle = d ? "rgba(255,255,255,.25)" : "rgba(160,190,220,.55)"; g.lineWidth = 0.5; ridgePath(g, W, 35, 3, 22, [1.1, 2.7, 6.1]); g.stroke();
      snowGround(g, W, d);
    },
    front(g, W, d) {
      const leaf = d ? "#1f5a45" : "#2e7d5a", trunk = d ? "#4a3426" : "#7a5236", snow = d ? "#d9e4f2" : "#ffffff";
      pine(g, 13, GROUND + 1, 31, leaf, trunk, snow); pine(g, 34, GROUND + 1, 21, shade(leaf, 0.08), trunk, snow);
      pine(g, W - 38, GROUND + 1, 20, shade(leaf, 0.08), trunk, snow); pine(g, W - 15, GROUND + 1, 33, leaf, trunk, snow);
      snowman(g, 60, d, "hat");
      for (const [x, w, h, c, r] of [[W - 30, 6, 5, "#dc2626", "#facc15"], [W - 24, 5, 4, "#16a34a", "#ef4444"], [W - 44, 4.5, 3.6, "#2563eb", "#f8fafc"]]) {
        g.fillStyle = d ? shade(c, -0.25) : c; g.fillRect(x - w / 2, GROUND + 1 - h, w, h);
        g.fillStyle = r; g.fillRect(x - 0.5, GROUND + 1 - h, 1, h); g.fillRect(x - w / 2, GROUND + 1 - h * 0.6, w, 0.9);
        g.beginPath(); g.ellipse(x - 1, GROUND + 0.6 - h, 1.1, 0.7, -0.5, 0, TAU); g.ellipse(x + 1, GROUND + 0.6 - h, 1.1, 0.7, 0.5, 0, TAU); g.fill();
      }
    },
    top(g, W, t, d, s, still) {
      drift(g, W, s, d);
      scarf(g, 60, t, "#dc2626", "#fff");
      // đèn trên cây thông lớn + ngôi sao
      const tx = W - 15, cols = ["#ff4d6d", "#ffd23f", "#4dabff", "#ff8ad8", "#3ddc84"];
      const spots = [[-5, 33], [4, 31], [-2, 27], [6, 36], [-8, 37], [2, 23], [-3, 19], [3, 17], [0, 29], [-6, 31]];
      spots.forEach(([dx, y], i) => {
        const b = still ? 0.85 : 0.5 + 0.5 * Math.sin(t * 3 + i * 2.1);
        g.globalAlpha = (d ? 0.9 : 0.6) * b; g.drawImage(glow(cols[i % 5]), tx + dx - 3, y - 3, 6, 6); g.globalAlpha = 1;
        disc(g, tx + dx, y, 0.7, b > 0.5 ? shade(cols[i % 5], 0.3) : cols[i % 5]);
      });
      const pulse = still ? 1 : 0.8 + 0.2 * Math.sin(t * 2.2);
      g.globalAlpha = (d ? 0.9 : 0.6) * pulse; g.drawImage(glow("#ffd23f"), tx - 6, 2.6, 12, 12); g.globalAlpha = 1;
      g.fillStyle = "#ffd23f"; starPath(g, tx, 8.4, 2.6 * pulse, 1.1 * pulse, -Math.PI / 2); g.fill();
      fairyLights(g, W, t, d, still);
    },
  };

  // ── Mùa đông: núi Sa Pa phủ tuyết, sương, nhà gỗ có khói, người tuyết đội nón lá ──
  Scenes.winter = {
    init(s, W) { initDrift(s, W); s.smoke = []; },
    snow: true,
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#101b2e", "#1b2b44"] : ["#eff4f9", "#dbe5ef"]);
      const capCol = d ? "#c6d3e3" : "#ffffff";
      mountains(g, W, 30, 9, 20, 34, 62, 31, d ? "#2b3d58" : "#b4c5d8", capCol);
      mountains(g, W, 35, 6, 12, 26, 44, 34, d ? "#22324a" : "#97adc4", capCol);
      vgrad(g, 0, 27, W, 36, d ? ["rgba(140,160,200,0)", "rgba(140,160,200,.22)", "rgba(140,160,200,0)"] : ["rgba(255,255,255,0)", "rgba(255,255,255,.75)", "rgba(255,255,255,0)"]);
      snowGround(g, W, d);
    },
    mid(g, W, t, d) {
      for (let i = 0; i < 3; i++) {
        const x = ((t * (3 + i) + i * 160) % (W + 120)) - 60;
        g.globalAlpha = d ? 0.1 : 0.22; ell(g, x, 31 + i * 2, 40, 2.6, d ? "#b9c8de" : "#ffffff"); g.globalAlpha = 1;
      }
    },
    front(g, W, d) {
      const leaf = d ? "#1d4a3e" : "#2f6f57", trunk = d ? "#3e2f25" : "#6b4a33", snow = d ? "#d2deec" : "#ffffff";
      for (const [x, h] of [[8, 26], [22, 33], [37, 22], [W - 9, 30], [W - 24, 24]]) pine(g, x, GROUND + 1, h, leaf, trunk, snow);
      // Nhà gỗ
      const hx = W * 0.72, wood = d ? "#5a4030" : "#9a6a45";
      g.fillStyle = wood; g.fillRect(hx - 9, 30, 18, 11.5);
      g.strokeStyle = d ? "rgba(0,0,0,.25)" : "rgba(80,50,30,.35)"; g.lineWidth = 0.4;
      for (let y = 32; y < 41; y += 2) { g.beginPath(); g.moveTo(hx - 9, y); g.lineTo(hx + 9, y); g.stroke(); }
      g.fillStyle = d ? "#6b4a3a" : "#7a4b32"; g.fillRect(hx + 4, 21, 2.6, 6);
      g.fillStyle = d ? "#3c2c26" : "#5b3a2a"; g.beginPath(); g.moveTo(hx - 11.5, 30.5); g.lineTo(hx, 22); g.lineTo(hx + 11.5, 30.5); g.closePath(); g.fill();
      g.fillStyle = snow; g.beginPath(); g.moveTo(hx - 12, 30.6); g.lineTo(hx, 21.4); g.lineTo(hx + 12, 30.6); g.lineTo(hx + 10.5, 29.2); g.lineTo(hx, 23.5); g.lineTo(hx - 10.5, 29.2); g.closePath(); g.fill();
      g.fillRect(hx + 3.8, 20.4, 3, 1.2);
      g.fillStyle = d ? "#ffcf6b" : "#ffe7a3"; g.fillRect(hx - 6.5, 33, 4, 3.5); g.fillRect(hx + 2.5, 33, 4, 3.5);
      g.fillStyle = d ? "#2c201b" : "#4a2f22"; g.fillRect(hx - 1.5, 34, 3, 7.5);
      snowman(g, W * 0.32, d, "non");
    },
    top(g, W, t, d, s, still) {
      drift(g, W, s, d);
      scarf(g, W * 0.32, t, "#1d4ed8", "#facc15");
      const hx = W * 0.72;
      if (d) { g.globalAlpha = 0.5 + (still ? 0 : 0.15 * Math.sin(t * 5)); g.drawImage(glow("rgba(255,200,100,1)"), hx - 12, 28, 24, 12); g.globalAlpha = 1; }
      if (!still && R() < 0.06 * s.dt * 30) s.smoke.push({ x: hx + 5.3, y: 20, r: 1, a: 0.55 });
      for (let i = s.smoke.length - 1; i >= 0; i--) {
        const p = s.smoke[i], q = s.dt * 30; p.y -= 0.18 * q; p.x += (0.08 + Math.sin(t + i) * 0.05) * q; p.r += 0.05 * q; p.a -= 0.006 * q;
        if (p.a <= 0 || p.y < -3) { s.smoke.splice(i, 1); continue; }
        g.globalAlpha = p.a; disc(g, p.x, p.y, p.r, d ? "#8fa1ba" : "#ffffff"); g.globalAlpha = 1;
      }
    },
  };

  // ── Tết: sân gạch, mái đình, cây mai và đào, chậu quất, bánh chưng, dưa hấu, lì xì, dây pháo ──
  function blossomTree(g, x, kind, seed, d, lean) {
    const rr = seeded(seed), trunk = d ? "#3a2420" : "#5b3a29";
    const pet = kind === "mai" ? (d ? "#f2c230" : "#ffcc1a") : (d ? "#f08bb0" : "#ff92b8"), mid = kind === "mai" ? "#e07b00" : "#d4366e";
    const tips = [];
    branchTree(g, x, 47, 13, -Math.PI / 2 + lean, 4, rr, trunk, 2.6, (tx, ty) => tips.push([tx, ty]));
    for (const [tx, ty] of tips) {
      for (let i = 0; i < 3; i++) {
        const fx = tx + (rr() - 0.5) * 6, fy = ty + (rr() - 0.5) * 5;
        if (fy > 2) flower5(g, fx, fy, 1.5 + rr() * 0.6, pet, mid);
      }
    }
    return tips;
  }
  Scenes.tet = {
    init(s) { s.sparks = []; s.next = 2; },
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#2a1330", "#45192f"] : ["#fff6ea", "#ffe3c6"]);
      // Mái đình cong vút
      const cx = W / 2, roof = d ? "#5c2a3c" : "#efbd98", wall = d ? "#4a2433" : "#f5d2b4";
      g.fillStyle = wall; g.fillRect(cx - 22, 28, 44, 12);
      for (const [y, w, h] of [[28, 30, 6], [21, 21, 5]]) {
        g.fillStyle = roof; g.beginPath(); g.moveTo(cx - w, y - 1.5);
        g.quadraticCurveTo(cx - w + 3, y, cx - w * 0.75, y); g.lineTo(cx + w * 0.75, y);
        g.quadraticCurveTo(cx + w - 3, y, cx + w, y - 1.5); g.lineTo(cx + w * 0.6, y - h); g.lineTo(cx - w * 0.6, y - h); g.closePath(); g.fill();
      }
      g.fillStyle = d ? "#7a3a48" : "#e2a27a"; g.fillRect(cx - 12, 23, 24, 5);
      g.fillStyle = d ? "#ffcf6b" : "#d9443a"; g.fillRect(cx - 3, 31, 6, 9);
      g.fillStyle = d ? "#ffcf6b" : "#c8932f"; for (const ox of [-15, -9, 9, 15]) g.fillRect(cx + ox - 1.2, 31, 2.4, 4);
      // Sân gạch
      vgrad(g, 0, 39, W, 48, d ? ["#5a2a33", "#48212a"] : ["#eaa47c", "#dd8f68"]);
      g.strokeStyle = d ? "rgba(0,0,0,.25)" : "rgba(170,85,55,.35)"; g.lineWidth = 0.4;
      for (let y = 42; y < 48; y += 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      for (let r = 0; r < 3; r++) for (let x = (r % 2) * 5; x < W; x += 10) { g.beginPath(); g.moveTo(x, 39 + r * 3); g.lineTo(x, 42 + r * 3); g.stroke(); }
    },
    mid(g, W, t, d, s, still) { skyFireworks(g, W, t, d, s, still, 4.5, 4, 15); },
    front(g, W, d) {
      blossomTree(g, 20, "mai", 41, d, -0.1);
      blossomTree(g, W - 22, "dao", 42, d, 0.12);
      // Chậu quất
      const qx = W * 0.3;
      g.fillStyle = d ? "#6b3b2a" : "#b4532a"; g.beginPath(); g.moveTo(qx - 5, 38); g.lineTo(qx + 5, 38); g.lineTo(qx + 4, 45); g.lineTo(qx - 4, 45); g.closePath(); g.fill();
      g.fillStyle = d ? "#d4a43a" : "#f3c443"; g.fillRect(qx - 5, 39.5, 10, 0.8);
      line(g, qx, 38, qx, 32, d ? "#3a2a20" : "#5b3a29", 0.9);
      const rr = seeded(5);
      ell(g, qx, 28, 7.5, 6.5, d ? "#245a35" : "#2f8a48");
      ell(g, qx - 2, 26.5, 4.5, 3.5, d ? "#2c6b40" : "#3fa35a");
      for (let i = 0; i < 14; i++) { const a = rr() * TAU, r = rr() * 6; disc(g, qx + Math.cos(a) * r, 28 + Math.sin(a) * r * 0.85, 0.85, d ? "#e08a1e" : "#ff9a1f"); }
      // Bánh chưng
      for (const [bx, by] of [[W * 0.66, 37.5], [W * 0.66 + 9, 37.5], [W * 0.66 + 4.5, 30]]) {
        g.fillStyle = d ? "#2f5a2a" : "#3f8f3a"; g.fillRect(bx - 4, by - 3.5, 8, 7.5);
        g.fillStyle = d ? "#3c6e34" : "#5aae4d"; g.fillRect(bx - 4, by - 3.5, 8, 1.2);
        g.fillStyle = d ? "#b9c79a" : "#e8f5c8"; g.fillRect(bx - 4, by - 1.2, 8, 0.6); g.fillRect(bx - 1.6, by - 3.5, 0.6, 7.5); g.fillRect(bx + 1.2, by - 3.5, 0.6, 7.5); g.fillRect(bx - 4, by + 1.6, 8, 0.6);
      }
      // Dưa hấu bổ đôi
      const wx = W * 0.8;
      g.fillStyle = d ? "#285a2a" : "#2f7d32"; g.beginPath(); g.arc(wx, 40, 5, 0, Math.PI); g.fill();
      g.fillStyle = d ? "#c43a3a" : "#ef4444"; g.beginPath(); g.ellipse(wx, 40, 4.4, 1.6, 0, 0, TAU); g.fill();
      g.fillStyle = "#1f2937"; for (const dx of [-2.4, -0.8, 0.8, 2.4]) g.fillRect(wx + dx, 39.8, 0.6, 0.5);
      // Câu đối hai bên cửa đình + giấy đỏ hình thoi (hoa văn, không dùng chữ)
      const cx = W / 2;
      for (const ox of [-6, 4.6]) { g.fillStyle = d ? "#b3202f" : "#dc2626"; g.fillRect(cx + ox, 30, 1.6, 8.5); g.fillStyle = "#facc15"; for (let y = 31; y < 38; y += 1.8) g.fillRect(cx + ox + 0.5, y, 0.6, 0.6); }
      g.save(); g.translate(cx, 25.5); g.rotate(Math.PI / 4);
      g.fillStyle = d ? "#b3202f" : "#dc2626"; g.fillRect(-1.9, -1.9, 3.8, 3.8);
      g.strokeStyle = "#facc15"; g.lineWidth = 0.35; g.strokeRect(-1.3, -1.3, 2.6, 2.6);
      g.restore();
    },
    top(g, W, t, d, s, still) {
      // Lì xì treo cành mai, dây pháo treo cành đào
      const sw = still ? 0 : 1;
      for (const [x, y, ph] of [[12, 16, 0], [28, 12, 1.4], [33, 21, 2.6]]) {
        const a = Math.sin(t * 1.8 + ph) * 0.18 * sw;
        g.save(); g.translate(x, y); g.rotate(a);
        line(g, 0, 0, 0, 2.2, "#b45309", 0.3);
        g.fillStyle = "#dc2626"; g.fillRect(-1.4, 2.2, 2.8, 3.6);
        g.fillStyle = "#facc15"; g.fillRect(-1.4, 3.2, 2.8, 0.4); disc(g, 0, 4.4, 0.6, "#facc15");
        g.restore();
      }
      const px = W - 30, a = Math.sin(t * 1.4) * 0.08 * sw;
      g.save(); g.translate(px, 9); g.rotate(a);
      line(g, 0, 0, 0, 16, "#7c2d12", 0.35);
      for (let i = 0; i < 7; i++) {
        const y = 2 + i * 2;
        g.fillStyle = i % 2 ? "#b91c1c" : "#dc2626";
        g.fillRect(-2.4, y, 1.8, 1.4); g.fillRect(0.6, y + 0.6, 1.8, 1.4);
      }
      g.fillStyle = "#facc15"; g.fillRect(-0.6, 16, 1.2, 1.2);
      g.restore();
      if (!still) { // vài cánh hoa rơi trong dải
        for (let i = 0; i < 4; i++) {
          const ph = (t * 0.12 + i * 0.27) % 1, x = (i < 2 ? 20 : W - 22) + Math.sin(t + i) * 6 + ph * (i % 2 ? 10 : -10), y = 8 + ph * 34;
          g.globalAlpha = 1 - ph; disc(g, x, y, 0.8, i < 2 ? "#ffcc1a" : "#ff92b8"); g.globalAlpha = 1;
        }
      }
    },
  };

  // Pháo hoa nhỏ trong dải cảnh (Tết, Năm mới)
  function skyFireworks(g, W, t, d, s, still, every, ymin, ymax) {
    if (still) return;
    const dt = s.dt; s.next -= dt;
    if (s.next <= 0) {
      s.next = every * (0.5 + R());
      const cx = W * (0.2 + R() * 0.6), cy = ymin + R() * (ymax - ymin), col = pick(["#ff4d6d", "#ffd23f", "#ff8ad8", "#7cf0ff", "#ffa94d", "#b197fc"]);
      for (let i = 0; i < 22; i++) { const a = i / 22 * TAU, v = 8 + R() * 3; s.sparks.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col }); }
    }
    g.globalCompositeOperation = d ? "lighter" : "source-over";
    for (let i = s.sparks.length - 1; i >= 0; i--) {
      const p = s.sparks[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 4 * dt; const dr = Math.pow(0.97, dt * 30); p.vx *= dr; p.vy *= dr; p.life -= dt / 1.2;
      if (p.life <= 0) { s.sparks.splice(i, 1); continue; }
      g.globalAlpha = p.life * (d ? 1 : 0.9); g.fillStyle = p.col; g.fillRect(p.x - 0.6, p.y - 0.6, 1.2, 1.2);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  }

  // ── Năm mới: đường chân trời Sài Gòn (tháp cao tầng, tháp có sân đỗ trực thăng), sông, pháo hoa ──
  Scenes.newyear = {
    init(s, W) {
      s.sparks = []; s.next = 0.5;
      const rr = seeded(81); s.wins = [];
      for (let i = 0; i < W / 3; i++) s.wins.push({ x: rr() * W, y: 18 + rr() * 22, ph: rr() * TAU });
    },
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#0b1330", "#1d1f4c"] : ["#d8c6f6", "#ffd3c2"]);
      const rr = seeded(80), bc = d ? "#1e2552" : "#7d70b6", bc2 = d ? "#252d63" : "#9488c8";
      for (let x = -4; x < W; x += 5 + rr() * 6) { const h = 8 + rr() * 14, w = 5 + rr() * 6; g.fillStyle = rr() < 0.5 ? bc : bc2; g.fillRect(x, 41 - h, w, h); }
      const lx = W * 0.62;                                   // tháp chọc trời bậc thang
      g.fillStyle = bc;
      for (const [w, top] of [[9, 20], [7, 12], [5, 6], [3, 2.5]]) g.fillRect(lx - w / 2, top, w, 41 - top);
      line(g, lx, 2.5, lx, -1, bc, 0.6);
      const bx = W * 0.36;                                   // tháp có sân đỗ trực thăng
      g.beginPath(); g.moveTo(bx - 4.5, 41); g.lineTo(bx - 2.6, 9); g.lineTo(bx + 2.6, 9); g.lineTo(bx + 4.5, 41); g.closePath(); g.fill();
      g.beginPath(); g.ellipse(bx + 3, 17, 4.5, 1.2, 0, 0, TAU); g.fill();
      g.fillStyle = d ? "#ffd977" : "#ffeec2";
      for (let i = 0; i < W / 4; i++) { const x = rr() * W, y = 20 + rr() * 20; if (rr() < (d ? 0.75 : 0.55)) g.fillRect(x, y, 0.8, 0.8); }
      vgrad(g, 0, 41, W, 48, d ? ["#141a3d", "#0f1430"] : ["#b9a8e0", "#a393d4"]);
      g.fillStyle = d ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.6)"; g.fillRect(0, 41, W, 0.6);
    },
    mid(g, W, t, d, s, still) {
      if (!still) for (const w of s.wins) { const a = 0.5 + 0.5 * Math.sin(t * 1.3 + w.ph); if (a > 0.85) { g.fillStyle = d ? "rgba(255,230,140,.9)" : "rgba(255,255,255,.9)"; g.fillRect(w.x, w.y, 0.8, 0.8); } }
      skyFireworks(g, W, t, d, s, still, 1.6, 3, 16);
      for (let i = 0; i < 10; i++) { // ánh đèn trên sông
        const x = (i * 47 + t * 4) % W, a = 0.35 + 0.3 * Math.sin(t * 2 + i);
        g.fillStyle = d ? `rgba(255,214,120,${a})` : `rgba(255,255,255,${a})`; g.fillRect(x, 43 + (i % 3) * 1.6, 4 + (i % 4), 0.6);
      }
    },
  };

  // ── Mùa xuân: ruộng bậc thang, núi xa, cây hoa mận trắng, trâu gặm cỏ, cỏ lay ──
  Scenes.spring = {
    init(s, W) { const rr = seeded(51); s.grass = Array.from({ length: Math.ceil(W / 4) }, (_, i) => ({ x: i * 4 + rr() * 3, h: 2 + rr() * 3, ph: rr() * TAU })); s.fly = [{ x: W * 0.4, y: 30, ph: 0 }, { x: W * 0.55, y: 34, ph: 2 }]; },
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#101c32", "#1a2d3e"] : ["#edf7ff", "#f3fbee"]);
      ridge(g, W, 20, 6, 61, d ? "#243a4a" : "#cfe4e0", [1.4, 3.3, 7.1]);
      const bands = d ? ["#2f5a44", "#2a5040", "#33604a", "#264a3a", "#2d5544"] : ["#b6e39c", "#9bd585", "#b5e39a", "#86c96f", "#a2d98a"];
      bands.forEach((c, i) => {
        const base = 24 + i * 4;
        ridge(g, W, base, 2.2, 62 + i, c, [0.9, 2.1, 4.3]);
        g.strokeStyle = d ? "rgba(140,200,160,.35)" : "rgba(240,255,225,.9)"; g.lineWidth = 0.55; ridgePath(g, W, base, 2.2, 62 + i, [0.9, 2.1, 4.3]); g.stroke();
      });
      vgrad(g, 0, 43, W, 48, d ? ["#2b4c3a", "#233f30"] : ["#8fd07a", "#7cc266"]);
    },
    mid(g, W, t, d, s, still) {
      const sw = still ? 0 : 1;
      g.strokeStyle = d ? "#3f7a55" : "#5fae4a"; g.lineWidth = 0.6;
      g.beginPath();
      for (const b of s.grass) { const x = b.x, k = Math.sin(t * 1.6 + b.ph + x * 0.02) * 1.2 * sw; g.moveTo(x, 48); g.quadraticCurveTo(x, 48 - b.h * 0.6, x + k, 48 - b.h - 1.5); }
      g.stroke();
      if (!still) { // lấp lánh nước ruộng
        for (let i = 0; i < 6; i++) { const a = Math.max(0, Math.sin(t * 1.4 + i * 1.7)); g.fillStyle = `rgba(255,255,255,${a * (d ? 0.3 : 0.8)})`; g.fillRect((i * 71 + 30) % W, 27 + (i % 4) * 4, 3, 0.5); }
      }
    },
    front(g, W, d) {
      const rr = seeded(52), tips = [];
      branchTree(g, 22, 47, 12, -Math.PI / 2 - 0.08, 4, rr, d ? "#3a2c2a" : "#5a4334", 2.4, (x, y) => tips.push([x, y]));
      for (const [x, y] of tips) for (let i = 0; i < 3; i++) flower5(g, x + (rr() - 0.5) * 6, y + (rr() - 0.5) * 5, 1.4, d ? "#e6e2f0" : "#ffffff", d ? "#c9a3d9" : "#f3a6c8");
      for (let i = 0; i < W / 9; i++) { const x = rr() * W, y = 44 + rr() * 3.5; flower5(g, x, y, 0.8, pick.call(null, d ? ["#d9cf7a", "#c99ab8", "#d8d8e6"] : ["#ffd84d", "#ff9ec4", "#ffffff"]), "#f59e0b"); }
      // Trâu
      const bx = W - 62, body = d ? "#3a414d" : "#5b6472";
      ell(g, bx, 37.5, 9, 4.6, body);
      for (const lx of [-6, -3, 4, 7]) g.fillRect(bx + lx - 0.8, 40, 1.6, 6);
      ell(g, bx + 2, 39.5, 6, 2, shade(body, -0.15));
    },
    top(g, W, t, d, s, still) {
      const bx = W - 62, body = d ? "#3a414d" : "#5b6472", sw = still ? 0 : 1;
      const graze = (Math.sin(t * 0.5) * 0.5 + 0.5) * sw;           // cúi xuống gặm cỏ rồi ngẩng lên
      g.save(); g.translate(bx - 8, 36); g.rotate(0.15 + graze * 0.55);
      ell(g, -3.5, 1, 3.6, 2.4, body);
      g.strokeStyle = d ? "#c8c0b0" : "#efe6d3"; g.lineWidth = 0.9; g.lineCap = "round";
      g.beginPath(); g.moveTo(-3, -1); g.quadraticCurveTo(-8, -4, -5, -6); g.moveTo(-3, -1); g.quadraticCurveTo(1, -5, -1.5, -6.5); g.stroke();
      disc(g, -5, 0.4, 0.45, "#111"); g.restore();
      const tail = Math.sin(t * 2.4) * 0.5 * sw;
      g.strokeStyle = body; g.lineWidth = 0.7; g.beginPath(); g.moveTo(bx + 8.6, 36); g.quadraticCurveTo(bx + 11, 38 + tail, bx + 10 + tail, 42); g.stroke();
      if (!still) { // bướm nhỏ quanh hoa
        for (const f of s.fly) {
          f.ph += s.dt; const x = f.x + Math.sin(f.ph * 0.6) * 22, y = f.y + Math.sin(f.ph * 1.3) * 5, flap = Math.abs(Math.sin(f.ph * 14));
          g.fillStyle = d ? "#d9c06a" : "#ffb703"; g.beginPath(); g.ellipse(x - 1, y, 1.3 * flap + 0.2, 1.1, 0.3, 0, TAU); g.ellipse(x + 1, y, 1.3 * flap + 0.2, 1.1, -0.3, 0, TAU); g.fill();
        }
      }
    },
  };

  // ── Trung thu: phố cổ, cây đa, mâm bánh, đèn lồng giăng ngang, đèn ông sao ──
  Scenes.moon = {
    init(s) { s.ff = Array.from({ length: 6 }, () => ({ x: R() * 400, y: 20 + R() * 20, ph: R() * TAU })); },
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#16133a", "#28215c"] : ["#f2edff", "#e2d9fb"]);
      const roof = d ? "#2c2560" : "#cbbfe9", wall = d ? "#241e50" : "#ddd3f5", rr = seeded(91);
      for (let x = 46; x < W - 46; x += 16 + rr() * 6) {
        const h = 9 + rr() * 6, w = 14 + rr() * 4;
        g.fillStyle = wall; g.fillRect(x, 41 - h, w, h);
        g.fillStyle = roof; g.beginPath(); g.moveTo(x - 2, 41 - h); g.lineTo(x + 3, 41 - h - 4); g.lineTo(x + w - 3, 41 - h - 4); g.lineTo(x + w + 2, 41 - h); g.closePath(); g.fill();
        g.fillStyle = d ? "#ffcf6b" : "#f6c96b"; g.fillRect(x + 3, 41 - h + 3, 2.5, 2.5); g.fillRect(x + w - 6, 41 - h + 3, 2.5, 2.5);
      }
      // cây đa
      const tc = d ? "#221c4c" : "#a99fd6";
      g.fillStyle = tc; g.fillRect(13, 22, 5, 20);
      for (const [x, y, r] of [[15, 14, 10], [6, 18, 7], [25, 17, 8], [15, 7, 7], [30, 23, 5]]) disc(g, x, y, r, tc);
      g.strokeStyle = tc; g.lineWidth = 0.5;
      for (const x of [8, 11, 21, 24, 27]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 0.5, 34); g.stroke(); }
      vgrad(g, 0, 41, W, 48, d ? ["#1f1a47", "#1a163c"] : ["#d9cff5", "#cfc3f0"]);
    },
    front(g, W, d) {
      const px = W * 0.7;
      ell(g, px, 42, 9, 1.8, d ? "#cfc6e6" : "#ffffff");
      for (const dx of [-3.5, 3.5]) {
        g.fillStyle = d ? "#a56b2a" : "#d08a3a"; g.beginPath(); g.ellipse(px + dx, 39.5, 3.2, 2.4, 0, 0, TAU); g.fill();
        g.strokeStyle = d ? "#7a4a1a" : "#a3621f"; g.lineWidth = 0.4; g.beginPath(); g.arc(px + dx, 39.3, 1.4, 0, TAU); g.stroke();
      }
      // ấm trà
      const tx = px + 13;
      ell(g, tx, 39.5, 3, 2.5, d ? "#8fa3c8" : "#5b8bd0"); g.fillRect(tx - 1, 36.5, 2, 1);
      line(g, tx + 2.6, 39, tx + 5, 37.4, d ? "#8fa3c8" : "#5b8bd0", 0.7);
      line(g, W - 30, 47, W - 30, 22, d ? "#7a6a5a" : "#8a6a44", 0.6);
    },
    top(g, W, t, d, s, still) {
      // dây đèn lồng tròn
      const span = 70, cols = ["#ef4444", "#f59e0b", "#ec4899", "#a855f7", "#facc15"];
      const cat = x => { const i = Math.floor(x / span), u = (x - i * span) / span; return 1 + 5 * 4 * u * (1 - u); };
      g.strokeStyle = d ? "rgba(220,210,255,.45)" : "rgba(90,70,130,.45)"; g.lineWidth = 0.45; g.beginPath();
      for (let x = 0; x <= W; x += 2) { if (x) g.lineTo(x, cat(x)); else g.moveTo(x, cat(x)); }
      g.stroke();
      let k = 0;
      for (let x = 12; x < W; x += 19, k++) {
        const a = still ? 0 : Math.sin(t * 1.6 + k) * 0.12;
        g.save(); g.translate(x, cat(x)); g.rotate(a); lanternRound(g, 0, 0.6, 3.4, cols[k % cols.length], true, d); g.restore();
      }
      // đèn ông sao trên cán
      const sx = W - 30, sy = 19 + (still ? 0 : Math.sin(t * 1.3) * 0.8), rot = still ? 0 : Math.sin(t) * 0.12;
      g.save(); g.translate(sx, sy); g.rotate(rot); g.drawImage(starLantern("#e11d48"), -9, -8.3, 18, 18); g.restore();
      if (d && !still) for (const f of s.ff) { // đom đóm
        f.ph += s.dt; const x = (f.x + Math.sin(f.ph * 0.4) * 30) % W, y = f.y + Math.sin(f.ph * 0.9) * 6, a = 0.4 + 0.6 * Math.abs(Math.sin(f.ph * 2));
        g.globalAlpha = a; g.drawImage(glow("#d9ff7a"), x - 2.5, y - 2.5, 5, 5); g.globalAlpha = 1;
      }
    },
  };

  // ── Halloween: nhà ma dễ thương, cây khô, bí ngô cười, ma nhỏ, mạng nhện ──
  function pumpkin(g, x, r, d) {
    const y = GROUND + 2 - r * 0.85;
    for (const [dx, k] of [[-r * 0.45, 0.62], [r * 0.45, 0.62], [0, 0.7]]) ell(g, x + dx, y, r * k, r * 0.85, dx === 0 ? (d ? "#d06418" : "#ff8a1f") : (d ? "#b4500f" : "#f07012"));
    g.fillStyle = d ? "#3f6b2a" : "#4d8a33"; g.fillRect(x - r * 0.1, y - r * 1.1, r * 0.22, r * 0.4);
  }
  function pumpkinFace(g, x, r, d, b) {
    const y = GROUND + 2 - r * 0.85;
    const col = d ? `rgba(255,${Math.round(200 + 40 * b)},90,${0.75 + 0.25 * b})` : "#6b2a06";
    if (d) { g.globalAlpha = 0.5 * b; g.drawImage(glow("#ffb347"), x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2); g.globalAlpha = 1; }
    g.fillStyle = col;
    g.beginPath(); g.moveTo(x - r * 0.5, y - r * 0.1); g.lineTo(x - r * 0.28, y - r * 0.45); g.lineTo(x - r * 0.08, y - r * 0.1); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x + r * 0.08, y - r * 0.1); g.lineTo(x + r * 0.28, y - r * 0.45); g.lineTo(x + r * 0.5, y - r * 0.1); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x - r * 0.5, y + r * 0.2);
    for (let i = 0; i <= 6; i++) g.lineTo(x - r * 0.5 + i * r / 6, y + r * (i % 2 ? 0.32 : 0.48));
    g.lineTo(x + r * 0.5, y + r * 0.2); g.quadraticCurveTo(x, y + r * 0.75, x - r * 0.5, y + r * 0.2); g.fill();
  }
  const PUMPKINS = W => [[34, 3.8], [W * 0.24, 5], [W * 0.78, 6.4], [W - 18, 4.4]];
  Scenes.halloween = {
    init() {},
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#1a1030", "#2f1a40"] : ["#f6edff", "#ffe6cc"]);
      ridge(g, W, 34, 4, 71, d ? "#2a1c40" : "#d9c6ea", [1, 2.4, 5.2]);
      const hx = W * 0.6, hc = d ? "#22163a" : "#bba6d6", win = d ? "#ffb347" : "#ffd59a";
      g.fillStyle = hc; g.fillRect(hx - 9, 18, 18, 16);
      g.beginPath(); g.moveTo(hx - 11, 18.5); g.lineTo(hx, 9); g.lineTo(hx + 11, 18.5); g.closePath(); g.fill();
      g.fillRect(hx + 4, 6, 5, 13); g.beginPath(); g.moveTo(hx + 3, 6.5); g.lineTo(hx + 6.5, 0.5); g.lineTo(hx + 10, 6.5); g.closePath(); g.fill();
      g.fillStyle = win; g.fillRect(hx - 6, 22, 3, 3.5); g.fillRect(hx + 2.5, 22, 3, 3.5); g.fillRect(hx + 5.6, 9.5, 1.8, 2.6);
      g.beginPath(); g.arc(hx, 15.5, 1.5, 0, TAU); g.fill();
      g.fillStyle = d ? "#120a20" : "#8c78a8"; g.fillRect(hx - 1.6, 28, 3.2, 6);
      const rr = seeded(72);
      branchTree(g, 16, 47, 11, -Math.PI / 2 + 0.12, 4, rr, d ? "#140c22" : "#7b6a8f", 2.4, null);
      vgrad(g, 0, 40, W, 48, d ? ["#24163a", "#1d1230"] : ["#dccbed", "#d0bde6"]);
      g.fillStyle = d ? "#2c1d46" : "#bfa9da";
      for (let x = W * 0.4; x < W * 0.52; x += 4) { g.fillRect(x, 35, 2, 6); g.beginPath(); g.arc(x + 1, 35, 1, Math.PI, 0); g.fill(); }
      g.fillRect(W * 0.4, 37, W * 0.12, 0.8);
    },
    front(g, W, d) {
      for (const [x, r] of PUMPKINS(W)) pumpkin(g, x, r, d);
      const rr = seeded(73);
      for (let i = 0; i < 6; i++) { const x = W * 0.3 + rr() * W * 0.35, y = 44 + rr() * 3; g.fillStyle = pick.call(null, ["#f472b6", "#a78bfa", "#facc15", "#34d399"]); g.fillRect(x - 1, y - 0.6, 2, 1.2); g.beginPath(); g.moveTo(x - 1, y); g.lineTo(x - 2, y - 0.8); g.lineTo(x - 2, y + 0.8); g.fill(); g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x + 2, y - 0.8); g.lineTo(x + 2, y + 0.8); g.fill(); }
      // mạng nhện góc phải trên
      g.strokeStyle = d ? "rgba(220,210,255,.4)" : "rgba(90,70,120,.45)"; g.lineWidth = 0.35;
      const ox = W, oy = 0;
      for (let i = 0; i <= 4; i++) { const a = Math.PI / 2 + i * Math.PI / 8; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a) * 16, oy + Math.sin(a) * 16); g.stroke(); }
      for (const r of [5, 9, 13]) { g.beginPath(); for (let i = 0; i <= 4; i++) { const a = Math.PI / 2 + i * Math.PI / 8, x = ox + Math.cos(a) * r, y = oy + Math.sin(a) * r; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
    },
    top(g, W, t, d, s, still) {
      PUMPKINS(W).forEach(([x, r], i) => pumpkinFace(g, x, r, d, still ? 0.9 : 0.75 + 0.25 * Math.sin(t * 7 + i * 2) * Math.sin(t * 3.1 + i)));
      // ma nhỏ bay lượn
      const gx = W * 0.42 + Math.sin(t * 0.35) * 24, gy = 22 + (still ? 0 : Math.sin(t * 1.5) * 3);
      g.save(); g.translate(gx, gy);
      g.fillStyle = d ? "rgba(235,235,255,.92)" : "rgba(255,255,255,.97)";
      g.beginPath(); g.moveTo(-5, 8); g.lineTo(-5, 0); g.arc(0, 0, 5, Math.PI, 0); g.lineTo(5, 8);
      for (let i = 0; i < 4; i++) { const x = 5 - (i + 1) * 2.5, wv = still ? 0 : Math.sin(t * 5 + i) * 0.6; g.quadraticCurveTo(x + 1.25, 6.2 + wv, x, 8); }
      g.closePath(); g.fill();
      if (!d) { g.strokeStyle = "rgba(120,100,160,.45)"; g.lineWidth = 0.4; g.stroke(); }
      disc(g, -1.8, -0.5, 0.9, "#2d1b45"); disc(g, 1.8, -0.5, 0.9, "#2d1b45"); ell(g, 0, 2.2, 0.9, 1.2, "#2d1b45");
      g.fillStyle = "rgba(255,140,170,.6)"; ell(g, -3.2, 1.2, 0.9, 0.5, g.fillStyle); ell(g, 3.2, 1.2, 0.9, 0.5, g.fillStyle);
      g.restore();
      // nhện đu tơ
      const sy = 6 + (still ? 0 : (Math.sin(t * 0.8) * 0.5 + 0.5) * 8);
      line(g, W - 8, 0, W - 8, sy, d ? "rgba(220,210,255,.6)" : "rgba(60,40,80,.6)", 0.3);
      disc(g, W - 8, sy + 1, 1.4, d ? "#0a0612" : "#2d1b45");
      g.strokeStyle = d ? "#0a0612" : "#2d1b45"; g.lineWidth = 0.35;
      for (const k of [-1, 1]) for (const y of [0.4, 1, 1.6]) { g.beginPath(); g.moveTo(W - 8, sy + y); g.lineTo(W - 8 + k * 2.4, sy + y + (y - 1) * 1.4); g.stroke(); }
    },
  };

  // ── Mùa thu Hà Nội: Hồ Gươm, tháp trên đảo nhỏ, cây vàng, xe đạp chở hoa, đèn đường cổ ──
  Scenes.autumn = {
    init(s, W) { s.leaves = Array.from({ length: 6 }, (_, i) => ({ ph: i / 6, side: i % 2 })); },
    back(g, W, d) {
      vgrad(g, 0, 0, W, 48, d ? ["#1b1a2e", "#2b2339"] : ["#fdf6ea", "#fbe7cb"]);
      const rr = seeded(101);
      for (let x = -6; x < W + 6; x += 7) disc(g, x, 30 - rr() * 3, 5 + rr() * 2.5, d ? "#352c42" : "#ecd2a5");
      g.fillStyle = d ? "#352c42" : "#ecd2a5"; g.fillRect(0, 28, W, 4);
      vgrad(g, 0, 31, W, 41, d ? ["#24324a", "#1b273c"] : ["#d2e6e1", "#b4d3d0"]);
      // Tháp trên đảo giữa hồ
      const cx = W * 0.55, stone = d ? "#4e4660" : "#d8c6a0", roof = d ? "#3b344c" : "#a58b63", win = d ? "#ffd27a" : "#8a7350";
      ell(g, cx, 33.5, 11, 2, d ? "#2b3b34" : "#8fb37a");
      g.fillStyle = stone; g.fillRect(cx - 5, 27, 10, 6); g.fillRect(cx - 3.8, 22.5, 7.6, 4.6); g.fillRect(cx - 2.4, 19, 4.8, 3.6);
      g.fillStyle = roof; g.fillRect(cx - 5.8, 26.4, 11.6, 1); g.fillRect(cx - 4.5, 22, 9, 0.9); g.fillRect(cx - 3, 18.6, 6, 0.8);
      g.beginPath(); g.moveTo(cx - 2.4, 18.6); g.lineTo(cx, 15.6); g.lineTo(cx + 2.4, 18.6); g.closePath(); g.fill();
      g.fillStyle = win; for (const dx of [-3, 0, 3]) { g.beginPath(); g.arc(cx + dx, 30, 0.9, Math.PI, 0); g.fill(); g.fillRect(cx + dx - 0.9, 30, 1.8, 1.8); }
      for (const dx of [-1.6, 1.6]) g.fillRect(cx + dx - 0.6, 23.6, 1.2, 1.8);
      g.globalAlpha = d ? 0.25 : 0.3; g.save(); g.translate(0, 67.4); g.scale(1, -1);
      g.fillStyle = stone; g.fillRect(cx - 5, 27, 10, 6); g.fillRect(cx - 3.8, 22.5, 7.6, 4.6); g.fillRect(cx - 2.4, 19, 4.8, 3.6);
      g.restore(); g.globalAlpha = 1;
      vgrad(g, 0, 40.5, W, 48, d ? ["#3b3240", "#30293a"] : ["#e9cc9e", "#dfbd8a"]);
      for (let i = 0; i < W / 3; i++) { g.fillStyle = pick.call(null, d ? ["#8a5a2a", "#7a4a2a", "#9a7030"] : ["#e8a317", "#d9731a", "#c8451b", "#f0b429"]); g.fillRect(rr() * W, 42 + rr() * 6, 1.2, 0.7); }
    },
    mid(g, W, t, d) {
      for (let i = 0; i < 12; i++) {
        const x = (i * 37 + t * 3) % W, a = 0.3 + 0.3 * Math.sin(t * 1.7 + i * 2);
        g.fillStyle = d ? `rgba(255,220,150,${a * 0.6})` : `rgba(255,255,255,${a})`; g.fillRect(x, 34.5 + (i % 4) * 1.5, 5, 0.5);
      }
    },
    front(g, W, d) {
      for (const [x, s0] of [[14, 101], [W - 16, 102]]) {
        const rr = seeded(s0);
        g.fillStyle = d ? "#3a2a22" : "#6b4a33"; g.fillRect(x - 1.5, 22, 3, 20);
        for (let i = 0; i < 18; i++) { const a = rr() * TAU, r = rr() * 10; disc(g, x + Math.cos(a) * r, 15 + Math.sin(a) * r * 0.7, 3 + rr() * 2.5, pick.call(null, d ? ["#8a5a1e", "#7a4316", "#9a6a22"] : ["#f0b429", "#e8a317", "#d9731a", "#f6c445"])); }
      }
      // Xe đạp chở hoa cúc họa mi
      const bx = W * 0.3, wc = d ? "#9aa3b5" : "#374151";
      g.strokeStyle = wc; g.lineWidth = 0.6;
      for (const dx of [-6, 6]) { g.beginPath(); g.arc(bx + dx, 43.5, 3.6, 0, TAU); g.stroke(); }
      g.strokeStyle = d ? "#5f8fb0" : "#2f6f9f"; g.lineWidth = 0.9; g.beginPath();
      g.moveTo(bx - 6, 43.5); g.lineTo(bx - 1, 38.5); g.lineTo(bx + 4.5, 38.5); g.lineTo(bx + 6, 43.5); g.moveTo(bx - 1, 38.5); g.lineTo(bx + 0.5, 43.5); g.lineTo(bx - 6, 43.5); g.moveTo(bx + 4.5, 38.5); g.lineTo(bx + 4, 36.5);
      g.moveTo(bx - 1.4, 37.5); g.lineTo(bx - 1, 38.5); g.stroke();
      line(g, bx + 3, 36.5, bx + 5.5, 36.5, wc, 0.6); line(g, bx - 3, 37.3, bx + 0.2, 37.3, wc, 0.8);
      g.fillStyle = d ? "#8a6a44" : "#b5874a"; g.fillRect(bx + 4.5, 35.2, 5, 3.5); g.fillRect(bx - 9.5, 36.5, 6.5, 3);
      for (let i = 0; i < 9; i++) flower5(g, bx + 5.2 + (i % 3) * 1.8, 34.4 - Math.floor(i / 3) * 1.4, 0.9, d ? "#e6e6ef" : "#ffffff", "#facc15");
      for (let i = 0; i < 10; i++) flower5(g, bx - 9 + (i % 4) * 1.8, 35.6 - Math.floor(i / 4) * 1.5, 0.9, pick.call(null, d ? ["#d98aa8", "#e6e6ef"] : ["#ff8fb8", "#ffffff", "#ffd84d"]), "#f59e0b");
      // Đèn đường cổ
      const lx = W * 0.84;
      line(g, lx, 47, lx, 20, d ? "#5b5f6e" : "#3f4652", 1);
      g.fillStyle = d ? "#5b5f6e" : "#3f4652"; g.fillRect(lx - 2.2, 18.4, 4.4, 1); g.beginPath(); g.moveTo(lx - 1.8, 18.4); g.lineTo(lx, 16.6); g.lineTo(lx + 1.8, 18.4); g.fill();
      g.fillStyle = d ? "#ffe29a" : "#fff3c4"; g.fillRect(lx - 1.6, 19.4, 3.2, 3.2);
    },
    top(g, W, t, d, s, still) {
      const lx = W * 0.84;
      if (d) { g.globalAlpha = 0.65 + (still ? 0 : 0.08 * Math.sin(t * 4)); g.drawImage(glow("rgba(255,214,120,1)"), lx - 9, 12, 18, 18); g.globalAlpha = 1; }
      if (still) return;
      for (const l of s.leaves) {
        const ph = (t * 0.09 + l.ph) % 1, x0 = l.side ? W - 16 : 14;
        const x = x0 + Math.sin(t * 1.3 + l.ph * 9) * 5 + ph * (l.side ? -18 : 18), y = 14 + ph * 30, a = ph > 0.85 ? (1 - ph) / 0.15 : 1;
        g.globalAlpha = a; g.save(); g.translate(x, y); g.rotate(t * 2 + l.ph * 10); g.scale(Math.cos(t * 3 + l.ph * 7), 1);
        ell(g, 0, 0, 1.6, 0.9, l.side ? "#d9731a" : "#e8a317"); g.restore(); g.globalAlpha = 1;
      }
    },
  };

  // ───────────────────────── Lớp hạt rơi (phía trước nội dung) ─────────────────────────
  const POP = {
    christmas: [["flake", 80]],
    winter: [["flake", 62]],
    tet: [["mai", 9], ["dao", 9]],
    newyear: [["confetti", 26], ["mai", 4], ["dao", 4]],
    spring: [["petal", 14], ["butterfly", 3]],
    summer: [["bubble", 3]],
    moon: [["starlantern", 5]],
    halloween: [["leaf", 12], ["bat", 3]],
    autumn: [["leaf", 20]],
  };
  const CONFETTI = ["#ff4d6d", "#ffd23f", "#3ddc84", "#4dabff", "#ff8ad8", "#ffa94d", "#b197fc"];
  const LEAF_AUTUMN = ["#e8a317", "#f0b429", "#d9731a", "#c8451b", "#b5651d", "#e8a317"];
  const LEAF_HALLOWEEN = ["#e8661a", "#c8451b", "#f0a020", "#8a3b12"];
  const BUTTERFLY = [["#ffb703", "#fb8500"], ["#8ecae6", "#219ebc"], ["#ffafcc", "#f472b6"], ["#ffffff", "#c4b5fd"]];

  function spawn(p, kind, W, H, initial, season, ctx) {
    p.kind = kind; p.dead = false; p.leaving = false; p.passed = false; p.age = 0; p.wait = 0;
    p.x = rnd(-10, W + 10); p.y = initial ? rnd(-10, H) : rnd(-30, -8);
    p.ph = R() * TAU; p.rot = R() * TAU;
    switch (kind) {
      case "flake": {
        p.z = 0.25 + 0.75 * Math.pow(R(), 1.5);
        p.size = 2.6 + 6.4 * p.z; p.star = p.z > 0.68 && R() < 0.65;
        if (p.star) p.size *= 1.4;
        p.vy = 13 + 30 * p.z; p.amp = rnd(4, 12) * p.z; p.freq = rnd(0.5, 1.3);
        p.alpha = (0.42 + 0.53 * p.z) * (ctx.page ? 0.9 : 1); p.vr = rnd(-0.8, 0.8);
        break;
      }
      case "mai": case "dao":
        p.z = rnd(0.5, 1); p.size = 6 + 5 * p.z; p.vy = 15 + 16 * p.z; p.amp = rnd(10, 20); p.freq = rnd(0.5, 1);
        p.vr = rnd(-1.6, 1.6); p.tumble = rnd(1.4, 3); p.alpha = 0.92;
        break;
      case "petal":
        p.z = rnd(0.5, 1); p.size = 5 + 4 * p.z; p.vy = 13 + 12 * p.z; p.amp = rnd(10, 22); p.freq = rnd(0.5, 1.1);
        p.vr = rnd(-1.5, 1.5); p.tumble = rnd(1.5, 3.2); p.alpha = 0.88; p.col = pick(["#ffc2d6", "#ffd9e6", "#ffffff", "#ffb3cb"]);
        break;
      case "leaf":
        p.z = rnd(0.55, 1); p.size = 8 + 6 * p.z; p.vy = 19 + 18 * p.z; p.amp = rnd(14, 28); p.freq = rnd(0.4, 0.9);
        p.vr = rnd(-1.4, 1.4); p.tumble = rnd(1.2, 2.6); p.alpha = 0.9;
        p.col = pick(season === "halloween" ? LEAF_HALLOWEEN : LEAF_AUTUMN); p.shape = R() < (season === "halloween" ? 0.75 : 0.5) ? "maple" : "oval";
        break;
      case "confetti":
        p.z = rnd(0.5, 1); p.w = 2.6 + 2 * p.z; p.h = 4.5 + 3 * p.z; p.vy = 24 + 18 * p.z; p.amp = rnd(6, 14); p.freq = rnd(0.8, 1.6);
        p.vr = rnd(-3, 3); p.tumble = rnd(4, 8); p.alpha = 0.9; p.col = pick(CONFETTI);
        break;
      case "starlantern":
        p.z = rnd(0.6, 1); p.size = 13 + 6 * p.z; p.vy = -(5 + 6 * p.z); p.amp = rnd(6, 14); p.freq = rnd(0.3, 0.6);
        p.y = initial ? rnd(H * 0.2, H) : H + rnd(5, 40); p.x = rnd(20, W - 20); p.alpha = 0.82; p.col = pick(["#e11d48", "#f59e0b", "#ef4444", "#fb7185"]);
        break;
      case "bubble":
        p.size = rnd(7, 12); p.vy = -rnd(9, 16); p.amp = rnd(6, 12); p.freq = rnd(0.6, 1.1); p.alpha = 0.75;
        p.x = rnd(30, W - 30); p.y = initial ? rnd(H * 0.45, H - 70) : H - rnd(55, 75); p.popAt = rnd(H * 0.18, H * 0.6); p.pop = 0;
        p.wait = initial ? rnd(0, 3) : rnd(2, 9);
        break;
      case "butterfly":
        p.size = rnd(11, 14); p.vx = 0; p.vy = 0; p.heading = R() * TAU; p.speed = rnd(16, 26); p.alpha = 0.85;
        p.col = pick(BUTTERFLY); p.life = rnd(16, 30); p.y = initial ? rnd(H * 0.2, H * 0.8) : rnd(H * 0.2, H * 0.8);
        if (!initial) { p.x = R() < 0.5 ? -12 : W + 12; p.heading = p.x < 0 ? rnd(-0.4, 0.4) : Math.PI + rnd(-0.4, 0.4); }
        break;
      case "bat":
        p.size = rnd(10, 14); p.wait = initial ? rnd(1, 6) : rnd(4, 12); p.dir = R() < 0.5 ? 1 : -1;
        p.x = p.dir > 0 ? -20 : W + 20; p.y = rnd(H * 0.12, H * 0.6); p.vx = p.dir * rnd(45, 70); p.alpha = 0.88;
        break;
    }
  }

  // ───────────────────────── Sân khấu: 1 lần mount ─────────────────────────
  const stages = new Set();
  let latest = null;

  // T3. Một đồng hồ / sân khấu; không phát âm thanh, không đụng kho điểm hay dữ liệu môn.
  const CUES = Object.freeze({
    christmas: ["sleigh", "snowman", "comet", "gift"],
    winter: ["cable", "scarf", "snowfox", "flurry"],
    tet: ["lion", "crackers", "lixi", "blossoms"],
    newyear: ["clock", "balloons", "fountains", "glider"],
    spring: ["bees", "kite", "swallows", "butterfly"],
    summer: ["surf", "dolphin", "sail", "shower"],
    moon: ["parade", "moonLion", "cuoi", "starLamp"],
    autumn: ["whirl", "cyclo", "lamps", "swan"],
    halloween: ["ghost", "bats", "cat", "jack"]
  });
  const ease = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const mix = (a, b, k) => a + (b - a) * k;
  function hourVN() {
    const h = new Date(Date.now() + 7 * 3600000).getUTCHours();
    return h < 5 || h >= 19 ? "night" : h < 7 ? "dawn" : h >= 17 ? "dusk" : "day";
  }
  function daylight(g, w, phase, t, dark) {
    if (phase === "day") return;
    g.save();
    const sky = g.createLinearGradient(0, 0, 0, 35);
    sky.addColorStop(0, phase === "night" ? "#172864bf" : phase === "dawn" ? "#ffb17085" : "#a843858f");
    sky.addColorStop(0.53, phase === "night" ? "#16245366" : "#ffbf635c");
    sky.addColorStop(1, "#ffaf5d00");
    g.fillStyle = sky; g.fillRect(0, 0, w, 35);
    if (phase === "night") {
      for (let i = 0; i < 18; i++) {
        g.globalAlpha = .65 + .28 * Math.sin(1.55*t + i*1.8);
        disc(g, (i*83 + 29) % w, (i*7)%15+2, i%3 ? .58 : 1, "#fff6c0");
      }
      for (let i=0; i<6; i++) {
        const x=(i*73+55)%w;
        g.globalAlpha=.52;
        g.drawImage(glow("rgba(255,202,85,1)"),x-6,18,12,12); disc(g,x,24,1,"#ffe19b");
      }
    } else {
      const x = w * (phase === "dawn" ? .22 : .78);
      g.globalAlpha = dark ? .56 : .87;
      g.drawImage(glow("rgba(255,190,70,1)"),x-16,-3,32,32);
      disc(g,x,13,5,"#ffdd85");
    }
    g.restore();
  }
  // Chiều cao logic 48. Chỉ vẽ vào dải sẵn có, không bao phủ biểu mẫu hay nút bấm.
  function paintCue(g, w, e, u, dark, pixel, drawSleigh) {
    const { id, target } = e, t = u * e.duration, S = Math.sin, C = Math.cos, pi = Math.PI;
    const x = mix(-34, w+34, .65*u+.35*ease(u)), y=20+4*S(t*3);
    const cx = w*target, hop=Math.abs(S(t*6)), rise=ease(u*4), leave=ease((u-.8)*5);
    const ink="#20385c", feather=dark?"#9bcaf2":"#20385c", cream="#fff6d3", red="#ef3e48", gold="#ffcc45", teal="#00aaa8", white="#ffffff";
    const snap = a => Math.round(a*pixel)/pixel;
    const fill = c => { g.fillStyle=c; g.fill(); };
    const poly = (c,...p) => {g.beginPath(); g.moveTo(p[0],p[1]); for(let i=2;i<p.length;i+=2) g.lineTo(p[i],p[i+1]); g.closePath(); fill(c);};
    const dot = (a,b,r,c) => disc(g,a,b,r,c);
    const oval = (a,b,r,h,c,angle=0) => ell(g,a,b,r,h,c,angle);
    const stroke = (a,b,c,d,col,size=1.2) => line(g,a,b,c,d,col,size);
    const star = (a,b,r,c=gold,rot=-1.57) => {starPath(g,a,b,r,.47*r,rot); fill(c);};
    const place = (a,b,k=1,rot=0) => {g.translate(snap(a),snap(b)); g.rotate(rot); g.scale(k,k);};
    const puff = (a,b,n,r,col) => {
      for(let i=0;i<n;i++) { const ang=TAU*i/n+t*.7;
        star(a+C(ang)*r,b+S(ang)*r*.75,1.2+.45*S(ang+t*4),i%2 ? col : cream,ang); }
    };
    const flower = (a,b,r,c) => flower5(g,a,b,r,c,"#ff9344");
    const shine = (a,b,r) => {g.save();g.globalAlpha*=.7;g.drawImage(glow("rgba(255,192,75,1)"),a-r,b-r,r*2,r*2);g.restore();};
    const eyes = (a,b,gap=4) => {for(const i of [-1,1]){dot(a+i*gap,b,2.35,white);dot(a+i*gap+.45,b,1.45,ink);dot(a+i*gap+.7,b-.65,.48,white);}};
    const spring = (v,amount=.1) => g.scale(1+amount*v,1-amount*v);
    const leg = (a,b,i) => stroke(a,b,a+S(t*12+i)*3,b+3,ink,1.7);
    g.save(); g.lineCap="round";g.lineJoin="round";
    g.globalAlpha*=Math.min(ease(u*14),ease((1-u)*14));
    // Hai vận tốc khác nhau ở hậu cảnh và chủ thể, chỉ dùng vài nét nhỏ.
    for(let i=0;i<6;i++) {
      const q=(i*97+u*w*.32)%w, h=8+(i*13)%29;
      dot(snap(q),snap(h+S(t*2+i)*2),.86+.36*C(t*2+i),dark?"#fff1a4":"#fff9db");
    }
    switch(id) {
      case "sleigh": {
        place(w-x-18, 17-6*S(u*pi)+3*S(t*3),1.26);
        drawSleigh(g,0,0); puff(41,5,5,7+S(t*4)*3,white);break;
      }
      case "snowman": case "scarf": {
        place(cx, 13-13*rise+26*leave,1, .06*S(t*4));
        g.scale(1.3,1); snowman(g,0,dark,id==="scarf"?"non":"hat");
        scarf(g,0,t*3,id==="scarf"?teal:red,cream);
        const a=-1+.6*S(t*8);
        stroke(6,27,6+7*C(a),27+7*S(a),"#804229",1.5);
        dot(6+7*C(a),27+7*S(a),2.5,red); puff(-10,17,4,4,white);break;
      }
      case "comet": case "glider": {
        place(w-x, 12+u*18+4*S(t*2),1,-.23+.1*C(t*2));
        for(let i=0;i<11;i++) {
          g.save();g.globalAlpha*=1-i/11;
          dot(i*4,S(i*.6+t*5)*2,2-i*.14,id==="comet"?gold:"#48bbdc");g.restore();
        }
        if(id==="comet") {shine(0,0,17);star(0,0,8,gold,t*2);star(0,0,4,cream,t*2);}
        else {poly(ink,-15,0,14,-10,9,10);poly(white,-14,0,12,-9,1,2);poly("#6edcfd",-13,0,1,2,8,8);poly("#45a0db",1,2,10,-6,2,6);}
        break;
      }
      case "gift": case "lixi": {
        const k=ease(u/.61), land=ease((u-.59)/.1)*(1-ease((u-.69)/.1));
        place(cx+S(t*4)*22*(1-k), mix(-4,32,k)-Math.max(0,S((u-.61)*25))*5*k,1-ease((u-.77)*6)*.8,.4*S(t*4)*(1-k));
        spring(land,.28); shine(0,0,17);
        if(id==="gift") {
          g.fillStyle=red;g.fillRect(-10,-6,20,15);g.fillStyle=gold;g.fillRect(-2,-7,4,16);
          g.fillRect(-11,-7,22,4);oval(-4,-9,5,2.4,teal,.4);oval(4,-9,5,2.4,teal,-.4);dot(0,-8,2.7,gold);
        } else {
          g.fillStyle="#ae1d3b";g.fillRect(-8,-11,16,22);
          g.fillStyle=red;g.fillRect(-7,-10,14,20);poly(gold,-7,-10,7,-10,0,-4);flower(0,3,4.8,gold);
        }
        if(u>.52)puff(0,0,9,13+22*(u-.52),gold);break;
      }
      case "cable": {
        stroke(0,14,w,3,"#647697");
        for (let i=0;i<2;i++) {
          const q=x-i*40; g.save(); place(q,14-q/w*11,1,.11*S(t*4+i));stroke(0,0,0,8,ink,2);
          g.beginPath();g.roundRect(-13,6,26,18,5);fill(i?teal:red);
          for(let j=-1;j<=1;j++){g.fillStyle="#d2f5ff";g.fillRect(j*7-2.6,9,5.3,7);}
          stroke(-8,20,8,20,cream);dot(0,0,2,ink);g.restore();
        }break;
      }
      case "snowfox": {
        place(x,34-hop*6,1,.04*S(t*8));spring(C(t*12));
        oval(-12,-1,11,4,"#eb8035",.52+.2*S(t*7));dot(-20,-5-2*S(t*7),3.3,cream);
        oval(0,0,10,6,"#ed8848");leg(-4,4,0);leg(5,4,pi);
        poly("#db6731",1,-8,2,-18,7,-12,13,-18,15,-7);oval(8,-7,8.5,7,"#fa9953");oval(9,-4,6,3,cream);dot(11,-4,1.25,ink);eyes(8,-9,3.4);break;
      }
      case "flurry":case "whirl": {
        place(x,23);
        for(let i=0;i<14;i++) {
          const a=i*2.4+t*5,r=5+i*1.25;
          g.save(); place(r*C(a),i*2.4-16+S(a)*3,.75+.22*S(a),a);
          if(id==="flurry"){for(let j=0;j<3;j++){g.rotate(pi/3);stroke(-3,0,3,0,dark?white:"#70bafa",1.4);}dot(0,0,1,white);}
          else {oval(0,0,5,2.5,[gold,"#ff762a","#e94636"][i%3]);stroke(-5,0,3,0,"#99451b",.65);}
          g.restore();
        }break;
      }
      case "lion":case "moonLion": {
        place(x,28-7*hop,1,.09*S(t*6));spring(C(t*12));
        const coat=id==="lion"?red:"#a740d5";
        for(let i=3;i>=0;i--){const h=S(t*8-i)*3;dot(-i*7,h,8,gold);dot(-i*7,h-1,6.6,coat);leg(-i*7,h+6,i*pi/2);}
        dot(9,-3,11,cream);dot(9,-4,9,coat);dot(9,-11,3,gold);
        for(const a of [-1,1]){dot(9+a*6,-6,4.5,white);dot(9+a*6,-6,3,ink);dot(10+a*6,-7,1.1,white);}
        oval(10,1,8,2.7,gold);oval(10,4+hop*2,6,1.6,cream);
        for(let i=-2;i<=2;i++) stroke(10+i*2,6+hop,10+i*2+S(t*12),9+hop*2,cream);
        break;
      }
      case "crackers":case "fountains": {
        for(let j=0;j<3;j++){
          const q=(u*2.5+j/3)%1, a=w*(.29+j*.21), b=16+S(j*3)*6;
          if(id==="crackers"){
            stroke(a,0,a,15,"#be2339");
            for(let i=0;i<5;i++){g.save();place(a+(i%2?3:-3),i*3+1,1,i%2?-.5:.5);g.fillStyle=red;g.fillRect(-2,0,4,7);g.fillStyle=gold;g.fillRect(-2,5,4,1.5);g.restore();}
          }else stroke(a,44,a+2,44-27*Math.min(q*4,1),gold,1.7);
          if(q>.18){g.save();g.globalAlpha*=1-ease((q-.55)/.45);shine(a,b+6,12);puff(a,b+6+q*q*11,14,1+ease(q)*22,[red,"#56efcf",gold][j]);g.restore();}
        }break;
      }
      case "blossoms": {
        const a=cx-39;
        for(let j=0;j<9;j++){
          const h=29-S(j*.85)*7-j*.85, q=ease((u-j*.06)*4);
          if(q<=0)continue;
          const b=a+j*11;
          stroke(b,39-j*2,b+11*q,39-(j+q)*2,"#75422c",2);
          stroke(b,39-j*2,b+5*q,h,"#744e36",1);oval(b,h,5*q,2*q,"#16865e",-.65);
          flower(b+5,h,(7+.7*S(j+t*2))*q,j%3?gold:"#ff89a1");
        }break;
      }
      case "clock": {
        place(cx,24+18*(1-rise)+20*leave,1,.11*S(t*6));shine(0,0,30);
        dot(0,0,17,ink);dot(0,0,15,gold);dot(0,0,13,cream);
        for(let j=0;j<12;j++)dot(11*C(j*pi/6),11*S(j*pi/6),1,ink);
        const a=(ease(u*1.7)-1)*pi*1.7;
        stroke(0,0,9*S(a),-9*C(a),red,1.8);stroke(0,0,6*S(a/12),-6*C(a/12),ink,2.6);dot(0,0,2,gold);
        if(u>.55)puff(0,0,16,19+(u-.55)*28,gold);break;
      }
      case "balloons":case "parade": {
        for(let i=0;i<5;i++){
          g.save();const h=4*S(t*3+i);
          if(id==="balloons"){
            place(cx+(i-2)*14+h,46-u*56+(i%2)*6,1,h*.02);
            stroke(0,8,-h,26,ink,.68);oval(0,0,7,9,[red,teal,gold,"#b981ed","#4a8cfb"][i]);oval(-2,-4,1.55,2.65,white,.56);
          }else{
            place(x+42-22*i,9+h,1,h*.025);stroke(0,-15,0,0,"#854536");lanternRound(g,0,0,15,i%2?"#e54a26":"#f49a16",true,dark);
          }
          g.restore();
        }break;
      }
      case "bees":case "butterfly":case "swallows": {
        const count=id==="butterfly"?2:4;
        for(let i=0;i<count;i++){
          g.save();
          place(x+8-i*19,18+S(t*3+i*1.3)*8+i*3,1,.23*C(t*3+i));
          const flap=.7+.29*C(t*16+i*1.9);
          if(id==="bees"){
            oval(-1,-5*flap,3,5*flap,white,-.4);oval(0,0,6,3.7,gold);stroke(-2,-3,-2,3,ink,1.8);stroke(1,-3,1,3,ink,1.8);dot(5,-1,1.6,ink);
          }else if(id==="swallows"){
            poly(feather,-9,-4,-3,0,2,-2,7,-2,11,0,6,0,0,2,-9,4,-5,0);
            poly(feather,3,0,-3,-12*flap,-8,-14*flap,-4,-6*flap,-3,0,-4,6*flap,-8,12*flap,2,3);
            oval(2,1,3,1,white);
          }else{
            for(const v of [-1,1]){
              oval(v*5*flap,-4,6*flap,7,ink,v*.36);oval(v*5*flap,-4,4.7*flap,6,i?"#ac7aff":"#ff9553",v*.36);
              oval(v*4*flap,4,4*flap,4,i?"#5a9af1":"#f35789");dot(v*6*flap,-5,1,white);
              stroke(0,-5,3*v,-10,ink,.73);
            }
            oval(0,0,1.2,6,ink);
          }
          g.restore();
        }break;
      }
      case "kite":case "starLamp": {
        place(x,14+S(t*2)*3,1,.25*S(t*3));
        for(let i=0;i<8;i++){const a=S(i*.64+t*5)*3;stroke(a,8+i*3,S((i+1)*.64+t*5)*3,11+i*3,ink,.7); if(i%2)poly(red,a-3,8+i*3,a+3,8+i*3,a,11+i*3);}
        if(id==="kite"){poly(red,0,-11,12,0,0,12,-12,0);poly(gold,0,-11,0,12,-12,0);stroke(-11,0,11,0,cream);}
        else {shine(0,0,22);dot(0,0,12.5,red);dot(0,0,11,"#182e5e");star(0,0,11.4,gold);star(0,0,6,red);dot(0,0,2,white);}
        break;
      }
      case "surf":case "dolphin":case "sail":case "swan": {
        const lift=id==="dolphin"?Math.abs(S(pi*2*u))*19:0;
        place(x,31+3*S(t*5)-lift,1,id==="dolphin"?-.45*S(pi*4*u):.12*S(t*5));
        for(let i=0;i<6;i++)oval(-24+i*8,5+lift+S(t*6+i),6,1.7,i%2?white:"#42d5f2");
        if(id==="surf"){
          oval(0,2,19,3.5,"#007b95",-.13);oval(0,.5,18,2.5,gold,-.13);
          for(const v of [-1,1]){leg(v*4,-4,v);stroke(v*5,-8,v*11,-10-hop*4,red,2.6);dot(v*12,-10-hop*4,3.7,red);}
          oval(0,-7,8,5.6,red);eyes(0,-12);stroke(-2,-6,2,-6,cream);
        }else if(id==="dolphin"){
          poly("#127ba6",-10,-2,-17,-7,-16,-2,-18,4,-10,1);poly("#116d9a",-3,-3,-6,-10,3,-4);
          oval(0,0,12,5.8,"#137fab");oval(1,2,10,3.3,"#9cefee");oval(11,0,5,1.5,"#137fab");dot(7,-2,1.1,ink);
          for(let i=0;i<5;i++)dot(-12-i*3,3+S(t*5+i)*3+i,1.1,white);
        }else if(id==="sail"){
          poly(ink,-17,0,17,0,11,6,-10,6);stroke(-2,0,-2,-23,ink,1.6);
          poly(white,-4,-22,-4,-2,-15,-2);poly("#f25741",0,-20,15,-2,0,-2);poly(gold,-2,-24,8,-22,-2,-19);
        }else{
          oval(0,0,13,5,white);oval(-3,-3,9,3,"#d7e7ff",.3);
          g.beginPath();g.moveTo(7,0);g.bezierCurveTo(18,-3,1,-17,13,-16);g.strokeStyle=white;g.lineWidth=4;g.stroke();
          dot(13,-16,3.1,white);dot(14,-17,.8,ink);poly("#ed842f",16,-16,21,-14,16,-14);
        }break;
      }
      case "shower": {
        const a=mix(-16,w*.26,rise)+leave*w, b=ease((u-.38)*3);
        g.save();g.globalAlpha*=1-b;
        for(let i=0;i<29;i++){const z=(i*13+t*59)%35;stroke(a+(i*37)%101-z*.35,z+9,a+(i*37)%101-z*.35-2,z+13,"#62b9f3",1.2);}
        for(let i=0;i<6;i++)oval(a+i*18,7+S(i+t*2)*2,19,7,i%2?"#798cac":"#749fc7");g.restore();
        if(b>0)for(const [j,c] of [red,"#ffa634",gold,"#45ce99","#4da8ff","#ac82f6"].entries()){
          g.beginPath();g.arc(cx,41,38-j*3,pi,pi+pi*b);g.strokeStyle=c;g.lineWidth=3;g.stroke();
        }break;
      }
      case "cuoi": {
        place(cx,40+(1-rise+leave)*25);
        shine(5,-20,30);dot(5,-20,17,"#ffe386");dot(8,-28,3,"#fcd372");
        stroke(-5,1,-9,-24,ink,3);stroke(-8,-10,2,-18,ink,2);stroke(-7,-17,-17,-20,ink,2);
        for(let i=0;i<6;i++)oval(-22+i*5,-25+3*S(i)+S(t*2+i),8,5,i%2?"#195269":"#1e686c");
        dot(4,-10,3.3,ink);stroke(4,-7,1,-3,ink,4);stroke(1,-3,8,-3,ink,2);stroke(7,-3,9+2*S(t*4),3,ink);stroke(-8,-1,13,-1,ink,1);break;
      }
      case "cyclo": {
        place(x,35-S(t*10));
        for(const a of [-14,9]){dot(a,0,7,ink);dot(a,0,5.5,cream);stroke(a-C(t*9)*5,-5*S(t*9),a+C(t*9)*5,5*S(t*9),teal);dot(a,0,1.4,ink);}
        stroke(-14,0,-4,-8,red,2);stroke(-4,-8,9,0,red,2);stroke(-5,-8,-10,0,ink);
        stroke(-10,-5,-11,-15,feather,3);dot(-11,-18,3,feather);poly(gold,-18,-18,-11,-24,-4,-18);
        poly("#ae6b38",0,-6,18,-6,15,-1,2,-1);
        for(let i=0;i<6;i++)flower(2+i*3,-9+(i%2)*3,3+S(i+t*3)*.3,[red,gold,"#fe71bd"][i%3]);break;
      }
      case "lamps": {
        for(let i=0;i<4;i++){
          const a=w*(.24+i*.17), b=14+4*C(i);
          stroke(a,42,a,b,ink,1.8);poly(ink,a-5,b,a,b-5,a+5,b);
          if(u>.08+i*.15){shine(a,b+3,14+S(t*4+i));oval(a,b+3,3,4,"#fff7ae");}
          else oval(a,b+3,3,4,"#7185a1");
        }break;
      }
      case "bats":{
        for(let i=0;i<6;i++){g.save();place(x+39-i*17,16+9*S(t*4+i),.8+.1*i,.23*S(t*3+i));
          const k=.58+.42*S(t*16+i);
          for(const v of [-1,1])poly(dark?"#966dd6":"#291d4c",0,1,v*7,-7*k,v*13,-6*k,v*10,2*k,v*8,0,v*5,3*k,v*3,1,0,5);
          dot(0,0,3,ink);dot(1,-1,.8,gold);dot(-1,-1,.8,gold);g.restore();}
        break;
      }
      case "cat":{
        const a=ease((u-.1)*3)-ease((u-.78)*5);
        place(cx,37); if(dark)shine(0,-14,26);poly("#4e3270",-29,5,0,-5,29,5,32,11,-32,11);stroke(-29,5,0,-5,"#fc9239",1.5);stroke(0,-5,29,5,"#fc9239",1.5);
        g.translate(0,15*(1-a));oval(0,-9,8,10,"#17142e");g.beginPath();g.moveTo(5,-4);g.bezierCurveTo(22,-1,8,-14,17+4*S(t*4),-19);g.lineWidth=3;g.strokeStyle="#17142e";g.stroke();
        poly("#17142e",-9,-14,-10,-26,-4,-22,4,-22,10,-26,9,-14);oval(0,-17,9,7,"#17142e");for(const v of [-1,1]){oval(v*4,-17,2.6,1.6,gold);oval(v*4+.6*S(t*4),-17,.82,1.56,ink);}
        dot(0,-14,1,"#ff9fbd");stroke(-6,-10,6,-10,red,2);dot(0,-9,2,gold);break;
      }
      case "ghost":case "jack": {
        place(x,y+6,1,.19*S(t*4));spring(S(t*6));
        if(id==="ghost"){
          const mist=dark?"#f7f0ff":"#c6adf6";dot(0,-5,10,mist);poly(mist,-10,-5,10,-5,10,10,6,7,2,12,-2,7,-6,10,-10,8);
          for(const v of [-1,1]){oval(4*v,-6,1.7,3,"#372a57");oval(6*v,-2,2,1,"#ffc6db");oval(v*11,0,3,5,mist,v*.6);}
          oval(0,-1,1.5,2,ink);
        }else{
          stroke(0,-8,3,-15,"#278167",3);
          for(let i=-1;i<=1;i++)oval(i*7,0,7,10,i?"#e97908":"#f99513");
          poly(ink,-10,0,-6,-6,-3,0);poly(ink,3,0,6,-6,10,0);poly(ink,-9,2,-2,4,1,2,8,2,4,7,-3,7);
          shine(0,1,12+S(t*6)*3);puff(0,0,5,19,gold);
        }break;
      }
    }
    g.restore();
  }

  function createStage(host, mode, opts) {
    const popup = mode === "popup";
    const quietWeather = !popup && opts.quietWeather === true;
    const motionQ = globalThis.IUMotionQuery || (globalThis.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false, addEventListener() {}, removeEventListener() {} });   // 3.3.1: theo công tắc Chuyển động
    let reduced = motionQ.matches;
    let season = norm(opts.season), dark = !!opts.dark;
    let density = clamp(Number.isFinite(opts.density) ? opts.density : (popup ? 1 : 0.45), 0, 1);
    const follow = !popup && opts.season == null;
    const corners = opts.corners != null ? !!opts.corners : popup;
    let manual = false, destroyed = false, ready = false, guarded = false, fxOff = false;
    const zIndex = Number.isFinite(opts.zIndex) ? opts.zIndex : 50;

    const layer = cls => { const c = doc.createElement("canvas"); c.className = cls; c.setAttribute("aria-hidden", "true"); c.tabIndex = -1; c.width = c.height = 1; return c; };
    const front = layer("iu-fx-front iu-fx-hidden");
    front.style.zIndex = String(zIndex);
    if (popup) front.style.willChange = "transform";
    host.append(front);
    let back = null;
    if (popup && opts.back !== false && doc.body) { back = layer("iu-fx-back iu-fx-hidden"); doc.body.prepend(back); }
    let stripHost = null, strip = null, band = null;
    if (opts.strip instanceof Element) stripHost = opts.strip;
    else if (popup && opts.strip !== false) stripHost = doc.getElementById("iu-pet");
    else if (!popup && opts.strip === true) {
      band = doc.createElement("div"); band.className = "iu-fx-band"; band.setAttribute("aria-hidden", "true");
      band.style.zIndex = String(zIndex - 1); doc.body.append(band); stripHost = band;
    }
    if (stripHost) { strip = layer("iu-fx-strip iu-fx-hidden"); stripHost.prepend(strip); }
    const fctx = front.getContext("2d"), bctx = back && back.getContext("2d"), sctx = strip && strip.getContext("2d");

    // Mỗi lần chọn loại trừ hoạt cảnh vừa chiếu. Đồng hồ chỉ tăng khi tab thực sự chạy.
    let cue = null, lastCue = "", cueClock = 0, nextCue = 0, previousFrame = 0;
    let phase = hourVN(), nextPhase = 0, debugFrame = null, eventCount = 0;
    function scheduleCue() { nextCue = cueClock + (popup ? rnd(8.2, 20.8) : rnd(32, 55)); }
    function resetCue() {
      cue = null; lastCue = ""; debugFrame = null; previousFrame = 0; scheduleCue();
    }
    scheduleCue();
    function playCue(id) {
      if (!CUES[season]?.includes(id) || reduced || fxOff || paused() || doc.hidden || destroyed) return false;
      const target = rnd(.32,.72), duration = id === "shower" ? 5.1 : 4.35;
      cue = { id, duration, target, start: cueClock };
      lastCue = id; eventCount++; scheduleCue();
      const info = Object.freeze({ id, season, duration, target });
      if (popup) doc.dispatchEvent(new CustomEvent("iu:scene", { detail: info }));
      else opts.onScene?.(info);
      return true;
    }
    function stepCue(now) {
      const dt = previousFrame ? clamp((now-previousFrame)/1000,0,.5) : 0;
      previousFrame = now;
      if (cueClock >= nextPhase) { phase = hourVN(); nextPhase = cueClock + 30; }
      if (debugFrame !== null) return;
      cueClock += dt;
      if (cue && cueClock >= cue.start + cue.duration) cue = null;
      if (!cue && cueClock >= nextCue && CUES[season]) {
        playCue(pick(CUES[season].filter(id => id !== lastCue)));
      }
    }
    function paintBand(g, width, pixel=1) {
      if (!cue || reduced || fxOff || !ambient() || paused() || doc.hidden || destroyed) return;
      const u = debugFrame ?? clamp((cueClock - cue.start)/cue.duration,0,1);
      paintCue(g,width,cue,u,dark,Math.max(1,pixel),drawSleigh);
    }
    async function enableDebug() {
      if (!popup || location.protocol !== "chrome-extension:" || location.pathname !== "/popup.html" ||
          !location.hostname || globalThis.chrome?.runtime?.id !== location.hostname ||
          new URLSearchParams(location.search).get("fxdebug") !== "1") return;
      try {
        const self = await chrome.management?.getSelf?.();
        if (destroyed || self?.id !== location.hostname || self.installType !== "development") return;
        // API chỉ gắn vào controller popup unpacked đã xác nhận, không có trong content script.
        Object.defineProperty(ctl,"debug",{ value: Object.freeze({
          list: () => [...(CUES[season] || [])],
          play(id) { debugFrame = null; return playCue(id); },
          frame(fraction) {
            if (!cue || !Number.isFinite(fraction) || paused() || reduced || fxOff || doc.hidden || destroyed) return false;
            debugFrame = clamp(fraction,0,1); drawStrip(0); return true;
          },
          resume() { debugFrame = null; }
        })});
      } catch { /* thiếu management.getSelf: không bật */ }
    }

    // ── kích thước ──
    let W = 1, H = 1, D = 1, FD = 1, sW = 0, sH = 0, sLeft = 0, sTop = 0, tabs = null, measureTick = 0;
    function fit(c, w, h) {
      const pw = Math.max(1, Math.round(w * D)), ph = Math.max(1, Math.round(h * D));
      if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; return true; }
      return false;
    }
    let stripStatic = null;
    function measure() {
      D = Math.min(popup ? 2 : 1.5, Math.max(1, globalThis.devicePixelRatio || 1));
      W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);
      const full = D; D = Math.min(D, 1.5); fit(front, W, H); FD = D; D = full;
      if (back) fit(back, W, H);
      measureStrip(true);
      if (popup) {
        const tb = doc.querySelector("body > nav.tabs, .tabs");
        const r = tb && tb.getBoundingClientRect();
        tabs = r && r.width > 0 ? { left: r.left + 6, right: r.right - 6, top: r.top } : null;
        if (tabs && (!cap || cap.length !== Math.ceil((tabs.right - tabs.left) / 2) + 1)) initCap();
      }
    }
    function measureStrip(force) {
      if (!strip) return;
      const r = stripHost.getBoundingClientRect();
      sLeft = r.left; sTop = r.top;
      if (force || Math.abs(r.width - sW) > 0.5 || Math.abs(r.height - sH) > 0.5) {
        sW = r.width; sH = r.height;
        if (sW > 0 && sH > 0) { fit(strip, sW, sH); stripStatic = null; stripDrawn = ""; }
      }
    }

    // ── trạng thái cảnh dải chân ──
    let scene = null, sstate = {}, sceneFor = "", stripDrawn = "";
    function sceneW() { return sW / (sH / 48); }
    function ensureScene() {
      const key = season + "|" + dark + "|" + Math.round(sW) + "x" + Math.round(sH) + "@" + D;
      if (sceneFor === key && stripStatic) return;
      const sameSeason = sceneFor.split("|")[0] === season && sceneFor.split("|")[2] === key.split("|")[2];
      sceneFor = key;
      scene = Scenes[season] || null;
      if (!scene || sW <= 0) { stripStatic = null; return; }
      const Wl = sceneW();
      if (!sameSeason) { sstate = {}; scene.init && scene.init(sstate, Wl); }
      const k = (sH / 48) * D, mk = fn => { if (!fn) return null; const c = canvasEl(strip.width, strip.height), g = c.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); fn(g, Wl, dark); return c; };
      stripStatic = { back: mk(scene.back), front: mk(scene.front) };
    }

    // ── hạt ──
    const parts = [], fx = [];
    let wind = 0, windTarget = 0, gustAt = 4, t = 0, cap = null, capFloor = 0;
    function initCap() { const n = Math.ceil((tabs.right - tabs.left) / 2) + 1; cap = new Float32Array(n); for (let i = 0; i < n; i++) cap[i] = 0.8 + 0.7 * Math.sin(i * 0.3) * Math.sin(i * 0.07 + 1) + 0.6; capFloor = 0.5; }
    function targetCounts() {
      const out = {};
      if (season === "none" || fxOff) return out;
      const k = density * (reduced ? 0.22 : 1);
      for (const [kind, n] of POP[season] || []) out[kind] = n > 0 && k > 0 ? Math.max(1, Math.round(n * k)) : 0;
      return out;
    }
    function populate(initial) {
      const want = targetCounts(), have = {};
      for (const p of parts) if (!p.dead && !p.leaving) have[p.kind] = (have[p.kind] || 0) + 1;
      for (const p of parts) if (!p.dead && !(p.kind in want)) p.leaving = true;      // mùa cũ: rơi nốt rồi thôi
      for (const kind in want) {
        for (let i = have[kind] || 0; i < want[kind]; i++) {
          const p = {}; spawn(p, kind, W, H, initial, season, ctx); parts.push(p);
        }
      }
    }
    const ctx = { page: !popup };

    function landY(x) { // đáy để tuyết đọng (toạ độ khung nhìn) – chỉ popup, mùa tuyết
      if (!strip || sW <= 0 || !sstate.drift) return Infinity;
      const k = sH / 48, lx = (x - sLeft) / k, i = clamp(Math.round(lx / 2), 0, sstate.drift.length - 1);
      return sTop + (GROUND - sstate.drift[i]) * k;
    }
    function deposit(x, amt) {
      const k = sH / 48, lx = (x - sLeft) / k, i = Math.round(lx / 2), h = sstate.drift;
      if (!h || i < 0 || i >= h.length) return;
      for (let j = -2; j <= 2; j++) { const q = i + j; if (q >= 0 && q < h.length) h[q] = Math.min(7.5, h[q] + amt * (1 - Math.abs(j) * 0.3)); }
    }

    function updateParts(dt) {
      const snowy = SNOWY.has(season) && !fxOff;
      // gió giật
      gustAt -= dt;
      if (gustAt <= 0) { windTarget = windTarget !== 0 && R() < 0.6 ? 0 : (R() < 0.5 ? -1 : 1) * rnd(0.5, 1.3); gustAt = windTarget ? rnd(2, 4.5) : rnd(6, 13); }
      wind += (windTarget + Math.sin(t * 0.07) * 0.2 - wind) * Math.min(1, dt * 0.7);
      for (const p of parts) {
        if (p.dead) continue;
        if (p.wait > 0) { p.wait -= dt; continue; }
        p.age += dt;
        switch (p.kind) {
          case "flake": {
            p.y += p.vy * dt * (reduced ? 0.6 : 1);
            p.x += (wind * 24 + 3) * p.z * dt + Math.cos(p.age * p.freq + p.ph) * p.amp * p.freq * dt;
            p.rot += p.vr * dt;
            if (popup && snowy && tabs && cap && p.y >= tabs.top - 1 && p.y <= tabs.top + 3 && p.x > tabs.left && p.x < tabs.right && !p.passed) {
              p.passed = true;
              if (R() < 0.3) { const i = Math.round((p.x - tabs.left) / 2); for (let j = -1; j <= 1; j++) if (cap[i + j] != null) cap[i + j] = Math.min(4, cap[i + j] + 0.18 * p.z); p.dead = true; break; }
            }
            if (popup && snowy && p.y >= landY(p.x)) { deposit(p.x, 0.12 * p.z + 0.04); p.dead = true; }
            break;
          }
          case "mai": case "dao": case "petal": case "leaf": case "confetti":
            p.y += p.vy * dt * (reduced ? 0.6 : 1);
            p.x += (wind * 18 + 2) * dt + Math.cos(p.age * p.freq + p.ph) * p.amp * p.freq * dt;
            p.rot += p.vr * dt;
            break;
          case "bubble":
            if (p.pop > 0) { p.pop += dt; if (p.pop > 0.35) p.dead = true; break; }
            p.y += p.vy * dt; p.x += Math.cos(p.age * p.freq + p.ph) * p.amp * p.freq * dt + wind * 5 * dt;
            if (p.y < p.popAt) p.pop = 0.001;
            break;
          case "starlantern":
            p.y += p.vy * dt; p.x += Math.cos(p.age * p.freq + p.ph) * p.amp * p.freq * dt + wind * 4 * dt;
            if (p.y < -30) p.dead = true;
            break;
          case "butterfly": {
            p.life -= dt;
            const cx = W / 2 - p.x, cy = H * 0.5 - p.y;
            let turn = Math.sin(p.age * 0.9 + p.ph) * 1.3;
            if (p.life > 0 && (p.x < 30 || p.x > W - 30 || p.y < 40 || p.y > H - 70)) { const want = Math.atan2(cy, cx); let dA = want - p.heading; dA = Math.atan2(Math.sin(dA), Math.cos(dA)); turn += dA * 2; }
            p.heading += turn * dt;
            const flutter = 0.65 + 0.35 * Math.sin(p.age * 6);
            p.x += Math.cos(p.heading) * p.speed * flutter * dt; p.y += Math.sin(p.heading) * p.speed * flutter * dt + Math.sin(p.age * 5) * 6 * dt;
            if (p.life <= 0 && (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20)) p.dead = true;
            break;
          }
          case "bat":
            p.x += p.vx * dt; p.y += Math.sin(p.age * 3 + p.ph) * 18 * dt;
            if ((p.dir > 0 && p.x > W + 30) || (p.dir < 0 && p.x < -30)) p.dead = true;
            break;
        }
        if (!p.dead && p.kind !== "starlantern" && p.kind !== "butterfly" && p.kind !== "bat" && p.kind !== "bubble" && (p.y > H + 20 || p.x < -60 || p.x > W + 60)) p.dead = true;
      }
      // hồi sinh / dọn
      const want = targetCounts(), alive = {};
      for (const p of parts) if (!p.dead && !p.leaving) alive[p.kind] = (alive[p.kind] || 0) + 1;
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        if (!p.dead) continue;
        if (!p.leaving && (alive[p.kind] || 0) < (want[p.kind] || 0)) { spawn(p, p.kind, W, H, false, season, ctx); alive[p.kind] = (alive[p.kind] || 0) + 1; }
        else parts.splice(i, 1);
      }
      for (const kind in want) for (let n = alive[kind] || 0; n < want[kind]; n++) { const p = {}; spawn(p, kind, W, H, false, season, ctx); parts.push(p); }
      if (cap && SNOWY.has(season)) for (let i = 0; i < cap.length; i++) if (cap[i] > capFloor) cap[i] -= dt * 0.03;
    }

    function blit(g, img, x, y, s, rot, sx, sy, a) {
      const cs = Math.cos(rot), sn = Math.sin(rot);
      g.globalAlpha = a;
      g.setTransform(D * cs * sx, D * sn * sx, -D * sn * sy, D * cs * sy, D * x, D * y);
      g.drawImage(img, -s / 2, -s / 2, s, s);
    }
    function drawParts(g) {
      for (const p of parts) {
        if (p.dead || p.wait > 0) continue;
        const fade = p.leaving ? 0.85 : 1;
        switch (p.kind) {
          case "flake":
            if (p.star) blit(g, flakeStar(dark), p.x, p.y, p.size, p.rot, 1, 1, p.alpha * fade);
            else { g.globalAlpha = p.alpha * fade; g.setTransform(D, 0, 0, D, 0, 0); g.drawImage(flakeDot(dark), p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
            break;
          case "mai": case "dao":
            blit(g, blossom(p.kind), p.x, p.y, p.size, p.rot, Math.cos(p.age * p.tumble + p.ph) * 0.6 + 0.4 * Math.sign(Math.cos(p.age * p.tumble + p.ph) || 1), 1, p.alpha * fade);
            break;
          case "petal":
            blit(g, petal(p.col), p.x, p.y, p.size, p.rot, Math.cos(p.age * p.tumble + p.ph), 1, p.alpha * fade);
            break;
          case "leaf":
            blit(g, leaf(p.col, p.shape), p.x, p.y, p.size, p.rot, Math.cos(p.age * p.tumble + p.ph), 1, p.alpha * fade);
            break;
          case "confetti": {
            const cs = Math.cos(p.rot), sn = Math.sin(p.rot), fl = Math.cos(p.age * p.tumble + p.ph);
            g.globalAlpha = p.alpha * fade; g.fillStyle = fl > 0 ? p.col : shade(p.col, -0.25);
            g.setTransform(D * cs, D * sn, -D * sn * fl, D * cs * fl, D * p.x, D * p.y);
            g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            break;
          }
          case "starlantern": {
            const fadeIn = Math.min(1, p.age / 2), fadeTop = clamp((p.y - 20) / 80, 0, 1);
            blit(g, starLantern(p.col), p.x, p.y, p.size * 1.6, Math.sin(p.age * 0.8 + p.ph) * 0.15, 1, 1, p.alpha * fadeIn * fadeTop * fade);
            break;
          }
          case "bubble": {
            const fadeIn = Math.min(1, p.age / 1.2);
            if (p.pop > 0) { // vỡ: vòng nở ra rồi tan
              const u = p.pop / 0.35; g.setTransform(D, 0, 0, D, 0, 0); g.globalAlpha = (1 - u) * 0.7;
              g.strokeStyle = dark ? "#bfe9ff" : "#6fb7e0"; g.lineWidth = 0.8;
              for (let k = 0; k < 6; k++) { const a = k * TAU / 6, r0 = p.size * 0.5 * (1 + u), r1 = r0 + 2; g.beginPath(); g.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0); g.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1); g.stroke(); }
            } else blit(g, bubble(dark), p.x, p.y, p.size, Math.sin(p.age) * 0.3, 1 + Math.sin(p.age * 3) * 0.04, 1 - Math.sin(p.age * 3) * 0.04, p.alpha * fadeIn * fade);
            break;
          }
          case "butterfly": drawButterfly(g, p, fade); break;
          case "bat": drawBat(g, p, fade); break;
        }
      }
      g.globalAlpha = 1; g.setTransform(D, 0, 0, D, 0, 0);
    }
    function drawButterfly(g, p, fade) {
      const flap = Math.abs(Math.sin(p.age * (reduced ? 4 : 13))) * 0.85 + 0.15, s = p.size / 10;
      const cs = Math.cos(p.heading + Math.PI / 2), sn = Math.sin(p.heading + Math.PI / 2);
      g.setTransform(D * cs * s, D * sn * s, -D * sn * s, D * cs * s, D * p.x, D * p.y);
      g.globalAlpha = p.alpha * fade;
      for (const side of [-1, 1]) {
        g.fillStyle = p.col[0];
        g.beginPath(); g.ellipse(side * 3.2 * flap, -1.8, 3.4 * flap + 0.3, 2.8, side * 0.5, 0, TAU); g.fill();
        g.fillStyle = p.col[1];
        g.beginPath(); g.ellipse(side * 2.4 * flap, 2.2, 2.4 * flap + 0.3, 2, -side * 0.4, 0, TAU); g.fill();
      }
      g.fillStyle = "#3b2f2f"; g.fillRect(-0.5, -3, 1, 6.5);
      g.strokeStyle = "#3b2f2f"; g.lineWidth = 0.4; g.beginPath(); g.moveTo(0, -3); g.lineTo(-1.2, -5); g.moveTo(0, -3); g.lineTo(1.2, -5); g.stroke();
    }
    function drawBat(g, p, fade) {
      const flap = Math.sin(p.age * (reduced ? 5 : 16)), s = p.size / 12;
      g.setTransform(D * s * p.dir, 0, 0, D * s, D * p.x, D * p.y);
      g.globalAlpha = p.alpha * fade;
      g.fillStyle = dark ? "#0b0614" : "#3b2357";
      g.beginPath(); g.moveTo(0, -1);
      const wy = -3 - flap * 4;
      g.quadraticCurveTo(-4, wy - 1, -9, wy); g.quadraticCurveTo(-7.5, wy + 2.5, -6, wy + 3); g.quadraticCurveTo(-4.5, wy + 2, -3.5, 2);
      g.lineTo(0, 1.5); g.lineTo(3.5, 2);
      g.quadraticCurveTo(4.5, wy + 2, 6, wy + 3); g.quadraticCurveTo(7.5, wy + 2.5, 9, wy); g.quadraticCurveTo(4, wy - 1, 0, -1); g.fill();
      g.beginPath(); g.ellipse(0, 0.2, 1.8, 2.3, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(-1.4, -1.4); g.lineTo(-1, -3.2); g.lineTo(-0.3, -1.8); g.moveTo(1.4, -1.4); g.lineTo(1, -3.2); g.lineTo(0.3, -1.8); g.fill();
      g.fillStyle = "#ffcf3f"; g.fillRect(-1, -0.6, 0.6, 0.6); g.fillRect(0.4, -0.6, 0.6, 0.6);
    }
    function drawCap(g) {
      if (!cap || !tabs || !SNOWY.has(season) || fxOff) return;
      const n = cap.length, y0 = tabs.top + 0.5;
      g.setTransform(D, 0, 0, D, 0, 0); g.globalAlpha = dark ? 0.92 : 1;
      g.beginPath(); g.moveTo(tabs.left - 2, y0 + 1);
      for (let i = 0; i < n; i++) {
        const x = tabs.left + i * 2, edgeK = Math.min(1, i / 6, (n - 1 - i) / 6);
        g.lineTo(x, y0 - cap[i] * edgeK);
      }
      g.lineTo(tabs.right + 2, y0 + 1); g.closePath();
      g.fillStyle = dark ? "#e2ecf8" : "#ffffff"; g.fill();
      g.strokeStyle = dark ? "rgba(255,255,255,.4)" : "rgba(140,170,210,.7)"; g.lineWidth = 0.6; g.stroke();
      g.globalAlpha = 1;
    }
    // Đèn góc vẫn đung đưa riêng, chỉ dựng gradient + nan đèn một lần ở 2×.
    function cornerLight(g, y, r, col) {
      const lamp = sprite("corner:"+r+col+dark, 80, c => {
        c.setTransform(2,0,0,2,40,30);
        lanternRound(c,0,0,r,col,true,dark);
      });
      g.drawImage(lamp,-20,y-15,40,40);
    }
    function drawCorners(g) {
      if (!corners || fxOff || !(season === "tet" || season === "newyear")) return;
      g.setTransform(D, 0, 0, D, 0, 0);
      for (const [x, ph] of [[6.5, 0], [W - 6.5, 1.7]]) {
        const a = reduced ? 0 : Math.sin(t * 1.25 + ph) * 0.09 + wind * 0.025;
        g.save(); g.translate(x, 0); g.rotate(a);
        line(g, 0, 0, 0, 4.5, "#b45309", 0.8);
        cornerLight(g, 4.5, 8.4, "#e0242f");
        line(g, 0, 18, 0, 22, "#b45309", 0.7);
        g.rotate(reduced ? 0 : Math.sin(t * 1.6 + ph + 1) * 0.08);
        cornerLight(g, 22, 6.4, season === "newyear" ? "#f59e0b" : "#ef3b2f");
        g.restore();
      }
    }

    // ── lớp nền phía sau nội dung (chỉ popup): mặt trời, mây, chim, trăng, pháo hoa… ──
    let bstate = null;
    function initBack() {
      const rr = seeded(5 + SEASONS.indexOf(season));
      bstate = {
        stars: Array.from({ length: 46 }, (_, i) => ({ x: rr() * W, y: i < 34 ? rr() * 104 : 104 + rr() * (H - 160), r: 0.5 + rr() * 1.1, ph: rr() * TAU, f: 0.8 + rr() * 2 })),
        clouds: Array.from({ length: 3 }, (_, i) => ({ x: rr() * W, y: 4 + rr() * 30, w: 46 + rr() * 30, v: 3 + rr() * 4 })),
        birds: [], shells: [], next: 1.2, shoot: null, shootAt: 6 + rr() * 10, sleighAt: 4, sleigh: null,
      };
      const nb = season === "summer" ? 3 : season === "spring" ? 3 : 0;
      for (let i = 0; i < nb; i++) bstate.birds.push(newBird(true));
    }
    function newBird(initial) {
      const swallow = season === "spring";
      return { x: initial ? rnd(0, W) : -20, y: rnd(6, 46), v: swallow ? rnd(38, 55) : rnd(14, 22), s: swallow ? rnd(5, 6.5) : rnd(5.5, 8), ph: R() * TAU, wait: initial ? 0 : rnd(1, 8), swallow };
    }
    function drawSun(g, x, y, r, col, rayCol) {
      g.globalAlpha = 1;
      const gl = g.createRadialGradient(x, y, r * 0.5, x, y, r * 3.4);
      gl.addColorStop(0, withAlpha(rayCol, 0.42)); gl.addColorStop(1, withAlpha(rayCol, 0));
      g.fillStyle = gl; g.beginPath(); g.arc(x, y, r * 3.4, 0, TAU); g.fill();
      const rot = reduced ? 0 : t * 0.08;
      g.fillStyle = withAlpha(rayCol, 0.22);
      g.beginPath();
      for (let i = 0; i < 12; i++) { const a = rot + i * TAU / 12; g.moveTo(x + Math.cos(a - 0.09) * r * 1.2, y + Math.sin(a - 0.09) * r * 1.2); g.lineTo(x + Math.cos(a) * r * 3, y + Math.sin(a) * r * 3); g.lineTo(x + Math.cos(a + 0.09) * r * 1.2, y + Math.sin(a + 0.09) * r * 1.2); }
      g.fill();
      const dg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      dg.addColorStop(0, shade(col, 0.45)); dg.addColorStop(1, col);
      g.fillStyle = dg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    function drawMoon(g, x, y, r, full, tint) {
      const gl = g.createRadialGradient(x, y, r * 0.6, x, y, r * 3.2);
      gl.addColorStop(0, withAlpha(tint, dark ? 0.35 : 0.3)); gl.addColorStop(1, withAlpha(tint, 0));
      g.fillStyle = gl; g.beginPath(); g.arc(x, y, r * 3.2, 0, TAU); g.fill();
      const dg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
      dg.addColorStop(0, "#fffbe8"); dg.addColorStop(1, tint);
      g.fillStyle = dg;
      if (full) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      else { // trăng lưỡi liềm: hình tròn trừ hình tròn lệch
        g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
        g.beginPath(); g.rect(x - r - 1, y - r - 1, 2 * r + 2, 2 * r + 2); g.arc(x - r * 0.48, y - r * 0.22, r * 0.88, 0, TAU); g.fill("evenodd");
        g.restore();
      }
      if (full) {
        g.fillStyle = "rgba(180,150,90,.25)";
        for (const [dx, dy, rr] of [[-0.35, -0.2, 0.22], [0.3, 0.25, 0.16], [0.1, -0.45, 0.12], [-0.1, 0.4, 0.1]]) { g.beginPath(); g.arc(x + dx * r, y + dy * r, rr * r, 0, TAU); g.fill(); }
        // cây đa và chú Cuội (bóng mờ)
        g.fillStyle = "rgba(150,120,70,.28)";
        g.fillRect(x + r * 0.05, y + r * 0.05, r * 0.1, r * 0.45);
        g.beginPath(); g.arc(x + r * 0.1, y - r * 0.05, r * 0.28, 0, TAU); g.arc(x + r * 0.32, y + r * 0.05, r * 0.18, 0, TAU); g.fill();
        g.beginPath(); g.arc(x - r * 0.25, y + r * 0.32, r * 0.07, 0, TAU); g.fill(); g.fillRect(x - r * 0.3, y + r * 0.38, r * 0.1, r * 0.16);
      }
    }
    function drawCloud(g, c, a) {
      g.globalAlpha = a; g.drawImage(cloudSprite(dark), c.x - c.w / 2, c.y - c.w * 0.3, c.w, c.w * 0.62);
    }
    function drawBird(g, b) {
      const flap = reduced ? 0.5 : Math.sin(t * (b.swallow ? 9 : 5) + b.ph), s = b.s;
      g.strokeStyle = dark ? "rgba(210,225,245,.75)" : (b.swallow ? "#24324d" : "#5b6b80");
      g.fillStyle = g.strokeStyle; g.lineWidth = b.swallow ? 1 : 1.1; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath();
      g.moveTo(b.x - s, b.y - flap * s * 0.45); g.quadraticCurveTo(b.x - s * 0.45, b.y - s * 0.35 - flap * s * 0.2, b.x, b.y);
      g.quadraticCurveTo(b.x + s * 0.45, b.y - s * 0.35 - flap * s * 0.2, b.x + s, b.y - flap * s * 0.45);
      g.stroke();
      if (b.swallow) { g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - s * 0.7, b.y + s * 0.45); g.moveTo(b.x, b.y); g.lineTo(b.x - s * 0.75, b.y + s * 0.1); g.stroke(); }
    }
    function drawBack(g, dt) {
      g.setTransform(D, 0, 0, D, 0, 0);
      g.clearRect(0, 0, W, H);
      if (season === "none" || fxOff) return;
      if (!bstate) initBack();
      const B = bstate;
      if (dark) {
        for (const s of B.stars) {
          const a = reduced ? 0.6 : 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * s.f + s.ph));
          g.globalAlpha = a * (s.y > 110 ? 0.5 : 1); g.fillStyle = "#dbe8ff"; g.fillRect(s.x, s.y, s.r, s.r);
          if (s.r > 1.35) { g.globalAlpha = a * 0.5; g.fillRect(s.x - 1.5, s.y + s.r / 2 - 0.25, s.r + 3, 0.5); g.fillRect(s.x + s.r / 2 - 0.25, s.y - 1.5, 0.5, s.r + 3); }
        }
        g.globalAlpha = 1;
        if (!reduced) { // sao băng
          B.shootAt -= dt;
          if (!B.shoot && B.shootAt <= 0) { B.shoot = { x: rnd(W * 0.3, W), y: rnd(2, 30), t: 0 }; B.shootAt = rnd(14, 28); }
          if (B.shoot) {
            const s = B.shoot; s.t += dt; const u = s.t / 0.9;
            if (u > 1) B.shoot = null;
            else { const x = s.x - u * 90, y = s.y + u * 40, gr = g.createLinearGradient(x, y, x + 22, y - 10); gr.addColorStop(0, `rgba(255,255,255,${1 - u})`); gr.addColorStop(1, "rgba(255,255,255,0)"); g.strokeStyle = gr; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 22, y - 10); g.stroke(); }
          }
        }
      }
      const cornerX = W - 2, cornerY = 2;
      switch (season) {
        case "summer": if (dark) drawMoon(g, W - 34, 18, 9, false, "#fff1c4"); else drawSun(g, cornerX - 4, cornerY + 2, 22, "#ffc93c", "#ffb800"); break;
        case "spring": if (dark) drawMoon(g, W - 34, 18, 8, false, "#f3efff"); else drawSun(g, cornerX - 4, cornerY, 17, "#ffe27a", "#ffd23f"); break;
        case "autumn": if (dark) drawMoon(g, W - 34, 18, 8, false, "#ffe9b8"); else drawSun(g, cornerX - 4, cornerY, 18, "#ffb347", "#ff9a3c"); break;
        case "moon": drawMoon(g, W * 0.52, 30, 19, true, dark ? "#ffe8a3" : "#ffd977"); break;
        case "halloween": drawMoon(g, W * 0.52, 26, 12, false, "#ffb347"); break;
        case "christmas": case "winter": if (dark) drawMoon(g, W - 34, 18, 8, false, "#eef4ff"); break;
      }
      // mây
      if (!["newyear", "halloween"].includes(season) || !dark) {
        for (const c of B.clouds) {
          c.x += c.v * dt * (reduced ? 0.3 : 1);
          if (c.x - c.w / 2 > W) { c.x = -c.w; c.y = 4 + R() * 30; }
          drawCloud(g, c, dark ? 0.45 : season === "moon" ? 0.8 : 1);
        }
        g.globalAlpha = 1;
      }
      // chim: hải âu (hè), én (xuân)
      for (let i = 0; i < B.birds.length; i++) {
        const b = B.birds[i];
        if (b.wait > 0) { b.wait -= dt; continue; }
        b.x += b.v * dt * (reduced ? 0.4 : 1);
        if (b.swallow && !reduced) b.y += Math.sin(t * 1.4 + b.ph) * 12 * dt;
        if (b.x > W + 20) B.birds[i] = newBird(false);
        else drawBird(g, b);
      }
      // diều sáo mùa xuân
      if (season === "spring") drawKite(g, W * 0.53 + (reduced ? 0 : Math.sin(t * 0.45) * 7), 20 + (reduced ? 0 : Math.sin(t * 0.8) * 3));
      // xe tuần lộc bay ngang (Giáng sinh)
      if (season === "christmas" && !reduced) {
        B.sleighAt -= dt;
        if (!B.sleigh && B.sleighAt <= 0) { B.sleigh = { x: W + 40, y: rnd(12, 30) }; B.sleighAt = rnd(40, 70); }
        if (B.sleigh) {
          const s = B.sleigh; s.x -= 55 * dt; const y = s.y + Math.sin(t * 2) * 2;
          drawSleigh(g, s.x, y);
          if (s.x < -80) B.sleigh = null;
        }
      }
      // pháo hoa sau tiêu đề (Tết, Năm mới)
      if ((season === "tet" || season === "newyear") && !reduced) {
        B.next -= dt;
        if (B.next <= 0) { B.next = season === "newyear" ? rnd(0.9, 2.2) : rnd(3.5, 7); B.shells.push(newShell(rnd(60, W - 60), rnd(10, 40), H * 0.16, season)); }
        g.globalCompositeOperation = dark ? "lighter" : "source-over";
        stepShells(g, B.shells, dt, 1.05);
        g.globalCompositeOperation = "source-over";
      }
      g.globalAlpha = 1;
    }
    function drawKite(g, x, y) {
      const tilt = reduced ? 0 : Math.sin(t * 0.9) * 0.12;
      g.strokeStyle = dark ? "rgba(200,210,230,.45)" : "rgba(90,100,120,.45)"; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(x, y + 8); g.quadraticCurveTo(x - 14, y + 30, x - 30, y + 60); g.stroke();
      g.save(); g.translate(x, y); g.rotate(tilt);
      const q = [["#ef4444", 0, -9, 7, 0], ["#facc15", 7, 0, 0, 9], ["#f97316", 0, 9, -7, 0], ["#fde047", -7, 0, 0, -9]];
      for (const [col, x1, y1, x2, y2] of q) { g.fillStyle = dark ? shade(col, -0.2) : col; g.beginPath(); g.moveTo(0, 0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath(); g.fill(); }
      line(g, 0, -9, 0, 9, "rgba(120,60,20,.6)", 0.5); line(g, -7, 0, 7, 0, "rgba(120,60,20,.6)", 0.5);
      g.strokeStyle = dark ? "rgba(230,200,120,.7)" : "#b45309"; g.lineWidth = 0.7; g.beginPath(); g.moveTo(0, 9);
      for (let i = 1; i <= 10; i++) g.lineTo(Math.sin(t * 3 + i * 0.8) * 2.2 * (reduced ? 0 : 1) + i * 0.4, 9 + i * 2.2);
      g.stroke();
      for (const i of [3, 6, 9]) { const bx = Math.sin(t * 3 + i * 0.8) * 2.2 * (reduced ? 0 : 1) + i * 0.4, by = 9 + i * 2.2; g.fillStyle = i % 2 ? "#ef4444" : "#3b82f6"; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx - 2, by - 1.2); g.lineTo(bx - 2, by + 1.2); g.closePath(); g.moveTo(bx, by); g.lineTo(bx + 2, by - 1.2); g.lineTo(bx + 2, by + 1.2); g.closePath(); g.fill(); }
      g.restore();
    }
    function drawSleigh(g, x, y) {
      const col = dark ? "rgba(225,232,255,.85)" : "rgba(52,68,98,.8)";
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 0.8; g.lineCap = "round";
      for (const dx of [0, 14]) { // tuần lộc
        const rx = x + dx, leg = Math.sin(t * 10 + dx) * 1.2;
        g.beginPath(); g.ellipse(rx, y, 4, 1.7, 0, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(rx - 3, y); g.lineTo(rx - 5, y - 3); g.stroke();
        g.beginPath(); g.ellipse(rx - 5.4, y - 3.5, 1.4, 1, -0.4, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(rx - 5, y - 4.3); g.lineTo(rx - 4.4, y - 6.6); g.moveTo(rx - 4.7, y - 5.6); g.lineTo(rx - 3.4, y - 6.4); g.stroke();
        g.beginPath(); g.moveTo(rx - 2.5, y + 1); g.lineTo(rx - 3.5 - leg, y + 3.6); g.moveTo(rx + 2.5, y + 1); g.lineTo(rx + 3.5 + leg, y + 3.6); g.stroke();
      }
      g.beginPath(); g.moveTo(x - 5.6, y - 3.2); g.lineTo(x - 7, y - 3.4); g.stroke();
      g.fillStyle = "#ff4d4d"; g.beginPath(); g.arc(x - 6.8, y - 3.4, 0.8, 0, TAU); g.fill();
      g.strokeStyle = col; g.lineWidth = 0.4; g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + 26, y + 1); g.stroke();
      g.fillStyle = col; // xe trượt + túi quà
      g.beginPath(); g.moveTo(x + 26, y - 2); g.lineTo(x + 36, y - 2); g.lineTo(x + 36, y + 2.5); g.lineTo(x + 27, y + 2.5); g.closePath(); g.fill();
      g.beginPath(); g.arc(x + 33, y - 3.6, 2.6, 0, TAU); g.fill();
      g.beginPath(); g.arc(x + 29, y - 3.6, 1.4, 0, TAU); g.fill();
      g.lineWidth = 0.7; g.beginPath(); g.moveTo(x + 25, y + 4); g.lineTo(x + 37, y + 4); g.quadraticCurveTo(x + 39, y + 4, x + 39, y + 2); g.stroke();
      g.fillStyle = dark ? "#ffd23f" : "#f59e0b";
      for (let i = 0; i < 5; i++) { const a = 0.6 - i * 0.11; g.globalAlpha = a; g.fillRect(x + 40 + i * 4 + Math.sin(t * 8 + i) * 0.8, y + 1 + Math.sin(t * 5 + i) * 1.5, 1, 1); }
      g.globalAlpha = 1;
    }
    function newShell(tx, ty, fromY, kind) {
      const pal = kind === "tet" ? (dark ? ["#ff3b3b", "#ffc21a", "#ff6fa5"] : ["#e11d2e", "#e69500", "#e0457b"])
        : dark ? ["#ff4d6d", "#ffd23f", "#3ddc84", "#4dabff", "#ff8ad8", "#b197fc"] : ["#e11d48", "#e08a00", "#16a34a", "#2563eb", "#db2777", "#7c3aed"];
      return { x: tx + rnd(-10, 10), y: fromY, tx, ty, t: 0, dur: 0.6 + R() * 0.25, boom: false, sparks: [], col: pick(pal), col2: pick(pal), n: kind === "tet" ? 32 : 40 };
    }
    function stepShells(g, shells, dt, scale) {
      for (let i = shells.length - 1; i >= 0; i--) {
        const s = shells[i];
        if (!s.boom) {
          s.t += dt;
          const u = Math.min(1, s.t / s.dur), y = s.y + (s.ty - s.y) * (1 - (1 - u) * (1 - u)), x = s.x + (s.tx - s.x) * u;
          g.globalAlpha = 0.9; g.fillStyle = dark ? "#fff3c4" : "#b45309"; g.fillRect(x - 0.6, y - 0.6, 1.2, 2.4);
          g.globalAlpha = 0.35; g.fillRect(x - 0.4, y + 2, 0.8, 4);
          if (u >= 1) {
            s.boom = true;
            for (let k = 0; k < s.n; k++) { const a = k / s.n * TAU + R() * 0.1, v = (34 + R() * 26) * scale; s.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, dur: 1.1 + R() * 0.6, col: k % 3 ? s.col : s.col2 }); }
          }
          continue;
        }
        let alive = 0;
        for (const p of s.sparks) {
          if (p.life <= 0) continue;
          alive++;
          p.vx *= Math.pow(0.18, dt); p.vy = p.vy * Math.pow(0.18, dt) + 26 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt / p.dur;
          const a = Math.max(0, p.life);
          const lw = s.big ? 2 : 1.4, gs = s.big ? 10 : 7;
          g.globalAlpha = a; g.strokeStyle = p.col; g.lineWidth = lw;
          g.beginPath(); g.moveTo(p.x - p.vx * 0.07, p.y - p.vy * 0.07); g.lineTo(p.x, p.y); g.stroke();
          if (a > 0.3) { g.globalAlpha = a * (dark ? 0.7 : 0.22); g.drawImage(glow(p.col), p.x - gs / 2, p.y - gs / 2, gs, gs); }
        }
        if (!alive) shells.splice(i, 1);
      }
      g.globalAlpha = 1;
    }

    // ── nổ hiệu ứng (lên cấp, trứng phục sinh) ──
    function burst(kind, x, y) {
      if (destroyed || paused() || reduced || doc.hidden) return false;
      if (x && typeof x === "object" && x.getBoundingClientRect) { const r = x.getBoundingClientRect(); y = r.top + r.height / 2; x = r.left + r.width / 2; }
      x = Number.isFinite(x) ? x : W / 2; y = Number.isFinite(y) ? y : H * 0.42;
      const few = reduced ? 0.25 : 1, add = p => { p.age = 0; fx.push(p); };
      switch (kind) {
        case "fireworks": {
          const shells = reduced ? 1 : 3;
          for (let i = 0; i < shells; i++) { const sh = newShell(x + (i ? rnd(-70, 70) : 0), y + (i ? rnd(-40, 25) : 0), H + 6, "newyear"); sh.n = 48; sh.big = true; add({ kind: "shellwait", wait: i * 0.35, shell: sh }); }
          break;
        }
        case "hearts":
          for (let i = 0; i < Math.round(16 * few); i++) add({ kind: "heart", x: x + rnd(-14, 14), y: y + rnd(-6, 6), vx: rnd(-34, 34), vy: rnd(-90, -45), life: rnd(1.5, 2.4), s: rnd(9, 16), ph: R() * TAU, col: pick(["#ff4d6d", "#ff8fab", "#f43f5e", "#fb7185"]) });
          break;
        case "snowpuff":
          for (let i = 0; i < Math.round(44 * few); i++) { const a = R() * TAU, v = rnd(50, 170); add({ kind: "puff", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life: rnd(1.9, 2.9), s: rnd(5, 11), ph: R() * TAU, star: R() < 0.5, rot: R() * TAU }); }
          break;
        case "coins":
          for (let i = 0; i < Math.round(14 * few); i++) add({ kind: "coin", x: x + rnd(-6, 6), y, vx: rnd(-95, 95), vy: rnd(-280, -170), life: rnd(1.3, 1.8), s: rnd(10, 14), ph: R() * TAU, floor: y + rnd(30, 70), bounced: false });
          break;
        case "stars": case "sparkle":
          for (let i = 0; i < Math.round(26 * few); i++) { const a = R() * TAU, v = rnd(40, 140); add({ kind: "star", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.9, 1.6), s: rnd(4, 8), col: pick(dark ? ["#ffd23f", "#fff3a3", "#7cf0ff", "#ff8ad8"] : ["#f5b301", "#f59e0b", "#06b6d4", "#ec4899"]) }); }
          break;
        case "petals": case "blossoms":
          for (let i = 0; i < Math.round(24 * few); i++) { const a = R() * TAU, v = rnd(40, 130); add({ kind: "bloom", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rnd(1.6, 2.6), s: rnd(6, 10), ph: R() * TAU, rot: R() * TAU, img: pick(["mai", "dao"]) }); }
          break;
        default: // confetti
          for (let i = 0; i < Math.round(64 * few); i++) { const a = -Math.PI / 2 + rnd(-1.1, 1.1), v = rnd(140, 300); add({ kind: "conf", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(1.6, 2.6), w: rnd(3, 5), h: rnd(5, 8), rot: R() * TAU, vr: rnd(-8, 8), tum: rnd(5, 10), ph: R() * TAU, col: pick(CONFETTI) }); }
      }
      kick();
      return true;
    }
    function stepFx(g, dt) {
      g.setTransform(D, 0, 0, D, 0, 0);
      const shells = [];
      for (let i = fx.length - 1; i >= 0; i--) {
        const p = fx[i];
        if (p.kind === "shellwait") { p.wait -= dt; if (p.wait <= 0) { p.kind = "shell"; } continue; }
        if (p.kind === "shell") { shells.push(p.shell); if (p.shell.boom && !p.shell.sparks.some(s => s.life > 0)) fx.splice(i, 1); continue; }
        p.age += dt;
        const u = p.age / p.life;
        if (u >= 1) { fx.splice(i, 1); continue; }
        const fade = u > 0.7 ? (1 - u) / 0.3 : 1;
        switch (p.kind) {
          case "conf": {
            p.vx *= Math.pow(0.25, dt); p.vy = p.vy * Math.pow(0.25, dt) + 260 * dt; if (p.vy > 70) p.vy = 70;
            p.x += (p.vx + Math.sin(p.age * 4 + p.ph) * 22) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
            const fl = Math.cos(p.age * p.tum + p.ph), cs = Math.cos(p.rot), sn = Math.sin(p.rot);
            g.globalAlpha = fade; g.fillStyle = fl > 0 ? p.col : shade(p.col, -0.25);
            g.setTransform(D * cs, D * sn, -D * sn * fl, D * cs * fl, D * p.x, D * p.y); g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            break;
          }
          case "heart": {
            p.x += (p.vx + Math.sin(p.age * 3 + p.ph) * 20) * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.4, dt);
            const s = p.s * Math.min(1, 0.3 + p.age * 3);
            blit(g, heart(p.col), p.x, p.y, s, Math.sin(p.age * 3 + p.ph) * 0.25, 1, 1, fade);
            break;
          }
          case "puff": {
            p.vx *= Math.pow(0.08, dt); p.vy = p.vy * Math.pow(0.08, dt) + 18 * dt;
            p.x += (p.vx + Math.sin(p.age * 2 + p.ph) * 8) * dt; p.y += p.vy * dt; p.rot += dt;
            if (p.star) blit(g, flakeStar(dark), p.x, p.y, p.s * 1.5, p.rot, 1, 1, fade);
            else { g.globalAlpha = fade; g.setTransform(D, 0, 0, D, 0, 0); g.drawImage(flakeDot(dark), p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
            break;
          }
          case "coin": {
            p.vy += 620 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
            if (!p.bounced && p.vy > 0 && p.y > p.floor) { p.bounced = true; p.vy *= -0.45; p.vx *= 0.6; }
            blit(g, coin(), p.x, p.y, p.s, 0, Math.cos(p.age * 11 + p.ph), 1, fade);
            break;
          }
          case "star": {
            p.vx *= Math.pow(0.1, dt); p.vy *= Math.pow(0.1, dt); p.x += p.vx * dt; p.y += p.vy * dt;
            g.setTransform(D, 0, 0, D, 0, 0); const tw = reduced ? 1 : 0.6 + 0.4 * Math.sin(p.age * 20);
            g.globalAlpha = fade * tw * 0.5; g.drawImage(glow(p.col), p.x - p.s * 1.5, p.y - p.s * 1.5, p.s * 3, p.s * 3);
            g.globalAlpha = fade * tw; g.fillStyle = p.col; starPath(g, p.x, p.y, p.s, p.s * 0.4, -Math.PI / 2 + p.age * 2); g.fill();
            break;
          }
          case "bloom": {
            p.vx *= Math.pow(0.15, dt); p.vy = p.vy * Math.pow(0.15, dt) + 30 * dt;
            p.x += (p.vx + Math.sin(p.age * 2 + p.ph) * 10) * dt; p.y += p.vy * dt; p.rot += dt * 1.5;
            blit(g, blossom(p.img), p.x, p.y, p.s, p.rot, Math.cos(p.age * 2.5 + p.ph), 1, fade);
            break;
          }
        }
      }
      if (shells.length) {
        g.setTransform(D, 0, 0, D, 0, 0);
        g.globalCompositeOperation = dark ? "lighter" : "source-over";
        stepShells(g, shells, dt, 2.5);
        g.globalCompositeOperation = "source-over";
      }
      g.globalAlpha = 1; g.setTransform(D, 0, 0, D, 0, 0);
    }

    // ── vẽ dải chân ──
    function drawStrip(dt) {
      if (!strip) return;
      if (++measureTick % 30 === 0) measureStrip(false);
      if (sW <= 0 || sH <= 0) return;
      ensureScene();
      const still = reduced || fxOff;
      if (still && stripDrawn === sceneFor && stripStatic) return;   // tĩnh: vẽ một lần là đủ
      stripDrawn = still ? sceneFor : "";
      const g = sctx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, strip.width, strip.height);
      if (!scene || !stripStatic) return;
      const Wl = sceneW(), k = (sH / 48) * D;
      sstate.dt = Math.min(0.2, dt || 1 / 30);
      if (scene.snow && !still) settle(sstate, dt);
      if (stripStatic.back) g.drawImage(stripStatic.back, 0, 0);
      g.setTransform(k, 0, 0, k, 0, 0);
      daylight(g, Wl, phase, still ? 0 : t, dark);
      if (scene.mid) scene.mid(g, Wl, still ? 0 : t, dark, sstate, still);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (stripStatic.front) g.drawImage(stripStatic.front, 0, 0);
      g.setTransform(k, 0, 0, k, 0, 0);
      if (scene.top) scene.top(g, Wl, still ? 0 : t, dark, sstate, still);
      if (!still) paintBand(g, Wl, k);
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    }

    // ── vòng lặp ──
    let frontDirty = true;
    const frontStatic = () => (corners && (season === "tet" || season === "newyear")) || (popup && SNOWY.has(season) && !!cap);
    let raf = 0, last = 0, frameMs = 1000 / 30, fc = 0, backDt = 0, stripDt = 0, perf = { n: 0, ms: 0, max: 0, front: 0, back: 0, strip: 0, frontPaints: 0, stripPaints: 0 };
    const paused = () => manual || guarded || !ready;
    const ambient = () => season !== "none" && !fxOff;
    function wantLoop() { return !reduced && !destroyed && !paused() && !doc.hidden && (ambient() || fx.length > 0); }
    function frame(now) {
      raf = 0;
      if (!wantLoop()) { idle(); return; }
      // Trên Edusoft, Roam gọi nhịp chung. Không chạy thêm rAF toàn màn hình.
      if (!quietWeather) raf = requestAnimationFrame(frame);
      if (now - last < frameMs - 4) return;
      const dt = Math.min(0.1, last ? (now - last) / 1000 : 1 / 30);
      last = now; t += dt;
      const t0 = performance.now();
      if (ambient()) { stepCue(now); updateParts(dt); }
      const g = fctx;
      // Lớp trước chỉ vẽ lại khi có gì để vẽ (đỡ phải đẩy cả khung hình lên khi trống, vd. mùa hè).
      const show = fx.length > 0 || (ambient() && (frontStatic() || parts.some(p => !p.dead && !(p.wait > 0))));
      // Chạy mô phỏng ở nhịp gốc; chỉ raster lại mưa/tuyết chậm ở 15 Hz (popup)
      // hoặc 8 Hz (trang lớn), 5–10 Hz trên Edusoft. Burst vẫn vẽ mỗi nhịp.
      const ambientTick = fc % (popup || quietWeather ? 2 : 3) === 0;
      if ((show || frontDirty) && (fx.length || ambientTick || !show || !frontDirty)) {
        perf.frontPaints++;
        const fullD = D; D = FD;            // lớp trước dùng tỉ lệ điểm ảnh ≤ 1,5 (hạt mềm, đỡ tốn)
        g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
        if (ambient()) { drawCap(g); drawParts(g); drawCorners(g); }
        if (fx.length) stepFx(g, dt);
        D = fullD; frontDirty = show;
      }
      const t1 = performance.now();
      // Nền trời và dải chân chuyển động chậm: vẽ 15 khung/giây (pháo hoa, xe tuần lộc, sao băng vẫn 30).
      fc++; backDt += dt; stripDt += dt;
      const B = bstate, busyBack = B && (B.shells.length || B.sleigh || B.shoot);
      if (bctx && (ambientTick || busyBack || !B)) { drawBack(bctx, backDt); backDt = 0; }
      const t2 = performance.now();
      if (strip && (ambientTick || cue)) { drawStrip(stripDt); stripDt = 0; perf.stripPaints++; }
      const t3 = performance.now(), ms = t3 - t0;
      perf.n++; perf.ms += ms; if (ms > perf.max) perf.max = ms;
      perf.front += t1 - t0; perf.back += t2 - t1; perf.strip += t3 - t2;
    }
    function idle() {
      // không còn gì chuyển động: vẽ tĩnh một lần (dải chân) rồi nghỉ
      if (destroyed) return;
      fctx.setTransform(1, 0, 0, 1, 0, 0); fctx.clearRect(0, 0, front.width, front.height);
      if (!paused() && !doc.hidden) {
        if (bctx && (season === "none" || fxOff)) { bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, back.width, back.height); }
        if (reduced && ambient()) {
          if (bctx) drawBack(bctx,0);
          fctx.setTransform(FD,0,0,FD,0,0); drawCap(fctx); drawCorners(fctx);
        }
        drawStrip(0);
      }
    }
    function kick() {
      applyVisibility();
      if (paused() || fxOff || reduced) { resetCue(); fx.length = 0; }
      if (!wantLoop() && raf) { cancelAnimationFrame(raf); raf = 0; }
      frameMs = 1000 / (popup ? 30 : 24);
      if (quietWeather && wantLoop()) { last = 0; return; }
      if (!raf && wantLoop()) { last = 0; raf = requestAnimationFrame(frame); }
      else if (!raf) idle();
    }
    function applyVisibility() {
      const hide = destroyed || paused();
      front.classList.toggle("iu-fx-hidden", hide);
      if (back) back.classList.toggle("iu-fx-hidden", hide || !ambient());
      if (strip) strip.classList.toggle("iu-fx-hidden", hide || season === "none");
      if (band) band.classList.toggle("iu-fx-hidden", hide || season === "none");
    }

    // ── an toàn đăng ký môn ──
    const G = { run: false, start: 0, gotoUntil: 0, timer: 0 };
    const dk = !popup && /[?&]page=dkmonhoc/i.test(globalThis.location?.search || "");
    function evalGuard() {
      clearTimeout(G.timer);
      const now = Date.now(), left = G.start - now, near = left >= -1800000 && left <= 600000;
      guarded = G.run || ((popup || dk) && near) || (dk && G.gotoUntil > now);
      const waits = [];
      if ((popup || dk) && left > 600000) waits.push(left - 600000);
      if ((popup || dk) && left >= -1800000) waits.push(left + 1800001);
      if (dk && G.gotoUntil > now) waits.push(G.gotoUntil - now + 500);
      if (waits.length) G.timer = setTimeout(() => { evalGuard(); kick(); }, Math.min(2147483000, Math.max(500, Math.min(...waits))));
    }
    function readStart(settings) { const v = settings && settings.startTime; return (typeof v === "number" ? v : Date.parse(v || "")) || 0; }
    const area = globalThis.chrome?.storage?.local;
    const onStore = (changes, where) => {
      if (where !== "local" || destroyed) return;
      let touched = false;
      if (changes.eds_run) { G.run = !!changes.eds_run.newValue?.active; touched = true; }
      if (changes.eds_settings) { G.start = readStart(changes.eds_settings.newValue); touched = true; }
      if (changes.eds_goto) { G.gotoUntil = Number(changes.eds_goto.newValue?.until) || 0; touched = true; }
      if (changes.iu_pet) { fxOff = changes.iu_pet.newValue?.fx === false; touched = true; if (fxOff) parts.length = 0; else populate(false); }
      if (changes.iu_theme && follow) { resolveSeason(); }
      if (touched) { evalGuard(); kick(); }
    };
    async function resolveSeason() {
      try { const s = globalThis.IUSeason ? await globalThis.IUSeason.current() : "none"; setSeason(s); } catch { /* giữ mùa cũ */ }
    }
    async function boot() {
      if (area) {
        try {
          const data = await area.get(["eds_run", "eds_settings", "eds_goto", "iu_pet"]);
          G.run = !!data.eds_run?.active; G.start = readStart(data.eds_settings);
          G.gotoUntil = Number(data.eds_goto?.until) || 0; fxOff = data.iu_pet?.fx === false;
        } catch { G.run = true; } // không đọc được trạng thái đăng ký → không vẽ
        globalThis.chrome?.storage?.onChanged?.addListener(onStore);
      }
      if (destroyed) return;
      if (follow) await resolveSeason();
      evalGuard();
      ready = true;
      measure(); populate(true); kick();
    }

    // ── sự kiện ──
    const onResize = () => { measure(); stripStatic = null; kick(); };
    const onVis = () => { previousFrame = last = 0; phase = hourVN(); kick(); };
    const onMotion = () => { reduced = motionQ.matches; populate(false); kick(); };
    const onTheme = e => { const d = e.detail || {}; if (typeof d.dark === "boolean") setDark(d.dark); if (d.season) setSeason(d.season); };
    globalThis.addEventListener("resize", onResize);
    doc.addEventListener("visibilitychange", onVis);
    motionQ.addEventListener?.("change", onMotion);
    if (popup) doc.addEventListener("iu:theme", onTheme);
    let ro = null;
    if (stripHost && globalThis.ResizeObserver) { ro = new ResizeObserver(() => { measureStrip(false); kick(); }); ro.observe(stripHost); }

    function setSeason(name) {
      const next = norm(name);
      if (next === season) return;
      season = next; resetCue(); bstate = null; sceneFor = ""; stripStatic = null;
      if (next === "none") parts.length = 0;
      if (ready) { populate(parts.length === 0); kick(); }
    }
    function setDark(v) {
      v = !!v; if (v === dark) return;
      dark = v; stripStatic = null; sceneFor = "";
      if (ready) kick();
    }
    const ctl = {
      setSeason, setDark, paintBand,
      advance(now) { if (quietWeather && wantLoop()) frame(now); },
      get playing() { return Boolean(cue) && !reduced && !paused() && !doc.hidden; },
      setDensity(v) { density = clamp(Number(v) || 0, 0, 1); populate(false); kick(); },
      pause() { manual = true; kick(); },
      resume() { manual = false; last = 0; kick(); },
      burst,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        cancelAnimationFrame(raf); raf = 0; clearTimeout(G.timer);
        globalThis.removeEventListener("resize", onResize);
        doc.removeEventListener("visibilitychange", onVis);
        motionQ.removeEventListener?.("change", onMotion);
        doc.removeEventListener("iu:theme", onTheme);
        globalThis.chrome?.storage?.onChanged?.removeListener(onStore);
        ro?.disconnect();
        for (const c of [front, back, strip, band]) c?.remove();
        parts.length = 0; fx.length = 0; stripStatic = null;
        stages.delete(stage); if (latest === ctl) latest = null;
      },
      get season() { return season; },
      get dark() { return dark; },
      get paused() { return paused(); },
      get mode() { return mode; },
      stats() { const k = v => (perf.n ? +(v / perf.n).toFixed(3) : 0); const s = { frames: perf.n, frontPaints: perf.frontPaints, stripPaints: perf.stripPaints, avgMs: k(perf.ms), split: { front: k(perf.front), back: k(perf.back), strip: k(perf.strip) }, maxMs: +perf.max.toFixed(2), particles: parts.length, bursts: fx.length, sceneCount: eventCount, scene: cue?.id || null, phase, dpr: D, season, dark, paused: paused() }; return s; },
      resetStats() { perf = { n: 0, ms: 0, max: 0, front: 0, back: 0, strip: 0, frontPaints: 0, stripPaints: 0 }; },
    };
    const stage = { host, mode, ctl };
    stages.add(stage);
    void boot(); void enableDebug();
    return ctl;
  }

  function mount(host, opts = {}) {
    host = host || doc.body;
    if (!host) return null;
    const mode = opts.mode === "page" ? "page" : "popup";
    for (const s of stages) if (s.host === host && s.mode === mode) {
      if (opts.season) s.ctl.setSeason(opts.season);
      if (typeof opts.dark === "boolean") s.ctl.setDark(opts.dark);
      if (Number.isFinite(opts.density)) s.ctl.setDensity(opts.density);
      latest = s.ctl; return s.ctl;
    }
    latest = createStage(host, mode, opts);
    return latest;
  }

  let popupCtl = null;
  globalThis.IUFx = Object.freeze({
    version: "3.2.0",
    seasons: SEASONS,
    bursts: Object.freeze(["confetti", "fireworks", "hearts", "snowpuff", "coins", "stars", "petals"]),
    mount,
    burst(kind, x, y) { return latest ? latest.burst(kind, x, y) : false; },
    get popup() { return popupCtl; },
  });
  // Bắn hiệu ứng không cần tham chiếu IUFx: document.dispatchEvent(new CustomEvent("iu:fx-burst",{detail:{kind,x,y}}))
  doc.addEventListener("iu:fx-burst", e => { const d = e.detail || {}; if (latest) latest.burst(d.kind, d.x ?? d.el, d.y); });

  // Popup: tự gắn khi có #iu-content (phủ cả popup), đọc mùa/sáng tối hiện tại từ theme.js.
  function autoMount() {
    if (popupCtl || !doc.getElementById("iu-content") || globalThis.__IU_FX_NO_AUTO__) return;
    const body = doc.body;
    popupCtl = mount(body, { mode: "popup", season: body.dataset.season || "none", dark: body.classList.contains("dark") });
    doc.dispatchEvent(new CustomEvent("iu:fx-ready", { detail: { ctl: popupCtl } }));
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", autoMount, { once: true });
  else autoMount();
})();
