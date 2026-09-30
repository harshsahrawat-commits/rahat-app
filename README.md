# Rahat

The marketing website and school/parent application share this Next.js repository.

## Setup

You need Node 22 (`.nvmrc`), Docker Desktop (running) and the Supabase CLI (2.x).
The backend for development is a local Supabase stack in Docker; nothing below
touches the hosted project.

    npm ci
    supabase start
    supabase status -o env

`npm ci` warns that install scripts were blocked for `fsevents`, `protobufjs` and
`unrs-resolver`. That is expected and harmless: all three load without them, and
file watching works. `supabase start` pulls images on first run, then applies the
migrations, the storage bucket (`supabase/storage/`) and the seed
(`supabase/seed.sql`).

Create a git-ignored `.env.local` from the values `supabase status -o env` printed:

    NEXT_PUBLIC_SUPABASE_URL=<API_URL>
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY>
    SUPABASE_SECRET_KEY=<SECRET_KEY>
    NEXT_PUBLIC_SITE_URL=http://localhost:3000

Use `PUBLISHABLE_KEY` and `SECRET_KEY`, not `ANON_KEY` or `SERVICE_ROLE_KEY`. These
are the CLI's fixed local demo credentials, not secrets. `.env.example` documents
every other variable; each is optional locally and its feature degrades without it
(no `ANTHROPIC_API_KEY`: the AI routes answer 503; no Document AI credentials:
uploaded documents store but stay at `pending`).

Run `npm run dev` for development, or `npm run build` followed by `npm start`.
Marketing starts at `/`; application routes include `/[school]` and `/parent`.

### Signing in locally

Sign-in is by a six-digit code sent by email, and the app is invite-only, so the
seed creates the accounts. Open http://localhost:3000/sign-in, enter
`principal@dev-school.test` (sees everything) or `teacher@dev-school.test`
(assigned to one primary class), then open Mailpit at http://127.0.0.1:54324, read
the code and type it into the page. You land on `/dev-school`. The school's admin
signs in as `admin@dev-school.test` and lands on its School set-up area,
`/dev-school/admin`, where it sets up the academic session and terms, Classes and
Sections, subjects and settings (Staff and Who teaches what arrive in step 4 of
the school rebuild). The seed gives the demo school none of these, so a fresh
database starts School set-up empty. Local mail never
leaves the machine. A code works for ten minutes, once, and asking for a new one
cancels the one before it.

The email is one of two files in `supabase/email-templates/`: `magic-link.html`
for an account that has confirmed its address, `confirm-signup.html` for one that
has not. Both carry the code (`{{ .Token }}`) and no link, because a link and a
code are the same one-time token and a mail scanner that opens the link would use
the code up. `supabase/config.toml` wires both files into the local stack and sets
the ten-minute life; they are read only when the stack starts
(`supabase stop && supabase start`). The hosted project does not read that file:
the same two files are pasted into the dashboard by hand (Authentication → Emails),
and "Email OTP Expiration" is set to 600 seconds with a length of 6
(Authentication → Sign In / Providers → Email).

**Nobody can sign themselves up.** Accounts are made by the school or by Rahat.
The sign-in page asks Supabase not to create an account, but that is only a
request: anyone holding the publishable key could ask Supabase directly. So
public sign-ups are switched off in Supabase itself (`enable_signup = false` under
`[auth]` in `supabase/config.toml`; on hosted, Authentication → Sign In / Providers
→ "Allow new users to sign up" OFF). Invitations and the dashboard's "Add user" are
not affected. One consequence to remember: with sign-ups off, Supabase also refuses
a code to an account that exists but has **never confirmed its address**, so when
adding someone by hand always tick **Auto Confirm User** (in code: `email_confirm`
or `phone_confirm` true). The symptom of forgetting is "This account isn't ready to
sign in yet" on the sign-in page; the fix is to confirm the user in the dashboard.
Opening an invitation confirms an invited account as before.

