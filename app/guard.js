'use strict';
// Lớp bảo vệ web khách (sau Cloudflare): giới hạn tốc độ, tự chặn IP thử sai nhiều lần, bẫy bot, Cloudflare Turnstile.
const fs = require('node:fs'), path = require('node:path'), net = require('node:net');

class Guard {
  constructor(store, bb) {
    this.store = store; this.bb = bb; this.m = new Map(); this.fails = new Map(); this.counters = {};
    this.file = path.join(store.dataDir, 'security.json');
    try { this.banList = JSON.parse(fs.readFileSync(this.file, 'utf8')).bans || {}; } catch { this.banList = {}; }
  }
  _persist() { try { fs.writeFileSync(this.file, JSON.stringify({ bans: this.banList }, null, 1), { mode: 0o600 }); } catch (_) {} }
  count(reason) { this.counters[reason] = (this.counters[reason] || 0) + 1; }
  stats() { return { ...this.counters }; }
  // IP thật: Cloudflare Tunnel gửi CF-Connecting-IP; chỉ tin header này khi kết nối tới từ chính máy này (cloudflared)
  ipOf(req) {
    const loop = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    const cf = req.headers['cf-connecting-ip'];
    return loop && typeof cf === 'string' && net.isIP(cf.trim()) ? cf.trim() : String(req.socket.remoteAddress || '');
  }
  viaCloudflare(req) { return typeof req.headers['cf-connecting-ip'] === 'string' && typeof req.headers['cf-ray'] === 'string'; }
  hit(key, max, windowMs) {
    const now = Date.now(), arr = (this.m.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) { this.m.set(key, arr); return false; }
    arr.push(now); this.m.set(key, arr);
    if (this.m.size > 20000) for (const [k, v] of this.m) if (!v.some((t) => now - t < 3600000)) this.m.delete(k);
    return true;
  }
  banned(ip) {
    const b = this.banList[ip]; if (!b) return false;
    if (b.until <= Date.now()) { delete this.banList[ip]; this._persist(); return false; }
    return true;
  }
  ban(ip, minutes, reason) {
    if (!net.isIP(ip)) throw new TypeError('IP không hợp lệ.');
    this.banList[ip] = { until: Date.now() + minutes * 60000, reason: String(reason || '').slice(0, 120), at: Date.now() };
    this._persist(); this.bb.security(`Chặn IP ${ip} ${minutes} phút – ${reason}`);
  }
  unban(ip) { if (this.banList[ip]) { delete this.banList[ip]; this._persist(); this.bb.security(`Gỡ chặn IP ${ip}`); } this.fails.delete(ip); }
  bans() { const now = Date.now(); return Object.entries(this.banList).filter(([, b]) => b.until > now).map(([ip, b]) => ({ ip, ...b })); }
  // Một lần đáng ngờ (sai mã đơn, sai mã tra cứu, dính bẫy bot, rớt Turnstile…). Đủ ngưỡng trong 15 phút → chặn.
  fail(ip, reason) {
    this.count(reason);
    const cfg = this.store.getConfig(), now = Date.now();
    const arr = (this.fails.get(ip) || []).filter((t) => now - t < 15 * 60000); arr.push(now); this.fails.set(ip, arr);
    this.bb.security(`${reason} – IP ${ip} (${arr.length}/${cfg.banAfterFails} trong 15 phút)`);
    if (arr.length >= cfg.banAfterFails && !['127.0.0.1', '::1'].includes(ip)) { this.ban(ip, cfg.banMinutes, 'Tự chặn: ' + reason); this.fails.delete(ip); }
  }
  async turnstile(token, ip) {
    const cfg = this.store.getConfig();
    if (!cfg.turnstileSiteKey || !cfg.turnstileSecret) return true;
    if (typeof token !== 'string' || !token || token.length > 2048) return false;
    try {
      const body = new URLSearchParams({ secret: cfg.turnstileSecret, response: token, remoteip: ip });
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      return j.success === true;
    } catch (e) { this.bb.warn('security', 'Không gọi được Cloudflare Turnstile: ' + e.message); return false; }
  }
}
module.exports = { Guard };
