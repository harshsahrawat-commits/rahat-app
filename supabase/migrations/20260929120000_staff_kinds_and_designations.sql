-- School structure, step 4a: the school's own kinds of staff account, its
-- designations, and the staff record a school can keep of every employee.
--
-- WHY THIS EXISTS. docs/staff-kinds.md (decided 29 September 2026): a CBSE
-- school's staff is far wider than the five account kinds Rahat knew
-- (admin, principal, teacher, office, counsellor). Counsellors are mandatory
-- specialists who handle health information; the office is several clerical
-- and financial functions; drivers, nurses, laboratory and estate staff never
-- sign in but belong on the school's record, because the census counts them.
-- So the KINDS become the school's own list, seeded from Rahat's defaults,
-- each a bundle of codes from one permission catalogue that is the same for
-- every school (lib/permissions/catalogue.ts). A DESIGNATION (TGT, Laboratory
-- Assistant, Bus Conductor) is the post title, kept apart from the kind, as
-- docs/school-architecture.md part 7 already separates them.
--
-- WHAT IT DOES.
--   §1 staff_designations: the school's list of post titles, and
--      staff.designation_id.
--   §2 staff_kinds: a kind has a name, a description, its codes, and a
--      base_role, which is what staff.role becomes for the people on it. The
--      five built-in kinds keep their old role words; every other kind is
--      'custom'. So has_role(), is_admin() and every existing policy keep
--      working unchanged until the access rule is rebuilt (#64). A kind can
--      say "no sign-in": a person on it can never hold a login.
--   §3 staff_kind_proposals: what Rahat proposed for a kind from the admin's
--      description, and what the admin decided. Provenance, as the
--      configuration model asks (docs/school-configuration-model.md, part 7).
--   §4 The default kinds: written into every school that exists, and into
--      every school created later (a trigger on schools). Then every staff
--      row is pointed at the kind its role names.
--   §5 staff.role is DERIVED. For a signed-in caller the kind is required and
--      the role is always overwritten from it; a client cannot set a role
--      directly any more. A connection with no signed-in caller (the seed,
--      the tenant-isolation suite, the Rahat team) may still insert a row by
--      role alone, and the trigger finds the kind for it, so nothing that
--      exists breaks.
--   §6 staff.joined_on and staff.left_on: recorded only. Access does not yet
--      follow them (#64).
--   §7 staff_role_write_guard re-poured: the kind, the designation and the
--      dates are the admin's to change, like the role was.
--   §8 The floor for a custom kind: is_school_staff() admits 'custom' (every
--      member of staff reads the school's set-up), and the school-wide read of
--      children's names admits 'custom' too, because the owner's rule (#64)
--      is that any staff member sees every child's name. Nothing else opens:
--      a custom kind passes no has_role() list, so it writes no record and
--      reads no marks, attendance or health through the database. What the
--      app then shows a custom kind is decided by its codes (lib/permissions).
--   §9 vocab_admin_write: the school's own lists are the admin's (part 10),
--      not the principal's.
--   §10 Two functions for the Staff screen, service_role only:
--      auth_account_id(addr) finds a sign-in by address without minting one,
--      and auth_end_sessions(uid) signs a person out of every device.
--
-- HINTS raised here, read by lib/school/setup-errors.ts: kind_required,
-- kind_retired, kind_moves_school, kind_no_sign_in, kind_codes_invalid,
-- designation_moves_school, staff_left_before_joined.

set lock_timeout = '10s';

-- ─── §1 designations ─────────────────────────────────────────────────────────

create table public.staff_designations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id)
);
comment on table public.staff_designations is
  'The school''s own post titles (TGT, PRT, Laboratory Assistant, Bus Conductor). A title is not an account kind and grants nothing (docs/staff-kinds.md, part 2).';

create unique index staff_designations_name_uq on public.staff_designations (school_id, lower(name));
create index staff_designations_school_idx on public.staff_designations (school_id);
alter table public.staff_designations enable row level security;
create trigger staff_designations_updated_at before update on public.staff_designations
  for each row execute function public.set_updated_at();

-- A designation in use cannot be deleted (the default, no action); the admin
-- archives it instead, as with subjects.
alter table public.staff add column designation_id uuid;
alter table public.staff
  add constraint staff_designation_school_fkey
  foreign key (designation_id, school_id) references public.staff_designations (id, school_id);
create index staff_designation_idx on public.staff (designation_id, school_id);

-- ─── §2 kinds ────────────────────────────────────────────────────────────────

-- The codes the database will accept on a kind. The same list as
-- lib/permissions/catalogue.ts; a test keeps the two equal.
create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.read_names', 'pupils.read_details', 'pupils.write_details',
    'attendance.own_sections', 'attendance.all',
    'marks.own_groups', 'marks.all',
    'health.read', 'health.write',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

-- Every code known, none repeated, and the two admin-only codes only on the
-- Admin kind.
create or replace function public.staff_kind_codes_valid(codes text[], base_role text) returns boolean
  language sql immutable as $$
  select coalesce(codes, '{}') = '{}' or (
    (select bool_and(public.permission_code_is_known(c)) from unnest(codes) as c)
    and (select count(*) = count(distinct c) from unnest(codes) as c)
    and (base_role = 'admin' or not (codes && array['setup.manage', 'staff.manage']))
  );
$$;

revoke execute on function public.permission_code_is_known(text) from public, anon;
revoke execute on function public.staff_kind_codes_valid(text[], text) from public, anon;
grant execute on function public.permission_code_is_known(text) to authenticated;
grant execute on function public.staff_kind_codes_valid(text[], text) to authenticated;

create table public.staff_kinds (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  description text not null default '' check (char_length(description) <= 600),
  codes text[] not null default '{}',
  -- The five built-in kinds are 'admin', 'principal', 'teacher', 'office' and
  -- 'counselor'; the other defaults have their own keys; a school's own kind
  -- has none.
  built_in_key text check (built_in_key is null or built_in_key ~ '^[a-z_]{1,32}$'),
  -- What staff.role becomes for people on this kind (§5).
  base_role text not null default 'custom'
    check (base_role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')),
  no_sign_in boolean not null default false,
  status text not null default 'active' check (status in ('draft', 'active', 'retired')),
  version integer not null default 1 check (version >= 1),
  created_by uuid,
  approved_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint staff_kinds_codes_valid check (public.staff_kind_codes_valid(codes, base_role)),
  -- Only the Admin kind carries the admin role, and it always does.
  constraint staff_kinds_admin_is_admin check (coalesce(built_in_key = 'admin', false) = (base_role = 'admin')),
  -- A kind that cannot sign in grants nothing that needs a screen.
  constraint staff_kinds_no_sign_in_no_codes check (not no_sign_in or codes = '{}')
);
comment on table public.staff_kinds is
  'The school''s own kinds of staff account: a name, a description and a bundle of codes from Rahat''s permission catalogue (docs/staff-kinds.md). staff.role is derived from base_role until #64.';

create unique index staff_kinds_name_uq on public.staff_kinds (school_id, lower(name));
create unique index staff_kinds_built_in_uq on public.staff_kinds (school_id, built_in_key) where built_in_key is not null;
create index staff_kinds_school_idx on public.staff_kinds (school_id);
alter table public.staff_kinds enable row level security;
create trigger staff_kinds_updated_at before update on public.staff_kinds
  for each row execute function public.set_updated_at();

alter table public.staff add column kind_id uuid;
alter table public.staff
  add constraint staff_kind_school_fkey
  foreign key (kind_id, school_id) references public.staff_kinds (id, school_id);
create index staff_kind_idx on public.staff (kind_id, school_id);

-- ─── §3 proposals ────────────────────────────────────────────────────────────

create table public.staff_kind_proposals (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  kind_id uuid,
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  description text not null check (char_length(description) <= 600),
  proposed_codes text[] not null default '{}',
  -- One short reason per proposed code, keyed by the code.
  reasons jsonb not null default '{}'::jsonb,
  model text,
  decided_codes text[],
  decision text not null default 'pending' check (decision in ('pending', 'approved', 'rejected')),
  proposed_by uuid,
  decided_by uuid,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (id, school_id),
  foreign key (kind_id, school_id) references public.staff_kinds (id, school_id)
);
comment on table public.staff_kind_proposals is
  'What Rahat proposed for a kind from the admin''s description, and what the admin decided: the provenance of a school''s own kind.';

create index staff_kind_proposals_school_idx on public.staff_kind_proposals (school_id, created_at desc);
create index staff_kind_proposals_kind_idx on public.staff_kind_proposals (kind_id, school_id);
alter table public.staff_kind_proposals enable row level security;

-- ─── §4 the default kinds ────────────────────────────────────────────────────
-- Callable by no one: it runs from the trigger below and from this migration.

create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up and manages staff.',
     array['setup.manage', 'staff.manage', 'pupils.read_names', 'pupils.read_details', 'pupils.write_details',
           'attendance.own_sections', 'attendance.all', 'marks.own_groups', 'marks.all', 'health.read', 'health.write',
           'documents.capture', 'tasks.review', 'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'],
     false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress and stage in-charges: every child, every record, health read only.',
     array['pupils.read_names', 'pupils.read_details', 'pupils.write_details', 'attendance.all', 'marks.all',
           'health.read', 'documents.capture', 'tasks.review', 'reports.issue'],
     false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, pre-primary and physical education teachers: their own Sections and groups.',
     array['pupils.read_names', 'pupils.read_details', 'attendance.own_sections', 'marks.own_groups', 'documents.capture'],
     false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: children''s details and health, no marks entry.',
     array['pupils.read_names', 'pupils.read_details', 'health.read', 'health.write', 'attendance.all'],
     false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: children''s records, documents and the Tasks queue; no marks, no health.',
     array['pupils.read_names', 'pupils.read_details', 'pupils.write_details', 'attendance.all', 'documents.capture', 'tasks.review'],
     false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: children''s names and, when fees are built, the fee ledger.',
     array['pupils.read_names', 'fees.manage'],
     false),
    (s, 'medical', 'custom', 'Medical',
     'Nurse and doctor: children''s names and health information.',
     array['pupils.read_names', 'health.read', 'health.write'],
     false),
    (s, 'library_lab', 'custom', 'Library and laboratory',
     'Librarian and laboratory staff: children''s names and, when built, the library.',
     array['pupils.read_names', 'library.manage'],
     false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge, drivers and conductors: children''s names and, when built, routes and who rides them.',
     array['pupils.read_names', 'transport.manage'],
     false),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     true)
  on conflict do nothing;
$$;

revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated;

create or replace function public.schools_seed_staff_kinds() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_default_staff_kinds(new.id);
  return new;
end;
$$;
revoke execute on function public.schools_seed_staff_kinds() from public, anon, authenticated;

create trigger schools_seed_staff_kinds
  after insert on public.schools
  for each row execute function public.schools_seed_staff_kinds();

-- Every school that already exists gets the defaults, and every staff row is
-- pointed at the kind its role names. A row whose role names no kind (the
-- tenant-isolation suite keeps a 'parent' canary) is left as it is.
select public.seed_default_staff_kinds(s.id) from public.schools s;

update public.staff st
  set kind_id = k.id
  from public.staff_kinds k
  where k.school_id = st.school_id and k.built_in_key = st.role and st.kind_id is null;

-- ─── §5 the role follows the kind ────────────────────────────────────────────
-- Named to sort before staff_role_vocab_check and staff_role_write_guard, so
-- the derived role is what those two see.

insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'role', 'custom', 'Custom kind', 6);

