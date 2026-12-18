'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
];

const EDUSOFT_ORIGIN = 'https://edusoftweb.hcmiu.edu.vn';
const QATO_ORIGIN = 'https://qato.hcmiu.edu.vn';
const FONT_NAMES = { abc: 'ABC (TCVN3)', vni: 'VNI', not: 'không dấu' };   // kiểu chữ Edusoft mà IU Helper không đọc được

function findChrome() {
  if (process.env.IU_CHROME && fs.existsSync(process.env.IU_CHROME)) return process.env.IU_CHROME;
  return [...CHROME_CANDIDATES, '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && fs.existsSync(p)) || null;
}

function getFreePort(preferredPort = 0) {
  return new Promise((resolve, reject) => {
    const tryListen = (port, fallback) => {
      const srv = net.createServer();
      srv.unref();
      srv.once('error', (err) => {
        if (fallback) tryListen(0, false);
        else reject(err);
      });
      srv.listen(port, '127.0.0.1', () => {
        const chosen = srv.address().port;
        srv.close(() => resolve(chosen));
      });
    };
    tryListen(preferredPort, preferredPort !== 0);
  });
}

function httpGetJson(url, timeoutMs = 25000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try { resolve(JSON.parse(data)); }
          catch (e) {
            if (Date.now() - start > timeoutMs) reject(e);
            else setTimeout(attempt, 300);
          }
        });
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error(`Timeout connecting ${url}`));
        else setTimeout(attempt, 300);
      });
      req.setTimeout(3000, () => req.destroy());
    };
    attempt();
  });
}

function isProfileLocked(dir) {
  const lockFile = path.join(dir, 'lockfile');
  if (!fs.existsSync(lockFile)) return false;
  try {
    const fd = fs.openSync(lockFile, 'r+');
    fs.closeSync(fd);
    return false;
  } catch (e) {
    return e.code === 'EBUSY' || e.code === 'EACCES' || e.code === 'EPERM';
  }
}

// Mỗi lần mở slot: tắt trình quản lý mật khẩu + tự điền của Chrome để mật khẩu khách KHÔNG bị Chrome lưu xuống ổ đĩa.
function ensureProfileSeed(dir, slotId) {
  const defDir = path.join(dir, 'Default');
  fs.mkdirSync(defDir, { recursive: true });
  const prefFile = path.join(defDir, 'Preferences');
  let pref = {};
  try { pref = JSON.parse(fs.readFileSync(prefFile, 'utf8')); } catch (_) {}
  pref.profile = Object.assign({}, pref.profile, { name: `Slot ${slotId}`, password_manager_enabled: false });
  pref.credentials_enable_service = false;
  pref.credentials_enable_autosignin = false;
  pref.autofill = Object.assign({}, pref.autofill, { profile_enabled: false, credit_card_enabled: false, enabled: false });
  pref.browser = Object.assign({}, pref.browser, { has_seen_welcome_page: true });
  fs.writeFileSync(prefFile, JSON.stringify(pref), 'utf8');
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 0;
    this.pending = new Map();
    this.closed = false;
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (e) => reject(e));
      ws.addEventListener('close', () => {
        this.closed = true;
        for (const { reject: j } of this.pending.values()) j(new Error('CDP socket closed'));
        this.pending.clear();
      });
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data.toString());
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: r, reject: j } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          msg.error ? j(new Error(msg.error.message || JSON.stringify(msg.error))) : r(msg.result);
        }
      });
    });
  }
  send(method, params = {}, sessionId = undefined) {
    if (this.closed) return Promise.reject(new Error('CDP socket closed'));
    const id = ++this.nextId;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() {
    this.closed = true;
    try { if (this.ws) this.ws.close(); } catch (_) {}
  }
}

