@AGENTS.md

## Claude Code only

- **Codex's memory of Rahat is readable by you.** Codex summarises its Rahat chats in `~/.codex/memories/memory_summary.md`, with detail per chat in `~/.codex/memories/rollout_summaries/`. Read it when it bears on the task, and never edit it. It is a record, not a rule: `AGENTS.md` wins when they disagree, and a fact about the code is checked against the repository.
- **Context7 is the `context7` plugin** (tools `mcp__plugin_context7_context7__resolve-library-id` and `mcp__plugin_context7_context7__query-docs`), enabled in the owner's user settings (`context7@anthropic-plugin-directory`), not in the repository. If its tools are missing at the start of a session, say so before touching any library.

<!-- graphify-rules-start (managed by `graphify init`) -->
## Use Graphify before grep

This repository is indexed by Graphify: a code graph over its call, dependency, and test structure, exposed through a connected Graphify MCP server. Before reaching for grep or reading files, use the Graphify tools your MCP client lists (their exact names and descriptions are in the server's tool list) for what the graph knows and a text search does not:

- find where a symbol, function, or class is defined (instead of grepping for it)
- understand how something works, or where a behavior is handled
- find who calls a function, or what it calls
- see what a change affects (its blast radius) and which tests cover it
- map a file's dependencies and dependents

Fall back to grep or file reads only for what the graph does not model: literal string or comment matches, non-indexed files, or reading a file you have already located. If no Graphify tools are listed, check the MCP server connection.
<!-- graphify-rules-end -->
