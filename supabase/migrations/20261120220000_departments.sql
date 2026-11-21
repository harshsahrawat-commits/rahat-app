-- Departments: the teams a school's admin sets up, their dated members, an
-- optional head and named jobs, and the rules that keep a department that is
-- switched on from ever having nobody in it (docs/groundwork-plan.md, D1).
--
-- WHY THIS EXISTS. Mrs Sharma does not know who in Accounts handles her
-- salary query; she walks to the accounts window and whoever is free helps
-- her. Rahat grouped staff in four ways, each built for one job (kinds of
-- account, responsibilities, the groups a staff notice reaches, and "the
-- office" as whoever admits children), and none was a team the admin names.
-- The owner decided on 20 November 2026: a department is a team the admin
-- sets up, one person can be in several, every school starts with Finance,
-- HR, Office, Medical, Sports, Exam cell, Transport, Library and IT, a
-- department may have a head and named jobs (a "Payslips" person in
-- Finance), subject departments fill themselves from who teaches what, and a
-- department with nobody in it must never happen.
--
-- These are the records only. Nothing is sent to a department yet (D3), no
-- access follows membership yet (D5), and the screens come next (D2).
--
-- WHAT IT ADDS.
--   §1 departments: a school's work departments. Rahat's nine keep a key, so
--      a renamed one is still known; a school adds its own. Each is on or
--      off; one that is off may name the department that takes its work.
--   §2 department_members: who is in a department, with dates, like a
--      responsibility, and whether they are its head. department_jobs and
--      department_member_jobs: the named jobs inside a department and who
--      holds each. Rahat ships "Payslips" in Finance; a school adds labels
--      of its own.
--   §3 Never empty, decided by the database and by date: a department is
--      switched on only once someone is in it from today on, with no day
--      uncovered; no change is accepted that would leave a switched-on
--      department with nobody on any day from today on, whether a member is
--      removed, a membership is ended on a date, or a member is given a last
--      day at the school; a department is switched off only by naming a
--      switched-on department that takes its work; and the Office is never
--      switched off. A member counts from their joining day to their last
--      day at the school. Each of these rules locks the department's row
--      before it reads who is in it, so two changes made at the same moment
--      cannot each be let through on the other's person. The Rahat team,
--      working directly on the database, is let through the second rule, as
--      it is through the last-admin rule, so it can still remove a new
--      school's only admin.
--   §4 The starting list for every school, now and for each new one. The
--      Office is switched on holding the school's admins and whoever admits
--      children that day (pupils.admit), and every later admin joins it.
--      Once it is on, who else is in it is the admin's to decide.
--   §5 subject_department_staff(): a subject department has no list to
--      keep. Its members are whoever teaches the subject today, and its
--      head whoever holds "Head of department" for it.
--
-- WHO READS AND WRITES. Every member of staff reads their school's
-- departments, members and jobs, as they read who holds a responsibility.
-- Only the admin writes them. Nobody deletes a department: it is switched
-- off.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Everything is new. The one thing the
-- deployed app can meet is the never-empty rule: giving the Office's only
-- member a last day is refused (hint department_would_be_empty, code 23514),
-- which the deployed staff page reads as any refused value and answers with
-- its words for a last day before the joining day; the code in this pull
-- request says why. "The office" as a shared inbox still finds its people as
-- before (request_office_today()).
--
-- REVERSE: supabase/reverse/20261120220000_departments.sql.

set lock_timeout = '10s';

-- ─── §1 departments ─────────────────────────────────────────────────────────

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Rahat's nine keep a key, so a renamed one is still known; the school's
  -- own have none.
  built_in_key text,
  name text not null,
  -- What it is for, in a line the admin can change.
  purpose text,
  -- A department takes work only while it is on, and is on only while
  -- somebody is in it (departments_guard, department_members_never_empty).
  is_on boolean not null default false,
  -- While off: the department that takes its work. Null means the Office.
  work_goes_to uuid,
  sort_order smallint not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (work_goes_to, school_id) references public.departments (id, school_id) on delete restrict,
  constraint departments_built_in_check
    check (built_in_key is null or built_in_key in ('finance', 'hr', 'office', 'medical', 'sports', 'exam_cell', 'transport', 'library', 'it')),
  constraint departments_name_check check (name = btrim(name) and char_length(name) between 1 and 40),
  constraint departments_purpose_check check (purpose is null or (purpose = btrim(purpose) and char_length(purpose) between 1 and 200)),
  constraint departments_work_goes_check check (work_goes_to is null or (not is_on and work_goes_to <> id))
);
comment on table public.departments is
  'A school''s work departments (Finance, the Office, Medical and the school''s own): teams the admin sets up, each on or off. A department that is on always has somebody in it. Subject departments are not rows: subject_department_staff(). docs/groundwork-plan.md, D1.';
