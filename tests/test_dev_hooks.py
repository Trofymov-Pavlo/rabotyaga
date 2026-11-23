"""Tests des hooks du plugin dev, lancés comme Claude Code les lance : JSON sur stdin.

    python3 -m unittest discover tests
"""

from __future__ import annotations

import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HOOKS = Path(__file__).resolve().parents[1] / "plugins/dev/hooks"


def run_hook(name: str, payload: dict) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(HOOKS / name)],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        timeout=30,
    )


def git(repo: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True)


class RepoCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name).resolve()
        git(self.repo, "init", "-q", "-b", "develop")
        git(self.repo, "config", "user.email", "t@t")
        git(self.repo, "config", "user.name", "t")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def commit_one(self) -> None:
        (self.repo / "a.txt").write_text("a")
        git(self.repo, "add", ".")
        git(self.repo, "commit", "-q", "-m", "init")


class BranchGuard(RepoCase):
    def bash(self, command: str) -> int:
        return run_hook(
            "branch_guard.py", {"tool_input": {"command": command}, "cwd": str(self.repo)}
        ).returncode

    def test_first_commit_allowed(self) -> None:
        self.assertEqual(self.bash("git commit -m init"), 0)

    def test_commit_on_develop_refused(self) -> None:
        self.commit_one()
        self.assertEqual(self.bash("git add . && git commit -m x"), 2)

    def test_commit_on_feature_allowed(self) -> None:
        self.commit_one()
        git(self.repo, "switch", "-q", "-c", "feat/x")
        self.assertEqual(self.bash("git commit -m x"), 0)

    def test_switch_then_commit_allowed(self) -> None:
        self.commit_one()
        self.assertEqual(self.bash("git switch -c feat/y && git commit -m x"), 0)

    def test_text_in_echo_ignored(self) -> None:
        self.commit_one()
        self.assertEqual(self.bash('echo "git commit -m x"'), 0)

    def test_merge_and_push_on_develop_refused(self) -> None:
        self.commit_one()
        self.assertEqual(self.bash("git merge feat/x"), 2)
        self.assertEqual(self.bash("git push origin develop"), 2)

    def test_merge_skill_marker_allowed(self) -> None:
        self.commit_one()
        self.assertEqual(self.bash("DEV_MERGE=1 git merge --no-ff feat/x"), 0)
        self.assertEqual(self.bash("DEV_MERGE=1 git push"), 0)

    def test_push_refspec_to_main_refused(self) -> None:
        self.commit_one()
        git(self.repo, "switch", "-q", "-c", "feat/x")
        self.assertEqual(self.bash("git push origin HEAD:main"), 2)
        self.assertEqual(self.bash("git push -u origin feat/x"), 0)

    def test_commit_concluding_merge_allowed(self) -> None:
        self.commit_one()
        (self.repo / ".git/MERGE_HEAD").write_text(
            subprocess.run(
                ["git", "-C", str(self.repo), "rev-parse", "HEAD"],
                capture_output=True, text=True,
            ).stdout
        )
        self.assertEqual(self.bash("git commit --no-edit"), 0)

    def test_opt_out(self) -> None:
        self.commit_one()
        git(self.repo, "config", "dev.branch-guard", "false")
        self.assertEqual(self.bash("git commit -m x"), 0)

    def test_git_dash_c_other_repo(self) -> None:
        self.commit_one()
        other = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: subprocess.run(["rm", "-rf", str(other)]))
        self.assertEqual(
            run_hook("branch_guard.py", {
                "tool_input": {"command": f"git -C {self.repo} commit -m x"}, "cwd": str(other)
            }).returncode,
            2,
        )


class NoClaudeCredit(RepoCase):
    def bash(self, command: str) -> int:
        return run_hook(
            "no_claude_credit.py", {"tool_input": {"command": command}, "cwd": str(self.repo)}
        ).returncode

    def test_coauthor_in_commit_refused(self) -> None:
        cmd = 'git commit -m "$(cat <<EOF\nfix\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nEOF\n)"'
        self.assertEqual(self.bash(cmd), 2)

    def test_plain_commit_allowed(self) -> None:
        self.assertEqual(self.bash('git commit -m "fix"'), 0)

    def test_human_coauthor_allowed(self) -> None:
        self.assertEqual(self.bash('git commit -m "fix\n\nCo-Authored-By: Alice <a@b.c>"'), 0)

    def test_commit_message_file_refused(self) -> None:
        (self.repo / "msg").write_text("fix\n\nco-authored-by: claude <noreply@anthropic.com>\n")
        self.assertEqual(self.bash("git commit -F msg"), 2)

    def test_pr_body_refused(self) -> None:
        cmd = 'gh pr create --title t --body "x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"'
        self.assertEqual(self.bash(cmd), 2)

    def test_other_command_ignored(self) -> None:
        self.assertEqual(self.bash('echo "Co-Authored-By: Claude"'), 0)


