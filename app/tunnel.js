'use strict';
// Đường hầm Cloudflare cố định (Named Tunnel) chạy cùng app: mở app là mở, tắt app là đóng.
// • Chỉ đưa web khách (cổng 48300) ra ngoài. Đường dẫn công khai (iuhelper.id.vn → http://127.0.0.1:48300) đặt trên Cloudflare.
// • Token KHÔNG nằm trong mã hay GitHub: đọc từ data/cloudflare-tunnel.token (thư mục data/ đã bị .gitignore),
//   tạo bằng Luu-Token-Tunnel.cmd. App không bao giờ in hay ghi token ra nhật ký.
// • Không cài dịch vụ Windows, không ghi gì vào ổ C.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');

const TOKEN_FILE = 'cloudflare-tunnel.token';
const TOKEN_RE = /eyJ[A-Za-z0-9_\-+/=]{20,}/g;
const hideToken = (s) => String(s).replace(TOKEN_RE, '[token]');

function findCloudflared(appRoot) {
  const list = [process.env.CLOUDFLARED, path.join(appRoot, 'tools', 'cloudflared.exe'), path.join(appRoot, '..', 'tools', 'cloudflared.exe'),
    path.join(appRoot, 'tools', 'cloudflared'), path.join(appRoot, '..', 'tools', 'cloudflared')].filter(Boolean);
  return list.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}

// Đọc một dòng nhật ký của cloudflared → sự kiện cho bảng trạng thái
function parseLine(line) {
  const s = hideToken(line).trim();
  if (!s) return null;
  if (/Registered tunnel connection/i.test(s)) return { kind: 'up', conn: (s.match(/connIndex=(\d+)/) || [])[1], loc: (s.match(/location=([a-z0-9]+)/i) || [])[1] || '' };
  if (/Unregistered tunnel connection|Connection terminated|Lost connection/i.test(s)) return { kind: 'down', conn: (s.match(/connIndex=(\d+)/) || [])[1] };
  if (/Provided Tunnel token is not valid|Unauthorized|invalid token|token.*(not valid|invalid)/i.test(s)) return { kind: 'fatal', msg: 'Token đường hầm không hợp lệ hoặc đã bị xoá trên Cloudflare. Chạy lại Luu-Token-Tunnel.cmd.' };
  if (/\bERR\b|level=error|failed to/i.test(s)) return { kind: 'err', msg: s.slice(0, 300) };
  return null;
}

class TunnelRunner extends EventEmitter {
  // command: [chương trình, ...tham số đầu] – chỉ dùng cho kiểm thử (giả lập cloudflared)
  constructor({ appRoot, dataDir, bb = null, command = null, restartMs = [5000, 15000, 60000] } = {}) {
    super();
    this.appRoot = appRoot; this.tokenFile = path.join(dataDir, TOKEN_FILE); this.bb = bb; this.command = command; this.restartMs = restartMs;
    this.state = 'off'; this.conns = new Set(); this.lastError = ''; this.location = ''; this.since = 0; this.restarts = 0; this.child = null; this.stopping = false; this.timer = null;
  }
  _set(state, extra = {}) { Object.assign(this, extra); if (this.state !== state) { this.state = state; this.since = Date.now(); } this.emit('update', this.status()); }
  status() { return { state: this.state, connections: this.conns.size, location: this.location, lastError: this.lastError, since: this.since, restarts: this.restarts }; }
  hint() {
    if (this.state === 'no_token') return 'Đường hầm Cloudflare: chưa có token (chạy Luu-Token-Tunnel.cmd một lần). Web khách vẫn chạy ở máy này.';
    if (this.state === 'no_cloudflared') return 'Đường hầm Cloudflare: không thấy cloudflared.exe (đặt vào D:\\EdusoftTool\\tools). Web khách vẫn chạy ở máy này.';
    return `Đường hầm Cloudflare: ${this.state}`;
  }
  start() {
    this.stopping = false; this.fatal = false;
    if (!fs.existsSync(this.tokenFile)) { this._set('no_token'); return false; }
    let cmd = this.command;
    if (!cmd) { const exe = findCloudflared(this.appRoot); if (!exe) { this._set('no_cloudflared'); return false; } cmd = [exe]; }
    const args = [...cmd.slice(1), 'tunnel', '--no-autoupdate', 'run', '--token-file', this.tokenFile];
    this.conns.clear();
    let child;
    try { child = spawn(cmd[0], args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
    catch (e) { this._set('error', { lastError: hideToken(e.message) }); this._later(); return false; }
    this.child = child;
    this._set('connecting');
    const onData = (buf) => {
      for (const line of String(buf).split(/\r?\n/)) {
        const ev = parseLine(line); if (!ev) continue;
        if (ev.kind === 'up') { this.conns.add(ev.conn || String(this.conns.size)); this.restarts = 0; this._set('connected', { location: ev.loc || this.location, lastError: '' }); if (this.conns.size === 1 && this.bb) this.bb.info('tunnel', `Đường hầm đã nối (${ev.loc || '?'})`); }
        else if (ev.kind === 'down') { this.conns.delete(ev.conn); this._set(this.conns.size ? 'connected' : 'connecting'); }
        else if (ev.kind === 'fatal') { this.lastError = ev.msg; this.fatal = true; if (this.bb) this.bb.error('tunnel', ev.msg); }
        else if (ev.kind === 'err') { this.lastError = ev.msg; this.emit('update', this.status()); }
      }
    };
    child.stdout.on('data', onData); child.stderr.on('data', onData);
    child.on('error', (e) => { this.lastError = hideToken(e.message); });
    child.on('exit', (code) => {
      this.child = null; this.conns.clear();
      if (this.stopping) { this._set('off'); return; }
      if (this.bb) this.bb.warn('tunnel', `cloudflared dừng (mã ${code})${this.lastError ? ': ' + this.lastError : ''}`);
      if (this.fatal) { this._set('error'); return; }       // token sai: không tự chạy lại vô ích
      this._set('error'); this._later();
    });
    return true;
  }
  _later() {
    if (this.stopping) return;
    const ms = this.restartMs[Math.min(this.restarts, this.restartMs.length - 1)]; this.restarts++;
    clearTimeout(this.timer); this.timer = setTimeout(() => { if (!this.stopping) this.start(); }, ms);
    if (this.timer.unref) this.timer.unref();
  }
  stop() {
    this.stopping = true; clearTimeout(this.timer);
    const c = this.child; if (!c) { this._set('off'); return Promise.resolve(); }
    return new Promise((resolve) => { const t = setTimeout(() => { try { c.kill('SIGKILL'); } catch (_) {} resolve(); }, 3000); c.once('exit', () => { clearTimeout(t); resolve(); }); try { c.kill(); } catch (_) { resolve(); } });
  }
}

module.exports = { TunnelRunner, findCloudflared, parseLine, hideToken, TOKEN_FILE };
