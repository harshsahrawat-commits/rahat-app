-- School structure, step 4b: teaching groups, teaching assignments, and the
-- responsibilities a member of staff holds (Class teacher first among them).
--
-- WHY THIS EXISTS. docs/school-architecture.md, parts 6 and 7: a TEACHING
-- GROUP is the set of children who are actually taught a subject together
-- ("Mathematics for 8-B"; "Sanskrit for Class IX" drawn from three Sections;
-- "Physics practical, batch 2"). A TEACHING ASSIGNMENT is one teacher on one
-- group, with dates. A RESPONSIBILITY is Class teacher of a Section, head of
-- a department, examination duty: a dated fact about a person that is
-- neither their designation nor their kind of account. Step 4a (20260929120000)
-- built the kinds and designations; this builds the other two facts of part 7,
-- and the "Who teaches what" screen reads them.
--
-- WHAT IT DOES.
--   §1 vocab: Rahat's two built-in responsibilities, class_teacher and
--      co_class_teacher, as global rows of the domain 'responsibility'. A
--      school adds its own (head of department, coordinator, examination
--      duty) as its own rows; the admin may already write school vocab (4a §9).
--   §2 teaching_groups and teaching_group_sections: a group has a subject, a
--      session, a kind ('whole_section', made by Rahat from a subject taught to
--      the whole Section, or 'custom', made by the admin with a name), the
--      Sections its children come from, and a closed_on date once it is over.
--      A whole-section group remembers the class_subjects row it came from.
--   §3 teaching_assignments: a teacher on a group, valid_from, valid_to.
--   §4 responsibility_assignments: a person, a code, and where it applies
--      (a Section, a Class or a subject, each optional), with dates.
--   §5 The rules, as BEFORE triggers with stable HINTs: a group keeps its
--      session, subject, kind and school and a custom one has a name; an
--      assignment keeps its person and its group and is not made on a closed
--      group; a responsibility's code is one Rahat or the school knows, Class
--      teacher and co-class teacher name a Section, and an assignment keeps
--      its person, code and Section. Dates are checked by the tables.
--   §6 sync_section_teaching(section): how whole-Section subjects fill
--      themselves (part 6). For every subject taught to the whole Section in
--      the Section's Class and session, exactly one open whole-section group
--      exists; when the subject stops being taught that way, the group is
--      closed, not deleted. Called by triggers on sections (a new Section) and
--      class_subjects (a subject set, changed or removed). Custom groups are
--      never touched.
--   §7 Closing a group ends its open assignments, on the day it closes. One
--      rule for both kinds of group, so a screen never has to remember it.
--   §8 A subject taught to the whole Section cannot be removed from the Class
--      while its group has any teaching assignment (subject_in_use): the admin
--      ends the assignments first. A group with no assignments simply closes.
--      An empty Section can still be removed (step 3's rule): its own
--      whole-section groups go with it, as its class_subjects rows go with
--      the Class; a group with assignments refuses through its foreign key,
--      which the Classes screen already words as "in use".
--   §9 teaches_group(g): whether the signed-in person holds an open assignment
--      on group g. Nothing uses it yet; step 5 scopes marks and attendance
--      policies with it.
--   §10 access: every member of staff reads all four tables; only the admin
--      writes. NOTHING IS DELETED through the API: an assignment ends, a group
--      is closed, and a group's Section rows go only when the group goes. So
--      no delete policy and no delete grant on any of the four.
--
-- LEFT UNTOUCHED, on purpose: in_division() and every existing policy. Step 5
-- re-pours them onto Sections and teaching groups.
--
-- HINTS raised here, read by lib/school/setup-errors.ts: group_moves,
-- group_needs_name, group_closed, assignment_moves, responsibility_unknown,
-- class_teacher_needs_section, responsibility_moves, subject_in_use.

set lock_timeout = '10s';

-- ─── §1 the two responsibilities Rahat understands ───────────────────────────

insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'responsibility', 'class_teacher', 'Class teacher', 0),
  (null, 'responsibility', 'co_class_teacher', 'Co-class teacher', 1);

-- ─── §2 teaching groups ──────────────────────────────────────────────────────

