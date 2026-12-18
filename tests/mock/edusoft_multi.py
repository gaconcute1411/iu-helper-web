# Edusoft giả NHIỀU TÀI KHOẢN (HTTPS) để thử app 5 slot: mỗi phiên (cookie ASP.NET_SessionId) gắn với 1 tài khoản,
# mỗi tài khoản có danh sách môn đã chọn riêng. Ghi lại: đăng nhập, mọi thao tác chọn/lưu/huỷ kèm tài khoản → kiểm tra không lẫn tài khoản.
# Có thêm: trang Xem CTĐT (page=ctdtkhoisv, ghi ev "ctdt"), tài khoản để font VNI (itdsiu26009), nhật ký mỗi lần lọc môn (ev "filter", có giờ);
# đang đăng nhập mà mở trang đăng nhập → chuyển về trang chủ.
# Chạy: python3 edusoft_multi.py 127.0.0.2 443 cert.pem key.pem
import http.server, ssl, sys, json, urllib.parse, secrets, threading, os, time, html
HOST, PORT, CERT, KEY = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
USERS = {f"itdsiu2600{i}": f"Pass@{i}" for i in range(1, 10)}
FONT = {"itdsiu26009": "vni"}   # tài khoản này để font VNI: chữ trên trang không phải Unicode → IU Helper không đọc được CTĐT
CLASSES = {  # mã: [(nhóm, [(thứ, tiết, số tiết)], còn lại, mã lớp)]
  "IS103IU": [("01", [("Sáu", 1, 3)], "20", "IELS25IU01"), ("02", [("Năm", 4, 3)], "15", "IELS25IU02")],
  "IS057IU": [("01", [("Hai", 1, 3)], "12", "IELS25IU01"), ("02", [("Bảy", 1, 3)], "9", "IELS25IU02")],
  "IS020IU": [("01", [("Hai", 4, 3)], "5", "IELS25IU01"), ("02", [("Bảy", 1, 3)], "7", "IELS25IU02"), ("03", [("Năm", 7, 3)], "30", "IELS25IU03")],
  "IS026IU": [("01", [("Sáu", 4, 3)], "Hết", "IELS25IU01"), ("02", [("Năm", 4, 3)], "11", "IELS25IU02")],
  "IS074IU": [("02", [("Sáu", 1, 3)], "4", "IELS25IU02"), ("03", [("Tư", 7, 3)], "8", "IELS25IU03")],
  "EE049IU": [("01", [("Hai", 7, 3)], "3", "EEEE25IU01")],
  "IT069IU": [("01", [("Ba", 1, 4)], "18", "ITIT26IU01"), ("02", [("Năm", 7, 3)], "12", "ITIT26IU02")],
}
# CTĐT khối lớp LSCM (Xem CTĐT, HK2 2026–2027): mã, tên, TC, năm, học kỳ, nhóm BB/tự chọn – chép từ trang thật, không kèm thông tin sinh viên.
CTDT = [
  ("EN008IU", "Listening AE1", 2, 2025, 1, ""), ("PH013IU", "Physics 1", 2, 2025, 1, ""), ("PE021IU", "General Law", 3, 2025, 1, ""),
  ("EN007IU", "Writing AE1", 2, 2025, 1, ""), ("MA001IU", "Calculus 1", 4, 2025, 1, ""), ("PE015IU", "Philosophy of Marxism and Leninism", 3, 2025, 1, ""),
  ("PT001IU", "Physical Training 1", 3, 2025, 1, ""), ("PE017IU", "Scientific socialism", 2, 2025, 2, ""), ("PT002IU", "Physical Training 2", 3, 2025, 2, ""),
  ("MA003IU", "Calculus 2", 4, 2025, 2, ""), ("EN012IU", "Speaking AE2", 2, 2025, 2, ""), ("EN011IU", "Writing AE2", 2, 2025, 2, ""),
  ("PH014IU", "Physics 2", 2, 2025, 2, ""), ("PE016IU", "Political economics of Marxism and Leninism", 2, 2025, 2, ""),
  ("PE022IU", "Engineering Ethics and Critical Thinking", 3, 2025, 2, ""), ("IS019IU", "Production Management", 3, 2026, 1, ""),
  ("MA027IU", "Applied Linear Algebra", 2, 2026, 1, ""), ("IS055IU", "Principles of Logistics and Supply Chain Management", 3, 2026, 1, ""),
  ("IS112IU", "Engineering Probabillity & Statistics", 4, 2026, 1, ""), ("IS056IU", "Introduction to Logistics and Supply Chain Management", 1, 2026, 1, ""),
  ("IS115IU", "Introduction to computing", 3, 2026, 1, ""), ("CH011IU", "Chemistry for Engineers", 3, 2026, 1, ""),
  ("IS020IU", "Engineering Economy", 3, 2026, 2, ""), ("IS057IU", "Warehouse Engineering Management", 3, 2026, 2, ""),
  ("BA005IU", "Financial Accounting", 3, 2026, 2, ""), ("PE018IU", "History of Vietnamese Communist Party", 2, 2026, 2, ""),
  ("IS074IU", "Import-Export Management", 3, 2026, 2, ""), ("IS103IU", "Deterministic models in OR", 3, 2026, 2, ""),
  ("MP001IU", "Military Education", 0, 2026, 3, ""), ("IS069IU", "Internship 1", 2, 2026, 3, ""),
  ("IS024IU", "Probabilistic Models in OR", 3, 2027, 1, "0101"), ("IS073IU", "Business Law", 3, 2027, 1, "0101"),
  ("IS113IU", "Engineering Computing Skills", 3, 2027, 1, "0101"), ("IS091IU", "Management Information Systems with ERP Application", 3, 2027, 1, ""),
  ("IS035IU", "Systems Engineering", 3, 2027, 1, "0101"), ("IS110IU", "Procurement Management", 2, 2027, 1, ""),
  ("IS109IU", "Materials Handling Systems", 2, 2027, 1, ""), ("IS105IU", "Cold Chain Systems", 3, 2027, 1, ""),
  ("IS023IU", "Inventory Management", 3, 2027, 1, ""), ("IS031IU", "Experimental Design", 3, 2027, 1, "0101"),
  ("IS058IU", "Time Series & forecasting techniques", 3, 2027, 1, ""), ("PE019IU", "Ho Chi Minh's Thoughts", 2, 2027, 2, ""),
  ("IS082IU", "Retail management", 3, 2027, 2, "0202"), ("IS066IU", "Data mining in Supply Chain", 3, 2027, 2, "0202"),
  ("IS114IU", "Scientific Research Writing", 3, 2027, 2, "0202"), ("IS078IU", "Logistics Engineering & Supply Chain Design", 3, 2027, 2, ""),
  ("IS106IU", "E-Commerce Systems", 3, 2027, 2, "0202"), ("IS072IU", "Port planning and operations", 3, 2027, 2, "0202"),
  ("IS027IU", "Scheduling & Sequencing", 3, 2027, 2, ""), ("IS065IU", "Supply Security and Risk Management", 3, 2027, 2, ""),
  ("IS070IU", "Internship 2", 3, 2027, 3, ""), ("IS041IU", "Lean Production", 3, 2028, 1, "0303"),
  ("IS033IU", "Multi-Criteria Decision Making", 3, 2028, 1, "0303"), ("IS100IU", "Decision Analytics", 3, 2028, 1, "0303"),
  ("IS062IU", "E-Logistics in Supply Chain Management", 3, 2028, 1, ""), ("IS107IU", "Supply Chain Modelling and Simulation", 3, 2028, 1, ""),
  ("IS092IU", "Data Collection, Analysis and Applications", 3, 2028, 1, "0303"), ("IS045IU", "Leadership", 3, 2028, 1, "0303"),
  ("IS063IU", "Sustainability in Supply Chain", 3, 2028, 1, "0303"), ("IS025IU", "Quality Management", 3, 2028, 1, ""),
  ("IS067IU", "International transportation & Logistics", 3, 2028, 1, ""), ("MAFE207IU", "Decision Making", 3, 2028, 2, "0505"),
  ("IS095IU", "Industrial Intelligent Systems", 3, 2028, 2, "0404"), ("BA123IU", "Principles of Management", 3, 2028, 2, "0505"),
  ("IS083IU", "Capstone Design", 3, 2028, 2, ""), ("MAFE215IU", "Financial Management", 3, 2028, 2, "0505"),
  ("IT007UN", "Skills for Communicating Information", 3, 2028, 2, "0505"), ("BA032IU", "Sales Management", 3, 2028, 2, "0505"),
  ("BA197IU", "Introduction to Sociology", 3, 2028, 2, "0505"), ("MAFE402IU", "Portfolio Management", 3, 2028, 2, "0505"),
  ("PH047IU", "Navigation Systems", 3, 2028, 2, "0505"), ("IS099IU", "Industrial & Commercial Data Systems", 3, 2028, 2, "0404"),
  ("IT120IU", "Entrepreneurship", 3, 2028, 2, "0505"), ("ENEE2001IU", "Introduction to Environmental Engineering", 3, 2028, 2, "0505"),
  ("MAFE308IU", "Financial Risk Management 1", 3, 2028, 2, "0505"), ("ENEE2008IU", "Environmental Ecology", 3, 2028, 2, "0505"),
  ("BA156IU", "Human Resources Management", 3, 2028, 2, "0505"), ("BA119IU", "Introduction to Macroeconomics", 3, 2028, 2, "0505"),
  ("MAFE105IU", "Financial Economics", 3, 2028, 2, "0505"), ("BA117IU", "Introduction to Microeconomics", 3, 2028, 2, "0505"),
  ("MAFE209IU", "Financial markets", 3, 2028, 2, "0505"), ("BA118IU", "Introduction to Psychology", 3, 2028, 2, "0505"),
  ("BA130IU", "Organizational Behavior", 3, 2028, 2, "0505"), ("PH027IU", "Earth Observation and The Environment", 3, 2028, 2, "0505"),
  ("CHE2041IU", "Mass Transfer Operations", 3, 2028, 2, "0505"), ("IS026IU", "Project Management", 3, 2028, 2, ""),
  ("IS093IU", "Predictive data analytics and Applications", 3, 2028, 2, ""), ("BA115IU", "Introduction to Business Administration", 3, 2028, 2, "0505"),
  ("EE049IU", "Introduction to Electrical Engineering", 3, 2028, 2, "0505"), ("IS096IU", "Advanced Industrial Big Data Analytics", 3, 2028, 2, "0404"),
  ("CE505IU", "Geotechnics", 3, 2028, 2, "0505"), ("BA003IU", "Principles of Marketing", 3, 2028, 2, "0505"),
  ("IT151IU", "Statistical Methods", 3, 2028, 2, "0505"), ("BM033IU", "Information Technology in the Health Care System", 3, 2028, 2, "0505"),
  ("PH046IU", "Geographic Information Systems (GIS) and Spatial Analysis", 3, 2028, 2, "0505"), ("IT011UN", "Functional Programming", 3, 2028, 2, "0505"),
  ("IS071IU", "Thesis", 10, 2029, 1, ""),
]
# Cột "Đã học" là dữ liệu GIẢ (tự đặt, không phải của sinh viên thật): "X" = đã học; môn tiếng Anh được miễn/chuyển thì Edusoft ghi mã môn.
DONE_CODE = {"EN008IU", "EN011IU"}
DONE_X = {"PH013IU", "PE021IU", "MA001IU", "PE015IU", "PT001IU", "PE017IU", "MA003IU", "PH014IU", "PE016IU", "PE022IU",
          "IS019IU", "MA027IU", "IS055IU", "IS112IU", "IS056IU", "IS020IU", "IS103IU"}
