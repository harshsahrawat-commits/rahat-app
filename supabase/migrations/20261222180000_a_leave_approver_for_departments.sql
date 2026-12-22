-- A Leave approver for departments: Finance's leave approved by one person,
-- the teachers' by another (audit F-059, Harsh, 5 December 2026).
--
-- WHY. Harsh decided that approving leave is an add-on responsibility any
-- employee can hold, and that a school may have one approver for everyone or
-- several: "for all the teachers, there might be just one person who
-- approves or disapproves a leave, and then for the finance department,
-- there might be one. For the account department, there might be one."
-- Until now "Leave approver" was held for some Classes or the whole school
-- (20261117060000), so someone who works in no Class, such as Mrs Gupta in
-- Finance, reached only whoever held it for the whole school, else the
-- principal. Now the admin can give it for departments too: Mr Rao (Leave
-- approver for Finance) approves Mrs Gupta's leave, and Mrs Iyer (Leave
-- approver for Classes I to V) still approves Mrs Sharma's.
--
-- WHAT CHANGES.
--   §1 responsibility_assignments.department_ids: the departments a Leave
--      approver holds it for, beside its Classes (class_level_ids). Both null
--      is the whole school, as before. Only a Leave approver holds
--      departments, each this school's and each once (hint
--      responsibility_department_unknown), and they never change after it is
--      given, like its Classes (hint responsibility_moves).
--   §2 leave_staff_departments(school, staff, day): the switched-on
--      departments she is a member of on a day. A switched-off department
--      runs no team, so its approver reaches nobody through it.
--   §3 leave_approvers() and leave_approvers_without() reach a holder whose
--      Classes include one she works in, or whose departments include one
--      she is in, or who holds it for the whole school. Someone reached by
--      none of them still has the principal approve, and several approvers
--      may hold the same person, the first to decide settling it, as before.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new nullable column the deployed app
-- never writes, so every row it writes keeps meaning what it meant; the two
-- functions keep their signatures and answer as before for every row with no
-- departments, which is every row until the new screens give one.
--
-- REVERSE: supabase/reverse/20261222180000_a_leave_approver_for_departments.sql.

set lock_timeout = '10s';

-- ─── §1 the departments a Leave approver holds ──────────────────────────────

alter table public.responsibility_assignments add column department_ids uuid[];
comment on column public.responsibility_assignments.department_ids is
  'For "Leave approver" only: the departments whose members'' leave it approves, beside its Classes (class_level_ids); both null is the whole school (audit F-059). Fixed once given.';

