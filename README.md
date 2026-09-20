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

Sign-in is by magic link only, and the app is invite-only, so the seed creates the
accounts. Open http://localhost:3000/sign-in, enter `principal@dev-school.test`
(sees everything) or `teacher@dev-school.test` (assigned to one primary class),
then open Mailpit at http://127.0.0.1:54324 and click the link. You land on
`/dev-school`. Local mail never leaves the machine.

The app must be on port 3000. The local Auth redirect allow-list
(`additional_redirect_urls` in `supabase/config.toml`) names only
`http://localhost:3000` and `http://127.0.0.1:3000`. If `next dev` falls back to
3001 because 3000 is busy, Auth silently rewrites the link's destination and
sign-in fails with no error message. Free port 3000, or add the origin to the
allow-list and restart the stack (`supabase stop && supabase start`; Auth settings
are read only at start).

`supabase db reset` rebuilds the local database from the migrations and the seed.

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
groups. It holds no secret; sign in once with `claude /mcp` → `supabase` →
Authenticate. `.claude/settings.json` denies the account-wide claude.ai Supabase
connector in this repository, because that one is able to write. Changing the hosted
database is a separate, approved step (see `CLAUDE.md`), never done through this
connection.

See `LICENSE` for the existing license. Review reports are stored outside this
repository.
