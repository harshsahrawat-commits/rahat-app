-- Public waitlist signups from the marketing site (userahat.com).
--
-- Unlike every other table in this schema, the waitlist is NOT tenant-scoped:
-- it captures anonymous leads (name, email/phone, school) BEFORE anyone has an
-- account, so there is no school_id / auth.uid() to scope to. It is therefore
-- locked DOWN rather than tenant-scoped, two ways:
--   1. The public PostgREST roles (anon, authenticated) get NO data-access grant
--      — no select/insert/update/delete — and we additionally `revoke all` below
--      to strip even the harmless default-privilege set (TRUNCATE/REFERENCES/
--      TRIGGER/MAINTAIN) Supabase auto-grants on new public tables. So a waitlist
--      row can't be read or written through the public API at all. This
--      deliberately differs from the tenant tables, which grant `authenticated`
--      and lean on RLS; a logged-in teacher has no business reading lead PII.
--   2. RLS is enabled with NO policies, as a second wall behind the grants.
-- The only reader/writer is the /api/waitlist route via the service-role client
-- (lib/supabase/admin.ts), which has an explicit grant below and bypasses RLS.
-- This still satisfies the repo's "every table enables RLS" guard
-- (supabase/migrations.test.ts) and its cross-tenant coverage check (lockdown +
-- service-role assertions live in supabase/rls.integration.test.ts).

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  contact text not null,
  -- 'email' | 'phone' — derived by the route from the validated contact.
  contact_kind text not null check (contact_kind in ('email', 'phone')),
  name text not null default '',
  role text not null default '',
  school text not null default '',
  city text not null default '',
  source text not null default 'unknown'
);

-- Dedupe repeat signups. Emails fold case via lower(); the route canonicalizes
-- phone contacts to bare digits before insert (lib/contact.ts canonicalizePhone)
-- so phone formats collapse to one key too. A second signup with the same
-- contact is a no-op: the route inserts and treats a unique violation as
-- success, so re-submitting never errors or doubles a row.
create unique index waitlist_contact_unique on public.waitlist (lower(contact));

-- Newest-first listing for whoever reviews leads.
create index waitlist_created_at_idx on public.waitlist (created_at desc);

-- Second wall: RLS on, with NO policies. Even if a future migration mistakenly
-- granted a public role, RLS would still deny every row.
alter table public.waitlist enable row level security;

-- Grants. Auto-expose was disabled at project creation (see the v1 initial
-- schema), so privileges are explicit. The public API roles get nothing on
-- purpose: strip the default-privilege grant Supabase applies to new tables,
-- then grant only the trusted, server-only service role (the /api/waitlist
-- admin client, which also bypasses RLS).
revoke all on public.waitlist from anon, authenticated;
grant select, insert, update, delete on public.waitlist to service_role;
