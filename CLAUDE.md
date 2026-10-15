@AGENTS.md

## Claude Code only

- **Codex's memory of Rahat is readable by you.** Codex summarises its Rahat chats in `~/.codex/memories/memory_summary.md`, with detail per chat in `~/.codex/memories/rollout_summaries/`. Read it when it bears on the task, and never edit it. It is a record, not a rule: `AGENTS.md` wins when they disagree, and a fact about the code is checked against the repository.
- **Context7 is the `context7` plugin** (tools `mcp__plugin_context7_context7__resolve-library-id` and `mcp__plugin_context7_context7__query-docs`), enabled in the owner's user settings (`context7@anthropic-plugin-directory`), not in the repository. If its tools are missing at the start of a session, say so before touching any library.