comment on column public.departments.work_goes_to is
  'While the department is off: the switched-on department that takes its work. Null means the Office.';

create unique index departments_built_in_uq on public.departments (school_id, built_in_key) where built_in_key is not null;
create unique index departments_name_uq on public.departments (school_id, lower(name));
create index departments_work_goes_idx on public.departments (work_goes_to, school_id) where work_goes_to is not null;

alter table public.departments enable row level security;
create trigger departments_updated_at before update on public.departments
  for each row execute function public.set_updated_at();

grant select on public.departments to authenticated;
-- The admin writes the list; Rahat's own key and the school are never theirs to set.
grant insert (school_id, name, purpose, sort_order) on public.departments to authenticated;
grant update (name, purpose, is_on, work_goes_to, sort_order) on public.departments to authenticated;

create policy departments_staff_read on public.departments for select to authenticated
  using (public.is_school_staff(school_id));
create policy departments_admin_insert on public.departments for insert to authenticated
  with check (public.is_admin(school_id));
create policy departments_admin_update on public.departments for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

-- ─── §2 members, the head and named jobs ────────────────────────────────────

create table public.department_members (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null,
  staff_id uuid not null,
  valid_from date not null default ((now() at time zone 'Asia/Kolkata')::date),
  valid_to date,
  is_head boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (department_id, school_id) references public.departments (id, school_id) on delete cascade,
  -- A member of staff removed from the list leaves their departments with
  -- them; the never-empty rule still decides whether they can go.
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  constraint department_members_dates_check check (valid_to is null or valid_to >= valid_from)
);
comment on table public.department_members is
  'Who is in a department, with dates, and whether they are its head. A person can be in several departments. docs/groundwork-plan.md, D1.';

create index department_members_department_idx on public.department_members (department_id, school_id);
create index department_members_staff_idx on public.department_members (staff_id, school_id);
create index department_members_school_idx on public.department_members (school_id);

alter table public.department_members enable row level security;
create trigger department_members_updated_at before update on public.department_members
  for each row execute function public.set_updated_at();

grant select on public.department_members to authenticated;
grant insert (school_id, department_id, staff_id, valid_from, valid_to, is_head) on public.department_members to authenticated;
grant update (valid_from, valid_to, is_head) on public.department_members to authenticated;
grant delete on public.department_members to authenticated;

create policy department_members_staff_read on public.department_members for select to authenticated
  using (public.is_school_staff(school_id));
create policy department_members_admin_insert on public.department_members for insert to authenticated
  with check (public.is_admin(school_id));
create policy department_members_admin_update on public.department_members for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy department_members_admin_delete on public.department_members for delete to authenticated
  using (public.is_admin(school_id));

create table public.department_jobs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null,
  -- The jobs Rahat ships decide where work goes first, so they keep a key;
  -- a school's own are labels a colleague can see.
  built_in_key text,
  name text not null,
  -- A job is not deleted while it may be on record: it is retired.
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (department_id, school_id) references public.departments (id, school_id) on delete cascade,
  constraint department_jobs_built_in_check check (built_in_key is null or built_in_key in ('payslips')),
  constraint department_jobs_name_check check (name = btrim(name) and char_length(name) between 1 and 40)
);
comment on table public.department_jobs is
  'The named jobs inside a department: Rahat''s own ("Payslips" in Finance), which work reaches first, and the school''s own labels. docs/groundwork-plan.md, D1.';

