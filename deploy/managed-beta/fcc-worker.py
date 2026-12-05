# SPDX-License-Identifier: AGPL-3.0-only
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time


def serve(config):
    import uvicorn
    from free_claude_code.config.settings import Settings
    from free_claude_code.runtime.bootstrap import build_asgi_app

    settings = Settings.model_validate({
        **config["keys"], "MODEL": config["model"], "PROXY_AUTH_ENABLED": True,
        "ANTHROPIC_AUTH_TOKEN": config["token"], "FCC_OPEN_BROWSER": False,
    })
    app = build_asgi_app(settings)
    routes = {
        "/v1/models": {"GET"}, "/v1/messages": {"POST", "HEAD"},
        "/v1/messages/count_tokens": {"POST"}, "/v1/responses": {"POST"},
        "/v1/chat/completions": {"POST"},
    }

    async def inference(scope, receive, send):
        if scope["type"] == "lifespan":
            await app(scope, receive, send)
        elif scope["type"] == "http" and scope["path"] == "/_limix/ready" and scope["method"] == "GET":
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await send({"type": "http.response.body", "body": config["revision"].encode()})
        elif scope["type"] == "http" and scope["method"] in routes.get(scope["path"], ()):
            await app(scope, receive, send)
        elif scope["type"] == "websocket":
            await send({"type": "websocket.close", "code": 1008})
        else:
            await send({"type": "http.response.start", "status": 404, "headers": []})
            await send({"type": "http.response.body", "body": b""})

    uvicorn.run(inference, host="127.0.0.1", port=18882, proxy_headers=False,
                access_log=False, ws="none", timeout_graceful_shutdown=30)


def supervise(directory):
    path = directory / "gateway.json"
    child = None
    previous = None
    while True:
        try:
            data = path.read_bytes()
        except (FileNotFoundError, PermissionError):
            data = None
        if data != previous and child and child.poll() is None:
            child.send_signal(signal.SIGTERM)
            child.wait()
        if data and (child is None or child.poll() is not None):
            child = subprocess.Popen([sys.executable, "-I", __file__, "--serve", str(path)],
                                     cwd=directory)
        previous = data
        time.sleep(3)


if __name__ == "__main__":
    os.umask(0o077)
    if sys.argv[1] == "--serve":
        serve(json.loads(Path(sys.argv[2]).read_text()))
    else:
        supervise(Path(sys.argv[1]))
