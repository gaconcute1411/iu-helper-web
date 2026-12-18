# Edusoft giả NHIỀU TÀI KHOẢN (HTTPS) để thử app 5 slot: mỗi phiên (cookie ASP.NET_SessionId) gắn với 1 tài khoản,
# mỗi tài khoản có danh sách môn đã chọn riêng. Ghi lại: đăng nhập, mọi thao tác chọn/lưu/huỷ kèm tài khoản → kiểm tra không lẫn tài khoản.
# Chạy: python3 edusoft_multi.py 127.0.0.2 443 cert.pem key.pem
import http.server, ssl, sys, json, urllib.parse, secrets, threading, os, time
HOST, PORT, CERT, KEY = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
USERS = {f"itdsiu2600{i}": f"Pass@{i}" for i in range(1, 9)}
CLASSES = {  # mã: [(nhóm, [(thứ, tiết, số tiết)], còn lại, mã lớp)]
  "IS103IU": [("01", [("Sáu", 1, 3)], "20", "IELS25IU01"), ("02", [("Năm", 4, 3)], "15", "IELS25IU02")],
  "IS057IU": [("01", [("Hai", 1, 3)], "12", "IELS25IU01"), ("02", [("Bảy", 1, 3)], "9", "IELS25IU02")],
  "IS020IU": [("01", [("Hai", 4, 3)], "5", "IELS25IU01"), ("02", [("Bảy", 1, 3)], "7", "IELS25IU02"), ("03", [("Năm", 7, 3)], "30", "IELS25IU03")],
  "IS026IU": [("01", [("Sáu", 4, 3)], "Hết", "IELS25IU01"), ("02", [("Năm", 4, 3)], "11", "IELS25IU02")],
  "IS074IU": [("02", [("Sáu", 1, 3)], "4", "IELS25IU02"), ("03", [("Tư", 7, 3)], "8", "IELS25IU03")],
  "EE049IU": [("01", [("Hai", 7, 3)], "3", "EEEE25IU01")],
}
SESS, SEL, LOG = {}, {}, []   # sid → {user, loc}; user → {code: (group, status)}; nhật ký
LOCK = threading.Lock()
def hdr(user):
    return "xổ số spam tiếp thị<br>" + (f" Chào bạn TEST ({user.upper()}) Xem thông báo | Thay đổi mật khẩu | <a href='/Default.aspx?page=logout'>Thoát</a>" if user else " Chào bạn Đăng Nhập ")
def login_page(err=""):
    return f"<html><body>{hdr(None)}<form method=post action='/Default.aspx?page=dangnhap'>Tên Đăng Nhập <input type=text id=ContentPlaceHolder1_ctl00_txtTaiKhoa name=u> Mật Khẩu <input type=password id=ContentPlaceHolder1_ctl00_txtMatKhau name=p><input type=submit id=ContentPlaceHolder1_ctl00_btnDangNhap value='Đăng Nhập'></form><span>{err}</span></body></html>"
def rows(loc):
    out = "<tr><th>Mã MHBĐ</th><th>Mã MH</th><th>Tên môn học</th><th>NMH</th><th>TTH</th><th>STC</th><th>STCHP</th><th>Mã lớp</th><th>Sĩ số</th><th>CL</th><th>TH</th><th>Thứ</th><th>Tiết BD</th><th>ST</th><th>Phòng</th><th>Giảng viên</th><th>TG học</th></tr>"
    for g, ss, cl, lop in CLASSES.get(loc, []):
        days = "<br>".join(x[0] for x in ss); st = "<br>".join(str(x[1]) for x in ss); ln = "<br>".join(str(x[2]) for x in ss)
        out += f"<tr><td><input type=checkbox id='chk_{loc}{g}    ' onclick=\"pick(this,'{loc}','{g}','{cl}')\"></td><td>{loc}</td><td>{loc}</td><td>Name {loc}</td><td>{g}</td><td></td><td>3</td><td>0</td><td>{lop}</td><td>90</td><td>{cl}</td><td></td><td>{days}</td><td>{st}</td><td>{ln}</td><td>A2.402</td><td></td><td>25/01/2027--20/06/2027</td></tr>"
    return out
def sel_rows(user):
    s = SEL.get(user, {})
    return "<tr><td>STT</td><td style='display:none'>Regis ID</td><td>Mã MH</td><td>Tên môn học</td><td>NMH</td><td>TTH</td><td>STC</td><td>STCHP</td><td>Học Phí</td><td>Miễn Giảm</td><td>Phải Đóng</td><td>Trạng Thái môn học</td><td></td></tr>" + "".join(
        f"<tr><td>{i+1}</td><td style='display:none'>{c}{g} </td><td>{c}</td><td>Name</td><td>{g}</td><td></td><td>3</td><td>0</td><td>00</td><td></td><td>00</td><td>{st}</td><td><input type=checkbox id='chk_{c}{g}    ' onclick=\"cancelPick('{c}')\"></td></tr>" for i, (c, (g, st)) in enumerate(s.items()))
