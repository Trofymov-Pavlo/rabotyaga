#!/usr/bin/env python3
"""PreToolUse (Bash) : refuse `git commit`, `git merge` et `git push` sur main, master et develop.

Exceptions :
- le tout premier commit du dépôt (aucun commit encore) ;
- le commit qui conclut une fusion en cours (MERGE_HEAD présent) ;
- une commande préfixée par `DEV_MERGE=1` : la fusion et le push faits par le skill merge.

Un dépôt qui commite directement sur sa branche principale s'en exclut avec
`git config dev.branch-guard false`. Code de sortie 2 : le message revient à Claude.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys

PROTECTED = {"main", "master", "develop"}
CREATE = {"switch": ("-c", "-C", "--create", "--force-create"), "checkout": ("-b", "-B")}


def git(directory: str, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", "-C", directory, *args], capture_output=True, text=True, timeout=5
    )


def switched_to(verb: str, args: list[str]) -> str | None:
    """La branche atteinte par `git switch|checkout`, None si on ne peut pas le dire."""
    for i, arg in enumerate(args):
        if arg in CREATE[verb]:
            return args[i + 1].strip("'\"") if i + 1 < len(args) else None
    names = [a for a in args if not a.startswith("-")]
    if names and "--detach" not in args and "-d" not in args:
        return names[0].strip("'\"")
    return None


def pushed_refs(args: list[str]) -> list[str]:
    """Les branches distantes visées par un refspec explicite (`HEAD:main`, `feat:develop`)."""
    return [a.rsplit(":", 1)[1].removeprefix("refs/heads/") for a in args if ":" in a]


def refusal(directory: str, verb: str, args: list[str], switched: str | None) -> str | None:
    if git(directory, "config", "--get", "dev.branch-guard").stdout.strip() == "false":
        return None
    branch = switched or git(directory, "branch", "--show-current").stdout.strip()
    if verb == "commit":
        if not git(directory, "rev-list", "-n", "1", "--all").stdout.strip():
            return None  # premier commit du dépôt
        if git(directory, "rev-parse", "-q", "--verify", "MERGE_HEAD").returncode == 0:
            return None  # conclusion d'une fusion
        return branch if branch in PROTECTED else None
    if verb == "push":
        targets = [r for r in pushed_refs(args) if r in PROTECTED]
        if targets:
            return targets[0]
    return branch if branch in PROTECTED else None


def main() -> None:
    data = json.load(sys.stdin)
    cmd = data.get("tool_input", {}).get("command", "")
    cwd = data.get("cwd") or "."
    allowed = re.search(r"(^|\s)DEV_MERGE=1\s", cmd) is not None
    branches: dict[str, str | None] = {}

    # Chaque sous-commande (séparée par ; && || | ou un saut de ligne) est lue dans l'ordre :
    # `cd` change de dossier, `git switch|checkout` change de branche, et seul un `git` en tête
    # de sous-commande compte (le texte « git commit » dans un echo ou un message ne compte pas).
    for part in re.split(r"&&|\|\||[;|\n]", cmd):
        part = part.strip().lstrip("(").strip()
        part = re.sub(r"^(?:\w+=\S*\s+)+", "", part)  # variables d'environnement en tête
        m = re.match(r"cd\s+(\S+)", part)
        if m:
            cwd = os.path.join(cwd, os.path.expanduser(m.group(1).strip("'\"")))
            continue
        m = re.match(r"git((?:\s+-[cC]\s+\S+)*)\s+(commit|merge|push|switch|checkout)\b(.*)", part)
        if not m:
            continue
        extra = re.findall(r"-C\s+(\S+)", m.group(1))
        where = os.path.realpath(os.path.join(cwd, *(p.strip("'\"") for p in extra)))
        verb, args = m.group(2), m.group(3).split()
        if verb in CREATE:
            branches[where] = switched_to(verb, args)
            continue
        if verb in ("merge", "push") and (allowed or "--abort" in args):
            continue
        try:
            branch = refusal(where, verb, args, branches.get(where))
        except (OSError, subprocess.SubprocessError):
            continue
        if branch:
            print(
                f"`git {verb}` refusé sur {branch} : crée d'abord une branche "
                "(git switch -c <nom>). La fusion du skill merge passe avec DEV_MERGE=1.",
                file=sys.stderr,
            )
            sys.exit(2)


main()
