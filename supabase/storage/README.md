# Storage: the `documents` bucket

**What it is.** One private bucket, `documents`, holding the original photographs
and scans that the ingestion pipeline turns into records. Objects live at
`{school_id}/{document_id}/original.<ext>`, so the first folder segment is the
owning school.

**Why this SQL exists.** `documents_bucket.sql` is the single source of truth for
the bucket and its two `storage.objects` policies: read and insert, both scoped
by `public.is_member()` on that first folder segment. There is deliberately no
update or delete policy — a stored blob is write-once evidence. Two tests hold
it in place: `../storage.policy.test.ts` guards its shape in `npm test`, and
`../rls.integration.test.ts` replays the file verbatim to prove one school
cannot read another's blobs.

## How it is applied

| Where | How |
|---|---|
| Local stack | Automatically. `../config.toml` lists the file first in `[db.seed].sql_paths`, so `supabase start` and `supabase db reset` replay it. |
| Hosted | By hand, in the dashboard SQL editor. Snapshot and founder go-ahead first. The file is idempotent. |
| CI | The RLS suite replays it onto a shimmed `storage` schema. |

Without it, every document feature fails: all storage calls use the signed-in
user's session, so they need both the bucket and the policies.

## Pending: promote it to a real migration

The file's header says it cannot be a migration because the `postgres` role
cannot manage policies on `storage.objects`. On 19 September 2026 that was found
to be wrong on the local stack: `supautils.policy_grants` lists `storage.objects`
and `storage.buckets` for `postgres`, and the file replays verbatim as that
role. Applying SQL by hand is exactly the drift that broke `supabase start`, so
this should become a migration. It has not been done, because the next
`supabase db push` would run it against production. When it is done:

1. Confirm on hosted, read-only: `show supautils.policy_grants;` and
   `select policyname, cmd from pg_policies where schemaname = 'storage';`.
   The policy names must match this file, or the migration will add duplicates
   instead of replacing them.
2. Add a new timestamped migration with the same SQL. Point
   `storage.policy.test.ts` at it, and make the RLS suite apply its storage shim
   before the migration loop instead of after.
3. Remove the file from `sql_paths` in `config.toml`.
4. Push under supervision, with a snapshot.