class ProtectFiles(RepoCase):
    def edit(self, relative: str) -> int:
        return run_hook(
            "protect_files.py", {"tool_input": {"file_path": str(self.repo / relative)}}
        ).returncode

    def test_env_refused_example_allowed(self) -> None:
        self.assertEqual(self.edit(".env"), 2)
        self.assertEqual(self.edit("backend/.env.local"), 2)
        self.assertEqual(self.edit(".env.example"), 0)

    def test_lockfile_refused(self) -> None:
        self.assertEqual(self.edit("package-lock.json"), 2)
        self.assertEqual(self.edit("frontend/pnpm-lock.yaml"), 2)

    def test_prisma_migration_existing_refused_new_allowed(self) -> None:
        folder = self.repo / "backend/prisma/migrations/20260101_init"
        folder.mkdir(parents=True)
        (folder / "migration.sql").write_text("CREATE TABLE a();")
        self.assertEqual(self.edit("backend/prisma/migrations/20260101_init/migration.sql"), 2)
        self.assertEqual(self.edit("backend/prisma/migrations/20260202_new/migration.sql"), 0)

    def test_ordinary_file_allowed(self) -> None:
        self.assertEqual(self.edit("src/app.ts"), 0)

    def test_override_file(self) -> None:
        (self.repo / ".claude").mkdir()
        (self.repo / ".claude/protected-files").write_text(
            "# commentaire\nsecrets/*\n!.env.test\n"
        )
        self.assertEqual(self.edit("secrets/key.pem"), 2)
        self.assertEqual(self.edit(".env.test"), 0)
        self.assertEqual(self.edit(".env"), 2)


class CheckFile(RepoCase):
    def fake_tool(self, relative: str, exit_code: int) -> None:
        tool = self.repo / relative
        tool.parent.mkdir(parents=True)
        tool.write_text(f"#!/bin/sh\necho 'erreur de lint'\nexit {exit_code}\n")
        tool.chmod(tool.stat().st_mode | stat.S_IEXEC)

    def edited(self, relative: str) -> subprocess.CompletedProcess:
        path = self.repo / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("x\n")
        return run_hook("check_file.py", {"tool_input": {"file_path": str(path)}})

    def test_no_tool_silent(self) -> None:
        result = self.edited("src/app.ts")
        self.assertEqual((result.returncode, result.stderr), (0, ""))

    def test_eslint_failure_reported(self) -> None:
        self.fake_tool("node_modules/.bin/eslint", 1)
        result = self.edited("src/app.tsx")
        self.assertEqual(result.returncode, 2)
        self.assertIn("erreur de lint", result.stderr)

    def test_eslint_success_silent(self) -> None:
        self.fake_tool("node_modules/.bin/eslint", 0)
        self.assertEqual(self.edited("src/app.ts").returncode, 0)

    def test_ruff_failure_reported(self) -> None:
        self.fake_tool(".venv/bin/ruff", 1)
        self.assertEqual(self.edited("pkg/mod.py").returncode, 2)

    def test_other_suffix_ignored(self) -> None:
        self.fake_tool("node_modules/.bin/eslint", 1)
        self.assertEqual(self.edited("README.md").returncode, 0)


class SessionStart(RepoCase):
    def start(self, cwd: Path | None = None) -> str:
        result = run_hook("session_start.py", {"cwd": str(cwd or self.repo)})
        self.assertEqual(result.returncode, 0)
        return result.stdout

    def test_branch_and_changes(self) -> None:
        self.commit_one()
        (self.repo / "b.txt").write_text("b")
        out = self.start()
        self.assertIn("Branche develop, 1 fichier(s) non commité(s).", out)
        self.assertIn("?? b.txt", out)

    def test_resume_file_from_subfolder(self) -> None:
        (self.repo / "qg").mkdir()
        (self.repo / "qg/REPRISE.md").write_text("# REPRISE\n- prochaine action : X\n")
        (self.repo / "src").mkdir()
        self.assertIn("prochaine action : X", self.start(self.repo / "src"))

    def test_capped_at_forty_lines(self) -> None:
        (self.repo / "REPRISE.md").write_text("\n".join(f"ligne {i}" for i in range(100)))
        out = self.start().splitlines()
        self.assertEqual(len(out), 40)
        self.assertIn("coupé", out[-1])

    def test_outside_git_silent(self) -> None:
        outside = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: subprocess.run(["rm", "-rf", str(outside)]))
        self.assertEqual(self.start(outside), "")


if __name__ == "__main__":
    os.chdir(Path(__file__).parent)
    unittest.main()