create unique index department_jobs_built_in_uq on public.department_jobs (department_id, built_in_key) where built_in_key is not null;
create unique index department_jobs_name_uq on public.department_jobs (department_id, lower(name)) where retired_at is null;
create index department_jobs_school_idx on public.department_jobs (school_id);

alter table public.department_jobs enable row level security;
create trigger department_jobs_updated_at before update on public.department_jobs
  for each row execute function public.set_updated_at();

grant select on public.department_jobs to authenticated;
grant insert (school_id, department_id, name) on public.department_jobs to authenticated;
grant update (name, retired_at) on public.department_jobs to authenticated;

create policy department_jobs_staff_read on public.department_jobs for select to authenticated
  using (public.is_school_staff(school_id));
create policy department_jobs_admin_insert on public.department_jobs for insert to authenticated
  with check (public.is_admin(school_id));
create policy department_jobs_admin_update on public.department_jobs for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

create table public.department_member_jobs (
  school_id uuid not null references public.schools(id) on delete cascade,
  member_id uuid not null,
  job_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (member_id, job_id),
  foreign key (member_id, school_id) references public.department_members (id, school_id) on delete cascade,
  foreign key (job_id, school_id) references public.department_jobs (id, school_id) on delete cascade
);
comment on table public.department_member_jobs is
  'Which member of a department holds which of its named jobs; the job ends with the membership. docs/groundwork-plan.md, D1.';

create index department_member_jobs_job_idx on public.department_member_jobs (job_id, school_id);
create index department_member_jobs_school_idx on public.department_member_jobs (school_id);

alter table public.department_member_jobs enable row level security;

grant select on public.department_member_jobs to authenticated;
grant insert (school_id, member_id, job_id) on public.department_member_jobs to authenticated;
grant delete on public.department_member_jobs to authenticated;

create policy department_member_jobs_staff_read on public.department_member_jobs for select to authenticated
  using (public.is_school_staff(school_id));
create policy department_member_jobs_admin_insert on public.department_member_jobs for insert to authenticated
  with check (public.is_admin(school_id));
create policy department_member_jobs_admin_delete on public.department_member_jobs for delete to authenticated
  using (public.is_admin(school_id));

-- A job is held inside its own department.
create or replace function public.department_member_jobs_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1
    from public.department_members m
    join public.department_jobs j on j.department_id = m.department_id and j.school_id = m.school_id
    where m.id = new.member_id and j.id = new.job_id and m.school_id = new.school_id and j.retired_at is null
  ) then
    raise exception 'a named job is held by a member of its own department, while the job is in use'
      using errcode = 'check_violation', hint = 'department_job_elsewhere';
  end if;
  return new;
end;
$$;
revoke execute on function public.department_member_jobs_guard() from public, anon, authenticated;
create trigger department_member_jobs_guard before insert on public.department_member_jobs
  for each row execute function public.department_member_jobs_guard();

-- ─── §3 never empty ─────────────────────────────────────────────────────────

-- The first day, from today on, on which nobody is in the department; null
-- when it is covered for good. A member counts on a day inside their
-- membership, from their joining day at the school (someone added to the
-- staff ahead of their first day is not there yet) and up to their last day.
-- Walks from today along whoever is in it furthest, so it reads each
-- membership at most once.
create or replace function public.department_first_empty_day(p_department uuid) returns date
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_until date;
begin
  loop
    select max(least(coalesce(m.valid_to, 'infinity'::date), coalesce(st.left_on, 'infinity'::date))) into v_until
    from public.department_members m
    join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
    where m.department_id = p_department
      and m.valid_from <= v_day
      and coalesce(st.joined_on, m.valid_from) <= v_day
      and coalesce(m.valid_to, 'infinity'::date) >= v_day
      and coalesce(st.left_on, 'infinity'::date) >= v_day;
    if v_until is null then
      return v_day;
    end if;
    if v_until = 'infinity'::date then
      return null;
    end if;
    v_day := v_until + 1;
  end loop;
