-- Reverse of 20261222180000_a_leave_approver_for_departments.sql: puts
-- responsibility_assignments_guard() back as 20261121160000 left it,
-- leave_approvers() as 20261117060000 left it and leave_approvers_without()
-- as 20261201160000 left it, drops leave_staff_departments(), and drops the
-- column responsibility_assignments.department_ids. A Leave approver held
-- only for departments is deleted first: without its departments it would
-- approve the whole school's leave. One held for Classes and departments
-- keeps its Classes.

set lock_timeout = '10s';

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
  return new;
end;
$$;


create or replace function public.leave_approvers(p_school uuid, p_staff uuid, p_day date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where h.class_level_ids is null
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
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
  'Whoever approves one person''s leave on a day: the holders of "Leave approver" whose Classes she works in, or who hold it for the whole school; else the principal (the owner, 17 November 2026, decision 1).';

create or replace function public.leave_approvers_without(p_school uuid, p_staff uuid, p_day date, p_leaver uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.staff_id is distinct from p_leaver
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where h.class_level_ids is null
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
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
  'Who decides staff member p_staff''s leave on p_day, as leave_approvers() finds them, with p_leaver left out (else the principal). For the admin''s list before Save (staff_leaving_stands()), where the leaver''s last day is only typed. Called only by that function.';

drop function public.leave_staff_departments(uuid, uuid, date);

delete from public.responsibility_assignments
where code = 'leave_approver' and class_level_ids is null and department_ids is not null;

alter table public.responsibility_assignments drop column department_ids;