create table public.teaching_groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  subject_id uuid not null,
  -- The "subject taught in a Class" row a whole-section group came from.
  -- Emptied when that row is removed; the group is then closed by §6.
  class_subject_id uuid,
  kind text not null,
  -- A custom group's name ("Physics practical, batch 2"); a whole-section
  -- group has none, its label is built from its subject and Section.
  name text,
  closed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  -- For teaching_group_sections: a group's Sections share its session.
  unique (id, session_id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete restrict,
  foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete restrict,
  foreign key (class_subject_id, school_id)
    references public.class_subjects (id, school_id) on delete set null (class_subject_id),
  constraint teaching_groups_kind_check check (kind in ('whole_section', 'custom')),
  constraint teaching_groups_name_check
    check (name is null or (name = btrim(name) and name <> '' and char_length(name) <= 60)),
  -- The floor under §5: a custom group is named, a whole-section one is not.
  constraint teaching_groups_name_by_kind check ((kind = 'custom') = (name is not null))
);
comment on table public.teaching_groups is
  'The children who are actually taught a subject together: made by Rahat for a subject taught to the whole Section, or by the admin with a name (docs/school-architecture.md, part 6). Closed, never deleted.';

alter table public.teaching_groups enable row level security;
create index teaching_groups_session_idx on public.teaching_groups (session_id, school_id);
create index teaching_groups_subject_idx on public.teaching_groups (subject_id, school_id);
create index teaching_groups_class_subject_idx on public.teaching_groups (class_subject_id, school_id);
create index teaching_groups_school_idx on public.teaching_groups (school_id);
create trigger teaching_groups_updated_at before update on public.teaching_groups
  for each row execute function public.set_updated_at();

create table public.teaching_group_sections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teaching_group_id uuid not null,
  session_id uuid not null,
  section_id uuid not null,
  created_at timestamptz not null default now(),
  unique (teaching_group_id, section_id),
  unique (id, school_id),
  -- A group's rows go with the group; a Section's rows are removed by §8.
  foreign key (teaching_group_id, session_id, school_id)
    references public.teaching_groups (id, session_id, school_id) on delete cascade,
  foreign key (section_id, session_id, school_id)
    references public.sections (id, session_id, school_id)
);
comment on table public.teaching_group_sections is
  'The Sections a teaching group draws its children from; one row for a whole-section group, several for a group drawn from many Sections.';

alter table public.teaching_group_sections enable row level security;
create index teaching_group_sections_section_idx
  on public.teaching_group_sections (section_id, session_id, school_id);
create index teaching_group_sections_school_idx on public.teaching_group_sections (school_id);

-- ─── §3 teaching assignments ─────────────────────────────────────────────────

create table public.teaching_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  teaching_group_id uuid not null,
  valid_from date not null,
  valid_to date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  -- A person or a group with a teaching assignment on record cannot be
  -- deleted: the record stays (part 9).
  foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete restrict,
  foreign key (teaching_group_id, school_id)
    references public.teaching_groups (id, school_id) on delete restrict,
  constraint teaching_assignments_dates_check check (valid_to is null or valid_to >= valid_from),
  constraint teaching_assignments_note_check check (note is null or char_length(note) <= 200)
);
comment on table public.teaching_assignments is
  'One teacher on one teaching group, with dates: a group can have several teachers, a teacher many groups (docs/school-architecture.md, part 7).';

alter table public.teaching_assignments enable row level security;
-- One open assignment per teacher per group.
create unique index teaching_assignments_open_uq
  on public.teaching_assignments (staff_id, teaching_group_id) where valid_to is null;
create index teaching_assignments_staff_idx on public.teaching_assignments (staff_id, school_id);
create index teaching_assignments_group_idx on public.teaching_assignments (teaching_group_id, school_id);
create index teaching_assignments_school_idx on public.teaching_assignments (school_id);
create trigger teaching_assignments_updated_at before update on public.teaching_assignments
  for each row execute function public.set_updated_at();

-- ─── §4 responsibilities ─────────────────────────────────────────────────────

create table public.responsibility_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- A code from vocab, domain 'responsibility': Rahat's two, or the school's own.
  code text not null,
  section_id uuid,
  class_level_id uuid,
  subject_id uuid,
  valid_from date not null,
  valid_to date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete restrict,
  foreign key (section_id, school_id)
    references public.sections (id, school_id) on delete restrict,
  foreign key (class_level_id, school_id)
    references public.class_levels (id, school_id) on delete restrict,
  foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete restrict,
  constraint responsibility_assignments_code_check
    check (code = btrim(code) and code <> '' and char_length(code) <= 40),
  constraint responsibility_assignments_dates_check check (valid_to is null or valid_to >= valid_from),
  constraint responsibility_assignments_note_check check (note is null or char_length(note) <= 200)
);
comment on table public.responsibility_assignments is
  'A responsibility a member of staff holds, with dates and where it applies: Class teacher of 8-B, head of the English department, examination duty (docs/school-architecture.md, part 7).';

