# AGENTS.md

This file is the operating guidance for every coding agent working in this repository. Codex reads it directly; Claude Code reads it through `CLAUDE.md`, which imports it with `@AGENTS.md`.

Setup, local sign-in and the checks are in `README.md`. The runbooks (reading and promoting to production, regenerating the database types, deployments, backups and recovery, wiping test data, the documents bucket) are in `docs/operations.md`, and environment variables are in `.env.example`. Read the relevant section when a task needs it.

How Rahat models a school (academic sessions, Classes, Sections, teaching groups, Class teachers and the admin) is described in `docs/school-architecture.md`; read it before changing any of them.

**Read `docs/ai-execution-rules.md` before designing or changing an AI feature.** It explains when to use direct model calls or managed agents, and how tools, memory and communication fit together, so agent infrastructure does not become a separate product to build.

What Rahat is (one product for many schools) and which layer holds each kind of school difference is defined in `docs/rahat-product-architecture.md`; read it before adding anything that varies by school.

## Before discussing a change

When the user raises a feature, an idea or a change to how something works, read the code that already does it before answering: the migrations, the server actions and the screens. Say what Rahat does today, naming the file and line, and only then discuss what to change. The codebase is the source of truth; what Rahat probably does is not.

## Working with the owner

The owner is Rahat's founder and product owner, not an engineer, and reads this file as the agreement between them and the agents.