create or replace function public.responsibility_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A signed-in caller who is not the admin is refused by the table's own
  -- rules, with a clearer error, so the checks are skipped for them; but not
  -- inside a function that writes for such a caller and asks for every check
  -- (rahat.checked_writer, set by apply_long_leave_plan()), since the table's
  -- rules do not stop that function.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id)
     and coalesce(current_setting('rahat.checked_writer', true), '') = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.staff_id is distinct from old.staff_id
    or new.code is distinct from old.code
    or new.section_id is distinct from old.section_id
    or new.school_id is distinct from old.school_id
    or new.class_level_ids is distinct from old.class_level_ids
    or new.department_ids is distinct from old.department_ids
  ) then
    raise exception 'a responsibility keeps its person, its kind, its Section, its Classes and its departments (assignment %)', old.id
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
  if new.code = 'class_teacher' and new.section_id is null then
    raise exception 'a Class teacher is Class teacher of a Section (assignment %)', new.id
      using errcode = 'check_violation', hint = 'class_teacher_needs_section';
  end if;
  -- One Class teacher per Section at a time (the owner, 3 October 2026): a
  -- handover ends the old one the day before the new one starts. The Section
  -- is locked so two handovers at once cannot both pass.
  if new.code = 'class_teacher' then
    perform 1 from public.sections sec where sec.id = new.section_id for no key update;
    if exists (
      select 1 from public.responsibility_assignments ra
      where ra.section_id = new.section_id and ra.code = 'class_teacher' and ra.id <> new.id
        and daterange(ra.valid_from, ra.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
    ) then
      raise exception 'the Section already has a Class teacher on those dates (assignment %)', new.id
        using errcode = 'check_violation', hint = 'class_teacher_taken';
    end if;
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
  -- Departments only for a Leave approver (audit F-059): each this school's,
  -- each once, at least one. None means it holds no department.
  if new.department_ids is not null and (
    new.code <> 'leave_approver'
    or cardinality(new.department_ids) = 0
    or cardinality(new.department_ids) <> (select count(distinct x) from unnest(new.department_ids) as x)
    or exists (
      select 1 from unnest(new.department_ids) as x
      where not exists (
        select 1 from public.departments d where d.id = x and d.school_id = new.school_id
      )
    )
  ) then
    raise exception 'only a Leave approver holds departments, each this school''s and each once (assignment %)', new.id
      using errcode = 'check_violation', hint = 'responsibility_department_unknown';
  end if;
  return new;
end;
$$;

-- ─── §2 the departments she is in on a day ──────────────────────────────────

-- The switched-on departments a member of staff is in on a day: her places
-- (department_members) covering that day. A switched-off department runs no
-- team, so it reaches no Leave approver.
create or replace function public.leave_staff_departments(p_school uuid, p_staff uuid, p_day date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.department_id
  from public.department_members m
  join public.departments d on d.id = m.department_id and d.school_id = m.school_id
  where m.school_id = p_school and m.staff_id = p_staff and d.is_on
    and m.valid_from <= p_day and (m.valid_to is null or m.valid_to >= p_day);
$$;
revoke execute on function public.leave_staff_departments(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leave_staff_departments(uuid, uuid, date) is
  'The switched-on departments a member of staff is in on a day, for leave_approvers() (audit F-059). Called only by the leave functions.';

-- ─── §3 who approves ────────────────────────────────────────────────────────

-- Whoever approves one person's leave on a day: every holder of "Leave
-- approver" then, other than herself and not past their last day, whose
-- Classes include one she works in, or whose departments include one she is
-- in, or who holds it for the whole school (neither Classes nor
-- departments). When nobody holds it for her, the principal does (the
-- Principal kind, not an in-charge of only some Classes). Empty for the
-- principal's own leave when nobody holds it for her, which is approved as
-- she applies, and in a school with no principal on Rahat. As
-- 20261117060000, with departments.
create or replace function public.leave_approvers(p_school uuid, p_staff uuid, p_day date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids, ra.department_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where (h.class_level_ids is null and h.department_ids is null)
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
       )
       or exists (
         select 1 from public.leave_staff_departments(p_school, p_staff, p_day) as d(dept)
         where d.dept = any (h.department_ids)
       )
  )
  select r.staff_id from reach r
  union
  select st.id from public.staff st
  where not exists (select 1 from reach)
    and st.school_id = p_school and st.role = 'principal' and st.id <> p_staff
    and (st.left_on is null or st.left_on >= p_day)
    and not exists (
      select 1 from public.responsibility_assignments ra
      where ra.school_id = p_school and ra.staff_id = st.id and ra.code = 'in_charge'
        and ra.class_level_ids is not null
        and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
    );
$$;
revoke execute on function public.leave_approvers(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leave_approvers(uuid, uuid, date) is
  'Whoever approves one person''s leave on a day: the holders of "Leave approver" whose Classes she works in or whose departments she is in, or who hold it for the whole school; else the principal (the owner, 17 November 2026, decision 1; departments, audit F-059).';

-- The same with one person left out, for the admin's list before Save
-- (staff_leaving_stands()), as 20261201160000, with departments.
create or replace function public.leave_approvers_without(p_school uuid, p_staff uuid, p_day date, p_leaver uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids, ra.department_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.staff_id is distinct from p_leaver
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where (h.class_level_ids is null and h.department_ids is null)
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
       )
       or exists (
         select 1 from public.leave_staff_departments(p_school, p_staff, p_day) as d(dept)
         where d.dept = any (h.department_ids)
       )
  )
  select r.staff_id from reach r
  union
  select st.id from public.staff st
  where not exists (select 1 from reach)
    and st.school_id = p_school and st.role = 'principal' and st.id <> p_staff
    and st.id is distinct from p_leaver
    and (st.left_on is null or st.left_on >= p_day)
    and not exists (
      select 1 from public.responsibility_assignments ra
      where ra.school_id = p_school and ra.staff_id = st.id and ra.code = 'in_charge'
        and ra.class_level_ids is not null
        and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
    );
$$;
revoke execute on function public.leave_approvers_without(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.leave_approvers_without(uuid, uuid, date, uuid) is
  'Who decides staff member p_staff''s leave on p_day, as leave_approvers() finds them (Classes, departments or the whole school), with p_leaver left out (else the principal). For the admin''s list before Save (staff_leaving_stands()), where the leaver''s last day is only typed. Called only by that function.';