# Font VNI: Edusoft hiện chữ bằng mã VNI (vd "Thoát" → "Thoaùt") – chỉ đổi đủ các chữ có trên trang giả.
VNI = {"à": "aø", "á": "aù", "ả": "aû", "ã": "aõ", "ạ": "aï", "ă": "aê", "â": "aâ", "ấ": "aá", "ầ": "aà", "ẩ": "aå", "ậ": "aä", "đ": "ñ", "Đ": "Ñ",
       "è": "eø", "é": "eù", "ê": "eâ", "ế": "eá", "ề": "eà", "ể": "eå", "ệ": "eä", "í": "í", "ỉ": "æ", "ị": "ò", "ò": "oø", "ó": "où", "ọ": "oï",
       "ô": "oâ", "ố": "oá", "ồ": "oà", "ổ": "oå", "ộ": "oä", "ơ": "ô", "ớ": "ôù", "ờ": "ôø", "ợ": "ôï", "ù": "uø", "ú": "uù", "ụ": "uï",
       "ư": "ö", "ứ": "öù", "ừ": "öø", "ự": "öï", "ử": "öû", "ỳ": "yø", "ý": "yù", "À": "AØ", "Ạ": "AÏ", "Ố": "OÁ", "Ớ": "ÔÙ", "Ư": "Ö", "Ơ": "Ô"}
