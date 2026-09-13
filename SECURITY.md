# Security policy

Rahat holds school records — children's names, marks, attendance, scanned admission
forms. If you find a way to reach data you should not be able to reach, we want to hear
about it before anyone else does.

## How to report

This copy is a local review repository with no remote configured. To report an
issue privately, use the existing Rahat security contact:

**harsh@userahat.com** — the same address published on
[the privacy page](https://app.userahat.com/privacy) and
[the terms page](https://app.userahat.com/terms).

Please include, as far as you have them:

- What you did, step by step, so we can reproduce it.
- What you saw that you should not have been able to see.
- The URL or API route involved, and roughly when you tried it.

Please do not post the details publicly, or file them as an issue on this repository,
until a fix has shipped.

Test against your own account and your own school. Do not read, modify, or exfiltrate
another school's data to demonstrate an issue — describing the path is enough, and we
will reproduce it ourselves.

## What to expect

- We aim to acknowledge a report within 48 hours.
- For a confirmed critical issue, we aim to give you a fix or a mitigation timeline
  within 7 days.
- Once the fix is live on `app.userahat.com` we will tell you, and we will credit you
  by name unless you would rather stay anonymous.

## Verification and scope

Database access controls are defined in `supabase/migrations/` and
`supabase/storage/documents_bucket.sql`. Their presence and passing tests do not
establish that every access-control requirement is correct.

`supabase/rls.integration.test.ts` replays the migrations against a disposable
Postgres database. It drops schemas and must never target production or a database
containing valuable data. It skips when `RLS_TEST_DATABASE_URL` is unset.

The CI workflow retains `Quality gates` and `RLS integration`. A future remote must
configure required checks and branch protection separately. No local hooks,
automated dependency updates, or GitLab mirror are configured in this clean copy.

Secrets and local service configuration must remain outside Git. The repository
does not install a pre-commit secret scanner.

## Out of scope

- Vulnerabilities in the third-party services Rahat depends on — Supabase, Vercel,
  Anthropic, Resend, Google Cloud Document AI. Please report those to them upstream.
- Automated scanner output with no demonstrated impact.
- Social engineering of teachers, school staff, or anyone at Rahat.

Thank you for helping keep children's records safe.