create or replace function public.staff_a_kind_derives_role() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_kind public.staff_kinds%rowtype;
begin
  -- A signed-in caller who is not the admin is refused by the guard that runs
  -- after this trigger; step aside so the refusal names the real reason.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;

  if new.kind_id is null then
    if (select auth.uid()) is not null then
      raise exception 'a staff member needs a kind of account (school %)', new.school_id
        using errcode = 'check_violation', hint = 'kind_required';
    end if;
    -- No signed-in caller: the seed, the suite, the Rahat team. Find the kind
    -- the role names, if the school has it; otherwise keep the row as given.
    select k.* into v_kind from public.staff_kinds k
      where k.school_id = new.school_id and k.built_in_key = new.role;
    if found then
      new.kind_id := v_kind.id;
    end if;
    return new;
  end if;

  select k.* into v_kind from public.staff_kinds k where k.id = new.kind_id;
  if not found or v_kind.school_id <> new.school_id then
    raise exception 'the kind belongs to another school (staff %)', new.id
      using errcode = 'check_violation', hint = 'kind_moves_school';
  end if;
  if v_kind.status = 'retired' and (tg_op = 'INSERT' or new.kind_id is distinct from old.kind_id) then
    raise exception 'that kind of account has been retired (staff %)', new.id
      using errcode = 'check_violation', hint = 'kind_retired';
  end if;
  if v_kind.no_sign_in and new.user_id is not null then
    raise exception 'that kind of account cannot sign in (staff %)', new.id
      using errcode = 'check_violation', hint = 'kind_no_sign_in';
  end if;
  new.role := v_kind.base_role;
  return new;
