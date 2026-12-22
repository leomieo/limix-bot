#!/usr/bin/env python3
"""Forced-command entry point on Proxmox; no shell access to the caller."""
import os
import sys

PORTS = {"stt": 18084, "tts": 18082}
GUEST_RELAY = """
import os, socket, sys, threading
with socket.create_connection(('127.0.0.1', int(sys.argv[1])), timeout=5) as connection:
    connection.settimeout(65)
    def upload():
        try:
            while chunk := os.read(0, 65536):
                connection.sendall(chunk)
        except OSError:
            pass
    threading.Thread(target=upload, daemon=True).start()
    while chunk := connection.recv(65536):
        pending = memoryview(chunk)
        while pending:
            pending = pending[os.write(1, pending):]
"""
mode = os.environ.get("SSH_ORIGINAL_COMMAND", "")
if mode not in PORTS:
    sys.exit("Unsupported voice relay operation")
os.execv("/usr/sbin/pct", [
    "/usr/sbin/pct", "exec", "100", "--", "/usr/bin/python3", "-I", "-c", GUEST_RELAY, str(PORTS[mode]),
])
