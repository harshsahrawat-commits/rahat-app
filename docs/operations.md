---
purpose: The runbooks for Rahat's hosted services and its development chores (production reads, promotion and undoing a migration, types, deployments and the two addresses, backups, the wipe, the five document buckets, Launching soon and the team's sign-in, the Rahat team's accounts, the robot check on sign-in and the public forms, NextGen's own local stack, memory's copy in Supermemory, Rahat's clock, when Claude does not answer, the checks on the Mac and the repository public by day)
read_when: Before any operation on the hosted project, Vercel or a backup, when regenerating the database types, or when setting up or loading NextGen's local stack
kind: living
verified: 2026-12-21 at 84911e1
---

# Operations

How Rahat's hosted services are read, changed, backed up and recovered, and the development chores that touch them. Every step that changes production follows `CLAUDE.md`, "How a change moves": this file says how, never whether. Production is the Supabase project `buyjohsdepphcghazcdj` (Mumbai), served by Vercel at `userahat.com` (the website) and `app.userahat.com` (the product).

## Reading production

`.mcp.json` gives Claude Code one route to the hosted Supabase project: Supabase's MCP server, scoped to that project, in read-only mode, with only the `docs`, `database` and `debugging` tool groups. It holds no secret; sign in once with `claude mcp login supabase` (or `claude /mcp` → `supabase` → Authenticate). The sign-in asks only for the four read permissions its tools use (`oauth.scopes` in `.mcp.json`; #153). `.claude/settings.json` denies the account-wide claude.ai Supabase connector in this repository, because that one can write. Changing the hosted database is a separate, approved step ("Promoting a migration"), never done through this connection.

Checked on 20 September 2026: queries arrive as the Postgres role `supabase_read_only_user`, which holds no write privilege on any table, cannot create objects in any schema and cannot execute any `security definer` function. To check again, run these through the connection. Both insert zero rows, so neither can change anything even if a refusal ever fails to come:

```sql
-- refused with 25006: cannot execute INSERT in a read-only transaction
insert into public.waitlist select * from public.waitlist where false;

-- refused with 42501: permission denied for table waitlist
set transaction read write;
insert into public.waitlist select * from public.waitlist where false;
```

The role bypasses RLS, so it reads every school's rows. Agents read production through the `production-explorer` agent (`.claude/agents/production-explorer.md`), which has the connection's seven tools and nothing else, and whose instructions say how to keep personal data out of what it reports.

## Promoting a migration

Migrations reach hosted through the Supabase CLI, `supabase db push`, and through nothing else.

Not through the MCP server's `apply_migration` tool: it sends only a name and the SQL, so hosted would record the migration under a version of its own choosing, and the hosted history would stop matching the file names here. Read-only mode withdraws that tool, and `.claude/settings.json` denies it in case the mode is ever dropped. Not through the dashboard SQL editor either, which records nothing.

