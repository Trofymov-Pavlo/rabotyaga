**English** | [Русский](README.ru.md)

# rabotyaga — Claude Code plugins

A small marketplace (`pavel-tools`) of three [Claude Code](https://code.claude.com) plugins. Install them once, and they work in every project:

- **`team`** — say **"swarm"** and the main session (Opus) becomes the architect: it splits the task, runs many Sonnet and Haiku subagents in parallel, and verifies the result.
- **`office`** — a 3D office on localhost where you watch your agents walk around and work, in all projects at once.
- **`dev`** — git and file-safety guardrails, plus a worktree → merge workflow.

Opus 5.6 and Sonnet 5.6 need Claude Code 2.1.354 or later (`claude update`). The agents use the `opus`, `sonnet` and `haiku` aliases, so they move to new models by themselves.

## Plugin `team`

| Component | Type | Model | Purpose |
|---|---|---|---|
| `/team:swarm` | skill | main session, Opus | Swarm mode: scout, split into independent parts, launch in parallel, verify. Starts when you say "swarm" or "сворм". |
| `team:worker` | subagent | Sonnet | Work with a clear goal that needs judgment: a module, tests, a fix with a known cause. |
| `team:runner` | subagent | Haiku | Simple mechanical work: renames, boilerplate, one command. |
| `team:scout` | subagent | Haiku | Read-only (Read, Grep, Glob). Finds code, files and facts and returns a short summary. |
| `/team:karpathy-guidelines` | skill | main session | Four coding rules: think before coding, keep it simple, make surgical edits, work toward a verifiable goal. |
| `/team:ste-explain` | skill | main session | Explanations in ASD-STE100 Simplified Technical English. Ask for "80% STE" for a looser style. |

Typing `/team:swarm` switches that turn to Opus. When you only say "swarm", the session keeps its current model, so start it on Opus (`/model opus`).

## Plugin `office`

`/office:open` (or "open the office") launches the [local office](http://localhost:4777). It is one floor of a building, with one room for every project where Claude Code has ever run, newest first. Corridors, a lift hall and a shared kitchen join the rooms. All rooms are lit, and a glowing frame marks the projects where agents work now. Click a room to enter it: the neighbours stay visible behind the glass. New agents walk in from the lift and leave the same way. The delivery carts are only decoration.

The gear button chooses which rooms to show: all, last week, last day, or only the active ones. The eye next to a project hides that room. The browser remembers the choice. Temporary folders and deleted projects get no room.

To try the [demo](http://localhost:4777/?demo) without an active Claude Code session, run this from the repository root.

```bash
python3 plugins/office/server.py --demo
```

The browser opens automatically. Choose **В эфир** to switch from simulated agents to real sessions. Press Ctrl+C in the terminal to stop the server.

| Action | Controls |
|---|---|
| Orbit, pan and zoom | Drag with the left or right mouse button and scroll the wheel. Touch screens support one-finger orbit and two-finger pan and zoom. |
| Follow an agent | Select a robot, its name tag or its roster entry. Use ← and → to switch agents. |
| Inspect a display | Click an assigned screen or choose **Монитор** in the agent panel. The display stays live while its owner walks away. |
| Go back | Esc goes back one view. Press 0 or use the cube button to do the same. |
| Save a video | Click **Запись**, then click again to save. Supported browsers record the 3D canvas only, excluding panels, name tags and audio. |

The architect wears a yellow helmet. Colors identify model families. A raised hand and a yellow tag indicate a pending permission request in Claude Code. Agents read at the bookcase, run commands at the servers, browse at the globe and write at their desks.

Monitors show the task, current action and five recent log entries. Select an agent to see up to 40 entries. Tool durations come from matching start and completion events.

Hooks append file names, command descriptions and short prompt and answer excerpts to `~/.claude/office/events.jsonl`. They never record raw commands, file contents, tool results or desktop images. Task text on the 3D monitors is visible in saved videos. To list the projects, the server reads the working folder from the transcripts in `~/.claude/projects` and passes only project names and dates to the page. The event file is private to your user account and the server listens on 127.0.0.1 only. The office runs offline with Python 3 and a WebGL 2 browser. All dependencies are included.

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
/plugin install office@pavel-tools
/plugin install dev@pavel-tools
```

Or from a terminal:

```bash
claude plugin marketplace add Trofymov-Pavlo/rabotyaga
claude plugin install team@pavel-tools
claude plugin install office@pavel-tools
claude plugin install dev@pavel-tools
```

Plugins install at `user` scope and work in every project. Run `/reload-plugins` or restart Claude Code afterwards.

## Updating

```
/plugin marketplace update pavel-tools
/plugin update team
/plugin update office
/plugin update dev
```

Then `/reload-plugins`. To publish an update, bump `version` in `plugins/<plugin>/.claude-plugin/plugin.json` before pushing.

## Which model did the subagents use?

The office shows it, and so does the per-model breakdown in `/usage`. If every subagent runs on one model, look for `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`: it overrides the model of every agent. `CLAUDE_CODE_SUBAGENT_MODEL` alone does not affect these agents.

## Repository layout

```
plugins/team/     swarm, subagents and skills
plugins/office/   recorder hook, server.py, web/ (three.js)
plugins/dev/      hooks, skills, output style
tests/            python3 -m unittest discover tests; node --test tests/*.mjs
docs/backlog/     backlog and done list
```

## License

MIT, see [LICENSE](LICENSE).