def skin(user, page):   # trang của tài khoản để font VNI → đổi chữ sang mã VNI (thẻ HTML toàn chữ ASCII nên không bị đụng)
    return "".join(VNI.get(ch, ch) for ch in page) if FONT.get(user) == "vni" else page
def font_sel(user):
    f = FONT.get(user, "uni")
    return "<select id=selectFont>" + "".join(f"<option value={v}{' selected' if v == f else ''}>{t}</option>" for v, t in (("uni", "Unicode"), ("vni", "VNI"))) + "</select>"
def ctdt_page(user):
    head = "<tr><th>STT</th><th>Mã môn học</th><th>Tên môn học</th><th>Số TC</th><th>Số TCHP</th><th>Năm</th><th>Học kỳ</th><th>BB tự chọn</th><th>Đã học</th></tr>"
    body = "".join(f"<tr><td>{i + 1}</td><td><a href='#'>{c}</a></td><td>{html.escape(n)}</td><td>{tc}</td><td>0</td><td>{y}</td><td>{k}</td><td>{g}</td>"
                   f"<td>{c if c in DONE_CODE else 'X' if c in DONE_X else ''}</td></tr>" for i, (c, n, tc, y, k, g) in enumerate(CTDT))
    return (f"<html><body>{hdr(user)}{font_sel(user)}<div><b>XEM CHƯƠNG TRÌNH ĐÀO TẠO KHỐI LỚP Học kỳ 2 - Năm học 2026-2027</b></div>"
            f"<div>Ngành: <select><option>Logistics &amp; Supply Chain Management</option></select></div><table border=1>{head}{body}</table></body></html>")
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
{font_sel(user)}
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
            with LOCK: data = {"sel": SEL, "log": LOG, "sessions": len(SESS), "features": ["ctdt", "font_vni", "filter_log"]}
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
        if page == "dangnhap" and st["user"]: return self.send("", 302, "/Default.aspx?page=default", new)   # đang đăng nhập → về trang chủ
        if page in ("dkmonhoc", "ctdtkhoisv"):
            if not st["user"]: return self.send("", 302, "/Default.aspx?page=dangnhap", new)
            if page == "ctdtkhoisv":
                with LOCK: LOG.append({"ev": "ctdt", "user": st["user"], "t": time.time()})
            return self.send(skin(st["user"], dk_page(st["user"], st["loc"]) if page == "dkmonhoc" else ctdt_page(st["user"])), cookie=new)
        if st["user"] and page != "dangnhap": return self.send(skin(st["user"], f"<html><body>{hdr(st['user'])} Trang chủ</body></html>"), cookie=new)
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
            elif d.get("act", "").startswith("Lọc"):
                st["loc"] = d.get("loc", "").strip().upper(); LOG.append({"ev": "filter", "user": user, "c": st["loc"], "t": time.time()})
        return self.send("", 303, "/Default.aspx?page=dkmonhoc", new)
srv = http.server.ThreadingHTTPServer((HOST, PORT), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(CERT, KEY)
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
srv.serve_forever()