end;
$$;
revoke execute on function public.department_first_empty_day(uuid) from public, anon, authenticated, service_role;
comment on function public.department_first_empty_day(uuid) is
  'The first day from today on which a department has nobody in it, by its memberships'' dates and its members'' joining and last days at the school; null when it is covered for good. Called only by the rules that keep a switched-on department from being empty.';

-- Refuses, in one voice, whatever would leave a switched-on department with
-- nobody: the screens read the department and the day from the detail.
--
-- It locks the department's row first, as the last-admin rule locks the
-- school (staff_role_write_guard): two admins removing a department's last
-- two members at the same moment would otherwise each see the other's person
-- as still there, and both be let through. Every rule below that reads who
-- is in a department takes the same lock before it reads.
--
-- THE ONE EXEMPTION, the last-admin rule's own: the Rahat team working
-- directly on the database, migrations, the seed, and the cascade when an
-- account is deleted pass, so the Rahat team can still remove a school's
-- only admin, who is often the Office's only member
-- (docs/school-architecture.md, "Protecting the admin account"). They are
-- told apart by the role every API request runs as (PostgREST sets it with
-- SET LOCAL ROLE), not by auth.uid(): Rahat's own server can write as
-- service_role with no signed-in caller, and is held to the rule like a
-- person. The role setting, unlike current_user, is the same inside this
-- security definer function and inside a cascade a person's delete sets off.
create or replace function public.department_must_stay_staffed(p_department uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_dept record;
  v_day date;
begin
  if coalesce(current_setting('role', true), 'none') not in ('authenticated', 'anon', 'service_role') then
    return;
  end if;
  -- A school that is being deleted takes its departments and staff with it,
  -- in no promised order: with the school gone there is nothing to protect.
  select d.id, d.name, d.is_on, d.built_in_key into v_dept
  from public.departments d
  join public.schools sch on sch.id = d.school_id
  where d.id = p_department
  for no key update of d;
  if not found or not v_dept.is_on then
    return;
  end if;
  v_day := public.department_first_empty_day(p_department);
  if v_day is not null then
    raise exception '% would have nobody from %', v_dept.name, v_day
      using errcode = 'check_violation', hint = 'department_would_be_empty',
            detail = jsonb_build_object(
              'department_id', v_dept.id, 'department', v_dept.name, 'key', v_dept.built_in_key, 'from', v_day)::text;
  end if;
end;
$$;
revoke execute on function public.department_must_stay_staffed(uuid) from public, anon, authenticated, service_role;

-- A membership is of a person at the school on its first day, never twice at
-- once in one department, and a department has one head at a time.
create or replace function public.department_members_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.department_id is distinct from old.department_id
      or new.staff_id is distinct from old.staff_id or new.school_id is distinct from old.school_id) then
    raise exception 'a membership keeps its person and its department (membership %)', old.id
      using errcode = 'check_violation', hint = 'record_moves';
  end if;
  -- One writer at a time in a department, so "already in it" and "already
  -- has a head" below are asked of what is really there.
  perform 1 from public.departments d where d.id = new.department_id for no key update;
  -- Asked only when a membership is written or its first day moves: a last
  -- day set later brings a membership that began after it to its own first
  -- day (staff_left_ends_departments), as it does a responsibility.
  if (tg_op = 'INSERT' or new.valid_from is distinct from old.valid_from) and exists (
    select 1 from public.staff st
    where st.id = new.staff_id and st.school_id = new.school_id
      and st.left_on is not null and st.left_on < new.valid_from
  ) then
    raise exception 'this person''s last day at the school is before the membership begins'
      using errcode = 'check_violation', hint = 'department_member_left';
  end if;
  if exists (
    select 1 from public.department_members m
    where m.department_id = new.department_id and m.staff_id = new.staff_id and m.id <> new.id
      and m.valid_from <= coalesce(new.valid_to, 'infinity'::date)
      and coalesce(m.valid_to, 'infinity'::date) >= new.valid_from
  ) then
    raise exception 'this person is already in the department on those days'
      using errcode = 'check_violation', hint = 'department_member_twice';
  end if;
  if new.is_head and exists (
    select 1 from public.department_members m
    where m.department_id = new.department_id and m.is_head and m.id <> new.id
      and m.valid_from <= coalesce(new.valid_to, 'infinity'::date)
      and coalesce(m.valid_to, 'infinity'::date) >= new.valid_from
  ) then
    raise exception 'the department already has a head on those days'
      using errcode = 'check_violation', hint = 'department_head_taken';
  end if;
  return new;
