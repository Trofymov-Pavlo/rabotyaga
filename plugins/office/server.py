#!/usr/bin/env python3
"""The office website: serves web/ and streams the events that hooks/record.py writes.

    python3 server.py [--open] [--port 4777]     run in this terminal
    python3 server.py --demo                     open the simulated team
    python3 server.py --background --open        start once, detached, and open the browser

It listens on 127.0.0.1 only. GET /events is a server-sent event stream: one `backlog` message with
the last 24 hours, then one message per batch of new events. A `projects` message (names only) comes
before the backlog, and again when a project of the Claude Code transcripts appears or disappears.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import mimetypes
import os
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"
RECORD = WEB.parent / "hooks/record.py"
OFFICE_DIR = Path(os.environ.get("OFFICE_DIR") or Path.home() / ".claude/office")
LOG = OFFICE_DIR / "events.jsonl"
DAY_MS = 24 * 3600 * 1000
APP = "claude-office"
HOME = Path.home()
TRANSCRIPTS = Path(os.environ.get("CLAUDE_CONFIG_DIR") or HOME / ".claude") / "projects"
TEMP_ROOTS = ["/tmp", "/private/tmp", "/var/folders", "/private/var/folders", tempfile.gettempdir()]
SCAN_SECONDS = 30
HEAD_LINES = 60
HEAD_BYTES = 4_000_000  # a transcript line can be huge


def ui_id() -> str:
    """Changes with the folder and the code, so that a stale server is never taken for this one."""
    digest = hashlib.sha256(os.fsencode(WEB))
    web = sorted(f for f in WEB.iterdir() if f.suffix in (".html", ".js", ".css") and f.is_file())
    for file in [Path(__file__).resolve(), RECORD, *web]:
        content = file.read_bytes()
        digest.update(f"\0{file.name}\0{len(content)}\0".encode() + content)
    return digest.hexdigest()


# Distinguish the checkout from a running marketplace copy without exposing local paths.
UI_ID = ui_id()

# The same naming rule as the hook, so a room and its events carry one name.
_spec = importlib.util.spec_from_file_location("office_record", RECORD)
_record = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_record)
project_name = _record.project_name


def parse(chunk: bytes) -> list[dict]:
    events = []
    for line in chunk.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict):
            events.append(event)
    return events


class Tail:
    """Reads the complete lines added to the log since the last call; survives rotation."""

    def __init__(self) -> None:
        self.inode = None
        self.offset = 0

    def read(self) -> list[dict]:
        try:
            with open(LOG, "rb") as log:
                stat = os.fstat(log.fileno())
                if stat.st_ino != self.inode or stat.st_size < self.offset:
                    self.inode, self.offset = stat.st_ino, 0
                log.seek(self.offset)
                chunk = log.read()
        except FileNotFoundError:
            return []
        end = chunk.rfind(b"\n") + 1
        self.offset += end
        return parse(chunk[:end])


def backlog(tail: Tail) -> list[dict]:
    try:
        old = parse((OFFICE_DIR / "events.old.jsonl").read_bytes())
    except FileNotFoundError:
        old = []
    since = time.time() * 1000 - DAY_MS
    return [e for e in old + tail.read() if e.get("t", 0) >= since]


def transcript_cwd(transcript: Path) -> str | None:
    """The first `cwd` near the top of a transcript; nothing else of it is kept."""
    try:
        with open(transcript, "rb") as lines:
            budget = HEAD_BYTES
            for _ in range(HEAD_LINES):
                line = lines.readline(budget)
                if not line:
                    break
                budget -= len(line)
                try:
                    cwd = json.loads(line).get("cwd")
                except (ValueError, AttributeError, RecursionError):
                    cwd = None
                if isinstance(cwd, str) and os.path.isabs(cwd):
                    return cwd
                if budget <= 0:
                    break
    except OSError:
        pass
    return None


def room_name(cwd: str) -> str | None:
    """The project of a working folder, or None when it does not deserve a room."""
    cwd = cwd.partition("/.claude/worktrees/")[0] or "/"  # the worktree may be deleted already
    folder = Path(cwd).resolve()
    home = HOME.resolve()
    skipped = [Path(root).resolve() for root in [*TEMP_ROOTS, home / ".claude", home / "Library"]]
    if not folder.is_dir() or folder == home or folder in home.parents:
        return None
    if any(root == folder or root in folder.parents for root in skipped):
        return None
    return project_name(cwd)


def discover() -> list[dict]:
    """Every project that has a transcript, most recently used first."""
    found: dict[str, int] = {}
    try:
        folders = list(TRANSCRIPTS.iterdir())
    except OSError:
        return []
    for folder in folders:
        try:
            files = []
            for file in folder.glob("*.jsonl"):
                try:
                    files.append((file.stat().st_mtime, file))
                except OSError:
                    continue
            files.sort(reverse=True)
            cwd = next(filter(None, (transcript_cwd(file) for _, file in files)), None)
            name = room_name(cwd) if cwd else None
            if name:
                name.encode("utf-8")  # a name that cannot be sent would cut the stream
                found[name] = max(found.get(name, 0), int(files[0][0] * 1000))
        except Exception:  # noqa: BLE001 - one bad folder must not take the others down
            continue
    return [{"name": n, "last": t} for n, t in sorted(found.items(), key=lambda p: -p[1])]


_scan_lock = threading.Lock()
_scan: tuple[float, list[dict]] | None = None


def projects() -> list[dict]:
    """discover(), shared between the connections and run at most every SCAN_SECONDS."""
    global _scan
    with _scan_lock:
        if _scan is None or time.monotonic() - _scan[0] >= SCAN_SECONDS:
            found = discover()
            _scan = (time.monotonic(), found)
        return _scan[1]


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        # A foreign page can point its own domain at 127.0.0.1 (DNS rebinding): check the name.
        if (self.headers.get("Host") or "").rsplit(":", 1)[0] not in ("127.0.0.1", "localhost"):
            self.send_error(403)
            return
        path = self.path.partition("?")[0]
        if path == "/events":
            self.stream()
        elif path == "/health":
            self.reply(APP.encode(), "text/plain")
        else:
            file = (WEB / (path.lstrip("/") or "index.html")).resolve()
            if WEB in file.parents and file.is_file():
                kind = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
                self.reply(file.read_bytes(), kind)
            else:
                self.send_error(404)

    def reply(self, body: bytes, kind: str) -> None:
        self.send_response(200)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Office-UI", UI_ID)
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def stream(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        tail = Tail()
        try:
            rooms = projects()
            self.message(rooms, "projects")
            names = {room["name"] for room in rooms}
            self.message(backlog(tail), "backlog")
            quiet = 0
            while True:
                time.sleep(0.25)
                rooms = projects()
                if names != {room["name"] for room in rooms}:
                    names = {room["name"] for room in rooms}
                    self.message(rooms, "projects")
                events = tail.read()
                quiet += 1
                if events:
                    self.message(events, "message")
                    quiet = 0
                elif quiet >= 60:  # notices a closed tab
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    quiet = 0
        except (BrokenPipeError, ConnectionResetError):
            pass

    def message(self, events: list[dict], name: str) -> None:
        data = json.dumps(events, ensure_ascii=False)
        self.wfile.write(f"event: {name}\ndata: {data}\n\n".encode("utf-8"))
        self.wfile.flush()

    def log_message(self, *_: object) -> None:
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True


def running(port: int) -> bool | None:
    """True for this UI, False for a free port, None for another server."""
    conn = HTTPConnection("127.0.0.1", port, timeout=1)
    try:
        conn.request("GET", "/health")
        response = conn.getresponse()
        if response.getheader("X-Office-UI") == UI_ID and response.read(64) == APP.encode():
            return True
    except ConnectionRefusedError:
        return False
    except (OSError, HTTPException):
        pass
    finally:
        conn.close()
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="3D office for Claude Code agents")
    parser.add_argument("--port", type=int, default=4777)
    parser.add_argument("--open", action="store_true", help="open the browser")
    parser.add_argument("--demo", action="store_true", help="open a simulated team in the browser")
    parser.add_argument("--background", action="store_true", help="start detached")
    args = parser.parse_args()
    for port in range(args.port, min(65536, args.port + 10)):
        active = running(port)
        if active is not None:
            break
    else:
        parser.error("no available office port, specify another --port")
    if port != args.port:
        print(f"port {args.port} serves another instance, using {port}")
    args.port = port
    url = f"http://localhost:{args.port}" + ("/?demo" if args.demo else "")

    if active:
        print(f"already running: {url}")
    elif args.background:
        OFFICE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        with open(OFFICE_DIR / "server.log", "ab") as log:
            child = subprocess.Popen(
                [sys.executable, str(Path(__file__).resolve()), "--port", str(args.port)],
                stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True,
            )
        for _ in range(50):
            if running(args.port):
                break
            time.sleep(0.1)
        else:
            print(f"did not start, see {OFFICE_DIR / 'server.log'}", file=sys.stderr)
            return 1
        print(f"started: {url} (pid {child.pid})")
    else:
        server = Server(("127.0.0.1", args.port), Handler)
        print(f"office: {url}  (Ctrl+C to stop)", flush=True)
        if args.open or args.demo:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        return 0
    if args.open or args.demo:
        webbrowser.open(url)
    return 0


if __name__ == "__main__":
    sys.exit(main())
