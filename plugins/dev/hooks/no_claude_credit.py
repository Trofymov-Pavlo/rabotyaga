#!/usr/bin/env python3
"""PreToolUse (Bash) : refuse un commit ou une PR qui crédite Claude.

Vise `git commit` (message en ligne ou fichier `-F`) et `gh pr create|edit`
(`--body` ou `--body-file`). Est refusé : une ligne `Co-Authored-By:` qui nomme Claude
ou Anthropic, et la mention « Generated with Claude Code ».
Code de sortie 2 : le message revient à Claude, qui recommence sans la ligne.
"""

from __future__ import annotations

import json
import os
import re
import shlex
import sys

CREDIT = re.compile(
    r"co-authored-by:[^\n]*(claude|anthropic)|generated with \[?claude code",
    re.IGNORECASE,
)
TARGET = re.compile(r"(^|[\s;&|(])(git(\s+-[cC]\s+\S+)*\s+commit|gh\s+pr\s+(create|edit))\b")
FILE_FLAGS = ("-F", "--file", "--body-file")


def attached_files(cmd: str, cwd: str) -> list[str]:
    """Le contenu des fichiers passés en -F, --file ou --body-file."""
    try:
        words = shlex.split(cmd, comments=False)
    except ValueError:
        words = cmd.split()
    texts = []
    for i, word in enumerate(words):
        path = None
        if word in FILE_FLAGS and i + 1 < len(words):
            path = words[i + 1]
        elif word.startswith(("--file=", "--body-file=")):
            path = word.split("=", 1)[1]
        if path and path != "-":
            try:
                texts.append(open(os.path.join(cwd, os.path.expanduser(path))).read())
            except OSError:
                pass
    return texts


def main() -> None:
    data = json.load(sys.stdin)
    cmd = data.get("tool_input", {}).get("command", "")
    if not TARGET.search(cmd):
        return
    cwd = data.get("cwd") or "."
    if any(CREDIT.search(text) for text in [cmd, *attached_files(cmd, cwd)]):
        print(
            "Refusé : Claude ne doit jamais apparaître dans un commit ou une PR. "
            "Retire la ligne Co-Authored-By de Claude et la mention « Generated with "
            "Claude Code », puis relance.",
            file=sys.stderr,
        )
        sys.exit(2)


main()
