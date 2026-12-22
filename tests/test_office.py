"""Tests of the office plugin: the recorder hook and the log reader of the server."""

from __future__ import annotations

import importlib.util
import json
import os
import stat
import subprocess
import sys
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

OFFICE = Path(__file__).resolve().parents[1] / "plugins/office"


class OfficeCase(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.log = self.root / "office/events.jsonl"

    def record(self, payload: dict | str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, str(OFFICE / "hooks/record.py")],
            input=payload if isinstance(payload, str) else json.dumps(payload),
            env={**os.environ, "OFFICE_DIR": str(self.root / "office")},
            capture_output=True, text=True, timeout=30,
        )

    def last(self) -> dict:
        return json.loads(self.log.read_text(encoding="utf-8").splitlines()[-1])

    def server(self):
        env = patch.dict(os.environ, {
            "OFFICE_DIR": str(self.root / "office"), "CLAUDE_CONFIG_DIR": str(self.root / "claude"),
        })
        env.start()
        self.addCleanup(env.stop)
        spec = importlib.util.spec_from_file_location("office_server", OFFICE / "server.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module


class Recorder(OfficeCase):
    def test_command_and_content_are_never_stored(self) -> None:
        for tool, args in [
            ("Bash", {"command": "curl -H 'Authorization: s3cret'", "description": "Call the API"}),
            ("Bash", {"command": "export KEY=s3cret"}),
            ("Write", {"file_path": "/x/a.ts", "content": "s3cret"}),
        ]:
            self.record({"hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": args, "cwd": "/"})
        text = self.log.read_text(encoding="utf-8")
        self.assertNotIn("s3cret", text)
        self.assertIn("Call the API", text)
        self.assertEqual(self.last()["label"], "a.ts")

    def test_log_is_private(self) -> None:
        self.record({"hook_event_name": "Stop", "cwd": "/"})
        self.assertEqual(stat.S_IMODE(self.log.stat().st_mode), 0o600)

    def test_agent_call_links_to_its_child(self) -> None:
        self.record({
            "hook_event_name": "PostToolUse", "tool_name": "Agent", "cwd": "/", "tool_use_id": "u1",
            "tool_input": {"subagent_type": "team:scout", "description": "Find it", "prompt": "long"},
            "tool_response": {"agentId": "abc"},
        })
        self.assertEqual(
            {k: self.last()[k] for k in ("spawn", "child", "label", "use")},
            {"spawn": "team:scout", "child": "abc", "label": "Find it", "use": "u1"},
        )

    def test_worktree_and_subfolder_belong_to_the_repository(self) -> None:
        (self.root / "shop/.git").mkdir(parents=True)
        (self.root / "shop/src").mkdir()
        tree = self.root / "elsewhere/feat-x"
        tree.mkdir(parents=True)
        (tree / ".git").write_text(f"gitdir: {self.root}/shop/.git/worktrees/feat-x\n")
        for cwd in (self.root / "shop/src", tree):
            self.record({"hook_event_name": "Stop", "cwd": str(cwd)})
            self.assertEqual(self.last()["project"], "shop")

    def test_agent_notification_is_not_a_task(self) -> None:
        for prompt, label in [("<task-notification> <task-id>x", None), ("Fix the cart", "Fix the cart")]:
            self.record({"hook_event_name": "UserPromptSubmit", "prompt": prompt, "cwd": "/"})
            self.assertEqual(self.last().get("label"), label)

    def test_bad_input_is_silent(self) -> None:
        done = self.record("not json")
        self.assertEqual((done.returncode, done.stdout, done.stderr), (0, "", ""))


class Launch(OfficeCase):
    def test_existing_old_office_does_not_shadow_checkout(self):
        server = self.server()
        with patch.object(server, "running", side_effect=[None, True]), patch.object(server.webbrowser, "open") as opened:
            with patch.object(sys, "argv", ["server.py", "--demo"]), patch("builtins.print"):
                self.assertEqual(server.main(), 0)
            opened.assert_called_once_with("http://localhost:4778/?demo")

    def test_legacy_health_reply_is_a_different_instance(self):
        server = self.server()
        with patch.object(server, "HTTPConnection") as client:
            response = client.return_value.getresponse.return_value
            response.read.return_value = b"claude-office"
            response.getheader.return_value = None
            self.assertIsNone(server.running(4777))
            response.getheader.return_value = server.UI_ID
            self.assertTrue(server.running(4777))

    def test_demo_opens_the_simulation_on_the_requested_port(self):
        server = self.server()
        with patch.object(server, "running", return_value=True), patch.object(server.webbrowser, "open") as opened:
            with patch.object(sys, "argv", ["server.py", "--port", "4780", "--demo"]), patch("builtins.print"):
                self.assertEqual(server.main(), 0)
            opened.assert_called_once_with("http://localhost:4780/?demo")

    def test_regular_open_keeps_live_sessions(self):
        server = self.server()
        with patch.object(server, "running", return_value=True), patch.object(server.webbrowser, "open") as opened:
            with patch.object(sys, "argv", ["server.py", "--open"]), patch("builtins.print"):
                self.assertEqual(server.main(), 0)
            opened.assert_called_once_with("http://localhost:4777")


class LogReader(OfficeCase):
    def test_tail_waits_for_the_whole_line_and_survives_rotation(self) -> None:
        server = self.server()
        self.log.parent.mkdir()
        self.log.write_bytes(b'{"t":1}\n{"t":')
        tail = server.Tail()
        self.assertEqual(tail.read(), [{"t": 1}])
        with open(self.log, "ab") as log:
            log.write(b"2}\n")
        self.assertEqual(tail.read(), [{"t": 2}])
        self.log.rename(self.log.with_name("events.old.jsonl"))
        self.log.write_bytes(b'{"t":3}\n')
        self.assertEqual(tail.read(), [{"t": 3}])

    def test_no_log_yet(self) -> None:
        self.assertEqual(self.server().Tail().read(), [])


class Projects(OfficeCase):
    def setUp(self) -> None:
        super().setUp()
        self.office = self.server()
        # The test folder is itself temporary: exclude stand-ins inside it instead.
        for name, value in [("HOME", self.root / "home"), ("TEMP_ROOTS", [str(self.root / "temp")])]:
            patcher = patch.object(self.office, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def folder(self, path: str) -> Path:
        (self.root / path).mkdir(parents=True, exist_ok=True)
        return self.root / path

    def transcript(self, key: str, *lines: object, mtime: int = 1000, name: str = "a") -> Path:
        file = self.folder(f"claude/projects/{key}") / f"{name}.jsonl"
        file.write_text("".join(
            (line if isinstance(line, str) else json.dumps({"cwd": str(line)})) + "\n" for line in lines
        ), encoding="utf-8")
        os.utime(file, (mtime, mtime))
        return file

    def names(self) -> list[str]:
        return [p["name"] for p in self.office.discover()]

    def test_subfolder_and_deleted_worktree_belong_to_the_repository(self) -> None:
        self.folder("home/shop/.git")
        self.transcript("a", self.folder("home/shop/src"), mtime=2000)
        self.transcript("b", self.root / "home/shop/.claude/worktrees/gone/src", mtime=3000)
        self.assertEqual(self.office.discover(), [{"name": "shop", "last": 3_000_000}])

    def test_temporary_private_and_missing_folders_are_skipped(self) -> None:
        for key, path in enumerate(["home", "temp/x", "home/.claude/x", "home/Library/x"]):
            self.transcript(str(key), self.folder(path))
        self.transcript("parent", self.root)
        self.transcript("root", Path("/"))
        self.transcript("missing", self.root / "home/missing")
        (self.root / "home/link").symlink_to(self.root / "temp/x")
        self.transcript("link", self.root / "home/link")
        self.assertEqual(self.names(), [])

    def test_broken_lines_and_files_are_tolerated(self) -> None:
        self.transcript(
            "a", "not json", "[1]", '{"cwd": 5}', '{"cwd": "relative"}', "x" * 100_000,
            self.folder("home/shop"),
        )
        self.transcript("b", '{"cwd": "/\\u0000"}')
        self.folder("claude/projects/c/d.jsonl")
        (self.root / "claude/projects/stray").write_text("")
        self.assertEqual(self.names(), ["shop"])

    def test_newest_transcript_with_a_cwd_names_the_folder(self) -> None:
        self.transcript("a", self.folder("home/old"), mtime=1000, name="old")
        self.transcript("a", self.folder("home/new"), mtime=2000, name="new")
        self.transcript("a", '{"type": "summary"}', mtime=3000, name="empty")
        self.assertEqual(self.office.discover(), [{"name": "new", "last": 3_000_000}])

    def test_most_recent_first_and_only_the_name_is_sent(self) -> None:
        for key, mtime in [("one", 1000), ("three", 3000), ("two", 2000)]:
            self.transcript(key, self.folder(f"home/{key}"), mtime=mtime)
        self.assertEqual(self.names(), ["three", "two", "one"])
        self.assertEqual(set(self.office.discover()[0]), {"name", "last"})

    def test_scan_is_shared_until_it_expires(self) -> None:
        self.assertEqual(self.office.projects(), [])
        self.transcript("a", self.folder("home/shop"))
        self.assertEqual(self.office.projects(), [])
        with patch.object(self.office, "SCAN_SECONDS", 0):
            self.assertEqual([p["name"] for p in self.office.projects()], ["shop"])

    def test_stream_sends_projects_then_backlog_then_changes(self) -> None:
        self.transcript("a", self.folder("home/shop"))
        patcher = patch.object(self.office, "SCAN_SECONDS", 0)
        patcher.start()
        self.addCleanup(patcher.stop)
        server = self.office.Server(("127.0.0.1", 0), self.office.Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        conn = HTTPConnection("127.0.0.1", server.server_port, timeout=10)
        self.addCleanup(conn.close)
        conn.request("GET", "/events")
        response = conn.getresponse()
        self.addCleanup(response.close)

        def message() -> tuple[str, list]:
            event, data, _ = (response.readline().decode() for _ in range(3))
            return event.split()[1], json.loads(data.partition(" ")[2])

        self.assertEqual(message(), ("projects", [{"name": "shop", "last": 1_000_000}]))
        self.assertEqual(message(), ("backlog", []))
        self.transcript("b", self.folder("home/blog"), mtime=2000)
        event, rooms = message()
        self.assertEqual((event, [r["name"] for r in rooms]), ("projects", ["blog", "shop"]))


if __name__ == "__main__":
    unittest.main()
