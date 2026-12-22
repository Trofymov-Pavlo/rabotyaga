#!/usr/bin/env python3
"""Records one line per Claude Code event for the 3D office.

Appends to ~/.claude/office/events.jsonl (or $OFFICE_DIR), readable by the user only. It stores
short labels, never file contents, shell commands or tool results: a command can hold a secret, its
description does not. A failure here must never disturb the session, so every error is swallowed.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

OFFICE_DIR = Path(os.environ.get("OFFICE_DIR") or Path.home() / ".claude/office")
MAX_BYTES = 5_000_000  # then events.jsonl becomes events.old.jsonl


def short(text: object, limit: int = 140) -> str:
    line = " ".join(str(text or "").split())
    return line if len(line) <= limit else line[: limit - 1] + "…"


def project_name(cwd: str) -> str:
    """The repository name; a git worktree counts as its main repository."""
    path = Path(cwd)
    for folder in [path, *path.parents]:
        dot_git = folder / ".git"
        if dot_git.is_dir():
            return folder.name
        if dot_git.is_file():  # worktree: "gitdir: /repo/.git/worktrees/name"
            target = dot_git.read_text(encoding="utf-8").partition("gitdir:")[2].strip()
            repo = target.partition("/.git/")[0]
            return Path(repo).name if "/.git/" in target else folder.name
    return path.name or "/"


def tool_label(tool: str, args: dict) -> str:
    if tool in ("Agent", "Task"):
        return short(args.get("description") or args.get("subagent_type"))
    for key in ("file_path", "notebook_path"):
        if args.get(key):
            return Path(str(args[key])).name
    if tool == "WebFetch":
        return urlsplit(str(args.get("url", ""))).hostname or ""
    if tool == "Skill":
        return short(args.get("skill"))
    return short(args.get("description") if tool == "Bash" else args.get("pattern") or args.get("query"))


def compact(data: dict) -> dict:
    event = data.get("hook_event_name", "")
    args = data.get("tool_input") if isinstance(data.get("tool_input"), dict) else {}
    tool = data.get("tool_name", "")
    cwd = data.get("cwd") or "/"
    line = {
        "t": int(time.time() * 1000),
        "ev": event,
        "sid": data.get("session_id", ""),
        "project": project_name(cwd),
        "agent": data.get("agent_id", ""),
        "type": data.get("agent_type", ""),
        "model": data.get("model", ""),
    }
    if tool:
        line.update(tool=tool, label=tool_label(tool, args), use=data.get("tool_use_id", ""))
    if tool in ("Agent", "Task"):
        line["spawn"] = args.get("subagent_type") or "general-purpose"
        response = data.get("tool_response")
        if isinstance(response, dict):
            line["child"] = response.get("agentId") or ""
    if event == "UserPromptSubmit":
        prompt = str(data.get("prompt") or "").lstrip()
        # Claude Code also submits "a background agent has finished": that is not a new task.
        line["label"] = "" if prompt.startswith("<task-notification>") else short(prompt)
    if event in ("Stop", "SubagentStop"):
        line["label"] = short(data.get("last_assistant_message"))
    return {k: v for k, v in line.items() if v != ""}


def main() -> None:
    record = json.dumps(compact(json.load(sys.stdin)), ensure_ascii=False) + "\n"
    OFFICE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    log = OFFICE_DIR / "events.jsonl"
    if log.exists() and log.stat().st_size > MAX_BYTES:
        log.replace(OFFICE_DIR / "events.old.jsonl")
    fd = os.open(log, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    try:
        os.write(fd, record.encode("utf-8"))  # one write: parallel agents do not mix lines
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001 - see the module docstring
        pass
