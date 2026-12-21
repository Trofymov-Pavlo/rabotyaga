**English** | [Русский](README.ru.md)

# rabotyaga — Claude Code plugins

A small marketplace (`pavel-tools`) of two [Claude Code](https://code.claude.com) plugins that make long sessions cheaper, safer and more predictable:

- **`team`** — cost-aware delegation. The main session (Opus) plans and verifies. A Sonnet subagent does the bulk work. A Haiku subagent does the searching.
- **`dev`** — git and file-safety guardrails, plus a worktree → merge workflow.

## Plugin `team`

| Component | Type | Model | Purpose |
|---|---|---|---|
| `team:worker` | subagent | Sonnet | Bulk and routine work: file processing, edits from a given plan, running tests, labeling data. Does only what it is asked and reports what was and was not done. |
| `team:scout` | subagent | Haiku | Read-only (Read, Grep, Glob). Finds code, files and facts and returns a short summary. |
| `/team:orchestrator` | skill | main session | Orchestrator rules: plan, delegate, filter data with code, verify results. |
| `/team:karpathy-guidelines` | skill | main session | Four coding rules: think before coding, keep it simple, make surgical edits, work toward a verifiable goal. |
| `/team:ste-explain` | skill | main session | Explanations in ASD-STE100 Simplified Technical English. Ask for "80% STE" for a looser style. |

## Plugin `dev`

Hooks:

| Hook | When | What it does |
|---|---|---|
| `branch_guard.py` | before Bash | Blocks `git commit`, `git merge` and `git push` on `main`, `master` and `develop`. Allows a repository's first commit, a commit that completes a merge, and commands prefixed with `DEV_MERGE=1`. Disable per repo: `git config dev.branch-guard false`. |
| `no_claude_credit.py` | before Bash | Blocks `git commit` and `gh pr create\|edit` when the message has a `Co-Authored-By` line for Claude or Anthropic, or "Generated with Claude Code". Claude then retries without it. |
| `protect_files.py` | before Edit, Write | Blocks edits to `.env*` (except `.example`, `.sample`), lock files and already-applied Prisma migrations. Customize in the repo's `.claude/protected-files`: one glob per line, `!glob` to allow. |
| `check_file.py` | after Edit, Write | Runs ESLint (cached) on `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs` and ruff on `.py`, using the nearest `node_modules/.bin` or `.venv/bin`. Silent if the file is clean or no linter is found. |
| `session_start.py` | session start | Shows the branch, uncommitted files and the resume file (`REPRISE.md` or `qg/REPRISE.md`), at most 40 lines. |

Skills, style and MCP:

| Component | Purpose |
|---|---|
| `/dev:worktree <type/name>` | Creates a branch in `.claude/worktrees/<name>` from the integration branch, copies `.env*` files and installs dependencies. |
| `/dev:merge` | Reviews commits and the diff, lints changed files, merges into the integration branch, pushes, and deletes the branch and worktree. |
| `dev:fin` output style | Short end-of-work report: git state, done, critical, next, blocked. Enable with `"outputStyle": "dev:fin"` in `~/.claude/settings.json`. |
| `context7` MCP | Up-to-date library documentation. |

## Installation

In any Claude Code session:

```
/plugin marketplace add Trofymov-Pavlo/rabotyaga
/plugin install team@pavel-tools
/plugin install dev@pavel-tools
```

Or from a terminal:

```bash
claude plugin marketplace add Trofymov-Pavlo/rabotyaga
claude plugin install team@pavel-tools
claude plugin install dev@pavel-tools
```

Plugins install at `user` scope and work in every project. Run `/reload-plugins` or restart Claude Code afterwards.

## Updating

```
/plugin marketplace update pavel-tools
/plugin update team
/plugin update dev
```

Then `/reload-plugins`. To publish an update, bump `version` in `plugins/<plugin>/.claude-plugin/plugin.json` before pushing.

## Usage

- Start a big task with `/team:orchestrator`, or just say "work as an orchestrator".
- Call an agent directly: "ask scout to find where the config is read".
- `/team:ste-explain <topic>` for an STE-style explanation.

## Verify that subagents run on Sonnet and Haiku

1. Make sure the main session is on Opus: `/model`.
2. Run `/agents`. You should see `team:worker` (sonnet) and `team:scout` (haiku).
3. Give a task that needs search and edits, e.g. "Use scout to find all TODOs and worker to collect them into TODO.md".
4. Open `/usage`. The per-model breakdown should show Sonnet and Haiku spend, not only Opus.

If everything is billed to Opus, check for the `CLAUDE_CODE_SUBAGENT_MODEL` environment variable: it overrides the model of every subagent.

## Repository layout

```
plugins/team/   subagents and skills
plugins/dev/    hooks, skills, output style
tests/          hook tests: python3 -m unittest discover tests
docs/backlog/   backlog and done list
```

`dev` replaces the older `repo@ion-repo` plugin; don't enable both.

## License

MIT, see [LICENSE](LICENSE).
