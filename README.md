# Rahat

The marketing website and school/parent application share this Next.js repository.

## Setup

Use Node 22 (`.nvmrc`). Install the locked dependencies with `npm ci`.
Create an ignored `.env.local` using `.env.example` for variable names and configure
a development backend before testing sign-in, uploads, or data changes. Actual
credentials and local service links are not included. Vercel supplies its platform
environment variables when running there; local document processing needs separate
Google authentication appropriate to the development environment.

Run `npm run dev` for development, or `npm run build` followed by `npm start`.
Marketing starts at `/`; application routes include `/[school]` and `/parent`.

## Manual checks

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run migrations:checksums -- --check`
- `npm run build`

Database tests use `npm run test:rls` with `RLS_TEST_DATABASE_URL` set to a disposable
PostgreSQL database. They drop the `auth`, `storage`, and `public` schemas. Never
use a production database or one containing valuable data. Without this variable,
the database suite is skipped in the default test run.

`npm run test:voice` opts into paid model calls and requires an API key. Normal
tests skip these calls unless explicitly enabled. Existing tests are evidence to
review alongside intended requirements; a passing run does not establish that
every feature is correct or complete.

The retained GitHub CI workflow runs the code checks and a separate disposable
database test job. Its database image is PostgreSQL 16. Required PR checks must be
configured on any future GitHub remote. There is no scheduled keep-alive workflow.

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

See `LICENSE` for the existing license. Review reports are stored outside this
repository.
