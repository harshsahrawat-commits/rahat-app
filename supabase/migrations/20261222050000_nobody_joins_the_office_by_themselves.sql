-- Nobody joins the Office by themselves (audit F-167; Harsh's pick (c) on
-- 5 December 2026: "Nobody joins automatically: Mrs Rao adds each clerk by
-- hand"). It replaces his answer of 21 November 2026 (#929), which put
-- anyone on a kind that admits children in the Office.
--
-- WHY. Harsh, 8 December 2026: most Indian schools have no fixed
-- departments, so a department in Rahat is just a shared home for some
-- users, and the admin adds people to it. Since 20261122040000 a member of
-- staff whose kind admits children joined the Office by themselves when they
-- arrived, when their kind changed to one that does, or when the admin gave
-- their kind "admit children"; and office_takes_its_people()
-- (20261120220000) put whoever admits children in it while it was still off,
-- and every new admin once it was on. A permission put someone into a
-- shared home by itself, and the families' messages to the office reached
-- them without the admin choosing it.
--
-- WHAT.
--   1. The clerks' rule goes: the triggers staff_clerk_joins_office_insert,
--      staff_clerk_joins_office_update and staff_kinds_clerks_join_office,
--      and the functions behind them (staff_clerk_joins_office(),
--      staff_kind_clerks_join_office(), office_takes_new_clerks()).
--   2. office_takes_its_people() keeps one job: a school's Office that is
--      still off (a new school, before its first admin) takes in the
--      school's admins, and only them, and is switched on. The Office is
--      always on (audit F-166) and never empty (the owner's rule, "Never
--      empty" in docs/departments.md), so a new school's first admin, the
--      only person there, is its first member; the coordinator accepted this
--      reading on 21 December 2026. Once the Office is on it adds nobody,
--      a later admin included: the admin reads every department's messages
--      without a place (department_readers_today(), 20261121180000).
--   3. Nobody already in the Office is taken out, and nobody is added.
--
-- WHAT STAYS. The line a removal leaves in the events ledger
-- (department_member_removed_line()) and its guard, which keeps the API from
-- writing such a line: the ledger still says truly who took whom out of a
-- department. The triggers staff_admin_joins_office_insert and _update stay
-- and call office_takes_its_people(), which now acts only while the Office
-- is off.
--
-- The reverse is supabase/reverse/20261222050000_nobody_joins_the_office_by_themselves.sql.

set lock_timeout = '10s';

drop trigger staff_kinds_clerks_join_office on public.staff_kinds;
drop trigger staff_clerk_joins_office_update on public.staff;
drop trigger staff_clerk_joins_office_insert on public.staff;
drop function public.staff_kind_clerks_join_office();
drop function public.staff_clerk_joins_office();
drop function public.office_takes_new_clerks(uuid, uuid);

-- The Office's first people. While it is still off (a school before its
-- first admin), it takes in the school's admins who have not left, and is
-- switched on once somebody is in it. Once it is on, it adds nobody: the
-- admin puts each person in it by hand (audit F-167). p_staff, the person
-- the staff trigger fired for, is kept in the signature for that trigger;
-- every admin of the school counts. Callable by no one: it runs from the
-- staff trigger.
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
  if v_office is null or v_on then
    return;
  end if;
  insert into public.department_members (school_id, department_id, staff_id, valid_from)
  select s, v_office, st.id, v_today
  from public.staff st
  where st.school_id = s
    and st.role = 'admin'
    and (st.left_on is null or st.left_on >= v_today)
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
comment on function public.office_takes_its_people(uuid, uuid) is
  'A school''s Office that is still off takes in the school''s admins and is switched on, so a new school''s Office is on from its first admin; once on it adds nobody, and the admin puts each person in it by hand (audit F-167). Called only by the staff triggers staff_admin_joins_office_insert and _update.';

reset lock_timeout;