end;
$$;
revoke execute on function public.department_members_guard() from public, anon, authenticated;
create trigger department_members_guard before insert or update on public.department_members
  for each row execute function public.department_members_guard();

-- Rule 2: no membership is ended, shortened or removed if that leaves a
-- switched-on department with nobody on any day from today on.
create or replace function public.department_members_never_empty() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.department_must_stay_staffed(old.department_id);
  return null;
end;
$$;
revoke execute on function public.department_members_never_empty() from public, anon, authenticated;
create trigger department_members_never_empty after update or delete on public.department_members
  for each row execute function public.department_members_never_empty();

-- A last day at the school ends the person's memberships on that day, as it
-- ends their responsibilities and teaching (staff_left_ends_assignments), and
-- so meets rule 2: a last day that would leave a switched-on department with
-- nobody is refused until someone else is named or the department is
-- switched off. A joining day moved later is asked the same, since the
-- person counts only from it.
create or replace function public.staff_left_ends_departments() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department uuid;
begin
  -- The person's departments are locked in one order, so two such changes
  -- at once wait for each other instead of each holding what the other needs.
  perform 1 from public.departments d
  where d.id in (
    select m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
  )
  order by d.id
  for no key update;
  if new.left_on is not null and (old.left_on is null or new.left_on < old.left_on) then
    update public.department_members m
    set valid_to = greatest(new.left_on, m.valid_from)
    where m.staff_id = new.id and m.school_id = new.school_id
      and (m.valid_to is null or m.valid_to > greatest(new.left_on, m.valid_from));
  end if;
  -- A membership that already ended on or before the last day was not
  -- touched above, yet the person now counts only up to their last day.
  for v_department in
    select distinct m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
    order by m.department_id
  loop
    perform public.department_must_stay_staffed(v_department);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_left_ends_departments() from public, anon, authenticated;
comment on function public.staff_left_ends_departments() is
  'A member of staff''s last day ends their department memberships on that day, and is refused when it would leave a switched-on department with nobody from then on (hint department_would_be_empty); so is a joining day moved later. docs/groundwork-plan.md, D1.';
create trigger staff_left_ends_departments
  after update of left_on, joined_on on public.staff
  for each row
  when ((new.left_on is not null and (old.left_on is null or new.left_on < old.left_on))
     or (new.joined_on is not null and (old.joined_on is null or new.joined_on > old.joined_on)))
  execute function public.staff_left_ends_departments();

-- Rules 1 and 3: on only with somebody in it for good; off only by naming a
-- switched-on department that takes its work; the Office never off. Rahat's
-- key and the school are fixed.
create or replace function public.departments_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
begin
  if tg_op = 'INSERT' then
    if new.is_on then
      raise exception 'a department is switched on once someone is in it'
        using errcode = 'check_violation', hint = 'department_needs_member';
    end if;
  else
    if new.school_id is distinct from old.school_id or new.built_in_key is distinct from old.built_in_key then
      raise exception 'a department keeps its school and Rahat''s own key (department %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    if new.is_on and not old.is_on then
      v_day := public.department_first_empty_day(new.id);
      if v_day is not null then
        raise exception '% would have nobody from %', new.name, v_day
          using errcode = 'check_violation', hint = 'department_needs_member',
                detail = jsonb_build_object('department_id', new.id, 'department', new.name, 'from', v_day)::text;
      end if;
      -- Switched on, it takes its own work again.
      new.work_goes_to := null;
    end if;
    if old.is_on and not new.is_on then
      if old.built_in_key = 'office' then
        raise exception 'the Office is never switched off'
          using errcode = 'check_violation', hint = 'office_stays_on';
      end if;
      if new.work_goes_to is null then
        raise exception 'say which department takes this one''s work'
          using errcode = 'check_violation', hint = 'department_work_goes_where';
      end if;
      if exists (select 1 from public.departments d where d.work_goes_to = old.id) then
        raise exception 'another department''s work comes here; send it elsewhere first'
          using errcode = 'check_violation', hint = 'department_takes_work';
      end if;
    end if;
  end if;
  if new.work_goes_to is not null and (tg_op = 'INSERT' or new.work_goes_to is distinct from old.work_goes_to or (old.is_on and not new.is_on)) then
    if not exists (
      select 1 from public.departments d
      where d.id = new.work_goes_to and d.school_id = new.school_id and d.is_on
    ) then
      raise exception 'work goes to a department that is switched on'
        using errcode = 'check_violation', hint = 'department_work_goes_where';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.departments_guard() from public, anon, authenticated;