end;
$$;
revoke execute on function public.staff_a_kind_derives_role() from public, anon, authenticated;

create trigger staff_a_kind_derives_role
  before insert or update on public.staff
  for each row execute function public.staff_a_kind_derives_role();

-- A kind that is switched to "no sign-in", or retired, must not strand the
-- people on it: refused while anyone with a login holds it.
create or replace function public.staff_kinds_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if new.school_id is distinct from old.school_id then
    raise exception 'a kind keeps its school (kind %)', old.id
      using errcode = 'check_violation', hint = 'kind_moves_school';
  end if;
  if new.no_sign_in and not old.no_sign_in
     and exists (select 1 from public.staff st where st.kind_id = old.id and st.user_id is not null) then
    raise exception 'people with a sign-in hold this kind (kind %)', old.id
      using errcode = 'check_violation', hint = 'kind_no_sign_in';
  end if;
  if new.base_role is distinct from old.base_role and old.built_in_key is not null then
    raise exception 'a built-in kind keeps its base role (kind %)', old.id
      using errcode = 'check_violation', hint = 'kind_codes_invalid';
  end if;
  -- A changed bundle is a new version; the people on the kind follow it,
  -- because the app reads a person's codes through their kind.
  if new.codes is distinct from old.codes or new.no_sign_in is distinct from old.no_sign_in then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;
