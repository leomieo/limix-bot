#!/usr/bin/env python3
"""Private bearer-authenticated gateway for Limix call audio."""
import argparse
from hmac import compare_digest
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import threading

KEY = re.compile(r"[A-Za-z0-9_-]{40,96}", re.ASCII)
VOICE = re.compile(r"[a-z0-9_]{1,64}", re.ASCII)
AUDIO_MAX = 384000
TEXT_MAX = 8192
PCM_OUTPUT_MAX = 60 * 48000 * 2
JSON_OUTPUT_MAX = 16384


class VoiceGateway(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, key, stt=18084, tts=18082):
        if address[0] != "127.0.0.1" or not KEY.fullmatch(key):
            raise ValueError("Expected loopback and a valid voice credential")
        self.key = ("Bearer " + key).encode("ascii")
        self.stt, self.tts = stt, tts
        self.slots = threading.BoundedSemaphore(4)
        super().__init__(address, Handler)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def permitted(self):
        values = self.headers.get_all("Authorization")
        return bool(values and len(values) == 1 and compare_digest(values[0].encode("latin-1"), self.server.key))

    def send_payload(self, code, data):
        body = json.dumps(data, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.close_connection = True
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.permitted():
            return self.send_payload(401, {"error": "unauthorized"})
        if self.path != "/health":
            return self.send_payload(404, {"error": "not found"})
        return self.send_payload(200, {"ok": True})

    def do_POST(self):
        if not self.permitted():
            return self.send_payload(401, {"error": "unauthorized"})
        stt = self.path == "/v1/transcribe"
        if not stt and self.path != "/v1/audio/speech":
            return self.send_payload(404, {"error": "not found"})
        typ = "application/octet-stream" if stt else "application/json"
        accept = "application/json" if stt else "audio/pcm"
        if self.headers.get_all("Transfer-Encoding") or self.headers.get("Content-Type") != typ:
            return self.send_payload(400, {"error": "invalid voice input"})
        lengths = self.headers.get_all("Content-Length")
        if not lengths or len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,7}", lengths[0]):
            return self.send_payload(411, {"error": "content length required"})
        size = int(lengths[0])
        if size > (AUDIO_MAX if stt else TEXT_MAX):
            return self.send_payload(413, {"error": "voice input too large"})
        if (stt and (size < 3200 or size % 2)) or (not stt and size < 2):
            return self.send_payload(400, {"error": "invalid voice input"})
        if not self.server.slots.acquire(blocking=False):
            return self.send_payload(429, {"error": "voice gateway busy"})
        stream_open = False
        upstream = None
        try:
            data = self.rfile.read(size)
            if len(data) != size:
                return self.send_payload(400, {"error": "incomplete voice input"})
            if not stt:
                try:
                    parsed = json.loads(data) if data else None
                except (ValueError, UnicodeError):
                    parsed = None
                if not isinstance(parsed, dict):
                    return self.send_payload(400, {"error": "invalid speech request"})
                text, voice = parsed.get("input"), parsed.get("voice")
                if not isinstance(text, str) or not 1 <= len(text.strip()) <= 500 or not isinstance(voice, str) or not VOICE.fullmatch(voice):
                    return self.send_payload(400, {"error": "invalid speech request"})
                data = json.dumps({"input": text, "voice": voice, "model": "tts-1-hd", "response_format": "pcm", "stream": True}).encode()
            upstream = HTTPConnection("127.0.0.1", self.server.stt if stt else self.server.tts, timeout=12 if stt else 20)
            upstream.request("POST", self.path, body=data, headers={"Content-Type": typ, "Accept": accept, "Connection": "close"})
            response = upstream.getresponse()
            mime = response.getheader("Content-Type", "")
            if response.status != 200 or mime.split(";", 1)[0].strip().lower() != accept:
                return self.send_payload(429 if response.status == 429 else 502, {"error": "speech engine unavailable"})
            if stt:
                payload = response.read(JSON_OUTPUT_MAX + 1)
                result = json.loads(payload) if len(payload) <= JSON_OUTPUT_MAX else None
                if not isinstance(result, dict) or not isinstance(result.get("text"), str):
                    return self.send_payload(502, {"error": "invalid transcription response"})
                return self.send_payload(200, {"text": result["text"][:2000]})
            fields = {field.strip().lower() for field in mime.split(";")}
            if not {"rate=48000", "bits=16", "channels=1", "encoding=signed-int"}.issubset(fields):
                return self.send_payload(502, {"error": "invalid speech format"})
            self.send_response(200)
            self.send_header("Content-Type", "audio/pcm; rate=48000; bits=16; channels=1; encoding=signed-int")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.close_connection = True
            self.end_headers()
            stream_open = True
            total = 0
            while chunk := response.read1(8192):
                total += len(chunk)
                if total > PCM_OUTPUT_MAX:
                    break
                self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            return
        except (OSError, ValueError, HTTPException):
            if not stream_open:
                try:
                    self.send_payload(502, {"error": "speech engine unavailable"})
                except OSError:
                    pass
        finally:
            if upstream is not None:
                upstream.close()
            self.server.slots.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--key-file", required=True, type=Path)
    args = parser.parse_args()
    if args.key_file.is_symlink() or args.key_file.stat().st_mode & 0o077:
        parser.error("Use a regular owner-only key file")
    with VoiceGateway(("127.0.0.1", 18085), args.key_file.read_text(encoding="ascii").strip()) as gateway:
        gateway.serve_forever()


if __name__ == "__main__":
    main()
