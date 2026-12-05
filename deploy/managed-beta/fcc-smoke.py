import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx


class FixtureProvider(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"data":[{"id":"fixture"}]}')

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert body["model"] == "fixture", body["model"]
        reply = {"id": "chatcmpl-fixture", "model": "fixture", "created": 1}
        self.send_response(200)
        if body.get("stream"):
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for delta, stop in [({"role": "assistant", "content": "fixture-ready"}, None), ({}, "stop")]:
                chunk = {**reply, "object": "chat.completion.chunk",
                         "choices": [{"index": 0, "delta": delta, "finish_reason": stop}]}
                self.wfile.write(("data: " + json.dumps(chunk) + "\n\n").encode())
            self.wfile.write(b"data: [DONE]\n\n")
        else:
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            reply.update(object="chat.completion", choices=[{"index": 0, "message": {
                "role": "assistant", "content": "fixture-ready"}, "finish_reason": "stop"}],
                usage={"prompt_tokens": 2, "completion_tokens": 1, "total_tokens": 3})
            self.wfile.write(json.dumps(reply).encode())


with tempfile.TemporaryDirectory() as temp:
    provider = ThreadingHTTPServer(("127.0.0.1", 0), FixtureProvider)
    threading.Thread(target=provider.serve_forever, daemon=True).start()
    config = {"keys": {"LM_STUDIO_BASE_URL": f"http://127.0.0.1:{provider.server_port}/v1"},
              "token": "fixture-token", "revision": "fixture", "model": "lmstudio/fixture"}
    path = Path(temp, "gateway.json")
    path.write_text(json.dumps(config))
    worker = subprocess.Popen([sys.executable, "-I", sys.argv[1], "--serve", str(path)],
                              env={**os.environ, "HOME": temp}, cwd=temp)
    try:
        with httpx.Client(base_url="http://127.0.0.1:18882", timeout=20, trust_env=False) as client:
            for _ in range(120):
                assert worker.poll() is None
                try:
                    if client.get("/_limix/ready").text == "fixture":
                        break
                except httpx.ConnectError:
                    pass
                time.sleep(0.25)
            assert client.head("/v1/messages").status_code == 401
            client.headers["Authorization"] = "Bearer fixture-token"
            assert client.get("/admin").status_code == 404
            for route, fields in [("messages", {"messages": [{"role": "user", "content": "Hello"}], "max_tokens": 32}),
                                  ("responses", {"input": "Hello"})]:
                result = client.post("/v1/" + route, json={"model": config["model"], "stream": True, **fields})
                assert result.status_code == 200 and "fixture-ready" in result.text, result.text[:1200]
            print("FCC Messages and Responses streaming passed")
    finally:
        worker.terminate()
        worker.wait(timeout=20)
        provider.shutdown()
