# Rahat

A local review copy of Rahat's Next.js application. The marketing website and
school/parent product share this codebase. This copy has no remote or deployment
link; production continues to use the original repository.

## Local setup

Use Node 22 (see `.nvmrc`) and run `npm ci`. Dependencies retain their original
locked versions for a comparable baseline. Six development dependencies used only
by removed asset builders remain pending a separate dependency-cleanup decision.

For local configuration, create an ignored `.env.local` using `.env.example` as
the list of variables. No production credentials have been copied. Configure a
development backend before exercising sign-in, uploads, or write operations.

Run `npm run dev` for development. Run `npm run build` and then `npm start` to
inspect a production build locally. The landing page is `/`; legal pages are
`/privacy` and `/terms`; product routes include `/[school]`, `/parent`, and `/api`.

## Verification

- `npm run typecheck`: TypeScript checks.
- `npm run lint`: existing Next.js lint checks.
- `npm test`: existing unit tests, source guards, and model-free evaluations.
- `npm run migrations:checksums -- --check`: verify the 33 migration checksums.
- `npm run test:rls`: database isolation tests, only against a disposable database.
- `npm run test:voice`: explicitly opted-in paid model tests; do not run by default.

The database suite skips without `RLS_TEST_DATABASE_URL` and DROPS the `auth`,
`storage`, and `public` schemas when it runs. Never point it at production. The
live model suite skips unless `SKIP_LLM=0` and an API key are provided. A passing
default test run does not imply those skipped suites ran.

## Review boundaries

All original application, component, library, and test files are preserved,
including unconnected parent-account actions and apparently unused components.
Tests are review material, not the authority for intended product behavior.
Runtime source, SQL migrations, public assets, and the dependency lockfile are
unchanged by extraction. Legacy agent/memory tooling, research, planning material,
scratch files, caches, service-link state, and real-document fixtures are excluded.

The migration manifest and validation report are stored outside this repository.
Keep independent reviewers' initial assessments separate before comparing them.

## External configuration

Database migrations do not run as part of a web build. Storage policies and Auth
email templates are applied separately in Supabase. No deployment, database apply,
memory-system setup, or background-service changes were performed for this copy.
The existing CI database image is PostgreSQL 16; production was observed on 17.
Validate both before changing that CI baseline.

## License

See `LICENSE` for the existing proprietary license and `SECURITY.md` for reporting.