def dk_page(user, loc):
    return f"""<html><body>{hdr(user)}
<select id=selectFont><option value=uni selected>Unicode</option></select>
<form id=f method=post action='/Default.aspx?page=dkmonhoc'>
<table><tr><td>Lọc theo môn học:</td><td><input type=text name=loc></td><td><input type=submit name=act value='Lọc >>'></td></tr></table>
<input type=hidden name=c id=hc><input type=hidden name=g id=hg><input type=hidden name=act2 id=ha>
<table border=1>{rows(loc)}</table>
<table><tr><td><span>DANH SÁCH MÔN HỌC ĐÃ CHỌN</span></td></tr></table>
<table border=1>{sel_rows(user)}</table>
<input type=button value='Lưu Đăng Ký' onclick="if(confirm('Bạn có chắc lưu?')){{document.getElementById('ha').value='save';document.getElementById('f').submit();}}">
</form>
<script>
function cancelPick(c){{ document.getElementById('hc').value=c;document.getElementById('ha').value='cancel';document.getElementById('f').submit(); }}
function pick(cb,c,g,cl){{ if(cl==='Hết'){{cb.checked=false;alert('Thông báo: Lớp đã đủ sĩ số!');return;}}
  document.getElementById('hc').value=c;document.getElementById('hg').value=g;document.getElementById('ha').value='sel';document.getElementById('f').submit(); }}
</script></body></html>"""
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def sid(self):
        for kv in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = kv.strip().partition("=")
            if k == "ASP.NET_SessionId": return v
        return ""
    def send(self, body, code=200, loc=None, cookie=None):
        b = body.encode(); self.send_response(code)
        if loc: self.send_header("Location", loc)
        if cookie: self.send_header("Set-Cookie", f"ASP.NET_SessionId={cookie}; path=/; HttpOnly; Secure")
        self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def sess(self):
        s = self.sid()
        if s and s in SESS: return s, SESS[s], None
        s = secrets.token_hex(12); SESS[s] = {"user": None, "loc": ""}; return s, SESS[s], s
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/__state":
            with LOCK: data = {"sel": SEL, "log": LOG, "sessions": len(SESS)}
            b = json.dumps(data, ensure_ascii=False).encode(); self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(b); return
        if u.path == "/__reset":
            with LOCK: SESS.clear(); SEL.clear(); LOG.clear()
            return self.send("ok")
        if u.path == "/__seed":   # môn đã lưu sẵn của 1 tài khoản (để thử: tuyệt đối không được đụng)
            q = dict(urllib.parse.parse_qsl(u.query))
            with LOCK: SEL.setdefault(q["user"], {})[q["c"]] = (q["g"], "Đã lưu vào CSDL")
            return self.send("ok")
        page = (urllib.parse.parse_qs(u.query).get("page") or [""])[0].lower()
        s, st, new = self.sess()
        if page == "logout": st["user"] = None; return self.send("", 302, "/Default.aspx?page=dangnhap", new)
        if page == "dkmonhoc":
            if not st["user"]: return self.send("", 302, "/Default.aspx?page=dangnhap", new)
            return self.send(dk_page(st["user"], st["loc"]), cookie=new)
        if st["user"] and page != "dangnhap": return self.send(f"<html><body>{hdr(st['user'])} Trang chủ</body></html>", cookie=new)
        return self.send(login_page(), cookie=new)
    def do_POST(self):
        u = urllib.parse.urlparse(self.path); page = (urllib.parse.parse_qs(u.query).get("page") or [""])[0].lower()
        n = int(self.headers.get("Content-Length", 0)); d = {k: v[0] for k, v in urllib.parse.parse_qs(self.rfile.read(n).decode()).items()}
        s, st, new = self.sess()
        with LOCK:
            if page == "dangnhap":
                user = d.get("u", "").strip().lower(); ok = USERS.get(user) == d.get("p")
                LOG.append({"ev": "login", "user": user, "ok": ok, "sid": s[:6], "t": time.time()})
                if ok: st["user"] = user; return self.send("", 302, "/Default.aspx?page=default", new)
                return self.send(login_page("Sai thông tin đăng nhập"), cookie=new)
            user = st["user"]
            if not user: return self.send("", 302, "/Default.aspx?page=dangnhap", new)
            sel = SEL.setdefault(user, {})
            if d.get("act2") == "sel": sel[d["c"]] = (d["g"], "Chưa lưu vào CSDL(vừa chọn)"); LOG.append({"ev": "sel", "user": user, "c": d["c"], "g": d["g"], "t": time.time()})
            elif d.get("act2") == "cancel": LOG.append({"ev": "cancel", "user": user, "c": d.get("c")}); sel.pop(d.get("c"), None)
            elif d.get("act2") == "save":
                for c in sel: sel[c] = (sel[c][0], "Đã lưu vào CSDL")
                LOG.append({"ev": "save", "user": user, "codes": list(sel)})
            elif d.get("act", "").startswith("Lọc"): st["loc"] = d.get("loc", "").strip().upper()
        return self.send("", 303, "/Default.aspx?page=dkmonhoc", new)
srv = http.server.ThreadingHTTPServer((HOST, PORT), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(CERT, KEY)
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
srv.serve_forever()