class CdpSlotDriver extends EventEmitter {
  constructor(slotId, options = {}) {
    super();
    if (!Number.isInteger(slotId) || slotId < 1 || slotId > 5) throw new TypeError('Invalid slot.');
    this.slotId = slotId;
    this.rootDir = options.rootDir || path.resolve(__dirname, '..');
    this.extDir = options.extDir || path.join(this.rootDir, 'extension');
    this.profileDir = options.profileDir || path.join(this.rootDir, 'profiles', `Profile_${slotId}`);
    this.preferredPort = options.preferredPort ?? (9220 + slotId);
    this.headless = Boolean(options.headless);
    this.openEdusoftOnDispatch = options.openEdusoftOnDispatch !== false;
    this.chromePath = options.chromePath || findChrome();
    this.extraArgs = Array.isArray(options.extraArgs) ? options.extraArgs : [];   // chỉ dùng khi thử với Edusoft/qato giả
    this.proc = null;
    this.cdp = null;
    this.port = null;
    this.extId = null;
    this.resetCount = 0;
    this._running = false;
    this._activeJob = null;
  }

  isRunning() {
    return this._running && this.proc !== null && this.proc.exitCode === null && this.cdp && !this.cdp.closed;
  }

  async start() {
    if (this.isRunning()) return { slotId: this.slotId, ready: true, pid: this.proc.pid, port: this.port, extId: this.extId };
    if (!this.chromePath || !fs.existsSync(this.chromePath)) throw new Error('Google Chrome not found.');
    if (!fs.existsSync(path.join(this.extDir, 'manifest.json'))) throw new Error('Extension manifest.json not found.');
    ensureProfileSeed(this.profileDir, this.slotId);
    if (isProfileLocked(this.profileDir)) {
      throw new Error(`Profile_${this.slotId} đang bị khoá bởi một cửa sổ Chrome khác.`);
    }

    const port = await getFreePort(this.preferredPort);
    const winX = 40 + (this.slotId - 1) * 55;
    const winY = 30 + (this.slotId - 1) * 45;
    const args = [
      `--user-data-dir=${this.profileDir}`,
      `--remote-debugging-port=${port}`,
      '--enable-unsafe-extension-debugging',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-features=Translate,PasswordManagerOnboarding,AutofillServerCommunication',
      '--disable-save-password-bubble',
      '--password-store=basic',
      `--window-position=${winX},${winY}`,
      '--window-size=1080,740',
    ];
    if (this.headless) args.push('--headless=new');
    args.push(...this.extraArgs);
    args.push('about:blank');

    const proc = spawn(this.chromePath, args, { stdio: 'ignore' });
    this.proc = proc;
    this.port = port;
    proc.once('exit', () => {
      this._running = false;
      this.proc = null;
      if (this.cdp) this.cdp.close();
      this.emit('exit', this.slotId);
    });

    try {
      const ver = await httpGetJson(`http://127.0.0.1:${port}/json/version`, 25000);
      const cdp = new CDPClient(ver.webSocketDebuggerUrl);
      await cdp.connect();
      this.cdp = cdp;
      const loaded = await cdp.send('Extensions.loadUnpacked', { path: this.extDir });
      this.extId = loaded.id;
      this._running = true;
      return { slotId: this.slotId, ready: true, pid: proc.pid, port, extId: this.extId };
    } catch (err) {
      await this.stop();
      throw err;
    }
  }

