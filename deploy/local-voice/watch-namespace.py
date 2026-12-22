#!/usr/bin/env python3
"""Keep the local voice bridge bound only to its assigned Limix workspace."""
import argparse
import json
from pathlib import Path
import re
import signal
import subprocess
import time

parser = argparse.ArgumentParser()
parser.add_argument("--workspace-id", required=True)
parser.add_argument("--pve", required=True)
parser.add_argument("--identity", type=Path, required=True)
parser.add_argument("--known-hosts", type=Path, required=True)
args = parser.parse_args()
if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", args.workspace_id):
    parser.error("A single workspace UUID is required")

project = "limix-home-" + args.workspace_id
target = project + "-home-1"
relay = Path(__file__).with_name("namespace-relay.py").resolve(strict=True)
running = True


def stop(_number, _frame):
    global running
    running = False


def current():
    try:
        result = subprocess.run(["/usr/bin/docker", "inspect", target], capture_output=True, text=True, timeout=5)
        if result.returncode:
            return None
        info = json.loads(result.stdout)[0]
        labels = info["Config"]["Labels"]
        state = info["State"]
        if labels.get("com.docker.compose.project") != project or labels.get("com.docker.compose.service") != "home":
            return None
        if not state["Running"] or state["Pid"] < 2:
            return None
        return info["Id"], state["Pid"]
    except (OSError, ValueError, KeyError, IndexError, subprocess.TimeoutExpired):
        return None


def close(child):
    if child is None or child.poll() is not None:
        return
    child.terminate()
    try:
        child.wait(5)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
child = None
previous = None
try:
    while running:
        selected = current()
        if selected != previous or (child is not None and child.poll() is not None):
            close(child)
            child = None
            if selected is not None:
                child = subprocess.Popen([
                    "/usr/bin/nsenter", "--target", str(selected[1]), "--net", "--",
                    "/usr/bin/python3", "-I", str(relay), "--pve", args.pve,
                    "--identity", str(args.identity), "--known-hosts", str(args.known_hosts),
                ])
            previous = selected
        time.sleep(3)
finally:
    close(child)
