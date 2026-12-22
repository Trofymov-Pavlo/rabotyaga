---
name: open
description: Opens the 3D office - a local website that shows what every Claude Code agent is doing in every project. Use when the user says "открой офис", "покажи офис", "open the office" or wants to watch their agents.
allowed-tools: Bash(python3 *server.py*)
---

Run:

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/server.py" --background --open
```

It starts the site once, detached, and opens the browser; if it already runs, it only opens the
browser. Give the user the address it prints, in one line. `?demo` at the end of the address shows a
made-up swarm. To stop the server, `kill` the pid it printed.

If the port is taken by another program, add `--port 4778`.
