-- Reverse of migration 20261222050000_nobody_joins_the_office_by_themselves.sql:
-- staff who admit children join the Office by themselves again, as
-- 20261122040000_office_takes_new_clerks.sql made it (#929), and a new admin
-- joins it again once it is on, as 20261120220000_departments.sql made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES TO PEOPLE. Nobody is taken out of the Office. As the old
-- migration did, the catch-up at the end puts in the Office everyone already
-- on a kind that admits children who never had a place in it, in every
-- school whose Office is on, so a clerk who arrived while the migration was
-- live joins it, unless the admin removed one of their places.
--
-- HOW TO USE IT: no application code needs the joining triggers, so copy
-- this file to a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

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
comment on function public.office_takes_its_people(uuid, uuid) is null;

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

-- The catch-up, as 20261122040000 ran it.
select public.office_takes_new_clerks(s.id, null) from public.schools s;

reset lock_timeout;
