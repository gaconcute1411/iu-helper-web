# Proxy HTTPS → HTTP (để qato giả chạy dưới tên miền https://qato.hcmiu.edu.vn trong Chrome thử nghiệm)
# Chạy: python3 tls_proxy.py 127.0.0.3 443 cert.pem key.pem 8794
import http.server, ssl, sys, urllib.request, urllib.error
HOST, PORT, CERT, KEY, BACK = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], int(sys.argv[5])
class NoRedir(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
OP = urllib.request.build_opener(NoRedir)
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def fwd(self):
        n = int(self.headers.get("Content-Length", 0) or 0); body = self.rfile.read(n) if n else None
        req = urllib.request.Request(f"http://127.0.0.1:{BACK}{self.path}", data=body, method=self.command)
        for h in ("Cookie", "Content-Type"):
            if self.headers.get(h): req.add_header(h, self.headers[h])
        try: r = OP.open(req, timeout=30); code, hdrs, data = r.status, r.headers, r.read()
        except urllib.error.HTTPError as e: code, hdrs, data = e.code, e.headers, e.read()
        self.send_response(code)
        for k, v in hdrs.items():
            if k.lower() in ("content-type", "set-cookie", "location"): self.send_header(k, v)
        self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
    do_GET = do_POST = fwd
srv = http.server.ThreadingHTTPServer((HOST, PORT), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(CERT, KEY)
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
srv.serve_forever()