  async stop() {
    const proc = this.proc;
    this._running = false;
    this._activeJob = null;
    if (this.cdp && !this.cdp.closed) {
      try { await this.cdp.send('Browser.close'); } catch (_) {}
      this.cdp.close();
    }
    this.cdp = null;
    if (proc && proc.exitCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try { proc.kill(); } catch (_) {}
          resolve();
        }, 4000);
        proc.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
    this.proc = null;
    for (let i = 0; i < 20; i++) {
      if (!isProfileLocked(this.profileDir)) break;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  async _getPageTargets() {
    const { targetInfos } = await this.cdp.send('Target.getTargets');
    return targetInfos.filter((t) => t.type === 'page');
  }

  async _findServiceWorkerTarget() {
    const swUrl = `chrome-extension://${this.extId}/background.js`;
    const find = async () => {
      try {
        const list = await httpGetJson(`http://127.0.0.1:${this.port}/json/list`, 4000);
        const found = list.find((t) => t.type === 'service_worker' && t.url === swUrl);
        if (found) return { targetId: found.id, url: found.url };
      } catch (_) {}
      const { targetInfos } = await this.cdp.send('Target.getTargets');
      return targetInfos.find((t) => t.type === 'service_worker' && t.url === swUrl) || null;
    };
    let sw = await find();
    if (sw) return sw;
    // Wake idle MV3 service worker cleanly via a short-lived extension popup target
    const { targetId } = await this.cdp.send('Target.createTarget', { url: `chrome-extension://${this.extId}/popup.html` });
    try {
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 150));
        sw = await find();
        if (sw) return sw;
      }
    } finally {
      await this.cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    }
    return sw;
  }

  async callExtension(method, payload = {}) {
    if (!this.isRunning()) throw new Error(`Slot ${this.slotId} is not running.`);
    const sw = await this._findServiceWorkerTarget();
    if (!sw) throw new Error(`Extension service worker unavailable on slot ${this.slotId}.`);
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
    try {
      await this.cdp.send('Runtime.enable', {}, sessionId);
      const expr = `globalThis.__iuSlotBridge[${JSON.stringify(method)}](${JSON.stringify(payload)})`;
      const res = await this.cdp.send('Runtime.evaluate', {
        expression: expr,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId);
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.text || 'Extension bridge error');
      }
      return res.result ? res.result.value : null;
    } finally {
      await this.cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
  }

  async resetSlot() {
    this._activeJob = null;
    this.resetCount++;
    if (!this.isRunning()) return;
    // Clear browser cookies & Edusoft site storage via CDP
    try {
      const pages = await this._getPageTargets();
      let anchor = pages[0];
      if (!anchor) {
        const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' });
        anchor = { targetId };
      }
      for (const p of pages) {
        if (p.targetId !== anchor.targetId) {
          await this.cdp.send('Target.closeTarget', { targetId: p.targetId }).catch(() => {});
        }
      }
      const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId: anchor.targetId, flatten: true });
      try {
        await this.cdp.send('Page.navigate', { url: 'about:blank' }, sessionId).catch(() => {});
        for (const origin of [EDUSOFT_ORIGIN, QATO_ORIGIN]) {
          await this.cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' }, sessionId).catch(() => {});
        }
        await this.cdp.send('Network.enable', {}, sessionId).catch(() => {});
        await this.cdp.send('Network.clearBrowserCookies', {}, sessionId).catch(() => {});
        await this.cdp.send('Network.clearBrowserCache', {}, sessionId).catch(() => {});
      } finally {
        await this.cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
      }
    } catch (_) {}
    await this.callExtension('reset', {});
  }

  async focus() {
    if (!this.isRunning()) return;
    const pages = await this._getPageTargets();
    const target = pages.find((p) => String(p.url || '').includes('edusoftweb')) || pages[0];
    if (!target) return;
    try {
      const { windowId } = await this.cdp.send('Browser.getWindowForTarget', { targetId: target.targetId });
      await this.cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    } catch (_) {}
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    try {
      await this.cdp.send('Page.bringToFront', {}, sessionId);
    } finally {
      await this.cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
  }

  async dispatchJob(job) {
    if (!this.isRunning()) return { ok: false, error: 'Chrome slot is not running.' };
    this._activeJob = { ...job, cred: undefined };
    const settings = {
      plan: job.parsedPlan,
      requireClass: job.requireClass || '',
      allowedExtra: 'MP001IU',
      autoSave: job.saveMode === 'auto',
      saveEach: job.saveMode === 'auto',
      autoReplan: Boolean(job.autoReplan),
      // "Ngoài thời gian đăng ký": số lần đăng xuất/đăng nhập lại (cách nhau ≥ 30 giây). Đơn giỏ: 10 lần ≈ 5 phút; đơn khác: 3 lần như cũ.
      outOfTimeMaxRetries: Number.isInteger(job.outOfTimeRetries) && job.outOfTimeRetries >= 1 ? Math.min(20, job.outOfTimeRetries) : 3,
      startTime: job.scheduledAt ? new Date(job.scheduledAt).toISOString() : '',
      theme: 'light',
    };
    const res = await this.callExtension('dispatch', {
      settings,
      cred: job.cred,
      openEdusoft: this.openEdusoftOnDispatch,
    });
    return res && res.ok ? { ok: true, armed: !!res.armed } : { ok: false, error: (res && res.error) || 'Dispatch failed.' };
  }

  async dispatchSurvey(job) {
    if (!this.isRunning()) return { ok: false, error: 'Chrome slot is not running.' };
    this._activeJob = { survey: true, kinds: job.kinds, sid: job.sid };
    const res = await this.callExtension('dispatchSurvey', { sid: job.sid, kinds: job.kinds, year: job.year, sem: job.sem, par: job.par || 2, jobId: job.orderId });
    return res && res.ok ? { ok: true } : { ok: false, error: (res && res.error) || 'Không nạp được đơn khảo sát.' };
  }

  // Trạng thái đơn khảo sát: survey.js ghi autoSurvey.log [{sid, kind, n, note}] sau mỗi loại phiếu
  async pollSurvey() {
    if (!this.isRunning()) return { phase: 'error', errorReason: 'Chrome slot stopped unexpectedly.', results: [], logs: [] };
    const st = await this.callExtension('status', {});
    const a = st && st.survey, job = this._activeJob || {};
    if (!a) return { phase: 'working', results: [], logs: ['Đang mở qato...'] };
    const results = (a.log || []).filter((x) => x.sid === job.sid).map((x) => ({ kind: x.kind, n: x.n || 0, note: x.note || '' }));
    const legacy = (a.kinds || []).length === 1 && a.kinds[0] === 'course';
    if (a.active) return { phase: 'working', results, logs: [`Đang làm phiếu ${['course', 'service', 'firstyear'].indexOf((a.kinds || [])[a.ki || 0]) + 1}/${(a.kinds || []).length}`] };
    if (a.lastError && !results.length && !(a.doneSids || []).includes(job.sid)) return { phase: 'error', errorReason: a.lastError, results, logs: [a.lastError] };
    if (legacy && (a.doneSids || []).includes(job.sid) && !results.length) results.push({ kind: 'course', n: a.doneTotal || 0, note: a.doneTotal ? '' : 'không còn phiếu' });
    if (a.lastError && results.length < (job.kinds || []).length) return { phase: 'error', errorReason: a.lastError, results, logs: [a.lastError] };
    return { phase: 'done', results, logs: [] };
  }

  async pollStatus() {
    if (!this.isRunning()) {
      return {
        active: false, phase: 'error', progress: { done: 0, total: 0 },
        chosen: [], missing: [], problems: [], lockedGroupMismatches: [],
        logs: [], errorReason: 'Chrome slot stopped unexpectedly.'
      };
    }
    const st = await this.callExtension('status', {});
    const run = st && st.run;
    const total = this._activeJob ? this._activeJob.parsedPlan.length : (run && run.planList ? run.planList.length : 0);
    if (!run) {
      const armed = st && st.armedAt ? `Đã hẹn giờ ${new Date(st.armedAt).toLocaleTimeString('vi-VN')} (theo giờ máy chủ Edusoft) – chờ tới giờ mở cổng.` : 'Đang chờ khởi tạo phiên trên Chrome...';
      return {
        active: true, phase: st && st.armedAt ? 'armed' : 'working', progress: { done: 0, total },
        chosen: [], missing: [], problems: [], lockedGroupMismatches: [],
        logs: [armed], errorReason: ''
      };
    }
    const chosen = Object.keys(run.chosen || {});
    const skipped = Object.keys(run.skipped || {});
    const mismatches = Array.isArray(run.lockedGroupMismatches) ? run.lockedGroupMismatches.map((m) => m.code || String(m)) : [];
    const problems = Array.isArray(run.problems) ? run.problems.slice() : [];
    const logs = Array.isArray(run.log) ? run.log.slice(-40) : [];
    let phase = 'working';
    let errorReason = '';
    if (run.loginFailed) {
      phase = 'error';
      errorReason = 'Edusoft báo sai thông tin đăng nhập.';
    } else if (run.outOfTimeExceeded) {
      phase = 'error';
      errorReason = 'Ngoài thời gian đăng ký (đã hết số lần thử).';
    } else if (run.phase === 'review') {
      phase = 'review';
    } else if (run.phase === 'done' || run.active === false) {
      phase = 'done';
    }
    const plannedCodes = (run.planList || []).map((p) => p.code);
    const savedSet = new Set(chosen);
    if (run.allAlreadySaved) plannedCodes.forEach((c) => savedSet.add(c));
    (run.alreadySavedCodes || []).forEach((c) => savedSet.add(c));   // môn đã lưu sẵn ĐÚNG nhóm = đạt (không đụng tới)
    const missing = plannedCodes.filter((c) => !savedSet.has(c) && (skipped.includes(c) || phase === 'done'));
    return {
      active: Boolean(run.active),
      phase,
      progress: { done: savedSet.size, total: total || plannedCodes.length },
      chosen: [...savedSet],
      missing,
      problems,
      lockedGroupMismatches: mismatches,
      logs,
      errorReason
    };
  }

  // ---- Đọc CTĐT của khách: slot tự đăng nhập bằng mật khẩu khách rồi mở Xem CTĐT, IU Helper đọc bảng ----
  // Hết giờ (90 giây) do bộ điều phối tính; ở đây chỉ báo đang làm / xong / lỗi.
  async readCtdt(cred) {
    if (!this.isRunning()) return { ok: false, error: 'Slot Chrome không chạy.' };
    // Luôn làm sạch slot trước (cookie Edusoft + dữ liệu tiện ích): phiên cũ còn đăng nhập thì trang đăng nhập
    // có thể dẫn thẳng tới CTĐT của người trước → trả nhầm CTĐT cho khách này.
    await this.resetSlot();
    const res = await this.callExtension('readCtdt', { cred });
    return res && res.ok ? { ok: true } : { ok: false, error: (res && res.error) || 'Không mở được trang CTĐT trên slot.' };
  }

  async pollCtdt() {
    if (!this.isRunning()) return { phase: 'error', error: 'Slot Chrome dừng bất ngờ.' };
    const st = await this.callExtension('status', {});
    const c = (st && st.ctdt) || {};
    if (!c.startedAt) return { phase: 'error', error: 'Slot chưa nhận việc đọc CTĐT.' };
    if (c.at >= c.startedAt && Array.isArray(c.rows) && c.rows.length) return { phase: 'done', rows: c.rows, sem: c.sem || '' };
    if (st.login && st.login.failed) return { phase: 'error', error: 'Edusoft báo sai mật khẩu (MSSV hoặc mật khẩu không đúng). Máy không thử lại để tránh khoá tài khoản.' };
    if (c.font && c.font.at >= c.startedAt) {
      const name = FONT_NAMES[c.font.mode] || c.font.mode;
      return { phase: 'error', error: `Edusoft của bạn đang để font ${name}, không phải Unicode, nên máy không đọc được CTĐT. Hãy đăng nhập Edusoft, đổi ô Font sang Unicode rồi thử lại.` };
    }
    return { phase: 'working' };
  }

  // ---- Kiểm tra mật khẩu tối hôm trước: chỉ đăng nhập rồi thôi (bộ điều phối reset slot ngay sau đó) ----
  async checkLogin(cred) {
    if (!this.isRunning()) return { ok: false, error: 'Slot Chrome không chạy.' };
    await this.resetSlot();      // phiên của khách trước không bao giờ được dùng lại
    const res = await this.callExtension('checkLogin', { cred });
    return res && res.ok ? { ok: true } : { ok: false, error: (res && res.error) || 'Không mở được trang đăng nhập trên slot.' };
  }

  async pollLogin() {
    if (!this.isRunning()) return { phase: 'error', error: 'Slot Chrome dừng bất ngờ.' };
    const st = await this.callExtension('status', {});
    const c = st && st.loginCheck, l = st && st.login;
    if (!c || !c.at) return { phase: 'error', error: 'Slot chưa nhận việc kiểm tra mật khẩu.' };
    if (l && l.failed) return { phase: 'failed' };
    if (l && l.lastOk >= c.at) return { phase: 'ok' };
    return { phase: 'working' };
  }

  // ---- Lấy danh sách lớp của kỳ (slot đã đăng nhập tài khoản chủ dự án): lọc từng mã, cách nhau ≥ gapMs ----
  async collect(codes, gapMs = 5000) {
    if (!this.isRunning()) return { ok: false, error: 'Slot Chrome không chạy.' };
    this._activeJob = null;
    const res = await this.callExtension('collect', { codes, gapMs });
    return res && res.ok ? { ok: true } : { ok: false, error: (res && res.error) || 'Không bắt đầu lấy danh sách lớp được.' };
  }

  async pollCollect() {
    if (!this.isRunning()) return { phase: 'error', done: 0, total: 0, error: 'Slot Chrome dừng bất ngờ.' };
    const st = await this.callExtension('status', {});
    const job = st && st.collect, run = st && st.run;
    if (!job) return { phase: 'error', done: 0, total: 0, error: 'Slot chưa nhận việc lấy danh sách lớp.' };
    const total = job.codes.length;
    if (!run || run.mode !== 'collect' || (run.startedAt || 0) < job.at) return { phase: 'working', done: 0, total };
    const done = Math.min(run.idx || 0, total);
    if (run.loginFailed) return { phase: 'error', done, total, error: 'Edusoft báo sai thông tin đăng nhập.' };
    if (run.phase === 'halted') return { phase: 'error', done, total, error: 'IU Helper dừng: ' + (run.halted || []).join('; ') };
    // waitingLogin: slot chưa đăng nhập Edusoft – chủ dự án cần tự đăng nhập trong cửa sổ slot này
    if (run.active) return { phase: 'working', done, total, waitingLogin: !run.wasIn };
    if (run.phase === 'done') return { phase: 'done', pool: run.pool || {}, done: total, total, missing: Object.keys(run.skipped || {}) };
    return { phase: 'error', done, total, error: 'Việc lấy danh sách lớp bị dừng giữa chừng.' };
  }

  async approveReview() {
    if (!this.isRunning()) return { ok: false, error: 'Chrome slot not running.' };
    return this.callExtension('approveSave', {});
  }

  async captureArtifact(outputPngPath) {
    if (!this.isRunning()) throw new Error('Chrome slot not running.');
    const pages = await this._getPageTargets();
    const target = pages.find((p) => /edusoftweb|qato/.test(String(p.url || ''))) || pages[0];
    if (!target) throw new Error('No open tab to capture.');
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    try {
      const { data } = await this.cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
      const buf = Buffer.from(data, 'base64');
      fs.mkdirSync(path.dirname(outputPngPath), { recursive: true });
      fs.writeFileSync(outputPngPath, buf, { mode: 0o600 });
      return outputPngPath;
    } finally {
      await this.cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
  }
}

module.exports = { CdpSlotDriver, findChrome };
