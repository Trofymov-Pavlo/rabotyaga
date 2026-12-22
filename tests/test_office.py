"""Tests of the office plugin: the recorder hook and the log reader of the server."""

from __future__ import annotations

import importlib.util
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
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
        os.environ["OFFICE_DIR"] = str(self.root / "office")
        self.addCleanup(os.environ.pop, "OFFICE_DIR", None)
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


if __name__ == "__main__":
    unittest.main()
