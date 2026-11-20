#!/usr/bin/env python3
"""PostToolUse (Edit/Write) : lint du fichier juste modifié, pour voir l'erreur tout de suite.

ESLint avec cache pour .ts, .tsx, .js, .jsx, .mjs, .cjs (le `node_modules/.bin/eslint` le plus
proche en remontant) ; ruff pour .py (le `.venv/bin/ruff` le plus proche). Silencieux si tout va
bien ou si l'outil manque. Code de sortie 2 : le rapport revient à Claude.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ESLINT_SUFFIXES = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")
TIMEOUT = 55  # sous le délai de 60 s donné au hook


def find_upward(start: Path, relative: str) -> Path | None:
    for folder in [start, *start.parents]:
        if (folder / relative).exists():
            return folder / relative
    return None


def lint_command(path: Path) -> tuple[list[str], Path] | None:
    if path.suffix == ".py":
        ruff = find_upward(path.parent, ".venv/bin/ruff")
        if ruff:
            return ([str(ruff), "check", "--quiet", "--output-format", "concise", str(path)],
                    ruff.parents[2])
    if path.suffix in ESLINT_SUFFIXES:
        eslint = find_upward(path.parent, "node_modules/.bin/eslint")
        if eslint:
            project = eslint.parents[2]
            cache = str(project / "node_modules/.cache/eslint-dev-hook")
            return ([str(eslint), "--cache", "--cache-location", cache, str(path)], project)
    return None


def main() -> None:
    file_path = json.load(sys.stdin).get("tool_input", {}).get("file_path", "")
    if not file_path or "node_modules" in file_path or not os.path.isfile(file_path):
        return
    command = lint_command(Path(file_path))
    if not command:
        return
    argv, cwd = command
    try:
        done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired):
        return
    report = (done.stdout + done.stderr).strip()
    if done.returncode != 0 and report:
        print(f"Lint en échec après modification de {file_path} :\n\n{report}", file=sys.stderr)
        sys.exit(2)


main()