create trigger departments_guard before insert or update on public.departments
  for each row execute function public.departments_guard();

-- ─── §4 the starting list ───────────────────────────────────────────────────

-- The same list as lib/school/departments.ts; a test keeps the two equal.
-- Callable by no one: it runs from the schools trigger and from this migration.
create or replace function public.seed_default_departments(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.departments (school_id, built_in_key, name, purpose, sort_order)
  select s, d.key, d.name, d.purpose, d.sort_order
  from (values
    ('office', 'Office', 'Admissions, certificates and families'' questions', 10),
    ('finance', 'Finance', 'Fees, salaries and payslips', 20),
    ('hr', 'HR', 'Staff records, joining and leaving', 30),
    ('medical', 'Medical', 'The sick room and children''s health', 40),
    ('sports', 'Sports', 'Games, sports days and teams', 50),
    ('exam_cell', 'Exam cell', 'The exam timetable, invigilation, question papers and result sheets', 60),
    ('transport', 'Transport', 'Buses, routes and drivers', 70),
    ('library', 'Library', 'Books and the reading room', 80),
    ('it', 'IT', 'Computers, the network and sign-ins', 90)
  ) as d(key, name, purpose, sort_order)
  on conflict (school_id, built_in_key) where built_in_key is not null do nothing;

  insert into public.department_jobs (school_id, department_id, built_in_key, name)
  select s, d.id, 'payslips', 'Payslips'
  from public.departments d
  where d.school_id = s and d.built_in_key = 'finance'
  on conflict (department_id, built_in_key) where built_in_key is not null do nothing;
$$;
revoke execute on function public.seed_default_departments(uuid) from public, anon, authenticated, service_role;

-- The Office's people. While the Office is still off (a school before its
-- first admin, and every school when this migration runs), it takes in the
-- school's admins and whoever admits children today (pupils.admit by their
-- kind or given to them, and not taken away for the whole school, as
-- request_office_today() reads it), still at the school, and is switched on
-- once somebody is in it. Once it is on, the admin decides who is in it:
-- only the person who has just become an admin (p_staff) is added, so
-- somebody the admin took out of the Office is never put back by a later
-- admin's arrival. Callable by no one: it runs from the staff trigger and
-- this migration.
create or replace function public.office_takes_its_people(s uuid, p_staff uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_office uuid;
  v_on boolean;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select d.id, d.is_on into v_office, v_on
  from public.departments d
  where d.school_id = s and d.built_in_key = 'office'
  for no key update;
  if v_office is null then
    return;
  end if;
  insert into public.department_members (school_id, department_id, staff_id, valid_from)
  select s, v_office, st.id, v_today
  from public.staff st
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.school_id = s
    and (st.left_on is null or st.left_on >= v_today)
    and (not v_on or st.id = p_staff)
    and (
      st.role = 'admin'
      or (
        not exists (
          select 1 from public.staff_abilities a
          where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit'
            and not a.given and a.scope = 'school'
            and a.valid_from <= v_today and (a.valid_to is null or a.valid_to >= v_today)
        )
        and (
          'pupils.admit' = any(coalesce(k.codes, '{}'))
          or exists (
            select 1 from public.staff_abilities a
            where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit' and a.given
              and a.valid_from <= v_today and (a.valid_to is null or a.valid_to >= v_today)
          )
        )
      )
    )
    and not exists (
      select 1 from public.department_members m
      where m.department_id = v_office and m.staff_id = st.id
        and coalesce(m.valid_to, 'infinity'::date) >= v_today
    );
  update public.departments d
  set is_on = true
  where d.id = v_office and not d.is_on and public.department_first_empty_day(v_office) is null;
end;
$$;
revoke execute on function public.office_takes_its_people(uuid, uuid) from public, anon, authenticated, service_role;

-- Every admin is in the Office from the day they become one, so the rule
-- that keeps a school's last admin keeps the Office staffed, and a new
-- school's Office is on from its first admin. The update trigger names no
-- column: a person becomes an admin when their kind changes, and the role is
-- then set by staff_a_kind_derives_role(), a change "update of role" would
-- never see.
create or replace function public.staff_admin_joins_office() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.office_takes_its_people(new.school_id, new.id);
  return null;
end;
$$;
revoke execute on function public.staff_admin_joins_office() from public, anon, authenticated;
create trigger staff_admin_joins_office_insert
  after insert on public.staff
  for each row when (new.role = 'admin')
  execute function public.staff_admin_joins_office();
create trigger staff_admin_joins_office_update
  after update on public.staff
  for each row when (new.role = 'admin' and old.role is distinct from 'admin')
  execute function public.staff_admin_joins_office();

-- A new school starts with every list, departments included.
create or replace function public.schools_seed_staff_kinds() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_default_staff_kinds(new.id);
  perform public.seed_default_staff_designations(new.id);
  perform public.seed_default_responsibilities(new.id);
  perform public.seed_default_leave_types(new.id);
  perform public.seed_default_departments(new.id);
  return new;
end;
$$;
revoke execute on function public.schools_seed_staff_kinds() from public, anon, authenticated;

select public.seed_default_departments(s.id) from public.schools s;
select public.office_takes_its_people(s.id, null) from public.schools s;

-- ─── §5 subject departments ─────────────────────────────────────────────────

-- A subject department keeps no list: for each subject of the school, whoever
-- teaches it today in the current session's Sections (as audience_staff()
-- reads "the teachers of a subject"), and whoever holds "Head of department"
-- for it today, who is its head. For the school's own staff.
create or replace function public.subject_department_staff(s uuid)
returns table (subject_id uuid, staff_id uuid, is_head boolean)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  present as (
    select st.id
    from public.staff st cross join today
    where st.school_id = s
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  ),
  teaching as (
    select distinct g.subject_id, ta.staff_id
    from public.teaching_assignments ta
    join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = ta.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join public.sections sec on sec.id = gs.section_id and sec.school_id = gs.school_id
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    cross join today
    where ta.school_id = s and g.subject_id is not null
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
  ),
  heads as (
    select distinct ra.subject_id, ra.staff_id
    from public.responsibility_assignments ra cross join today
    where ra.school_id = s and ra.code = 'head_of_department' and ra.subject_id is not null
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
  )
  select m.subject_id, m.staff_id, bool_or(m.is_head)
  from (
    select t.subject_id, t.staff_id, false as is_head from teaching t
    union all
    select h.subject_id, h.staff_id, true from heads h
  ) m
  join present p on p.id = m.staff_id
  where public.is_school_staff(s)
  group by m.subject_id, m.staff_id;
$$;
revoke execute on function public.subject_department_staff(uuid) from public, anon;
grant execute on function public.subject_department_staff(uuid) to authenticated;
comment on function public.subject_department_staff(uuid) is
  'For the school''s own staff: each subject department''s people today. Whoever teaches the subject in the current session, and whoever holds Head of department for it, who is its head. A subject department keeps no list. docs/groundwork-plan.md, D1.';

reset lock_timeout;
