-- Capability 6, A16: modules switched on per school, and the owner's third
-- answer on a gap (docs/adapting-plan.md, section 8; the plan's database
-- change 7).
--
-- One Rahat, many loadouts (docs/rahat-product-architecture.md, section 1;
-- the founder, 28 November 2026): every school runs the one product, and a
-- school's loadout is its settings plus the modules switched on for it. A
-- module is code in that one product, built because a school needed it, off
-- by default, and then in the library for every later school that needs the
-- same thing. This adds:
--
--   §1 rahat_modules: the library, one row a module, added by the migration
--      that builds the module and by nothing else. Any signed-in person may
--      read what a module is called and what it does: it names no school.
--      It starts empty: no module exists yet.
--   §2 school_modules: a module switched on for a school, and switched off
--      again, with when and by whom. A row is never deleted and never
--      switched on again: switching back on is a new row, so the history
--      stays. Read by the school's staff; written only by Rahat's own
--      applying, with nobody signed in: only the Rahat team adds or switches
--      a module, and a school's admin switches ordinary settings only (the
--      founder, 28 November 2026).
--   §3 case_findings.owner_answer takes 'build_for_this_school': the owner
--      can answer a gap "Rahat builds this as a module for this school",
--      beside "for every school" and "not planned".
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables nothing reads yet,
-- and one more value a gap's answer may take, which nothing writes until
-- the code that offers it is deployed. Its reverse is in supabase/reverse/.

set lock_timeout = '10s';

-- ─── §1 the library of modules ──────────────────────────────────────────────

create table public.rahat_modules (
  -- The module's key in code, such as 'period_attendance'.
  key text primary key,
  -- What it is called and what it does, in the words a school reads.
  name text not null,
  what_it_does text not null,
  added_at timestamptz not null default now(),
  constraint rahat_modules_key_check check (key ~ '^[a-z][a-z0-9_]{0,59}$'),
  constraint rahat_modules_name_check check (name = btrim(name) and char_length(name) between 1 and 120),
  constraint rahat_modules_what_check check (what_it_does = btrim(what_it_does) and char_length(what_it_does) between 1 and 1000)
);
comment on table public.rahat_modules is
  'The library of modules (docs/rahat-product-architecture.md, section 1, "One Rahat, many loadouts"): each a part of the one product that is off unless switched on for a school. Added only by the migration that builds the module; read by anyone signed in, since it names no school.';
alter table public.rahat_modules enable row level security;
revoke all on public.rahat_modules from anon, authenticated, service_role;
grant select on public.rahat_modules to authenticated;
create policy rahat_modules_read on public.rahat_modules
  for select to authenticated
  using (true);

-- ─── §2 a module switched on for a school ──────────────────────────────────

create table public.school_modules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  module_key text not null references public.rahat_modules(key),
  switched_on_at timestamptz not null default now(),
  switched_on_by uuid references auth.users(id) on delete set null,
  -- Switched off: kept, never deleted, and never switched on again.
  switched_off_at timestamptz,
  switched_off_by uuid references auth.users(id) on delete set null,
  unique (id, school_id),
  constraint school_modules_off_check check (
    (switched_off_at is null and switched_off_by is null)
    or (switched_off_at is not null and switched_off_at >= switched_on_at)
  )
);
comment on table public.school_modules is
  'The modules switched on for each school (docs/rahat-product-architecture.md, section 1): one row from the day a module is switched on, closed when it is switched off, never deleted and never reopened, so a school''s loadout has its history. At most one open row for a school and a module. Read by the school''s staff; written only by Rahat''s own applying, with nobody signed in.';
alter table public.school_modules enable row level security;
revoke all on public.school_modules from anon, authenticated, service_role;
grant select on public.school_modules to authenticated;
create policy school_modules_staff_read on public.school_modules
  for select to authenticated
  using (public.is_school_staff(school_id));

create unique index school_modules_on_idx on public.school_modules (school_id, module_key)
  where switched_off_at is null;
create index school_modules_module_idx on public.school_modules (module_key);
create index school_modules_on_by_idx on public.school_modules (switched_on_by) where switched_on_by is not null;
create index school_modules_off_by_idx on public.school_modules (switched_off_by) where switched_off_by is not null;

-- A row is born switched on, and the one thing that ever changes is that it
-- is switched off, once; who did either is emptied when their account goes.
create or replace function public.school_modules_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.switched_off_at is not null or new.switched_off_by is not null then
      raise exception 'a module is switched on first, and switched off later'
        using errcode = 'check_violation', hint = 'school_module_fixed';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id or new.school_id is distinct from old.school_id
     or new.module_key is distinct from old.module_key
     or new.switched_on_at is distinct from old.switched_on_at
     -- A stamp may only be emptied, which is what deleting the account
     -- behind it does (on delete set null).
     or (new.switched_on_by is not null and new.switched_on_by is distinct from old.switched_on_by)
     or (old.switched_off_at is not null
         and (new.switched_off_at is distinct from old.switched_off_at
              or (new.switched_off_by is not null and new.switched_off_by is distinct from old.switched_off_by))) then
    raise exception 'a module switched on for a school changes only by being switched off, once'
      using errcode = 'check_violation', hint = 'school_module_fixed';
  end if;
  return new;
end;
$$;
revoke execute on function public.school_modules_guard() from public, anon, authenticated, service_role;
comment on function public.school_modules_guard() is
  'A module switched on for a school is born on and changes only by being switched off, once (hint school_module_fixed). Fired only by its trigger.';
create trigger school_modules_guard before insert or update on public.school_modules
  for each row execute function public.school_modules_guard();

-- ─── §3 the owner's third answer on a gap ───────────────────────────────────
-- Widening a check: every stored answer is one of the two kept here.

alter table public.case_findings drop constraint case_findings_gap_check;
alter table public.case_findings add constraint case_findings_gap_check check (
  (gap_why is null or (outcome is not distinct from 'gap' and gap_why = btrim(gap_why) and char_length(gap_why) between 1 and 1000))
  and (owner_answer is null or (outcome is not distinct from 'gap'
       and owner_answer in ('build_for_this_school', 'build_for_every_school', 'not_planned')))
);
