import collections, hmac, http.client, json, os, re, threading, time
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SPEECH = "/v1/audio/speech"
VOICES = "/v1/voices"
TRANSCRIBE = "/v1/transcribe"
PORTAL = "https://bot.limixmedia.com/login/voice"
AUTHORITY = "bot.limixmedia.com"
AUTH_PATH = "/api/voice/authorize"
ACCOUNT_KEY = re.compile(r"lv_[a-f0-9]{64}", re.ASCII)
AUDIO_MAX = 384000
MAX_AUDIO = 6 * 1024 * 1024
limit = threading.BoundedSemaphore(2)
lock = threading.Lock()
counters = {}

class Server(ThreadingHTTPServer):
    request_queue_size = 16
    def __init__(self, address, handler, keys, bridge):
        self.keys = keys
        self.bridge = bridge
        self.sockets = threading.BoundedSemaphore(12)
        super().__init__(address, handler)
    def process_request(self, request, address):
        if not self.sockets.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.sockets.release()
            raise
    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.sockets.release()

class Handler(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(6)
        super().setup()
    def log_message(self, *args):
        pass
    def result(self, status, message, extra=None):
        data = json.dumps({"error": message}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra:
            self.send_header(*extra)
        self.end_headers()
        self.wfile.write(data)
    def request_key(self):
        raw = self.headers.get_all("Authorization") or []
        if len(raw) != 1 or not raw[0].startswith("Bearer "):
            return None
        offered = raw[0][7:]
        if not re.fullmatch(r"[A-Za-z0-9_-]{40,96}", offered):
            return None
        found = None
        for name, key in self.server.keys.items():
            if hmac.compare_digest(offered, key):
                found = name
        return found
    def account_key_status(self):
        raw = self.headers.get_all("Authorization") or []
        if len(raw) != 1 or not raw[0].startswith("Bearer ") or not ACCOUNT_KEY.fullmatch(raw[0][7:]):
            return 401
        if not self.server.bridge:
            return 503
        with_context = http.client.HTTPSConnection(AUTHORITY, timeout=4)
        try:
            with_context.request("POST", AUTH_PATH, json.dumps({"token":raw[0][7:]}), {
                "Content-Type": "application/json",
                "X-Limix-Voice-Gateway": self.server.bridge,
            })
            status = with_context.getresponse().status
            return status if status in (200, 401, 429) else 503
        except (OSError, http.client.HTTPException):
            return 503
        finally:
            with_context.close()
    def audio_packet(self):
        raw = self.headers.get_all("Content-Length") or []
        if len(raw) != 1 or self.headers.get("Transfer-Encoding") is not None:
            raise ValueError()
        if not re.fullmatch(r"[0-9]{1,6}", raw[0]) or self.headers.get_content_type() != "application/octet-stream":
            raise ValueError()
        size = int(raw[0])
        if not 3200 <= size <= AUDIO_MAX or size % 2:
            raise ValueError()
        data = self.rfile.read(size)
        if len(data) != size:
            raise ValueError()
        return data
    def go_to_portal(self):
        self.send_response(303)
        self.send_header("Location", PORTAL)
        self.send_header("Content-Length", "0")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
    def limited(self, client):
        now = time.monotonic()
        with lock:
            q = counters.setdefault(client, collections.deque())
            while q and q[0] <= now - 60:
                q.popleft()
            if len(q) >= 40:
                return True
            q.append(now)
            return False
    def packet(self):
        rawlen = self.headers.get_all("Content-Length") or []
        if len(rawlen)!=1 or self.headers.get("Transfer-Encoding") is not None:
            raise ValueError()
        if not rawlen[0].isdigit() or not 0 < int(rawlen[0]) <= 8192 or self.headers.get_content_type()!="application/json":
            raise ValueError()
        payload=json.loads(self.rfile.read(int(rawlen[0])))
        text=payload.get("input")
        voice=payload.get("voice","truc_ly")
        form=payload.get("response_format","wav")
        if (not isinstance(text,str) or not 0 < len(text.strip()) <= 500
            or not isinstance(voice,str) or not re.fullmatch(r"[a-z0-9_]{1,64}",voice)
            or form not in ("wav","pcm")):
            raise ValueError()
        return json.dumps({"input":text,"voice":voice,"response_format":form,
                           "stream":form=="pcm","model":"tts-1-hd"}).encode(), form
    def handle_allowed(self, method):
        if self.path == "/" and method in ("GET", "HEAD"):
            return self.go_to_portal()
        stt = self.path == TRANSCRIBE and method == "POST"
        if not stt and (method, self.path) not in (("GET", VOICES), ("POST", SPEECH)):
            self.result(404, "Not found"); return
        legacy = None if stt else self.request_key()
        if not limit.acquire(blocking=False):
            self.result(429, "Too many requests", ("Retry-After","2")); return
        upstream=None
        started=False
        try:
            if legacy is None:
                auth = self.account_key_status()
                if auth != 200:
                    message = {401: "API key required", 429: "Too many requests", 503: "Account verification unavailable"}[auth]
                    self.result(auth, message, ("WWW-Authenticate", "Bearer") if auth == 401 else None); return
            elif self.limited(legacy):
                self.result(429, "Too many requests", ("Retry-After","2")); return
            body=None
            want="json"
            if method=="POST":
                try:
                    if stt: body=self.audio_packet()
                    else: body,want=self.packet()
                except (ValueError, AttributeError, TypeError, TimeoutError):
                    self.result(400,"Send up to 12 s of PCM16 mono at 16 kHz" if stt else "Send JSON with up to 500 characters, a voice id and wav or pcm"); return
            upstream=http.client.HTTPConnection("127.0.0.1",18084 if stt else 18082,timeout=12 if stt else 22)
            upstream.request(method,self.path,body,{"Content-Type":"application/octet-stream" if stt else "application/json"})
            with upstream.getresponse() as response:
                if response.status!=200:
                    self.result(422 if response.status in (400,404,422) else 502,"Speech engine rejected the request");return
                kind=response.getheader("Content-Type","")
                expected={"json":"application/json","pcm":"audio/pcm","wav":"audio/wav"}[want]
                if kind.lower().split(";")[0].strip()!=expected:
                    self.result(502,"Unexpected response from speech engine");return
                if stt:
                    result = response.read(16385)
                    parsed = json.loads(result) if len(result) <= 16384 else None
                    if not isinstance(parsed, dict) or not isinstance(parsed.get("text"), str):
                        self.result(502,"Unexpected response from speech engine");return
                    payload = json.dumps({"text":parsed["text"][:2000]},separators=(",",":")).encode()
                    self.send_response(200)
                    self.send_header("Content-Type","application/json")
                    self.send_header("Cache-Control","no-store")
                    self.send_header("Content-Length",str(len(payload)))
                    self.send_header("X-Content-Type-Options","nosniff")
                    self.end_headers()
                    started=True
                    self.wfile.write(payload)
                    return
                self.send_response(200)
                self.send_header("Content-Type",kind)
                self.send_header("Cache-Control","no-store")
                self.send_header("X-Content-Type-Options","nosniff")
                self.send_header("X-Accel-Buffering","no")
                self.send_header("Connection","close")
                self.end_headers()
                started=True
                total=0
                while True:
                    chunk=response.read1(8192)
                    if not chunk:break
                    total+=len(chunk)
                    if total>MAX_AUDIO:break
                    self.wfile.write(chunk)
                    self.wfile.flush()
        except (OSError, ValueError, http.client.HTTPException):
            if not started:
                try: self.result(502,"Speech engine unavailable")
                except OSError: pass
        finally:
            if upstream: upstream.close()
            limit.release()
    def do_GET(self):
        self.handle_allowed("GET")
    def do_HEAD(self):
        self.handle_allowed("HEAD")
    def do_POST(self):
        self.handle_allowed("POST")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", default=18083, type=int)
    args = parser.parse_args()
    directory = Path(os.environ["CREDENTIALS_DIRECTORY"])
    keys = json.loads((directory / "api-keys").read_text())
    if not isinstance(keys, dict) or not keys or any(not isinstance(k, str) or not re.fullmatch(r"[A-Za-z0-9_-]{40,96}", k) for k in keys.values()):
        raise RuntimeError("No strong legacy API key configured")
    bridge_path = directory / "voice-gateway-secret"
    bridge = bridge_path.read_text(encoding="ascii").strip() if bridge_path.is_file() else ""
    if bridge and not re.fullmatch(r"[A-Za-z0-9_-]{40,96}", bridge):
        raise RuntimeError("Invalid dedicated account validation credential")
    Server(("127.0.0.1",args.port),Handler,keys,bridge).serve_forever()

if __name__ == "__main__":
    main()
