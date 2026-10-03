-- Staff set-up presets for every school, the scope of an in-charge, and the
-- per-person abilities, ahead of the screens that use them.
--
-- WHY THIS EXISTS. The owner planned a school's staff set-up on 3 October 2026
-- (#225, docs/staff-kinds.md section 8): every school starts with the ten kinds
-- of account AND, for each, its usual post titles (PGT, TGT, PRT, NTT, PET for a
-- teacher; Principal, Vice Principal, Headmistress, Headmaster, In-charge for the
-- Principal kind; and so on) and the responsibilities it usually holds
-- (In charge of a part of the school; Head of department; Examination duty...).
-- The school can rename, add or stop using any of them. Until now a new school's
-- post titles and responsibilities started empty and titles were tied to no kind.
-- The same day the owner decided that the admin can GIVE one person abilities
-- beyond their kind and TAKE AWAY abilities their kind gives, each for the whole
-- school, some Classes or one Section, with dates (#64, #225), and that every
-- person edits their own name and phone (#225). This migration lays all of that
-- down. It is additive: the app deployed before it keeps working unchanged, and
-- nothing here changes what anyone can see or do. The access rebuild (#64)
-- reads the abilities and the in-charge scope later.
--
-- WHAT IT DOES.
--   §1 staff_designations gains kind_id (the kind a post title belongs to;
--      null for a title the school ties to no kind), built_in_key (Rahat's
--      preset it came from, fixed once set) and usual_level_from/to (the
--      Classes a title usually teaches, by Class level: PRT 1 to 5; null for
--      any). A preset's key and school never change (designation_key_fixed).
--   §2 seed_default_staff_designations(s): the 45 preset titles, idempotent. A
--      title the school already typed by hand with a preset's name (TGT, PRT)
--      becomes that preset instead of a second row.
--   §3 vocab.archived_at, so a school can stop using a responsibility without
--      deleting it; seed_default_responsibilities(s): the nine preset
--      responsibilities as the school's own vocab rows, each saying in meta
--      which kind it is for and what it applies to (a Section, Classes, a
--      subject, or nothing). A preset's code and key never change and it is
--      never deleted, only stopped (responsibility_key_fixed,
--      responsibility_preset_kept). class_teacher stays the one global code.
--   §4 The schools trigger seeds kinds, then titles, then responsibilities;
--      every existing school gets them now.
--   §5 responsibility_assignments.class_level_ids: the Classes an "In charge of
--      a part of the school" covers; null means the whole school. The guard
--      also refuses a new assignment of a responsibility the school stopped
--      using (responsibility_retired) and a Class of another school
--      (responsibility_class_unknown), and keeps the Classes fixed once given.
--   §6 staff_abilities: an ability given to one person beyond their kind, or
--      taken away from them, with a scope and dates. Only the admin writes;
--      the admin and the person themselves read. Nothing is deleted: an
--      ability ends. my_staff_id(s): the signed-in person's staff row in a
--      school, while they have not left it.
--   §7 staff.phone, and a person may change their own name, phone and (to the
--      address they sign in with) email.
--   §8 school_exists(slug): whether a school address exists at all, so a page
--      can say "This page belongs to a school you don't work at" instead of
--      "This page doesn't exist" (#228). It answers nothing else.
--
-- LEFT UNTOUCHED, on purpose: co_class_teacher (the deployed Staff page still
-- offers it; it goes in the access rebuild's tidy-up, #198), every access rule
-- on children's records (#64), and whether a title must match its holder's kind.
--
-- HINTS raised here, read by lib/school/setup-errors.ts: designation_key_fixed,
-- responsibility_key_fixed, responsibility_preset_kept, responsibility_retired,
-- responsibility_class_unknown, ability_not_for_admin, ability_no_sign_in,
-- ability_class_unknown, ability_moves, ability_is_dated, staff_email_not_sign_in.

set lock_timeout = '10s';

-- ─── §1 post titles belong to a kind ────────────────────────────────────────

alter table public.staff_designations
  add column kind_id uuid,
  add column built_in_key text,
  add column usual_level_from smallint,
  add column usual_level_to smallint;

alter table public.staff_designations
  add constraint staff_designations_kind_school_fkey
    foreign key (kind_id, school_id) references public.staff_kinds (id, school_id) on delete restrict,
  add constraint staff_designations_built_in_key_check
    check (built_in_key is null or built_in_key ~ '^[a-z_]{1,40}$'),
  add constraint staff_designations_usual_levels_check
    check (
      (usual_level_from is null) = (usual_level_to is null)
      and (usual_level_from is null or (
        usual_level_from between -3 and 12
        and usual_level_to between -3 and 12
        and usual_level_from <= usual_level_to))
    );

create unique index staff_designations_built_in_uq
  on public.staff_designations (school_id, built_in_key) where built_in_key is not null;
create index staff_designations_kind_idx on public.staff_designations (kind_id, school_id);

comment on column public.staff_designations.kind_id is
  'The kind of account this post title belongs to (PGT to Teacher); null for a title the school ties to no kind.';
comment on column public.staff_designations.built_in_key is
  'The Rahat preset this title came from (pgt, vice_principal); fixed once set, so a renamed preset is still recognised.';
comment on column public.staff_designations.usual_level_from is
  'With usual_level_to: the Class levels this title usually teaches (PRT 1 to 5, NTT -3 to 0), counted as class_levels.standard_level. Rahat suggests these Classes and never limits to them.';

create or replace function public.staff_designations_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(old.school_id) then
    return new;
  end if;
  if (select auth.uid()) is not null and (
    new.built_in_key is distinct from old.built_in_key
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a preset post title keeps its key and its school (designation %)', old.id
      using errcode = 'check_violation', hint = 'designation_key_fixed';
  end if;
  return new;
end;
$$;
comment on function public.staff_designations_guard() is
  'A post title keeps its Rahat preset key and its school once set (#225). The admin renames it, ties it to a kind, sets its usual Classes, or stops using it.';
revoke execute on function public.staff_designations_guard() from public, anon, authenticated;
create trigger staff_designations_guard
  before update on public.staff_designations
  for each row execute function public.staff_designations_guard();

-- ─── §2 the preset post titles ──────────────────────────────────────────────
-- Callable by no one: it runs from the schools trigger and from this migration.
-- The same list as lib/school/presets.ts; a test keeps the two equal.

create or replace function public.seed_default_staff_designations(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_designations
    (school_id, kind_id, built_in_key, name, sort_order, usual_level_from, usual_level_to)
  select s, k.id, d.key, d.name, d.sort_order, d.lo, d.hi
  from (values
    ('admin', 'school_administrator', 'School Administrator', 10, null::smallint, null::smallint),
    ('principal', 'principal', 'Principal', 20, null, null),
    ('principal', 'vice_principal', 'Vice Principal', 21, null, null),
    ('principal', 'headmistress', 'Headmistress', 22, null, null),
    ('principal', 'headmaster', 'Headmaster', 23, null, null),
    ('principal', 'in_charge', 'In-charge', 24, null, null),
    ('teacher', 'pgt', 'PGT', 30, 11, 12),
    ('teacher', 'tgt', 'TGT', 31, 6, 10),
    ('teacher', 'prt', 'PRT', 32, 1, 5),
    ('teacher', 'ntt', 'NTT', 33, -3, 0),
    ('teacher', 'pet', 'PET', 34, null, null),
    ('counselor', 'counsellor_wellness_teacher', 'Counsellor & Wellness Teacher', 40, null, null),
    ('counselor', 'career_counsellor', 'Career Counsellor', 41, null, null),
    ('counselor', 'special_educator', 'Special Educator', 42, null, null),
    ('office', 'administrative_officer', 'Administrative Officer', 50, null, null),
    ('office', 'office_superintendent', 'Office Superintendent', 51, null, null),
    ('office', 'head_clerk', 'Head Clerk', 52, null, null),
    ('office', 'upper_division_clerk', 'Upper Division Clerk', 53, null, null),
    ('office', 'lower_division_clerk', 'Lower Division Clerk', 54, null, null),
    ('office', 'admissions_clerk', 'Admissions Clerk', 55, null, null),
    ('office', 'receptionist', 'Receptionist', 56, null, null),
    ('accounts', 'accounts_officer', 'Accounts Officer', 60, null, null),
    ('accounts', 'accountant', 'Accountant', 61, null, null),
    ('accounts', 'cashier', 'Cashier', 62, null, null),
    ('medical', 'medical_officer', 'Medical Officer', 70, null, null),
    ('medical', 'nurse', 'Nurse', 71, null, null),
    ('medical', 'compounder', 'Compounder', 72, null, null),
    ('library_lab', 'librarian', 'Librarian', 80, null, null),
    ('library_lab', 'library_assistant', 'Library Assistant', 81, null, null),
    ('library_lab', 'laboratory_assistant', 'Laboratory Assistant', 82, null, null),
    ('library_lab', 'laboratory_technical_assistant', 'Laboratory Technical Assistant', 83, null, null),
    ('library_lab', 'lab_attendant', 'Lab Attendant', 84, null, null),
    ('transport', 'transport_in_charge', 'Transport In-charge', 90, null, null),
    ('transport', 'driver', 'Driver', 91, null, null),
    ('transport', 'conductor', 'Conductor', 92, null, null),
    ('transport', 'bus_attendant', 'Bus Attendant', 93, null, null),
    ('support', 'multi_tasking_staff', 'Multi-Tasking Staff (Peon)', 100, null, null),
    ('support', 'security_guard', 'Security Guard', 101, null, null),
    ('support', 'night_watchman', 'Night Watchman', 102, null, null),
    ('support', 'housekeeping', 'Housekeeping', 103, null, null),
    ('support', 'gardener', 'Gardener', 104, null, null),
    ('support', 'maintenance', 'Maintenance', 105, null, null)
  ) as d(kind_key, key, name, sort_order, lo, hi)
  join public.staff_kinds k on k.school_id = s and k.built_in_key = d.kind_key
  -- A preset the school already has, renamed or stopped, is left alone.
  where not exists (
    select 1 from public.staff_designations x where x.school_id = s and x.built_in_key = d.key
  )
  -- A title the school typed by hand with a preset's name becomes that preset.
  on conflict (school_id, lower(name)) do update
    set kind_id = coalesce(public.staff_designations.kind_id, excluded.kind_id),
        built_in_key = excluded.built_in_key,
        usual_level_from = coalesce(public.staff_designations.usual_level_from, excluded.usual_level_from),
        usual_level_to = coalesce(public.staff_designations.usual_level_to, excluded.usual_level_to)
    where public.staff_designations.built_in_key is null;
$$;
revoke execute on function public.seed_default_staff_designations(uuid) from public, anon, authenticated, service_role;

-- ─── §3 the preset responsibilities ─────────────────────────────────────────

alter table public.vocab add column archived_at timestamptz;
comment on column public.vocab.archived_at is
  'Set when a school stops using one of its own entries (a responsibility); it stays on record and on every assignment made before.';

-- Callable by no one: it runs from the schools trigger and from this migration.
-- The same list as lib/school/presets.ts; a test keeps the two equal.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

-- A preset responsibility keeps its code and its key, and is stopped rather
-- than deleted, because the access rules recognise some of them by code
-- (in_charge) and assignments name them by code.
create or replace function public.vocab_preset_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if old.meta ? 'built_in_key' then
    if tg_op = 'DELETE' then
      raise exception 'a preset is stopped, not deleted (%)', old.code
        using errcode = 'check_violation', hint = 'responsibility_preset_kept';
    end if;
    if new.code is distinct from old.code
       or new.domain is distinct from old.domain
       or new.school_id is distinct from old.school_id
       or new.meta->'built_in_key' is distinct from old.meta->'built_in_key'
       or new.meta->'scope' is distinct from old.meta->'scope'
    then
      raise exception 'a preset keeps its code and what it applies to (%)', old.code
        using errcode = 'check_violation', hint = 'responsibility_key_fixed';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
comment on function public.vocab_preset_guard() is
  'A preset entry of a school''s list (a responsibility Rahat seeded) keeps its code, key and scope, and is stopped with archived_at rather than deleted (#225).';
revoke execute on function public.vocab_preset_guard() from public, anon, authenticated;
create trigger vocab_preset_guard
  before update or delete on public.vocab
  for each row execute function public.vocab_preset_guard();

-- ─── §4 every school, new and existing ──────────────────────────────────────

create or replace function public.schools_seed_staff_kinds() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_default_staff_kinds(new.id);
  perform public.seed_default_staff_designations(new.id);
  perform public.seed_default_responsibilities(new.id);
  return new;
end;
$$;
revoke execute on function public.schools_seed_staff_kinds() from public, anon, authenticated;

select public.seed_default_staff_designations(s.id), public.seed_default_responsibilities(s.id)
from public.schools s;

-- ─── §5 the part of the school an in-charge leads ───────────────────────────

alter table public.responsibility_assignments add column class_level_ids uuid[];
comment on column public.responsibility_assignments.class_level_ids is
  'For "In charge of a part of the school" (code in_charge): the Classes it covers. Null means the whole school. Fixed once given: a change is a new assignment from a date.';

create or replace function public.responsibility_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.staff_id is distinct from old.staff_id
    or new.code is distinct from old.code
    or new.section_id is distinct from old.section_id
    or new.school_id is distinct from old.school_id
    or new.class_level_ids is distinct from old.class_level_ids
  ) then
    raise exception 'a responsibility keeps its person, its kind, its Section and its Classes (assignment %)', old.id
      using errcode = 'check_violation', hint = 'responsibility_moves';
  end if;
  if not exists (
    select 1 from public.vocab v
    where v.domain = 'responsibility' and v.code = new.code
      and (v.school_id is null or v.school_id = new.school_id)
  ) then
    raise exception 'not a responsibility Rahat or this school knows (code %)', new.code
      using errcode = 'check_violation', hint = 'responsibility_unknown';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.vocab v
    where v.domain = 'responsibility' and v.code = new.code
      and v.school_id = new.school_id and v.archived_at is not null
  ) then
    raise exception 'the school has stopped using this responsibility (code %)', new.code
      using errcode = 'check_violation', hint = 'responsibility_retired';
  end if;
  if new.code in ('class_teacher', 'co_class_teacher') and new.section_id is null then
    raise exception 'a Class teacher is Class teacher of a Section (assignment %)', new.id
      using errcode = 'check_violation', hint = 'class_teacher_needs_section';
  end if;
  -- One Class given the old way counts as the in-charge's Classes.
  if new.code = 'in_charge' and new.class_level_ids is null and new.class_level_id is not null then
    new.class_level_ids := array[new.class_level_id];
  end if;
  if new.class_level_ids is not null and (
    cardinality(new.class_level_ids) = 0
    or cardinality(new.class_level_ids) <> (select count(distinct x) from unnest(new.class_level_ids) as x)
    or exists (
      select 1 from unnest(new.class_level_ids) as x
      where not exists (
        select 1 from public.class_levels cl where cl.id = x and cl.school_id = new.school_id
      )
    )
  ) then
    raise exception 'the Classes must be this school''s, each once (assignment %)', new.id
      using errcode = 'check_violation', hint = 'responsibility_class_unknown';
  end if;
  return new;
end;
$$;
comment on function public.responsibility_assignments_guard() is
  'A responsibility''s code is one Rahat or the school knows and still uses; Class teacher names a Section; an in-charge''s Classes are this school''s; an assignment keeps its person, code, Section and Classes. Steps 4b and the staff presets (#225).';
revoke execute on function public.responsibility_assignments_guard() from public, anon, authenticated;

-- ─── §6 abilities for one person ────────────────────────────────────────────

-- The signed-in person's staff row in school s, while they have not left it
-- (left_on is their last day, by the date in India).
create or replace function public.my_staff_id(s uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select st.id from public.staff st
  where st.school_id = s
    and st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  limit 1;
$$;
revoke execute on function public.my_staff_id(uuid) from public, anon;
grant execute on function public.my_staff_id(uuid) to authenticated;

create table public.staff_abilities (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- A code from the permission catalogue (lib/permissions/catalogue.ts).
  code text not null,
  -- true: given beyond the person's kind. false: taken away from what the kind gives.
  given boolean not null,
  scope text not null default 'school',
  class_level_ids uuid[],
  section_id uuid,
  valid_from date not null,
  valid_to date,
  note text,
  -- The admin who recorded it, stamped by the guard.
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete restrict,
  foreign key (section_id, school_id)
    references public.sections (id, school_id) on delete restrict,
  constraint staff_abilities_code_known check (public.permission_code_is_known(code)),
  constraint staff_abilities_not_admin_only check (code not in ('setup.manage', 'staff.manage')),
  constraint staff_abilities_scope_check check (scope in ('school', 'classes', 'section')),
  constraint staff_abilities_scope_shape check (
    (scope = 'school' and class_level_ids is null and section_id is null)
    or (scope = 'classes' and class_level_ids is not null and cardinality(class_level_ids) >= 1 and section_id is null)
    or (scope = 'section' and section_id is not null and class_level_ids is null)
  ),
  constraint staff_abilities_dates_check check (valid_to is null or valid_to >= valid_from),
  constraint staff_abilities_note_check check (note is null or char_length(note) <= 200)
);
comment on table public.staff_abilities is
  'An ability the admin gives one person beyond their kind (given) or takes away from what their kind gives (not given), for the whole school, some Classes or one Section, with dates (#64, #225). Read by the access rules once they are rebuilt.';

alter table public.staff_abilities enable row level security;
create index staff_abilities_staff_idx on public.staff_abilities (staff_id, code);
create index staff_abilities_section_idx on public.staff_abilities (section_id, school_id);
create index staff_abilities_school_idx on public.staff_abilities (school_id);
create trigger staff_abilities_updated_at before update on public.staff_abilities
  for each row execute function public.set_updated_at();

create or replace function public.staff_abilities_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.staff_id is distinct from old.staff_id
       or new.school_id is distinct from old.school_id
       or new.code is distinct from old.code
       or new.given is distinct from old.given
       or new.scope is distinct from old.scope
       or new.class_level_ids is distinct from old.class_level_ids
       or new.section_id is distinct from old.section_id
       or new.valid_from is distinct from old.valid_from
       or new.created_by is distinct from old.created_by
    then
      raise exception 'an ability keeps its person, what it is, where it applies and when it starts (ability %)', old.id
        using errcode = 'check_violation', hint = 'ability_moves';
    end if;
    if old.valid_to is not null and new.valid_to is distinct from old.valid_to then
      raise exception 'an ability that has ended stays ended (ability %)', old.id
        using errcode = 'check_violation', hint = 'ability_is_dated';
    end if;
    return new;
  end if;
  -- INSERT
  if exists (
    select 1 from public.staff st join public.staff_kinds k on k.id = st.kind_id
    where st.id = new.staff_id and k.built_in_key = 'admin'
  ) then
    raise exception 'the admin''s reach is the admin kind''s (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_not_for_admin';
  end if;
  if exists (
    select 1 from public.staff st join public.staff_kinds k on k.id = st.kind_id
    where st.id = new.staff_id and k.no_sign_in
  ) then
    raise exception 'a person who never signs in holds no abilities (staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_no_sign_in';
  end if;
  if new.class_level_ids is not null and (
    cardinality(new.class_level_ids) <> (select count(distinct x) from unnest(new.class_level_ids) as x)
    or exists (
      select 1 from unnest(new.class_level_ids) as x
      where not exists (
        select 1 from public.class_levels cl where cl.id = x and cl.school_id = new.school_id
      )
    )
  ) then
    raise exception 'the Classes must be this school''s, each once (ability for staff %)', new.staff_id
      using errcode = 'check_violation', hint = 'ability_class_unknown';
  end if;
  new.created_by := public.my_staff_id(new.school_id);
  return new;
end;
$$;
comment on function public.staff_abilities_guard() is
  'An ability is given or taken from one person who signs in and is not the admin, for this school''s Classes or Section; once recorded only its end date (once) and note change; the admin who recorded it is stamped (#225).';
revoke execute on function public.staff_abilities_guard() from public, anon, authenticated;
create trigger staff_abilities_guard
  before insert or update on public.staff_abilities
  for each row execute function public.staff_abilities_guard();

revoke all on public.staff_abilities from anon, authenticated, service_role;
grant select, insert, update on public.staff_abilities to authenticated;

-- The admin reads every ability in the school; a person reads their own.
create policy staff_abilities_read on public.staff_abilities for select to authenticated
  using (public.is_admin(school_id) or staff_id = public.my_staff_id(school_id));
create policy staff_abilities_admin_insert on public.staff_abilities for insert to authenticated
  with check (public.is_admin(school_id));
create policy staff_abilities_admin_update on public.staff_abilities for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

-- ─── §7 a person's own details ──────────────────────────────────────────────

alter table public.staff add column phone text;
alter table public.staff add constraint staff_phone_check
  check (phone is null or phone ~ '^[0-9]{10,15}$');
comment on column public.staff.phone is
  'The person''s own phone number, digits only with the country code (919876543210); they change it themselves (#225).';

-- A person changes their own name and phone, and their email to the address
-- they sign in with; staff_role_write_guard below keeps everything else, the
-- kind, title, dates and sign-in, the admin's.
create policy staff_update_self on public.staff for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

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
    if (new.role is distinct from old.role
        or new.kind_id is distinct from old.kind_id
        or new.designation_id is distinct from old.designation_id
        or new.joined_on is distinct from old.joined_on
        or new.left_on is distinct from old.left_on
        or new.user_id is distinct from old.user_id
        or new.school_id is distinct from old.school_id
        or (old.role = 'admin' and old.user_id is distinct from (select auth.uid())))
       and not (public.is_admin(old.school_id) and public.is_admin(new.school_id))
    then
      raise exception 'only an admin may change an account kind or an admin''s account (staff %)', old.id
        using errcode = 'insufficient_privilege';
    end if;
    -- On their own row a person may set their email only to the address they
    -- sign in with, which changes after a code sent to the new address.
    if old.user_id = (select auth.uid())
       and new.email is distinct from old.email
       and not public.is_admin(old.school_id)
       and new.email is distinct from (select u.email from auth.users u where u.id = (select auth.uid()))
    then
      raise exception 'your email here follows the address you sign in with (staff %)', old.id
        using errcode = 'check_violation', hint = 'staff_email_not_sign_in';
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
  'Only an admin gives, changes or removes an account kind, a designation or the joined/left dates, touches another admin''s row, or adds or removes staff; a person may change their own name and phone, and their email only to the address they sign in with; a school''s last admin cannot be removed. No-JWT connections (the Rahat team, the seed, cascades) are exempt. Steps 2 and 4a, and own details (#225).';

-- ─── §8 does a school address exist ─────────────────────────────────────────
-- schools is readable only by its own members, so a page cannot tell "a school
-- you don't work at" from "no such address". This answers that one question
-- for a signed-in person, and nothing else about the school (#228).
create or replace function public.school_exists(p_slug text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.schools where slug = p_slug);
$$;
revoke execute on function public.school_exists(text) from public, anon;
grant execute on function public.school_exists(text) to authenticated;

reset lock_timeout;