Run the app on port 3000. Signing in works on any port, but an emailed link that
comes back through `/auth/callback`, such as a parent invitation, does not: the
local Auth redirect allow-list (`additional_redirect_urls` in
`supabase/config.toml`) names only `http://localhost:3000` and
`http://127.0.0.1:3000`, and Auth silently rewrites any other destination with no
error message. Free port 3000, or add the origin to the allow-list and restart the
stack.

### How long a sign-in lasts ("Remember this device")

The sign-in page has an unticked box, "Remember this device for 90 days".

- **Ticked:** the person stays signed in on that browser for 90 days from the
  sign-in, then is asked for one fresh code.
- **Unticked:** the session goes when the browser closes, and after 12 hours at
  the latest, because phones and browsers set to restore their tabs never really
  close. This is the right answer on a shared staff-room computer, which is why it
  is the default.
- **Sign out** always forgets the device.

Why this needs code at all: `@supabase/ssr` gives every session cookie a 400-day
life and ignores a shorter one passed in its options. `lib/supabase/session-cookies.ts`
decides the life instead, and the three writers of those cookies
(`lib/supabase/client.ts`, `server.ts`, `middleware.ts`) all call it, so a token
refresh cannot quietly re-remember a device; `lib/supabase/writers.test.ts` fails if
a new writer appears without it. The choice travels in a small cookie,
`rahat-device` (`r.<seconds>` or `s.<seconds>`). It is not a credential: it guards
against the next person at a shared computer, not against the person who owns it.
When a sign-in has outlived its allowance the middleware revokes the session with
Supabase, expires every cookie and sends the person to `/sign-in` with the reason.
A sign-in through an emailed link (an invitation) has no box to tick and starts
un-remembered. A phone app that sends a bearer token is not affected.

To see it locally, sign in, then in the browser console move the marker back and
reload: `document.cookie = "rahat-device=s." + (Math.floor(Date.now()/1000) - 13*3600) + "; path=/"`.

### How a parent signs in

Today, and for the demo, a parent signs in **exactly as staff do**: their email,
then the six-digit code. Locally that is `parent@dev-school.test` (the code is in
Mailpit), and it lands on `/parent`, which opens Aarav Test's page.
`supabase/seed.sql` creates that parent: one account holding both an email and a
phone number, a guardian row, and a link the parent has already confirmed.

### Parents' phone sign-in (built, switched off)

Parents will move to a **mobile number and a six-digit code sent by WhatsApp**,
because a school always has a parent's number and often has no email for them.
That is the owner's decision (issue #60), to be set up when a school is ready to
start: sending a code costs money and needs a WhatsApp Business account and a
provider. So the whole path is built and tested, and **off on production**:
`PHONE_SIGN_IN` is unset there and `/sign-in` does not mention it.

To use it locally, for free: put `PHONE_SIGN_IN=on` in `.env.local`, restart the
app, open `/sign-in`, choose **Parent**, enter `98000 00001`, then the code
`123456`. It is the same parent, so you land on the same page. Nothing is sent:
`supabase/config.toml` lists that number under `[auth.sms.test_otp]`. Any other
number is refused ("Couldn't find an account for that number"), exactly as an unknown email
is: the page never lets anyone sign themselves up.

How a real code will travel, when a provider exists: Supabase Auth makes the code
and posts it to `app/api/auth/send-sms` (its "Send SMS" hook), which checks the
request's signature (`lib/sms/webhook-signature.ts`; this check is the endpoint's
only protection, because Auth calls it from outside) and hands the number and the
code to the provider named by `SMS_PROVIDER` (`lib/sms/providers.ts`). Today the
only providers are none (the endpoint answers 503 and sends nothing) and `log`
(prints the code in the dev terminal; refused in production). A real one, such as
MSG91 or WhatsApp, is one more entry in that file on the day an account exists:
integration code that has never run against a real account is a guess. The recipe
for trying the hook locally is in `supabase/config.toml` above `[auth.sms.twilio]`;
that block holds placeholders, not credentials, and exists only because the CLI
switches phone sign-in off unless one built-in provider is enabled.