By a person, in a real terminal window: `supabase login`, then `supabase link --project-ref buyjohsdepphcghazcdj`. Both fail where there is no terminal to talk to (Claude Code's `!` prefix, a script). The link lives in the git-ignored `supabase/.temp/` and holds no secret.

**On the Mac, it is the login that makes this machine able to write**, not the database password (the job below uses the password instead, and no login). The CLI (checked at version 2.117) asks for no password: it has Supabase mint a temporary database role, `cli_login_postgres`, a member of `postgres` that expires in about five minutes, and connects as that over TLS (so it works with "Enforce SSL" on). The login is the owner's whole Supabase account, which can do far more than push a migration. So log in for a promotion and `supabase logout` when it is done. Reads keep going through the read-only connection.

For each promotion, from a clean checkout of the approved commit:

1. `supabase login` (the owner, in a terminal window).
2. `git status` is clean, and `git rev-parse HEAD` is the approved SHA and equals `origin/main` or the PR head.
3. `supabase db push --dry-run` lists exactly the approved migration, with no seeds and no roles. If it lists anything else, or nothing, stop: the history and the repository disagree.
4. Stop for the owner's one approval, naming the SHA and the migration. Check step 2 again after it.
5. `supabase db push`.
6. Check the result over the read-only connection: the new version is in `supabase_migrations.schema_migrations` under the file's own name, and the change itself is there. A second `supabase db push --dry-run` must answer "Remote database is up to date." `GET /api/health` must still answer 200.
7. `gh pr merge --match-head-commit <sha>`.
8. `supabase logout` (the owner), then delete that login's `cli_…` token on the account's Access Tokens page ([supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)). `logout` removes only this Mac's copy; the token stays on the account as a live key until deleted, and the account holds at most 20, after which `supabase login` fails ("User can have up to 20 personal access tokens"), as it did on 6 October 2026 (#265).

First done on 21 September 2026 (#11).

**In a Claude Code project, while production holds no real school data** (`CLAUDE.md`, "Claude Code projects"; the owner, 29 October, 8 December, 12 December and 16 December 2026), the GitHub Actions job "Promote migration" (`.github/workflows/promote-migration.yml`) runs these steps on GitHub's machines, with no line from the owner, no Mac and no thread pressing start. The thread tests the reverse ("The reverse of a migration", below), sends the pull request to the sensitive reviewer and tells the coordinator, who holds other merges to main until it merges. GitHub then starts the job by itself on each event that can make the pull request ready: the reviewer's comment `Claude review of <commit>` (from the owner's account, on a pull request), CI or User journeys finishing green on the pull request, the repository turning public in the morning, and a regular look every 20 minutes, which catches a pull request made a draft, closed, reopened or marked ready (each time every open pull request is looked at, and the ready one whose migration comes first is started; the others follow as each is brought up to date with main). Its first job, "Find a ready migration", holds no password and writes nothing; it hands a pull request on only when it is open into main from this repository, not a draft, not behind main, all three required checks are green and the review clean on its head commit, it changes `supabase/migrations/`, and the job has not yet tried that commit (`readyToStart` in `scripts/promote-migration-lib.mjs`); and no other open pull request's migration was pushed without merging yet, or comes first by its timestamp unless that pull request is a draft (`waitsForAnother`), so one migration is in flight at a time and they reach production in order, which the CLI requires. Anything less waits for the next event, with nothing written on the pull request. A run that waited in the queue looks again when its turn comes, and once more just before the push: if the pull request became a draft or another migration went ahead meanwhile, it does nothing, or just before the push writes that it stood aside, which does not count as a try. Each head commit is tried by itself once (a dry run by hand does not count): after a run that stopped, a new commit gets a new try, or the thread starts the same commit again by hand. A thread that must hold a migration back keeps its pull request a draft. Started by hand, the job takes a pull request and commit, or a dry run:

```
gh api -X POST repos/harshsahrawat-commits/rahat-app/actions/workflows/promote-migration.yml/dispatches \
  -f ref=main -f 'inputs[pr]=<number>' -f 'inputs[sha]=<full head commit>'
```

It starts by itself because a Claude thread's own safety check would not start a production push without the owner's line in that thread, so until 16 December 2026 every migration waited on the owner again.

The job runs its scripts from main (`scripts/promote-migration.mjs`, its rules in `scripts/promote-migration-lib.mjs`) and only reads the pull request's `supabase/` folder. Before it touches production it checks everything again itself: the repository is public; the pull request is open against main, from this repository, its head is the named commit and it is not behind main; Quality gates, RLS integration and User journeys (GitHub Actions' own) are green on that commit (journeys skipped because the pull request was last pushed while the repository was private count as passed, as they do for main's ruleset; Quality gates and RLS integration must have run); a comment by the owner's account begins `Claude review of <that commit>` and says "No findings.", written "By the reviewer thread." or "By a second session.", or carried over (`code-review.md`) from such a review, and no review in that line has findings; and the pull request adds exactly one migration and its reverse and changes no other migration. A finding settled without a new review (a pre-existing bug with its issue open, a corner case after four reviews) does not pass the job: the commit needs a review that says "No findings.", so the thread pushes its next commit and asks for one, or takes the Mac route below. The job cannot tell the sensitive reviewer from the routine one, so sending a migration to the sensitive reviewer stays the thread's part, as does testing the reverse. Then it runs step 3 (the dry run lists exactly that migration, no seeds, no roles), step 2 again, step 5, and step 6 (a second dry run finds production up to date, which it can only be with the new version in the history, and `/api/health` answers 200), and writes the result on the pull request. The thread then merges at once, locked to that commit (step 7), and the coordinator lets other merges through again. Steps 1, 4 and 8 fall away: the job logs in to no Supabase account. It connects to the Session pooler as the `postgres` role with the database password, which is a secret of the GitHub environment `production-database` (not `production`: environment names ignore case, and Vercel's deployments already use `Production`); that environment opens only to runs from main, and the job is skipped while the repository is private, because GitHub then drops environment protections on the owner's plan. The CLI encrypts the connection but does not check the server's certificate, whatever `sslmode` says (checked with CLI 2.122.1 on 12 December 2026), so the job trusts the network between GitHub and Supabase not to pose as the database. If the job stops before the push, production is unchanged: the thread reads why, puts it right and starts it again. If the push itself fails, production may hold part of the migration: stop, and attempt no repair alone. One push at a time: runs that wait behind a running one queue in order and none is dropped (`queue: max`); when two events hand over the same commit, the second finds the first's result on the pull request and does nothing. The result comment on the pull request is how the thread learns the outcome. With `-f 'inputs[dry_run]=true'` the job stops after the dry run, and with that and no pull request it only checks its connection, from main's own folder.

The owner sets the job up once (12 December 2026): in GitHub, Settings → Environments → New environment `production-database`, "Deployment branches and tags" set to the branch `main` alone, and the environment secret `SUPABASE_DB_PASSWORD`, the production database password (it cannot be read back: reset it in Database → Settings if nobody has it; nothing in the app uses it). A run without it stops at the dry run and says so. The job runs on the owner's standing go of 8 December 2026 and their decisions of 12 and 16 December 2026 to end the line; if a thread's own rules still want the owner's word before a change to production, it keeps the pull request a draft, asks for one line in its thread ("Go: push migration <name> to production from commit <sha>."), which the owner can send at any time and from any device, and starts the job by hand after it.

**The Mac route stays as the fallback**, for when the job cannot run (GitHub down, the repository private and the push unable to wait for the morning): the thread runs these steps itself, on the Mac through Remote Control, with three differences. Steps 1 and 8 are skipped: the owner keeps the CLI signed in on the Mac between promotions, with everything that login can do. Step 4 is the owner's one line, asked for once the Mac session is waiting: the thread starts the Mac session, which runs steps 2 and 3 and then waits. Only then does the thread post in its own thread the owner's line, ready to copy ("Go: push migration <name> to production from commit <sha>."), and ask the coordinator to point the owner to it. The owner sends it in that thread, where it reaches the waiting session as the owner's own message, and the session runs step 2 again, then steps 5 and 6. A line sent before the session starts does not count: it reaches the session only as a quote inside the thread's brief, and the session declines to push (found 8 December 2026, #1260); no file on the Mac can switch that off. It stops without pushing if step 2 does not show the commit the line names, if the dry run lists anything but that migration, or if the pull request is no longer up to date with main. And before step 3 the migration's reverse is tested on the local stack or the cloud's.

Either way, main is held from the start of the push until the merge, which is locked to that commit, and the thread tells the owner afterwards what went live. The day real school data enters production, the owner's approval of one exact commit returns: the job's automatic triggers (`issue_comment`, `workflow_run`, `public` and `schedule`: every trigger but `workflow_dispatch`) come out of the workflow, and a thread starts the job by hand, or a person runs the steps as written, only after the owner's own line naming the migration and the commit.

Never `supabase db reset --linked` or `supabase migration down --linked`, which both erase the hosted database (below), and never `--include-seed`, which would load the fake local data; `.claude/settings.json` denies all three to Claude Code (#414), the reset under every flag that can name the hosted database (`--linked`, `--db-url`, and the `--remote` and `--project-ref` of newer CLI versions). The same file makes every `supabase migration repair` and every `supabase db push` with `--include-all`, `--include-roles` or `--db-url` ask first, even in auto mode, and allows exactly `supabase db push --dry-run` and `supabase db push`, so a promotion runs with no press of Allow on the Mac (the owner, 8 December 2026). The job above is not a Claude Code session, so none of these rules reach it: its own checks hold it. That allow holds in every Claude Code session in this repository, outside a project too: the conditions above, and outside a project the approval "Production write" in `CLAUDE.md` asks for, are then kept by the session following its rules, not by a prompt. The owner accepted that while production holds only made-up data, every migration having a tested reverse. When real school data enters production, remove those two allow rules and put `"Bash(supabase db push*)"` back under `ask`, so every push asks first again. Those rules match the command as it is usually written. They are a second check, not a security boundary.

### The reverse of a migration

Supabase has no down migration that undoes one change. `supabase migration down --linked` and `supabase db reset --linked` both drop every object in the database and replay the migrations and the seed, which on hosted would erase every school's data and load the fake local data (Supabase CLI 2.122, read through Context7 on 29 October 2026). So the undo is written by hand: `supabase/reverse/<version>_<name>.sql`, beside its migration in the same pull request, undoes exactly that migration and nothing else. It sits outside `supabase/migrations/`, so neither `supabase db reset` nor `supabase db push` ever runs it, and it has no entry in the checksum manifest.

It is tested on the local stack, with `<previous>` the version just before the new migration:

1. `supabase db reset --version <previous> --no-seed`, then `supabase db dump --local -f before.sql`.
2. `supabase migration up`, which applies the new migration; then run the reverse against the local database with `/opt/homebrew/opt/libpq/bin/psql -X -v ON_ERROR_STOP=1 -f supabase/reverse/<version>_<name>.sql postgresql://postgres:postgres@127.0.0.1:54322/postgres`; then `supabase db dump --local -f after.sql`. `diff before.sql after.sql` must show nothing.
3. Run the migration's own file again the same way, to show it still applies after its reverse; then `supabase db reset` brings the stack back to normal.

To undo a promoted migration, copy its reverse to a new migration file with a fresh timestamp and promote that through the steps above, so the hosted history keeps matching the files and no finalized migration is edited (`CLAUDE.md`, "Database"). A reverse brings back structure, not rows: rows a migration deleted or changed come back only from the daily backup ("Backups and recovery"), losing up to a day.

## Backups and recovery

Checked on 21 September 2026, in the Supabase dashboard (Database → Backups, Database → Settings, Billing) and over the read-only connection. The hosted project is on the Pro plan, Micro compute.

- **The database is backed up once a day**, at about 23:53 UTC, which is 05:23 in India, and the last seven backups are kept. They are physical backups: they can be restored, not downloaded. So the worst case is the loss of a whole school day (#43, now on the first-school checklist, #135).
- **Point-in-time recovery is off.** It is a paid add-on that would replace the daily backups.
- **Uploaded files are in no backup.** A restore brings back each file's entry but not the file, so restored documents cannot be opened (the drill below). A second copy at another company is built into Rahat's clock (`lib/file-copy/clock.ts`, `docs/second-copy-of-files-plan.md`) and does nothing until its nine `FILE_COPY_*` settings are set (`.env.example`); it is not running on hosted yet, so until it is, the files are in no backup (checklist #135, from #42).
- **Every backup lives inside the project.** Deleting the project deletes them.
- **"Restore to new project"** (Database → Backups) makes a separate project from any of the seven, without touching production. The new project costs money while it exists. It was rehearsed on 30 September 2026 (below).
- Restoring in place makes the project unavailable while it runs. It has never been tried.

Other settings read on 21 September: "Enforce SSL on incoming connections", off when first read, has since been switched on (#44), and the database accepts direct connections from any address, a choice recorded on #44; the spend cap is on, which keeps the bill fixed but lets Supabase make the project unresponsive or read-only if the organisation exceeds its included quota (#45); there are no edge functions, scheduled jobs, database webhooks or `pg_net` calls, which matches the repository.

To check the database side again without the dashboard, over the read-only connection:

```sql
-- archiving should be on, with no failures and a recent last_archived_time
select archived_count, last_archived_time, failed_count from pg_stat_archiver;
```

That shows changes are being shipped to Supabase's backup store. Only a restore shows that a backup can be brought back.

### The restore drill, 30 September 2026

The owner worked in the dashboard and the terminal. Production was only read, over the read-only connection. The full record is on #7.

- **Backup used:** the daily backup of 29 September, 23:54:42 UTC (05:24 India time on 30 September), the newest at the time.
- **Time:** "Restore to new project" was pressed at 13:58 to 13:59 India time, into `rahat-restore-drill-2026-09-30` (ref `xknidocwzsyjgbiyrpgs`, Mumbai, the same region as production). It was usable at about 14:05 to 14:08: **about 6 to 10 minutes from click to usable** for this small database. The owner deleted it at about 14:45.
- **What came across**, checked against production as it was at the backup:
  - 37 migrations, newest `20260922180000`. That is right: production's 38th and 39th were applied after the backup, on the morning of 30 September.
  - All 28 tables of that time, each with exactly production's row count (for example schools 5, staff 5, students 23, documents 27, events 238).
  - The contents, not just the counts: an md5 fingerprint of every row of `events`, `students`, `documents`, `schools`, `student_claims`, `waitlist` and the global `vocab` rows was identical on the drill and on production. `staff` was left out, because migration `20260929120000` added columns to it after the backup.
  - The 5 sign-in accounts, and the `documents` bucket with its 27 file entries.
- **What did not come across, or had to be done by hand.** Each is a step in "Making a restored project production".
  1. The files. All 27 entries were listed, but downloading one answered "The resource was not found". A restored Rahat shows documents that cannot be opened.
  2. The database password chosen when creating the project was refused. It had to be reset in Database → Settings.
  3. There was no secret API key. One had to be created.
  4. Sign-in settings came back as Supabase's defaults: Site URL `http://localhost:3000`, an empty redirect list, custom SMTP off (so codes would reach only the project's team members) and "Allow new users to sign up" on. A real sign-in was not tried; these settings already show why it would fail.
  5. Connecting. The direct address `db.<ref>.supabase.co` is IPv6-only, and the owner's network has no IPv6. The Session pooler (`aws-0-ap-south-1.pooler.supabase.com:5432`, user `postgres.<ref>`) worked, with the server certificate checked against Supabase's CA.

The wipe script and its `pg_dump` backup step were rehearsed on the drill project as well ("Wiping test-era data").

### Making a restored project production

For a real recovery, after "Restore to new project" (same region, Mumbai). Each step comes from the drill (#7), "Hosted settings read in the dashboard" or the repository's own settings. While the old project can still be opened (a restore to a new project leaves it in place), copy steps 2 to 4 from its Authentication pages: it is the only full record of them. Keep this order: the first step closes the door, and the app is pointed at the new project only once its schema is complete.

1. **Sign-ups off, first.** Authentication → Sign In / Providers → "Allow new users to sign up" OFF. A restored project comes back with it on; Rahat keeps it off (`enable_signup = false` under `[auth]` in `supabase/config.toml` says why).
2. **Sign-in email.** Authentication → custom SMTP on, through Resend, sending from `no-reply@mail.userahat.com`, with a Resend API key as the password (the `RESEND_API_KEY` notes in `.env.example`). The SMTP host, port, username and sender name were never recorded: copy them from the old project, or from Resend's SMTP settings page. Authentication → Rate Limits → emails per hour 150.
3. **Site URL and redirect URLs.** Authentication → URL Configuration. Production's own values were never written down (#4). Copy them from the old project; if it cannot be opened, use what Rahat needs (a choice, not a record): Site URL `https://app.userahat.com`, and `https://app.userahat.com/**` in the redirect list. Only an emailed link uses them, and no Rahat email carries one today: sign-in emails carry a code, and welcome emails have no link. Write the values used into "Hosted settings read in the dashboard".
4. **Email templates and the code.** Authentication → Emails: paste `supabase/email-templates/magic-link.html` into Magic Link (subject "Your Rahat sign-in code"), `confirm-signup.html` into Confirm signup (subject "Welcome to Rahat: your sign-in code") and `email-change.html` into Change email address (subject "Your code to change your Rahat email"). Then Authentication → Sign In / Providers → Email: OTP expiration 600 seconds, length 6, and Secure email change off.
5. **Database password.** Database → Settings → reset it.
6. **Keys.** Settings → API keys: create a secret key, and note the publishable key and the project's new address, `https://<new-ref>.supabase.co`.
7. **The documents bucket.** Run `supabase/storage/documents_bucket.sql` by hand in the dashboard SQL editor. It is safe to run again. The bucket comes back with the backup, but the drill did not check its two policies ("The documents bucket").
8. **The other dashboard settings.** Compare the new project with "Hosted settings read in the dashboard", and switch "Enforce SSL on incoming connections" on (#44). The drill did not check these.
9. **The repository, in one pull request.** Replace `buyjohsdepphcghazcdj` with the new ref in `.mcp.json`, `.env.example` and this file. (`lib/supabase/session-cookies.test.ts` uses the old ref only as a sample cookie name.) Then sign the read-only connection in again if asked (`claude mcp login supabase`).
10. **Missing migrations.** The owner, in a terminal: `supabase login`, then `supabase link --project-ref <new-ref>`, then `supabase db push --dry-run`. Every migration applied after the backup is missing (the drill had 37 of production's 39), and the dry run must list exactly those. Apply them through "Promoting a migration", then `supabase logout`.
11. **Vercel, Production only.** Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (type Config) and `SUPABASE_SECRET_KEY` (type Secret, which cannot be edited: delete it and create it again) to the new project's values. Never on Preview ("Deployments").
12. **Redeploy Production**, because a changed variable reaches only the next build.
13. **Verify.** `GET https://app.userahat.com/api/health` answers 200 with both checks `ok`. `production-explorer` compares the migrations and row counts with the last known numbers, and a second `supabase db push --dry-run` answers "Remote database is up to date." Then sign in at `app.userahat.com/sign-in/team` (or `/sign-in`, once Rahat has launched) with an account the backup holds, which tests the email, the templates and the sign-up switch together. If the backup holds no account (any backup taken after the wipe of 30 September 2026 and before the first school is loaded, #8), skip the sign-in and say so on the issue: the health check and the read-only comparison are then the evidence, and steps 2 to 4 stay untested. Never create an account on production just to test it; that is a production write and needs its own approval. Record the restore and its timings on an issue.

**What cannot be recovered.** Uploaded files: their entries come back but the files do not, so those documents must be uploaded again (#42, now on #135). Everything written after the backup, up to a school day (#43). Keep the old project until the new one is verified and the owner agrees: its own backups are deleted with it.

## Wiping test-era data

`scripts/wipe-school-data.mjs` clears one project of everything a school put there (#8): every stored file in the five Storage buckets (`BUCKETS` in `scripts/wipe-school-data-lib.mjs`: `documents`, `admission-documents`, `school-guides`, `workspace-files` and `board-circulars`, #248), every row in every `public` table except the global `vocab` rows and the product's own tables (`PRODUCT_TABLES` in `scripts/wipe-school-data-lib.mjs`: the library of modules, `rahat_modules`, which only a module's own migration fills), and every sign-in account. The schema, the migration history, the buckets and their policies stay. The script refuses a project where one of the five is missing, or where a bucket it does not know exists, since its check afterwards would not look there; a test fails `npm test` when a migration creates a bucket `BUCKETS` does not name.

**It ran once on production**, on 30 September 2026 at about 20:10 India time, at commit `e8a220d`, with the owner's approval, after architecture step 4b and before step 5a. It copied the 27 stored files (13,314,184 bytes) to `~/rahat-wipe-blobs` and removed them, emptied the 35 `public` tables, put the 22 global `vocab` rows back with the same fingerprint, and deleted the 5 sign-in accounts; its own check and an independent read-only check both passed. The report and both checks are on #8. Before that it was rehearsed on the local stack (PR #180) and on the restore-drill project (#7). Any further run is a new production write with its own approval.

**Left behind:** 23 expired sign-in handshake rows in `auth.flow_state`. The script deletes accounts through the Auth admin API, and that table has no link to `auth.users`, so they stay. They cannot be used to sign in and hold no school data. On 1 October 2026 the owner decided to remove them as their own approved operation (#8); see "Removing leftover sign-in handshakes" below.

How it works, so a review can check it. The report comes first and is read-only. The destructive run downloads every object of every bucket, each into its own folder under `--keep-blobs`, before removing any (uploaded files are in no backup), then runs one `truncate` over every `public` table in one transaction, with the global `vocab` rows set aside and put back inside it (`vocab` references `schools`, so it cannot be left out of the statement). `truncate` fires no row triggers, which is how the `events` and `consents` no-delete floors are passed without disabling anything; a `delete` is refused by them, and so is deleting a school, because its ledger rows cascade. Accounts go through the Auth admin API. Then the script re-reads everything and exits non-zero if any table other than `vocab` and the product's own has a row, an account or an object remains, or `supabase_migrations.schema_migrations` differs from before. It also stops if a `public` table carries a TRUNCATE-level trigger, which would fire inside that statement; pg_cron's own trigger on `cron.job`, on every Rahat database, is outside `public` and does not count, and the check afterwards does not count a row in `clock_runs`, which the hourly clock can log while the wipe runs (#1449; checked on a real database in `scripts/wipe-school-data.integration.test.ts`). The refusals, the statement and the comparison are pure functions in `scripts/wipe-school-data-lib.mjs`, tested in `scripts/wipe-school-data.test.ts`.

It cannot be aimed at the wrong database by mistake: `--local` is required for a local address and refused for a hosted one, and `--project-ref` must match both `SUPABASE_URL` and `DATABASE_URL`. Every database write (the truncate and the vocab put-back) goes over `DATABASE_URL` as the migrations' role, because `service_role` has no grant on the structure tables; files and accounts go through the Storage and Auth admin APIs with `SUPABASE_SECRET_KEY`.

**Rehearsal on the local stack**, which is how the script's PR was verified and what to repeat before any hosted run:

```sh
supabase db reset
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_SECRET_KEY=$(supabase status -o env | sed -n 's/^SERVICE_ROLE_KEY="\(.*\)"/\1/p')
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
npm run wipe:test-data -- --local --report
npm run wipe:test-data -- --local --apply --i-understand-this-deletes-everything --keep-blobs /tmp/rahat-wipe-blobs
supabase db reset
```

Type `WIPE LOCAL` when asked; the script's "Verified" line and exit code 0 are the check. The last `supabase db reset` puts the local development data back.

**The hosted run** is a production write, so "How a change moves" in `CLAUDE.md` applies in full: one approved operation, at one exact commit, with the backup taken first. The owner runs it in their own terminal and logs in nowhere new: the two secrets are the database password (it cannot be read back: if you do not have it, reset it in Database → Settings, as was done on 30 September, #8) and the secret API key (Settings → API keys). Never paste the database password, the secret API key, or a `DATABASE_URL` that contains a password into a chat or an issue. The script's report prints the address with the password removed, so it may be pasted. An agent's own reads of production still go through the read-only connection, never through this script.

1. **Commit.** After `git fetch`, `git status` is clean and `git rev-parse HEAD` equals `git rev-parse origin/main`, a commit that contains `scripts/wipe-school-data.mjs` as reviewed; the approval names this SHA.
2. **Inputs.** In the terminal:

   ```sh
   export SUPABASE_URL=https://buyjohsdepphcghazcdj.supabase.co
   export DATABASE_URL=postgresql://postgres.buyjohsdepphcghazcdj@aws-1-ap-south-1.pooler.supabase.com:5432/postgres
   printf 'Database password: '; read -rs PGPASSWORD; echo; export PGPASSWORD
   printf 'Secret API key: '; read -rs SUPABASE_SECRET_KEY; echo; export SUPABASE_SECRET_KEY
   export PGSSLROOTCERT="$HOME/<Supabase's CA file>"
   export PGSSLMODE=verify-full
   ```

   - Each `read` waits for you to paste the value; nothing shows as you type.
   - `DATABASE_URL` is the Session pooler address from Database → Connect, with no password in it. Copy the host for the project in hand: production's is `aws-1-ap-south-1`, the drill project's was `aws-0-ap-south-1`. The direct address, `db.<ref>.supabase.co`, is IPv6-only, and the owner's network has none.
   - The password goes in `PGPASSWORD`, which both the script and `pg_dump` read, so it is never inside `DATABASE_URL`, on screen or in the shell history. On 30 September the password was inside `DATABASE_URL`; this form was rehearsed on the local stack on 1 October 2026: the script's report, a full `--apply` run and `pg_dump` all read `PGPASSWORD`, and each refuses a wrong one.
   - Download Supabase's CA certificate from the same Connect page and keep it outside the repository. The script checks the server against it through `PGSSLROOTCERT`; `pg_dump` also needs `PGSSLMODE=verify-full`, because by default it does not check the server. Never add `?sslmode=` to `DATABASE_URL`: the script's database library then drops the CA (checked 1 October 2026). If the report says "server certificate not verified", `PGSSLROOTCERT` is missing: stop.
   - Never `echo $DATABASE_URL`. The script itself never repeats an address: a refusal names the setting that is wrong, and the report prints `DATABASE_URL` and `SUPABASE_URL` with any password removed (#182, fixed 1 October 2026).
3. **Backup first.**

   ```sh
   /opt/homebrew/opt/libpq/bin/pg_dump -Fc "$DATABASE_URL" -f "$HOME/rahat-before-wipe-$(date +%F).dump"
   ```

   It comes from `brew install libpq`, which does not put `pg_dump` on the PATH, so use the full path. It must be version 17 or newer (18.6 on 30 September: exit 0, 886 KB). The dump stays in your home folder, outside the repository, and is never committed. The uploaded files are the script's own copy, made in step 6 before anything is removed.
4. **Report.** `npm run wipe:test-data -- --project-ref buyjohsdepphcghazcdj --report`. Its first lines show the address without a password (`postgres.<ref>@<pooler host>:5432/postgres`) and `current_user` `postgres`. Paste the report on the issue; the counts it shows are what the approval covers.
5. **The one approval**, immediately before the run, naming the commit SHA from step 1, `scripts/wipe-school-data.mjs` and the project ref. On 30 September it read: "I approve running scripts/wipe-school-data.mjs at e8a220d against buyjohsdepphcghazcdj." A new commit on `main` in between voids it: start again from step 1.
6. **Run.** `npm run wipe:test-data -- --project-ref buyjohsdepphcghazcdj --apply --i-understand-this-deletes-everything --keep-blobs ~/rahat-wipe-blobs`, and type `WIPE buyjohsdepphcghazcdj` when asked. The script prints the table list, downloads and removes the files, truncates, deletes the accounts and verifies. It ends with "Verified" and exit code 0; 1 means it refused or failed, 2 that its own check failed. If it stops part-way, stop too and diagnose from its output: storage is removed before the database step, and its copies are in the `--keep-blobs` folder. On a project restored from a backup the file entries come back without their files, so the first download fails ("not found") and the run stops before removing anything (#7). The drill cleared such entries with a separate one-off command, tested locally first; the script never removes a file it could not copy.
7. **Check again over the read-only connection** (`production-explorer`), as on 30 September:
   - every `public` table has 0 rows except `rahat_modules`, which keeps the rows it had, and `vocab`, which has the same number of global rows and the same md5 as the report in step 4, computed exactly as the script does, with the session time zone UTC (Supabase's default): `select count(*)::int as rows, md5(coalesce(string_agg(to_jsonb(v)::text, '|' order by id), '')) as fingerprint from public.vocab v where school_id is null;`
   - `auth.users`, `auth.identities`, `auth.sessions`, `auth.refresh_tokens` and `auth.one_time_tokens` are 0;
   - `storage.objects` is 0 for each of the five buckets, and each is still there with `public = false`;
   - `supabase_migrations.schema_migrations` has the same count and newest version as the report;
   - the triggers `events_no_delete` and `schools_seed_staff_kinds` are present and enabled, and `events_id_seq` is restarted;
   - `GET /api/health` still answers 200.

   Report `auth.flow_state` separately: the script does not clear it, so its leftovers are removed afterwards (next section). Paste the script's output and this check on the issue; close it only when every leftover is resolved.
8. **Clean up.** `unset DATABASE_URL PGPASSWORD SUPABASE_SECRET_KEY SUPABASE_URL PGSSLMODE PGSSLROOTCERT`, or close the terminal. If the password was ever shown anywhere, reset it in Database → Settings, as was done on 30 September (#8, #182).


### Removing leftover sign-in handshakes

`auth.flow_state` keeps one row per sign-in handshake and has no link to `auth.users`, so a wipe that deletes the accounts leaves their handshakes behind (23 after the run of 30 September 2026). `scripts/remove-orphan-flow-state.sql` removes only handshakes whose user no longer exists, created more than a day ago, in one transaction, and only if exactly the expected number match; otherwise it removes nothing. It was rehearsed on the local stack on 1 October 2026 with planted rows: it refused with no number, a wrong number and a non-number, and with the right number removed only the leftovers, keeping a real user's handshake and a fresh one. No separate backup is taken: the rows cannot be used, and the daily backup holds them.

1. **Commit.** As in the wipe's step 1: after `git fetch`, `git status` is clean and `git rev-parse HEAD` equals `git rev-parse origin/main`, at a commit that contains the script.
2. **Count, read-only** (`production-explorer`): `select count(*) from auth.flow_state f where f.created_at < now() - interval '1 day' and (f.user_id is null or not exists (select 1 from auth.users u where u.id = f.user_id));` gives the expected number.
3. **Connection.** Only the database settings of the wipe's step 2: `DATABASE_URL` (the Session pooler address, no password), `PGPASSWORD` read with `read -rs`, `PGSSLROOTCERT` and `PGSSLMODE=verify-full`.
4. **The one approval**, naming the commit SHA from step 1, the script, the expected number and the project ref.
5. **Run**, with the number from step 2:

   ```sh
   /opt/homebrew/opt/libpq/bin/psql -X -v expected=23 -f scripts/remove-orphan-flow-state.sql "$DATABASE_URL"
   ```

   It prints the count before, "Removed 23 leftover sign-in handshakes", the count after and `COMMIT`, and exits 0. Any other outcome prints "Refused", changes nothing and exits 3: stop and diagnose.
6. **Check again, read-only:** the count from step 2 is 0, `auth.users` is unchanged, and `GET /api/health` answers 200. Paste the run's output and the check on the issue.
7. **Clean up** as in the wipe's step 8.

## The documents bucket

**Parked.** Since 2 October 2026 nothing in the app uses this bucket: the paperwork pipeline that wrote to it was cut off from Rahat and parked (#210), and its code is kept at the git tag `ingestion-pipeline-parked`. Since step 2 of #210 the file creates the bucket and **drops both policies**, so nobody signed in reads or uploads a file; the bucket and any files stay, private. On hosted, the owner ran the file's two `drop policy if exists` lines by hand in the dashboard SQL editor on 2 October 2026, right after migration `20261002120000` was promoted; a read-only check then found no storage policy at all, the bucket still there and private, and no files in it. The table and paragraphs below describe the two policies as they were; to bring them back, take the file from the tag, and rewrite their condition first: they called `has_original_kind()`, which the access rule's tidy-up (migration `20261003230000`, #64) dropped, so as they were they would no longer run. File paths under `lib/ingestion/` are in that tag.

**What it is.** One private Storage bucket, `documents`, holding the original photographs and scans that document capture turns into records. Every file lives at `{school_id}/{document_id}/original.<ext>` (`lib/ingestion/path.ts`), so the first folder is the school that owns it.

**Where it is defined.** `supabase/storage/documents_bucket.sql` is the one piece of schema that is not a migration. It creates the bucket as private (`public = false`: a public bucket would serve files at an address anyone can open, bypassing the policies) and two policies on `storage.objects`, both for `authenticated`, both limited to `bucket_id = 'documents'` and to `public.has_original_kind()` of the school in the first folder:

| Policy | Allows |
| --- | --- |
| `documents read own school` | select: the admin, principal, teacher, office and counsellor of the school read its files |
| `documents insert own school` | insert: they upload only into the school's own folder |

`has_original_kind()` (migration `20261001120000`, step 5a) is true for a staff row on one of the five original kinds of account, the same kinds the `documents` and `document_links` rules admit. Until step 5a the two policies asked `is_member()`, which every staff row passes, so staff on the Accounts, Medical, Transport and school-added kinds could read every scan and upload into the folder (#187). Parents have no staff row, and access does not yet follow `staff.left_on` (#64). There is deliberately no update or delete policy: a stored file is write-once evidence. Removing files is an operator's job with the secret key, as `scripts/wipe-school-data.mjs` does.

The parked pipeline's Storage calls (capture, the document pipeline, the crop view) all ran as the signed-in person, so without the bucket and both policies every document feature failed. The file is safe to run again: it upserts the bucket (`on conflict (id) do update set public = false`) and drops each policy before creating it.

**Two tests hold it in place.** `supabase/storage.policy.test.ts`, part of every `npm test`, checks its shape: private, every policy scoped to the school's folder, select and insert only. The tenant-isolation suite (`supabase/rls.integration.test.ts`) builds a stand-in `storage` schema after the migrations, replays the file verbatim and proves one school can neither read nor write another school's files.

### How it is applied

| Where | How |
| --- | --- |
| Local stack | Automatically: `supabase/config.toml` lists it first in `[db.seed].sql_paths`, so `supabase start` and `supabase db reset` replay it. |
| CI | The `RLS integration` job replays it onto the suite's stand-in `storage` schema. |
| Hosted | By hand, in the dashboard SQL editor, which records nothing. On 22 September 2026 production had exactly these two policies with the file's names and conditions (#14), and after the wipe of 30 September the bucket was still there, private, with 2 policies in `storage` (#8), both still asking `is_member()`. Step 5a's version must be run there after its migration is promoted, because the policies call `has_original_kind()`, which the migration creates. Running it on hosted is a production write: one approval naming the commit, as `CLAUDE.md` requires, with a backup taken first ("Backups and recovery"). Afterwards the read-only check below must show both policies calling `has_original_kind`. |
| A restored project | The bucket and its file entries come back; the files do not (#7). Run the file by hand ("Making a restored project production"). |

Not set on the bucket yet: a size limit and a list of allowed file types. The parked pipeline accepted JPEG, PNG, HEIC and PDF up to 15 MB (`lib/ingestion/documents.ts`); the bucket enforces neither (#46).

Read-only check of hosted, over the read-only connection:

```sql
show supautils.policy_grants;
select policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'storage';
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'documents';
```

### Promoting it to a migration (#14)

The file's header says it cannot be a migration because the `postgres` role cannot manage policies on `storage.objects`. That is wrong: `supautils.policy_grants` lists `storage.objects` and `storage.buckets` for `postgres`, checked on the local stack on 19 September 2026 and on hosted, read-only, on 22 September (#14). Hosted's policy names match the file, so a migration would replace the two policies rather than add duplicates. It has not been done because the next `supabase db push` would run it on production. When it is done:

1. Check first whether the grant also covers `cli_login_postgres`, the temporary role `supabase db push` connects as ("Promoting a migration"). A dry run does not show this.
2. Add a new timestamped migration with the same SQL, and the bucket's size limit and allowed file types if #46 is done with it. Point `supabase/storage.policy.test.ts` at the migration, and make the tenant-isolation suite create its stand-in `storage` schema before the migration loop instead of after.
3. Remove the file from `sql_paths` in `supabase/config.toml`, and update `CLAUDE.md` and this section.
4. Promote it like any migration ("Promoting a migration").

## The admission documents bucket

**What it is.** One private Storage bucket, `admission-documents`, holding the files parents upload with a school's public admission form: the child's photo, birth certificate, latest report card and Transfer Certificate (docs/admissions.md, step 4), and on an entry-level form the proof for each claim made: address, a parent's studies, first or second child, single parenthood or community (step 14). Every file lives at `{school_id}/{application_id}/{kind}-{n}.{jpg|png|pdf}`, and each one that arrived is recorded in `admission_application_documents`.

**Where it is defined.** Unlike the `documents` bucket, it is created by a migration (`20261005180000_admission_documents.sql`): private, 10 MB a file, JPEG, PNG or PDF only. Before it was promoted, a read-only check of hosted found that the `postgres` role, which `supabase db push` acts as, holds insert on `storage.buckets` and select on `storage.objects`. The tenant-isolation suite builds its stand-in `storage` schema before the migrations for this reason.

**Who reads and writes it.** It has no policy on `storage.objects`, on purpose: nobody signed in, and no visitor, reads, lists or writes it directly. A file goes in only through a one-time upload link that Rahat's server makes with the secret key (`createSignedUploadUrl`) for an application sent in the last two hours, and such a link never overwrites. Files come out only through links that work for ten minutes, which the server makes for an application's page after the person's own permissions have read the application (step 7 of `docs/admissions.md`). Like every stored document, a file is write-once: there is no update or delete path. Removing files is an operator's job with the secret key; the test-data wipe copies and empties this bucket with the others (#248).

**Backups.** A database backup brings back the bucket's entry and the `admission_application_documents` rows, not the files (#7).

Read-only check of hosted, over the read-only connection:

```sql
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'admission-documents';
select count(*) from storage.objects where bucket_id = 'admission-documents';
select policyname from pg_policies where schemaname = 'storage';
```

## The school guides bucket

**What it is.** One private Storage bucket, `school-guides`, holding the files a school's admin uploads for its welcome guide: each Class's book list, as one PDF or up to three photos (docs/admissions.md, step 10). Every page lives at `{school_id}/book-lists/{class_level_id}/{list_id}-{n}.{jpg|png|pdf}`, and each one that arrived is recorded in `class_book_lists`; the newest list of a Class is its book list, and the earlier ones stay as its records. It also holds the school's year planner, which the admin uploads so Rahat can read the school calendar from it (`20261030140000_school_calendar.sql`): up to three pages a planner, at `{school_id}/calendars/{session_id}/{file_id}-{n}.{jpg|png|pdf}`, each one that arrived recorded in `calendar_files` by `record_calendar_file`, which checks the admin again and each file's name, type and size. The admin uploads it on School set-up's Calendar page (`app/[school]/admin/calendar/Planner.tsx`); the server then reads the pages back with the secret key so that Rahat can read them (`readPlanner` in `app/actions/setup-calendar.ts`).

**Where it is defined.** Created by a migration (`20261006140000_welcome_guide.sql`), like `admission-documents`: private, 10 MB a file, JPEG, PNG or PDF only.

**Who reads and writes it.** It has no policy on `storage.objects`, on purpose: nobody signed in, and no visitor, reads, lists or writes it directly. A page goes in only through a one-time upload link that Rahat's server makes with the secret key (`createSignedUploadUrl`) for the school's admin, after the admin's own read has found the Class, and such a link never overwrites. `record_book_list` then records the pages, checking the admin again and each file's name, type and size. Files come out only through links that work for ten minutes, which the server makes after the person's own read has found the list: the admin's page through the table's rules, a parent's guide through `parent_welcome_guides()`, which gives a parent only the newest list of their own child's Class (docs/admissions.md, step 11). A file is write-once: there is no update or delete path, so a wrong list is replaced by uploading the right one, and stays among the earlier lists. Removing a Class, which School set-up allows only while it has no Sections, removes the records of its book lists with it, and their files stay in the bucket. Removing files is an operator's job with the secret key; the test-data wipe copies and empties this bucket with the others (#248).

**Backups.** A database backup brings back the bucket's entry and the `class_book_lists` rows, not the files (#7).

Read-only check of hosted, over the read-only connection:

```sql
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'school-guides';
select count(*) from storage.objects where bucket_id = 'school-guides';
select policyname from pg_policies where schemaname = 'storage';
```

## The workspace files bucket

**What it is.** One private Storage bucket, `workspace-files`, holding every file of documents' core (`docs/documents.md`): a member of staff's uploads into their Workspace at `{school_id}/uploads/{user_id}/{file_id}.{ext}`, and the files Rahat's server stores itself, such as an issued document's PDF, an example report card, and the school's logo and the board's logo at `{school_id}/logos/{file_id}.{png|jpg}` (School set-up › Documents sends the picture to the server, which turns it upright, fits it within 800 pixels and stores it with the secret key). Each file that arrived is one row in `files`, with its size, type and SHA-256 fingerprint. The one exception is a school's onboarding case file: what the Rahat team uploads into a case is kept at `{school_id}/case/{case_id}/{file_id}.{ext}` and recorded in the case itself (`case_files`, with the same size, type and fingerprint), never in `files`, so nothing the school's staff can read lists it (`docs/adapting-plan.md`, section 5.1).

**Where it is defined.** Created by a migration (`20261101200000_documents_core.sql`), like `admission-documents`: private, 25 MB a file; PDF, JPEG, PNG, WebP, Word, Excel, PowerPoint (new and old formats), text and CSV.

**Who reads and writes it.** It has no policy on `storage.objects`, on purpose: nobody signed in, and no visitor, reads, lists or writes it directly. A file goes in only through a one-time upload link that Rahat's server makes with the secret key, and `record_upload` then records it from the storage row at the person's own path; the server records its own files with `record_server_file`. Files come out only through short-lived links the server makes after the person's own read of the `files` row (`file_readable`), or are read by the server itself: after the person's own read of the school's document settings, to draw the school's logos into a letterhead on the page, in the editor and in every download (`lib/documents/look-read.ts`, which finds a logo by its id in the school's `logos` folder and never reads `files` with the secret key, which has no grant on it); and after the person's own read of the `files` row, to show an uploaded Word, Excel, PowerPoint, CSV or text file on its page (`app/api/documents/[documentId]/preview`) or make a Rahat document from a Word file; a parent's issued documents come out through `parent_child_documents()`. A case's file goes in through a one-time upload link the server makes for a member of the Rahat team, after which the server reads it back, checks it and records it in `case_files` through the team's functions as that member (`app/actions/case-file.ts`); it comes out only through `/api/team/files/<file>`, a ten-minute link made after the member's own read of the case, and once recorded is never removed: the clock erases only what `files` lists. An upload the server refuses for what it is (empty, over 25 MB, not the kind its name says) is never recorded, and the server takes its bytes back out through the Storage API at once. An issued document's PDF, an example card and the logo are never removed. Bytes leave the bucket only three ways, all through the Storage API: a refused case upload, as above, which was never recorded anywhere; a picture taken from a PowerPoint file whose `files` row could not be written, which the server takes back out at once (`forgetStoredPicture` in `app/actions/documents.ts`); and an upload nothing refers to any more, which for an upload in a deleted document is once that document has left the Deleted list, 30 days after it was deleted, and never sooner than 30 days after the upload arrived (the owner, 1 November 2026; counted from the deletion, audit F-139, 5 December 2026): `documents_claim_unused_uploads()` on the clock claims it, the server removes the bytes and calls `documents_uploads_erased()`, and the `files` row stays with its fingerprint. Storage's own tables refuse a delete made in SQL, so the bytes never go any other way. The test-data wipe copies and empties this bucket with the others (#248).

**Backups.** A database backup brings back the bucket's entry and the `files` and `case_files` rows, not the files (#7).

Read-only check of hosted, over the read-only connection:

```sql
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'workspace-files';
select count(*) from storage.objects where bucket_id = 'workspace-files';
select policyname from pg_policies where schemaname = 'storage';
```

## The board circulars bucket

**What it is.** One private Storage bucket, `board-circulars`, holding Rahat's own copy of each board circular the watcher finds, at `cbse/{circular_id}.pdf`, with its fingerprint and size in `board_circulars` (`docs/board-circulars.md`). The copies are CBSE's public circulars, one set for every school, not any school's data.

**Where it is defined.** Created by a migration (`20261128120000_board_circulars.sql`), like `admission-documents`: private, 20 MB a file, PDF only.

**Who reads and writes it.** It has no policy on `storage.objects`: nobody signed in reads, lists or writes it. Rahat's clock stores a copy with the secret key, and the server hands out a short link only after the person's own read of the circular (`boards_i_follow()`). A copy is never removed by the app. Storage's own tables refuse a delete made in SQL, so the migration's reverse leaves the bucket and its copies in place; an operator removes them through the Storage API with the secret key if ever wanted.

The test-data wipe empties `board_circulars` with every other `public` table, so it copies and empties this bucket too, leaving no copy without its row (#248); the watcher fetches the circulars again.

**Backups.** A database backup brings back the bucket's entry and the `board_circulars` rows, not the copies (#7); the watcher can fetch a missing copy again from CBSE.

Read-only check of hosted, over the read-only connection:

```sql
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'board-circulars';
select count(*) from storage.objects where bucket_id = 'board-circulars';
```

## Hosted settings read in the dashboard

The read-only connection cannot see these, so the owner read them in the Supabase and Resend dashboards on 23 September 2026 (#7, #4); the robot check and the sign-in pass's length were set and read there on 25 October 2026 (#58, #349, #354). Read them again there if any of them matters to a change. After a restore they are the list to re-apply ("Making a restored project production").

**Data API and connections** (Supabase → Project Settings → Data API, and Database → Connection pooling):

| Setting | Value | What it means |
| --- | --- | --- |
| Max rows | 1000 | One request returns at most 1,000 rows, and a longer list comes back cut short with no error. Rahat does not page through results yet; step 5 of `docs/school-architecture.md` makes every read bounded (#75). |
| Exposed schemas | 2 of 2 | The defaults. |
| Automatically expose new tables | Off | Matches `auto_expose_new_tables = false` in `supabase/config.toml`. |
| Exposed tables and functions toggles | None switched on (the dashboard showed 0 of 29 and 0 of 39 on 23 September; its 29 counts the `class_roster` view with the 28 tables) | Unused. Access is granted table by table in the migrations; changing it here would drift from them. |
| Extra search path | `public`, `extensions` | The default. |
| Pooler pool size | 15 | The default for Micro compute. |
| Pooler max client connections | 200 | Fixed for Micro compute. |

**Sign-in** (Supabase → Authentication; Resend):

| Setting | Value |
| --- | --- |
| Custom SMTP | On, through Resend, from `no-reply@mail.userahat.com` |
| Supabase: emails per hour | 150 (raised from 30 on 23 September 2026) |
| Supabase: code checks and refreshes | Token verifications 30 and token refreshes 150, each per 5 minutes per network (IP) address (Rate Limits; read on 25 October 2026), the same as `token_verifications` and `token_refresh` in `supabase/config.toml`. The verification limit is the only brake on guessing a typed code, because the robot check guards asking for a code, not typing one, and wrong guesses never cancel a code (#58): one network gets about 60 guesses in a code's 10 minutes, out of a million possible codes |
| Resend plan | Free: 100 emails a day, 3,000 a month, 10 requests a second |
| Email OTP Expiration and length | 600 seconds, 6 digits (Sign In / Providers → Email; set on 21 September 2026) |
| Access token expiry | 900 seconds (Authentication → Sessions → Access Tokens, "Access token expiry time"), matching `jwt_expiry = 900` locally (#354, the owner's decision, 23 October 2026). How long a copied pass keeps working after its person signs out. Set on production by the owner on 25 October 2026, down from Supabase's default of 3600; only passes made from then on are affected |
| Session limits | Time-box and inactivity timeout both 0, never, and "Detect and revoke potentially compromised refresh tokens" on (Authentication → Sessions; read on 25 October 2026). Rahat ends a sign-in itself after 12 hours, or 90 days on a remembered device (`lib/supabase/middleware.ts`) |
| Email templates | The files in `supabase/email-templates/`, pasted by hand into Emails: Magic Link, Confirm signup, and, since My details (#225), Change email address (`email-change.html`, subject "Your code to change your Rahat email"). Hosted does not read `supabase/config.toml`, so a change to any of them is pasted again. **Not yet done for Change email address**: until it is, a person changing their email on production gets Supabase's default email, which carries a link, not the code the page asks for. |
| Secure email change | **Must be Off** (Sign In / Providers → Email), matching `double_confirm_changes = false` locally: the code goes to the new address only, and Rahat itself tells the old address (#225). Not yet set on production. |
| Allow new users to sign up | Off (Sign In / Providers), matching `enable_signup = false` locally (#59) |
| CAPTCHA protection | **On** since 25 October 2026 (Attack Protection → Bot and Abuse Protection): Turnstile by Cloudflare, with the Rahat widget's secret key ("The robot check on sign-in", below). That day a code request with no token answered `400 captcha_failed`, and the team sign-in page, which sends a token, still reached the code step. Locally it is on too (`[auth.captcha]` in `supabase/config.toml`) |
| Cloudflare Turnstile widget | "Rahat", in the owner's Cloudflare account, made on 25 October 2026: hostnames `app.userahat.com` and `userahat.com`, mode Managed, no pre-clearance. Its site key is `TURNSTILE_SITE_KEY` in Vercel; its secret key is in Supabase (above) and is `TURNSTILE_SECRET_KEY` in Vercel |
| Site URL and redirect list | Never recorded (#4) |
| Auth hook: Custom Access Token | **On** (the owner switched it on in the dashboard on 12 December 2026, after migration `20261209100000` went live): Postgres function `public.check_sign_in` (Authentication → Hooks), matching `[auth.hook.custom_access_token]` locally, so the Rahat team signs in with its password only ("The Rahat team's accounts") |

Every sign-in sends one email, so the limit that applies first is Resend's 100 a day. That is enough for the demo and for staff, most of whom stay signed in through "Remember device". It is not enough for a real school's parents or for a first morning when every teacher signs in at once, so Resend's paid plan (or another provider) is on the first-school checklist, #135.

**Adding a person by hand.** With sign-ups off, Supabase also refuses a code to an account that exists but has never confirmed its address. So when adding someone in the dashboard, always tick **Auto Confirm User** (in code: `email_confirm` or `phone_confirm` true). The symptom of forgetting: the sign-in page moves on to the code step, as it does for every address (#352), but no email ever arrives. The fix is to confirm the user in the dashboard. Invitations and "Add user" are not affected by the sign-up switch.

**Parents' phone sign-in** is built and off on production: `PHONE_SIGN_IN` is unset there and `/sign-in` does not mention it (the free local recipe is in `README.md`). Before switching it on (#135, from #60): a provider and its adapter in `lib/sms/providers.ts`, the Send SMS hook and `SEND_SMS_HOOK_SECRET` set together, the robot check (on since 25 October 2026, "The robot check on sign-in", below), which keeps a script from making Rahat pay for messages, the hosted SMS code life raised from its 60-second default, and a way for a school to create a parent's account from a phone number (#3).

## Launching soon and the team's sign-in

**In plain terms.** Until Rahat launches, the public sees one line, "Launching soon.", where the sign-in page would be, and the Rahat team signs in at its own address (the owner, 24 October 2026). The team's address is linked from nowhere and kept out of search engines. Knowing it lets no one in: sign-ups are off ("Hosted settings read in the dashboard"), so only an account the Rahat team made is sent a code.

| Address | Until launch | After launch |
| --- | --- | --- |
| `/sign-in`, and `/login`, `/signin`, `/log-in` that forward to it | "Launching soon." | The sign-in page |
| `/sign-up`, and `/signup`, `/register` | "Launching soon." | "Rahat accounts are created for you." |
| Any private page, opened signed out | Sent to `/sign-in`, so "Launching soon." | Sent to `/sign-in` |
| `/sign-in/team` | The sign-in page | The sign-in page |
| `/sign-in/team/password` | The Rahat team's password sign-in | The Rahat team's password sign-in |

A team member whose sign-in has ended (12 hours, or 90 days on a remembered device) meets "Launching soon." on the next private page, and opens `app.userahat.com/sign-in/team` themselves (a member of the Rahat team, `app.userahat.com/sign-in/team/password`: no emailed code opens a team account, "The Rahat team's accounts"). Welcome emails say "open app.userahat.com", so until launch anyone added on production would meet "Launching soon." too.

**The switch is `SIGN_IN_OPEN`** (`signInOpen` in `lib/feature-flags.ts`). `on` opens `/sign-in` and `/sign-up` to everyone; `off` closes them; unset, they are open against the local Supabase stack and closed everywhere else, production and every Preview. So nothing is set on Vercel today, and local work, the tests and the product map's screenshots sign in at `/sign-in` as before. To see the public's page on the local stack, put `SIGN_IN_OPEN=off` in `.env.local`.

**Launch day (the owner).** In Vercel → the `rahat` project → Settings → Environment Variables, add `SIGN_IN_OPEN` with the value `on`, type Config, **Production only**, then redeploy Production, because a variable reaches only the next build. Check that `app.userahat.com/sign-in` shows the sign-in page. `/sign-in/team` keeps working, so nothing that points at it breaks.

## The Rahat team's accounts

**In plain terms.** The Rahat team is Rahat's own people. A team account belongs to no school and no family, signs in with its password at `/sign-in/team/password` and no other way (below), and lands on `/team`, which lists every school and whether its onboarding case file is open. Team members are the only people who read a case file; nobody at a school does, its admin and principal included (`docs/adapting-plan.md`, section 5.1). They read and write it through the team's own functions (`case_rows()`, `case_add()`, `case_change()`, `case_unlink()`), which refuse anyone else: nobody holds a right on a case table or on the team's list, so a query on one from the SQL editor's `authenticated` role, or through the API, is refused with error 42501 for a team member too.

**Who is on the team** is the table `rahat_team_members` (migration `20261124010000`). No screen writes it: the database lets only the service role call `add_rahat_team_member()` and `end_rahat_team_member()`, and Rahat's own command is the one caller.

    npm run team:add -- --email <address> --name "<full name>"
    npm run team:password -- --email <address>
    npm run team:end -- --email <address>

All three read `DATABASE_URL` and refuse any database that is not on this machine, like the loading tools (`scripts/school-import/db.mjs`). `team:add` makes the account when the address has none, puts it on the team, and on a second run only updates the name or brings back someone who had left. It refuses an address that works at a school or signs in as a parent, and then leaves no account behind: a team member's account is its own. The database holds the same line from the other side: while an account is on the team, no screen or tool can make it a member of staff or a parent at any school (`rahat_team_account_guard()`; `school:create` and `school:signin` say so in words). `team:end` marks the member as having left; from that moment the account reads no case, and its row and its account are kept as the record of who once could.

**The team's password** (the owner, 24 November 2026: a password for now, neither the emailed code nor an authenticator app). Staff and parents sign in with the emailed code, and no tool or screen of Rahat's gives them a password: `team:password` refuses any account that is not on the team today. Supabase itself still lets a signed-in person set a password on their own account through its API (`secure_password_change` is off), and stores it, but it opens nothing: since migration `20261221233000` (#1022) `check_sign_in()`, below, refuses a sign-in made with a password, or a renewal of one, to anyone not on the team today, someone who has left the team included, with `400 "Invalid login credentials"`, the status and message a wrong password gets, so the password page says "That email and password don't match" (only the raw `error_code` differs, `unknown` where a wrong password has `invalid_credentials`). The same check lets through the team's second step, the code from an authenticator app typed after the password (#1003, Harsh, 21 December 2026), which Supabase answers with a new sign-in whose method is `totp` and which still lists `password`; for anyone else it treats such a step like the password before it. Checked against the real sign-in service on the local stack on 21 December 2026. It asks for the password twice in the Terminal without showing it, never takes it on the command line (where the shell's history would keep it), and refuses one shorter than 12 characters, longer than the 72 bytes Supabase Auth reads, or with a space at either end. It stores what Supabase Auth stores for a password it sets itself, a bcrypt hash in `auth.users.encrypted_password`, so the password sign-in (`supabase.auth.signInWithPassword`, with the robot check's token) checks it. Run again, it replaces the password. `team:end` takes the password away with the place on the team, and touches no password when it takes nobody off.

**Password only** (audit F-106, Harsh, 5 December 2026). The emailed code is asked for and checked by Supabase's sign-in service straight from the browser, so Rahat's pages alone could not refuse it to a team account. Supabase's "custom access token" hook does: before the sign-in service hands out any sign-in, at the first sign-in and at each 15-minute renewal, it asks `check_sign_in()` (migration `20261209100000`). For an account on the team today that function lets a sign-in through only when it was made with the password, or is a renewal of one; the emailed code, its link, the reset-password link and a change of address answer `403 "Token has expired or is invalid"`, the status and message a wrong code gets, so the sign-in page says "That code didn't work" and nothing on it tells the person the address is the team's. Only the raw answer's `error_code` differs (`unknown` where a wrong code has `otp_expired`), because a hook cannot set it; someone reading the browser's network traffic with the right code could tell the account is guarded, and still gets no way in. Everyone else, and anyone who has left the team, is let through unchanged, except a sign-in made with a password (above, #1022). A member who forgets the password is locked out until `team:password` sets a new one, which the password page says ("Forgotten your password? Ask Rahat to set a new one for you."). Locally `[auth.hook.custom_access_token]` in `supabase/config.toml` switches the hook on. Hosted does not read that file, so the owner switches it on in the dashboard, after the migration is live and never before (a hook that names a function that does not exist fails every sign-in):

1. Supabase dashboard → the Rahat project → Authentication → Hooks (`https://supabase.com/dashboard/project/buyjohsdepphcghazcdj/auth/hooks`).
2. Add the Custom Access Token hook (the dashboard calls it "Customize Access Token (JWT) Claims"), type **Postgres**, schema **public**, function **check_sign_in**. Save, and check it shows as enabled.
3. Switching it off is the same page. Switch it off before the reverse (`supabase/reverse/20261209100000_the_rahat_team_signs_in_with_a_password_only.sql`) drops the function.

The local seed has one team member, `team@rahat.test`, with Dev School's case file open and Other School's not, and the made-up password `rahat-team-local`.

**On production there is no team account yet.** Making one is a production write that needs the owner's approval (`CLAUDE.md`, "Claude Code projects": a thread's go covers only its own migration, never an account), and it comes with loading the first real school (`docs/adapting-plan.md`, A13), after #135's checklist, which also holds a stronger sign-in for this account (#1003). The first one's password is set then the same way, by its owner in a Terminal, never in a conversation.

## The robot check on sign-in

**In plain terms.** The sign-in page has an "I'm not a robot" check, Cloudflare Turnstile (#352, researched in #58). A person rarely sees it: it works in the background and shows a box to tick only when Cloudflare is unsure about the visitor. What it stops is a script asking Supabase for sign-in codes by the thousand, to find out which emails belong to a school or to spend the day's 100 emails (#349). The page answers every address the same way ("If that email has a Rahat account, a six-digit code is on its way"), but Supabase's own reply to a direct request still differs, so the check is what closes the gap.

**On in production since 25 October 2026.** The owner did steps 1 to 3 that day and the checks in step 4 passed (#58, #352). The steps are kept for doing it again, for example after a restore or with a new key.

**Two halves, switched on in this order and no other.** The site key goes in the app, and the secret key goes in Supabase (and in Vercel for the public forms, next section). Once Supabase has the secret it refuses every request for a code without a fresh token from the check (checking a typed code needs none). So the app must already be sending tokens: switching Supabase on first would refuse every sign-in, the owner's included, until it is switched off again. The Supabase dashboard is not behind Rahat's sign-in, so it can always be switched back off.

1. **Cloudflare (the owner).** Make a free Cloudflare account, open Turnstile, and add a widget: name it Rahat, add the hostnames `app.userahat.com` and `userahat.com` (where the website lives, #201), and choose the widget mode **Managed** with no pre-clearance. Cloudflare shows a **site key** (public, it is sent to every browser) and a **secret key** (keep it out of every chat, issue and file).
2. **Vercel, then the merge (the owner).** In Vercel → the `rahat` project → Settings → Environment Variables, add `TURNSTILE_SITE_KEY` with the site key, type Config, **Production only**. Merge the pull request that added the check, or redeploy Production if it is already merged, because a variable reaches only the next build. Then open `app.userahat.com/sign-in/team` (`/sign-in` once Rahat has launched, "Launching soon and the team's sign-in") and sign in once: the check now runs and its token is sent, and Supabase still ignores it.
3. **Supabase, last (the owner).** Authentication → Attack Protection → CAPTCHA protection on, provider Turnstile by Cloudflare, paste the secret key, save. From now on a request with no token is refused.
4. **Check (the owner, or an agent).** Sign in at `app.userahat.com/sign-in/team` again: it must still work. While production has no accounts, ask for a code for a made-up address there instead: "If … has a Rahat account, a six-digit code is on its way" means Supabase accepted the page's token, and "We couldn't check that you're a person" means it refused it (`sendErrorMessage` in `components/auth/sign-in-flow.ts`). Cloudflare shows an automated browser the box to tick, which an agent must not tick, so this part is the owner's. Then this request, which asks for a code with no token, for an address that has no account, must answer `400`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://buyjohsdepphcghazcdj.supabase.co/auth/v1/otp" -H "apikey: <publishable key>" -H "Content-Type: application/json" -d '{"email":"nobody@example.com","create_user":false}'
   ```

   Put the publishable key (Supabase → Settings → API keys; it is public by design, and the sign-in page sends it to every browser) in place of `<publishable key>`. The command prints only the status code. `422` means Supabase is not checking yet (step 3 is not saved); `400` means it is (its answer is `captcha_failed`). Record the date in "Hosted settings read in the dashboard" and on #58.

**If sign-in breaks after step 3**, switch CAPTCHA protection off in Supabase first; sign-in then works as before, without the check. The usual cause is step 2 not live yet, or a hostname missing from the widget.

**Locally** the check is on all the time: `supabase/config.toml` holds Cloudflare's published always-pass test secret, and against the local stack the app uses the matching test site key by itself (`robotCheckSiteKey` in `lib/feature-flags.ts`), so `.env.local` needs nothing new. Supabase asks Cloudflare to check each token, so signing in locally needs the internet. A pull request that reaches the sign-in page is checked on a local production build as usual, and a code request without a token must be refused there too (400 `captcha_failed`).

**The script rule** (#351, "The script rule, on trial") allows `https://challenges.cloudflare.com` as a script and a frame source. Taken off that list, the check would stop loading once the rule blocks, and nobody could sign in. Rahat's server also calls `https://challenges.cloudflare.com/turnstile/v0/siteverify` for the public forms (below).

## The robot check on the public forms

**In plain terms.** Three public forms email an address a visitor types: the website's waitlist, a school's admission form, and "Resend code" on an application's own page. They send from the same Resend account as the sign-in codes, which allows 100 emails a day, so a script filling them in could use up the day and stop sign-in (#349). Each now carries the same "I'm not a robot" check as sign-in, and Rahat's own server asks Cloudflare whether the pass is real before it saves or emails anything. Supabase's switch does not cover these: they are Rahat's routes, not Supabase's sign-in.

**On in production since 25 October 2026.** The owner added `TURNSTILE_SECRET_KEY` with the site key and redeployed; the request in step 2 answered `403 robot_check`, and the owner's own waitlist sign-up went through and its email arrived (#349).

**One more key, in any order.** The forms use the same Cloudflare widget and site key as sign-in (steps 1 and 2 above). The server also needs the widget's **secret key**, the one pasted into Supabase in step 3. A form shows the check and is checked only while **both** keys are in the deployment (`robotCheckEnforced` and `formsRobotCheckSiteKey` in `lib/robot-check.ts`); with either key alone the forms work exactly as before (sign-in still shows its own check with the site key). So, unlike Supabase's switch, this key cannot lock anyone out by being added early.

1. **Vercel (the owner).** Vercel → the `rahat` project → Settings → Environment Variables: add `TURNSTILE_SECRET_KEY` with the widget's secret key, type **Secret**, **Production only**. Then redeploy Production, because a variable reaches only the next build.
2. **Check (the owner, or an agent).** Join the waitlist once on `userahat.com` with a real address: it must still work. Then this request, which asks for a new private code with no pass, for a school and an application that do not exist, must answer `403`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://app.userahat.com/api/apply/no-such-school/status/code" -H "Content-Type: application/json" -d '{"reference":"ADM-0000-0000"}'
   ```

   `403` means the forms are checked; `200` means they are not yet (a key is missing, or the deployment predates it). Either way nothing is saved or sent, because no such application exists. Record the date in "Hosted settings read in the dashboard" and on #349.

**If a form breaks**, delete `TURNSTILE_SECRET_KEY` in Vercel and redeploy; the forms then work as before, without the check. If Cloudflare does not answer within five seconds, the form says "We couldn't check that you're a person" and the person tries again; nothing goes through unchecked.

**Locally** the forms are checked all the time, with Cloudflare's always-pass test keys (`robotCheckSecret` falls back to the test secret against the local stack, as `robotCheckSiteKey` does), so a request without a pass is refused there too. Rahat's server asks Cloudflare about every pass, so using the forms locally needs the internet.

## Deployments

The Vercel project `rahat` is connected to this repository. Only `main` deploys: `vercel.json` (`git.deploymentEnabled`, `"**": false` beside `"main": true`) keeps every other branch from building a deployment, whatever its name (Claude's `claude/…`, the owner's `fix/…`, Dependabot's, the shared rules robot's), because Vercel keeps each deployment's packaged server code until its retention runs out and counts it against the free plan's 10 GB of Function Storage, which ran out on 19 December 2026 with most of what Vercel kept being Previews. A Preview could only prove that a branch builds, and the `Quality gates` check proves that too (`vercel-config.test.ts` pins the setting). A merge to `main` builds Production, which serves `userahat.com` and `app.userahat.com`. A build or deploy never applies a migration, the storage SQL or the email templates.

**If Vercel says Function Storage is full.** Check the team's Usage page (Deployment Storage, then Functions Storage, by project) and the project's Deployment Retention Policy (Settings, Build and Deployment) before anything else. Vercel adds each day's stored amount across the billing month, so deleting deployments slows the total's growth and never lowers it until the billing period starts again. A free team over 10 GB has its unprotected deployments deleted at once and can be blocked from deploying until space is freed (Vercel's "Deployment Storage" page, read 19 December 2026). Retention always spares a free team's last 3 deployments, last 3 ready Production ones, anything with a Production alias, and the newest Preview of each branch with an open pull request. The free plan is for non-commercial use, so Pro is needed before the first school anyway.

Every environment variable is scoped to Production only. Preview and Development hold none:

| Variable | Vercel type |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Config |
| `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY` | Secret |
| `TURNSTILE_SITE_KEY`, since 25 October 2026 (step 2 of "The robot check on sign-in") | Config |
| `TURNSTILE_SECRET_KEY`, since 25 October 2026 (step 1 of "The robot check on the public forms") | Secret |
| `SIGN_IN_OPEN`, only from launch day ("Launching soon and the team's sign-in") | Config |
| `GOOGLE_DOCAI_*` (seven) | Secret |

So a Preview, which now exists only when someone starts one by hand, shows that a branch builds and that its public pages open (home, Meet Rahat, Our Journey, Trust, Privacy, Terms, sign-in and sign-up, which say "Launching soon." there, and the team's sign-in page; `isPublicPath` in `lib/supabase/middleware.ts`; a school's admission form under `/apply` opens too, and says it isn't available), and nothing more. It cannot reach any database: every other page sends the visitor to sign in, and signing in cannot work. The middleware steps aside when there are no Supabase settings, which is what lets the public pages open; before 23 September 2026 it failed every page on a Preview with `MIDDLEWARE_INVOCATION_FAILED`. Changes are therefore checked on a local production build before merging and on `app.userahat.com` after (`CLAUDE.md`, "Tests and checks").

Having no values on a Preview is deliberate: until 20 September 2026 one set of values served both environments, so every Preview, including those built from Dependabot branches, held the secret key, which bypasses RLS. Never add a production value to Preview. Previews that work need a second Supabase project holding made-up data, with its own values scoped to Preview.

A `NEXT_PUBLIC_` variable has to be of type Config: the prefix ships the value to the browser, and Vercel refuses to save a Secret under it. A saved Secret cannot be read back or converted, only deleted and created again. A change to a variable reaches the next build, not the deployments that already exist.

Vercel Authentication covers every deployment except the custom domain, so a Preview URL opens only for a signed-in member of the Vercel team.

To check the scoping again, `vercel env ls` lists names, types and environments without showing a value.

### The two addresses

The website lives at `userahat.com` and the product at `app.userahat.com`, both answered by the `rahat` project; which address serves what is in `docs/marketing-website.md`, "Two addresses", and `lib/site-address.ts`. The domain's DNS is at Hostinger (its nameservers are `dns-parking.com`), where the owner changes it. Mail for `userahat.com` runs through Google, and Rahat's own email through Resend from `mail.userahat.com`, so only the two web records below may ever change.

**Connecting `userahat.com` (the owner).** Done on 24 October 2026, in one sitting, just before the pull request that added `lib/site-address.ts` (#376) merged: before then, the old website pages on `app.userahat.com` would have been sent to an address that did not answer yet. The steps are kept for reconnecting the domain, for example to a new Vercel project.

1. **Vercel.** The `rahat` project → Settings → Domains → **Add Domain**, which opens "Add Domains":
   - Type `userahat.com`, **untick "Redirect apex domains to www (recommended)"** (ticked, it would make `www.userahat.com` the main address), keep **Connect to an environment: Production**, and click **Add Domain**.
   - **Add Domain** again: type `www.userahat.com`, choose **Redirect to Another Domain**, pick **308 Permanent Redirect** and **userahat.com**, and click **Add Domain**.

   Both lines then say "Invalid Configuration" and show the record each wants; use exactly those values, which are this project's own. On 24 October 2026 they were an **A** record `@` → `216.198.79.1` and a **CNAME** `www` → `9e8799ed3192d912.vercel-dns-017.com`, the same name `app` points to.
2. **Hostinger.** Domains → `userahat.com` → DNS / Nameservers → DNS records. Change only:
   - the **A** record named `@` (Hostinger's parking server, `2.57.91.91`, until 24 October 2026) to Vercel's value for `userahat.com`;
   - the **CNAME** named `www` (`userahat.com` until then) to Vercel's value for `www`.

   Leave every other record exactly as it is: `MX` and the `TXT` records at `@` (Google mail and its site verification), `_dmarc`, `google._domainkey`, `send.mail` and `resend._domainkey.mail` (Rahat's email), and `app` (the product).
3. **Wait** about five minutes (the records live for one to five minutes; on 24 October 2026 the change was seen everywhere at once), until both lines in Vercel are green; Vercel issues the HTTPS certificate itself (Let's Encrypt). `https://userahat.com` then shows the website, and briefly every other page of Rahat too, which is harmless.
4. **Merge** the pull request, and check as in "Release checks" in `docs/marketing-website.md`, plus: `www.userahat.com/trust` and `app.userahat.com/trust` arrive at `userahat.com/trust`; `app.userahat.com/` arrives at sign-in; `app.userahat.com/apply/…` stays put; the waitlist saves from `userahat.com`; an email to the owner still arrives.

**Undoing it.** Put the `A` record at `@` back to `2.57.91.91` (and `www` back to a `CNAME` for `userahat.com`), and revert #376; `app.userahat.com` was never touched, so the product and signing in keep working throughout.

### The protective headers

In plain terms: every page tells the browser not to let another site show Rahat inside its own page, not to pass a page's address on to other sites, and not to let anything on the page use the camera or location; only Rahat's own pages may ask for the microphone, for the Speak control (`docs/voice.md`), and the browser asks the person first. Since 23 October 2026 (#351, step 1) every response, middleware's own redirects and the API included, carries:

| Header | Value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(self), geolocation=()` |
| `X-Frame-Options` | `SAMEORIGIN` |

They are set once, as `SECURITY_HEADERS` in `next.config.ts`, with `poweredByHeader: false` so `X-Powered-By: Next.js` is gone; `next.config.test.ts` pins them. Next.js applies config headers before redirects and middleware, which is why one entry covers every response. The one exception, under `next start`, is the forwards listed in `next.config.ts` itself (`/login` → `/sign-in`): Next.js answers them before it adds config headers (`resolve-routes.js`). They have no page to frame or misread, and the page they lead to carries all four. Vercel adds `Strict-Transport-Security` itself. A page that starts using the camera or location must change `Permissions-Policy` first, or the browser refuses it silently; the microphone is already allowed for Rahat's own pages (`microphone=(self)`), for the Speak control, and a page that frames another site's page must name that site in the policy before it may ask too. To see them: `curl -sI https://app.userahat.com/sign-in`.

Until 25 October 2026 a fifth header, `Content-Security-Policy: frame-ancestors 'self'`, refused framing as well. It was dropped while the script rule is on trial (below), because on Vercel it hid the trial's stamp from Next.js. `X-Frame-Options: SAMEORIGIN`, which every current browser honours, keeps other sites from framing Rahat in the meantime, and `frame-ancestors 'self'` returns as part of the script rule when that rule blocks (the owner, 25 October 2026).

### The script rule, on trial

In plain terms: the browser is given the list of what a Rahat page may load and run, and for now only notes what falls outside it, blocking nothing (the owner, 25 October 2026, #351 step 2). `middleware.ts` sends it with every page as `Content-Security-Policy-Report-Only`, built by `lib/content-security-policy.ts` and pinned by its test:

| What | Allowed from |
| --- | --- |
| Scripts | Rahat's own address; a script written into the page only with this visit's stamp (a nonce), except on the website's pages (below); `https://challenges.cloudflare.com` |
| Frames | Rahat's own address, Supabase, `https://challenges.cloudflare.com` |
| Pictures | Rahat's own address, Supabase |
| Connections | Rahat's own address, Supabase |
| Fonts | Rahat's own address |
| Styles | Rahat's own address, and styles written into the page (React writes some) |
| Plugins | none |

Supabase is the address in `NEXT_PUBLIC_SUPABASE_URL`: sign-in calls and uploads from the browser, and a claim's proof on the claims board, shown as a picture or a framed PDF. A Preview has none, so its policy names none.

- **Two forms.** Next.js stamps only a page it renders for the visit: it finds the stamp in the request's own copy of the policy, which the middleware sets (Next.js 15.5 reads `Content-Security-Policy` or `Content-Security-Policy-Report-Only`, `next/dist/server/app-render/app-render.js`). The website's six pages, in both designs, are built ahead of any visit and cannot be stamped, so there a script written into the page is allowed as written (`'unsafe-inline'`): Next.js's own, and the first-visit loader's. A hash would not do: Next.js's own inline scripts differ from page to page and from build to build, and a hash makes the browser ignore `'unsafe-inline'`. Scripts from any other address are still refused there, and the website holds no sign-in. Rendering those pages per visit, so they too take the stamp, would cost the website its speed; that choice comes with making the rule block.
- **Nothing is sent anywhere.** The policy names no `report-to`, so the browser writes what it would have blocked in its developer console, and nowhere else.
- **Checked on 25 October 2026** on a local production build at 1440 px, signed in in turn as a teacher, the principal, the admin and a parent: the website's six pages with the first-visit loader and the waitlist's robot check; sign-in with its robot check and code; the home pages, Students, the register and My details; Admissions, the claims board and the QR poster; all seven School set-up pages; the parent's child page, guide and details; and moving between pages without a reload. Nothing was reported. A script written into a page without the stamp was reported, and so were a frame and a picture from another site, while a frame and a picture from the Supabase storage address were not. The claims board had no proof to show, because the seed holds no files.
- **No outside visitor counter.** Plausible is off every page, website included (the owner, 25 October 2026, #329), so neither list names it. If Rahat ever counts visits, it does so itself, into its own database (`docs/habits.md`, decision 3).
- **No enforced policy beside it.** Next.js reads a page's stamp from the request's `Content-Security-Policy` before its report-only copy (`app-render.js`, as above). On Vercel, step 1's enforced `Content-Security-Policy: frame-ancestors 'self'` reached the page in its place, so on 25 October 2026 no script on `app.userahat.com` was stamped and the browser reported Next.js's own scripts, though a local `next start` build stamped them (the same trap as vercel/next.js#99360). So `next.config.ts` sends no `Content-Security-Policy` during the trial (`next.config.test.ts` checks it), and the middleware drops one that arrives with the request. Framing is refused by `X-Frame-Options` meanwhile.
- **Next.** Making the rule block is a step of its own, with the owner's yes: the header becomes `Content-Security-Policy`, with `frame-ancestors 'self'` already in it.
- **Anything new loaded from another address** (a script, a frame, a picture, a connection) goes on the list in `lib/content-security-policy.ts` in the same pull request, or it will be refused once the rule blocks.

## Knowing when production is down

`GET https://app.userahat.com/api/health` answers 200 with `{"ok":true,"checks":{"database":"ok","auth":"ok"}}` when Rahat is up **and** can reach Supabase, and 503 naming the failed half otherwise. It exists so that one outside uptime monitor can watch one address: `/sign-in` alone renders without touching Supabase, so it would stay green through a Supabase outage. Each check gives up after four seconds. The reason for a failure is logged (Vercel → Logs, search `[health]`), never returned. A healthy answer may be cached at the edge for 30 seconds; a failing one never is. On a Preview it answers 503 with both checks `unconfigured`, because Previews hold no Supabase values by design.

Nothing in the repository calls it. An UptimeRobot monitor on the owner's account does (free plan: one check every five minutes, from North America) and emails the owner when the address goes down and again when it comes back. The alert was tested on 21 September 2026 by pointing the monitor at an address that does not exist: the "down" email arrived within the minute, and the "up" email after it was pointed back. Five minutes between checks means an outage can last that long before anyone is told. It does not watch sign-in failures or usage against the plan's quota (#45).

## NextGen's own local stack

NextGen is a made-up school with six years of records (`docs/nextgen-generation-contract.md`), loaded into Rahat to test every flow and every gate on a full-size school (`docs/build-plan.md`, section 4.4). It lives in a local Supabase stack of its own, beside the everyday one the threads reset several times a day, so a reset there never wipes NextGen and NextGen's 3.5 million register rows never slow the everyday stack. The Supabase CLI names every container and volume after the config's `project_id`, so a second config with its own id and ports runs beside the first (Supabase CLI docs, read through Context7, 30 October 2026). Nothing here touches the hosted project: the loading tools refuse any database not on this machine, and NextGen's sign-ins exist only in this stack.

| | Everyday stack | NextGen's stack |
| --- | --- | --- |
| Project id | `Rahat` | `rahat-nextgen` |
| The app | `localhost:3000` | `localhost:3100` |
| API | `54321` | `54421` |
| Database | `54322` | `54422` |
| Mailpit (the sign-in codes) | `54324` | `54424` |
| Studio | `54323` | `54423` |

Three folders on the Mac, beside the main checkout:

- `~/Desktop/Rahat-NextGen/stack`: the stack's config, migrations, documents bucket SQL and email templates, written by `npm run nextgen:stack -- make` from a checkout and never edited by hand. The stack is started from here, never from a checkout: a stack started from a worktree that is later removed loses its email templates (#393).
- `~/Desktop/Rahat-NextGen/app`: a worktree of the repository that NextGen's app is built and run from, so the everyday checkout keeps its own build and `.env.local`. It is NextGen's for good, never removed with the lanes' worktrees.
- `~/Desktop/Rahat-NextGen/package`: the converted package (about 700 MB). The records are read straight from `artifacts/nextgen/nextgen-v2.zip` in the main checkout and never unpacked.

**Setting it up and loading it**, from a commit on `main`. On 30 October 2026 a practice run in the cloud, from the records to the sign-ins, took 11 minutes (the load itself 10). The first load on the owner's Mac the same evening took 6 minutes for the load itself, left nothing out and came to 1.5 GB; it ran from an earlier commit of #439, whose converter named practical batches and bands with their Sections, so in that copy a group reads "Mathematics practical, batch 1 (10-B), 10-B" until NextGen is loaded again. The records come from `artifacts/nextgen/nextgen-v2.zip` in the main checkout (1.95 GB, ignored by Git, its SHA-256 beside it in `nextgen-v2.zip.sha256`); check the sum before converting. The load needs about 3 to 5 GB of free disk:

```sh
cd ~/Desktop/Rahat && git fetch origin
git worktree add --detach ~/Desktop/Rahat-NextGen/app origin/main
cd ~/Desktop/Rahat-NextGen/app && npm ci
cp ~/Desktop/Rahat/.env.local .env.local    # the same keys; the next lines repoint Supabase
npm run nextgen:stack -- make ~/Desktop/Rahat-NextGen/stack
supabase start --workdir ~/Desktop/Rahat-NextGen/stack
npm run nextgen:stack -- env ~/Desktop/Rahat-NextGen/stack ~/Desktop/Rahat-NextGen/app
python3 scripts/nextgen/to_rahat.py ~/Desktop/Rahat/artifacts/nextgen/nextgen-v2.zip ~/Desktop/Rahat-NextGen/package
npm run school:check -- ~/Desktop/Rahat-NextGen/package
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres
npm run school:create -- --package ~/Desktop/Rahat-NextGen/package --admin-email admin@nextgen.test
npm run school:import -- ~/Desktop/Rahat-NextGen/package
npm run school:signin -- scripts/nextgen/people.json
npm run build && npx next start -p 3100
```

`nextgen:stack -- env` copies the stack's address and its two local keys into the app's `.env.local` and prints only their names. The keys are the CLI's fixed local demo credentials, as in `README.md`, but are handled like any other key. The address `DATABASE_URL` names carries the local stack's fixed password, never a real one. A Claude Code session on the Mac is refused the `cp` line above, because `.claude/settings.json` denies reading and changing `.env.local` (the Mac test of #1226, 7 December 2026): the owner runs that one line in Terminal, and the session carries on from the next line.

Sign in at `localhost:3100/sign-in` as any address in `scripts/nextgen/people.json` (the Principal, Class teachers, the twins' mother and the rest; each line says who they are) or as `admin@nextgen.test`, the school's admin, Rahul Tyagi. The code arrives in NextGen's own Mailpit, `http://127.0.0.1:54424`.

**Day to day:**

- **Never `supabase db reset` on NextGen's stack**: it rebuilds an empty database, and the load starts again. Reset the everyday stack as often as you like; it does not touch this one.
- **A new migration on `main`**: update the app worktree (`git -C ~/Desktop/Rahat-NextGen/app checkout --detach origin/main` after a fetch, then `npm ci`), run `npm run nextgen:stack -- make ~/Desktop/Rahat-NextGen/stack` again, and `supabase migration up --include-all --workdir ~/Desktop/Rahat-NextGen/stack`. `--include-all` also applies a migration dated before the newest one applied, as when two pull requests' migrations merge out of order (Supabase CLI docs, read through Context7).
- **Every day**: `npm run nextgen:day`, from the app worktree, adds what happened in NextGen up to today in India (registers, tests and marks, remarks, notices, leave, substitutions, departments and pay), so the school keeps living while people and agents use it (audit F-245). It writes only to NextGen's stack on port 54422, refuses any other, and ends with `Problem report: none` or what was left out. Running it twice, or after missed days, is safe: the loader adds only what is missing. On the Mac it runs each morning at 6:00 from the owner's crontab (`crontab -e`), and a morning the Mac sleeps through is caught up the next:

      0 6 * * * cd ~/Desktop/Rahat-NextGen/app && PATH=/opt/homebrew/bin:/usr/bin:/bin npm run nextgen:day >> ~/Desktop/Rahat-NextGen/day.log 2>&1

  macOS keeps cron out of `~/Desktop` until `/usr/sbin/cron` has Full Disk Access (System Settings › Privacy & Security › Full Disk Access, add it with `+` and Cmd-Shift-G; osxdaily.com, "How to Fix Cron Permission Issues in macOS", read 21 December 2026), so without it the job fails with "Operation not permitted" and writes no log. After the first morning, `tail -1 ~/Desktop/Rahat-NextGen/day.log` shows its problem report; no file means cron was kept out.
  `npm run school:import -- ~/Desktop/Rahat-NextGen/package --up-to <date>` still loads up to any other day (`docs/school-import-format.md`, "How the loader writes").
- **Memory**: both stacks together need Docker Desktop's memory; `supabase stop --workdir ~/Desktop/Rahat-NextGen/stack` stops NextGen's and keeps its data, and `supabase start --workdir …` brings it back.
- **The gates' banks** run here: `npm run bank -- sample --stack ~/Desktop/Rahat-NextGen/stack` (`docs/test-bank-format.md`).
- **Habits' demo months**: `npm run habits:demo`, from the app worktree once habits' migrations are on NextGen's stack and the people are signed in. It gives each staff sign-in of `scripts/nextgen/people.json`, and the admin, the visits of the sixty school days before today, made from what they hold (their Class's register, a group they teach; Rachna Sen of 7-B covers five other Sections, one each weekday) and the school's own breaks, then runs the nightly summary up to last night. 4-B's Class teacher also gets a chat with Rahat on five in six of the days they have visits, marking 4-B's register by naming each child (a day the register did not hold yet gets its marks, each child present), so Rahat offers to keep that job as a skill the next time they do it (#600). If their habits were summarised before, by an earlier run, they are summarised again from their first visit, since the summary never goes back to a night it has done; their visits stay, and what they pressed on their habits' changes is forgotten. By the next page they open, each has suggested Quick links, and the Class teachers' same-day work is in their usual order; Rachna Sen's class chooser opens on the day's Section. It prints each person's habits and changes, and the offer, counts and page names only, and fails if anyone would see no change or the offer is missing. A person who already has visits is left as they are, and so is a 4-B Class teacher who already has Rahat runs, so a second run changes nothing (`lib/habits/demo-month.live.test.ts`; the months are `lib/habits/demo-month.ts`, Rahat's month `lib/habits/demo-rahat-month.ts`). It reaches only NextGen's stack (`HABITS_DEMO_STACK` names another folder).

## Regenerating the database types

`lib/supabase/database.types.ts` tells TypeScript the shape of every table and function in `public`. A migration that adds or changes one updates this file in the same pull request. Regenerate it from the local stack, which needs no login:

1. `supabase db reset`, so the local database is exactly the migrations.
2. Copy the file's hand-kept parts somewhere safe, and count them first: `grep -c -E "Kept by hand|Called only" lib/supabase/database.types.ts` (196 on 13 December 2026; the list in step 3 names the usual ones, but every line with either phrase is a hand-kept comment, listed or not). Then run `supabase gen types typescript --local > lib/supabase/database.types.ts`. Since CLI 2.118 the output is unformatted: format it with `npx oxfmt lib/supabase/database.types.ts`, then remove the semicolons at the ends of lines, which keeps the file's earlier layout.
3. Put the hand-kept parts back:
   - the header comment, the multi-line `Json` type, and the `__InternalSupabase` block (the PostgREST version) at the top of `Database`, which the local generator leaves out;
   - the columns that can be empty, which the generator types as never empty because Postgres records no "may be empty" for a column a function returns: `section`, `grade`, `subject` and `marked_at` in `parent_child_attendance`, `class_label`, `last_day` and `reads_until` in `parent_children_display`, `class_label` in `parent_pending_confirmations`, `component`, `conducted_on` and `obtained_marks` in `parent_child_marks`, the same three with `class_average`, `corrected_at` and `term_name` in `parent_child_results`, `class_average` in `test_average`, `class_level_ids` and `section_id` in `my_abilities`, `class_level_ids`, `section_id` and `subject_id` in `my_responsibilities`, `note`, `sent_by` and `student_id` in `issue_requests_waiting`, `replaces` and `replaced_by` in `parent_child_documents`, `date_of_birth`, `father_name` and `mother_name` in `child_record`, `relation`, `phone` and `email` in `child_family_contacts`, `admission_no`, `place` and `left_on` in `possible_same_child`, `capacity`, `free`, `seats_offered`, `standard_level` and `streams` in `admission_class_states` and in `admission_seats`, `note` in `admission_offered_sessions`, everything in `parent_welcome_guides` after `school_name`, `place` and `twin_set` in `entry_list_compute`, `left_on` in `my_schools`, `target_id` in `notice_audiences`, `admission_no` and `place` in `notice_children`, `staff_id` and `student_id` in `notice_people`, `body`, `done_at`, `due_on`, `lead_days`, `replied_at`, `replies_close_on`, `reply_text`, `withdrawn_at` and `withdrawn_by_name` in `parent_notices`, `due_on` and `withdrawn_at` in `sent_notices`, `body`, `done_at`, `due_on`, `lead_days`, `reminded_at`, `sender_staff_id`, `withdrawn_at` and `withdrawn_by_name` in `staff_notices`, `subject` in `parent_child_remarks`, `conducted_on`, `obtained_marks` and `term_name` in `remark_child_results`, `class_label`, `left_on` and `leaving_reason` in `remark_child_siblings`, `place_to`, `name`, `starts_on`, `ends_on`, `saturdays`, `day_id`, `whole_school` and `created_at` in `parent_child_calendar`, `target_id` in `meeting_audiences`, `cancelled_at`, `link`, `organiser_left_on`, `place` and `until_on` in `parent_meetings` and in `staff_meetings`, with `cant_come` and `invited` in `staff_meetings`, `via_section_id` and `via_teaching_group_id` in `request_child_staff`, `label`, `staff_id`, `student_id`, `via_section_id` and `via_teaching_group_id` in `request_people`, `recipient_label` and the argument `p_to_staff_id` in `send_request`, the arguments `p_signer` and `p_copy` in `signing_code_make` and `signing_code_check`, the argument `p_colour` in `set_slides_heading_colour` and `p_document` in `set_school_slides_template`, `p_answer`, `p_ip`, `p_device` and `p_image_file` in `record_signature` and `p_signing` and `p_copy` in `signing_certificate`, the arguments `p_periods`, `p_reason` and `p_note` in `report_absence`, `role_label` and `sent_by_name` in `signings_waiting_for_me`, `latest_path`, `my_signer_id`, `sent_by` and `sent_by_name` in `signing_page`, `issue_id`, `issue_number`, `issue_title`, `issue_path`, `families_sign`, `copy_id`, `copy_path`, `copy_completed_at`, `asks_file`, `file_given_at`, `done_at` and `due_on` in `family_notice_items`, `answers`, `completed_at` and `storage_path` in `child_signed_copies`, `student_id`, `staff_id` and `name` in `notice_files_given`, `asks_file` in `child_family_files`, `account_email`, `answer`, `ip` and `device` in `signing_certificate`, `code_id` in `signing_code_check`, `section_label` and `sent_by_name` in `notes_told_to_my_family`, `ends_on_was`, `note`, `reason`, `reason_given_at`, `reason_given_by_name`, `reason_given_source`, `reason_note`, `shortened_at`, `taken_back_by_name`, `taken_back_source` and `withdrawn_at` in `parent_child_leaves`, `note`, `reason`, `reason_given_at`, `reason_given_by_name` and `reason_note` in `my_tests_children_on_leave`, `guardian_id` and `staff_id` in `child_leave_teller`, the arguments `p_note` and `p_reason` in `tell_child_leave` and `p_note` in `give_child_leave_reason`, `source` in `parent_child_attendance_rules`, the arguments `p_counted_until`, `p_close_days` and `p_source` in `save_attendance_rule` and `p_request` and `p_told_another_way` in `record_attendance_warning`, `dept_id`, `group_id`, `on_day`, `period_id`, `person_id`, `ref`, `title` and `until_day` in `staff_leaving_stands`, `group_id`, `on_day` and `title` in `child_leaving_stands`, `part`, `ref`, `label`, `holder_id`, `holder_name`, `by`, `unsure` and `sorted_at` in `file_sort_for`, `holder_name` in `file_parts_for`, `passed_to` in `handover_files`, `conducted_on`, `published_at` and `shared_at` in `handover_class_tests` and in `handover_class_tests_on`, `body`, `content_type` and `storage_path` in `leaver_files_to_sort`, the arguments `p_part` and `p_ref` in `change_file_part` and `p_part_key` and `p_unsure` in `save_file_sort`, `case_id` and `case_opened_at` in `team_schools`, `since` in `case_night_cases`, `new_school`, `settled_at`, `settled_last_day` and `taken_back_at` in `parent_child_leaving_notices`, the argument `p_note` in `give_leaving_notice` and `p_new_school` in `tell_school_child_leaving`, `issue_id`, `issued_on` and `number` in `transfer_package`, `admission_id` in `transfer_last_day`, `replaces` in `transfer_cover_wanted`, `tc_number` and `tc_issued_on` in `transfer_udise_waiting`, the argument `p_sent_by` in `record_transfer_package_send`, the argument `p_uploaded_by` in `record_server_file`, the arguments `p_answer` and `p_school` in `team_feedback_answer`, `p_url` in `team_feedback_issue` and `p_group` in `team_feedback_place` (each empty on purpose: to take an answer back, to clear an issue link, to take a piece out of every group), and the results of `auth_account_id`, `case_change`, `department_access_code`, `department_first_empty_day`, `my_staff_id`, `note_visit`, `request_side_of_me`, `request_via_label`, `request_writer_name`, `signing_code_make` and `team_member_name` (each `| null`, with the comment that explains why);
   - the insert type of `feedback_reviews.review`, kept as `Json` where the generator writes `NonNullable<Json>`, with the comment that says why;
   - the explaining comments on the parent-confirmation columns of `student_guardians`, on the three service-role-only `auth_*` functions and on `guardian_has_confirmed_link`, and the notes on the functions nobody may call directly (`documents_is_slides_body`, `documents_keep_deck_pictures` and the table `deck_pictures`, which no role may reach, `audience_children`, `audience_staff`, `calendar_session_for_admin`, `calendar_started`, `notice_audience_label`, `notice_leads_all_staff`, `notice_people`, `notice_sections`, `notice_whole_school`, the meetings' helpers `meeting_falls_on`, `meeting_fields_checked`, `meeting_invite_label`, `meeting_invites_checked`, `meeting_of_mine`, `meeting_reaches_child` and `meeting_reaches_staff`, the requests' helpers `request_child_staff`, `request_family_on_rahat`, `request_office_today`, `request_side_of_me`, `request_staff_today`, `request_via_label` and `request_writer_name`, the tellings' helper `note_telling_section`, children's leave's helper `child_leave_teller`, the cover helpers `arranges_for_lesson` and `arranges_for_staff`, the departments' helpers `department_access_code` and `department_gives`, the last-day helpers `cover_arrangers_on` and `leaving_ended`, the leaving helper `left_child_leaves_groups`, the signing helpers `signing_file_fresh`, `signing_guardian_of`, `signing_server_pdf` and `signing_staff_today`, the case file's helpers `case_row_columns`, `case_table_takes` and `case_team_only`, which no role may call, the fortnightly review's helpers `feedback_piece_view`, `feedback_review_set_aside`, `feedback_sender` and `feedback_team_only`, which no role may call, with the comments that `feedback_review_fortnight` and `team_feedback_review` can answer null and `team_feedback` answers nothing to anyone outside the Rahat team, with the comment above `case_add` on what the Rahat team's four case functions take and give back, and `set_notice_level`, `requests_upkeep`, `tell_parent_direct_open`, `tell_parent_record`, `signing_printed`, `signing_code_make`, `signing_code_check`, `record_signature`, `complete_signing`, `complete_signed_copy` and `signing_certificate`, which only the service role reaches, as it alone reaches `add_rahat_team_member` and `end_rahat_team_member`, and `check_sign_in`, which only Supabase's sign-in service runs).
4. Count again with the same `grep -c`: it must equal the first count plus any comment the migration itself added, and a lower number means a hand-kept comment was lost. Then `git diff` the file: anything that changed beyond the migration's own tables and functions needs a reason. Then `npm run typecheck`.

The diff is the real check. On 23 September 2026 (37 migrations) a fresh local regeneration matched the committed file apart from exactly those parts, the order of a few columns and formatting, and `npm run typecheck` passed against the raw generated file too: losing the `| null` columns would not fail any check. On 1 October 2026 (step 5a, 40 migrations) the file was regenerated in full this way; the generator now types a never-empty `jsonb` column's insert as `NonNullable<Json>`.

## CI and branch protection

`.github/workflows/ci.yml` runs on every pull request to `main` and every push to `main`, in two jobs: **Quality gates** (the check that every action is pinned to a commit; two checks on the shared rules copies, one holding the rules robot's branch `shared-rules-copy` to the robot and the two copies, the other failing any other pull request that changes a copy; then typecheck, lint, `npm test` and the build) and **RLS integration** (the tenant-isolation suite against a throwaway PostgreSQL 17, the same major version as the local stack and the hosted project). Both run on GitHub's own machines, or on the owner's Mac while the repository is private and the repository variable `CI_RUNNER` is `mac` (next section and "Public by day").

Two more workflows test the running app, always on GitHub's machines and never on the Mac, each on a test stack made for the run (`.github/actions/test-stack`): **User journeys** (`.github/workflows/journeys.yml`), on each pull request while the repository is public and every morning at 6:30 AM IST on `main`, and **Every door** (`.github/workflows/every-door.yml`), the product map's photo run every Saturday at 7:30 AM IST on `main` (`docs/product-map.md`, "The screenshots"). User journeys is a required check from 21 December 2026, after its trial week; Every door is not. `docs/user-journeys.md`, "On GitHub", says what each does. Their scheduled runs fall while the repository is usually private, so they use minutes from the month's included allowance (about US$5 a month with the weekly Every door run, the owner's choice of 9 December 2026); if that allowance runs out, a scheduled run fails to start, which its run page says.

`main` is protected on GitHub by the ruleset recorded in `.github/rulesets/main.json`: changes arrive only through a pull request that is up to date with `main` and has all three required checks green (Quality gates, RLS integration and User journeys), and `main` can be neither force-pushed nor deleted. No actor bypasses it, the owner included. The file is the record, not the switch: a change to it takes effect only when the ruleset on GitHub is updated to match, and `gh api repos/harshsahrawat-commits/rahat-app/rulesets/23726165` shows what is live.

A ruleset needs a paid GitHub plan while the repository is private. Until the owner moved to GitHub Pro on 16 October 2026 this ruleset existed but was dormant, the branch reported `protected: false`, and a pull request could have been merged with red checks or behind `main` (#319). If the plan ever lapses, that happens again silently.

## Checks on the Mac

**Why it exists.** On 15 November 2026, at about 09:30 UTC, the GitHub Actions budget of US$30 a month ran out and every check stopped, so no pull request could merge. The owner chose to run the checks on his MacBook Air rather than raise the budget. GitHub's billing pages, read that day, say self-hosted runners are free and do not draw on the included compute usage, and a budget stops only metered usage. The charge of US$0.002 a minute for self-hosted runners that GitHub announced in December 2025 for March 2026 was postponed within a week and does not appear in those pages.

**The switch.** The repository variable `CI_RUNNER`, and the repository's visibility. While the repository is private, `CI_RUNNER` set to `mac` sends both jobs to the Mac, except for a pull request from the branch `shared-rules-copy` (the owner's rules robot, which copies `docs/working-rules.md` and `docs/code-review.md` from the master), which always runs on GitHub's machines (the owner, 7 December 2026); absent, or any other value, sends them to GitHub's `ubuntu-latest`. While the repository is public, every job goes to `ubuntu-latest` whatever the variable says ("Public by day" below). `gh variable set CI_RUNNER --body mac --repo harshsahrawat-commits/rahat-app` sets it and `gh variable delete CI_RUNNER --repo harshsahrawat-commits/rahat-app` removes it; so does Settings → Secrets and variables → Actions → Variables. A re-run repeats its run's own commit and workflow, so re-running a run that started before this workflow reached `main` still goes to GitHub's machines (and fails while the budget is spent); a new run of the pull request, after a push or an update with `main`, reads `main`'s workflow and goes to the Mac (while the repository is private).

**What runs on the Mac.** `scripts/ci-runner/compose.yaml` is a Docker Compose project, `rahat-ci`, of two containers in Docker Desktop on a network of their own: `runner`, GitHub's runner image (Ubuntu 24.04) with the few packages `scripts/ci-runner/Dockerfile` adds, run natively on the Mac's Apple silicon (`linux/arm64`); and `rls-db`, a PostgreSQL 17 held in memory (at most 2 GB), which the runner reaches as `localhost:5432` through a forwarder (`socat`, started by `scripts/ci-runner/start.sh`), because the RLS suite refuses any database host but localhost. Neither publishes a port, mounts Docker's socket or mounts a folder of the Mac (the runner sees only its four scripts, read-only), so a job cannot read the owner's files, keys or sign-ins, and nothing collides with the local stacks (54322 and 3000, 54422 and 3100) or the recording page (3200). The runner carries the label `rahat-mac` and runs one job at a time, so a pull request's two checks run one after the other; the Mac's jobs get 30 minutes, GitHub's 20 (Quality gates takes 5 to 9 minutes there, and 10 cut it short twice: #1254), and every test time limit is 8 times longer there (`TEST_TIME_SCALE` in `.github/workflows/ci.yml`): Vitest's defaults of 5 seconds a test and 10 a hook, and each limit a test sets for itself through `testLimit()` (`lib/test-time.ts`). The runner may use at most 6 GB of Docker Desktop's memory unless `RUNNER_MEMORY_LIMIT` in `~/rahat-ci-runner/.env` says otherwise, so a runaway job is stopped there rather than crowding out the local stacks; the owner's Mac sets 5 GB there, because Docker Desktop has about 7.6 GB in all (15 November 2026). A job that goes past it is stopped by the kernel, which the log shows only as a `SIGKILL`, with no "out of memory" message from Node. The heaviest moment of Quality gates is `next build`, at about 4 GB while it compiles and 3.4 GB while it checks types, measured in cloud builds on 17 November 2026 and not yet on the Mac. The workflow runs it with `--no-lint`, because the build's own lint, which only repeated the Lint step, ran in a second worker beside the type check and took the pair to as much as 5 GB: the Mac's build was stopped that way twice on 16 November 2026 (#862). A check uses every core the runner may have for its tests and build, about 2 minutes of each Quality gates; `RUNNER_CPUS=6` in the same file leaves the rest of the Mac's 10 cores to the owner, for about a minute more a check (unset, there is no cap). It must not be more than the CPUs Docker Desktop has (Settings → Resources, 10 on 15 November 2026), or the runner does not start. GitHub gives each job a new Postgres while the Mac keeps one running, so the RLS job's first step on the Mac makes the `postgres` database afresh. The Chromium Rahat prints with (`@sparticuz/chromium`) has no arm64 build, and printed blank pages under Rosetta, so on the Mac a step of Quality gates, `scripts/ci-runner/chromium.sh`, installs Playwright's Chromium into the runner's container on its first job, keeps it there for later jobs, and names it in `RAHAT_CHROME_PATH`, which the print code and its tests already honour. The Mac keeps npm's download cache in the container between jobs instead of saving it to GitHub, which took 22 minutes over a home connection. The copy that runs is `~/rahat-ci-runner` on the Mac, outside every git checkout: never start it from a worktree.

**Keeping the Mac available.** Charger in and lid open (a closed lid sleeps a MacBook whatever the settings); System Settings → Battery → Options → "Prevent automatic sleeping on power adapter when the display is off" on; Low Power Mode "Only on Battery" or "Never"; General → Software Update → Automatic Updates → "Install macOS updates" off, so a night-time update does not restart the Mac; Docker Desktop open, and set to start at sign-in. A locked screen is fine; signing out is not.

**When a check stays "Queued".** The Mac is asleep, off or signed out, or Docker Desktop is closed, or the repository is public and the Mac's runner has gone offline ("Public by day" below). GitHub waits up to 24 hours for a runner and then fails the job. Once the Mac and Docker Desktop are back, the containers restart by themselves; if they do not, `cd ~/rahat-ci-runner && docker compose up -d`. `gh api repos/harshsahrawat-commits/rahat-app/actions/runners --jq '.runners[] | {name, status, busy}'` shows whether GitHub sees the runner online. If the Mac will be away for long, delete the variable so that new runs go to GitHub's machines, which then need budget.

**When a build does not fit beside the checks.** Docker Desktop holds about 5.7 GB of the Mac's 16 GB even when idle, and a Mac step never starts if it would leave less than 15% of the memory free (the owner's rule). When a build or a browser walk-through will not fit while Docker runs, the thread asks the owner, in plain words and with no decision card, to paste this line into Terminal. Only when no check is running does it stop the checks' two containers, quit Docker Desktop and print `stopped`; otherwise it prints `busy`, stops nothing, and the thread waits for the check to finish.

    cd ~/rahat-ci-runner && if [ "$(docker compose top runner 2>/dev/null | grep -c Runner.Worker)" = 0 ]; then docker compose stop && docker desktop stop && echo stopped; else echo busy; fi

After its step the thread starts both again: `docker desktop start`, which waits until Docker is ready, then `cd ~/rahat-ci-runner && docker compose start`, because containers stopped by hand stay stopped when Docker Desktop comes back (`restart: unless-stopped` in `compose.yaml`). A check that starts in the instant between the test and the stop is cut off and is run again. The owner's two lines of 1 December 2026, made one so that Docker Desktop quits only once the checks have stopped.

**Setting it up, once, in the Mac's Terminal.** The registration token lasts an hour and can only add runners; the line hands it straight to the container and prints nothing.

    mkdir -p ~/rahat-ci-runner && cd ~/rahat-ci-runner
    git -C ~/Desktop/Rahat fetch origin main
    git -C ~/Desktop/Rahat show origin/main:scripts/ci-runner/compose.yaml > compose.yaml
    git -C ~/Desktop/Rahat show origin/main:scripts/ci-runner/start.sh > start.sh
    for f in visibility.sh refuse-when-public.sh run-while-private.sh; do git -C ~/Desktop/Rahat show origin/main:scripts/ci-runner/$f > $f; done && chmod +x *.sh
    git -C ~/Desktop/Rahat show origin/main:scripts/ci-runner/Dockerfile > Dockerfile
    docker compose pull rls-db && docker compose build --pull
    RUNNER_TOKEN="$(gh api -X POST repos/harshsahrawat-commits/rahat-app/actions/runners/registration-token --jq .token)" docker compose run --rm -e RUNNER_TOKEN runner register
    docker compose up -d

**A clean machine.** `docker compose up -d --force-recreate` gives the runner a new container (empty work folder and caches) and a new, empty Postgres, and keeps the registration.

**Updating.** The runner updates itself when GitHub ships a new version. To move the pinned image, change its tag and digest in `Dockerfile` by pull request, copy the file to `~/rahat-ci-runner` and run `docker compose build --pull && docker compose up -d`, between checks (next paragraph).

**Changing the runner without cutting off a check.** Recreating the runner's container, to change its platform or its limits in `.env` or to use a new image, stops any job it is running. Building an image is safe while a job runs, because a running container keeps the image it started with. So take the runner's label off, which leaves the running job alone and makes the queued ones wait, recreate the runner once it is idle, put the label back, and restart the runner:

    cd ~/rahat-ci-runner
    ID=$(gh api repos/harshsahrawat-commits/rahat-app/actions/runners --jq '.runners[] | select(.name=="rahat-mac") | .id'); echo "runner: ${ID:-NOT FOUND, stop here}"
    gh api -X DELETE repos/harshsahrawat-commits/rahat-app/actions/runners/$ID/labels/rahat-mac
    gh api repos/harshsahrawat-commits/rahat-app/actions/runners/$ID --jq .busy    # again until it prints false
    docker compose build runner && docker compose up -d --force-recreate --no-deps runner
    gh api -X POST repos/harshsahrawat-commits/rahat-app/actions/runners/$ID/labels -f 'labels[]=rahat-mac'
    gh api repos/harshsahrawat-commits/rahat-app/actions/runners/$ID --jq .busy    # restart only if it prints false
    docker compose restart runner

The restart is needed: the runner keeps the labels it had when it connected to GitHub, so without it the queued checks go on waiting (15 November 2026). If the check before it prints `true`, a job has already started and the restart is not needed. The registration survives all of this, so the runner keeps its id.

**Removing it.** Delete the variable, run `docker compose down -v` in `~/rahat-ci-runner` (it stops both containers and deletes the registration), and remove `rahat-mac` under Settings → Actions → Runners.

**Limits to know.**
- A job can still reach the Mac's own services through Docker's `host.docker.internal`, such as the local stacks, which hold only made-up data, and the home network.
- A job can read the runner's own credentials inside its container, so code run by a job could act as the runner afterwards. GitHub's advice is to use a self-hosted runner only where everyone who can open a pull request is trusted; the Mac takes jobs only while this repository is private, and only the owner's account and his two robots push to it ("Public by day" below).
- The Mac's print tests use Playwright's Chromium rather than the one Rahat prints with on Vercel, so a fault only in `@sparticuz/chromium` can pass on the Mac.
- GitHub's machines and Vercel are x86 and the Mac's runner is arm64, so a fault that shows only on x86 can pass on the Mac. `RUNNER_PLATFORM=linux/amd64` in `~/rahat-ci-runner/.env` runs x86 Linux through Rosetta instead ("Changing the runner" above), at about four times the time: on 15 November 2026 Quality gates took about 4 1/2 minutes natively and 18 1/2 through Rosetta, and RLS integration about 2 either way.
- The Mac shares its cores with the owner's own work, and a check runs slower while other heavy work runs beside it. The longer limits above allow for that. A test that needs a limit of its own writes `testLimit(30_000)`, never a bare number, so the Mac's scale reaches it too; `lib/test-time.test.ts` fails on a bare one. If a test still runs out of time on the Mac, raise `TEST_TIME_SCALE` in `.github/workflows/ci.yml` rather than one test's limit.

## Public by day

**Why it exists.** The Mac's memory became the slowest part of building: every pull request's two checks queued behind one another there, beside the local stacks and the owner's own work. On 8 December 2026 the owner chose to make the repository public while he works, because GitHub runs the checks of a public repository on its own machines for free and side by side, and private again before he goes offline. GitHub's billing page, read that day, says standard GitHub-hosted runners in public repositories are free and do not reduce the included compute usage.

**What follows the visibility by itself.** `.github/workflows/ci.yml` reads `github.event.repository.private` for each run: public sends both jobs to GitHub's machines whatever `CI_RUNNER` says; private with `CI_RUNNER=mac` sends them to the Mac as before. Nothing else is flipped. `scripts/ci-runner/public-by-day.test.ts` works out every runner choice in the workflow for both visibilities and fails if any of them would send work to the Mac while the repository is public. A run keeps the visibility of the push or update that started it, and a re-run keeps it too. So a check still queued for the Mac at the switch to public waits there, because the Mac's runner goes offline (next paragraph), and needs a new run (a push, or an update with `main`), not a re-run. A check still queued for GitHub's machines at the switch to private runs there as a private job, charged to the month's included allowance; if it fails for want of budget, a new run sends it to the Mac.

**Strangers' pull requests.** While the repository is public anyone can fork it and open a pull request, and that pull request's own copy of the workflow could ask for the Mac's label. Three guards stand in the way, all in `scripts/ci-runner/` and tested by `refuse-when-public.test.ts` with stand-ins for GitHub, the runner and the job:

- **The Mac's runner is offline while the repository is public.** `start.sh` starts the runner through `run-while-private.sh`, which asks `visibility.sh` every two minutes and runs the runner only on a clear "private"; on a clear "public" it stops the runner, cutting off any job it was running. An unclear answer changes nothing. GitHub hands a job only to a runner that is online, so for all but the first two minutes after a switch the Mac cannot be given one.
- **A job that reaches the Mac anyway is ended at its start.** The runner runs `refuse-when-public.sh` as the first step of every job (`ACTIONS_RUNNER_HOOK_JOB_STARTED` in `compose.yaml`). Unless `visibility.sh` gives a clear "private", or if the job comes from a pull request in a copy of the repository, it ends the job's worker process. Failing the step alone is not enough: the runner (actions/runner `JobExtension.cs`, `StepsRunner.cs`) treats the hook as an ordinary step, so a later step written `if: always()` would still run.
- **No stranger's workflow runs without the owner.** The setting under Settings → Actions → General → "Approval for running fork pull request workflows from contributors" stays on "Require approval for all external contributors" (GitHub's default, first-time contributors only, lets anyone who once had a change merged run without approval), and the owner never approves one.

`visibility.sh` asks GitHub's API without signing in: GitHub's own 404 (`{"message": "Not Found"}`) or details saying `"private": true` mean private, details saying `"private": false` mean public, and anything else (another 404 page, no network, GitHub's limit of 60 unsigned questions an hour) is unclear. In the cloud, a proxy signs GitHub requests, so there it always sees the repository; only the Mac sees what a stranger sees. Workflows from forks get no secrets and a read-only token in any case, and this workflow uses no secret. The guards reach the Mac only when its copy in `~/rahat-ci-runner` is updated (next paragraph).

**Adding the guards to a running Mac.** Once, after the pull request that added them merges, between checks ("Changing the runner without cutting off a check" above, with these two lines in place of its `docker compose build` line):

    git -C ~/Desktop/Rahat fetch origin main && for f in compose.yaml start.sh visibility.sh refuse-when-public.sh run-while-private.sh; do git -C ~/Desktop/Rahat show origin/main:scripts/ci-runner/$f > ~/rahat-ci-runner/$f; done && chmod +x ~/rahat-ci-runner/*.sh
    cd ~/rahat-ci-runner && docker compose up -d --force-recreate --no-deps runner

`docker compose logs runner` then shows "The repository is private: the Mac's runner goes online.", and the next job's log shows "The repository is private, so the Mac takes this job." under "Set up runner".

**What being public means.** Everything in the repository, its whole history, every branch, issue, pull request, comment and the Actions logs of the last 90 days can be read, cloned and archived by anyone while it is public, and a copy made then stays wherever it was made after the repository turns private again: forks stay public, and services that record public GitHub activity keep what they saw. A safety sweep on 8 December 2026 found no key, password, `.env` file or real person's data in any of the 2,903 commits of every branch, tag and pull request, nor in the text of the 4,964 issues, pull requests and comments; the people, families and schools in tests and seeds are made up, and NextGen's records stay on the Mac (only its manifest and checks are here). Commits carry the owner's work email as author. Each switch also erases the repository's stars and watchers, and going public turns off push rulesets (`main`'s ruleset is a branch ruleset and stays on).

**Never commit while public what would not be committed while private.** The same rules as ever: no key, no `.env`, no real school's data, no private path. Once real school data enters production this arrangement is reconsidered before the next switch to public.

## Review before merge

Every pull request is read before it is merged by a Claude that did not write it. Who that reader is, what it may report, the steps it follows and the proof a merge needs are in `docs/code-review.md`, which `CLAUDE.md` imports; `CLAUDE.md`, "How a change moves", says when the builder merges and when it asks the owner instead. This section holds only the GitHub side.

**The summary line marks a review, not its author.** Every Claude Code session posts through the owner's GitHub account, so a review is recognised by its summary comment, whose first line is "Claude review of <sha>" with the full commit that was read. It is posted last, so a review that failed or is still running leaves none. The merge is locked to that commit with `gh pr merge --match-head-commit <sha>`, so a commit pushed since the review cannot slip through.

**No review approves or requests changes.** `.github/rulesets/main.json` keeps zero required approving reviews, because a required approval would block the only human account. What stops a bad merge is the ruleset, which refuses a pull request whose checks are red or whose branch is behind `main`.

**Nothing in GitHub Actions reviews.** The workflow that ran the Claude Code Action on another agent's pull requests was removed on 14 November 2026, when Claude Code became the only builder, and the owner deleted the repository secret `CLAUDE_CODE_OAUTH_TOKEN` it used on the same day. Anthropic's hosted Code Review service, which needs no workflow file, is available to Team and Enterprise plans only.

## Memory's copy in Supermemory

Memory's rows in Rahat's database are the record; Supermemory holds a copy of every version for search by meaning (`docs/memory.md`, section 2). The copy uses Rahat's own key, `SUPERMEMORY_PRODUCT_KEY` (`.env.example`), never a coding agent's. Each person's diary at a school is one namespace (`school-<school>-staff-<user>` or `school-<school>-parent-<user>`) and each school's shared file another (`school-<school>-shared`); every school's spaces start `school-<school>-`, so one school's memory can be found, exported or deleted in one sweep. Each document carries a short description of its space in Indian school words (`contextFor` in `lib/memory/copy.mjs`, sent as `supportingContext`, never as the organization-wide context the coding agents share) and asks to be processed at once (`dreaming: "instant"`), so a note can be found minutes after it is written.

A version is sent after the person has seen the save, and marked on its row (`copy_state`: waiting, sent or failed). A failure never fails the save; the person's next write sends their unsent versions again.

**The re-index command** puts the copy back in step with the rows, on a database on this machine only (it refuses any other host, like the loading tools):

```sh
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
SUPERMEMORY_PRODUCT_KEY=... npm run memory:reindex -- [--school <id>] [--dry-run]
```

For each school and namespace it sends every version with no copy or never marked sent, in the order noted, and removes every copy with no version behind it (an entry deleted while its copy was on the way, or a delete in Supermemory that failed). It leaves the school's onboarding namespace (`school-<school>-onboarding`) alone, because that copy is of the onboarding case file, not of memory's rows (`docs/adapting-plan.md`, section 5.7). `--dry-run` only counts. It prints one line of totals, and exits non-zero when a send failed or a school's copy could not be listed: run it again. A second run sends and removes nothing. On production Rahat's clock sends unsent copies each hour (next section); the command is for a local database, or for putting a whole school back after something went wrong.

## Rahat's clock

Some work has to happen when nobody is using Rahat, so one database job calls one Rahat address each hour (migration `20261031200000`; the build plan, "The clock"). The `pg_cron` job `rahat-clock` runs at seven minutes past every hour and calls `public.clock_call()`, which reads the address and a secret from Supabase Vault (`rahat_clock_url`, `rahat_clock_secret`) and posts to the address through `pg_net`, with the secret as its bearer token. While either secret is missing it does nothing. The address, `POST /api/clock` (`app/api/clock/route.ts`), compares the token with `RAHAT_CLOCK_SECRET` (`.env.example`) and answers 503 without one, 401 to a wrong one. Each run is one row in `public.clock_runs`, started before the work and finished after it, with its outcome (`ok`, `partial` or `failed`) and counts only: never a name, a word of a note or a person's id. An admin will see when it last ran through `clock_last_run()` (a set-up gap, still to build).

Its work is memory's (`lib/memory/clock.ts`), then habits' (`lib/habits/clock.ts`), then the nightly checks for children's memory pages (`lib/memory/patterns-clock.ts`) and telling families what they found (`lib/memory/pattern-tellings-clock.ts`), then the nightly checks for staff members' pages (`lib/staff-page/learned-clock.ts`), then the Workspace's (`lib/documents/clock.ts`), then Rahat's own records' (`lib/agent/clock.ts`), then requests' (`lib/requests/clock.ts`), then the re-check of covers (`lib/recheck/clock.ts`), then leavers' (`lib/leaving/clock.ts`) and leaving children's transfer papers (`lib/leaving/transfer-clock.ts`), then CBSE's circulars (`lib/board-circulars/watch.ts`, `lib/board-circulars/reader.ts`), then the fortnightly review of feedback (`lib/feedback/clock.ts`), then the second copy of uploaded files (`lib/file-copy/clock.ts`: up to 40 files an hour that the copy lacks, newest first, never deleting or overwriting; off until the nine `FILE_COPY_*` settings are set; its row in `clock_runs` holds counts only, and a file still waiting more than a day after it arrived makes the run "partial"), then Rahat's sort of leavers' working files (`lib/leaving/file-sort-clock.ts`), then Rahat's lines repeating new notes for the record (`lib/memory/note-lines-clock.ts`, off until `MEMORY_NOTE_LINES=on`), last because each note is a model call. Memory's:

- **A leaver's diary.** On the seventh day after a member of staff's last day at a school (`staff.left_on`, India's date), their diary there goes for good: its Supermemory space first, then its rows (`memory_leavers_due`, `memory_remove_leaver`). If the space cannot be removed the rows stay, and the next hour tries again. Leavers are taken in a fresh order each hour, so one that keeps failing cannot hold the others back. Their notes on record stay: the shared file belongs to the school. Moving the leaving date later, before the seventh day, keeps the diary.
- **A family's diary.** Seven days after the 90 days that follow their last child's last day at a school (that last day plus 97, India's date; only last days the office recorded count, and a child still there or a link they never said yes to keeps or does not keep it as `family_leaver_due()` says; a parent with no counted link left counts from the day it ended, migration `20261216140000`), the parent's diary there goes the same way: its parent-side Supermemory space first, then its rows (`memory_family_leavers_due`, `memory_remove_family_leaver`; migration `20261202210000`). Both lists are read first, and staff and families are shuffled together inside the leavers' half of the run, so a member of staff whose removal keeps failing cannot hold a family back. A run counts as failed only when every read it tried failed (staff, families and, with a product key, unsent copies).
- **Unsent copies.** Versions whose copy is waiting or failed, noted at least five minutes earlier, oldest first, at most 200 a run (`memory_unsent_copies`, `memory_copy_recorded`). Sending stops at Supermemory's first 402.

One time limit covers each run: it stops starting new work a minute and a half after it starts, and leavers may use only the first half, so a slow Supermemory can neither cut a run off nor let the leavers use up the hour's sending. What is left waits for the next hour, and the run says `partial`.

Habits' is one database function, `habits_nightly()` (migration `20261101120000`; `docs/habits.md`, section 3), called with up to 500 person-nights at a time until nobody is behind. It starts no call 45 seconds after memory's work ends, nor two and a half minutes into the run, so the last call and the run's record fit inside the route's three minutes; a run left no time for habits says `partial`:

- **The nightly summary.** For every current member of staff, each night not yet summarised, oldest first, up to the night before the last 1 a.m. in India: their habits, how steady each is, their Quick link scores and the silent scores of the pre-fill and the tie-break (`lib/habits/pass-marks.ts`), one `habit_summaries` row a night, and that night's counts with no names (`habit_counts`). A night when the whole school was closed or in exams changes nothing: no habit shows or goes, and no suggestion, pre-fill or tie-break starts or ends, even one whose four weeks after "Undo" ran out that day. A clock that was down for a while catches up over the next hours, and the run says `partial` while someone is still behind.
- **The suggested Quick links.** After each night's summary, the person's suggestions in `habit_arrangement` (kind `change`, `value.slot` = `link`): one ends once its page is pinned, is no longer a habit, or a pin needs its place; at most one new one a week goes into an empty place of the four, never the register and never a page the person put back in the last four weeks. Nothing changes while either exit is in force.
- **The pre-fill and the tie-break.** After the same summary, each is switched on for the person as a change (`key` `prefill` or `order`, with its line) once its silent score passes `habits_passes()` (90% instead of 80% after two put back) and a shown habit gives it work, and ended once either stops; never within four weeks of being put back, and nothing while either exit is in force. The screens work out each day which Section the chooser opens on and which work comes first.
- **Raw visits after 90 days.** Deleted 5,000 at a time, and only once nobody is behind, so a night is never summarised from half its visits.
- **A leaver's habits.** Their nights are summarised up to their last day, so its visits reach the counts; on the seventh day after it, every habits row of theirs at that school goes.

The nightly checks for children's memory pages read up to 200 children at a time from `child_patterns_to_check()` (migration `20261214030000`), those still at the school not yet checked today in India, find each one's patterns in plain code (`lib/memory/patterns.ts`: marks falling in each of the last three published tests of a subject, absent on 4 of the last 6 of one weekday, absent five recorded school days or more in a row up to the last, and attendance under the Class's rule, from each listed child's rules and the marks they count, read once a call with `child_attendance_rules_to_check()`, migration `20261214050000`), and record them with `child_patterns_record()`, which ends any pattern not found again. Each child is one call, made one after another (about 30 ms), so an hour reaches several hundred children. They start no child 20 seconds after habits' part ends, nor at the run's moment to stop; children left over are checked the next hour, and the part says `behind`. A child whose record is refused is counted once and passed over for the rest of the hour. If the rules read fails, that call records nobody, so no line under a rule is ended by mistake; it counts in `callsFailed`, and the next hour tries again. They count in the run's word only in an hour they had children or ran out of time (`patterns` in the summary: `children`, `found`, `failed`, `calls`, `callsFailed`, `behind`).

Right after them, the clock puts the lines they found to each child's family (migration `20261214070000`; `docs/memory.md`). It first calls `pattern_tellings_tidy()`, which withdraws a waiting "Tell the parents?" card put to someone no longer the child's Class teacher or about a test since taken back from families, then lists up to 100 lines with `pattern_tellings_due()`, read with the same switch it records with so that a line nobody can take is never listed, and records each with `pattern_telling_record()`, worded by `patternLine()` (fixed code, never a model). A plain fact about attendance goes to the family directly unless `TELL_PATTERNS_DIRECT` is `off` or the school's direct sending is closed; a marks line, and any line then, becomes the Class teacher's card. A line refused because it changed since the list (it ended, was told in the last 30 days, its test was taken back, or the child has no family or Class teacher any more) is passed over, not a failure; a line whose stored facts cannot be worded counts as failed and the next goes ahead, and a very long name is cut in the card's title so it always fits. It starts no line 10 seconds after it begins, nor at the run's moment to stop, and a full list says `behind`. It counts in the run's word only in an hour it had lines or withdrew a card (`patternTellings` in the summary: `withdrawn`, `listed`, `sent`, `offered`, `passed`, `failed`, `callsFailed`, `listFailed`, `behind`); it fails only when the list itself could not be read.

The nightly checks for staff members' pages (Part B, "What Rahat has learned") read up to 100 members of staff at a time from `staff_patterns_to_check()` (migration `20261214040000`), those still at the school not yet checked today in India, with their work records of the last 120 days only: substitutions, attendance registers they started, families' messages they answered. They find each one's lines in plain code (`lib/staff-page/learned.ts`: the substitute for one teaching group 3 times or more; one Section's attendance register taken on at least 10 days, three in four of them within 15 minutes of the usual time; 5 or more families' messages answered, four in five of them the same day) and record them with `staff_patterns_record()`, which ends any line not found again and never writes back a line she deleted. No line counts lateness. They start nobody 15 seconds after habits' part ends, nor at the run's moment to stop; people left over are checked the next hour, and the part says `behind`. They count in the run's word only in an hour they had people or ran out of time (`learned` in the summary: `staff`, `found`, `failed`, `calls`, `callsFailed`, `behind`).

Rahat's lines, once switched on, read up to 20 notes for the record an hour that have no lines yet (`child_notes_to_read()`), send each note's words and its writer's name, never the child's name, to Sonnet 5.5 at medium (`NOTE_LINES_MODEL`), keep only lines that pass `keepLines()` (no guessing or judging word the note did not use, in English, Hinglish or Hindi script, no number it did not give, at most three of up to 120 letters) and record them with `child_note_lines_record()`, which marks the note read even when it had nothing to repeat. A call has a minute and one retry, and no answer is waited for past ten seconds before the function is stopped. A note Claude answers with nothing readable is recorded with no lines (`unreadable`), so it never comes back; a note whose call failed stays unread for the next hour. They count in the run's word only in an hour they had notes (`noteLines`: `read`, `lines`, `dropped`, `failed`, `unreadable`, `listFailed`, `usd`).

The Workspace's is three database functions of the documents' core (migration `20261101200000`) and the Storage API, a few capped calls that start only before the same two and a half minutes:

- **The Deleted list after 30 days.** `documents_purge_deleted()` removes up to 500 documents deleted more than 30 days ago, oldest first, with their versions, shares and comments, except one an issued document came from.
- **Unused uploads, 30 days after their document was deleted.** `documents_claim_unused_uploads()` claims up to 200 uploads in a school's `uploads` folder that nothing refers to any more and that arrived more than 30 days ago, so an upload in a deleted document goes once that document has left the Deleted list, 30 days after its deletion (audit F-139, 5 December 2026). It answers every claimed upload not yet confirmed gone. The server removes their bytes from `workspace-files` through the Storage API, 100 paths a request, and confirms the ones removed with `documents_uploads_erased()`; the `files` row stays with its fingerprint. A path already gone counts as removed. A removal that fails is not confirmed, so the next hour tries it again, and the run says `partial` while any claimed upload is waiting.

Rahat's own records' is one database function, `rahat_records_upkeep()` (migration `20261104120000`, §10; the Rahat bar, pull request 7), called once each run after the Workspace's:

- **Chats after 30 days.** A chat with Rahat goes 30 days after its last message, with its messages (the owner's answer 9, 4 November 2026); a step Rahat took goes 30 days after it was taken, and a card 30 days after it was decided. Runs keep their numbers, for the school's cost.
- **Cards after 7 days.** A card nobody answered expires; a leaver's waiting cards are cancelled and their scheduled tasks stop after their last day, and a family's after their last child's last day at the school (`family_cards_cancelled`, `family_tasks_stopped`).
- **A leaver's records.** Their chats, steps, cards, scheduled tasks and own skills at a school go on the day their diary does, a family's included (`family_chats_removed` and the rest).

Requests' is one database function, `requests_upkeep()` (migration `20261110150000`, §10; `docs/communication.md`), called once each run after Rahat's own records', then the counters:

- **Closing by the record.** A cover request ("take 3-A's register on Tuesday") closes as done once that Section's register for that day has every child marked, with Rahat's line in the conversation.
- **Seven quiet days.** A request nobody wrote on for seven days, and past its needed-by day if that is later, closes as expired, with Rahat's line.
- **Moving on.** An open request to a Class teacher moves to the new one on the handover date, one to a teaching group's teacher to its new teacher, and one to a leaver nobody replaced to the office; the asker sees Rahat's line each time. An office request a leaver had taken is freed for the other clerks.
- **The counters.** Over the 30 days before the run, read with the service role and kept in the run's summary only, so nobody signed in reads them: requests sent, first replies and the minutes they took (the middle one and the slowest tenth, from the newest 1,000), requests that expired with no reply apart from all that expired, declines by reason, moves, and standing answers reused and "Not what I asked" taps on them. The newest run holds the current figures.

The re-check of covers is one database function, `recheck_all()` (migration `20261121150000`; `docs/recheck.md`), called once each run after requests'. The cards themselves are raised the moment the calendar changes; the hour closes a Call off whose period passed unanswered or whose cover ended another way, withdraws a Put back once someone covers the lesson again, its teacher is back or no longer teaches it, or the lesson is no longer taught that day, and raises any card a change made with the triggers off would have raised. Its counts are `schools`, `raised`, `withdrawn`, `lapsed` and `offered_back`.

The fortnightly review of Feedback and ideas (migration `20261202150000`; `docs/adapting-plan.md`, section 5.8, F2) takes one step each run, last, and only before the same two and a half minutes. With no review in flight it asks `feedback_review_fortnight()` whether one is due: fourteen days after the last saved review, the day after a failed one, or, before the first, once the oldest piece no group holds is fourteen days old. It reads those pieces (500 at most, oldest first), the groups earlier reviews left open and the library's modules, keeps that as one row of `public.feedback_reviews` (one a day at most, one in flight at a time), and sends it as one Message Batch. Each later run looks at the batch; once it has ended, `feedback_review_save()` keeps its groups in `feedback_groups` and places each piece in `feedback_group_pieces`. One that came back without a usable answer is sent again as a new batch, three sends at most; after that, or when the answer was refused or cut short, the review is `failed` with why. A review the model refused or cut short, or whose answer the tables would not keep (`refused`, `too_long`, `not_saved`), would fail the same way with the same pieces, so the next one reads the older half of what it read, and a piece that made a review fail that way on its own is set aside: the team sees it under "Set aside" on that review's page, where it places it in any open group or sends it back to the next review (`team_feedback_place()` with no group, which also sends back a set-aside piece taken out of a group later). A batch still running 25 hours after it was sent is asked to stop, and one that still cannot be looked at two days after it was sent is given up as `failed`, so a lost batch never holds later reviews back. The Rahat team reads the reviews on its home, `/team`, and answers each group at `/team?review=<id>`. Without `ANTHROPIC_API_KEY` it sends nothing. Its counts are `did`, `reason`, `pieces`, `groups` and `errors`, never a word anyone sent.

Leavers' (migration `20261213110000`; `docs/leaving.md`, "The staff handover package"; `docs/leaving-plan.md`, Part 11) is three steps. Two are database calls each run, at most 50 leavers each: `documents_pass_on_leavers()` passes a leaver's working files the day after her last day, each file Rahat sorted to its part's holder and each passage it kept for another part as a new document for that part's holder, the rest as before; `documents_follow_parts()` then moves sorted files and passages on to whoever holds their part now, when that changed. Their counts are `passed`, `moved` and `failed`. The third comes last in the run: `leaver_files_to_sort()` lists at most 30 working files of leavers whose last day is still to come and not yet sorted at their version, and each is read and sent to Claude Sonnet 5.5 (`FILE_SORT_MODEL`), about half a US cent a file, its answer kept by `save_file_sort()`. No file is started after the same two and a half minutes, and a sort still running ten seconds before the route's three minutes end is kept as failed, which the next hour tries again (three tries at most for each version of a file); without `ANTHROPIC_API_KEY` every file is kept as not sure (`no_key`) and tried again once the key is set. A download that fails is kept as failed too, while a file whose bytes came back but cannot be read is not sure (`unreadable`) and goes as before. Its counts are `listFailed`, `sorted`, `notSure`, `failed` (answers the database would not keep, each then kept as a failed try), `callsFailed` (files whose download or sort failed), `waiting` and the tokens it took (`inputTokens`, `outputTokens`), never a name or a file's words; failed calls make the hour `partial`, or `failed` when nothing else was kept, and the problem report says how many; it counts in the run's word only in an hour it had files.

The run is `failed` only when every part failed, and `ok` only when every part was; anything between is `partial`. Its summary keeps each part's counts apart: `{ memory, habits, patterns, learned, noteLines, documents, rahat, requests, recheck, leavers, transfer, board, boardReading, feedback, fileSort }`, the Workspace's as `purged`, `erased`, `waiting`, `calls` and `callsFailed`, Rahat's as the function's own counts (`chats_removed`, `cards_expired` and the rest) with `failed`, and requests' as `upkeep` (`closed_by_record`, `expired`, `moved`, `freed`), `counters` and `failed`. Requests' part is `failed` when the upkeep did not run, and `partial` when only the counters could not be read. The re-check's part is `failed` when `recheck_all()` did not run, with `counts` null. The review of feedback's part is `failed` when a call it made failed.

**The five-minute call, for "while I'm gone"** (migration `20261105200000`; `docs/rahat-bar.md`, section 6). A second `pg_cron` job, `rahat-away`, runs every five minutes and calls `public.rahat_away_call()`. It first asks `rahat_away_due()` whether any member of staff with "Let Rahat work while I'm gone" on and a live remembered sign-in has a scheduled task due, and, since migration `20261110200000`, `rahat_away_prepare_due()` whether any has a question waiting for their reply that Rahat has not prepared yet, outside the school's quiet hours; with neither it sends nothing, so a quiet school costs two small queries. With one, it posts to the same Vault address with `/tasks` after it (`/api/clock/tasks`) and the same bearer secret, waiting up to four and a half minutes. No Vault secret is added: setting up the hourly clock sets this call up too. The route runs each person's tasks under a one-minute pass in their name, signed with Rahat's own key, `RAHAT_AWAY_SIGNING_KEY` (`.env.example`); without a usable key it answers 503 and runs nothing, and the log says only what is wrong with the key (`missing`, `unreadable`, `public_only` and the like). A call writes no `clock_runs` row, because that table is the hourly clock's heartbeat the admin reads; each task's run and each prepared reply's is kept in `rahat_runs` as started `while_away`, and the call's counts are in the answer (in `net._http_response`) and in the Vercel log line `[clock/tasks] ok {…}`. Putting the key on production, with the owner, is the Rahat bar's step 18b.

**The nightly run, for a school's onboarding** (migration `20261127200000`; `docs/adapting-plan.md`, section 5.3). A third `pg_cron` job, `rahat-night`, runs every fifteen minutes and calls `public.case_night_call()`. Outside 8 PM to 9 AM in India, or while no school has a case file, it sends nothing. Otherwise it posts to the same Vault address with `/night` after it (`/api/clock/night`) and the same bearer secret, waiting up to five and a half minutes; no Vault secret is added. The route (`lib/adapting/night-run.ts`) sends every case with something new since its last saved night as one Message Batch from 8 PM to 5 AM, reads the batches, saves each night that came back into its case in one go (`case_night_save()`), stops a batch still running at 5 AM and asks directly, twice at most, what it did not answer. Each case's night is a row of `public.case_night_runs`, which keeps the case as the night read it, the batch, where it stands (`sent`, `to_ask`, `saved` or `failed`, with why) and what it cost; the Rahat team reads where each stands through `case_night_status()`. A call writes no `clock_runs` row; its counts are in the answer and in the Vercel log line `[clock/night] {…}`. Without `ANTHROPIC_API_KEY` it sends and asks nothing.

**The credit warning** (`lib/memory/credit-watch.ts`, #452). Right after memory's work, each run checks Supermemory's credit, with Rahat's product key and only while one is set:

- **Low credit.** Once a day, in the first run from 9 AM in India, it reads the balance from Supermemory's billing summary (`GET https://api.supermemory.ai/v3/auth/billing`, `credits.balance` in US dollars, `plan`, `resetDate`; Supermemory's "Billing & usage" page, read 21 December 2026). Below a quarter of the plan's monthly credit ($150 on Scale, $5 on Pro; $25 when the plan is unknown) it emails the Rahat team "Supermemory credit is low".
- **Credit run out.** In any hour that memory's work met a refusal for want of credit (a 402, counted as `outOfCredit`, with the log line "Supermemory refused a copy for want of credit (402)"), it emails "Supermemory credit has run out".
- **The plan's end.** In the seven days up to `SUPERMEMORY_PLAN_ENDS` (the last day of the startup programme's Scale plan, `YYYY-MM-DD`), the morning's email reminds the team to choose the plan after it.

Each kind goes at most once an India day, one email for whatever is new. The email goes to `RAHAT_TEAM_EMAIL`, or to the owner's address that already receives replies to Rahat's emails, through Resend (`lib/email/resend.ts`), and never carries the key. The run's `clock_runs` summary keeps `credit` (whether the day's check was done, the balance, why it could not be read, the kinds emailed), and the day's earlier summaries say what is already done; when they cannot be read, nothing is read or sent. A morning email that did not go is tried again the next hour.

Supermemory lets only an owner's or admin's key read billing: a scoped key is refused with 403. A run whose read failed is `partial`, and the log says "reading Supermemory's credit balance failed: 403" (or the other status, "no balance" or "network"). A refusal that will repeat (401, 403, 404 or 410) is also emailed once a day, "Rahat cannot read Supermemory's credit", so the warning never goes blind quietly; until it is fixed only the run-out email works. Supermemory says its v3 and v4 APIs close on 31 December 2026; its billing page still names this `/v3` address (21 December 2026), so a 404 here means the address moved: read that page again.

**Setting it up on production**, once, by the owner (a production write outside a migration, so it needs the owner's approval). Do it after the migration is live and the route is deployed:

1. Make a secret on the Mac and keep it out of any conversation: `openssl rand -hex 32`.
2. Vercel, project settings, Environment Variables: `RAHAT_CLOCK_SECRET`, Production only, marked Sensitive. Redeploy so the running app reads it.
3. Supabase dashboard, SQL editor, on the production project:

   ```sql
   select vault.create_secret('https://app.userahat.com/api/clock', 'rahat_clock_url', 'Where Rahat''s clock calls');
   select vault.create_secret('<the same secret>', 'rahat_clock_secret', 'The bearer token of Rahat''s clock');
   ```

   To change the secret later, set the new value in Vercel and redeploy, then `select vault.update_secret((select id from vault.secrets where name = 'rahat_clock_secret'), '<new secret>');`. Between the two steps the clock is refused (401) and simply tries again the next hour.

**Checking it**, over the read-only connection: `select started_at, finished_at, outcome, summary from public.clock_runs order by started_at desc limit 5;`. A row with no `finished_at` is a run that was cut off. If the read-only role may read them, `cron.job_run_details` shows each call and `net._http_response` the address's answer for a few hours.

**On the local stack** the job is scheduled too (the stack has `pg_cron` and `pg_net`), but Vault holds no secrets, so it does nothing. To try it, set `RAHAT_CLOCK_SECRET` in `.env.local`, and create the two secrets in the local database with the address `http://host.docker.internal:3000/api/clock`; or call the address yourself with `curl -X POST -H "Authorization: Bearer $RAHAT_CLOCK_SECRET" http://localhost:3000/api/clock`. The tenant-isolation suite's plain Postgres has neither extension, so there the migration leaves the schedule out and the suite tests everything else.

**Before promoting migration `20261031200000`**, check over the read-only connection that production has neither extension yet: `select extname from pg_extension where extname in ('pg_cron', 'pg_net');` should answer nothing. Its reverse drops both, which is right only while this migration is what enabled them; if either is already there, change the reverse to leave it before the push.

## When Claude does not answer

Rahat uses Anthropic's models alone, with no backup (the owner, 10 November 2026). When Claude's service fails on a question (down, overloaded, unreachable, or an answer breaking off), the AI SDK tries it three times in all, and then the person reads "Rahat is taking longer than usual. Please ask again in a minute." Every other screen keeps working, since only the bar and the readers that call Claude need it. There is no switch to turn: check status.claude.com, and the bar answers again once Claude does.

To see how often Claude failed, over the read-only connection: `select outcome, reason, count(*) from rahat_runs where started_at > now() - interval '7 days' group by 1, 2;` (`unavailable`, or `failed` with reason `model_error`, are Claude's own failures).

From 5 to 10 November 2026 OpenAI's GPT-6.1 Terra stood behind Claude, behind a hand switch `RAHAT_BAR_BACKUP` and `OPENAI_API_KEY`. The key was planned for Vercel on promotion day, so the backup never answered on production, and the code no longer reads either name: a value left in Vercel does nothing and can be deleted. Runs kept before then, on a local stack, may show `reason = 'backup'` or `provider = 'openai'`.

## Agent tools: Supermemory

**Supermemory (Claude Code).** `.claude/settings.json` enables the Supermemory plugin for this project and names the marketplace it comes from (`supermemoryai/claude-supermemory`), so Claude Code offers to install it when you open and trust this folder. Each person uses their own key: create one at console.supermemory.ai and add `export SUPERMEMORY_CC_API_KEY="sm_..."` to your shell profile, then start Claude Code from a new terminal. With no key the plugin opens a browser sign-in instead.

Know what it sends. With the key set, the plugin uploads the text of every turn (yours and Claude's) to Supermemory after each reply, and sends the start of each prompt as a search. Tool results are left out, except the questions Claude asks with its question tool and the answers given to them: `.claude/.supermemory-claude/config.json` sets `"includeTools": ["AskUserQuestion"]`, because the owner's decisions are often given there, and the plugin otherwise drops them (it keeps the first 500 characters of each answer; checked 15 October 2026, plugin 0.1.11). So never paste a secret into a Claude Code conversation here. To stop the uploads while keeping recall, create `~/.supermemory-claude/settings.json` containing `{"signalExtraction": true, "signalKeywords": []}`.

Claude Code saves to one Supermemory container, `repo_rahat_app__2bb7fd7e7273f096`. The plugin computes it from the git remote and reads `.claude/.supermemory-claude/config.json` first, which pins it, so it stays the same even if the repository is renamed. Other Supermemory spaces are used only when the owner asks (`CLAUDE.md`, "Production tools and memory").
