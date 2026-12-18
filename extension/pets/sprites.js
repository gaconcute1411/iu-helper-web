"use strict";
// IU Helper 3.2 – thú cưng vẽ bằng canvas (không đụng DOM). Dùng được trong popup lẫn content script.
// Cua IU: thiết kế gốc của người dùng (pets/img/cua-iu-reference.png). Cú Bác Học, Forky: nhân vật gốc của IU Helper.
(() => {
  const VERSION = 2;
  if (globalThis.IUSprites && globalThis.IUSprites.version >= VERSION) return;
  const W = 64, H = 48, TAU = Math.PI * 2;

  // Bảng màu "đất sét" IU: [sáng, gốc, tối, viền]
  const P = {
    cy: ["#53d9ee", "#02b4d8", "#0085ae", "#075078"],
    cyB: ["#c6f3fd", "#7ad8f1", "#3fb4dc", "#1a7aa8"],
    in: ["#6966b7", "#423f91", "#2b2967", "#1c184b"],
    inD: ["#5f5cc9", "#3a37a0", "#27247c", "#16134f"],
    wh: ["#ffffff", "#f4f6fc", "#d3d9ec", "#7e86ad"],
    gold: ["#fff3b0", "#ffd447", "#e3a21a", "#9c6505"],
    red: ["#ff9a9a", "#ec3b4f", "#bd1f36", "#7a0f20"],
    amb: ["#ffe596", "#ffc23d", "#e8921c", "#a35d06"],
    kraft: ["#f4d6a4", "#dcab6b", "#bb8546", "#7f5524"],
    green: ["#9be39a", "#43b35a", "#25803d", "#14502a"],
    pink: ["#ffd0de", "#ff8fb1", "#e05d86", "#9c2d52"],
    orange: ["#ffc58a", "#ff8a2b", "#de5d0e", "#8f3404"],
    purple: ["#b993ff", "#7b4fd6", "#5431a6", "#2e1866"],
    grey: ["#ffffff", "#e7ebf3", "#b9c1d4", "#6b7591"],
  };
  const INK = "#151729";

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min;
  const osc = (t, period, phase = 0) => sin((t / period + phase) * TAU);
  const frac = x => x - Math.floor(x);

  // ---------- hình cơ bản ----------
  function rrect(c, x, y, w, h, r) {
    r = max(0, min(r, w / 2, h / 2));
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function rrect4(c, x, y, w, h, rs) {
    const [a, b, d, e] = rs.map(r => max(0, min(r, w / 2, h / 2)));
    c.moveTo(x + a, y);
    c.arcTo(x + w, y, x + w, y + h, b); c.arcTo(x + w, y + h, x, y + h, d);
    c.arcTo(x, y + h, x, y, e); c.arcTo(x, y, x + w, y, a); c.closePath();
  }
  // Đa giác bo góc: [x, y, r?]
  function poly(c, pts, rd = 1) {
    const n = pts.length, a = pts[n - 1], b = pts[0];
    c.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      c.arcTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, p[2] == null ? rd : p[2]);
    }
    c.closePath();
  }
  const ellipse = (c, x, y, rx, ry, rot = 0) => c.ellipse(x, y, max(.01, rx), max(.01, ry), rot, 0, TAU);

  // Path2D dựng sẵn (được biến đổi theo ma trận lúc tô, nên dịch/viền trong làm được).
  const NP = () => new Path2D();
  const pR = (x, y, w, h, r) => { const p = NP(); rrect(p, x, y, w, h, r); return p; };
  const pR4 = (x, y, w, h, rs) => { const p = NP(); rrect4(p, x, y, w, h, rs); return p; };
  const pPoly = (pts, rd) => { const p = NP(); poly(p, pts, rd); return p; };
  const pEl = (x, y, rx, ry, rot) => { const p = NP(); ellipse(p, x, y, rx, ry, rot || 0); return p; };
  const pC = (x, y, r) => { const p = NP(); p.arc(x, y, max(.01, r), 0, TAU); return p; };
  // Tô "đất sét": gradient theo hướng TRÊN của thế giới (tính từ ma trận hiện tại nên xoay/lật vẫn đúng sáng),
  // vệt sáng mềm trên-trái, viền sáng mép trên + bóng mép dưới (bevel), viền tối mảnh.
  function shade(c, path, tone, bx, by, bw, bh, o) {
    o = o || {};
    const m = c.getTransform(), det = (m.a * m.d - m.b * m.c) || 1;
    let ux = m.c / det, uy = -m.a / det, l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
    const cx = bx + bw / 2, cy = by + bh / 2, ext = (abs(ux) * bw + abs(uy) * bh) / 2 || 1;
    const lw = o.lw != null ? o.lw : .5;
    c.lineJoin = "round";
    if (o.strokeFirst && lw > 0) { c.lineWidth = lw * 2; c.strokeStyle = o.line || tone[3]; c.stroke(path); }
    const g = c.createLinearGradient(cx + ux * ext, cy + uy * ext, cx - ux * ext, cy - uy * ext);
    g.addColorStop(0, tone[0]); g.addColorStop(o.mid != null ? o.mid : .36, tone[1]); g.addColorStop(1, tone[2]);
    c.fillStyle = g; c.fill(path);
    if (o.hi !== false) {
      let lx = (m.d * -.55 - m.c * -1) / det, ly = (-m.b * -.55 + m.a * -1) / det; l = Math.hypot(lx, ly) || 1; lx /= l; ly /= l;
      const R = max(bw, bh) * .62, hx = cx + lx * bw * .26, hy = cy + ly * bh * .3;
      const rg = c.createRadialGradient(hx, hy, 0, hx, hy, R);
      rg.addColorStop(0, `rgba(255,255,255,${o.hiA != null ? o.hiA : .38})`); rg.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = rg; c.fill(path);
    }
    const bv = o.bevel != null ? o.bevel : clamp(min(bw, bh) * .075, .22, .95);
    if (bv > 0 || o.inner) {
      c.save(); c.clip(path);
      if (o.inner) o.inner(c, ux, uy);
      if (bv > 0) {
        const pad = 3, rect = [bx - pad, by - pad, bw + pad * 2, bh + pad * 2];
        const band = (dx, dy, color) => { const q = NP(); q.rect(...rect); q.addPath(path, { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy }); c.fillStyle = color; c.fill(q, "evenodd"); };
        band(-ux * bv, -uy * bv, `rgba(255,255,255,${o.rim != null ? o.rim : .42})`);
        band(ux * bv * .9, uy * bv * .9, `rgba(0,12,50,${o.dim != null ? o.dim : .16})`);
      }
      c.restore();
    }
    if (!o.strokeFirst && lw > 0) { c.lineWidth = lw; c.strokeStyle = o.line || tone[3]; c.stroke(path); }
  }
  const flat = (c, color) => { c.fillStyle = color; c.fill(); };
  const line = (c, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = "round"; c.lineJoin = "round"; c.stroke(); };
  // Giữ vị trí + cỡ, bỏ góc xoay (vật treo/thẳng đứng theo thế giới). Giữ chiều lật.
  function upright(c) {
    const m = c.getTransform(), det = m.a * m.d - m.b * m.c, s = Math.sqrt(abs(det));
    c.setTransform(det < 0 ? -s : s, 0, 0, s, m.e, m.f);
  }
  function textUp(c, txt, x, y) { // chữ không bị soi gương khi thú quay trái
    const m = c.getTransform();
    c.save(); c.translate(x, y); if (m.a * m.d - m.b * m.c < 0) c.scale(-1, 1); c.fillText(txt, 0, 0); c.restore();
  }
  function heart(c, x, y, s) {
    c.moveTo(x, y + s * .9);
    c.bezierCurveTo(x - s * 1.6, y - s * .1, x - s * .9, y - s * 1.3, x, y - s * .45);
    c.bezierCurveTo(x + s * .9, y - s * 1.3, x + s * 1.6, y - s * .1, x, y + s * .9);
    c.closePath();
  }
  function star(c, x, y, r, n = 5, k = .48) {
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r * k : r;
      i ? c.lineTo(x + cos(a) * rr, y + sin(a) * rr) : c.moveTo(x + cos(a) * rr, y + sin(a) * rr);
    }
    c.closePath();
  }
  function sparkle(c, x, y, r, a = 1, color = "#fff") {
    c.save(); c.globalAlpha *= a; c.fillStyle = color; c.beginPath();
    c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill(); c.restore();
  }

  // ---------- đồ mùa & vật cầm ----------
  function gradCap(c, S, gold, t) {
    c.save(); c.translate(0, S.capDy); c.rotate(-.18 + S.capRot);
    shade(c, pR4(-5.8, -6.4, 11.6, 6.8, [1, 1, 2.2, 2.2]), P.inD, -5.8, -6.4, 11.6, 6.8, { lw: .45 });
    shade(c, pR(-6.1, -2, 12.2, 2.4, 1.1), P.wh, -6.1, -2, 12.2, 2.4, { lw: .35, hi: false });
    // tấm vuông: bề dày rồi mặt trên
    const edge = NP(); edge.moveTo(-13.4, -7.4); edge.lineTo(0, -3); edge.lineTo(13.4, -7.4); edge.lineTo(13.4, -5.7); edge.lineTo(0, -1.2); edge.lineTo(-13.4, -5.7); edge.closePath();
    shade(c, edge, P.inD, -13.4, -7.4, 26.8, 6.2, { lw: .4, hi: false, bevel: 0 });
    shade(c, pPoly([[-13.4, -7.4, 1.3], [0, -12, 1.3], [13.4, -7.4, 1.3], [0, -3, 1.3]]), ["#6d6ad6", "#4441b3", "#2e2b92", "#1a1760"], -13.4, -12, 26.8, 9, { lw: .45, hiA: .3, rim: .45 });
    const tc = gold ? P.gold : P.wh;
    const cord = NP(); cord.moveTo(0, -7.5); cord.quadraticCurveTo(-6.5, -9.2, -12.6, -7.2);
    c.lineCap = "round"; c.lineWidth = 1.25; c.strokeStyle = tc[2]; c.stroke(cord); c.lineWidth = .65; c.strokeStyle = tc[0]; c.stroke(cord);
    shade(c, pC(0, -7.5, 1.35), tc, -1.35, -8.85, 2.7, 2.7, { lw: .3, hi: false, bevel: 0 });
    c.save(); c.translate(-12.6, -7.2); c.rotate(.13 - S.capRot + S.tassel);
    const str = NP(); str.moveTo(0, 0); str.lineTo(0, 4.2); c.lineWidth = .9; c.strokeStyle = tc[1]; c.stroke(str);
    const tuft = NP(); tuft.moveTo(-1.2, 3.9); tuft.lineTo(1.2, 3.9); tuft.lineTo(2.9, 11); tuft.quadraticCurveTo(0, 12.2, -2.9, 11); tuft.closePath();
    shade(c, tuft, tc, -2.9, 3.9, 5.8, 8.3, { lw: .35, bevel: .35 });
    const fr = NP(); for (const x of [-1.2, 0, 1.2]) { fr.moveTo(x * .8, 5.6); fr.lineTo(x * 1.9, 11.2); } c.lineWidth = .32; c.strokeStyle = tc[2]; c.stroke(fr);
    shade(c, pC(0, 4.1, 1.35), tc, -1.35, 2.75, 2.7, 2.7, { lw: .3, hi: false, bevel: 0 });
    if (gold) sparkle(c, 2, 7 + sin(t * 3), 1.5 + .7 * sin(t * 5), .95);
    c.restore();
    c.restore();
  }
  function santaHat(c, S, t, w = 1) {
    c.save(); c.translate(0, S.capDy); c.rotate(-.1 + S.capRot); c.scale(w, w);
    const f = S.tassel * .6, p = NP();
    p.moveTo(-6.6, -2.2); p.quadraticCurveTo(-3.4, -13, 4 + f * 3, -14.6); p.quadraticCurveTo(9.6, -12, 10.6 + f * 2, -7);
    p.quadraticCurveTo(7.4, -9, 6.8, -2.2); p.closePath();
    shade(c, p, P.red, -6.6, -14.6, 17.2, 12.4, { lw: .45 });
    shade(c, pR(-7.8, -3.9, 16.2, 4.6, 2.3), P.wh, -7.8, -3.9, 16.2, 4.6, { lw: .35 });
    shade(c, pC(10.9 + f * 2, -6.6, 2.3), P.wh, 8.6, -8.9, 4.6, 4.6, { lw: .35 });
    c.restore();
  }
  function witchHat(c, S, t, w = 1) {
    c.save(); c.translate(0, S.capDy); c.rotate(-.12 + S.capRot); c.scale(w, w);
    shade(c, pEl(0, -1.2, 12.4, 2.8), P.purple, -12.4, -4, 24.8, 5.6, { lw: .4 });
    const p = NP(); p.moveTo(-6.4, -1.8); p.quadraticCurveTo(-3.2, -9.6, 1 + S.tassel * 2, -16); p.quadraticCurveTo(4.2, -11.8, 8, -10.2);
    p.quadraticCurveTo(4.9, -8, 6.4, -1.8); p.closePath();
    shade(c, p, P.purple, -6.4, -16, 14.4, 14.2, { lw: .4 });
    const band = NP(); band.moveTo(-6.3, -2.3); band.lineTo(6.3, -2.3); band.lineTo(5.9, -4.5); band.lineTo(-5.7, -4.5); band.closePath();
    shade(c, band, P.amb, -6.3, -4.5, 12.6, 2.2, { lw: 0, hi: false, bevel: 0 });
    const buckle = NP(); rrect(buckle, -1.5, -4.7, 3, 2.6, .4); c.lineWidth = .55; c.strokeStyle = P.amb[3]; c.stroke(buckle);
    c.restore();
  }
  function partyHat(c, S, t, w = 1) {
    c.save(); c.translate(0, S.capDy); c.rotate(.08 + S.capRot); c.scale(w, w);
    const cone = NP(); cone.moveTo(-6, -.8); cone.lineTo(0, -14); cone.lineTo(6, -.8); cone.closePath();
    shade(c, cone, P.pink, -6, -14, 12, 13.2, { lw: .4, inner(cc) {
      for (let i = 0; i < 4; i++) { const b = NP(); b.moveTo(-8, -2 - i * 3.6); b.lineTo(8, -4.6 - i * 3.6); b.lineTo(8, -5.9 - i * 3.6); b.lineTo(-8, -3.3 - i * 3.6); b.closePath(); cc.fillStyle = i % 2 ? P.gold[1] : P.cy[1]; cc.fill(b); }
    } });
    shade(c, pC(0, -14.4, 2), P.gold, -2, -16.4, 4, 4, { lw: .3 });
    c.restore();
  }
  function khanDong(c, S, t, w = 1) { // khăn đóng đỏ ngày Tết
    c.save(); c.translate(0, S.capDy); c.rotate(-.06 + S.capRot); c.scale(w, w);
    shade(c, pR4(-7, -7, 14, 7.2, [3.6, 3.6, 1.7, 1.7]), P.red, -7, -7, 14, 7.2, { lw: .45, inner(cc) {
      for (let i = 0; i < 4; i++) { const q = NP(); q.moveTo(-8, -1.3 - i * 1.7); q.quadraticCurveTo(0, -2.8 - i * 1.7, 8, -1.3 - i * 1.7); cc.lineWidth = .4; cc.strokeStyle = "rgba(120,10,25,.45)"; cc.stroke(q); }
    } });
    shade(c, pR(-7.2, -1.8, 14.4, 2, .9), P.gold, -7.2, -1.8, 14.4, 2, { lw: .3, hi: false, bevel: 0 });
    shade(c, pC(0, -4.3, 1.2), P.gold, -1.2, -5.5, 2.4, 2.4, { lw: .25, hi: false, bevel: 0 });
    c.restore();
  }
  function flowerPin(c, x, y, petal, s = 1) {
    c.save(); c.translate(x, y); c.scale(s, s);
    for (let i = 0; i < 5; i++) shade(c, pC(cos(i * TAU / 5) * 1.6, sin(i * TAU / 5) * 1.6, 1.45), petal, -1.5, -1.5, 3, 3, { lw: .25, hi: false, bevel: 0 });
    shade(c, pC(0, 0, 1), P.gold, -1, -1, 2, 2, { lw: 0, hi: false, bevel: 0 });
    c.restore();
  }
  function leafPin(c, x, y, s = 1) {
    c.save(); c.translate(x, y); c.rotate(.5); c.scale(s, s);
    const p = NP(); p.moveTo(0, -3.2); p.quadraticCurveTo(2.8, -.5, 0, 2.8); p.quadraticCurveTo(-2.8, -.5, 0, -3.2);
    shade(c, p, P.orange, -2.8, -3.2, 5.6, 6, { lw: .3, bevel: 0 });
    c.beginPath(); c.moveTo(0, -2.4); c.lineTo(0, 3.8); line(c, P.orange[3], .35);
    c.restore();
  }
  function sunglasses(c, x1, x2, y, s = 1) {
    for (const x of [x1, x2]) {
      const p = pR4(x - 4.2 * s, y - 2.7 * s, 8.4 * s, 5.6 * s, [1 * s, 1 * s, 2.7 * s, 2.7 * s]);
      shade(c, p, ["#4a3c86", "#221a4a", "#0c0b1c", "#06060e"], x - 4.2 * s, y - 2.7 * s, 8.4 * s, 5.6 * s, { lw: .5 * s, hiA: .25 });
      c.beginPath(); c.moveTo(x - 2.5 * s, y - 1.2 * s); c.lineTo(x - .5 * s, y - 1.9 * s); line(c, "rgba(255,255,255,.8)", .75 * s);
    }
    c.beginPath(); c.moveTo(x1 + 4.2 * s, y - 1.5 * s); c.quadraticCurveTo((x1 + x2) / 2, y - 3 * s, x2 - 4.2 * s, y - 1.5 * s); line(c, "#0a0a14", .95 * s);
  }
  function headwear(c, season, S, gold, t, w, kind) {
    switch (season) {
      case "christmas": santaHat(c, S, t, w); break;
      case "halloween": witchHat(c, S, t, w); break;
      case "tet": khanDong(c, S, t, w); break;
      case "newyear": partyHat(c, S, t, w); break;
      case "summer": break; // kính râm + phao bơi
      default:
        if (kind === "cua") {
          gradCap(c, S, gold, t);
          if (season === "spring") flowerPin(c, 5, -2.2 + S.capDy, P.pink, .9);
          if (season === "autumn") leafPin(c, 5.2, -2.6 + S.capDy, .9);
        }
    }
  }
  function prop(c, kind, t) { // vẽ tại "điểm cầm", hướng thẳng đứng
    switch (kind) {
      case "lixi": {
        c.rotate(.18);
        shade(c, pR(-2.8, -8.8, 5.6, 8.2, .8), P.red, -2.8, -8.8, 5.6, 8.2, { lw: .35 });
        c.beginPath(); c.moveTo(-2.8, -8.8); c.lineTo(0, -6.4); c.lineTo(2.8, -8.8); line(c, P.red[3], .4);
        shade(c, pC(0, -4, 1.5), P.gold, -1.5, -5.5, 3, 3, { lw: .25, hi: false, bevel: 0 });
        break;
      }
      case "lantern": { // đèn ông sao
        const sw = sin(t * 2.4) * .18;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -11.5); line(c, "#8a5a2b", .75);
        c.save(); c.translate(0, -11.5); c.rotate(sw);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 2); line(c, "#5a3a1a", .35);
        c.save(); c.globalAlpha *= .35 + .15 * sin(t * 6);
        const rg = c.createRadialGradient(0, 7, 0, 0, 7, 7.5); rg.addColorStop(0, "rgba(255,210,90,.9)"); rg.addColorStop(1, "rgba(255,210,90,0)"); c.fillStyle = rg; c.fill(pC(0, 7, 7.5)); c.restore();
        const st = NP(); star(st, 0, 7, 5, 5, .5); shade(c, st, P.red, -5, 2, 10, 10, { lw: .4 });
        const st2 = NP(); star(st2, 0, 7, 2.3, 5, .5); c.fillStyle = "rgba(255,226,120,.85)"; c.fill(st2);
        c.beginPath(); c.moveTo(-1.7, 11.5); c.lineTo(-2.3, 14.6); c.moveTo(1.7, 11.5); c.lineTo(2.3, 14.6); line(c, P.gold[2], .55);
        c.restore();
        break;
      }
      case "pumpkin": {
        c.beginPath(); c.moveTo(-4, -5.2); c.quadraticCurveTo(0, -10.5, 4, -5.2); line(c, "#3b2a5a", .55);
        shade(c, pEl(0, -2.5, 4.6, 3.8), P.orange, -4.6, -6.3, 9.2, 7.6, { lw: .4 });
        c.beginPath(); c.moveTo(0, -6); c.lineTo(0, 1); c.moveTo(-2.3, -5.6); c.quadraticCurveTo(-3.1, -2.5, -2.3, .7); c.moveTo(2.3, -5.6); c.quadraticCurveTo(3.1, -2.5, 2.3, .7); line(c, "rgba(140,50,0,.4)", .35);
        c.beginPath(); c.moveTo(-2.3, -3.6); c.lineTo(-1.2, -2.5); c.lineTo(-2.5, -2.3); c.closePath(); c.moveTo(2.3, -3.6); c.lineTo(1.2, -2.5); c.lineTo(2.5, -2.3); c.closePath(); flat(c, "#3a1600");
        c.beginPath(); c.moveTo(-2.1, -1); c.quadraticCurveTo(0, .3, 2.1, -1); line(c, "#3a1600", .5);
        break;
      }
      case "sparkler": {
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -9.5); line(c, "#777e93", .6);
        for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + t * 9, r = 1.9 + 1.7 * frac(t * 3 + i * .37); sparkle(c, cos(a) * r, -10 + sin(a) * r, 1, .9, i % 2 ? "#fff6c2" : "#ffd447"); }
        sparkle(c, 0, -10, 1.9, 1, "#fff");
        break;
      }
      case "candy": {
        const p = NP(); p.moveTo(0, 0); p.lineTo(0, -8.5); p.arc(-1.9, -8.5, 1.9, 0, Math.PI, true);
        c.lineCap = "round"; c.lineWidth = 1.5; c.strokeStyle = "#fff"; c.stroke(p);
        c.setLineDash([.95, .95]); c.strokeStyle = P.red[1]; c.stroke(p); c.setLineDash([]);
        break;
      }
      case "laptop": {
        shade(c, pPoly([[-9.4, 0, .6], [9.4, 0, .6], [8, -1.7, .4], [-8, -1.7, .4]]), P.grey, -9.4, -1.7, 18.8, 1.7, { lw: .35, hi: false, bevel: 0 });
        shade(c, pR(-7.4, -12, 14.8, 10.3, 1.3), P.grey, -7.4, -12, 14.8, 10.3, { lw: .4 });
        shade(c, pR4(-1.9, -8.7, 3.8, 3.6, [.4, .4, 1.6, 1.6]), P.in, -1.9, -8.7, 3.8, 3.6, { lw: 0, hi: false, bevel: 0 });
        c.fillStyle = P.cy[1]; c.fill(pR(-.6, -9, 1.2, 2.4, .2)); c.fill(pC(0, -9.4, .7));
        break;
      }
    }
  }
  function zzz(c, x, y, t, s = 1) {
    c.save(); c.fillStyle = "#3b4a9a"; c.textAlign = "center";
    for (let i = 0; i < 3; i++) {
      const p = frac(t * .45 + i / 3), a = p < .15 ? p / .15 : 1 - (p - .15) / .85;
      c.globalAlpha = a * .9; c.font = `800 ${(3.6 + p * 3.6) * s}px sans-serif`;
      textUp(c, "z", x + p * 7 * s + sin(p * 6 + i) * 1.2, y - p * 12 * s);
    }
    c.restore();
  }
  function sweat(c, x, y, t) {
    c.save(); const p = frac(t * 1.3); c.globalAlpha *= 1 - p * .6; c.translate(x, y + p * 3);
    const d = NP(); d.moveTo(0, -2.4); d.quadraticCurveTo(2, .4, 0, 1.5); d.quadraticCurveTo(-2, .4, 0, -2.4);
    shade(c, d, ["#e9fbff", "#8fdcf5", "#4fb3dc", "#2a7fa8"], -2, -2.4, 4, 3.9, { lw: .3, bevel: 0 }); c.restore();
  }
  function notes(c, x, y, t) {
    c.save(); c.textAlign = "center"; c.font = "bold 8px Segoe UI Symbol, sans-serif";
    for (let i = 0; i < 2; i++) {
      const p = frac(t + i * .5); c.save();
      c.translate(x + (i ? 13 : -13) + sin(p * 5) * 1.5, y - p * 10);
      if (c.getTransform().a < 0) c.scale(-1, 1);
      c.globalAlpha *= sin(p * Math.PI); c.fillStyle = i ? "#6b35c7" : "#d22368";
      c.strokeStyle = "#fff"; c.lineWidth = 1.25;
      c.strokeText(i ? "♫" : "♪", 0, 0); c.fillText(i ? "♫" : "♪", 0, 0); c.restore();
    }
    c.restore();
  }
  function jetpack(c) { // 2 bình phản lực sau lưng, ló lên trên vai
    for (const x of [-16, 16]) {
      shade(c, pR(x - 3.1, -36, 6.2, 16, 2.8), P.grey, x - 3.1, -36, 6.2, 16, { lw: .4 });
      shade(c, pR4(x - 3.1, -36, 6.2, 3.2, [2.8, 2.8, 0, 0]), P.red, x - 3.1, -36, 6.2, 3.2, { lw: .3, bevel: 0 });
    }
  }
  function thrust(c, t) { // lửa phụt dưới bụng
    for (const x of [-9, 9]) {
      const f = 7 + 2.6 * sin(t * 41 + x);
      c.save(); c.globalAlpha *= .9;
      const g = c.createLinearGradient(0, -8, 0, -8 + f * 1.8); g.addColorStop(0, "rgba(255,120,30,.95)"); g.addColorStop(1, "rgba(255,80,20,0)");
      c.beginPath(); c.moveTo(x - 3, -8); c.quadraticCurveTo(x, -8 + f * 1.9, x + 3, -8); c.fillStyle = g; c.fill();
      c.beginPath(); c.moveTo(x - 1.5, -8); c.quadraticCurveTo(x, -8 + f * 1.1, x + 1.5, -8); flat(c, "#fff6c8");
      c.restore();
    }
  }

  // ---------- CUA IU ----------
  // Thân: khối chữ nhật bo + 2 "tai" vuông trên đỉnh, như hình gốc.
  const CUA_BODY = pPoly([[-20.6, -7.4, 4.5], [-19.8, -33, 5], [-13, -33, 1.2], [-13, -38.3, 2], [-5, -38.3, 2], [-5, -33, 1],
    [5, -33, 1], [5, -41.6, 2.6], [13.7, -41.6, 2.6], [13.7, -33, 1.2], [19.8, -33, 5], [20.6, -7.4, 4.5]]);
  const CUA_LEGS = [-14.3, -4.9, 4.9, 14.3];
  function claw(c, k) {
    const gap = 2.35 - 2.26 * k, span = 7.5 - 1.4 * k;
    const p = pPoly([[0, -span, 3], [13.8, -span, 2], [13.8, -gap, 1.3],
      [8, -gap, .8], [8, gap, .8], [12, gap, 1], [12, span, 2], [0, span, 3]]);
    shade(c, p, P.in, 0, -span, 13.8, 2 * span, { lw: .48, bevel: .85, hiA: .2 });
  }
  function cuaArm(c, side, a, wrist, pinch, held, t) {
    c.save(); c.translate(side * 17.4, -18.4);
    if (side < 0) c.scale(-1, 1);
    c.rotate(-a);
    shade(c, pR(-2, -3.35, 13.4, 6.7, 3.3), P.cy, -2, -3.35, 13.4, 6.7, { lw: .4 });
    c.translate(9, 0); c.rotate(-wrist);
    shade(c, pR(-3.25, -3.45, 8, 6.9, 3.2), P.cy, -3.25, -3.45, 8, 6.9, { lw: 0 });
    c.translate(3.2, 0);
    claw(c, pinch);
    shade(c, pR(-1.4, -5, 2.7, 10, 1.15), P.wh, -1.4, -5, 2.7, 10, { lw: .22, hiA: .6 });
    if (held) { c.save(); c.translate(9.2, 0); upright(c); prop(c, held, t); c.restore(); }
    c.restore();
  }
  function cuaEyes(c, S) {
    for (const sx of [-1, 1]) {
      const cx = sx * 9.8 + S.lx * 1.3, cy = -25.8 + S.ly * 1.1;
      switch (S.eyes) {
        case "happy": c.beginPath(); c.moveTo(cx - 2.8, cy + 1.3); c.quadraticCurveTo(cx, cy - 3.5, cx + 2.8, cy + 1.3); line(c, INK, 2); break;
        case "sleep": c.beginPath(); c.moveTo(cx - 2.8, cy - .4); c.quadraticCurveTo(cx, cy + 2.7, cx + 2.8, cy - .4); line(c, INK, 1.3); break;
        case "x": c.beginPath(); c.moveTo(cx - 2.3, cy - 2.3); c.lineTo(cx + 2.3, cy + 2.3); c.moveTo(cx + 2.3, cy - 2.3); c.lineTo(cx - 2.3, cy + 2.3); line(c, INK, 1.3); break;
        case "heart": { const p = NP(); heart(p, cx, cy, 2.8); shade(c, p, P.red, cx - 4.4, cy - 3.6, 8.8, 6.4, { lw: .35, hiA: .6, bevel: 0 }); break; }
        case "star": { const p = NP(); star(p, cx, cy, 3.8); shade(c, p, P.gold, cx - 3.8, cy - 3.8, 7.6, 7.6, { lw: .35, bevel: 0 }); break; }
        default: {
          const s = S.eyes === "wide" ? 7 : 6.3, h = max(.8, s * (1 - S.blink));
          const p = pR(cx - s / 2, cy - h / 2, s, h, min(1.7, h / 2));
          shade(c, p, ["#3b4268", "#171b30", "#07080f", "#05060c"], cx - s / 2, cy - h / 2, s, h, { lw: 0, hiA: .12, rim: .22, dim: 0, bevel: .45 });
          if (h > 3) c.fillStyle = "#fff", c.fill(pR(cx + .6, cy - h / 2 + 1, 1.9, 1.9, .35));
        }
      }
    }
  }
  function mouth(c, kind, x, y, s = 1) {
    switch (kind) {
      case "grin": c.beginPath(); c.arc(x, y - 2.3 * s, 3.1 * s, .2 * Math.PI, .8 * Math.PI); line(c, INK, 1.05 * s); break;
      case "open": {
        const p = NP(); p.moveTo(x - 2.6 * s, y - .9 * s); p.quadraticCurveTo(x, y - .2 * s, x + 2.6 * s, y - .9 * s); p.quadraticCurveTo(x + 2.3 * s, y + 3.3 * s, x, y + 3.4 * s); p.quadraticCurveTo(x - 2.3 * s, y + 3.3 * s, x - 2.6 * s, y - .9 * s); p.closePath();
        c.fillStyle = "#2a1020"; c.fill(p); c.save(); c.clip(p); c.fillStyle = "#ff7d9a"; c.fill(pEl(x, y + 3.1 * s, 2 * s, 1.4 * s)); c.restore();
        break;
      }
      case "o": c.fillStyle = "#2a1020"; c.fill(pEl(x, y + .4 * s, 1.1 * s, 1.35 * s)); break;
      case "flat": c.beginPath(); c.moveTo(x - 1.7 * s, y + .3 * s); c.lineTo(x + 1.7 * s, y + .3 * s); line(c, INK, .95 * s); break;
      case "wavy": c.beginPath(); c.moveTo(x - 2.5 * s, y + .4 * s); c.lineTo(x - 1.25 * s, y - .4 * s); c.lineTo(x, y + .4 * s); c.lineTo(x + 1.25 * s, y - .4 * s); c.lineTo(x + 2.5 * s, y + .4 * s); line(c, INK, .9 * s); break;
      case "cat": c.beginPath(); c.moveTo(x - 2.3 * s, y - .3 * s); c.quadraticCurveTo(x - 1.15 * s, y + 1.5 * s, x, y - .1 * s); c.quadraticCurveTo(x + 1.15 * s, y + 1.5 * s, x + 2.3 * s, y - .3 * s); line(c, INK, .95 * s); break;
      default: c.beginPath(); c.arc(x, y - 1.8 * s, 2.4 * s, .19 * Math.PI, .81 * Math.PI); line(c, INK, 1.05 * s);
    }
  }
  function blush(c, xs, y, a, r = 2) {
    if (a <= 0) return;
    c.save(); c.globalAlpha *= .4 * a; c.fillStyle = "#ff6f9a";
    for (const x of xs) c.fill(pEl(x, y, r * 1.2, r * .62));
    c.restore();
  }
  function iuBadge(c, gold) {
    const w = NP(); rrect4(w, -5.2, -4.8, 10.4, 9.7, [1.7, 1.7, 4.1, 4.1]); w.moveTo(2.5, -4.2); w.arc(0, -4.2, 2.5, 0, TAU);
    shade(c, w, gold ? P.gold : P.wh, -5.2, -6.7, 10.4, 11.6, { lw: .45, strokeFirst: true, line: gold ? P.gold[3] : "rgba(30,40,100,.5)", hiA: .7, bevel: .45 });
    shade(c, pR4(-3.9, -3.6, 7.8, 7.3, [.8, .8, 3.2, 3.2]), P.in, -3.9, -3.6, 7.8, 7.3, { lw: 0, hiA: .3, bevel: .35 });
    const stem = pR(-1.55, -4, 3.1, 5.9, .5);
    c.lineWidth = 1.15; c.strokeStyle = "#fff"; c.stroke(stem);
    shade(c, stem, P.cy, -1.55, -4, 3.1, 5.9, { lw: 0, hi: false, bevel: 0 });
    shade(c, pC(0, -4.2, 1.6), P.cy, -1.6, -5.8, 3.2, 3.2, { lw: 0, hiA: .5, bevel: 0 });
  }
  function floatRing(c, back) {
    const y = -7.2, rx = 24, ry = 5.4, n = 6, a0 = back ? Math.PI : 0, a1 = back ? TAU : Math.PI;
    c.save(); c.lineCap = "butt"; c.lineWidth = 4.8;
    for (let i = 0; i < n; i++) {
      c.beginPath(); c.ellipse(0, y, rx, ry, 0, a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n + .02);
      c.strokeStyle = back ? (i % 2 ? "#cfd5e4" : P.red[2]) : (i % 2 ? "#ffffff" : P.red[1]); c.stroke();
    }
    if (!back) {
      c.lineWidth = 1; c.lineCap = "round";
      c.beginPath(); c.ellipse(0, y - 1.3, rx, ry, 0, .12 * Math.PI, .88 * Math.PI); c.strokeStyle = "rgba(255,255,255,.6)"; c.stroke();
      c.beginPath(); c.ellipse(0, y + 1.6, rx, ry, 0, .15 * Math.PI, .85 * Math.PI); c.strokeStyle = "rgba(90,10,30,.25)"; c.stroke();
    }
    c.restore();
  }
  function spinScale(c, turn) { if (turn < .999) c.scale(abs(turn) < .12 ? (turn < 0 ? -.12 : .12) : turn, 1); }
  function drawCua(c, S, o, t) {
    const gold = (o.level || 1) >= 3, season = o.season || "none", back = S.turn < 0;
    c.save();
    c.scale(S.sx * .88, S.sy * .88);
    if (S.rot) { c.translate(0, -22); c.rotate(S.rot); c.translate(0, 22); }
    c.translate(S.dx, 0);
    spinScale(c, S.turn);
    const jet = S.held === "jetpack";
    if (jet) { c.save(); c.translate(0, S.bob); c.rotate(S.tilt); jetpack(c); c.restore(); }
    for (let i = 0; i < 4; i++) {
      const [dx, lf] = S.legs[i], x = CUA_LEGS[i] + dx, top = -11 + S.bob, hgt = max(2.5, -lf - top);
      c.save(); c.translate(x, top); c.rotate((i === 0 ? .07 : i === 3 ? -.07 : 0) - dx * .03);
      shade(c, pR4(-3.9, 0, 7.8, hgt, [1, 1, 2, 2]), P.in, -3.9, 0, 7.8, hgt, { lw: .5, bevel: .55 });
      c.restore();
    }
    if (jet) { c.save(); c.translate(0, S.bob); c.rotate(S.tilt); thrust(c, t); c.restore(); }
    if (season === "summer") { c.save(); c.translate(0, S.bob); floatRing(c, true); c.restore(); }
    c.save();
    c.translate(0, S.bob);
    if (S.tilt) { c.translate(0, -7.6); c.rotate(S.tilt); c.translate(0, 7.6); }
    const held = S.held && S.held !== "jetpack" && S.held !== "laptop" ? S.held : null;
    cuaArm(c, -1, S.aL, S.wL, S.oL, null, t);
    cuaArm(c, 1, S.aR, S.wR, S.oR, held, t);
    shade(c, CUA_BODY, P.cy, -20.6, -41.6, 41.2, 34.2, {
      lw: .55, line: "rgba(8,72,124,.75)", mid: .27, hiA: .12, bevel: 1.1, rim: .58, dim: .18, inner(cc) {
        const hg = cc.createLinearGradient(-20.6, 0, 20.6, 0);
        hg.addColorStop(0, "rgba(6,70,130,.24)"); hg.addColorStop(.14, "rgba(6,70,130,0)"); hg.addColorStop(.86, "rgba(6,70,130,0)"); hg.addColorStop(1, "rgba(6,70,130,.28)");
        cc.fillStyle = hg; cc.fillRect(-21, -42, 42, 35);
        if (gold) { // vệt ánh kim lướt qua
          const p = frac(t / 2.6) * 80 - 40;
          const sg = cc.createLinearGradient(p - 7, -32, p + 7, -12); sg.addColorStop(0, "rgba(255,240,170,0)"); sg.addColorStop(.5, "rgba(255,246,200,.6)"); sg.addColorStop(1, "rgba(255,240,170,0)");
          cc.fillStyle = sg; cc.fillRect(-21, -38, 42, 30);
        }
      }
    });
    if (!back) {
      cuaEyes(c, S);
      if (season === "summer" && !S.crabStep) sunglasses(c, -9.8 + S.lx * 1.3, 9.8 + S.lx * 1.3, -25.8 + S.ly * 1.1, 1);
      blush(c, [-13.2 + S.lx, 13.2 + S.lx], -21.4, S.blush, 1.9);
      mouth(c, S.mouth, S.lx * .8, -24.2 + S.ly * .6, 1.12);
      if (S.sweat) sweat(c, 16, -31.5, t);
      c.save(); c.translate(0, -14.45); iuBadge(c, false); c.restore();
    }
    if (season !== "summer") {
      c.save(); c.translate(-6.8, -36);
      c.fillStyle = "rgba(8,44,85,.28)";
      c.fill(pR(-5.9, -.5 + S.capDy, 11.8, 2.6, 1.2));
      c.scale(1, 1.06); headwear(c, season, S, gold, t, .82, "cua"); c.restore();
    }
    if (S.held === "laptop") { c.save(); c.translate(0, -.6 - S.bob); prop(c, "laptop", t); c.restore(); }
    c.restore();
    if (season === "summer") { c.save(); c.translate(0, S.bob); floatRing(c, false); c.restore(); }
    if (gold) for (let i = 0; i < 3; i++) { const p = frac(t * .5 + i / 3); sparkle(c, [-23, 24, 19][i], [-31, -24, -42][i] - p * 4, 1.7 * sin(p * Math.PI), .95, i % 2 ? "#fff6c8" : "#ffe27a"); }
    c.restore();
    if (S.zzz) zzz(c, 16, -41 + S.bob, t);
    if (S.notes) {
      c.save(); c.translate(0, -41); c.scale(1.8, 1.8);
      notes(c, 0, 0, t); c.restore();
    }
    if (S.qmark) qmark(c, 17, -40, t);
  }
  function qmark(c, x, y, t) {
    c.save(); c.font = "900 9px sans-serif"; c.textAlign = "center"; c.lineJoin = "round";
    const yy = y + sin(t * 3) * 1.2; c.lineWidth = 2.2; c.strokeStyle = "#fff";
    const m = c.getTransform(); c.translate(x, yy); if (m.a * m.d - m.b * m.c < 0) c.scale(-1, 1);
    c.strokeText("?", 0, 0); c.fillStyle = P.in[1]; c.fillText("?", 0, 0); c.restore();
  }

  // ---------- CÚ BÁC HỌC ----------
  const OWL_BODY = pPoly([[-12.4, -3, 5.6], [-12.4, -23, 3.8], [-11.6, -32, 1.2], [-5.6, -27.4, 2.3], [5.6, -27.4, 2.3], [11.6, -32, 1.2], [12.4, -23, 3.8], [12.4, -3, 5.6]]);
  function owlWing(c, side, a) {
    c.save(); c.translate(side * 10.8, -17.6); if (side < 0) c.scale(-1, 1); c.rotate(-a);
    const p = NP(); p.moveTo(-1, -2.7); p.quadraticCurveTo(5.4, -2.5, 5.8, 5.3); p.quadraticCurveTo(4.6, 10.8, 1.4, 10.6); p.quadraticCurveTo(-1.9, 7.5, -1, -2.7); p.closePath();
    shade(c, p, P.inD, -1.9, -2.7, 7.7, 13.3, { lw: .45, bevel: .5 });
    c.beginPath(); c.moveTo(1, 3); c.quadraticCurveTo(2.7, 5.6, 2.5, 8.4); c.moveTo(3.1, 1.6); c.quadraticCurveTo(4.6, 4.1, 4.4, 6.8); line(c, "rgba(20,18,80,.35)", .4);
    c.restore();
  }
  function owlFoot(c, x, lift) {
    for (const dx of [-1.75, 0, 1.75]) shade(c, pC(x + dx, -1 - lift, 1.2), P.amb, x + dx - 1.2, -2.2 - lift, 2.4, 2.4, { lw: .3, hi: false, bevel: 0 });
  }
  function book(c, open, t) {
    if (open) {
      shade(c, pPoly([[-9.8, -1, .8], [0, 0, .4], [9.8, -1, .8], [9.4, -9, .8], [0, -7.8, .4], [-9.4, -9, .8]]), P.cy, -9.8, -9, 19.6, 9, { lw: .45, bevel: .4 });
      for (const s of [-1, 1]) {
        const p = NP(); p.moveTo(0, -.9); p.quadraticCurveTo(s * 4.2, -2.1, s * 8.8, -1.8); p.lineTo(s * 8.5, -9); p.quadraticCurveTo(s * 4.2, -9.3, 0, -8); p.closePath();
        shade(c, p, P.wh, min(0, s * 8.8), -9.3, 8.8, 7.5, { lw: .35, hi: false, bevel: 0 });
        c.beginPath(); for (let i = 0; i < 3; i++) { c.moveTo(s * 1.7, -6.7 + i * 1.7); c.lineTo(s * 6.9, -7 + i * 1.7); } line(c, "rgba(70,80,140,.35)", .35);
      }
      c.save(); c.globalAlpha *= .22 + .08 * sin(t * 4); c.fillStyle = "#fff6c0"; c.fill(pEl(0, -6.4, 9.4, 4.2)); c.restore();
    } else {
      shade(c, pR(-6.5, -8.8, 13, 8.8, 1.2), P.cy, -6.5, -8.8, 13, 8.8, { lw: .45, bevel: .45 });
      c.fillStyle = P.in[1]; c.fill(pR(-6.5, -8.8, 2.1, 8.8, .8));
      c.fillStyle = "rgba(255,255,255,.9)"; c.fill(pR(-1.7, -6.5, 5.3, 4.2, .6));
      c.beginPath(); c.moveTo(-.6, -4.4); c.lineTo(2.5, -4.4); line(c, P.in[1], .55);
    }
  }
  function owlEyes(c, S, season) {
    for (const sx of [-1, 1]) shade(c, pEl(sx * 4.9, -18.8, 5.9, 5.7), ["#ffffff", "#f1f4ff", "#d3daf4", "#9aa2cf"], sx * 4.9 - 5.9, -24.5, 11.8, 11.4, { lw: 0, hiA: .2, bevel: 0 });
    for (const sx of [-1, 1]) {
      const ex = sx * 4.9 + S.lx * 1.25, ey = -18.8 + S.ly * 1.05;
      switch (S.eyes) {
        case "happy": c.beginPath(); c.moveTo(ex - 2.4, ey + 1); c.quadraticCurveTo(ex, ey - 2.7, ex + 2.4, ey + 1); line(c, INK, 1.25); break;
        case "sleep": c.beginPath(); c.moveTo(ex - 2.4, ey - .2); c.quadraticCurveTo(ex, ey + 2.3, ex + 2.4, ey - .2); line(c, INK, 1.15); break;
        case "x": c.beginPath(); c.moveTo(ex - 1.9, ey - 1.9); c.lineTo(ex + 1.9, ey + 1.9); c.moveTo(ex + 1.9, ey - 1.9); c.lineTo(ex - 1.9, ey + 1.9); line(c, INK, 1.15); break;
        case "heart": { const p = NP(); heart(p, ex, ey, 2.4); shade(c, p, P.red, ex - 3.8, ey - 3.1, 7.6, 5.6, { lw: .3, bevel: 0 }); break; }
        case "star": { const p = NP(); star(p, ex, ey, 3.2); shade(c, p, P.gold, ex - 3.2, ey - 3.2, 6.4, 6.4, { lw: .3, bevel: 0 }); break; }
        default: {
          const r = S.eyes === "wide" ? 3.1 : 2.65;
          const g = c.createRadialGradient(ex - .6, ey - .8, .2, ex, ey, r); g.addColorStop(0, "#3a3f66"); g.addColorStop(1, "#0b0c18"); c.fillStyle = g; c.fill(pC(ex, ey, r));
          c.fillStyle = "#fff"; c.fill(pC(ex + .95, ey - 1.05, .9));
          if (S.blink > .05) { // mí mắt
            c.save(); c.clip(pEl(sx * 4.9, -18.8, 5.9, 5.7));
            shade(c, pR(sx * 4.9 - 6.2, -24.6, 12.4, 11.6 * S.blink, 0), P.in, sx * 4.9 - 6.2, -24.6, 12.4, 11.6, { lw: 0, hi: false, bevel: 0 });
            c.restore();
          }
        }
      }
    }
    const dark = season === "summer";
    for (const sx of [-1, 1]) {
      const rim = pC(sx * 4.9, -18.8, 5.5);
      if (dark) { c.save(); c.globalAlpha *= .8; c.fillStyle = "#1a1636"; c.fill(rim); c.restore(); }
      c.lineWidth = 1.4; c.strokeStyle = "#1c1d4d"; c.stroke(rim);
      c.beginPath(); c.arc(sx * 4.9, -18.8, 4.1, 3.6, 4.3); line(c, "rgba(255,255,255,.85)", .65);
    }
    c.beginPath(); c.moveTo(-.6, -19.8); c.quadraticCurveTo(0, -20.9, .6, -19.8); line(c, "#1c1d4d", 1.15);
  }
  function drawOwl(c, S, o, t) {
    const season = o.season || "none", back = S.turn < 0;
    c.save(); c.scale(S.sx, S.sy);
    if (S.rot) { c.translate(0, -16); c.rotate(S.rot); c.translate(0, 16); }
    c.translate(S.dx, 0);
    spinScale(c, S.turn);
    owlFoot(c, -4.7, S.legs[0][1]); owlFoot(c, 4.7, S.legs[1][1]);
    c.save(); c.translate(0, S.bob);
    if (S.tilt) { c.translate(0, -3); c.rotate(S.tilt); c.translate(0, 3); }
    if (S.flap) { owlWing(c, -1, S.aL); owlWing(c, 1, S.aR); }
    shade(c, OWL_BODY, P.in, -12.4, -32, 24.8, 29, { lw: .55, mid: .3, bevel: .85, rim: .45, inner(cc) {
      const hg = cc.createLinearGradient(-12.4, 0, 12.4, 0); hg.addColorStop(0, "rgba(10,8,60,.25)"); hg.addColorStop(.2, "rgba(10,8,60,0)"); hg.addColorStop(.8, "rgba(10,8,60,0)"); hg.addColorStop(1, "rgba(10,8,60,.28)");
      cc.fillStyle = hg; cc.fillRect(-13, -33, 26, 31);
    } });
    if (!back) {
      shade(c, pEl(0, -9.8, 7.8, 7), ["#dcdcfe", "#b2b3f6", "#8d8fe6", "#5f61b8"], -7.8, -16.8, 15.6, 14, { lw: 0, hiA: .3, bevel: 0 });
      c.beginPath(); for (let i = 0; i < 5; i++) { const x = [-3.7, 0, 3.7, -1.85, 1.85][i], y = [-11.6, -11.6, -11.6, -8.2, -8.2][i]; c.moveTo(x - 1.25, y - .5); c.quadraticCurveTo(x, y + .95, x + 1.25, y - .5); } line(c, "rgba(60,58,160,.55)", .45);
      owlEyes(c, S, season);
      const bk = NP(); bk.moveTo(-1.9, -15.6); bk.quadraticCurveTo(0, -16.2, 1.9, -15.6); bk.quadraticCurveTo(.6, -12.4, 0, -12.2); bk.quadraticCurveTo(-.6, -12.4, -1.9, -15.6); bk.closePath();
      shade(c, bk, P.amb, -1.9, -16.2, 3.8, 4, { lw: .35, bevel: 0 });
      blush(c, [-8.8, 8.8], -13.6, S.blush, 1.6);
    }
    if (!S.flap) { owlWing(c, -1, S.aL); owlWing(c, 1, S.aR); }
    if (S.book && !back) { c.save(); c.translate(0, -2.6); book(c, S.book === "open", t); c.restore(); }
    if (S.held && !back) { c.save(); c.translate(10.2, -9.6); upright(c); prop(c, S.held, t); c.restore(); }
    c.save(); c.translate(0, -27.8); headwear(c, season, S, false, t, .86, "owl"); c.restore();
    if (S.sweat) sweat(c, 11.5, -26.5, t);
    c.restore(); c.restore();
    if (S.zzz) zzz(c, 10, -31 + S.bob, t, .85);
    if (S.notes) notes(c, 0, -37, t);
  }

  // ---------- FORKY (xe nâng tự hành) ----------
  function cargo(c, kind, t) { // đáy hàng ở y=0, giữa x=0
    switch (kind) {
      case "gift":
        shade(c, pR(-4.6, -8, 9.2, 8, 1), P.red, -4.6, -8, 9.2, 8, { lw: .4 });
        c.fillStyle = P.gold[1]; c.fill(pR(-.85, -8, 1.7, 8, 0)); c.fill(pR(-4.6, -4.8, 9.2, 1.6, 0));
        { const bw = NP(); ellipse(bw, -1.7, -9, 1.8, 1.15, -.4); ellipse(bw, 1.7, -9, 1.8, 1.15, .4); shade(c, bw, P.gold, -3.5, -10.2, 7, 2.4, { lw: .3, hi: false, bevel: 0 }); }
        break;
      case "banhchung":
        shade(c, pR(-4.6, -7.8, 9.2, 7.8, 1.3), P.green, -4.6, -7.8, 9.2, 7.8, { lw: .4 });
        c.beginPath(); c.moveTo(-1.6, -7.8); c.lineTo(-1.6, 0); c.moveTo(1.6, -7.8); c.lineTo(1.6, 0); c.moveTo(-4.6, -5.2); c.lineTo(4.6, -5.2); c.moveTo(-4.6, -2.6); c.lineTo(4.6, -2.6); line(c, "#eef6cf", .55);
        break;
      case "pumpkin": c.save(); c.scale(1.1, 1.1); prop(c, "pumpkin", t); c.restore(); break;
      case "mooncake":
        shade(c, pR(-4.8, -7, 9.6, 7, 1.3), P.red, -4.8, -7, 9.6, 7, { lw: .4 });
        shade(c, pC(0, -3.5, 2.3), P.gold, -2.3, -5.8, 4.6, 4.6, { lw: .3, hi: false, bevel: 0 });
        break;
      case "ball": {
        const b = pC(0, -4.2, 4.2); c.fillStyle = "#fff"; c.fill(b);
        for (let i = 0; i < 3; i++) { const q = NP(); q.moveTo(0, -4.2); q.arc(0, -4.2, 4.2, i * TAU / 3 + t, i * TAU / 3 + t + TAU / 6); q.closePath(); c.fillStyle = [P.red[1], P.cy[1], P.gold[1]][i]; c.fill(q); }
        shade(c, b, ["rgba(255,255,255,.15)", "rgba(255,255,255,0)", "rgba(0,0,40,.2)", "#7e86ad"], -4.2, -8.4, 8.4, 8.4, { lw: .4, bevel: 0 });
        break;
      }
      case "firework":
        shade(c, pR(-3.8, -8.4, 7.6, 8.4, .8), P.purple, -3.8, -8.4, 7.6, 8.4, { lw: .4 });
        c.fillStyle = P.gold[1]; c.fill(pR(-3.8, -5.7, 7.6, 1.5, 0));
        c.beginPath(); c.moveTo(0, -8.4); c.quadraticCurveTo(1.5, -10.1, .6, -11.3); line(c, "#6b6f80", .45);
        sparkle(c, .6, -11.5, 1.3 + .5 * sin(t * 20), 1, "#fff2a0");
        break;
      default:
        shade(c, pR(-4.6, -7.6, 9.2, 7.6, .8), P.kraft, -4.6, -7.6, 9.2, 7.6, { lw: .4 });
        c.fillStyle = "rgba(63,194,229,.92)"; c.fill(pR(-4.6, -5.5, 9.2, 1.4, 0));
        c.fillStyle = "#fff"; c.fill(pR(-1.7, -3.6, 3.4, 2.5, .4));
        c.font = "800 2px sans-serif"; c.textAlign = "center"; c.fillStyle = P.in[1]; textUp(c, "IU", 0, -1.75);
    }
  }
  function screenFace(c, S, t) {
    const cx = -2.6 + S.lx * 1.1, cy = -17.8 + S.ly * 1;
    c.save(); c.shadowColor = "rgba(90,230,255,.9)"; c.shadowBlur = 2.2;
    c.fillStyle = "#8ff0ff"; c.strokeStyle = "#8ff0ff"; c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = 1.1;
    const e = S.eyes;
    if (e === "dots") {
      for (let i = 0; i < 3; i++) { c.globalAlpha = frac(t * 1.6 - i * .22) < .5 ? 1 : .35; c.fill(pC(cx - 2.4 + i * 2.4, cy, .8)); }
      c.globalAlpha = 1;
    } else {
      for (const sx of [-1, 1]) {
        const x = cx + sx * 2.6, y = cy - .7;
        c.beginPath();
        if (e === "happy") { c.moveTo(x - 1.25, y + .7); c.lineTo(x, y - .75); c.lineTo(x + 1.25, y + .7); c.stroke(); }
        else if (e === "sleep") { c.moveTo(x - 1.25, y + .2); c.lineTo(x + 1.25, y + .2); c.stroke(); }
        else if (e === "x") { c.moveTo(x - 1, y - 1); c.lineTo(x + 1, y + 1); c.moveTo(x + 1, y - 1); c.lineTo(x - 1, y + 1); c.stroke(); }
        else if (e === "heart") { c.fillStyle = "#ff9fbd"; c.shadowColor = "rgba(255,120,170,.9)"; heart(c, x, y, 1.3); c.fill(); }
        else if (e === "star") { c.fillStyle = "#ffe27a"; c.shadowColor = "rgba(255,220,100,.9)"; star(c, x, y, 1.8); c.fill(); }
        else { const h = max(.4, (e === "wide" ? 3.1 : 2.6) * (1 - S.blink)); rrect(c, x - .85, y - h / 2, 1.7, h, .75); c.fill(); }
      }
      c.beginPath(); c.lineWidth = .75;
      if (e === "sleep") { c.font = "800 2.8px sans-serif"; c.textAlign = "center"; textUp(c, "z", cx + 3.6, cy - 1.5 - sin(t * 2)); }
      else if (S.mouth === "open" || S.mouth === "grin") { c.moveTo(cx - 1.5, cy + 1.7); c.quadraticCurveTo(cx, cy + 3.5, cx + 1.5, cy + 1.7); c.closePath(); c.fill(); }
      else if (S.mouth === "o") { ellipse(c, cx, cy + 2.2, .75, .85); c.fill(); }
      else if (S.mouth === "wavy") { c.moveTo(cx - 1.7, cy + 2.2); c.lineTo(cx - .85, cy + 1.7); c.lineTo(cx, cy + 2.2); c.lineTo(cx + .85, cy + 1.7); c.lineTo(cx + 1.7, cy + 2.2); c.stroke(); }
      else { c.arc(cx, cy + 1, 1.4, .2 * Math.PI, .8 * Math.PI); c.stroke(); }
    }
    c.restore();
  }
  function wheel(c, x, r, spin) {
    c.save(); c.translate(x, -r);
    shade(c, pC(0, 0, r), ["#525775", "#2a2d45", "#15172a", "#0b0c16"], -r, -r, 2 * r, 2 * r, { lw: .4, bevel: .4, rim: .25 });
    shade(c, pC(0, 0, r * .54), P.wh, -r * .54, -r * .54, r * 1.08, r * 1.08, { lw: .3, bevel: 0 });
    c.rotate(spin);
    c.beginPath(); for (let i = 0; i < 3; i++) { const a = i * TAU / 3; c.moveTo(0, 0); c.lineTo(cos(a) * r * .5, sin(a) * r * .5); } line(c, P.in[1], .6);
    c.fillStyle = P.in[2]; c.fill(pC(0, 0, r * .17));
    c.restore();
  }
  function drawForky(c, S, o, t) {
    const season = o.season || "none";
    c.save(); c.scale(S.sx, S.sy);
    if (S.rot) { c.translate(0, -13); c.rotate(S.rot); c.translate(0, 13); }
    c.translate(S.dx, 0);
    spinScale(c, S.turn);
    const by = S.bob, fy = -3.8 - S.fork * 13.5;
    c.save(); c.translate(0, by);
    if (S.tilt) { c.translate(0, -3); c.rotate(S.tilt); c.translate(0, 3); }
    shade(c, pR(8.8, -28, 2.4, 25.4, 1), P.inD, 8.8, -28, 2.4, 25.4, { lw: .4, bevel: .3 });
    shade(c, pR(11.3, -28, 1.5, 25.4, .6), P.inD, 11.3, -28, 1.5, 25.4, { lw: .3, hi: false, bevel: 0 });
    const aw = S.antenna;
    c.beginPath(); c.moveTo(2.4, -24.5); c.quadraticCurveTo(2.6 + aw * .5, -27.5, 3 + aw, -30.2); line(c, "#4b4f6e", .6);
    shade(c, pC(3 + aw, -30.6, 1.25), P.cy, 1.75 + aw, -31.85, 2.5, 2.5, { lw: .3, bevel: 0 });
    shade(c, pR(-14, -13.6, 3.6, 9.4, 1.4), P.inD, -14, -13.6, 3.6, 9.4, { lw: .4, bevel: .35 });
    shade(c, pR(-12, -12.4, 21.6, 9, 2.7), P.in, -12, -12.4, 21.6, 9, { lw: .5, bevel: .55 });
    shade(c, pR(-10.8, -25.6, 16.6, 15.6, 3.6), P.cy, -10.8, -25.6, 16.6, 15.6, { lw: .55, mid: .3, bevel: .75, rim: .5, inner(cc) {
      const hg = cc.createLinearGradient(-10.8, 0, 5.8, 0); hg.addColorStop(0, "rgba(6,70,120,.22)"); hg.addColorStop(.2, "rgba(6,70,120,0)"); hg.addColorStop(.85, "rgba(6,70,120,0)"); hg.addColorStop(1, "rgba(6,70,120,.25)");
      cc.fillStyle = hg; cc.fillRect(-11, -26, 17, 16);
    } });
    const on = S.beacon && frac(t * 1.4) < .55;
    if (on) { c.save(); c.globalAlpha *= .45; const rg = c.createRadialGradient(-3.4, -26.2, 0, -3.4, -26.2, 4.4); rg.addColorStop(0, "rgba(255,200,60,1)"); rg.addColorStop(1, "rgba(255,200,60,0)"); c.fillStyle = rg; c.fill(pC(-3.4, -26.2, 4.4)); c.restore(); }
    { const d = NP(); d.arc(-3.4, -25.6, 2.1, Math.PI, 0); d.closePath(); shade(c, d, on ? P.amb : ["#f6d9a0", "#d9a95a", "#b07c2c", "#7a4f12"], -5.5, -27.7, 4.2, 2.2, { lw: .35, bevel: 0 }); }
    const scr = pR(-8.8, -23.1, 12.4, 9.8, 2.3);
    shade(c, scr, ["#24345e", "#121c3a", "#070c1c", "#0b1b3c"], -8.8, -23.1, 12.4, 9.8, { lw: .5, hiA: .1, rim: .2, dim: 0, bevel: .4 });
    c.fillStyle = "rgba(255,255,255,.16)"; c.fill(pR(-7.8, -22.3, 4.4, 1.2, .6));
    if (S.turn >= 0) screenFace(c, S, t);
    c.fillStyle = "#fff"; c.fill(pR(-9.8, -11, 4.8, 4.8, 1.2));
    c.fillStyle = P.in[1]; c.fill(pR4(-9.1, -10.3, 3.4, 3.4, [.3, .3, 1.4, 1.4]));
    c.fillStyle = P.cy[1]; c.fill(pR(-7.85, -10.5, .95, 2.3, .2));
    c.beginPath(); c.moveTo(-3, -7.8); c.lineTo(7.6, -7.8); line(c, "rgba(255,255,255,.35)", .55);
    shade(c, pR(10.4, fy - 7.2, 1.9, 7.8, .5), P.grey, 10.4, fy - 7.2, 1.9, 7.8, { lw: .35, hi: false, bevel: 0 });
    shade(c, pR(10.4, fy - .6, 9.8, 1.7, .6), P.grey, 10.4, fy - .6, 9.8, 1.7, { lw: .35, hi: false, bevel: 0 });
    if (S.cargo) { c.save(); c.translate(15.6, fy - .6); cargo(c, S.cargo, t); c.restore(); }
    c.restore();
    wheel(c, -6.8, 3.6, S.wheel); wheel(c, 5, 3.6, S.wheel);
    if (season !== "summer") { c.save(); c.translate(-2.8, -26.2 + by); headwear(c, season, S, false, t, .8, "forky"); c.restore(); }
    else if (S.turn >= 0) sunglasses(c, -5.2 + S.lx, -.0 + S.lx, -18.5 + by, .64);
    c.restore();
    if (S.zzz) zzz(c, 6, -31 + by, t, .8);
    if (S.notes) notes(c, 0, -35, t);
    if (S.sweat) sweat(c, 7, -27 + by, t);
  }

  // ---------- tư thế (rig) ----------
  const DUR = { crabStep: 7, hop: .56, jump: 1.1, spin: .8, wave: 1.0, dance: 1.0, sidestep: 1.0, clap: .6, moonwalk: .8, cheer: .45, love: 1.2 };
  const POSES = ["crabStep", "idle", "walk", "hop", "jump", "wave", "dance", "spin", "sleep", "cheer", "peek",
    "sidestep", "clap", "moonwalk", "sit", "type", "look", "think", "oops", "love", "fly", "carry"];
  function base(t, seed) {
    const bp = frac((t + seed * 1.7) / 3.9) * 3.9, dbl = (Math.floor((t + seed * 1.7) / 3.9) + seed) % 3 === 0;
    let blink = 0;
    if (bp < .15) blink = sin(bp / .15 * Math.PI);
    else if (dbl && bp > .26 && bp < .41) blink = sin((bp - .26) / .15 * Math.PI);
    return { lift: 0, sx: 1, sy: 1 + .014 * sin(t * 2.3 + seed), rot: 0, bob: 0, tilt: 0, dx: 0, turn: 1,
      legs: [[0, 0], [0, 0], [0, 0], [0, 0]], aL: .42, aR: .8, wL: .95, wR: .7, oL: 0, oR: 0,
      eyes: "open", blink, lx: .22 * sin(t * .37 + seed), ly: 0, mouth: "smile", blush: .25,
      capDy: 0, capRot: .03 * sin(t * 1.3 + seed), tassel: .12 * sin(t * 1.9 + seed), held: null, zzz: 0, sweat: 0, notes: 0,
      flap: 0, book: null, fork: .15, wheel: 0, antenna: .5 * sin(t * 2.1 + seed), beacon: 1, cargo: null };
  }
  function walkLegs(S, t, T, amp, lift) {
    const ph = t / T;
    for (let i = 0; i < 4; i++) { const p = (ph + (i % 2) * .5) * TAU; S.legs[i] = [-cos(p) * amp, max(0, sin(p)) * lift]; }
    S.bob = -abs(sin(ph * TAU)) * .7;
  }
  function jumpArc(u, crouchEnd, landStart, height) { // trả về [lift, sx, sy]
    if (u < crouchEnd) { const k = sin(u / crouchEnd * Math.PI / 2); return [0, 1 + .1 * k, 1 - .16 * k]; }
    if (u > landStart) { const k = sin((u - landStart) / (1 - landStart) * Math.PI); return [0, 1 + .12 * k, 1 - .14 * k]; }
    const k = (u - crouchEnd) / (landStart - crouchEnd), h = sin(k * Math.PI) * height;
    const st = k < .35 ? .1 * (1 - k / .35) : 0;
    return [h, 1 - st * .6, 1 + st];
  }
  function rig(kind, pose, t, o) {
    const seed = (o.seed != null ? o.seed : { cua: 0, owl: 1.3, forky: 2.6 }[kind] || 0);
    const S = base(t, seed);
    const season = o.season || "none";
    if (kind === "cua") S.held = { tet: "lixi", moon: "lantern", halloween: "pumpkin", newyear: "sparkler", christmas: "candy" }[season] || null;
    if (kind === "owl") { S.book = "closed"; S.aL = -.55; S.aR = -.55; }
    if (kind === "forky") S.cargo = { christmas: "gift", tet: "banhchung", halloween: "pumpkin", moon: "mooncake", summer: "ball", newyear: "firework" }[season] || "box";
    const u = d => frac(t / d);
    switch (pose) {
      case "walk": case "carry": {
        if (kind === "cua") { walkLegs(S, t, .44, 1.7, 2.4); S.aR = .72 + .14 * osc(t, .88); S.aL = .4 - .14 * osc(t, .88); S.lx = 1; S.tilt = .03 * osc(t, .88); S.tassel = -.25 + .15 * osc(t, .44); S.oR = .5 + .5 * osc(t, 1.3); }
        else if (kind === "owl") { const p = t / .5; S.legs[0][1] = max(0, sin(p * TAU)) * 1.8; S.legs[1][1] = max(0, -sin(p * TAU)) * 1.8; S.tilt = .09 * sin(p * TAU); S.bob = -abs(sin(p * TAU)) * .8; S.lx = 1; S.aL = -.4 + .1 * sin(p * TAU); S.aR = -.4 - .1 * sin(p * TAU); }
        else { S.wheel = t * 9; S.bob = -.35 * abs(sin(t * 14)); S.antenna = -1.2 + .5 * sin(t * 9); S.lx = 1; S.fork = pose === "carry" ? .35 : .2; S.tilt = -.02; }
        break;
      }
      case "hop": {
        const [h, sx, sy] = jumpArc(u(DUR.hop), .16, .84, kind === "owl" ? 9 : 8);
        S.lift = h; S.sx = sx; S.sy = sy; S.eyes = h > 2 ? "happy" : "open"; S.mouth = h > 2 ? "open" : "smile";
        if (h > 1) { for (const l of S.legs) l[1] = 1.4; S.aL = .9; S.aR = 1.1; }
        if (kind === "owl") { S.flap = 1; S.aL = S.aR = h > 1 ? .4 + .9 * abs(sin(t * 22)) : -.3; S.book = null; }
        if (kind === "forky") { S.fork = .2 + h / 20; S.wheel = t * 6; }
        break;
      }
      case "jump": {
        const k = u(DUR.jump), [h, sx, sy] = jumpArc(k, .22, .82, kind === "cua" ? 24 : 20);
        S.lift = h; S.sx = sx; S.sy = sy;
        if (h > 1) { S.eyes = "happy"; S.mouth = "open"; S.aL = S.aR = 1.35; S.wL = S.wR = .1; S.oL = S.oR = 0; for (const l of S.legs) l[1] = 2.2; S.legs[0][0] = -1.5; S.legs[3][0] = 1.5; S.blush = .8; S.tassel = .6 * sin(k * TAU * 2); S.capDy = -1.4 * sin((k - .22) / .6 * Math.PI); }
        else if (k < .22) { S.aL = S.aR = -.15; S.eyes = "open"; S.mouth = "o"; }
        if (kind === "owl") { S.flap = 1; S.book = null; if (h > 1) S.aL = S.aR = .3 + 1.1 * abs(sin(t * 18)); }
        if (kind === "forky") { S.fork = h > 1 ? .9 : .1; S.wheel = t * 12; S.antenna = -2 * sin(k * TAU); }
        break;
      }
      case "wave": {
        if (kind === "cua") { S.aR = 1.15 + .35 * osc(t, .5); S.wR = .2 + .3 * osc(t, .5, .25); S.aL = .25; S.tilt = -.05; S.eyes = u(1.6) < .5 ? "happy" : "open"; S.mouth = "grin"; S.blush = .8; S.oR = 0; }
        else if (kind === "owl") { S.aR = 1.4 + .4 * osc(t, .45); S.aL = -.55; S.tilt = -.06; S.eyes = "happy"; S.mouth = "smile"; S.book = "closed"; }
        else { S.fork = .55 + .35 * osc(t, .5); S.eyes = "happy"; S.mouth = "grin"; S.antenna = 1.5 * osc(t, .5); S.tilt = .03 * osc(t, .5); }
        break;
      }
      case "crabStep": {
        // 12 phách bò ngang, 2 phách kết. Hai bên kẹp lệch nửa chu kỳ.
        const swing = cos(TAU * t), pulse = sin(2 * TAU * t);
        const finish = smooth((t - 5.95) / .32), drive = 1 - finish;
        S.crabStep = true; S.held = null; S.book = null; S.lx = 0; S.eyes = "happy"; S.mouth = "grin";
        S.blush = .68; S.notes = !o.compact && t < 6.1;
        walkLegs(S, t, .5, 2.1 * drive, 4.8 * drive);
        S.bob = -1.2 - 1.8 * pulse * drive - 1.4 * finish;
        S.tilt = .078 * swing * drive;
        S.capRot = -.07 * swing * drive; S.tassel = .32 * sin(TAU * t);
        S.oL = smooth(.5 + swing) * drive; S.oR = smooth(.5 - swing) * drive;
        S.aL = .6 + .42 * swing * drive + .55 * finish;
        S.aR = .6 - .42 * swing * drive + .55 * finish;
        S.wL = 1.26 - S.aL + .2 * finish; S.wR = 1.26 - S.aR + .2 * finish;
        S.dx = o.compact ? 2.5 * sin(Math.PI * t) * drive : 0;
        if (kind === "owl") { S.flap = 1; S.aL = S.aR = .65 + .7 * pulse; }
        if (kind === "forky") { S.wheel = t * 15; S.fork = .45 + .35 * pulse; }
        break;
      }
      case "dance": case "clap": case "sidestep": case "moonwalk": {
        const beat = t / .5;
        S.eyes = "happy"; S.mouth = frac(beat) < .5 ? "open" : "grin"; S.blush = .9; S.notes = 1;
        S.bob = 1.2 * abs(sin(beat * Math.PI)); S.tilt = .1 * sin(beat * Math.PI);
        if (pose === "dance") {
          S.aL = .3 + 1 * max(0, sin(beat * Math.PI)); S.aR = .3 + 1 * max(0, -sin(beat * Math.PI));
          walkLegs(S, t, 1, 1.2, 2); S.bob = 1.2 * abs(sin(beat * Math.PI));
        } else if (pose === "clap") {
          const cl = abs(sin(t * Math.PI / .3)); // 2 càng vung vào nhau rồi kẹp "tách"
          S.aL = S.aR = 1.05 + .32 * cl; S.wL = S.wR = .3 + .5 * cl; S.oL = S.oR = cl; S.lift = 1.6 * abs(sin(beat * Math.PI)); S.tilt = 0;
        } else if (pose === "sidestep") {
          S.dx = 3.2 * sin(t * TAU / DUR.sidestep); S.tilt = -.12 * sin(t * TAU / DUR.sidestep); S.aL = .2 + .6 * max(0, sin(t * TAU)); S.aR = .2 + .6 * max(0, -sin(t * TAU)); walkLegs(S, t, .5, 1.5, 2);
        } else { // moonwalk: chân trượt ra sau, người ngả, tay "hee-hee"
          const ph = t / DUR.moonwalk;
          for (let i = 0; i < 4; i++) { const p = frac(ph + (i % 2) * .5); S.legs[i] = p < .7 ? [2 - p / .7 * 4, 0] : [-2 + (p - .7) / .3 * 4, sin((p - .7) / .3 * Math.PI) * 2.2]; }
          S.tilt = -.1; S.aR = 1.5; S.wR = -.3; S.aL = -.1; S.bob = .4 * sin(ph * TAU * 2); S.lx = -1; S.mouth = "o";
        }
        if (kind === "owl") { S.flap = 1; S.book = null; S.aL = .2 + 1.1 * max(0, sin(beat * Math.PI)); S.aR = .2 + 1.1 * max(0, -sin(beat * Math.PI)); S.legs[0][1] = 1.6 * max(0, sin(beat * Math.PI)); S.legs[1][1] = 1.6 * max(0, -sin(beat * Math.PI)); }
        if (kind === "forky") { S.fork = .3 + .5 * abs(sin(beat * Math.PI)); S.tilt = .08 * sin(beat * Math.PI); S.wheel = sin(beat * Math.PI) * 2; S.antenna = 2 * sin(beat * Math.PI); }
        break;
      }
      case "spin": {
        const k = u(DUR.spin); S.turn = cos(k * TAU); S.lift = 3 * sin(k * Math.PI); S.aL = S.aR = .9; S.eyes = "happy"; S.mouth = "open"; S.tassel = .8 * sin(k * TAU);
        if (kind === "owl") { S.flap = 1; S.book = null; S.aL = S.aR = .9; }
        if (kind === "forky") { S.fork = .5; S.wheel = t * 10; }
        break;
      }
      case "sit": case "sleep": case "type": {
        if (kind === "cua") { S.bob = 4.2; S.legs = [[-1.6, 0], [-.6, 0], [.6, 0], [1.6, 0]]; S.aL = -.42; S.aR = -.36; S.wL = S.wR = 1.45; }
        if (kind === "owl") { S.bob = 1.6; S.sy *= .97; }
        if (kind === "forky") { S.fork = 0; S.bob = .4; }
        if (pose === "sleep") {
          S.eyes = "sleep"; S.mouth = "o"; S.blink = 0; S.zzz = 1; S.tilt = .07; S.sy = 1 + .03 * sin(t * 1.6); S.lx = 0; S.capRot = .12; S.capDy = .6; S.tassel = .2; S.blush = .5;
          if (kind === "owl") { S.book = "closed"; S.tilt = .12; }
          if (kind === "forky") { S.beacon = 0; S.antenna = 1.8; }
        } else if (pose === "type") {
          S.ly = .9; S.lx = 0; S.mouth = "flat";
          if (kind === "cua") { S.held = "laptop"; S.aL = .05 + .14 * max(0, sin(t * 17)); S.aR = .05 + .14 * max(0, -sin(t * 17)); S.wL = S.wR = 1.25; S.oL = S.oR = .7; }
          if (kind === "owl") { S.book = "open"; S.lx = .9 * sin(t * 1.4); S.ly = .7; S.aL = S.aR = -.2; }
          if (kind === "forky") { S.eyes = "dots"; S.fork = .2 + .1 * sin(t * 3); }
        } else { S.lx = .3 * sin(t * .5 + seed); if (kind === "owl") S.book = "open"; }
        break;
      }
      case "cheer": case "love": {
        const love = pose === "love";
        const k = u(love ? .6 : DUR.cheer); S.lift = (love ? 2.4 : 5) * abs(sin(k * Math.PI)); S.sy = 1 + .05 * sin(k * TAU);
        S.eyes = love ? "heart" : (u(1.8) < .5 ? "star" : "happy"); S.mouth = "open"; S.blush = 1;
        S.aL = S.aR = love ? .9 : 1.35 + .12 * sin(t * 26); S.oL = S.oR = abs(sin(t * 9)); S.wL = S.wR = .15;
        if (kind === "owl") { S.flap = 1; S.book = null; S.aL = S.aR = 1.2 + .3 * sin(t * 20); }
        if (kind === "forky") { S.fork = love ? .4 : .85 + .1 * sin(t * 12); S.antenna = 1.5 * sin(t * 14); }
        break;
      }
      case "peek": {
        S.tilt = .26; S.lx = 1; S.ly = .2; S.aR = .9 + .3 * osc(t, .7); S.wR = .3; S.eyes = u(2.2) < .12 ? "happy" : "open"; S.mouth = "cat";
        if (kind === "forky") S.tilt = .12;
        break;
      }
      case "look": {
        S.ly = -1; S.lx = .3 * sin(t * .8); S.mouth = "o"; S.tilt = -.03; S.aL = .55; S.aR = .95; S.eyes = "wide";
        if (kind === "owl") S.book = "closed";
        break;
      }
      case "think": {
        S.lx = .8; S.ly = -.9; S.mouth = "wavy"; S.aL = .05; S.wL = 1.4; S.tilt = .05 * sin(t * 1.5); S.blush = 0; S.qmark = kind === "cua" ? 1 : 0;
        if (kind === "owl") { S.aR = .9; }
        if (kind === "forky") { S.eyes = "dots"; S.antenna = 1.5 * sin(t * 4); }
        break;
      }
      case "oops": {
        S.eyes = "x"; S.mouth = "wavy"; S.sweat = 1; S.tilt = .09 * sin(t * 14); S.aL = 1.2 + .3 * sin(t * 18); S.aR = 1.2 + .3 * sin(t * 18 + 2); S.blush = 0; S.capRot = .2 * sin(t * 9);
        if (kind === "owl") { S.flap = 1; S.book = null; }
        if (kind === "forky") { S.fork = 0; S.beacon = 1; }
        break;
      }
      case "fly": {
        S.held = kind === "cua" ? "jetpack" : S.held; S.tilt = .12; S.aL = .25 + .08 * sin(t * 8); S.aR = .55 + .08 * sin(t * 8 + 1); S.wL = S.wR = .5; S.eyes = u(1.2) < .5 ? "happy" : "wide"; S.mouth = "open"; S.blush = 1;
        for (let i = 0; i < 4; i++) S.legs[i] = [(i - 1.5) * .8 + .8 * sin(t * 9 + i), 3 + .8 * sin(t * 7 + i)];
        S.tassel = -.9; S.capRot = -.1;
        if (kind === "owl") { S.flap = 1; S.book = null; S.aL = S.aR = .3 + 1.1 * abs(sin(t * 16)); }
        if (kind === "forky") { S.wheel = t * 20; S.fork = .6; }
        break;
      }
      default: { // idle
        const k = frac(t / 7 + seed * .13);
        if (kind === "cua") { S.aR = .85 + .06 * sin(t * 1.4); S.aL = .09 + .04 * sin(t * 1.4 + 1); S.wL = 1.12; S.wR = .39; S.oR = k > .6 && k < .66 ? abs(sin((k - .6) / .06 * TAU)) : 0; }
        if (kind === "forky") { S.fork = .15 + (k > .5 && k < .7 ? sin((k - .5) / .2 * Math.PI) * .5 : 0); }
        if (kind === "owl" && k > .55 && k < .75) { S.book = "open"; S.ly = .6; S.lx = .7 * sin(t * 1.5); }
      }
    }
    if (o.compact) { S.held = null; S.notes = 0; S.tilt *= .65; S.lift = min(2, S.lift); }
    if (o.reduced) { S.lift = 0; S.sx = 1; S.sy = 1; S.blink = 0; S.notes = 0; }
    return S;
  }

  const LIST = [
    { id: "cua", name: "Cua IU", unlockLevel: 1, desc: "Linh vật chính – cua xanh đội mũ cử nhân, đi ngang cực chất." },
    { id: "owl", name: "Cú Bác Học", unlockLevel: 2, desc: "Cú tròn đeo kính, lúc nào cũng ôm sách, thích bay lò cò." },
    { id: "forky", name: "Forky", unlockLevel: 3, desc: "Xe nâng tự hành tí hon của dân Logistics, chở hàng khắp nơi." },
  ];
  const KINDS = { cua: { draw: drawCua, shadow: 21, box: [-32, -46, 64, 46] }, owl: { draw: drawOwl, shadow: 13, box: [-13, -33, 26, 33] }, forky: { draw: drawForky, shadow: 16, box: [-14, -32, 35, 32] } };

  function shadowAt(c, w, lift) {
    const k = 1 / (1 + lift / 16);
    c.save(); c.scale(1, .24);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, w * k);
    g.addColorStop(0, `rgba(10,30,70,${.3 * k})`); g.addColorStop(.7, `rgba(10,30,70,${.16 * k})`); g.addColorStop(1, "rgba(10,30,70,0)");
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, w * k, 0, TAU); c.fill(); c.restore();
  }

  // Một dải cảnh nhỏ vẽ phía sau các bạn. Tất cả dùng lại đồng hồ và canvas hiện có.
  function festival(c, w, y, t, season, hunt = -1, popup = false) {
    if (hunt < 0 && !["christmas", "tet", "halloween"].includes(season)) return;
    c.save(); c.translate(0, y);
    c.beginPath(); c.rect(0, -55, w, 58); c.clip();
    const dot = (x, y, r, color) => { c.fillStyle = color; c.fill(pC(x, y, r)); };
    const halo = (x, y, r, rgb) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(" + rgb + ",.72)"); g.addColorStop(1, "rgba(" + rgb + ",0)");
      dot(x, y, r, g);
    };
    if (hunt >= 0) {
      // Trứng lăn vào, bật nắp rồi lộ tai thỏ và gương mặt bất ngờ.
      for (let i = 0; i < 3; i++) {
        const q = hunt - i * .24; if (q < 0) continue;
        const pop = smooth((q - 1.55) / .36), leave = smooth((q - 4.7) / .65);
        const x = w * (.18 + i * .32) + (1 - smooth(q)) * (i === 1 ? -95 : 72);
        const y = -11 - 15 * abs(sin(Math.PI * q * 2)) * (1 - smooth(q / 1.6)) + 42 * leave;
        c.save(); c.translate(x, y); c.rotate(.24 * sin(6 * q) * (1 - pop));
        const tone = [P.pink, P.cy, P.purple][i];
        halo(0, -4, 20, "255,233,159");
        if (pop > 0) {
          c.save(); c.translate(0, -11 * pop);
          for (const side of [-1, 1]) {
            c.save(); c.translate(4 * side, -9); c.rotate(side * (.24 + .18 * sin(q * 7)));
            shade(c, pEl(0, 0, 3.2, 8), P.wh, -3, -8, 6, 16, { lw: .5 });
            c.fillStyle = "#fc99ba"; c.fill(pEl(0, 0, 1.4, 5)); c.restore();
          }
          shade(c, pEl(0, 0, 8, 7), P.wh, -8, -7, 16, 14, { lw: .6 });
          for (const side of [-1, 1]) dot(3.6 * side, 0, 1.05, INK);
          dot(0, 1.1, 1, "#db5486"); c.restore();
          for (let j = 0; j < 5; j++) sparkle(c, cos(j * 1.6) * 17, -14 + 13 * sin(j * 1.6), 1.5 + sin(q * 5 + j), .9, "#ffb327");
        }
        c.save(); c.beginPath(); c.rect(-11, -11 + pop * 10, 22, 24); c.clip();
        shade(c, pEl(0, 0, 9, 11), tone, -9, -11, 18, 22, { lw: .6 });
        c.beginPath(); c.moveTo(-7, 3);
        for (let j = 1; j <= 4; j++) c.lineTo(-7 + 3.5 * j, j % 2 ? 6 : 3);
        line(c, "#fff5d8", 1.7); c.restore(); c.restore();
      }
    } else if (season === "christmas") {
      // Trong popup đã có dây đèn. Xe quà trượt sau lưng cua, để lại vệt sao.
      if (popup) {
        c.save(); c.translate(-25 + (w + 50) * frac((t + 1.75) / 10), -23 - 7 * sin(t * 1.8));
        c.rotate(-.12 * cos(t * 1.8));
        for (let j = 0; j < 6; j++) sparkle(c, -15 - 5 * j, 2 + sin(t * 4 + j) * 2, 2 - .21 * j, .92 - .14 * j, "#ffbf37");
        for (let i = 0; i < 2; i++) {
          const x = i * 8 - 10, h = 9 - i * 3;
          shade(c, pR(x, -h, 8, h, 1), i ? P.green : P.gold, x, -h, 8, h, { lw: .45 });
          c.fillStyle = "#fff9cd"; c.fillRect(x + 3, -h, 1.8, h);
        }
        c.beginPath(); c.moveTo(-12, 7); c.lineTo(10, 7); c.quadraticCurveTo(16, 7, 14, 3);
        line(c, "#d98919", 1.5);
        shade(c, pPoly([[-13, -3], [7, -1], [12, -4], [8, 5], [-9, 5]]), P.red, -13, -4, 25, 9, { lw: .55 });
        c.restore();
      } else for (let edge = 0; edge < 2; edge++) {
        c.save(); c.translate(edge ? w : 0, -50); if (edge) c.scale(-1, 1);
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(51, 24, 102, -6); line(c, "#295660", 1.25);
        for (let i = 0; i < 7; i++) {
          const u = (i + .45) / 7, x = 102 * u, b = 48 * u - 54 * u * u;
          c.fillStyle = "#254854"; c.fillRect(x - 1.2, b, 2.4, 4);
          halo(x, b + 5, 7 + 2 * sin(t * 4 + i), "255,222,124");
          dot(x, b + 5, 2.75, ["#ff4761", "#ffbe22", "#12b79a"][i % 3]);
          dot(x - .7, b + 4.3, 1, "#fff6da");
        }
        c.restore();
      }
      for (let i = 0; i < 8; i++) {
        const v = frac(t * .22 + i * .37);
        sparkle(c, w * (i + .5) / 8 + 7 * sin(t + i), -52 + v * 50, 2.5, sin(v * Math.PI), "#fff");
      }
    } else if (season === "tet") {
      for (let i = 0; i < 4; i++) {
        c.save(); c.translate(i < 2 ? 17 + i * 23 : w - 17 - (i - 2) * 23, -54);
        c.rotate(.13 * sin(t * 2 + i)); const y = 15 + 8 * (i % 2);
        c.fillStyle = "#a72831"; c.fillRect(-.6, 0, 1.2, y + 12);
        halo(0, y, 16, "255,177,35");
        shade(c, pEl(0, y, 8.4, 8.8), P.red, -8, y - 9, 16, 18, { lw: .6 });
        c.strokeStyle = "#ffcb57"; c.lineWidth = .85; c.stroke(pEl(0, y, 4, 8.5));
        c.fillStyle = "#ffd24d"; c.fillRect(-4, y - 9, 8, 2); c.fillRect(-4, y + 7, 8, 2); c.fillRect(-1.6, y + 11, 3.2, 5);
        c.restore();
      }
      for (let i = 1; i < 7; i++) {
        c.save(); c.translate(w * i / 7 + 9 * sin(t + i), -53 + 53 * frac(t * .19 + i * .31)); c.rotate(t + i);
        flowerPin(c, 0, 0, i % 2 ? P.gold : P.pink, 1.18); c.restore();
      }
    } else {
      halo(w - 39, -34, 21, "255,173,79"); dot(w - 39, -34, 11, "#ffcf79");
      for (let i = 0; i < 4; i++) {
        c.save(); c.translate(w + 12 - (w + 24) * frac(t * .095 + i * .26), -34 + 10 * sin(2.3 * t + i * 5));
        c.fillStyle = "#37215e"; c.fill(pEl(0, 0, 3.4, 4));
        for (const side of [-1, 1]) {
          c.save(); c.scale(side, 1); const up = 5 * sin(t * 12 + i);
          c.beginPath(); c.moveTo(1, -1); c.quadraticCurveTo(5, -8 + up, 12, -4 + up);
          c.quadraticCurveTo(8, -2 + up, 9, 2 + up); c.quadraticCurveTo(5, -1, 2, 4); c.fill(); c.restore();
          dot(side * 1.35, -.6, .8, "#ffd275");
        }
        c.restore();
      }
    }
    c.restore();
  }

  globalThis.IUSprites = Object.freeze({
    version: VERSION, W, H, festival,
    list: LIST.map(p => Object.freeze({ ...p })),
    poses: POSES.slice(),
    durations: Object.freeze({ ...DUR }),
    // Khung thân (đơn vị scale 1, tính từ góc trên-trái của khung W×H) để bắt chuột.
    bounds(id) { const k = KINDS[id] || KINDS.cua, b = k.box; return { x: W / 2 + b[0], y: H + b[1], w: b[2], h: b[3] }; },
    lift(id, pose, t, o = {}) { const p = LIST.find(x => x.id === id) ? id : "cua"; return rig(p, pose, t || 0, o).lift; },
    draw(ctx, id, pose, t, o = {}) {
      const kind = KINDS[id] ? id : "cua", k = KINDS[kind], s = o.scale || 1;
      const S = rig(kind, POSES.includes(pose) ? pose : "idle", t || 0, o);
      if (o.front) { S.lx = 0; S.blink = 0; S.held = null; }
      if (o.look) { S.lx = clamp(o.look.x || 0, -1, 1); S.ly = clamp(o.look.y || 0, -1, 1); }
      ctx.save();
      if (o.alpha != null && o.alpha < 1) ctx.globalAlpha *= max(0, o.alpha);
      ctx.translate((o.x || 0) + W * s / 2, (o.y || 0) + H * s);
      ctx.scale(o.flip ? -s : s, s);
      const lift = o.noLift ? 0 : S.lift;
      if (o.shadow !== false) shadowAt(ctx, k.shadow, (o.air || 0) + lift);
      if (o.air) ctx.translate(0, -o.air);
      if (lift) ctx.translate(0, -lift);
      k.draw(ctx, S, o, t || 0);
      ctx.restore();
      return S;
    },
  });

  // ---------- trạng thái + cấp độ (chrome.storage.local "iu_pet") ----------
  const KEY = "iu_pet", LV = [0, 30, 90];
  const IDS = LIST.map(p => p.id);
  const DEF = () => ({ xp: 0, pet: "cua", on: true, edusoft: true, fx: true, seen: {} });
  function clean(v) {
    const d = DEF(); if (!v || typeof v !== "object") return d;
    const xp = Number(v.xp);
    d.xp = Number.isFinite(xp) && xp >= 0 ? Math.min(99999, Math.floor(xp)) : 0;
    d.pet = IDS.includes(v.pet) ? v.pet : "cua";
    for (const k of ["on", "edusoft", "fx"]) if (typeof v[k] === "boolean") d[k] = v[k];
    if (v.seen && typeof v.seen === "object") for (const [k, x] of Object.entries(v.seen)) if (/^[a-z0-9_]{1,24}$/i.test(k) && (typeof x === "boolean" || typeof x === "number")) d.seen[k] = x;
    if (v.mig === 1) d.mig = 1;
    return d;
  }
  const store = () => globalThis.chrome && chrome.storage && chrome.storage.local;
  // Chỉ trang của tiện ích mới đọc được localStorage cũ (iu_pet_xp_v31, iu_companion).
  function legacy() {
    try {
      if (location.protocol !== "chrome-extension:") return null;
      const xp = Number(localStorage.getItem("iu_pet_xp_v31")), comp = localStorage.getItem("iu_companion");
      return { xp: Number.isSafeInteger(xp) && xp >= 0 && xp <= 99999 ? xp : 0, off: comp === "-1" };
    } catch { return null; }
  }
  let chain = Promise.resolve();
  async function read() {
    const st = store(); if (!st) return DEF();
    let raw;
    try { raw = (await st.get(KEY))[KEY]; } catch { return DEF(); }
    let v = clean(raw);
    if (v.mig !== 1) {
      const old = legacy();
      if (old) { // gộp một lần, không bao giờ làm giảm xu
        v.xp = Math.max(v.xp, old.xp); if (!raw && old.off) v.on = false; v.mig = 1;
        try { await st.set({ [KEY]: v }); } catch { /* giữ trong bộ nhớ */ }
      }
    }
    return v;
  }
  globalThis.IUPetState = Object.freeze({
    key: KEY,
    thresholds: LV.slice(),
    levelNames: ["Tân sinh viên", "Sinh viên chăm", "Cử nhân"],
    levelOf: xp => (xp >= LV[2] ? 3 : xp >= LV[1] ? 2 : 1),
    unlocked: xp => LIST.filter(p => p.unlockLevel <= (xp >= LV[2] ? 3 : xp >= LV[1] ? 2 : 1)).map(p => p.id),
    get: () => (chain = chain.then(read, read)),
    set(patch) {
      return (chain = chain.then(async () => {
        const cur = await read(), p = patch || {};
        const next = clean({ ...cur, ...p, seen: { ...cur.seen, ...(p.seen || {}) }, mig: cur.mig });
        try { const st = store(); if (st) await st.set({ [KEY]: next }); } catch { /* vẫn trả trạng thái mới */ }
        return next;
      }).catch(() => DEF()));
    },
    // Cộng xu nguyên tử (tránh mất xu khi nhiều phần thưởng tới liền nhau). Trả { before, after, state }.
    add(n) {
      return (chain = chain.then(async () => {
        const cur = await read(), inc = Math.max(0, Math.min(1000, Math.floor(Number(n) || 0)));
        const next = clean({ ...cur, xp: cur.xp + inc, mig: cur.mig });
        try { const st = store(); if (st && inc) await st.set({ [KEY]: next }); } catch { return null; }
        return { before: cur.xp, after: next.xp, state: next };
      }).catch(() => null));
    },
  });
})();
