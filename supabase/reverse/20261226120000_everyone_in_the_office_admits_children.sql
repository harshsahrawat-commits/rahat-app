-- The way back from 20261226120000_everyone_in_the_office_admits_children.sql:
-- puts back the four functions as they were, so the Office carries no access,
-- a take-away on the Staff page wins there, and the admin is asked for the
-- Office's work only by a place or a kind of their own. It brings #1826 back,
-- and whoever admits children only through the Office no longer does: give
-- them the permission on the Staff page first. Revert the app first, so the
-- Departments page stops saying what the Office brings.

set lock_timeout = '10s';

create or replace function public.department_access_code(p_key text) returns text
language sql immutable set search_path = '' as $$
  select case p_key
    when 'finance' then 'pay.manage'
    when 'medical' then 'health.manage'
    when 'transport' then 'transport.manage'
  end;
$$;
comment on function public.department_access_code(text) is
  'The permission code a department of Rahat''s carries for its members, by its key: Finance pay.manage, Medical health.manage, Transport transport.manage; null for every other. docs/departments.md.';

create or replace function public.department_gives(s uuid, p_staff uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
    select 1
    from public.department_members m
    join public.departments d on d.id = m.department_id and d.school_id = m.school_id
    join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
    cross join today
    where m.school_id = s and m.staff_id = p_staff
      and m.carries_access
      and d.is_on
      and public.department_access_code(d.built_in_key) = p_code
      and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  );
$$;

create or replace function public.my_abilities(p_code text)
returns table (school_id uuid, given boolean, scope text, class_level_ids uuid[], section_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.school_id, a.given, a.scope, a.class_level_ids, a.section_id
  from public.staff_abilities a
  join public.my_staffing() me on me.staff_id = a.staff_id and me.school_id = a.school_id
  where a.code = p_code
    and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  union all
  select me.school_id, true, 'school', null::uuid[], null::uuid
  from public.my_staffing() me
  where public.department_gives(me.school_id, me.staff_id, p_code);
$$;

create or replace function public.my_own_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(public.my_codes(s)) with ordinality as t(c, ord)
  where public.holds_ability(s, c);
$$;
comment on function public.my_own_codes(uuid) is
  'The permission codes the signed-in person holds in a school by their own place in it, in my_codes() order: my_codes() less what they hold only as the admin (admin_holds()). For the waiting list, which stays the person''s own (#1025).';

reset lock_timeout;