- **Explain before starting.** Open each issue or task with a short plain-language brief: what it is, how it affects schools, parents or staff (say so when nothing is broken today), and the proposed fix. Start from an everyday picture rather than jargon, and put the brief at the end of your message, where it is seen.
- **Talk to the owner as to a product manager.** Every message to the owner explains things in simple terms first: the everyday picture, what it means for schools, parents and staff, and the choice to make. Keep the technical facts and terms in, named and briefly explained, so the owner knows them, but never as the way in. Product decisions are taken on the plain picture with the technical facts beside it; on 15 October 2026 the owner had to ask for this four times in one planning session.
- **One sub-point at a time.** Reply to the owner step by step: name the path in a few lines, then tackle one sub-point, stop, and wait for the owner's answer before the next. Never one long message the owner must read through; a short message per step keeps the vision in view while the small things are settled (the owner, 9 October 2026). This applies to Claude Code and Codex alike.
- **Name one next step.** When asked what comes next, give one step and its reason, not a roadmap or a plan for later sessions. The owner brings the features.
- **Build everything the owner's idea needs.** The owner shares features and product ideas: sometimes how a screen should look, sometimes a feature in detail. Much of what an idea needs will not exist yet (a screen, a table, a server action, the wiring between them), and that is expected. Work out all of it, front end and back end, and build it. Name the missing pieces in the plan with a proposed build order, so they are part of the brief the owner agrees rather than blockers or questions sent back; only product choices go to the owner. The reason: the owner brings the vision, and the agents make it real (the owner, 27 October 2026).
- **Keep next-session prompts in the conversation.** Do not save them as repository files unless the owner explicitly asks; the repository should hold the agreed specifications, not a prompt for every session.
- **Web first, on laptop and desktop, using the whole screen.** Desktop widths (1440 and 2000 px) are the ones that count. Lay pages out edge to edge with comfortable gutters, not in a narrow centred column, and never cluttered. Do not check or polish phone widths in the web app unless the owner asks: phones will get their own iOS and Android apps once the web app is finished (the owner, 3 October 2026). The public website is not the web app and keeps its own rule (`docs/marketing-website.md`).
- **Use Indian school terms exactly.** A Class is the year (Class 8), a Section is its subdivision (8-B); the full list is in `docs/school-architecture.md`, "The words we use".
- **All data is made up** until the first pilot school, locally and on hosted. The owner has parked privacy and AI-vendor legal questions; do not raise them unprompted.
- **Ask before undoing the owner's choices.** A setting or file you did not change may be their decision: say what you see and ask before reverting or moving it.
- **Never edit shell profiles** (`~/.zshrc`, `~/.zprofile`). The owner adds keys and exports themselves; never ask for a secret in the conversation.
- **A command that touches a secret prints only facts about it.** A command that reads a password, a key or an address that carries one (`DATABASE_URL`, `PGPASSWORD`, `SUPABASE_SECRET_KEY`) prints only its length, its host or whether it parses, also when it fails; try it on a fake value first. On 30 September 2026 a failed check printed the production password (#182).
- **Rules in this file are simple and specific:** a bold one-line rule in plain words, the concrete commands, files and hosts it covers, and the one reason it exists.

## How a change moves

High autonomy locally; stronger gates the closer a change gets to production.

- **Local: build and iterate freely.** On a feature branch and the local Docker Supabase stack, create or change tables, columns, indexes, functions, policies, migrations, seed data and application code as the task needs, without asking first and without showing each edit for approval. Review happens at the PR.
- **Git/CI: GitHub Flow.** Branch from `main`, work, run the checks below, push, open a PR. Merge only when both `Quality gates` and `RLS integration` are green and the other agent's review is on the pull request (next rule). No feature work committed straight to `main`. CI runs only on PRs and on `main`, so a pushed branch with no PR has been verified by nothing. GitHub enforces this on `main` through the ruleset recorded in `.github/rulesets/main.json`: changes arrive only by a PR that is up to date with `main` with both checks green, and `main` cannot be force-pushed; if another PR merges first, update the branch and let CI run again.
- **An agent merges a pull request only while it still does what it set out to do.** The agent that opens a pull request labels it `built-by-claude` or `built-by-codex`, and the other agent reviews it: Codex's automatic review when Claude Code built it; when Codex built it, the review that `.github/workflows/claude-review.yml` posts for the current head commit, under a summary that begins "Claude review of <sha>" (not the `/code-review` plugin, which skips every commit after its first comment). The builder merges once that review has run against the current head commit and reports nothing, both required checks are green on that same commit, the branch is up to date with `main`, and the pull request contains no migration. A review of an earlier commit does not count, so the merge runs `gh pr merge --match-head-commit <sha>` with the reviewed SHA and fails rather than merging something unread. A review that failed to run, or that is still running, has not reported nothing: Codex's summary comment names the commit it read and marks it `Completed`, `Running` or `Failed`, and only `Completed` with no findings is a clean review. A failed one is asked for again with `@codex review`. It stops and asks the owner instead when the change drifted from the brief it was given, grew beyond it (a new screen, table, dependency or setting the owner did not ask for), touches who can see what, signing in, payments or children's data, or when three rounds of review have left a finding unsettled. A migration keeps its own gate: the owner approves it against one exact commit SHA ("Production write"). The reason the reviewer answers the drift question, and not the builder, is that the author of a change is the worst judge of whether it strayed.
- **Graphify's review is answered too.** Graphify's bot (`graphify-labs`) reviews each pull request beside the other agent. A pull request is not ready to merge until every finding in Graphify's latest review is fixed or answered in a reply on the pull request, including the findings its check run lists for lines outside the diff, and the builder reports them beside the other agent's result, naming the commit Graphify read. Graphify marks its own findings unverified, so answer each with the case that breaks or the trace that shows nothing does. It is a second reader, not a replacement: the other agent's review is still required. The reason: two reviewers catch more than one (the owner, 27 October 2026).
- **Production read: only over a connection that cannot write.** Inspect the hosted Supabase project whenever it helps, without asking, provided writes are blocked by the connection itself (a read-only database role, a read-only MCP mode). Being told not to write does not count. If the only connection available is able to write, ask before using it; the one standing exception is browser verification of Rahat's own app (see "Tests and checks"). The `supabase` MCP server (in `.mcp.json` for Claude Code, in `.codex/config.toml` for Codex) is a connection that cannot write: its queries run as a database role with no write privileges.
- **Production write: promotion only, one approval, one exact commit.** Hosted is a promotion target, never a place to develop, experiment, debug by mutation, or find out whether a migration works. No ad-hoc schema changes outside version-controlled migrations, and never promote from an uncommitted or dirty working tree: a production operation always corresponds to a known commit. A migration may be applied only when all of these hold for one exact PR commit SHA, the promotion candidate: it contains the migration; the migration was verified locally; required checks are green for that SHA; the PR is mergeable and up to date with `main`; the migration is safe for the application currently deployed; and the user gives one explicit approval, naming that SHA and migration, immediately before the mutation. If it fails, stop and diagnose; attempt no destructive recovery on your own.
- **The candidate is frozen from approval to merge.** No edits to the migration and no further commits in between. A new commit on the PR voids the approval: checks must pass again, compatibility is re-evaluated, and any further production mutation needs a fresh approval. If `main` changes before the candidate is merged, stop and reassess before continuing.
- **Schema before code.** Production schema may temporarily be ahead of application code; application code must never be deployed ahead of schema it requires. For a change that needs a migration the order is: candidate SHA green → approval → apply that commit's migration → verify production read-only → the owner merges the PR promptly, or tells the agent to run `gh pr merge --match-head-commit <sha>`, while its head still matches the approved candidate SHA → verify the deployment. A change with no migration is merged as the rule above allows.
- **Backward-compatible migrations.** Because the migration lands before the code, it must not break the deployed app. Drops, renames, tightened constraints, and removing values or behaviour that production code still uses do not ship in the same release as the code change: use expand → migrate → contract across releases. If you cannot establish a safe order, stop and explain before touching production.
- **Drift.** If the migration history, the expected schema, the local database and the hosted database disagree and you cannot establish why, stop before reconciling anything or touching production, and explain the discrepancy. Unexplained drift is neither intentional state nor a bug until someone knows which.
- **Vercel is allowed.** Prefer Git-backed deployment (PR branch → Preview, `main` → Production) over manual production deploys. A deploy never applies migrations. Do not assume a Preview deployment is isolated from production data: check which Supabase project its environment points at before testing on one, and never let a Preview run against the production database with write-capable credentials.

## Local stack

- Run the app on port 3000. Signing in works on any port (the email carries a six-digit code that is typed into the page), but an emailed link that comes back through `/auth/callback` fails with no error on any other port, because the Auth redirect allow-list in `supabase/config.toml` names only `:3000`. Auth settings and email templates are read only when the stack starts: `supabase stop && supabase start`.
- Sign in as the seeded `principal@dev-school.test` (sees everything), `teacher@dev-school.test` (Section 4-A only) or `admin@dev-school.test` (the school's admin, who lands on School set-up); parents sign in as `parent@dev-school.test`, who lands on `/parent`. The six-digit code arrives in Mailpit at http://127.0.0.1:54324.
- `supabase db reset` rebuilds the local database from the migrations, the storage SQL and the seed.

## Database

- **Grants are explicit for tables, not for functions.** `auto_expose_new_tables = false` in `supabase/config.toml` matches hosted: a new table is unreachable by `anon`, `authenticated` and `service_role` until a migration grants it. The refusal is error 42501, and a caller that swallows errors turns it into a silently wrong answer. A new function is the opposite: everyone can run it until its migration revokes that, so every new function revokes `execute` from `public` and `anon` and grants it to the one role that needs it. `service_role` bypasses RLS, so grant it the narrowest thing that works; see `20260920120000_service_role_reads_guardian_links.sql` (column-level).
- **Finalized migrations are immutable.** A migration is final once it is on `main` or has been applied to production. Never modify one; fix forward with a new `YYYYMMDDHHMMSS_snake_case.sql`. A migration created in the current, unmerged change may be iterated on while it is developed and tested. `npm run migrations:checksums` records the new file in `supabase/migrations.checksums.json`; commit the manifest with the migration. Only the new file's entry may change: never regenerate to make an immutability failure on an older migration go away, because that failure means a finalized migration was edited.
- **Every new table** enables RLS and gets coverage in `supabase/rls.integration.test.ts`; `npm test` fails otherwise.
- **SQL style:** lowercase keywords; a header comment that says why the migration exists; `security definer` functions take `set search_path = ''`, then `revoke execute … from public, anon` and a grant to the one role that needs it. `npm run test:rls` fails if any function in `public` is left executable by everyone.
- The `events` ledger is append-only and stored documents are write-once, by design. Do not add update or delete paths.
- `supabase/storage/documents_bucket.sql` is the one piece of schema that is not a migration: the local stack replays it through `[db.seed].sql_paths`, and hosted received it by hand. Read `docs/operations.md`, "The documents bucket", before changing or promoting it.
- `supabase/seed.sql` is fake local data. Never pass `--include-seed` to `supabase db push`.

## Tests and checks

- Before pushing: `npm run typecheck`, `npm run lint`, `npm test`, `npm run migrations:checksums -- --check`, `npm run build`.
- `npm test` alone skips the tenant-isolation suite, which runs only when `RLS_TEST_DATABASE_URL` is set. For any change under `supabase/`, run `npm run test:rls` against a throwaway Postgres (Docker recipe in `README.md`, "Manual checks"). The suite drops the `auth`, `storage` and `public` schemas, and refuses the local stack's own database on port 54322.
- Tests sit beside their source as `*.test.ts`. The Vitest glob does not match `.test.tsx`, so such a file would silently never run.
- One test: `npx vitest run path/to/file.test.ts -t "name"`.
- `npm run test:voice` makes paid Anthropic API calls. Do not run it unless asked.
- **Verify in a real browser, without asking.** When a change affects what a person sees or does in Rahat's web app, check it in a real browser, using the app the way a user would: before merging, on a local production build (`npm run build && npm start`, which shows what `next dev` hides); after merging, on the live site (`userahat.com` for the website, `app.userahat.com` for the product), signed in as the owner where that is needed. A Preview has no database (every Vercel variable is scoped to Production), so it proves only that the branch builds and its public pages open. This is the owner's standing instruction (21 September 2026) and needs no approval each time, production included. It covers Rahat's own pages. The Supabase and Vercel dashboards are not part of it: the production rules in "How a change moves" still govern them. Claude Code uses Claude in Chrome; Codex uses the ChatGPT extension in the same Chrome (`@Chrome`), which works from the terminal. If the extension is not connected, say so and fall back to a scripted browser on the local stack.

## Application code

- Server Component reads go through `readData()` / `readCount()` in `lib/supabase/read-guard.ts`, never `result.data ?? []`: a failed read must surface as an error, not render as an empty state.
- Server actions re-fetch the user with `supabase.auth.getUser()` before acting, even though RLS would also refuse.
- A standalone "AI" in the marketing site or teacher-visible UI must carry a `brand-ai-allow: <reason>` comment, or `npm test` fails (`lib/brand-ai-lint.ts`). That includes error text from `app/api`, which screens show as it is. The marker attests that Rahat really ships the capability; never describe one it has not built.
- Claude model ids live only in `lib/ai-models.ts`. Check an id against Anthropic's docs before changing it; never invent one.
- **Read a library's current documentation through Context7 before relying on it.** Before designing with, adding, upgrading or debugging any library, SDK, API or service (Supabase, Next.js, the Anthropic SDK, Supermemory, Vercel), look it up with the Context7 tools (resolve the library, then query its docs) and build on what they say, not on remembered behaviour. Claude Code has Context7 as a plugin; Codex reaches it through the MCP server in `.codex/config.toml`. On 15 October 2026 the memory plan rested on a remembered Supermemory API that its v5 had removed; the current docs, read through Context7, turned it round.
- There is no formatter: match the surrounding code (double quotes, semicolons, 2-space indent). `react/no-unescaped-entities` is off on purpose, so write plain apostrophes in copy.
- Every `uses:` in `.github/workflows/` must be pinned to a 40-character commit SHA; CI fails otherwise.
- Commits: sentence-case imperative subject that states the effect; the body says why and what was verified.

## Code Review Rules

Codex's automatic review on GitHub reads this section; `.github/workflows/claude-review.yml` points Claude at it. It is the whole standard both reviewers follow, in one wording, because the merge rule reads both reviews the same way: the builder merges only a review that reported nothing ("How a change moves").

**Report three things and nothing else.** A **bug**: the change would break something a school, parent or staff member does, leak data, or break a rule you can quote from this file. A **drift**: the change no longer does what the pull request says it set out to do, or adds something the description does not mention. A **pre-existing bug**: one this change did not introduce, on a line the diff reaches, counting an unchanged line inside a hunk. A finding can only be attached to a line in the diff, so a bug further out than that is left alone rather than pinned somewhere it does not belong. Drop everything else in silence — style, naming, wished-for tests, refactors, anything CI already checks. There are no nits and no severity scale, because any finding stops the builder merging, so a finding the builder would wave off costs a whole round.

**An empty review is the clean signal.** Report nothing when there is nothing to report: an empty review is what tells the builder the change carries no bug and has not drifted, because Codex's reviewer on GitHub has no other way to say so. Never pad a review to look useful. A review that failed or is still running has reported nothing without having read anything, and is not a clean review ("How a change moves").

**Show it or stay silent.** Every finding names the file, the line, and the case that breaks: the input, the role or the screen where it goes wrong. An inference from a name, a convention or a smell is not evidence. If you can see that something breaks but not what would fix it, say so rather than guess, because a wrong fix costs a round.

**Agreement is not evidence.** Never report something because the other reviewer, a comment or a document says it, and never write that you agree with another review. Agents confirm each other's findings that do not exist, so only the failing case counts.

**Word a finding the way this file asks an issue to be written** ("Documenting the work"): what it is, how it affects schools, parents or staff, where it is, and the proposed fix in one sentence, in plain words for a founder who is not an engineer. Say in the finding that a drift is a drift and a pre-existing bug is pre-existing, so the builder does not try to fix either.

**Read nothing twice.** Read the whole change on your first review of a pull request; after that read only what changed since your last one, and never repeat a finding already answered. A reviewer left to re-read keeps re-finding the same old code instead of new bugs.

**Never approve, request changes, commit or merge.** A review posts findings and nothing else.

**The builder answers every finding.** A bug: fix it, or reply saying why it is not one. A drift: take it to the owner, and never rewrite the pull request description to make the drift disappear. A pre-existing bug: open the issue this file requires, name it in a reply, and take it to the owner. Three rounds that leave a finding unsettled go to the owner too.

### Database
- A new table enables RLS, gets explicit grants and coverage in `supabase/rls.integration.test.ts`.
- A new function revokes `execute` from `public` and `anon` and grants it to the one role that needs it; a `security definer` function sets `search_path = ''`.
- A migration already on `main` or applied to production is never edited: the fix is a new file, and only the new file's entry changes in `supabase/migrations.checksums.json`.

### Application
- Server Component reads go through `readData()` / `readCount()`, never `result.data ?? []`.
- A server action re-fetches the user with `supabase.auth.getUser()` before acting.
- A standalone "AI" in marketing or teacher-visible text carries a `brand-ai-allow` comment.
- Every `uses:` in `.github/workflows/` is pinned to a 40-character commit SHA.

### Process
- A migration lands before the code that needs it and does not break the deployed app (expand → migrate → contract).
- The pull request says what changed, why and how it was verified, and carries `built-by-claude` or `built-by-codex`.

## Documenting the work

The owner wants the whole build documented: the process, the code and the issues.

- **Every problem found becomes a GitHub issue**, whether it is fixed now or later: a bug, a gap, a risk, a stale document, or screen text that promises something the app does not do. Search open and closed issues first; add to an existing issue rather than open a duplicate. Write it for the owner: what it is, how it affects schools, parents or staff, where it is (file and line), and the proposed fix.
- **Close an issue only when it is fully done**: the fix is merged, and checked on production where that matters. The closing comment names the pull request and the evidence. A pull request that fixes an issue says `Fixes #N`. If only part is done, say what remains and leave the issue open.
- **Every pull request says what changed, why, and how it was verified.**
- **Documentation lives in `docs/`.** Only `AGENTS.md`, `CLAUDE.md` and a short `README.md` (setup, signing in, checks and links) stay at the root, agent definitions stay in `.claude/agents/`, and a generated NextGen package keeps its own README and validation results under `artifacts/nextgen/` (`docs/nextgen-generation-contract.md`); `npm test` fails on Markdown anywhere else (`lib/docs-front-matter.test.ts`). Design that outlives one change lives in a `docs/` file, and the change that alters the design updates that file in the same pull request. One home per topic stops a reader planning from a stale copy.
- **Every Markdown file in `docs/` starts with a header:** `purpose`, `read_when`, `kind` (`living` or `plan`), `delete_when` (plans only) and `verified: <date> at <commit>`, in the format `lib/docs-front-matter.ts` shows; `npm test` fails without it. `AGENTS.md`, `CLAUDE.md` and `README.md` carry none: the first two are always read in full, and GitHub would show a header on the README as a table. The header tells a reader in six lines whether a document matters to the task and when it was last checked against the code.
- **A plan is deleted in the pull request that finishes it.** Anything lasting, including research a living document cites, moves first into the living document it changed, and every link to the plan is repointed or removed in the same pull request, so `docs/` never holds a finished plan beside the truth.
- **Check documents against the code at both ends of a session.** At the start, confirm in the code any document line you rely on. At the end, fix every line the session made untrue, set that document's `verified` to the date and the commit you checked against (in a pull request, its base commit, with the pull request's own changes checked too), and delete the plans the session finished. A document that has drifted from the code misleads the next agent.
- **Code says why.** A new file opens with a short comment on what it is for, and a comment explains the reason wherever it is not obvious from the code.

## Claude Code and Codex

The owner builds Rahat with both agents and moves to the other one when one reaches its usage limit. Each agent must be able to pick up where the other stopped.

- **Both agents follow this file.** Put rules here, not in one tool's own files; `CLAUDE.md` holds only the import and Claude-only notes.
- **Approvals do not carry across tools.** A production approval or a "go ahead" given in one agent's session does not count in the other's. Ask again, naming the commit SHA as "How a change moves" requires.
- **Production reads go through `production-explorer` in both tools** (`.claude/agents/production-explorer.md` and `.codex/agents/production-explorer.toml`); change the two files together. In Claude Code it can use only seven read-only Supabase tools. Codex cannot take other tools away from an agent, so its twin still sees web access, a Node REPL, Supermemory, file patching and image generation, and only its instructions forbid them (#154). Either way the connection's database role cannot write.
- **Codex uses the ChatGPT app for browser checks only, and asks before anything else.** The ChatGPT app can control other apps on this Mac and read browser history, which reaches far beyond Rahat. For browser checks use `@Chrome` on Rahat's own pages. Ask the owner before using Computer Use (`@Computer` or any other app), browser history, or any file outside this repository other than the memory notes and summaries this file names.
- **Guard rules for production commands exist in both tools** (`.claude/settings.json` and `.codex/rules/rahat.rules`). They are a second check, not the boundary; change the two together.
- **Supermemory is the shared memory.** Both agents save to and recall from the container `repo_rahat_app__2bb7fd7e7273f096` automatically; it is pinned in `.claude/.supermemory-claude/config.json`. When you call a Supermemory tool yourself, pass that `containerTag`. Read or write any other space, including `taskorbit_rahat`, only when the owner asks for it in the current conversation, and never change the active space.
- **Claude Code's memory notes are readable by Codex.** They are in `~/.claude/projects/-Users-harshsahrawat-Desktop-Rahat/memory/`, with `MEMORY.md` as the index. Codex reads the index at the start of a task and opens a note when its line is relevant, and never edits them. A memory note is a record, not a rule: this file wins when they disagree, and a fact about the code is checked against the repository.

## Keeping this file true

This file is current operating guidance, not history. When a rule here looks factually wrong, obsolete, redundant because it is now enforced elsewhere, incomplete, or in conflict with another canonical rule, do not silently work around or ignore it. Say which rule, what repository evidence contradicts it, what you recommend, and whether the change is factual maintenance or a change of policy.

- **Factual maintenance** (a renamed command, a moved file, a changed test convention, an implementation that no longer exists): propose the smallest edit that makes the file accurate.
- **Policy** (production read and write rules, approvals, Git/CI gates, branch and merge rules, migration safety, destructive operations, security boundaries, autonomy): never weaken, remove or materially reinterpret a rule on your own; ask the user. A rule being inconvenient for the current task is not evidence that it is obsolete.
- Add only what is durable, non-obvious and likely to matter in future sessions. Temporary bugs, one-off incidents, backlog and transient infrastructure state belong in GitHub Issues, not here.
- Change this file through the normal GitHub Flow, not casually during unrelated work. `CLAUDE.md` is not a second copy: it imports this file and adds only what Claude Code alone needs.
