-- Everyone in the Office admits children and records a child leaving.
--
-- WHY. Harsh, 26 December 2026: "How about we let everyone in the office
-- department handle admissions as well as when a child is leaving?", and, of
-- the Office's other work: "for whoever works in the office, will only work in
-- the office." Until now "admit children" came from a person's kind of
-- account or was given to them by name, whether or not they were in the
-- Office. So when a school's only clerk had it taken away, a family's notice
-- that their child is leaving asked nobody to record it (#1826).
--
-- WHAT.
--   1. A place in the Office carries "admit children" (pupils.admit), as a
--      place in Finance carries salaries (20261122070000): department_access_code().
--      It opens what the permission opens everywhere: admissions, a child's
--      leaving, certificate requests, the APAAR ID and PEN, early collection
--      and asking families to check their child's details.
--   2. It comes with being in the Office and from nothing else about the
--      person: neither the tick on their place (carries_access, which
--      Finance, Medical and Transport keep) nor a take-away on the Staff page stops it. To stop
--      someone, the admin takes them out of the Office: department_gives()
--      and my_abilities().
--   3. The admin may admit children anyway, but is not asked to (#1025), also
--      when they sit in the Office, as a school's first admin does from the
--      start: a clerk in it is. While nobody but an admin in the Office can act
--      today (its people have left it, have not joined yet, or have no sign-in),
--      the admin is asked: my_own_codes(), which "Waiting for you" reads.
--
-- WHAT STAYS. Someone outside the Office who admits children by their kind of
-- account or because the admin gave it to them, for every child or for some
-- Classes, still does, and a take-away still counts for them. Finance,
-- Medical and Transport work as before.
--
-- The deployed app reads department_access_code() nowhere and its Departments
-- page shows no tick for the Office, so it is safe before the code that
-- explains this.
--
-- The reverse is supabase/reverse/20261226120000_everyone_in_the_office_admits_children.sql.

set lock_timeout = '10s';

create or replace function public.department_access_code(p_key text) returns text
  language sql immutable set search_path = '' as $$
  select case p_key
    when 'finance' then 'pay.manage'
    when 'medical' then 'health.manage'
    when 'transport' then 'transport.manage'
    when 'office' then 'pupils.admit'
  end;
$$;
comment on function public.department_access_code(text) is
  'The permission a place in one of Rahat''s departments carries, by the department''s fixed key: Finance pay.manage, Medical health.manage, Transport transport.manage, the Office pupils.admit; null for every other. lib/school/departments.ts (DEPARTMENT_ACCESS) keeps the same list.';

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
      -- Everyone in the Office does its work: the tick is Finance's, Medical's and Transport's.
      and (m.carries_access or d.built_in_key = 'office')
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
    -- Being in the Office wins over "admit children" taken away on the Staff page.
    and (a.given or p_code <> 'pupils.admit' or not public.department_gives(a.school_id, a.staff_id, p_code))
  union all
  select me.school_id, true, 'school', null::uuid[], null::uuid
  from public.my_staffing() me
  where public.department_gives(me.school_id, me.staff_id, p_code);
$$;

create or replace function public.my_own_codes(s uuid) returns text[]
  language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(public.my_codes(s)) with ordinality as t(c, ord)
  where case
    -- The admin is asked to do the Office's work only while nobody else in the Office can (#1826). Another admin in it
    -- does not count: each would leave it to the other, and nobody would be asked.
    when c = 'pupils.admit' and exists (select 1 from public.my_staffing() me where me.school_id = s and me.is_admin)
      then not exists (
        select 1
        from public.request_office_today(s) as o(id)
        join public.staff st on st.id = o.id
        where st.role <> 'admin')
    else public.holds_ability(s, c)
  end;
$$;
comment on function public.my_own_codes(uuid) is
  'What the caller is asked to do in a school, as against what they may do: my_codes() less what they hold only as the admin (#1025, #1051), except that the admin is asked to admit children and record leavings while nobody but an admin in the Office can (#1826).';

reset lock_timeout;
