#!/usr/bin/env python3
"""Run inside one Limix application's network namespace, using host credentials."""
import argparse
import os
from pathlib import Path
import ipaddress
import socketserver
import subprocess
import threading

class Server(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = True

parser = argparse.ArgumentParser()
parser.add_argument("--pve", type=ipaddress.IPv4Address, required=True)
parser.add_argument("--identity", type=Path, required=True)
parser.add_argument("--known-hosts", type=Path, required=True)
args = parser.parse_args()
if not args.pve.is_private or args.pve.is_loopback or args.pve.is_link_local:
    parser.error("Use the existing private Proxmox address")
for file in (args.identity, args.known_hosts):
    if not file.is_absolute() or not file.is_file() or file.is_symlink():
        parser.error("Use an absolute, regular credential or host-key file")
if args.identity.stat().st_mode & 0o077:
    parser.error("The relay SSH identity must not be group- or world-readable")

limit = threading.BoundedSemaphore(4)

class Relay(socketserver.BaseRequestHandler):
    def handle(self):
        if not limit.acquire(blocking=False):
            return
        self.request.settimeout(65)
        try:
            cmd = ["/usr/bin/ssh", "-F", "/dev/null", "-T", "-i", str(args.identity),
                   "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes",
                   "-o", "StrictHostKeyChecking=yes", "-o", "GlobalKnownHostsFile=/dev/null",
                   "-o", f"UserKnownHostsFile={args.known_hosts}", "-o", "ConnectTimeout=5",
                   "-o", "ServerAliveInterval=8", "-o", "ServerAliveCountMax=2",
                   "root@" + str(args.pve), self.server.operation]
            with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, bufsize=0) as child:
                def upload():
                    try:
                        while data := self.request.recv(65536):
                            pending = memoryview(data)
                            while pending:
                                pending = pending[os.write(child.stdin.fileno(), pending):]
                    except (OSError, ValueError):
                        pass
                    finally:
                        try:
                            child.stdin.close()
                        except OSError:
                            pass
                threading.Thread(target=upload, daemon=True).start()
                deadline = threading.Timer(72, lambda: child.kill() if child.poll() is None else None)
                deadline.start()
                try:
                    while data := child.stdout.read(65536):
                        self.request.sendall(data)
                except OSError:
                    pass
                finally:
                    deadline.cancel()
                    if child.poll() is None:
                        child.kill()
        finally:
            limit.release()

with Server(("127.0.0.1", 18084), Relay) as stt, Server(("127.0.0.1", 18082), Relay) as tts:
    stt.operation, tts.operation = "stt", "tts"
    threading.Thread(target=stt.serve_forever, daemon=True).start()
    tts.serve_forever()
