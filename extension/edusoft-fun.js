// IU Helper 3.2 – Nhóm C: thú cưng dạo chơi + cảnh mùa + mascot cạnh môn đã chọn trên Edusoft.
// CHỈ TRANG TRÍ, KHÔNG BAO GIỜ CAN THIỆP ĐĂNG KÝ:
//  • Mọi lớp phủ pointer-events:none. Ngoại lệ duy nhất: mascot nhỏ ở LỀ trang Xem CTĐT (không nằm trên bảng/nút nào).
//  • Không bấm, không focus, không điền, không submit, không tick, không đổi trang, không gửi mạng.
//  • Tự gỡ sạch khi: đang chạy đăng ký/lấy lớp (eds_run.active), <html data-eds-auto="1">, trang đăng nhập,
//    trong khoảng 10 phút trước → 30 phút sau giờ mở đăng ký (eds_settings.startTime), đang tự đăng nhập rồi chuyển trang (eds_goto).
//  • Mascot cạnh môn KHÔNG BAO GIỜ đè lên ô nào của bảng: chỉ đặt ở lề trống ngoài bảng, không có lề thì bỏ qua.
(() => {
  "use strict";
  if (window.top !== window.self || window.__iuFunLoaded) return;
  window.__iuFunLoaded = true;

  const Z = 2147482000;                 // dưới bảng IU Helper (#iu-panel 2147483647, ô tìm CTĐT 2147483000, toast 2147483001)
  const STRIP_H = 128, GROUND_H = 12, FPS = 20, ROW_CAP = 4, ROW_FPS = 20, NAP_MS = 90e3;
  const KEYS = ["iu_pet", "iu_theme", "eds_run", "eds_settings", "eds_goto", "eds_registered", "iu_roadmap"];
  const PANELS = "#iu-panel,#iu-ctdt-box,#iu-toast";
  const OWN = "#iu-fun-roam,#iu-fun-ground,#iu-fun-rows,.iu-fun-inl";
  const FACES_RIGHT = true;             // khung vẽ của IUSprites quay mặt sang phải khi flip=false
  const ctCode = (t) => { const m = String(t || "").trim().match(/^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}(?![a-z])/); return m ? m[0] : ""; };
  const CODE_RE = /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const hits = (a, b, pad = 0) => a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
  const anyHit = (a, list, pad = 0) => { for (const b of list) if (hits(a, b, pad)) return true; return false; };
  const reduceMq = globalThis.IUMotionQuery || matchMedia("(prefers-reduced-motion: reduce)");   // 3.3.1: theo công tắc Chuyển động
  const reduced = () => reduceMq.matches;
  const dprOf = () => window.devicePixelRatio || 1;
  const isOwn = (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return !!(e && e.closest && e.closest(OWN)); };
  const inPanel = (e) => !!(e && e.closest && e.closest(PANELS));
  const isDk = () => /page=dkmonhoc/i.test(location.href);
  const isCtdt = () => /page=ctdtkhoisv/i.test(location.href);
  const isLogin = () => /page=(dangnhap|logout)/i.test(location.href) || !!document.getElementById("ContentPlaceHolder1_ctl00_txtMatKhau")
    || [...document.querySelectorAll("input[type=password]")].some((i) => i.offsetWidth || i.offsetHeight);

  const extOk = () => { try { return !!(globalThis.chrome && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local); } catch (e) { return false; } };
  if (!extOk()) return;

  function sget(keys) {
    return new Promise((res) => {
      try {
        if (!extOk()) return res({});
        const p = chrome.storage.local.get(keys, (o) => { try { void chrome.runtime.lastError; } catch (e) {} res(o || {}); });
        if (p && typeof p.then === "function") p.then((o) => res(o || {}), () => res({}));
      } catch (e) { res({}); }
    });
  }

  const S = { err: "", st: {}, blocked: "init", petOn: false, fxOn: false, season: "none", level: 1, mainPet: "", pets: [] };
  let dead = false;
  const offs = [];
  const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); offs.push(() => t.removeEventListener(ev, fn, opt)); };

  // ---------------- vẽ thú (IUSprites của nhóm B; dự phòng: cua pixel tối giản) ----------------
  const SW = () => (globalThis.IUSprites && +IUSprites.W) || 48;
  const SH = () => (globalThis.IUSprites && +IUSprites.H) || 44;
  const POSE_ALT = { climb: "walk", peek: "idle", sit: "idle", hop: "walk", spin: "dance", cheer: "wave", jump: "hop", clap: "wave", love: "cheer",
    moonwalk: "walk", sidestep: "walk", think: "idle", look: "idle", type: "idle", oops: "idle", fly: "hop", carry: "walk" };
  const rich = () => !!(globalThis.IUSprites && IUSprites.version);          // sprites thật của nhóm B: tự nảy, tự vẽ nốt nhạc / zzz
  const cyc = (pose, d) => { const D = globalThis.IUSprites && IUSprites.durations; return (D && +D[pose]) || d; };
  function petBox(id) {                                                       // khung thân thật trong khung W×H (để cắt sát mascot cạnh môn)
    try { const b = globalThis.IUSprites && IUSprites.bounds && IUSprites.bounds(id); if (b && b.w > 0 && b.h > 0) return b; } catch (e) {}
    return { x: 0, y: 0, w: SW(), h: SH() };
  }
  function poseOk(p) {
    const L = globalThis.IUSprites && IUSprites.poses;
    if (!Array.isArray(L) || !L.length || L.includes(p)) return p;
    let q = POSE_ALT[p]; while (q && !L.includes(q)) q = POSE_ALT[q];
    return q || (L.includes("idle") ? "idle" : L[0]);
  }
  let spriteErr = 0;
  function drawSprite(ctx, id, pose, t, o) {
    const SP = globalThis.IUSprites;
    if (SP && typeof SP.draw === "function" && spriteErr < 25) {
      ctx.save();
      try { SP.draw(ctx, id, poseOk(pose), t, o); ctx.restore(); return; } catch (e) { spriteErr++; S.spriteErr = String(e && e.message || e); }
      ctx.restore();
    }
    fallbackCrab(ctx, pose, t, o);
  }
  function fallbackCrab(ctx, pose, t, o) {
    const s = o.scale || 1, x = (o.x || 0) + (SW() - 48) * s / 2, y = (o.y || 0) + (SH() - 44) * s - (o.air || 0) * s, b = Math.floor(t * 5) % 2, W = 48;
    ctx.save(); ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    const f = (c, X, Y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x + (o.flip ? W - X - w : X) * s, y + Y * s, w * s, h * s); };
    for (let i = 0; i < 3; i++) { f("#09204c", 11 + i * 4, 36 + ((i + b) % 2), 3, 7); f("#09204c", 26 + i * 4, 36 + ((i + b + 1) % 2), 3, 7); }
    f("#09204c", 8, 20, 32, 18); f("#125acd", 10, 22, 28, 14); f("#32c9f8", 12, 22, 24, 4);
    const up = /wave|cheer|dance|jump/.test(pose) ? (b ? 7 : 3) : 0;
    f("#09204c", 0, 12 - up, 10, 10); f("#32c9f8", 2, 14 - up, 6, 6);
    f("#09204c", 38, 12 - (pose === "dance" ? 10 - up : up), 10, 10); f("#32c9f8", 40, 14 - (pose === "dance" ? 10 - up : up), 6, 6);
    f("#09204c", 15, 11, 6, 9); f("#09204c", 27, 11, 6, 9);
    if (pose === "sleep") { f("#fff", 16, 15, 4, 1); f("#fff", 28, 15, 4, 1); } else { f("#fff", 16, 12, 4, 4); f("#fff", 28, 12, 4, 4); }
    ctx.restore();
  }
  function unlockedPets() {
    const SP = globalThis.IUSprites;
    const list = SP && Array.isArray(SP.list) && SP.list.length ? SP.list : [{ id: "cua", name: "Cua IU", unlockLevel: 1 }];
    const un = list.filter((p) => p && p.id && (+p.unlockLevel || 1) <= S.level);
    const main = un.find((p) => p.id === S.mainPet) || un[0];
    return main ? [main, ...un.filter((p) => p !== main)].slice(0, 3) : [];
  }
  const seasonArg = () => (S.season && S.season !== "none" ? S.season : undefined);

  // ---------------- điểm ảnh tĩnh cho cảnh mùa ----------------
  function pix(ctx, map, pal, x, y, k) {
    for (let r = 0; r < map.length; r++) for (let c = 0; c < map[r].length; c++) {
      const ch = map[r][c]; if (ch === "." || !pal[ch]) continue;
      ctx.fillStyle = pal[ch]; ctx.fillRect(x + c * k, y + r * k, k, k);
    }
  }
  const PROPS = {
    tree: { pal: { y: "#facc15", g: "#16a34a", G: "#15803d", r: "#ef4444", b: "#3b82f6", o: "#f59e0b", t: "#92400e" },
      map: [".....y.....", "....yyy....", ".....g.....", "....ggg....", "...gGrgg...", "....ggg....", "...ggggg...", "..gbgGgog..", "...ggggg...",
        "..gggGggg..", ".ggrgggGbg.", "ggggGggrggg", "....ttt....", "....ttt...."] },
    snowman: { pal: { k: "#1f2937", w: "#f8fafc", s: "#cbd5e1", o: "#f97316", r: "#dc2626" },
      map: ["...kkk...", "...kkk...", "..kkkkk..", "...www...", "..wkwkw..", "..wwoww..", "...www...", "..rrrrw..", ".wwwrwww.", "wwwwkwwws", "wwwwwwwws", "wwwwkwwss", ".wwwwwss."] },
    umbrella: { pal: { r: "#ef4444", w: "#fff7ed", p: "#92400e" },
      map: ["......rrr......", "....rrwwwrr....", "...rwwrrrwwr...", "..rrrwwrwwrrr..", ".rwwrrrwrrrwwr.", "rrrrrrrrrrrrrrr", ".......p.......", ".......p.......",
        ".......p.......", ".......p.......", ".......p.......", ".......p.......", ".......p.......", ".......p......."] },
    castle: { pal: { f: "#ef4444", p: "#78350f", s: "#e9b96e", d: "#c08a3e" },
      map: [".f.......f.", ".p.......p.", "sss.....sss", "sds.s.s.sds", "sssssssssss", "sdsssssssds", "sssss.sssss", "ssss...ssss"] },
    mai: { pal: { y: "#facc15", o: "#f59e0b", b: "#7c2d12", r: "#dc2626", g: "#fde047" },
      map: ["..y..y.y...", ".yoy.yoy.y.", "..y.b.y.yoy", "....b..b.y.", ".y.b.bb....", "yoy..b..y..", ".y...b.yoy.", ".....b..y..", "...rrrrr...", "...rgggr...", "....rrr....", "....rrr...."] },
    pumpkin: { pal: { o: "#f97316", O: "#ea580c", g: "#15803d", k: "#1f2937" },
      map: [".....g.....", "..oOogoOo..", ".ooOoooOoo.", "oookoOokooo", "ooOooOooOoo", "oookkkkkooo", ".ooOoooOoo.", "..ooooooo.."] },
    lantern: { pal: { p: "#78350f", y: "#facc15", r: "#dc2626", R: "#b91c1c" },
      map: ["pppppppp...", ".......p...", ".......p...", "......yyy..", ".....rrrrr.", "....rrRrRrr", "....ryryryr", "....rrRrRrr", ".....rrrrr.", "......yyy..", ".......y..."] },
    leaves: { pal: { o: "#f97316", r: "#dc2626", y: "#facc15", b: "#92400e" },
      map: [".....o.r......", "...royoryo....", "..oryoyrooyr..", ".ryoyroyoryoy.", "oyrbyoryoyrbyo"] },
    gift: { pal: { y: "#facc15", r: "#dc2626", b: "#2563eb" },
      map: ["..y.y..", "...y...", "rrryrrr", "rrryrrr", "yyyyyyy", "rrryrrr", "rrryrrr"] },
    flower: { pal: { p: "#f472b6", y: "#facc15", g: "#16a34a" }, map: [".p.", "pyp", ".p.", ".g.", "gg."] }
  };
  const SEASON_PROPS = {
    christmas: ["tree", "gift"], winter: ["snowman", "tree"], summer: ["umbrella", "castle"], tet: ["mai", "lantern"],
    newyear: ["gift", "lantern"], halloween: ["pumpkin", "pumpkin"], moon: ["lantern", "lantern"], autumn: ["leaves", "leaves"], spring: ["flower", "flower"]
  };

  // ---------------- quét trang: bảng môn học + nút cần chừa ra ----------------
  const Scan = {
    tables: [], protEls: [],
    refresh() {
      const tset = new Set();
      for (const tr of document.getElementsByTagName("tr")) {
        const c = tr.children; if (c.length < 5 || isOwn(tr) || inPanel(tr)) continue;
        let ok = false;
        for (let i = 0; i < 4 && i < c.length && !ok; i++) ok = !!ctCode(c[i].textContent);
        if (!ok) ok = !!tr.querySelector("input[type=checkbox][id^='chk_']");
        if (ok) { const t = tr.closest("table"); if (t) tset.add(t); }
      }
      this.tables = [...tset];
      const ctrls = [];
      for (const el of document.querySelectorAll("input:not([type=hidden]),button,select,textarea,a[href],label")) {
        if (isOwn(el) || inPanel(el) || this.tables.some((t) => t.contains(el))) continue;
        ctrls.push(el);
      }
      this.protEls = this.tables.concat(ctrls, [...document.querySelectorAll(PANELS)]);
    }
  };

  // ---------------- hiệu ứng mùa (IUFx của nhóm A) ----------------
  const Fx = {
    ctl: null, season: "",
    ensure(season) {
      if (!globalThis.IUFx || typeof IUFx.mount !== "function" || !document.body) return;
      if (this.ctl) {
        if (season !== this.season) { try { this.ctl.setSeason(season); } catch (e) {} this.season = season; }
        return;
      }
      try { this.ctl = IUFx.mount(document.body, { mode: "page", season, density: 0.35, quietWeather: true, zIndex: Z - 10, onScene: () => Roam.react("scene") }) || null; this.season = season; } catch (e) { this.ctl = null; }
      if (document.hidden) this.pause();
    },
    destroy() { if (this.ctl) { try { this.ctl.destroy(); } catch (e) {} } this.ctl = null; this.season = ""; },
    pause() { try { this.ctl && this.ctl.pause(); } catch (e) {} },
    resume() { try { this.ctl && this.ctl.resume(); } catch (e) {} },
    burst(kind, x, y) { try { this.ctl && this.ctl.burst && this.ctl.burst(kind, x, y); } catch (e) {} }
  };

  // ---------------- dải thú dạo chơi ở đáy màn hình ----------------
  const DUR = { idle: [1.8, 4.5], wave: [1.2, 1.8], dance: [3, 5], spin: [1.6, 1.6], sleep: [6, 11], cheer: [1.3, 1.3], follow: [8, 12], sit: [3, 6], think: [2, 3.5],
    look: [1.5, 2.5], clap: [1.2, 1.8], love: [1.2, 1.2], moonwalk: [2.4, 3.2], fly: [2.5, 4], carry: [3, 5], oops: [1, 1] };
  const Roam = {
    // 2 lớp: #iu-fun-ground (đất + đạo cụ, vẽ lại hiếm khi) và #iu-fun-roam (thú + hạt, chỉ xoá/vẽ lại đúng ô chữ nhật quanh từng con)
    cv: null, ctx: null, gcv: null, gctx: null, w: 0, dpr: 1, top0: 0, pets: [], parts: [], prot: [], free: [], protDirty: true, ground: null, groundKey: "",
    partyAt: 0, hiAt: 0, dirty: [], gDirty: true, gAt: 0, aAt: 0,
    ensure() {
      if (!this.cv || !this.cv.isConnected || (this.gcv && !this.gcv.isConnected)) {
        this.destroy();
        const mk = (id) => {
          const c = document.createElement("canvas"); c.id = id; c.setAttribute("aria-hidden", "true");
          c.style.contain = "strict";
          c.style.setProperty("height", STRIP_H + "px", "important");                 // luôn khớp chiều cao logic
          (document.body || document.documentElement).appendChild(c); return c;
        };
        this.gcv = mk("iu-fun-ground"); this.gctx = this.gcv.getContext("2d");
        this.cv = mk("iu-fun-roam"); this.ctx = this.cv.getContext("2d"); this.resize();
        this.partyAt = performance.now() / 1000 + rand(18, 30);
      }
      this.syncPets(); this.gDirty = true;
    },
    destroy() {
      if (this.cv) this.cv.remove(); if (this.gcv) this.gcv.remove();
      this.cv = this.ctx = this.gcv = this.gctx = null; this.pets = []; this.parts = []; this.dirty = []; this.ground = null; this.groundKey = "";
    },
    resize() {
      if (!this.cv) return;
      const w = document.documentElement.clientWidth || window.innerWidth || 800;
      this.dpr = dprOf(); this.w = w;
      for (const c of [this.cv, this.gcv]) if (c) { c.width = Math.round(w * this.dpr); c.height = Math.round(STRIP_H * this.dpr); }
      this.ground = null; this.protDirty = true; this.gDirty = true; this.dirty = [];
      for (const p of this.pets) p.x = clamp(p.x, 30, Math.max(31, w - 30));
    },
    syncPets() {
      const want = S.petOn ? unlockedPets() : [];
      if (this.ctx) { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); this.dirty = []; }
      const T = performance.now() / 1000;
      this.pets = want.map((spec, i) => {
        const old = this.pets.find((p) => p.id === spec.id);
        if (old) { old.scale = 1; old.name = spec.name; old.idx = i; return old; }
        return { id: spec.id, name: spec.name || spec.id, idx: i, scale: 1, x: this.spawnX(i), y: 0, sink: 0, climbH: 0, side: 0,
          dir: Math.random() < 0.5 ? 1 : -1, act: "idle", ph: "", t0: T, until: T + rand(0.3, 1.5 + i), target: 0, speed: rand(26, 38), pose: "idle", next: [], cool: 0, partT: 0 };
      });
    },
    spawnX(i) {
      if (this.protDirty && this.cv) this.computeProt();
      const z = this.free.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
      if (!z) return rand(60, Math.max(61, this.w - 60));
      return clamp(rand(z[0] + 30, z[1] - 30) + i * 20, z[0] + 26, z[1] - 26);
    },
    inFree(x) { return this.free.some((z) => x >= z[0] + 10 && x <= z[1] - 10); },
    computeProt() {
      if (!this.cv) return;
      this.top0 = this.cv.getBoundingClientRect().top;
      // Chừa cả khối bảng cho lớp hạt (kể cả lúc tung confetti).
      const fx = document.querySelector("body > .iu-fx-front");
      if (fx) {
        const rects = Scan.tables.map(t => t.getBoundingClientRect()).filter(r => r.width && r.height && r.bottom > 0 && r.top < innerHeight);
        let clip = "none";
        if (rects.length) {
          const l = Math.max(0, Math.floor(Math.min(...rects.map(r => r.left))) - 1);
          const r = Math.min(innerWidth, Math.ceil(Math.max(...rects.map(r => r.right))) + 1);
          const t = Math.max(0, Math.floor(Math.min(...rects.map(r => r.top))) - 1);
          const b = Math.min(innerHeight, Math.ceil(Math.max(...rects.map(r => r.bottom))) + 1);
          clip = "polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0," + l + "px " + t + "px," +
            r + "px " + t + "px," + r + "px " + b + "px," + l + "px " + b + "px," + l + "px " + t + "px)";
        }
        fx.style.clipPath = clip;
      }
      const top0 = this.top0, bot = top0 + STRIP_H, out = [];
      for (const el of Scan.protEls) {
        if (!el.isConnected) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom < top0 || r.top > bot) continue;
        out.push({ l: r.left, t: r.top - top0, r: r.right, b: r.bottom - top0 });
      }
      this.prot = out;
      // vùng trống trên "mặt đất" (50px dưới cùng) để thú đứng chơi cho thấy được
      const iv = out.filter((r) => r.b > STRIP_H - 50).map((r) => [r.l - 6, r.r + 6]).sort((a, b) => a[0] - b[0]);
      const free = []; let x = 8;
      for (const [a, b] of iv) { if (a - x >= 48) free.push([x, a]); x = Math.max(x, b); }
      if (this.w - 8 - x >= 48) free.push([x, this.w - 8]);
      this.free = free; this.protDirty = false; this.gDirty = true;
      // thú đang đứng sau bảng/nút mà rảnh → đi ra chỗ trống cho người dùng thấy
      if (free.length && !reduced() && !this.napping) for (const p of this.pets)
        if (/idle|sleep|wave/.test(p.act) && !p.sync && !p.sink && !this.inFree(p.x)) this.start(p, "walk", {});
    },
    isFree(x0, x1, yTop) { return !this.prot.some((r) => r.l < x1 && r.r > x0 && r.b > yTop); },
    pickTarget(p) {
      const hw = SW() * p.scale / 2 + 4, w = this.w;
      let zones = this.free.filter((z) => z[1] - z[0] >= hw * 2 + 8);
      if (!zones.length) return clamp(p.x + rand(-0.35, 0.35) * w, hw, w - hw);
      const cur = zones.find((z) => p.x >= z[0] && p.x <= z[1]);
      if (!cur) {                                 // đang ở sau bảng → ra vùng trống gần nhất
        const near = zones.slice().sort((a, b) => Math.min(Math.abs(p.x - a[0]), Math.abs(p.x - a[1])) - Math.min(Math.abs(p.x - b[0]), Math.abs(p.x - b[1])))[0];
        return clamp(rand(near[0] + hw, near[1] - hw), hw, w - hw);
      }
      let z = cur && Math.random() < 0.75 ? cur : null;
      if (!z) { const tot = zones.reduce((s, q) => s + q[1] - q[0], 0); let r = Math.random() * tot; z = zones.find((q) => (r -= q[1] - q[0]) <= 0) || zones[0]; }
      let t = rand(z[0] + hw, z[1] - hw);
      if (Math.abs(t - p.x) > w * 0.45) t = p.x + Math.sign(t - p.x) * w * 0.45;
      return clamp(t, hw, w - hw);
    },
    start(p, act, o = {}) {
      const T = o.T || performance.now() / 1000;
      p.act = act; p.t0 = T; p.ph = o.ph || ""; p.fast = o.fast || 1; p.sync = !!o.sync;
      if (act !== "peek") p.sink = 0;                           // không bao giờ kẹt nửa người dưới đất / trên tường
      if (act !== "climb") p.climbH = 0;
      const d = DUR[act]; p.until = T + (o.dur || (d ? rand(d[0], d[1]) : 2));
      if (act === "spin") p.until = T + (o.dur || cyc("spin", 0.8) * 2);
      if (act === "cheer") p.until = T + (o.dur || cyc("cheer", 0.45) * 3);
      if (act === "love") p.until = T + (o.dur || cyc("love", 1.2));
      if (act === "jump") p.until = T + cyc("jump", 1.1);
      if (act === "walk" || act === "hop" || act === "carry" || act === "fly") {
        p.target = o.target != null ? o.target : this.pickTarget(p);
        if (this.free.length && !this.inFree(p.x)) p.fast = Math.max(p.fast, 2.2);   // ra khỏi chỗ khuất cho nhanh
      }
      if (act === "climb") { p.ph = "up"; p.climbMax = rand(22, Math.max(24, STRIP_H - GROUND_H - SW() - 10)); }
      if (act === "peek") { p.ph = "down"; }
    },
    choose(p, T) {
      if (this.napping && !p.next.length) return this.start(p, "sleep", { T, dur: 1e9 });
      if (p.next.length) { const n = p.next.shift(); return this.start(p, n.act, Object.assign({ T }, n)); }
      const lvl = S.level, sea = S.season, w = this.w;
      const opts = [["walk", 30], ["hop", 12], ["idle", 12], ["wave", 7], ["dance", 8], ["spin", 4], ["jump", 6], ["sleep", 3],
        ["peek", sea === "summer" || sea === "winter" || sea === "christmas" ? 7 : 4], ["climb", 5]];
      if (rich()) opts.push(["sit", 7], ["think", 3], ["look", 3], ["clap", 3]);
      if (rich() && p.id === "owl") opts.push(["fly", 10]);                  // Cú bay lượn
      if (rich() && p.id === "forky") opts.push(["carry", 12]);              // Forky chở hàng chạy qua lại
      if (lvl >= 3 && rich()) opts.push(["moonwalk", 4]);                    // cấp 3: moonwalk
      if (lvl >= 2 && p.idx > 0 && this.pets.length > 1) opts.push(["follow", 8]);
      let tot = opts.reduce((s, o) => s + o[1], 0), r = Math.random() * tot, act = "idle";
      for (const [a, k] of opts) if ((r -= k) <= 0) { act = a; break; }
      if (act === "climb") {
        const side = p.x < w / 2 ? -1 : 1, hw = SW() * p.scale / 2 + 2;
        const x0 = side < 0 ? 0 : w - 70, x1 = side < 0 ? 70 : w;
        if (!this.isFree(x0, x1, 0)) act = "walk";
        else { p.side = side; this.start(p, "walk", { T, target: side < 0 ? hw : w - hw }); p.next.push({ act: "climb" }); return; }
      }
      if (act === "peek" && !this.isFree(p.x - 30, p.x + 30, STRIP_H - 60)) act = "hop";
      this.start(p, act, { T });
    },
    // T3. Không ngắt động tác có kịch bản; không thêm sự kiện nhận click.
    react(kind) {
      if (!this.cv || this.napping || document.hidden || S.blocked || reduced()) return;
      const T = performance.now()/1000;
      if (kind === "scroll" && T < (this.scrollAt || 0)) return;
      if (kind === "scroll") this.scrollAt = T + 2.8;
      for (const p of this.pets) {
        if (p.sync || p.next.length || p.sink || !/^(idle|walk|hop|sit|look|carry)$/.test(p.act)) continue;
        if (!this.isFree(p.x-32,p.x+32,STRIP_H-64)) continue;
        this.start(p, kind === "scroll" ? "look" : "wave", {T,dur:.78+p.idx*.12});
        p.next.push({act:kind === "scroll" ? "hop" : "clap",dur:.92,target:p.x+Math.sign(this.w/2-p.x)*17});
      }
    },
    step(p, dt, T) {
      const w = this.w, Wp = SW() * p.scale, Hp = SH() * p.scale;
      // chuột lại gần → vẫy tay rồi reo
      if (Cursor.near(p.x, this.top0) && T > p.cool && /walk|hop|idle|sleep|dance|follow/.test(p.act) && !p.sync) {
        p.cool = T + 5; p.dir = Cursor.x > p.x ? 1 : -1; p.next = [{ act: "cheer", dur: 1.1 }]; this.start(p, "wave", { T, dur: 1.2 });
      }
      if (p.act === "peek" && p.ph === "hide" && Cursor.near(p.x,this.top0,84)) {
        p.ph = "up"; p.next.unshift({act:"wave",dur:1.4});
      }
      switch (p.act) {
        case "walk": case "hop": case "carry": case "fly": {
          const d = p.target - p.x, sp = p.speed * (p.act === "hop" ? 1.25 : p.act === "fly" ? 1.9 : 1) * (p.fast || 1);
          p.dir = d >= 0 ? 1 : -1;
          if (Math.abs(d) <= sp * dt + 0.5) { p.x = p.target; p.y = 0; this.choose(p, T); }
          else p.x += p.dir * sp * dt;
          // sprite thật đã tự nảy khi "hop" → không cộng thêm; "fly": bay cao dần rồi hạ xuống
          p.y = p.act === "hop" && !rich() ? Math.abs(Math.sin((T - p.t0) * 6.2)) * 11
            : p.act === "fly" ? Math.min(1, (T - p.t0) * 1.5, Math.abs(d) / 40) * (22 + 5 * Math.sin(T * 3)) : 0;
          p.pose = p.act === "walk" && p.id === "cua" && p.fast < 2 && Math.sin(p.t0 * 7) > 0.3 ? "sidestep" : p.act; break;
        }
        case "moonwalk": {                         // lướt lùi: mặt nhìn một hướng, người trôi ngược lại
          const w2 = SW() / 2 + 2; p.x -= p.dir * 22 * dt; p.pose = "moonwalk"; p.y = 0;
          if (p.x < w2 || p.x > this.w - w2 || T >= p.until) { p.x = clamp(p.x, w2, this.w - w2); this.choose(p, T); }
          if (T - p.partT > 0.6) { p.partT = T; this.emit("spark", p.x + p.dir * 12, this.groundY() - 6); }
          break;
        }
        case "follow": {
          const lead = this.pets[0]; if (!lead || lead === p) { this.choose(p, T); break; }
          const goal = clamp(lead.x - (lead.dir || 1) * (Wp + 6), Wp / 2, w - Wp / 2), d = goal - p.x;
          if (Math.abs(d) > 6) { p.dir = d > 0 ? 1 : -1; p.x += p.dir * Math.min(Math.abs(d), p.speed * 1.3 * dt); p.pose = "walk"; p.y = 0; }
          else { p.dir = lead.dir || p.dir; p.pose = lead.pose === "dance" ? "dance" : "hop"; p.y = Math.abs(Math.sin(T * 5)) * 5; }
          if (T >= p.until) { p.y = 0; this.choose(p, T); }
          break;
        }
        case "jump": {
          const len = cyc("jump", 1.1), k = (T - p.t0) / len;
          p.y = rich() ? 0 : Math.sin(clamp(k, 0, 1) * Math.PI) * 24; p.pose = "jump";
          if (k >= 1) { p.y = 0; this.choose(p, T); } break;
        }
        case "climb": {
          if (p.ph === "up") { p.climbH += 24 * dt; p.pose = "walk"; if (p.climbH >= p.climbMax) { p.ph = "top"; p.t0 = T; } }
          else if (p.ph === "top") { p.pose = (T - p.t0) < 1 ? "peek" : "wave"; if (T - p.t0 > 2) p.ph = "down"; }
          else { p.climbH -= 75 * dt; p.pose = "hop"; if (p.climbH <= 0) { p.climbH = 0; p.side = 0; p.x = clamp(p.x + (p.x < w / 2 ? 8 : -8), Wp / 2, w - Wp / 2); if (rich() && Math.random() < 0.4) p.next.unshift({ act: "oops" }); this.choose(p, T); } }
          break;
        }
        case "peek": {
          const e = T - p.t0;
          if (p.ph === "down") { p.sink += 55 * dt; p.pose = "walk"; if (p.sink >= Hp + 6) { p.ph = "hide"; p.t0 = T; p.hideFor = rand(1, 2.4); } }
          else if (p.ph === "hide") { if (e > p.hideFor) { p.ph = "up"; p.x = clamp(p.x + rand(-60, 60), Wp / 2, w - Wp / 2); } }
          else if (p.ph === "up") { p.sink -= 40 * dt; p.pose = "peek"; if (p.sink <= Hp * 0.5) { p.ph = "look"; p.t0 = T; } }
          else if (p.ph === "look") { p.pose = "peek"; if (e > 2) p.ph = "out"; }
          else { p.sink -= 70 * dt; p.pose = "jump"; if (p.sink <= 0) { p.sink = 0; this.choose(p, T); } }
          break;
        }
        default: {
          p.pose = p.act; p.y = 0;
          if (p.act === "dance" && T - p.partT > 0.45 && (p.sync || !rich())) { p.partT = T; this.emit(p.sync ? partyKind() : "note", p.x + rand(-10, 10), this.groundY() - Hp - 4); }
          if (p.act === "sleep" && T - p.partT > 0.9 && !rich()) { p.partT = T; this.emit("z", p.x + 10, this.groundY() - Hp + 4); }
          if (p.act === "cheer" && T - p.partT > 0.5 && (S.season === "tet" || S.season === "newyear")) { p.partT = T; this.emit("coin", p.x, this.groundY() - Hp); }
          if (T >= p.until) this.choose(p, T);
        }
      }
      if (!p.sink && p.act !== "climb") p.x = clamp(p.x, Wp / 2, w - Wp / 2);
    },
    groundY() { return STRIP_H - Math.round(GROUND_H * 0.55); },
    emit(kind, x, y) {
      if (this.parts.length > 40 || reduced()) return;
      this.parts.push({ kind, x, y, vx: rand(-8, 8), vy: kind === "coin" ? -rand(40, 60) : -rand(14, 24), life: 0, max: kind === "z" ? 1.8 : 1.4 });
    },
    social(T) {
      const P = this.pets; if (!P.length || S.level < 2) return;
      // cấp 2: đập tay khi gặp nhau
      if (T > this.hiAt && P.length > 1) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j];
        if (!/walk|hop/.test(a.act) || !/walk|hop/.test(b.act) || a.sink || b.sink) continue;
        if (Math.abs(a.x - b.x) < 26 && a.dir !== b.dir) {
          this.hiAt = T + 14;
          for (const q of [a, b]) { q.dir = q === a ? (b.x > a.x ? 1 : -1) : (a.x > b.x ? 1 : -1); q.next = [{ act: rich() ? "love" : "cheer" }]; this.start(q, "jump", { T }); }
          this.emit("heart", (a.x + b.x) / 2, this.groundY() - SH() - 8); this.emit("heart", (a.x + b.x) / 2 + 8, this.groundY() - SH() - 2);
          return;
        }
      }
      // cấp 3: tiệc nhảy chung (mỗi 75–140 giây)
      // tới giờ tiệc mà có bạn đang chui xuống đất → gọi trồi lên ngay (không bỏ lỡ tiệc)
      if (S.level >= 3 && T > this.partyAt) for (const p of P) if (p.act === "peek" && p.sink > 0 && p.ph !== "out") p.ph = "out";
      if (S.level >= 3 && T > this.partyAt && P.every((p) => !p.sink && p.act !== "climb")) {
        this.partyAt = T + rand(75, 140);
        const zs = this.free.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
        const z = zs[0] && zs[0][1] - zs[0][0] >= P.length * 46 ? zs[0] : null;
        const cx = z ? (z[0] + z[1]) / 2 : this.w / 2;
        P.forEach((p, i) => {
          p.next = [{ act: "dance", dur: 5, sync: true }, { act: rich() ? "moonwalk" : "spin", dur: 2.2, sync: true }, { act: "spin" }, { act: "cheer" }];
          this.start(p, "walk", { T, target: cx + (i - (P.length - 1) / 2) * 46, fast: 2 });
        });
        if (!Scan.tables.length && this.cv) Fx.burst(partyFx(), cx, this.top0 + STRIP_H - 70);
      }
    },
    frame(dt, T) {
      if (!this.cv || !this.ctx) return;
      if (this.protDirty) this.computeProt();
      const away = Activity.away();
      if (away && !this.napping) {                 // vắng 90 giây → cả nhóm ngủ trưa (tiết kiệm CPU)
        this.napping = true;
        for (const p of this.pets) if (p.act !== "climb" && p.act !== "peek") { p.next = []; p.sync = false; this.start(p, "sleep", { T, dur: 1e9 }); }
      } else if (!away && this.napping) {          // quay lại → giật mình nhảy dậy
        this.napping = false;
        for (const p of this.pets) if (p.act === "sleep") { p.next = [{ act: "wave" }]; this.start(p, "jump", { T }); }
      }
      if (!reduced()) { for (const p of this.pets) this.step(p, dt, T); if (!away) this.social(T); }
      for (const q of this.parts) { q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.kind === "coin") q.vy += 90 * dt; }
      this.parts = this.parts.filter((q) => q.life < q.max);
      // lớp đất: chỉ vẽ lại khi đổi chỗ bảng/cỡ/mùa (sóng biển mùa hè: ~8 khung/giây)
      const playing = Fx.ctl?.playing && !away;
      if (this.gDirty || (this.wasPlaying && !playing) || (playing && T-this.gAt >= 1/15) || (/^(summer|christmas|tet|halloween)$/.test(S.season) && !away && S.fxOn && T - this.gAt > 0.18)) { this.gAt = T; this.drawGroundLayer(T); }
      this.wasPlaying = playing;
      // thú đều đang nghỉ (đứng/ngồi/ngủ) và không có hạt → 10 khung/giây là đủ
      const busy = this.parts.length || this.pets.some((p) => !/^(idle|sit|sleep|think|look)$/.test(p.act));
      const gap = away ? 0.5 : busy ? 1 / 15 : 1 / 8;          // đi lại ≤15 khung/giây, nghỉ ≤8, ngủ trưa 2
      if (T - this.aAt >= gap - 0.004 || (this.pets.length && !this.dirty.length)) { this.aAt = T; this.draw(T); }
    },
    petRect(p) {                             // ô chữ nhật bao trọn 1 con (kể cả mũ, nốt nhạc, nảy, bóng) – để chỉ xoá/vẽ đúng chỗ
      const Wp = SW() * p.scale, Hp = SH() * p.scale, gy = this.groundY();
      if (p.act === "climb" && p.side) {
        const t = gy - p.climbH - Wp - 8;
        return p.side < 0 ? { l: 0, t, r: Hp + 14, b: t + Wp + 16 } : { l: this.w - Hp - 14, t, r: this.w, b: t + Wp + 16 };
      }
      return { l: p.x - Wp / 2 - 12, t: gy - Hp - (p.y || 0) - 40 + (p.sink || 0), r: p.x + Wp / 2 + 12, b: Math.min(STRIP_H, gy + 10 + (p.sink || 0)) };
    },
    draw(T) {
      const ctx = this.ctx, w = this.w, H = STRIP_H;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const fit = (r) => ({ l: Math.max(0, Math.floor(r.l)), t: Math.max(0, Math.floor(r.t)), r: Math.min(w, Math.ceil(r.r)), b: Math.min(H, Math.ceil(r.b)) });
      for (const r of this.dirty) ctx.clearRect(r.l, r.t, r.r - r.l, r.b - r.t);         // xoá đúng chỗ khung trước đã vẽ
      const now = [];
      for (const p of this.pets) {
        const r = fit(this.petRect(p)); if (r.r <= r.l || r.b <= r.t) continue;
        ctx.save();
        if (p.sink > 0) { ctx.beginPath(); ctx.rect(0, 0, w, this.groundY()); ctx.clip(); }   // chui xuống: phần dưới mặt đất bị che
        this.drawPet(ctx, p, T); ctx.restore(); now.push(r);
      }
      for (const q of this.parts) { drawPart(ctx, q); now.push(fit({ l: q.x - 10, t: q.y - 16, r: q.x + 12, b: q.y + 10 })); }
      // thú/hạt đi "sau" bảng môn học và các nút: khoét đúng phần giao → không bao giờ che chữ trong bảng
      for (const r of now) for (const p of this.prot) {
        const l = Math.max(r.l, p.l - 2), t = Math.max(r.t, p.t - 2), rr = Math.min(r.r, p.r + 2), b = Math.min(r.b, p.b + 2);
        if (rr > l && b > t) ctx.clearRect(l, t, rr - l, b - t);
      }
      this.dirty = now;
    },
    drawGroundLayer(T) {
      const g = this.gctx; if (!g) return;
      this.gDirty = false;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, STRIP_H);
      if (!(S.fxOn && S.season !== "none")) return;
      this.drawGround(g, T);
      if (!reduced() && !this.napping && Fx.ctl?.playing) {
        g.save(); g.translate(0, STRIP_H-55); Fx.ctl.paintBand(g,this.w,this.dpr); g.restore();
      }
      if (!reduced()) globalThis.IUSprites?.festival?.(g, this.w, STRIP_H - GROUND_H, T, S.season);
      for (const r of this.prot) g.clearRect(r.l - 2, r.t - 2, r.r - r.l + 4, r.b - r.t + 4);
    },
    drawPet(ctx, p, T) {
      const Wp = SW() * p.scale, Hp = SH() * p.scale, gy = this.groundY(), flipFace = (dir) => (FACES_RIGHT ? dir < 0 : dir > 0);
      ctx.save();
      // động tác một lần (nhảy, xoay, reo, thả tim) chạy từ đầu; động tác lặp dùng chung đồng hồ để cả nhóm nhảy cùng nhịp
      const once = /^(jump|spin|cheer|love|oops)$/.test(p.pose);
      const tt = once ? T - p.t0 : p.sync ? T : T + p.idx * 0.37;
      const look = Cursor.near(p.x, this.top0, 110) ? { x: clamp((Cursor.x - p.x) / 70, -1, 1), y: clamp((Cursor.y - (this.top0 + gy - Hp / 2)) / 70, -1, 1) } : null;
      const base = { scale: p.scale, season: seasonArg(), level: S.level, alpha: 1, reduced: reduced(), seed: p.idx * 1.3 };
      if (p.act === "climb" && p.side) {
        ctx.translate(p.side < 0 ? 0 : this.w, gy - p.climbH - Wp / 2);
        ctx.rotate(p.side < 0 ? Math.PI / 2 : -Math.PI / 2);
        drawSprite(ctx, p.id, p.pose, tt, Object.assign(base, { x: -Wp / 2, y: -Hp, flip: p.side < 0 ? FACES_RIGHT : !FACES_RIGHT, shadow: false }));
      } else {
        const fl = flipFace(p.dir);
        drawSprite(ctx, p.id, p.pose, tt, Object.assign(base, { x: Math.round(p.x - Wp / 2), y: Math.round(gy - Hp + p.sink), air: p.y, flip: fl, shadow: !(p.sink > 0),
          look: look && { x: fl ? -look.x : look.x, y: look.y } }));
      }
      ctx.restore();
    },
    drawGround(ctx, T) {
      const key = S.season + "|" + this.w;
      if (!this.ground || this.groundKey !== key) { this.ground = buildGround(S.season, this.w); this.groundKey = key; }
      if (this.ground) ctx.drawImage(this.ground, 0, STRIP_H - this.ground.height, this.w, this.ground.height);
      if (S.season === "summer") {           // sóng biển chạy nhẹ trên mép cát
        const y = STRIP_H - GROUND_H - 5, off = reduced() ? 0 : (T * 14) % 18, w = this.w, swell = reduced() ? 0 : Math.round(Math.sin(T * 1.3));
        ctx.fillStyle = "rgba(14,165,233,.85)"; ctx.fillRect(0, y + 2, w, 4);
        ctx.fillStyle = "rgba(125,211,252,.9)"; ctx.fillRect(0, y + 1 + swell, w, 2);
        ctx.fillStyle = "rgba(255,255,255,.95)";
        for (let x = -18 + off; x < w; x += 18) { ctx.fillRect(Math.round(x), y + swell, 7, 2); ctx.fillRect(Math.round(x) + 2, y - 1 + swell, 3, 1); }
        ctx.fillStyle = "rgba(255,255,255,.7)";
        for (let x = -9 - off; x < w; x += 23) ctx.fillRect(Math.round(x), y + 5, 4, 1);          // bọt sóng vỗ vào cát
      }
    },
    drawStatic() {                          // giảm chuyển động: 1 khung tĩnh, thú đứng yên ở chỗ trống
      if (!this.cv) return;
      this.computeProt();
      const zones = this.free.length ? this.free : [[8, this.w - 8]];
      this.pets.forEach((p, i) => { const z = zones[i % zones.length]; p.x = clamp(z[0] + 40 + (i / zones.length | 0) * 52, 30, this.w - 30); p.y = p.sink = p.climbH = 0; p.act = "idle"; p.pose = i ? "idle" : "wave"; p.dir = 1; });
      this.parts = []; if (this.ctx) { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); }
      this.dirty = []; this.drawGroundLayer(0); this.draw(0);
    }
  };
  function buildGround(season, w) {
    if (!season || season === "none" || !w) return null;
    const PH = 32, c = document.createElement("canvas"), k = 2;
    c.width = Math.round(w * Roam.dpr); c.height = Math.round((GROUND_H + PH) * Roam.dpr);
    const g = c.getContext("2d"); g.setTransform(Roam.dpr, 0, 0, Roam.dpr, 0, 0);
    const H = GROUND_H + PH, gy = H - GROUND_H;
    const band = {
      summer: ["#f6d58e", "#e9b96e"], winter: ["#f8fafc", "#dbeafe"], christmas: ["#f8fafc", "#dbeafe"], spring: ["#86efac", "#22c55e"],
      tet: ["#86efac", "#16a34a"], newyear: ["#a7f3d0", "#10b981"], autumn: ["#d6a05c", "#b45309"], halloween: ["#57466e", "#3b2d52"], moon: ["#4ade80", "#15803d"]
    }[season] || ["#86efac", "#22c55e"];
    g.globalAlpha = 0.9;
    g.fillStyle = band[0]; g.fillRect(0, gy + 2, w, GROUND_H - 2);
    // mép trên gợn sóng (đụn cát/tuyết/cỏ)
    const edge = { winter: "#94a3b8", christmas: "#94a3b8", summer: "#d4a056" }[season] || band[1];
    for (let x = 0; x < w; x += 2) {
      const hh = Math.round(2 + Math.sin(x / 23) * 1.5 + Math.sin(x / 7) * 0.8);
      g.fillStyle = band[0]; g.fillRect(x, gy + 3 - hh, 2, hh);
      g.fillStyle = edge; g.fillRect(x, gy + 2 - hh, 2, 1);              // viền mảnh để thấy được trên nền trắng của Edusoft
    }
    g.fillStyle = band[1];
    for (let x = 3; x < w; x += 9) g.fillRect(x, gy + 5 + ((x * 7) % 5), 2, 2);
    const dots = { tet: ["#facc15", "#f472b6"], spring: ["#f472b6", "#fde047"], autumn: ["#f97316", "#dc2626", "#facc15"], newyear: ["#f43f5e", "#facc15", "#3b82f6"],
      halloween: ["#f97316", "#a855f7"], christmas: ["#ef4444", "#22c55e"], moon: ["#facc15"] }[season];
    if (dots) for (let x = 7, i = 0; x < w; x += 17, i++) { g.fillStyle = dots[i % dots.length]; g.fillRect(x, gy + 1 + (i % 3), 2, 2); }
    g.globalAlpha = 1;
    const props = SEASON_PROPS[season] || [];
    props.forEach((name, i) => {
      const P = PROPS[name]; if (!P) return;
      const pw = P.map[0].length * k, ph = P.map.length * k;
      const x = i === 0 ? Math.round(w * 0.04) : Math.round(w * 0.96 - pw);
      if (w < 420 && i) return;
      pix(g, P.map, P.pal, x, gy + 4 - ph, k);
      if (name === "flower") for (let j = 1; j < 4; j++) pix(g, P.map, P.pal, x + j * 9 * (i ? -1 : 1), gy + 4 - ph + (j % 2) * 2, k);
    });
    return c;
  }
  const HEART = [".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."];
  function drawPart(ctx, q) {
    const a = 1 - q.life / q.max;
    ctx.save(); ctx.globalAlpha = clamp(a * 1.4, 0, 1);
    if (q.kind === "heart") pix(ctx, HEART, { r: "#f43f5e" }, Math.round(q.x - 7), Math.round(q.y), 2);
    else if (q.kind === "coin") { ctx.fillStyle = "#facc15"; ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, 7); ctx.fill(); ctx.fillStyle = "#b45309"; ctx.fillRect(q.x - 1, q.y - 2, 2, 4); }
    else if (q.kind === "flake") { ctx.fillStyle = "#e0f2fe"; ctx.fillRect(q.x - 3, q.y, 7, 1); ctx.fillRect(q.x, q.y - 3, 1, 7); ctx.fillRect(q.x - 2, q.y - 2, 1, 1); ctx.fillRect(q.x + 2, q.y + 2, 1, 1); }
    else if (q.kind === "bubble") { ctx.strokeStyle = "#7dd3fc"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 4 + q.life * 2, 0, 7); ctx.stroke(); }
    else if (q.kind === "spark") { ctx.fillStyle = q.c || "#fbbf24"; ctx.fillRect(q.x - 3, q.y, 7, 1); ctx.fillRect(q.x, q.y - 3, 1, 7); }
    else { ctx.fillStyle = q.kind === "z" ? "#64748b" : "#7c3aed"; ctx.font = "bold " + (q.kind === "z" ? 11 : 13) + "px system-ui,sans-serif"; ctx.fillText(q.kind === "z" ? "z" : "♪", q.x, q.y); }
    ctx.restore();
  }
  const partyKind = () => ({ tet: "coin", newyear: "coin", christmas: "flake", winter: "flake", summer: "bubble", halloween: "spark", moon: "spark" }[S.season] || (Math.random() < 0.5 ? "heart" : "note"));
  const partyFx = () => ({ tet: "coins", newyear: "fireworks", christmas: "snowpuff", winter: "snowpuff", spring: "petals", moon: "stars", halloween: "stars" }[S.season] || "confetti");

  // ---------------- người dùng còn ở đây không? (chỉ ghi thời điểm, không đọc phím/nội dung) ----------------
  const Activity = { at: performance.now(), poke() { Activity.at = performance.now(); }, away() { return performance.now() - Activity.at > NAP_MS; } };
  // ---------------- chuột (chỉ đọc vị trí, passive) ----------------
  const Cursor = {
    x: -1e4, y: -1e4, at: 0,
    move(e) { Cursor.x = e.clientX; Cursor.y = e.clientY; Cursor.at = performance.now(); Activity.at = Cursor.at; },
    near(x, top0, r = 55) { return performance.now() - this.at < 1500 && this.y > top0 + 20 && Math.abs(this.x - x) < r; }
  };

  // ---------------- mascot cạnh môn đã đăng ký / đã chọn / kết quả tìm ----------------
  const Rows = {
    wrap: null, items: new Map(), mo: null, tm: 0, last: 0, hoverTr: null, lastDraw: 0,
    ensure() {
      if (!this.wrap || !this.wrap.isConnected) {
        if (this.wrap) this.wrap.remove();
        const w = document.createElement("div"); w.id = "iu-fun-rows"; w.setAttribute("aria-hidden", "true");
        (document.body || document.documentElement).appendChild(w); this.wrap = w;
        for (const it of this.items.values()) if (it.el) w.appendChild(it.el);
      }
      this.schedule(0);
    },
    destroy() {
      clearTimeout(this.tm); this.tm = 0;
      document.getElementById("iu-ctdt-box")?.style.removeProperty("--iu-free-margin");
      for (const it of this.items.values()) this.remove(it);
      this.items.clear();
      document.querySelectorAll(".iu-fun-inl").forEach((e) => e.remove());
      if (this.wrap) this.wrap.remove(); this.wrap = null; this.hoverTr = null;
    },
    schedule(ms = 200) {
      if (!this.wrap || (this.tm && ms)) return;
      clearTimeout(this.tm);
      const wait = ms ? Math.max(ms, 100 - (performance.now() - this.last)) : 0;
      this.tm = setTimeout(() => { this.tm = 0; this.last = performance.now(); try { this.update(); } catch (e) { S.err = String(e && e.stack || e); } }, Math.max(0, wait));
    },
    targets() {
      const out = [];
      if (isCtdt()) {
        const reg = S.st.eds_registered || {};
        const term = document.body.innerText.match(/Học kỳ\s*(\d)\s*[-–]\s*Năm học\s*(\d{4})/i);
        const current = !reg.sem || !term || reg.sem === term[2] + "-" + term[1];
        const fm = location.hash.match(/iu-find=([^&]+)/); let find = "";
        try { find = fm ? decodeURIComponent(fm[1]) : ""; } catch (e) {}
        for (const tr of document.getElementsByTagName("tr")) {
          const td = tr.children; if (td.length < 9 || isOwn(tr) || inPanel(tr)) continue;
          if (!/^\d+$/.test(td[0].textContent.trim())) continue;
          const code = ctCode(td[1].textContent); if (!code) continue;
          const done = !!td[8].textContent.trim(), b = tr.querySelector(".iu-badge"), bt = b ? b.textContent : "";
          if (done || /◆|đã học/i.test(bt)) continue;
          const hit = tr.hasAttribute("data-iu-hit");
          const kind = find === code ? "find" : current && /đã đăng ký/i.test(bt) ? "reg" : hit ? "hit" : "";
          if (kind) out.push({ tr, code, kind, pri: kind === "find" ? 0 : kind === "hit" ? 1 : 2, ctdt: true });   // 3.3.1: môn bạn vừa tìm được ưu tiên chỗ trước môn đã đăng ký
        }
      } else if (isDk()) {
        for (const tr of document.getElementsByTagName("tr")) {
          if (isOwn(tr) || inPanel(tr)) continue;
          const ci = selRow(tr); if (!ci) continue;
          const code = tr.children[ci].textContent.trim(); if (code === "MP001IU") continue;
          const txt = tr.textContent, kind = /đã lưu/i.test(txt) ? "reg" : /vừa chọn/i.test(txt) ? "sel" : "pick";
          out.push({ tr, code, kind, pri: kind === "reg" ? 1 : 3, ctdt: false });
        }
      }
      return out;
    },
    update() {
      if (!this.wrap || S.blocked || !S.petOn) return;
      const vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight;
      // Co riêng hộp tìm kiếm của tiện ích nếu lề còn đủ chỗ đọc và nhập.
      const panel = isCtdt() && document.getElementById("iu-ctdt-box");
      if (panel) {
        const edge = Math.max(0, ...Scan.tables.map(t => t.getBoundingClientRect().right));
        const room = Math.floor(vw - edge - 14 - 10);
        if (room >= 172 && room < 272) panel.style.setProperty("--iu-free-margin", room + "px");
        else panel.style.removeProperty("--iu-free-margin");
      }
      // 1) ĐỌC: mọi số đo trước, rồi mới ghi DOM (tránh giật layout)
      this.wrap.classList.add("iu-fun-measuring");
      const tg = this.targets();
      const all = tg.map((t) => Object.assign(t, { r: t.tr.getBoundingClientRect() }))
        .filter((t) => t.r.height > 0 && t.r.bottom > 0 && t.r.top < vh)
        .sort((a, b) => a.pri - b.pri || a.r.top - b.r.top);
      if (!tg.length) {
        this.wrap.classList.remove("iu-fun-measuring");
        for (const [tr, it] of this.items) { this.remove(it); this.items.delete(tr); }
        return;
      }
      const tables = new Set(tg.map((t) => t.tr.closest("table")).filter(Boolean));
      const others = [];
      for (const c of document.querySelectorAll("td,th")) {
        if (isOwn(c) || inPanel(c)) continue;
        let inside = false; for (const t of tables) if (t.contains(c)) { inside = true; break; }
        if (inside) continue;
        const r = c.getBoundingClientRect(); if (r.width && r.height) others.push(box(r));
      }
      const ctrls = [];
      for (const el of Scan.protEls) { if (!el.isConnected || el.tagName === "TABLE") continue; const r = el.getBoundingClientRect(); if (r.width && r.height) ctrls.push(box(r)); }
      const tRect = new Map(); for (const t of tables) tRect.set(t, box(t.getBoundingClientRect()));
      const origin = this.wrap.getBoundingClientRect();
      const pets = unlockedPets();
      const placed = [], plan = [];
      const obstacles = [...others, ...ctrls, ...tRect.values()];
      for (const t of all) {
        if (plan.length === ROW_CAP) break;
        const T = tRect.get(t.tr.closest("table")); if (!T) continue;
        const pet = pets[plan.length % pets.length] || { id: "cua" };
        const first = plan.length % 2 ? 1 : -1;
        // So cả khung, kể cả viền trong suốt. Không dùng cột thứ hai hay chèn gì vào ô.
        for (const side of [first, -first]) {
          const edge = side < 0 ? Math.floor(T.l) - 10 : Math.ceil(T.r) + 10;
          const s = Math.min(36, (side < 0 ? edge : vw - edge) - 2);
          if (s < 28) continue;
          const h = Math.min(s, 32);
          const x = side < 0 ? edge - s : edge, y = Math.round((t.r.top + t.r.bottom - h) / 2);
          const b = { l: x, r: x + s, t: y, b: y + h };
          if (y < 0 || y + h > vh || anyHit(b, placed, 4) || anyHit(b, obstacles, 2) || !spotIsFree(b)) continue;
          placed.push(b); plan.push({ t, s, h, side, b, pet }); break;
        }
      }
      this.wrap.classList.remove("iu-fun-measuring");
      // 2) GHI
      const keep = new Set();
      plan.forEach((p, i) => {
        const tr = p.t.tr; keep.add(tr);
        let it = this.items.get(tr);
        const pet = p.pet;
        if (it && (!it.el.isConnected || it.pet.id !== pet.id || it.code !== p.t.code)) {
          this.remove(it); this.items.delete(tr); it = null;
        }
        if (!it) {
          it = this.makeFloat(p.t, pet, p);
          it.seed = i * 1.93 + .25;
          this.items.set(tr, it);
        }
        it.kind = p.t.kind; it.code = p.t.code; it.pet = pet;
        const dpr = dprOf();
        if (it.s !== p.s || it.h !== p.h || it.dpr !== dpr) {
          it.dpr = dpr; it.el.width = Math.round(p.s * dpr); it.el.height = Math.round(p.h * dpr);
          it.s = p.s; it.h = p.h;
        }
        it.side = p.side;
        const st = it.el.style;
        st.left = Math.round(p.b.l - origin.left) + "px"; st.top = Math.round(p.b.t - origin.top) + "px";
        st.width = p.s + "px"; st.height = p.h + "px";
        if (p.t.ctdt) it.el.title = pet.name + " · " + p.t.code + " · Bấm 5 lần để nhảy Cua Ngang";
        it.vb = { l: p.b.l - origin.left, t: p.b.t - origin.top };
        it.outside = it.side < 0 ? p.b.l - 51 : p.b.r + 3;
        const label = { l: it.outside, t: p.b.t, r: it.outside + 48, b: p.b.b };
        it.room = label.l >= 0 && label.r <= vw && !anyHit(label, obstacles, 1) && spotIsFree(label);
        if (it.bubble) this.position(it);
        this.paint(it, performance.now() / 1000, reduced());
      });
      for (const [tr, it] of this.items) if (!keep.has(tr)) { this.remove(it); this.items.delete(tr); }
      Loop.kick();
    },
    makeFloat(t, pet, p) {
      const cv = document.createElement("canvas"), G = geo(pet);
      cv.className = "iu-fun-m" + (t.ctdt ? " iu-fun-click" : "");
      const dpr = dprOf(); cv.width = Math.round(p.s * dpr); cv.height = Math.round(p.h * dpr);   // đúng cỡ hiển thị: ít điểm ảnh phải vẽ
      this.wrap.appendChild(cv);
      const it = { el: cv, ctx: cv.getContext("2d"), dpr, G, pet, s: p.s, h: p.h, tr: t.tr, inline: false, born: performance.now() / 1000, seed: Math.random() * 8, hoverUntil: 0, cheerUntil: 0, cheerAt: 0, lastPose: "" };
      if (t.ctdt) {      // mascot ở lề trang CTĐT: rê chuột → nhảy, bấm → tim (không đụng gì tới bảng)
        cv.addEventListener("mouseenter", () => { it.hoverUntil = performance.now() / 1000 + 1.6; });
        cv.addEventListener("click", () => this.tap(it));
      }
      return it;
    },
    remove(it) {
      clearTimeout(it.reset); it.bubble?.remove(); it.el.remove();
    },
    position(it) {
      const st = it.bubble.style;
      st.left = Math.round(it.vb.l + (it.room ? (it.side < 0 ? -51 : it.s + 3) : 0)) + "px";
      st.top = Math.round(it.vb.t + (it.room ? (it.h - 22) / 2 : 0)) + "px";
      st.width = (it.room ? 48 : it.s) + "px";
      it.bubble.classList.toggle("tight", !it.room);
    },
    tap(it) {
      if (!isCtdt() || !this.wrap || S.blocked || blockReason(S.st)) return;
      const T = performance.now() / 1000;
      if (it.until > T) return;
      it.count = it.tapAt && T - it.tapAt <= 1.2 ? it.count + 1 : 1;
      it.tapAt = T; it.hoverUntil = 0;
      if (!it.bubble) {
        it.bubble = document.createElement("span"); it.bubble.className = "iu-fun-count";
        this.wrap.appendChild(it.bubble);
      }
      this.position(it);
      it.bubble.textContent = it.count + "/5";
      const heart = document.createElement("span"); heart.textContent = "♥";
      heart.style.fontSize = (8 + it.count * 2) + "px"; it.bubble.appendChild(heart);
      clearTimeout(it.reset);
      const full = it.count === 5;
      if (full && !reduced()) {
        for (const b of this.items.values()) {
          if (b !== it && b.until > T) continue;
          b.start = T; b.until = T + (b === it ? 7 : .5); b.lead = b === it; b.fired = false;
        }
      }
      if (full && reduced()) it.bubble.title = "Điệu nhảy Cua Ngang";
      if (full && globalThis.IUPetState?.set && !S.st.iu_pet?.seen?.egg1)
        void IUPetState.set({ seen: { egg1: Date.now() } }).catch(() => {});
      this.paint(it, T, reduced());
      it.reset = setTimeout(() => {
        it.count = 0; it.tapAt = 0; it.bubble?.remove(); it.bubble = null;
      }, full ? (reduced() ? 3200 : 600) : 1201);
    },
    love(it) {
      const T = performance.now() / 1000; it.cheerAt = T; it.cheerUntil = T + 1.4;
      if (reduced() || !isCtdt() || !this.wrap || !it.vb) return;
      const h = document.createElement("div"); h.className = "iu-fun-heart"; h.textContent = "❤";
      h.style.left = Math.round(it.vb.l + (it.s || 30) / 2 - 7) + "px"; h.style.top = Math.round(it.vb.t - 4) + "px";
      this.wrap.appendChild(h); setTimeout(() => h.remove(), 1200);
    },
    pose(it, T) {
      if (it.until > T) return "crabStep";
      if (it.count) return "idle";
      if (it.hoverUntil > T || this.hoverTr === it.tr) return "dance";
      if (it.cheerUntil > T) return rich() ? "love" : it.cheerUntil - T > 0.6 ? "cheer" : "spin";
      if (S.level >= 3 && (T + it.seed) % 24 < 2.2) return "dance";
      const ph = (T + it.seed) % 8;
      switch (it.kind) {
        case "find": return T - it.born < 4 ? "hop" : ph < 2 ? "wave" : "sit";
        case "hit": return ph < 2.5 ? "cheer" : ph < 4.5 ? "look" : "sit";
        case "reg": return ph < 1.4 ? "wave" : ph < 2.6 ? "clap" : "sit";      // đã đăng ký: ngồi canh, thỉnh thoảng vẫy/vỗ tay
        default: return ph < 2.2 ? "wave" : "sit";
      }
    },
    paint(it, T, still) {
      const ctx = it.ctx, G = it.G; if (!ctx || !G) return;
      const pose = still ? "idle" : this.pose(it, T), step = pose === "crabStep";
      const k = Math.min(it.el.width / G.LW, it.el.height / G.LH);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, it.el.width, it.el.height);
      const tap = !still && !step && it.count ? 2 * Math.sin(Math.PI * clamp((T - it.tapAt) / .18, 0, 1)) : 0;
      const foot = Math.round((it.el.height + G.b.h * k) / 2 - tap * it.dpr);
      const flip = !step && !it.count && it.side > 0;
      const center = Math.round(it.el.width / 2 - (flip ? -1 : 1) * (G.b.x + G.b.w / 2 - SW() / 2) * k);
      const tt = step ? T - it.start : still || it.count ? 0 : pose === "love" ? T - it.cheerAt : T + it.seed;
      drawSprite(ctx, it.pet.id, pose, tt, { x: center - SW() * k / 2, y: foot - SH() * k,
        scale: k, flip, compact: true, front: !!it.count, reduced: still, seed: it.seed, shadow: false, season: seasonArg(), level: S.level });
      if (step && it.lead) {
        if (tt < 6.2) {
          const phase = (tt * 2) % 1;
          ctx.fillStyle = "#5b38b6"; ctx.font = "bold " + (10 * it.dpr) + "px sans-serif";
          ctx.fillText(Math.floor(tt * 2) % 2 ? "♪" : "♫", (Math.floor(tt * 2) % 2 ? it.s - 9 : 1) * it.dpr, (14 - 5 * phase) * it.dpr);
        } else if (!it.fired) {
          it.fired = true;
          const r = it.el.getBoundingClientRect();
          if (S.fxOn && typeof globalThis.IUFx?.burst === "function") {
            try { IUFx.burst("confetti", r.left + r.width / 2, r.top + r.height / 2); } catch { /* Các hạt nhỏ trong khung vẫn hoạt động. */ }
          }
        }
        if (tt > 6.2) for (let i = 0; i < 12; i++) {
          ctx.fillStyle = ["#ec407a", "#6447db", "#fda900"][i % 3];
          ctx.fillRect(Math.round((.5 + .46 * Math.sin(i * 2)) * it.el.width), Math.round(((tt - 6.2 + i / 12) % 1) * it.el.height), 2 * it.dpr, 2 * it.dpr);
        }
      }
      it.lastPose = pose;
    },
    frame(T) {
      if (!this.items.size || reduced() || T - this.lastDraw < 1 / ROW_FPS) return;
      this.lastDraw = T;
      for (const it of this.items.values()) {
        if (!it.el.isConnected) continue;
        // ngồi/đứng yên (chỉ chớp mắt) → 3 khung/giây; nhảy/vẫy/reo → 10; người dùng vắng → 1
        const ps = this.pose(it, T), calm = /^(sit|idle|look)$/.test(ps) && it.lastPose === ps;
        if (T - (it.paintAt || 0) < (Activity.away() ? 1 : calm ? 0.33 : 0)) continue;
        it.paintAt = T; this.paint(it, T, false);
      }
    },
    onMutations(list) {
      for (const m of list) {
        if (isOwn(m.target) || inPanel(m.target)) continue;
        if (m.type === "childList") {
          const nodes = [...m.addedNodes, ...m.removedNodes];
          if (nodes.length && nodes.every((n) => isOwn(n) || (n.nodeType === 1 && (/^iu-fun-(roam|ground|rows)$/.test(n.id) || (n.classList && n.classList.contains("iu-fun-inl")))))) continue;
        }
        return true;
      }
      return false;
    }
  };
  function geo(pet) {
    const b = petBox(pet.id);
    return { b, LW: b.w + (pet.id === "cua" ? 8 : 6), LH: b.h + 9 };
  }
  // Dòng "danh sách môn đã chọn" (giống isSelRow của edusoft.js): STT | Mã MH | Tên ...
  // Trang thật 17/12/2026 có thêm cột ẩn "Regis ID" (vd IS026IU01) sau STT → dò mã môn trong 3 cột kế tiếp.
  function selRow(tr) {
    const c = tr.children; if (!c || c.length < 8) return 0;
    const t = (k) => ((c[k] || {}).textContent || "").trim();
    for (let i = 0; i < 3; i++) {
      if (!/^\d+$/.test(t(i))) continue;
      for (let j = i + 1; j <= i + 3 && j < c.length; j++) if (CODE_RE.test(t(j))) return j;
    }
    return 0;
  }
  // Ô trống thật sự? Dò 9 điểm: không có chữ, nút, ảnh, ô nhập… của trang dưới mascot.
  const BAD_EL = "a,button,input,select,textarea,label,img,svg,video,iframe,object,embed,canvas,[onclick],[role=button],[contenteditable]";
  function spotIsFree(b) {
    const xs = [b.l + 1, (b.l + b.r) / 2, b.r - 1], ys = [b.t + 1, (b.t + b.b) / 2, b.b - 1];
    const rng = document.createRange();
    for (const x of xs) for (const y of ys) {
      const stack = document.elementsFromPoint(x, y) || [];
      const el = stack.find((e) => !isOwn(e) && !(e.tagName === "CANVAS" && getComputedStyle(e).pointerEvents === "none"));
      if (!el) return false;
      if (el === document.documentElement || el === document.body) { if (textUnder(el, b, rng)) return false; continue; }
      if (el.matches(BAD_EL) || el.closest("a,button,label,select,table[id^='iu-'],#iu-panel,#iu-ctdt-box")) return false;
      if (textUnder(el, b, rng)) return false;
    }
    return true;
  }
  function textUnder(el, b, rng) {
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      rng.selectNodeContents(n);
      for (const r of rng.getClientRects()) if (hits(b, box(r), 2)) return true;
    }
    return false;
  }

  // ---------------- vòng vẽ duy nhất (≤ 24 khung/giây, dừng khi tab ẩn) ----------------
  const Loop = {
    raf: 0, tm: 0, running: false, lastT: 0, staticQ: 0,
    kick() {
      if (dead || S.blocked) return this.stop();
      if (reduced()) { this.stop(); this.still(); return; }
      if (document.hidden || (!Roam.cv && !Rows.items.size)) return this.stop();
      if (this.running) return;
      this.running = true; this.lastT = performance.now(); this.raf = requestAnimationFrame(frame);
    },
    stop() { cancelAnimationFrame(this.raf); clearTimeout(this.tm); this.raf = this.tm = 0; this.running = false; },
    still() {                                // chế độ giảm chuyển động: chỉ vẽ lại khi cần
      if (this.staticQ) return;
      this.staticQ = requestAnimationFrame(() => {
        this.staticQ = 0; if (dead || S.blocked) return;
        try { Roam.drawStatic(); for (const it of Rows.items.values()) Rows.paint(it, 0, true); } catch (e) { S.err = String(e && e.stack || e); }
      });
    }
  };
  function frame(now) {
    if (!Loop.running) return;
    const dt = Math.min(0.1, (now - Loop.lastT) / 1000); Loop.lastT = now;
    const T = now / 1000;
    try { Fx.ctl?.advance?.(now); Roam.frame(dt, T); Rows.frame(T); } catch (e) { S.err = String(e && e.stack || e); }
    if (!Roam.cv && !Rows.items.size) { Loop.stop(); return; }
    const spent = performance.now() - now;
    // Ưu tiên người đọc: trỏ vào dòng/thú và cuộn vẫn nhận phản hồi 20 Hz.
    // Việc đơn thuần có mascot bên bảng không phải tương tác. Với dải 3 thú,
    // một nhịp 12 Hz cho vẫy tay + cảnh mùa; giữ nguyên thời lượng, lớp và quỹ đạo.
    const interactive = Rows.hoverTr || T < (Roam.scrollAt || 0) - .8 ||
      Roam.pets.some(p => Cursor.near(p.x, Roam.top0, 85));
    const lively = Fx.ctl?.playing || Roam.pets.some(p =>
      p.sync || /^(jump|climb|peek|spin|cheer|wave|dance)$/.test(p.act));
    const iv = Activity.away() ? 250 : 1000 / (interactive ? FPS : lively ? 12 : 10);
    Loop.tm = setTimeout(() => { if (Loop.running) Loop.raf = requestAnimationFrame(frame); }, Math.max(0, iv - spent - 6));
  }

  // ---------------- an toàn: khi nào phải ẩn hết ----------------
  function blockReason(st) {
    if (document.documentElement.dataset.edsAuto === "1") return "auto";
    if (isLogin()) return "login";
    const run = st.eds_run; if (run && run.active === true) return "run";
    const now = Date.now(), set = st.eds_settings || {};
    const start = set.startTime ? new Date(set.startTime).getTime() : NaN;
    if (start && now >= start - 10 * 60e3 && now <= start + 30 * 60e3) return "start";
    const goto = st.eds_goto;
    if (goto && (isDk() || !goto.until || goto.until > now)) return "goto";
    return "";
  }
  function hideAll() { Loop.stop(); Roam.destroy(); Rows.destroy(); Fx.destroy(); }
  let evalSeq = 0, evalTm = 0, windowTimer = 0;
  function evalSoon(ms = 120) { clearTimeout(evalTm); evalTm = setTimeout(evaluate, ms); }
  async function evaluate() {
    if (dead) return;
    if (!extOk()) return shutdown();
    const seq = ++evalSeq;
    const st = await sget(KEYS);
    let pet = Object.assign({}, st.iu_pet || {});
    try { if (globalThis.IUPetState && typeof IUPetState.get === "function") pet = Object.assign(pet, (await IUPetState.get()) || {}); } catch (e) {}
    let season = "none";
    try { season = (globalThis.IUSeason && (await IUSeason.current())) || "none"; } catch (e) {}
    if (seq !== evalSeq || dead) return;
    S.st = st;
    let lvl = 1; try { lvl = globalThis.IUPetState && IUPetState.levelOf ? +IUPetState.levelOf(+pet.xp || 0) : 1; } catch (e) {}
    S.level = clamp(lvl || 1, 1, 3); S.mainPet = pet.pet || "";
    const edusoft = pet.edusoft !== false;
    S.petOn = edusoft && pet.on !== false;
    S.season = typeof season === "string" ? season : "none";
    S.fxOn = edusoft && pet.fx !== false && S.season !== "none";
    clearTimeout(windowTimer);
    const at = new Date(st.eds_settings?.startTime || 0).getTime(), now = Date.now();
    if (at && now <= at + 1800000) {
      const ms = at - now > 600000 ? at - now - 600000 : at + 1800001 - now;
      windowTimer = setTimeout(() => {
        if (blockReason(S.st)) { S.blocked = blockReason(S.st); hideAll(); }
        evaluate();
      }, Math.min(ms, 2147483646));
    }
    const why = blockReason(st);
    if (why) { S.blocked = why; hideAll(); return; }
    S.blocked = "";
    apply();
  }
  function apply() {
    if (dead || S.blocked) return hideAll();
    Scan.refresh();
    if (S.petOn || S.fxOn) Roam.ensure(); else Roam.destroy();
    if (S.fxOn) Fx.ensure(S.season); else Fx.destroy();
    if (S.petOn && (isCtdt() || isDk())) Rows.ensure(); else Rows.destroy();
    if (Roam.cv) Roam.protDirty = true;
    Loop.kick();
  }
  function shutdown() {                      // tiện ích bị tải lại/gỡ → gỡ sạch, không báo lỗi
    if (dead) return; dead = true;
    try { hideAll(); } catch (e) {}
    clearTimeout(windowTimer); clearInterval(tick15); clearInterval(tick2); clearTimeout(evalTm);
    try { mo && mo.disconnect(); amo && amo.disconnect(); } catch (e) {}
    offs.splice(0).forEach((f) => { try { f(); } catch (e) {} });
    try { chrome.storage.onChanged.removeListener(onStore); } catch (e) {}
  }

  // ---------------- sự kiện ----------------
  function onStore(ch, area) {
    if (dead || area !== "local") return;
    if (!extOk()) return shutdown();
    if (ch.eds_run || ch.eds_goto || ch.eds_settings) {
      evalSeq++;
      for (const key of ["eds_run", "eds_goto", "eds_settings"]) if (ch[key]) S.st[key] = ch[key].newValue;
      const why = blockReason(S.st);
      if (why) { S.blocked = why; hideAll(); }
    }  // gỡ NGAY, không đợi
    if (KEYS.some((k) => k in ch)) evalSoon(ch.eds_run ? 0 : 120);
  }
  try { chrome.storage.onChanged.addListener(onStore); } catch (e) {}
  // data-eds-auto="1" trên <html> (edusoft.js đang tự đăng ký) → gỡ ngay lập tức
  const amo = new MutationObserver(() => {
    if (dead) return;
    if (document.documentElement.dataset.edsAuto === "1") { S.blocked = "auto"; hideAll(); } else evalSoon(50);
  });
  amo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-eds-auto"] });
  let scanTm = 0;
  const mo = new MutationObserver((list) => {
    if (dead || S.blocked || !Rows.onMutations(list)) return;
    Rows.schedule(200);
    if (!scanTm) scanTm = setTimeout(() => { scanTm = 0; if (!dead && !S.blocked) { Scan.refresh(); Roam.protDirty = true; if (reduced()) Loop.still(); } }, 400);
    if ((Roam.cv && !Roam.cv.isConnected) || (Roam.gcv && !Roam.gcv.isConnected)) apply();
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-iu-hit"] });
  const onScroll = () => { Activity.poke(); if (S.blocked) return; Roam.protDirty = true; Rows.schedule(0); if (reduced()) Loop.still(); else Roam.react("scroll"); };
  on(window, "scroll", onScroll, { passive: true, capture: true });
  let rzTm = 0;
  on(window, "resize", () => { Rows.schedule(0); clearTimeout(rzTm); rzTm = setTimeout(() => { if (S.blocked || dead) return; Roam.resize(); Scan.refresh(); Rows.schedule(0); if (reduced()) Loop.still(); }, 150); }, { passive: true });
  on(document, "mousemove", Cursor.move, { passive: true });
  for (const ev of ["mousedown", "wheel", "touchstart"]) on(document, ev, Activity.poke, { passive: true, capture: true });
  // rê chuột / bấm vào DÒNG có mascot → mascot nhảy / thả tim (chỉ nghe, không chặn, không đổi gì của trang)
  on(document, "mouseover", (e) => { try { const tr = e.target && e.target.closest ? e.target.closest("tr") : null; Rows.hoverTr = tr && Rows.items.has(tr) ? tr : null; } catch (x) {} }, { passive: true });
  on(document, "click", (e) => {
    try {
      const t = e.target; if (!t || !t.closest || t.closest("input,select,button,a,label,textarea")) return;   // bấm vào ô tick/nút → không làm gì
      const tr = t.closest("tr"), it = tr && Rows.items.get(tr);
      if (it && isCtdt()) Rows.love(it);
      // Lắng nghe phần lề trống mở rộng, không tạo lớp bắt chuột trên trang.
      if (isCtdt() && !tr && !isOwn(t) && !t.closest(BAD_EL + ",td,th," + PANELS)) {
        let near, distance = Infinity;
        for (const item of Rows.items.values()) {
          const r = item.el.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
          if (Math.abs(dx) <= r.width / 2 + 10 && Math.abs(dy) <= r.height / 2 + 10 && dx * dx + dy * dy < distance) {
            distance = dx * dx + dy * dy; near = item;
          }
        }
        if (near) Rows.tap(near);
      }
    } catch (x) {}
  }, { passive: true });
  on(document, "visibilitychange", () => { if (document.hidden) { Loop.stop(); Fx.pause(); } else { Activity.poke(); Fx.resume(); evalSoon(0); } });
  on(window, "hashchange", () => Rows.schedule(300));
  on(window, "pagehide", () => { evalSeq++; S.blocked = "unload"; hideAll(); });
  on(window, "pageshow", (e) => { if (e.persisted) evalSoon(0); });
  try { reduceMq.addEventListener("change", () => { if (!S.blocked) { Roam.destroy(); apply(); } }); } catch (e) {}
  const tick15 = setInterval(() => evaluate(), 15000);                         // giờ mở đăng ký, eds_goto hết hạn…
  const tick2 = setInterval(() => { if (!dead && !S.blocked && Rows.wrap) Rows.schedule(0); }, 2000);   // bảng dời chỗ do AJAX/ảnh tải chậm

  // cho bản thử nghiệm đọc trạng thái (thế giới riêng của tiện ích, trang Edusoft không thấy)
  window.__iuFun = { S, Roam, Rows, Scan, Fx, Activity, evaluate, version: "3.2-C" };
  evaluate();
})();