alter table public.responsibility_assignments enable row level security;
-- One open responsibility of a kind per person per Section.
create unique index responsibility_assignments_open_uq
  on public.responsibility_assignments (staff_id, code, section_id) where valid_to is null;
create index responsibility_assignments_staff_idx on public.responsibility_assignments (staff_id, school_id);
create index responsibility_assignments_section_idx on public.responsibility_assignments (section_id, school_id);
create index responsibility_assignments_class_level_idx on public.responsibility_assignments (class_level_id, school_id);
create index responsibility_assignments_subject_idx on public.responsibility_assignments (subject_id, school_id);
create index responsibility_assignments_school_idx on public.responsibility_assignments (school_id);
create trigger responsibility_assignments_updated_at before update on public.responsibility_assignments
  for each row execute function public.set_updated_at();

-- ─── §5 the rules ────────────────────────────────────────────────────────────
-- As in step 3: each rule first steps aside for a signed-in caller who is not
-- the school's admin, so the policy refuses them and no wording here describes
-- another school. Trigger functions are security definer, search_path locked,
-- callable by no one.

create or replace function public.teaching_groups_guard()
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
    new.session_id is distinct from old.session_id
    or new.subject_id is distinct from old.subject_id
    or new.kind is distinct from old.kind
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a teaching group keeps its session, subject, kind and school (group %)', old.id
      using errcode = 'check_violation', hint = 'group_moves';
  end if;
  if new.kind = 'custom' and (new.name is null or btrim(new.name) = '') then
    raise exception 'a teaching group the admin makes needs a name (group %)', new.id
      using errcode = 'check_violation', hint = 'group_needs_name';
  end if;
  -- A whole-section group is labelled from its subject and Section.
  if new.kind = 'whole_section' then
    new.name := null;
  end if;
  return new;
end;
$$;

comment on function public.teaching_groups_guard() is
  'A teaching group keeps its session, subject, kind and school; a custom group has a name and a whole-section group has none. Step 4b of the school rebuild.';
revoke execute on function public.teaching_groups_guard() from public, anon, authenticated;
create trigger teaching_groups_guard
  before insert or update on public.teaching_groups
  for each row execute function public.teaching_groups_guard();

create or replace function public.teaching_assignments_guard()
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
    or new.teaching_group_id is distinct from old.teaching_group_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a teaching assignment keeps its teacher and its group (assignment %)', old.id
      using errcode = 'check_violation', hint = 'assignment_moves';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.teaching_groups g
    where g.id = new.teaching_group_id and g.school_id = new.school_id and g.closed_on is not null
  ) then
    raise exception 'a closed teaching group cannot be given a teacher (group %)', new.teaching_group_id
      using errcode = 'check_violation', hint = 'group_closed';
  end if;
  return new;
end;
$$;

comment on function public.teaching_assignments_guard() is
  'A teaching assignment keeps its teacher and its group, and is not made on a closed group. Step 4b of the school rebuild.';
revoke execute on function public.teaching_assignments_guard() from public, anon, authenticated;
create trigger teaching_assignments_guard
  before insert or update on public.teaching_assignments
  for each row execute function public.teaching_assignments_guard();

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
  ) then
    raise exception 'a responsibility keeps its person, its kind and its Section (assignment %)', old.id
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
  if new.code in ('class_teacher', 'co_class_teacher') and new.section_id is null then
    raise exception 'a Class teacher is Class teacher of a Section (assignment %)', new.id
      using errcode = 'check_violation', hint = 'class_teacher_needs_section';
  end if;
  return new;
end;
$$;

comment on function public.responsibility_assignments_guard() is
  'A responsibility''s code is one Rahat or the school knows; Class teacher and co-class teacher name a Section; an assignment keeps its person, code and Section. Step 4b of the school rebuild.';
revoke execute on function public.responsibility_assignments_guard() from public, anon, authenticated;
create trigger responsibility_assignments_guard
  before insert or update on public.responsibility_assignments
  for each row execute function public.responsibility_assignments_guard();

-- ─── §6 how whole-Section subjects fill themselves ───────────────────────────
-- Idempotent: run it twice and nothing changes. "Today" is the day in India,
-- as the app and subjects_guard judge it (lib/dates.ts): Rahat's schools are
-- in India. Callable by no one; the two triggers below call it.

