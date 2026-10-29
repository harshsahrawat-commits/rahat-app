@AGENTS.md

## Claude Code only

- **Codex's memory of Rahat is readable by you.** Codex summarises its Rahat chats in `~/.codex/memories/memory_summary.md`, with detail per chat in `~/.codex/memories/rollout_summaries/`. Read it when it bears on the task, and never edit it. It is a record, not a rule: `AGENTS.md` wins when they disagree, and a fact about the code is checked against the repository.
- **Context7 is the `context7` plugin** (tools `mcp__plugin_context7_context7__resolve-library-id` and `mcp__plugin_context7_context7__query-docs`), enabled in the owner's user settings (`context7@anthropic-plugin-directory`), not in the repository. If its tools are missing at the start of a session, say so before touching any library.

## Claude Code projects

These hold when Claude Code runs as a project: a coordinator in the project chat, with a thread for each piece of work.

- **A thread merges its own pull request once Codex's review is clean and both checks are green; the owner no longer writes "merge".** The proof is Codex's `Completed` review of the head commit with no findings and the green `Quality gates` and `RLS integration` checks on that same commit. The merge is locked to that commit (`gh pr merge --match-head-commit <sha>`, as "How a change moves" requires), and the thread reports it once done. While production holds no real school data, a change that touches who can see what, signing in, payments or children's data merges the same way. A thread still holds the merge and asks the owner when the owner said in the chat that they want to see that pull request first, when the change drifted from its brief or grew beyond it, or when three rounds of review leave a finding unsettled. A merge that turns out wrong is undone by a revert pull request, through this same rule. The reason: every pull request is opened for an agreed goal, Codex reads it before it merges, and a merge can be reverted (the owner, 29 October 2026, in place of the "merge" word of 26 and 28 October).
- **While production holds no real school data, a thread promotes its own migration.** The owner's standing approval takes the place of the approval of one exact commit that "How a change moves" asks for before a migration is applied; every other condition there still holds, from one exact commit with green checks to the frozen candidate and schema before code. Before the push, the migration's reverse is tested on the local stack, and `supabase db push --dry-run` against production lists only that migration (`docs/operations.md`, "Promoting a migration"). The owner keeps the Supabase CLI signed in on the Mac, so the thread runs the push itself through Remote Control, checks production over the read-only connection and merges. Any other production write (the wipe, the documents bucket's SQL, an account) still needs the owner's approval. The day real school data enters production, this ends and the owner's approval of one exact commit returns. The reason: until then production holds only made-up data, and a tested reverse can put a change back (the owner, 29 October 2026).
- **Only the note-taker thread saves to Supermemory.** A standing thread keeps an exact Markdown copy of the project chat and of every thread, and sends Supermemory only the messages new since its last sync, titled "Main 2 · Thread N · part K · date" (Main 2 is the owner's second Claude Code project; threads are numbered by start time). Working threads and the Mac sessions they start do not save checkpoints by hand; decisions still go in project memory, and searching Supermemory before a step is unchanged. The reason: Supermemory wants whole conversations and links and replaces facts itself, and hand-saved notes beside the plugin's own capture saved the same work twice (the owner, 28 October 2026).
- **Remote Control has the owner's standing go-ahead.** A thread opens a Remote Control session whenever Mac work needs one, and never asks whether the owner is at the Mac or for permission to open it; the owner says when they are on their phone or away. The reason: the owner is nearly always at the MacBook, and asking each time slowed every step (the owner, 29 October 2026).
- **A Remote Control session opens by naming its project and thread.** The first line a thread hands to a Mac session reads like "Rahat, Claude Code project Main 2, Thread 5: Plan and build the home pages". The Supermemory plugin on the Mac captures that session by itself, and the label links the capture to the thread, so the note-taker does not save it again. The other Remote Control safeguards stay as the project's instructions set them: check the session is connected first, say before each Mac step and how long it takes, re-check after ten minutes without progress, and announce every permission prompt. The reason: an unlabelled Mac capture cannot be matched to the thread that started it (the owner, 28 and 29 October 2026).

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

## How Graphify is used here

- **Graphify is a lookup, never a reviewer.** It stays on its free plan with pull request reviews and formal verification switched off and indexing on (the owner, 28 October 2026); Codex reviews the pull requests ("How a change moves"). Query only the workspace `rahat`.
- **Before each pull request, ask Graphify what the change touches and which tests cover that code, once the map is current.** The map is always of `main`, never of a branch, and every answer names the commit it describes in `freshness.commit`; compare that with `git rev-parse --short origin/main` before relying on it.
- **The map has no database.** Tables, SQL functions and policies under `supabase/` return nothing, so read `supabase/` directly.
- **Report a Graphify error word for word.** Never guess an answer it did not give.