Before switching it on in production (all in #60): a provider and its adapter, the
hook and `SEND_SMS_HOOK_SECRET` set together, public sign-ups off (#59) and a
CAPTCHA on (#58) so nobody can make Rahat pay for messages, the hosted SMS code life
raised from its 60-second default, and a way for a school to create a parent's
account from a phone number (#3).

`supabase db reset` rebuilds the local database from the migrations and the seed.

### Agent memory (Supermemory plugin)

`.claude/settings.json` enables the Supermemory plugin for this project and names
the marketplace it comes from (`supermemoryai/claude-supermemory`), so Claude Code
offers to install it when you open and trust this folder. Each person uses their
own key: create one at console.supermemory.ai and add
`export SUPERMEMORY_CC_API_KEY="sm_..."` to your shell profile, then start Claude
Code from a new terminal. With no key the plugin opens a browser sign-in instead.

Know what it sends. With the key set, the plugin uploads the text of every turn
(yours and Claude's) to Supermemory after each reply, and sends the start of each
prompt as a search. So never paste a secret into a Claude Code conversation here.
To stop the uploads while keeping recall, create `~/.supermemory-claude/settings.json`
containing `{"signalExtraction": true, "signalKeywords": []}`.

Claude Code and Codex share one Supermemory container,
`repo_rahat_app__2bb7fd7e7273f096`. Both plugins compute it from the git remote and
both read `.claude/.supermemory-claude/config.json` first, which pins it, so it stays
the same even if the repository is renamed. Other Supermemory spaces are used only
when the owner asks (`AGENTS.md`, "Claude Code and Codex").

### Codex CLI

Rahat is also built with the Codex CLI, from the terminal. It reads `AGENTS.md`
directly (Claude Code reads it through `CLAUDE.md`), and `.codex/` holds its project
settings: the read-only Supabase connection and Codex's own memory
(`config.toml`), the `production-explorer` agent (`agents/`), and guard rules for
production commands (`rules/rahat.rules`, test one with
`codex execpolicy check --pretty --rules .codex/rules/rahat.rules -- <command>`).

To set it up on a Mac:

1. `brew install --cask codex`, then `codex login` (ChatGPT sign-in; the ChatGPT
   desktop app shares it).
2. In `~/.codex/config.toml`, the owner's defaults are `model = "gpt-6-sol"`,
   `model_reasoning_effort = "xhigh"`, `approval_policy = "on-request"`,
   `approvals_reviewer = "auto_review"` and `sandbox_mode = "workspace-write"`.
3. Run `codex` in this folder and trust it when asked. Codex ignores `.codex/`
   until the folder is trusted.
4. `codex mcp login supabase` signs the read-only connection in.
5. Browser checks: install the ChatGPT extension in Chrome
   (`hehggadaopoacecdllhhajmbjkdcmajg`), then in the ChatGPT desktop app open
   **Settings → Computer use → Google Chrome** until it shows **Installed**. On
   macOS 27 the app cannot see the extension until it has **Full Disk Access**
   (System Settings → Privacy & Security; see openai/codex#45449), because macOS 27
   hides Chrome's profile from other apps. Quit and reopen the app and Chrome after
   granting it. Codex in the terminal then drives Chrome with `@Chrome`. Once
   Chrome shows **Installed**, Full Disk Access can be switched off again: the
   bridge stays and `@Chrome` keeps working (checked 24 September 2026, after a
   clean restart of Chrome). Turn it back on only to reinstall the extension.
6. Supermemory: `npx codex-supermemory install`. Its browser sign-in on the first
   prompt waits only 25 seconds and failed on 24 September 2026, so give it a key
   instead: `"apiKey"` in `~/.codex/supermemory.json` (keep that file readable only
   by you), or `SUPERMEMORY_CODEX_API_KEY` in your shell profile.
   Then trust its hooks with `/hooks`. `~/.codex/supermemory.json` sets
   `"similarityThreshold": 0.55` so recall matches the Claude Code plugin; leave
   `projectContainerTag` unset, because that file applies to every repository. As
   with Claude Code, every turn is uploaded, so never paste a secret into Codex.

Codex's own memory (`[features] memories = true` in `.codex/config.toml`) is on for
this folder only. It summarises finished Rahat chats in the background into
`~/.codex/memories/`, which uses some ChatGPT quota. Claude Code may read that
summary (`CLAUDE.md`), and Codex may read Claude Code's memory notes (`AGENTS.md`).

## Manual checks

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run migrations:checksums -- --check`
- `npm run build`

Database tests use `npm run test:rls` with `RLS_TEST_DATABASE_URL` set to a disposable
PostgreSQL database. They drop the `auth`, `storage`, and `public` schemas, so the
suite refuses any host other than `localhost`/`127.0.0.1`, and refuses port 54322
(the local Supabase stack's own database). A throwaway container works:

    docker run --rm -d --name rahat-rls -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:17
    RLS_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres npm run test:rls
    docker stop rahat-rls

Without this variable, the database suite is skipped in the default test run.

`npm run test:voice` opts into paid model calls and requires an API key. Normal
tests skip these calls unless explicitly enabled. Existing tests are evidence to
review alongside intended requirements; a passing run does not establish that
every feature is correct or complete.

The retained GitHub CI workflow runs the code checks and a separate disposable
database test job. Its database image is PostgreSQL 17, the same major version as
the local stack and the hosted project. There is no scheduled keep-alive workflow.

`main` is protected on GitHub by the ruleset recorded in
`.github/rulesets/main.json`: changes arrive only through a pull request that is
up to date with `main` and has both checks green, and `main` can be neither
force-pushed nor deleted. The file is the record, not the switch: a change to it
takes effect only when the ruleset on GitHub is updated to match.

## Website asset sources

The original logo is in `brand/Rahat_final_logo.png`. Favicon and social-preview
inputs and previews are in `scripts/og-source/`. The existing manual builders are
`scripts/build-favicons.js`, `scripts/build-og-image.js`, and
`scripts/compare-favicons.js`. Running them writes image files; they are not run by
installation, development, testing, or build commands. The committed `public/`
assets remain the original application assets.

## Database and deployment configuration

Migrations and checksums are under `supabase/`; Auth email templates and Storage
policy SQL are retained there as well. A web build does not apply these to Supabase.
The repository retains `vercel.json` and the existing build configuration.

### Looking at the hosted project

`.mcp.json` gives Claude Code one route to the hosted Supabase project: Supabase's
MCP server, scoped to that project, in read-only mode (queries run as a database
user that cannot write), with only the `docs`, `database` and `debugging` tool
groups. It holds no secret; sign in once with `claude mcp login supabase` (or
`claude /mcp` → `supabase` → Authenticate). The sign-in asks only for the four read
permissions its tools use (`oauth.scopes` in `.mcp.json`, the same as Codex's; #153). `.claude/settings.json` denies the account-wide claude.ai Supabase
connector in this repository, because that one is able to write. Changing the hosted
database is a separate, approved step (see below), never done through this
connection.

Checked on 20 September 2026: queries arrive as the Postgres role
`supabase_read_only_user`, which holds no write privilege on any table, cannot
create objects in any schema and cannot execute any `security definer` function.
To check again, run these through the connection. Both insert zero rows, so
neither can change anything even if a refusal ever fails to come:

```sql
-- refused with 25006: cannot execute INSERT in a read-only transaction
insert into public.waitlist select * from public.waitlist where false;

-- refused with 42501: permission denied for table waitlist
set transaction read write;
insert into public.waitlist select * from public.waitlist where false;
```

The role bypasses RLS, so it reads every school's rows. The `production-explorer`
subagent (`.claude/agents/production-explorer.md`) has these tools and nothing
else, and its instructions say how to keep personal data out of what it reports.

Codex gets the same connection from `.codex/config.toml` (sign in once with
`codex mcp login supabase`) and the same agent from
`.codex/agents/production-explorer.toml`: the same instructions and no shell. Codex
cannot give an agent its own tool list or sandbox, so the Codex twin still sees web
access, a Node REPL and Supermemory, and its instructions forbid them (#154). The
login asks only for the read scopes those seven tools need (#153). The two agent
files are twins; change them together.

### Applying a migration to the hosted project

Migrations reach hosted through the Supabase CLI, `supabase db push`, and through
nothing else. The rules for when that may happen are in `AGENTS.md` ("How a change
moves"); this is the mechanism.

Not through the MCP server's `apply_migration` tool: it sends only a name and the
SQL, so hosted would record the migration under a version of its own choosing, and
the hosted history would stop matching the file names here. Read-only mode
withdraws that tool, and `.claude/settings.json` denies it in case the mode is ever
dropped. Not through the dashboard SQL editor either, which records nothing.

By a person, in a real terminal window: `supabase login`, then
`supabase link --project-ref buyjohsdepphcghazcdj`. Both fail where there is no
terminal to talk to (Claude Code's `!` prefix, a script). The link lives in the
git-ignored `supabase/.temp/` and holds no secret.

**It is the login that makes this machine able to write**, not the database
password. The CLI (2.117) asks for no password: it has Supabase mint a temporary
database role, `cli_login_postgres`, a member of `postgres` that expires in about
five minutes, and connects as that over TLS (so it works with "Enforce SSL" on). The
login is the owner's whole Supabase account, which can do far more than push a
migration. So log in for a promotion and `supabase logout` when it is done. Reads
keep going through the read-only connection above.

For each promotion, from a clean checkout of the approved commit:

1. `supabase login` (the owner, in a terminal window).
2. `git status` is clean, `git rev-parse HEAD` is the approved SHA and equals
   `origin/main` or the PR head.
3. `supabase db push --dry-run` lists exactly the approved migration, with no seeds
   and no roles. If it lists anything else, or nothing, stop: the history and the
   repository disagree.
4. Stop for the owner's one approval, naming the SHA and the migration. Check step
   2 again after it.
5. `supabase db push`.
6. Check the result over the read-only connection: the new version is in
   `supabase_migrations.schema_migrations` under the file's own name, and the
   change itself is there. A second `supabase db push --dry-run` must answer
   "Remote database is up to date." `GET /api/health` must still answer 200.
7. `gh pr merge --match-head-commit <sha>`.
8. `supabase logout` (the owner).

First done on 21 September 2026 (#11).

Never `supabase db reset --linked`, which erases the hosted database, and never
`--include-seed`, which would load the fake local data; `.claude/settings.json`
denies both to Claude Code. It also makes every `supabase db push` and
`supabase migration repair` ask first, even in auto mode. Those rules match the
command as it is usually written. They are a second check, not a security
boundary.

### Regenerating the database types

`lib/supabase/database.types.ts` tells TypeScript the shape of every table and
function in `public`. A migration that adds or changes one updates this file in the
same pull request. Regenerate it from the local stack, which needs no login:

1. `supabase db reset`, so the local database is exactly the migrations.
2. Copy the file's hand-kept parts somewhere safe, then run
   `supabase gen types typescript --local > lib/supabase/database.types.ts`.
3. Put the hand-kept parts back:
   - the header comment, and the `__InternalSupabase` block (the PostgREST
     version) at the top of `Database`, which the local generator leaves out;
   - four columns that can be empty, which the generator types as never empty
     because Postgres records no "may be empty" for a column a function returns:
     `section` and `grade` in `parent_child_attendance`, and `class_label` in
     `parent_children_display` and in `parent_pending_confirmations` (each
     `| null`, with the comment that explains why);
   - the explaining comments on the other entries marked "Hand-added".
4. `git diff` the file: anything that changed beyond the migration's own tables
   and functions needs a reason. Then `npm run typecheck`.

The diff is the real check. On 23 September 2026 (37 migrations) a fresh local
regeneration matched the committed file apart from exactly those parts, the order
of a few columns and formatting, and `npm run typecheck` passed against the raw
generated file too: losing the four `| null` columns would not fail any check.

### Deployments

The Vercel project `rahat` is connected to this repository. A pull request branch
builds a Preview; a merge to `main` builds Production, which serves
`app.userahat.com`. A deploy never applies a migration (see above for that).

Every environment variable is scoped to Production only. Preview and Development
hold none:

| Variable | Vercel type |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Config |
| `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY` | Secret |
| `GOOGLE_DOCAI_*` (seven) | Secret |

So a Preview shows that a branch builds and that its public pages open (the home
page, sign-in, sign-up, privacy and terms), and nothing more. It cannot reach any
database: every other page sends the visitor to sign in, and signing in cannot
work. The middleware (`lib/supabase/middleware.ts`) steps aside when there are no
Supabase settings, which is what lets the public pages open; before 23 September
2026 it failed every page on a Preview with `MIDDLEWARE_INVOCATION_FAILED`. Changes
are therefore checked on a local production build before merging and on
`app.userahat.com` after (`AGENTS.md`, "Tests and checks").

Having no values on a Preview is deliberate: until 20 September 2026 one set of
values served both environments, so every Preview, including those built from
Dependabot branches, held the secret key, which bypasses RLS. Never add a
production value to Preview. Previews that work need a second Supabase project
holding made-up data, with its own values scoped to Preview.

A `NEXT_PUBLIC_` variable has to be of type Config: the prefix ships the value to
the browser, and Vercel refuses to save a Secret under it. A saved Secret cannot be
read back or converted, only deleted and created again. A change to a variable
reaches the next build, not the deployments that already exist.

Vercel Authentication covers every deployment except the custom domain, so a
Preview URL opens only for a signed-in member of the Vercel team.

To check the scoping again, `vercel env ls` lists names, types and environments
without showing a value.

### Backups and recovery

Checked on 21 September 2026, in the Supabase dashboard (Database → Backups, Database
→ Settings, Billing) and over the read-only connection. The hosted project is on the
Pro plan, Micro compute.

- **The database is backed up once a day**, at about 23:53 UTC, which is 05:23 in
  India, and the last seven backups are kept. They are physical backups: they can be
  restored, not downloaded. So the worst case is the loss of a whole school day
  (#43).
- **Point-in-time recovery is off.** It is a paid add-on that would replace the
  daily backups.
- **Uploaded files are in no backup.** Supabase's backups cover the database only,
  so the `documents` bucket has no second copy (#42).
- **Every backup lives inside the project.** Deleting the project deletes them.
- **A restore can be rehearsed without touching production:** Backups → "Restore to
  new project" creates a separate project from any of the seven. It copies the
  database and the accounts, not uploaded files, Auth settings or API keys, and the
  new project costs money while it exists. No restore has been tried yet (#7).
- Restoring in place makes the project unavailable while it runs.

Other settings read on the same day: "Enforce SSL on incoming connections", off
when first read, has since been switched on (#44), and the database accepts direct
connections from any address, a choice recorded on #44; the spend cap
is on, which keeps the bill fixed but lets Supabase make the project unresponsive
or read-only if the organisation exceeds its included quota (#45); there are no
edge functions, scheduled jobs, database webhooks or `pg_net` calls, which matches
the repository.

To check the database side again without the dashboard, over the read-only
connection:

```sql
-- archiving should be on, with no failures and a recent last_archived_time
select archived_count, last_archived_time, failed_count from pg_stat_archiver;
```

That shows changes are being shipped to Supabase's backup store. It does not show
that a backup can be restored; only a rehearsal does.

### Wiping test-era data

`scripts/wipe-school-data.mjs` clears one project of everything a school put there
(#8): every stored file in the `documents` bucket, every row in every `public` table
except the global `vocab` rows, and every sign-in account. The schema, the migration
history, the bucket and its policies stay, so the project is ready for the first real
school's package. `docs/school-onboarding-plan.md` says when it runs: after
architecture step 4b is promoted and before step 5a.

How it works, so a review can check it. The report comes first and is read-only. The
destructive run downloads every object before removing it (uploaded files are in no
backup), then runs one `truncate` over every `public` table in one transaction, with
the global `vocab` rows set aside and put back inside it (`vocab` references
`schools`, so it cannot be left out of the statement). `truncate` fires no row
triggers, which is how the `events` and `consents` no-delete floors are passed
without disabling anything; a `delete` is refused by them, and so is deleting a
school, because its ledger rows cascade. Users go through the Auth admin API. Then
the script re-reads everything and exits non-zero if any table other than `vocab` has
a row, a user or an object remains, or `supabase_migrations.schema_migrations`
differs from before. The refusals, the statement and the comparison are pure
functions in `scripts/wipe-school-data-lib.mjs`, tested in
`scripts/wipe-school-data.test.ts`.

It cannot be aimed at the wrong database by mistake: `--local` is required for a
local address and refused for a hosted one, and `--project-ref` must match both
`SUPABASE_URL` and `DATABASE_URL`. Every write goes over `DATABASE_URL` as the
migrations' role, because `service_role` has no grant on the structure tables.

**Rehearsal on the local stack**, which is how the script's PR was verified and what
to repeat before any hosted run:

```sh
supabase db reset
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_SECRET_KEY=$(supabase status -o env | sed -n 's/^SERVICE_ROLE_KEY="\(.*\)"/\1/p')
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
npm run wipe:test-data -- --local --report
npm run wipe:test-data -- --local --apply --i-understand-this-deletes-everything --keep-blobs /tmp/rahat-wipe-blobs
# type   WIPE LOCAL   when asked
supabase db reset   # the seed's tripwire passes only if no school and no user is left
```

**The hosted run** is a production write, so "How a change moves" in `AGENTS.md`
applies in full: one approved operation, at one exact commit, with the backup taken
first. The owner runs it in their own terminal. Everything typed stays there; no
secret is ever pasted into a chat. The owner logs in nowhere new: the two secrets are
the database password (Database → Settings) and the secret API key (Settings → API
keys), both already theirs. An agent's own reads of production still go through the
read-only connection, never through this script.

1. The script's PR is merged. `git status` is clean and `git rev-parse HEAD` is that
   commit on `main`; the approval names this SHA.
2. In the terminal, export the three inputs. `DATABASE_URL` is the direct connection
   from Database → Connect,
   `postgresql://postgres:<password>@db.buyjohsdepphcghazcdj.supabase.co:5432/postgres`.
   To have the server certificate verified, download the CA from the same page and
   `export PGSSLROOTCERT=<path to it>`; without it the link is encrypted but the
   certificate is not checked, and the report says so.
3. Backup first. `pg_dump -Fc "$DATABASE_URL" -f rahat-before-wipe-$(date +%F).dump`
   (a `pg_dump` matching Postgres 17: `brew install libpq`). The uploaded files are
   the script's own copy, made in step 6 before anything is removed. Keep both outside
   the repository; neither is ever committed.
4. `npm run wipe:test-data -- --project-ref buyjohsdepphcghazcdj --report`, and paste
   the report on #8. The counts it shows are what the approval covers.
5. The one approval, immediately before the run, naming the commit SHA from step 1,
   `scripts/wipe-school-data.mjs` and the project ref. A new commit on `main` in
   between voids it: start again from step 1.
6. `npm run wipe:test-data -- --project-ref buyjohsdepphcghazcdj --apply --i-understand-this-deletes-everything --keep-blobs ~/rahat-wipe-blobs`,
   and type `WIPE buyjohsdepphcghazcdj` when asked. The script prints the table list,
   downloads and removes the files, truncates, deletes the users and verifies. If it
   stops part-way, stop too and diagnose from its output: storage is removed before
   the database step, and its copies are in the `--keep-blobs` folder.
7. Verify again over the read-only connection (`production-explorer`): every `public`
   table has 0 rows except `vocab`, which has the same number of global rows as the
   report in step 4; `auth.users` 0; `storage.objects` 0 for bucket `documents`;
   `supabase_migrations.schema_migrations` has the same count and newest version as
   that report; `GET /api/health` still answers 200. Paste the script's output and
   this check on #8 and close it.
8. `unset DATABASE_URL SUPABASE_SECRET_KEY`, or close the terminal.

### Hosted settings read in the dashboard

The read-only connection cannot see these, so the owner read them in the Supabase
and Resend dashboards on 23 September 2026 (#7, #4). Read them again there if any
of them matters to a change.

**Data API and connections** (Supabase → Project Settings → Data API, and
Database → Connection pooling):

| Setting | Value | What it means |
| --- | --- | --- |
| Max rows | 1000 | One request returns at most 1,000 rows, and a longer list comes back cut short with no error. Rahat does not page through results yet; step 5 of `docs/school-architecture.md` makes every read bounded (#75). |
| Exposed schemas | 2 of 2 | The defaults. |
| Automatically expose new tables | Off | Matches `auto_expose_new_tables = false` in `supabase/config.toml`. |
| Exposed tables and functions toggles | 0 of 29, 0 of 39 | Unused. Access is granted table by table in the migrations; changing it here would drift from them. |
| Extra search path | `public`, `extensions` | The default. |
| Pooler pool size | 15 | The default for Micro compute. |
| Pooler max client connections | 200 | Fixed for Micro compute. |

**Sign-in email** (Supabase → Authentication → Emails and Rate Limits; Resend):

| Setting | Value |
| --- | --- |
| Custom SMTP | On, through Resend, from `no-reply@mail.userahat.com` |
| Supabase: emails per hour | 150 (raised from 30 on 23 September 2026) |
| Resend plan | Free: 100 emails a day, 3,000 a month, 10 requests a second |
| Email OTP Expiration and length | 600 seconds, 6 digits ("Signing in locally", above) |

Every sign-in sends one email, so the limit that applies first is Resend's 100 a
day. That is enough for the demo and for staff, most of whom stay signed in through
"Remember this device". It is not enough for a real school's parents or for a first
morning when every teacher signs in at once, so Resend's paid plan (or another
provider) is on the first-school checklist, #135.

### Knowing when production is down

`GET https://app.userahat.com/api/health` answers 200 with
`{"ok":true,"checks":{"database":"ok","auth":"ok"}}` when Rahat is up **and** can
reach Supabase, and 503 naming the failed half otherwise. It exists so that one
outside uptime monitor can watch one address: `/sign-in` alone renders without
touching Supabase, so it would stay green through a Supabase outage. Each check
gives up after four seconds. The reason for a failure is logged (Vercel → Logs,
search `[health]`), never returned. A healthy answer may be cached at the edge for
30 seconds; a failing one never is. On a Preview it answers 503 with both checks
`unconfigured`, because Previews hold no Supabase values by design.

Nothing in the repository calls it. An UptimeRobot monitor on the owner's account
does (free plan: one check every five minutes, from North America) and emails the
owner when the address goes down and again when it comes back. The alert was tested
on 21 September 2026 by pointing the monitor at an address that does not exist: the
"down" email arrived within the minute, and the "up" email after it was pointed
back. Five minutes between checks means an outage can last that long before anyone
is told. It does not watch sign-in failures or usage against the plan's quota
(#45).

See `LICENSE` for the existing license. Review reports are stored outside this
repository.