create or replace function public.sync_section_teaching(p_section uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section public.sections%rowtype;
  v_cs record;
  v_group uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  -- Serialise the work on one Section. A Section that is gone, or whose
  -- school is being deleted in this same statement, needs nothing.
  select s.* into v_section from public.sections s where s.id = p_section for no key update;
  if not found or not exists (select 1 from public.schools sc where sc.id = v_section.school_id) then
    return;
  end if;

  -- One open whole-section group for each subject taught to the whole Section.
  for v_cs in
    select cs.id, cs.subject_id
    from public.class_subjects cs
    where cs.class_level_id = v_section.class_level_id
      and cs.session_id = v_section.session_id
      and cs.school_id = v_section.school_id
      and cs.taught_to = 'whole_section'
  loop
    if not exists (
      select 1
      from public.teaching_groups g
      join public.teaching_group_sections gs on gs.teaching_group_id = g.id
      where g.class_subject_id = v_cs.id and g.kind = 'whole_section' and g.closed_on is null
        and gs.section_id = v_section.id
    ) then
      insert into public.teaching_groups (school_id, session_id, subject_id, class_subject_id, kind)
      values (v_section.school_id, v_section.session_id, v_cs.subject_id, v_cs.id, 'whole_section')
      returning id into v_group;
      insert into public.teaching_group_sections (school_id, teaching_group_id, session_id, section_id)
      values (v_section.school_id, v_group, v_section.session_id, v_section.id);
    end if;
  end loop;

  -- A whole-section group whose subject is no longer taught to the whole
  -- Section (the row was removed, or now says "chosen by each child") is
  -- closed today. Closing ends its open assignments (§7).
  update public.teaching_groups g
  set closed_on = v_today
  where g.kind = 'whole_section' and g.closed_on is null and g.school_id = v_section.school_id
    and exists (
      select 1 from public.teaching_group_sections gs
      where gs.teaching_group_id = g.id and gs.section_id = v_section.id
    )
    and (
      g.class_subject_id is null
      or not exists (
        select 1 from public.class_subjects cs
        where cs.id = g.class_subject_id and cs.taught_to = 'whole_section'
      )
    );
end;
$$;

comment on function public.sync_section_teaching(uuid) is
  'Makes the whole-section teaching groups of one Section match the subjects taught to the whole Section in its Class and session: creates the missing ones, closes the ones no longer taught that way, never touches a custom group. Trigger-only. Step 4b of the school rebuild.';
revoke execute on function public.sync_section_teaching(uuid) from public, anon, authenticated, service_role;

create or replace function public.sections_sync_teaching()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_section_teaching(new.id);
  return null;
end;
$$;
revoke execute on function public.sections_sync_teaching() from public, anon, authenticated;
create trigger sections_sync_teaching
  after insert on public.sections
  for each row execute function public.sections_sync_teaching();

-- A subject set, changed or removed in a Class: every Section of that Class
-- and session follows.
create or replace function public.class_subjects_sync_teaching()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_section uuid;
begin
  if tg_op = 'DELETE' then
    v_row := old;
  else
    v_row := new;
  end if;
  for v_section in
    select s.id from public.sections s
    where s.class_level_id = v_row.class_level_id and s.session_id = v_row.session_id
      and s.school_id = v_row.school_id
  loop
    perform public.sync_section_teaching(v_section);
  end loop;
  return null;
end;
$$;
revoke execute on function public.class_subjects_sync_teaching() from public, anon, authenticated;
create trigger class_subjects_sync_teaching
  after insert or delete on public.class_subjects
  for each row execute function public.class_subjects_sync_teaching();
create trigger class_subjects_sync_teaching_on_change
  after update of taught_to on public.class_subjects
  for each row when (old.taught_to is distinct from new.taught_to)
  execute function public.class_subjects_sync_teaching();

-- ─── §7 closing a group ends its open assignments ────────────────────────────
-- On the day the group closes, or on the assignment's own first day if that
-- is later (an assignment made for a date still to come).

create or replace function public.teaching_groups_closed_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.teaching_assignments ta
  set valid_to = greatest(new.closed_on, ta.valid_from)
  where ta.teaching_group_id = new.id and ta.school_id = new.school_id and ta.valid_to is null;
  return null;
end;
$$;
revoke execute on function public.teaching_groups_closed_ends_assignments() from public, anon, authenticated;
create trigger teaching_groups_closed_ends_assignments
  after update of closed_on on public.teaching_groups
  for each row when (old.closed_on is null and new.closed_on is not null)
  execute function public.teaching_groups_closed_ends_assignments();

-- ─── §8 what protects a teaching record, and what goes with a Section ────────

create or replace function public.class_subjects_subject_in_use()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A whole school being deleted takes its records with it, as for every table.
  if not exists (select 1 from public.schools sc where sc.id = old.school_id) then
    return old;
  end if;
  if exists (
    select 1
    from public.teaching_groups g
    join public.teaching_assignments ta on ta.teaching_group_id = g.id
    where g.class_subject_id = old.id and g.kind = 'whole_section'
  ) then
    raise exception 'teachers have been assigned to this subject in this Class; end those assignments first (row %)', old.id
      using errcode = 'check_violation', hint = 'subject_in_use';
  end if;
  return old;
end;
$$;

comment on function public.class_subjects_subject_in_use() is
  'A subject taught to the whole Section cannot be removed from its Class while its teaching group has any teaching assignment on record. Step 4b of the school rebuild.';
revoke execute on function public.class_subjects_subject_in_use() from public, anon, authenticated;
create trigger class_subjects_subject_in_use
  before delete on public.class_subjects
  for each row execute function public.class_subjects_subject_in_use();

-- An empty Section can be removed (step 3). Its own whole-section groups go
-- with it; a custom group only loses this Section. A group with a teaching
-- assignment, or a Section with a Class teacher on record, refuses through
-- its foreign key, which the Classes screen words as "in use".
create or replace function public.sections_remove_teaching()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.teaching_groups g
  where g.kind = 'whole_section' and g.school_id = old.school_id
    and exists (
      select 1 from public.teaching_group_sections gs
      where gs.teaching_group_id = g.id and gs.section_id = old.id
    );
  delete from public.teaching_group_sections gs where gs.section_id = old.id;
  return old;
end;
$$;

comment on function public.sections_remove_teaching() is
  'When an empty Section is removed, its whole-section teaching groups go with it and a custom group loses only that Section. Step 4b of the school rebuild.';
revoke execute on function public.sections_remove_teaching() from public, anon, authenticated;
create trigger sections_remove_teaching
  before delete on public.sections
  for each row execute function public.sections_remove_teaching();

-- ─── §9 who teaches a group ──────────────────────────────────────────────────

create or replace function public.teaches_group(g uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.teaching_assignments ta
    join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
    where ta.teaching_group_id = g and ta.valid_to is null
      and st.user_id = (select auth.uid())
  );
$$;

comment on function public.teaches_group(uuid) is
  'True when the signed-in person holds an open teaching assignment on group g in their own school. For step 5''s marks and attendance policies.';
revoke execute on function public.teaches_group(uuid) from public, anon;
grant execute on function public.teaches_group(uuid) to authenticated;

-- ─── §10 access ──────────────────────────────────────────────────────────────
-- As in step 3: revoke everything first (issue #46), grant to authenticated
-- only, one policy per command. No delete on any of the four (see the header).

revoke all on public.teaching_groups, public.teaching_group_sections,
  public.teaching_assignments, public.responsibility_assignments
  from anon, authenticated, service_role;

grant select, insert, update on public.teaching_groups to authenticated;
grant select, insert on public.teaching_group_sections to authenticated;
grant select, insert, update on public.teaching_assignments to authenticated;
grant select, insert, update on public.responsibility_assignments to authenticated;

create policy teaching_groups_staff_read on public.teaching_groups for select to authenticated
  using (public.is_school_staff(school_id));
create policy teaching_groups_admin_insert on public.teaching_groups for insert to authenticated
  with check (public.is_admin(school_id));
create policy teaching_groups_admin_update on public.teaching_groups for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

create policy teaching_group_sections_staff_read on public.teaching_group_sections for select to authenticated
  using (public.is_school_staff(school_id));
create policy teaching_group_sections_admin_insert on public.teaching_group_sections for insert to authenticated
  with check (public.is_admin(school_id));

create policy teaching_assignments_staff_read on public.teaching_assignments for select to authenticated
  using (public.is_school_staff(school_id));
create policy teaching_assignments_admin_insert on public.teaching_assignments for insert to authenticated
  with check (public.is_admin(school_id));
create policy teaching_assignments_admin_update on public.teaching_assignments for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

create policy responsibility_assignments_staff_read on public.responsibility_assignments for select to authenticated
  using (public.is_school_staff(school_id));
create policy responsibility_assignments_admin_insert on public.responsibility_assignments for insert to authenticated
  with check (public.is_admin(school_id));
create policy responsibility_assignments_admin_update on public.responsibility_assignments for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

reset lock_timeout;
