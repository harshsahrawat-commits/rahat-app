-- Staff who admit children join the Office (#929; the owner, 21 November
-- 2026, answer (b)).
--
-- WHY. Messages to the office reach whoever is in the Office department
-- (20261121180000). office_takes_its_people() (20261120220000) fills the
-- Office while it is still off, and once it is on adds only someone who has
-- just become an admin. So a clerk the admin added afterwards, on a kind of
-- account that admits children, did not read the office's messages until
-- the admin put them in the Office by hand, and nothing said that step was
-- needed. The owner chose: anyone added on a kind that admits children joins
-- the Office at once; the admin may take them out, and someone taken out
-- stays out.
--
-- WHAT. A trigger on staff, beside staff_admin_joins_office: a new member of
-- staff, or one whose kind of account changes (or whose kind is given
-- pupils.admit, by a trigger on staff_kinds), joins the Office when the
-- Office is on, their kind admits children (pupils.admit among its codes, and
-- not taken away from them for the whole school today), they have not left,
-- and they have never had a place in the Office. The place begins today and
-- names no last day, as one the admin adds by hand does by default: the
-- person counts in it only from their joining day to their last day
-- (my_departments_today(), department_must_stay_staffed()), so it follows
-- those days when the admin corrects them later, and a last day set later
-- ends it (staff_left_ends_departments). The owner's rule is the kind: an ability the admin
-- gives one person is the admin's own choice, and moves nobody. A place that
-- has ended (the admin set a last day in it) keeps them out, whatever happens
-- to their kind later, and so does a place the admin removed before it began
-- (Remove on the Departments page, which deletes the row). A removal leaves
-- its "department.member_removed" line in the events ledger, the trace this
-- rule reads, and the database writes that line itself, in the same
-- transaction as the delete (department_member_removed_line below), so the
-- rule never rests on a ledger write the app makes afterwards and may lose
-- (lib/events.ts is best-effort by design). Only the database writes that
-- line: the API's roles may still write any other line to the ledger, but
-- not this one (department_member_removed_line_guard below), so no member of
-- staff can write one to keep a colleague out. An admin keeps their own
-- rule. While the Office is still off,
-- office_takes_its_people() takes everyone who admits children when the
-- first admin arrives, as before. Then a one-time catch-up does the same for
-- staff already on such a kind with no place in the Office ever, in every
-- school whose Office is on.
--
-- The reverse is supabase/reverse/20261122040000_office_takes_new_clerks.sql.

set lock_timeout = '10s';