revoke execute on function public.staff_kinds_guard() from public, anon, authenticated;

create trigger staff_kinds_guard
  before update on public.staff_kinds
  for each row execute function public.staff_kinds_guard();

-- ─── §6 joined and left ──────────────────────────────────────────────────────

alter table public.staff add column joined_on date;
alter table public.staff add column left_on date;
alter table public.staff
  add constraint staff_left_after_joined check (left_on is null or joined_on is null or left_on >= joined_on);

-- The designation must belong to the same school: the composite key above
-- says so, and this names the refusal.
create or replace function public.staff_designation_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.designation_id is not null and not exists (
    select 1 from public.staff_designations d where d.id = new.designation_id and d.school_id = new.school_id
  ) then
    raise exception 'the designation belongs to another school (staff %)', new.id
      using errcode = 'check_violation', hint = 'designation_moves_school';
  end if;
  if new.left_on is not null and new.joined_on is not null and new.left_on < new.joined_on then
    raise exception 'a person cannot leave before they joined (staff %)', new.id
      using errcode = 'check_violation', hint = 'staff_left_before_joined';
  end if;
  return new;
end;
$$;
revoke execute on function public.staff_designation_guard() from public, anon, authenticated;

create trigger staff_b_designation_guard
  before insert or update of designation_id, joined_on, left_on on public.staff
  for each row execute function public.staff_designation_guard();

-- ─── §7 the guard covers the new columns ─────────────────────────────────────
-- Same function, same name: the kind, the designation and the dates are the
-- admin's to change, like the role. Everything else the guard did stays.

create or replace function public.staff_role_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removes_admin boolean := false;
begin
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_admin(new.school_id) then
      raise exception 'only an admin may add staff (school %)', new.school_id
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not public.is_admin(old.school_id) then
      raise exception 'only an admin may remove staff (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null;
  else
    if (old.role = 'admin'
        or new.role is distinct from old.role
        or new.kind_id is distinct from old.kind_id
        or new.designation_id is distinct from old.designation_id
        or new.joined_on is distinct from old.joined_on
        or new.left_on is distinct from old.left_on
        or new.user_id is distinct from old.user_id
        or new.school_id is distinct from old.school_id)
       and not (public.is_admin(old.school_id) and public.is_admin(new.school_id))
    then
      raise exception 'only an admin may change an account kind or an admin''s account (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    v_removes_admin := old.role = 'admin' and old.user_id is not null
      and (new.role is distinct from 'admin'
           or new.user_id is null
           or new.school_id is distinct from old.school_id);
  end if;

  if v_removes_admin then
    perform 1 from public.schools where id = old.school_id for no key update;
    if not exists (
      select 1 from public.staff st
      where st.school_id = old.school_id and st.role = 'admin'
        and st.user_id is not null and st.id <> old.id
    ) then
      raise exception 'a school''s last admin cannot be removed (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

