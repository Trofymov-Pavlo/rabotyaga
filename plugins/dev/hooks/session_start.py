#!/usr/bin/env python3
"""SessionStart : remet le point de reprise du dépôt dans la conversation.

Affiche la branche, les fichiers non commités et le fichier de reprise s'il existe
(`REPRISE.md` puis `qg/REPRISE.md`, à la racine du dépôt). Sortie limitée à 40 lignes pour ne
pas manger de tokens. Hors d'un dépôt git et sans fichier de reprise : rien.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

MAX_LINES = 40
MAX_CHANGES = 8
RESUME_FILES = ("REPRISE.md", "qg/REPRISE.md")


def git(directory: str, *args: str) -> str:
    try:
        done = subprocess.run(
            ["git", "-C", directory, *args], capture_output=True, text=True, timeout=5
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.rstrip() if done.returncode == 0 else ""


def main() -> None:
    try:
        cwd = json.load(sys.stdin).get("cwd") or "."
    except ValueError:
        cwd = "."
    root = git(cwd, "rev-parse", "--show-toplevel")
    if not root:
        return
    lines: list[str] = []
    branch = git(root, "branch", "--show-current") or "(HEAD détachée)"
    changes = [line for line in git(root, "status", "--porcelain").splitlines() if line]
    state = f"{len(changes)} fichier(s) non commité(s)" if changes else "arbre propre"
    lines.append(f"Branche {branch}, {state}.")
    lines += [f"  {c}" for c in changes[:MAX_CHANGES]]
    if len(changes) > MAX_CHANGES:
        lines.append(f"  … et {len(changes) - MAX_CHANGES} autre(s)")

    for name in RESUME_FILES:
        path = Path(root, name)
        if path.is_file():
            lines.append(f"--- {name} ---")
            lines += path.read_text(encoding="utf-8", errors="replace").splitlines()
            break

    if len(lines) > MAX_LINES:
        lines = lines[: MAX_LINES - 1] + ["… (coupé à 40 lignes)"]
    print("\n".join(lines))


main()