-- Puts p_staff (or, with null, everyone who qualifies) in the school's Office
-- from today, by the rule above. Callable by no one: it runs from the
-- triggers below and this migration.
create or replace function public.office_takes_new_clerks(s uuid, p_staff uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_office uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select d.id into v_office
  from public.departments d
  where d.school_id = s and d.built_in_key = 'office' and d.is_on;
  if v_office is null then
    return;
  end if;
  -- The Office is locked with the person's own departments, in one order, as
  -- staff_left_ends_departments() locks them: a change of kind and of last
  -- day in one save then cannot deadlock with another person's last day.
  perform 1 from public.departments d
  where d.id = v_office
     or (p_staff is not null and d.id in (
       select m.department_id from public.department_members m
       where m.staff_id = p_staff and m.school_id = s
     ))
  order by d.id
  for no key update;
  if not exists (select 1 from public.departments d where d.id = v_office and d.is_on) then
    return;
  end if;
  insert into public.department_members (school_id, department_id, staff_id, valid_from, valid_to)
  select s, v_office, st.id, v_today, null
  from public.staff st
  join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.school_id = s
    and (p_staff is null or st.id = p_staff)
    and st.role is distinct from 'admin'
    and (st.left_on is null or st.left_on >= v_today)
    and 'pupils.admit' = any(coalesce(k.codes, '{}'))
    and not exists (
      select 1 from public.staff_abilities a
      where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit'
        and not a.given and a.scope = 'school'
        and a.valid_from <= v_today and (a.valid_to is null or a.valid_to >= v_today)
    )
    and not exists (
      select 1 from public.department_members m
      where m.department_id = v_office and m.staff_id = st.id
    )
    and not exists (
      select 1 from public.events e
      where e.school_id = s and e.entity_type = 'department_member'
        and e.action = 'department.member_removed'
        and e.payload->>'departmentId' = v_office::text
        and e.payload->>'staffId' = st.id::text
    );
end;
$$;
revoke execute on function public.office_takes_new_clerks(uuid, uuid) from public, anon, authenticated, service_role;

-- A new member of staff, or one whose kind of account changes, on a kind that
-- admits children. The role follows the kind (staff_a_kind_derives_role(),
-- a before trigger), so an admin is already an admin here and is left to
-- staff_admin_joins_office. The update trigger names no column: that before
-- trigger can set kind_id itself (a row with no kind finds the one its role
-- names), and "update of kind_id" would never see that.
create or replace function public.staff_clerk_joins_office() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.office_takes_new_clerks(new.school_id, new.id);
  return null;
end;
$$;
revoke execute on function public.staff_clerk_joins_office() from public, anon, authenticated, service_role;
create trigger staff_clerk_joins_office_insert
  after insert on public.staff
  for each row when (new.role is distinct from 'admin')
  execute function public.staff_clerk_joins_office();
create trigger staff_clerk_joins_office_update
  after update on public.staff
  for each row when (new.kind_id is distinct from old.kind_id and new.role is distinct from 'admin')
  execute function public.staff_clerk_joins_office();

-- A kind the admin gives "admits children" brings the people already on it, as
-- moving each of them to such a kind would.
create or replace function public.staff_kind_clerks_join_office() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid;
begin
  -- Every department the loop will lock, the Office and each person's own, is
  -- locked here first in one order, as office_takes_new_clerks() and
  -- staff_left_ends_departments() lock them: one call per person, each in id
  -- order, would hold the Office while asking for a lower one.
  perform 1 from public.departments d
  where (d.school_id = new.school_id and d.built_in_key = 'office' and d.is_on)
     or d.id in (
       select m.department_id from public.department_members m
       join public.staff st on st.id = m.staff_id
       where st.kind_id = new.id and st.school_id = new.school_id
     )
  order by d.id
  for no key update;
  for v_staff in
    select st.id from public.staff st where st.kind_id = new.id and st.school_id = new.school_id
  loop
    perform public.office_takes_new_clerks(new.school_id, v_staff);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_kind_clerks_join_office() from public, anon, authenticated, service_role;
create trigger staff_kinds_clerks_join_office
  after update on public.staff_kinds
  for each row when (
    'pupils.admit' = any(coalesce(new.codes, '{}'))
    and not ('pupils.admit' = any(coalesce(old.codes, '{}')))
  )
  execute function public.staff_kind_clerks_join_office();

-- A place taken out on its own (Remove on the Departments page) leaves its
-- line in the events ledger in the same transaction, with who removed it, so
-- the rule above can always read it. A place that goes with its school, its
-- department or its person (the foreign keys' cascade, run once that row is
-- already gone) leaves none: there is nothing left to keep anyone out of,
-- and a line for a school being deleted could not be written.
create or replace function public.department_member_removed_line() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.schools sc where sc.id = old.school_id)
     and exists (select 1 from public.departments d where d.id = old.department_id)
     and exists (select 1 from public.staff st where st.id = old.staff_id) then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (
      old.school_id,
      (select st.id from public.staff st where st.school_id = old.school_id and st.user_id = auth.uid() limit 1),
      'department_member', old.id, 'department.member_removed',
      jsonb_build_object('departmentId', old.department_id, 'staffId', old.staff_id, 'from', old.valid_from, 'to', old.valid_to)
    );
  end if;
  return null;
end;
$$;
revoke execute on function public.department_member_removed_line() from public, anon, authenticated, service_role;
-- "or replace": the reverse keeps this trigger, so the migration applies again after it.
create or replace trigger department_members_removed_line
  after delete on public.department_members
  for each row execute function public.department_member_removed_line();

-- Only the database writes a removal's line. events_member_insert lets any
-- member of staff add a line to the ledger through the API, and a line of
-- this kind written there would keep a colleague out of the Office for good.
-- The line above is written inside department_member_removed_line(), a
-- security definer function, so the statement runs as the function's owner
-- and not as one of the API's roles; nothing in the app writes this kind of
-- line any more (removeDepartmentMember stopped). Callable by no one: a
-- trigger.
create or replace function public.department_member_removed_line_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.action = 'department.member_removed'
     and current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'only the database records that a place in a department was removed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.department_member_removed_line_guard() from public, anon, authenticated, service_role;
create trigger department_member_removed_line_guard
  before insert on public.events
  for each row when (new.action = 'department.member_removed')
  execute function public.department_member_removed_line_guard();

-- The catch-up: staff already on a kind that admits children, never in the
-- Office, in a school whose Office is on.
select public.office_takes_new_clerks(s.id, null) from public.schools s;

reset lock_timeout;