comment on function public.staff_role_write_guard() is
  'Only an admin gives, changes or removes an account kind, a designation or the joined/left dates, touches an admin''s row, or adds or removes staff; a school''s last admin cannot be removed. No-JWT connections (the Rahat team, the seed, cascades) are exempt. Steps 2 and 4a of the school rebuild.';

-- ─── §8 the floor for a custom kind ──────────────────────────────────────────

create or replace function public.is_school_staff(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
  );
$$;

comment on function public.is_school_staff(uuid) is
  'True when the signed-in person works at school s on any kind of account, the school''s own kinds included. Every member of staff reads the school''s set-up through this.';

drop policy students_select_school_staff on public.students;
create policy students_select_school_staff on public.students for select
  using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor', 'teacher', 'custom'])
  );

-- ─── §9 the school's lists are the admin's ───────────────────────────────────

drop policy vocab_admin_write on public.vocab;
create policy vocab_admin_write on public.vocab for all
  using (school_id is not null and public.is_admin(school_id))
  with check (school_id is not null and public.is_admin(school_id));

-- ─── §10 two functions for the Staff screen ──────────────────────────────────
-- Same shape and the same reasoning as auth_account_exists (20260805140000):
-- both answer about somebody else's account, so EXECUTE is service_role only,
-- reached from the admin client after the admin gate.

create or replace function public.auth_account_id(addr text)
  returns uuid
  language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u
  where lower(u.email) = lower(btrim(addr))
  limit 1;
$$;

comment on function public.auth_account_id(text) is
  'The sign-in behind an email address, or null, so the Staff screen can attach an existing account instead of minting one. SERVICE ROLE ONLY: an email-enumeration oracle otherwise.';

revoke execute on function public.auth_account_id(text) from public, anon, authenticated;
grant execute on function public.auth_account_id(text) to service_role;

-- Ends every session of one account. GoTrue refuses a token whose session
-- row is gone, and the app asks GoTrue on every request, so the sign-out takes
-- effect at once. Refresh tokens go with the sessions.
create or replace function public.auth_end_sessions(target uuid)
  returns integer
  language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from auth.refresh_tokens where user_id = target::text;
  delete from auth.sessions where user_id = target;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.auth_end_sessions(uuid) is
  'Signs one account out of every device by deleting its sessions and refresh tokens. SERVICE ROLE ONLY, reached from the Staff screen after the admin gate has checked the person belongs to the admin''s school.';

revoke execute on function public.auth_end_sessions(uuid) from public, anon, authenticated;
grant execute on function public.auth_end_sessions(uuid) to service_role;

-- ─── §11 grants and policies ─────────────────────────────────────────────────
-- As in step 3 (20260922180000): revoke everything first (issue #46), grant to
-- authenticated only, one policy per command. Every member of staff reads the
-- school's designations and kinds; only the admin writes them. Proposals are
-- the admin's alone, and are never deleted.

revoke all on public.staff_designations from anon, authenticated, service_role;
revoke all on public.staff_kinds from anon, authenticated, service_role;
revoke all on public.staff_kind_proposals from anon, authenticated, service_role;
grant select, insert, update, delete on public.staff_designations to authenticated;
grant select, insert, update on public.staff_kinds to authenticated;
grant select, insert, update on public.staff_kind_proposals to authenticated;

create policy staff_designations_staff_read on public.staff_designations for select to authenticated
  using (public.is_school_staff(school_id));
create policy staff_designations_admin_insert on public.staff_designations for insert to authenticated
  with check (public.is_admin(school_id));
create policy staff_designations_admin_update on public.staff_designations for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy staff_designations_admin_delete on public.staff_designations for delete to authenticated
  using (public.is_admin(school_id));

create policy staff_kinds_staff_read on public.staff_kinds for select to authenticated
  using (public.is_school_staff(school_id));
create policy staff_kinds_admin_insert on public.staff_kinds for insert to authenticated
  with check (public.is_admin(school_id));
create policy staff_kinds_admin_update on public.staff_kinds for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

create policy staff_kind_proposals_admin_read on public.staff_kind_proposals for select to authenticated
  using (public.is_admin(school_id));
create policy staff_kind_proposals_admin_insert on public.staff_kind_proposals for insert to authenticated
  with check (public.is_admin(school_id));
create policy staff_kind_proposals_admin_update on public.staff_kind_proposals for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

reset lock_timeout;
