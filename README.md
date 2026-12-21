# Rahat

Rahat is software for running a school, made for Indian schools: one product that
many schools use, each with its own records. This repository holds the public
website and the application that school staff and parents sign in to, in one
Next.js app backed by Supabase. All other documentation is in `docs/` (list below).

## Setup

You need Node 22 (`.nvmrc`), Docker Desktop (running) and the Supabase CLI (2.x).
Development runs against a local Supabase stack in Docker; nothing below touches
the hosted project.

    npm ci
    supabase start
    supabase status -o env

`npm ci` warns that install scripts were blocked for `fsevents`, `protobufjs` and
`unrs-resolver`; that is expected and harmless. `supabase start` pulls images on
first run, then applies the migrations, the documents bucket
(`supabase/storage/documents_bucket.sql`) and the seed (`supabase/seed.sql`).
`supabase db reset` rebuilds the local database the same way.

Create a git-ignored `.env.local` from the values `supabase status -o env` printed:

    NEXT_PUBLIC_SUPABASE_URL=<API_URL>
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY>
    SUPABASE_SECRET_KEY=<SECRET_KEY>
    NEXT_PUBLIC_SITE_URL=http://localhost:3000

Use `PUBLISHABLE_KEY` and `SECRET_KEY`, not `ANON_KEY` or `SERVICE_ROLE_KEY`: the
CLI's fixed local demo credentials, not secrets. `.env.example` explains every other
variable. Each is optional locally: with no `ANTHROPIC_API_KEY` the staff-kind proposal
skips the model and proposes nothing.

Run `npm run dev`, or `npm run build` then `npm start` for a production build. The
website starts at `/`; the application lives under `/[school]` and `/parent`.

## Signing in locally

Sign-in is by a six-digit code sent by email, and nobody can sign themselves up, so
the seed creates the accounts. Open http://localhost:3000/sign-in and enter:

- `principal@dev-school.test`: sees everything; lands on `/dev-school`.
- `teacher@dev-school.test`: assigned to 4-A only, as its Class teacher and its
  Mathematics teacher; lands on `/dev-school`.
- `admin@dev-school.test`: the school's admin; lands on School set-up,
  `/dev-school/admin`, which the seed has filled in (the session that holds
  today's date, Classes Nursery to XII, Sections 4-A and 8-A, five subjects, six
  children: three in 4-A, two in 8-A and one not yet placed in a Section).
- `parent@dev-school.test`: a parent; lands on `/parent`, which opens Aarav Test.
- `team@rahat.test`: a member of the Rahat team, on no school's staff; lands on
  `/team`, which lists the schools and whether each has an onboarding case file open.
  The team signs in with a password only, at http://localhost:3000/sign-in/team/password:
  this account's is `rahat-team-local` (made up, for this stack only). An emailed code
  never opens a team account. Rahat gives a password only to a team account, with
  `npm run team:password` (`docs/operations.md`, "The Rahat team's accounts").
  After the password comes the code from an authenticator app: add the made-up
  key `RAHATTEAMLOCALAPPSECRETONLYTEST2` to any authenticator app (Google
  Authenticator: "Enter a setup key", time based) and type the code it shows.

Then read the code in Mailpit at http://127.0.0.1:54324 and type it into the page.
Local mail never leaves the machine. A code works for ten minutes, once, and asking
for a new one cancels the one before it.

Run the app on port 3000. Signing in works on any port, but an emailed link that
comes back through `/auth/callback` fails with no error on any other: the local
redirect allow-list (`additional_redirect_urls` in `supabase/config.toml`) names
only port 3000. Auth settings and the email templates are read only when the stack
starts (`supabase stop && supabase start`).

Public sign-ups are off (`enable_signup = false` under `[auth]` in
`supabase/config.toml` says why), so an account added by hand must be created
already confirmed, or it is refused a code.

**The robot check.** The local stack refuses a request for a code without a token
from the sign-in page's "I'm not a robot" check (`[auth.captcha]` in
`supabase/config.toml`), as production will. It uses Cloudflare's always-pass test
keys, so it never asks you anything and needs no Cloudflare account or `.env.local`
line, but it does need the internet. The sign-in page answers every address the
same way, so a mistyped address also moves on to the code step and simply gets no
email. See `docs/operations.md`, "The robot check on sign-in".

**Remember this device.** Ticking "Remember device" keeps a person
signed in on that browser for 90 days. Unticked (the default, right for a shared
staff-room computer), the session ends when the browser closes, and after 12 hours
at the latest. Sign out always forgets the device. To see the 12-hour limit, sign in, move
the marker back in the browser console and reload:
`document.cookie = "rahat-device=s." + (Math.floor(Date.now()/1000) - 13*3600) + "; path=/"`.
Why this needs code is explained in `lib/supabase/session-cookies.ts`.

**Parents' phone sign-in** is built and switched off on production. To try it
locally, for free: put `PHONE_SIGN_IN=on` in `.env.local`, restart the app, choose
**Parent** on `/sign-in`, enter `98000 00001`, then the code `123456`. It is the
same parent. Nothing is sent: `supabase/config.toml` fixes that number and code
under `[auth.sms.test_otp]`, and any other number is refused. What production needs
first is in `docs/operations.md`, "Hosted settings read in the dashboard".

## Manual checks

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run migrations:checksums -- --check`
- `npm run build`

`npm test` skips the tenant-isolation suite unless `RLS_TEST_DATABASE_URL` is set;
run it with `npm run test:rls` against a disposable PostgreSQL database. It drops
the `auth`, `storage` and `public` schemas, so it refuses any host other than
`localhost`/`127.0.0.1`, and refuses port 54322 (the local Supabase stack's own
database). A throwaway container works:

    docker run --rm -d --name rahat-rls -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:17
    RLS_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres npm run test:rls
    docker stop rahat-rls

`npm run test:jev` and `npm run test:jev:promises` make paid calls to TypeSafe's JEV, and `npm run standing:bank` and `npm run tell-parent:bank` to JEV and Claude; run them only when asked.

## Where things are

- [`docs/operations.md`](docs/operations.md): the runbooks for production, Vercel, backups, the wipe and more.
- [`docs/code-review.md`](docs/code-review.md): how every change is reviewed before it merges, and the reviewer's steps.
- [`docs/rahat-product-architecture.md`](docs/rahat-product-architecture.md): what Rahat is, and where school differences live.
- [`docs/school-architecture.md`](docs/school-architecture.md): how Rahat models a school, and the rebuild's steps.
- [`docs/school-configuration-model.md`](docs/school-configuration-model.md): what CBSE requires and what a school chooses.
- [`docs/staff-kinds.md`](docs/staff-kinds.md): a school's kinds of staff account and their permissions.
- [`docs/database-decisions.md`](docs/database-decisions.md): the database decisions code cites (ADR 0006, 0008, 0011, 0012).
- [`docs/ai-execution-rules.md`](docs/ai-execution-rules.md): direct model calls, managed agents, tools and memory.
- [`docs/marketing-website.md`](docs/marketing-website.md): the public website.
- Plans, deleted when done: [`docs/school-onboarding-plan.md`](docs/school-onboarding-plan.md) and `docs/nextgen-*` (the made-up test school).
- `CLAUDE.md`: the rules Claude Code follows in this repository. `.env.example`: every environment variable.

See `LICENSE` for the license.
