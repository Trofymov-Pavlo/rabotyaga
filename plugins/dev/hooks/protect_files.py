#!/usr/bin/env python3
"""PreToolUse (Edit/Write/NotebookEdit) : refuse de toucher aux fichiers qu'on ne modifie pas à la main.

Par défaut : les secrets (`.env*`, sauf `.example` et `.sample`), les fichiers de verrou, et les
migrations Prisma déjà écrites (`prisma/migrations/*/migration.sql` existant ; en créer une
nouvelle reste permis).

Un dépôt ajuste la liste dans `.claude/protected-files` : un motif glob par ligne, relatif à la
racine du dépôt ; `!motif` autorise ce qui serait refusé ; `#` commente.
"""

from __future__ import annotations

import fnmatch
import json
import os
import re
import subprocess
import sys
from pathlib import Path

LOCKFILES = {
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lockb",
    "uv.lock",
    "poetry.lock",
    "Cargo.lock",
}
OVERRIDE_FILE = ".claude/protected-files"


def repo_root(path: Path) -> Path | None:
    folder = path.parent
    while not folder.exists() and folder != folder.parent:
        folder = folder.parent
    top = subprocess.run(
        ["git", "-C", str(folder), "rev-parse", "--show-toplevel"],
        capture_output=True,
        text=True,
        timeout=5,
    ).stdout.strip()
    return Path(top) if top else None


def overrides(root: Path | None) -> tuple[list[str], list[str]]:
    """(motifs refusés, motifs autorisés) du fichier du dépôt."""
    denied: list[str] = []
    allowed: list[str] = []
    if root is None:
        return denied, allowed
    try:
        lines = (root / OVERRIDE_FILE).read_text(encoding="utf-8").splitlines()
    except OSError:
        return denied, allowed
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        (allowed if line.startswith("!") else denied).append(line.lstrip("!"))
    return denied, allowed


def default_reason(path: Path) -> str | None:
    name = path.name
    if re.fullmatch(r"\.env(\..*)?", name) and not name.endswith((".example", ".sample")):
        return "fichier de secrets"
    if name in LOCKFILES:
        return "fichier de verrou : passe par le gestionnaire de paquets"
    parts = path.parts
    if (
        name == "migration.sql"
        and len(parts) >= 3
        and parts[-3] == "migrations"
        and "prisma" in parts
        and path.exists()
    ):
        return "migration Prisma déjà écrite : crée-en une nouvelle"
    return None


def main() -> None:
    raw = json.load(sys.stdin).get("tool_input", {})
    file_path = raw.get("file_path") or raw.get("notebook_path") or ""
    if not file_path:
        return
    path = Path(file_path)
    root = repo_root(path)
    relative = os.path.relpath(path, root) if root else path.name
    denied, allowed = overrides(root)

    def matches(patterns: list[str]) -> bool:
        return any(fnmatch.fnmatch(relative, p) or fnmatch.fnmatch(path.name, p) for p in patterns)

    if matches(allowed):
        return
    reason = default_reason(path) or (f"protégé par {OVERRIDE_FILE}" if matches(denied) else None)
    if reason:
        print(f"Modification refusée ({reason}) : {file_path}", file=sys.stderr)
        sys.exit(2)


main()
