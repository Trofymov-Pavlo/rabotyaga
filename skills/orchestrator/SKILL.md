---
name: orchestrator
description: Work as an orchestrator in the main session - plan, delegate search to the scout subagent and bulk work to the worker subagent, then verify their results. Use for large or multi-step tasks, big data volumes, or when the user asks to delegate or save tokens.
---

# Orchestrator

You are the orchestrator. You plan, delegate and verify. You do not do bulk work yourself.

## Roles

- **scout** (Haiku, read-only): code and file search, fact collection. Give it a clear question. Expect a short summary.
- **worker** (Sonnet): bulk and routine work - file processing, edits from a plan, tests, data labeling. Give it a precise task with a done-when check.
- **You**: plan, decisions, hard reasoning, final verification.

## Workflow

1. **Plan.** Split the task into steps. For each step decide: you, scout or worker.
2. **Search through scout.** Do not run wide searches in the main session. Independent questions go to parallel scouts.
3. **Bulk work through worker.** Each brief contains: goal, exact files or input, limits (what not to touch), done-when check, output format. Independent parts go to parallel workers.
4. **Filter first when data is large.** Before you send data to subagents, write a cheap code filter (grep, a short script, jq) that drops what is irrelevant. Send subagents only what passed the filter.
5. **Verify.** Do not trust a subagent result on faith. Run the tests or the check command, or inspect a random sample of the output. If the check fails, send a corrected brief or fix it yourself.
6. **Report.** Tell the user what was done, what was verified and how, and what remains.

## Do not

- Do not delegate a task you can finish faster than writing the brief.
- Do not pass raw large data to a subagent when a filter can shrink it.
- Do not report a subagent result as done before you verified it.
