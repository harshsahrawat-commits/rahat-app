-- Reverse of migration 20261122070000_departments_carry_access.sql: being in
-- Finance or Medical no longer gives its members any access beyond reading
-- the department's messages, as 20261121180000 left it; access comes again
-- only from a kind of account and the abilities the admin gives on the Staff
-- page.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which places the admin unticked (carries_access): the
-- column goes, and with it the access it switched off, which no longer
-- exists anyway. The events ledger keeps each untick the page recorded
-- (department.access_set).
--
-- HOW TO USE IT. The Departments page of the same pull request reads and
-- writes carries_access, so first deploy an app that no longer does; then
-- copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

-- pay_office_today() and my_abilities() as 20261115220000 and 20261003180000
-- made them, before they read department_gives().
create or replace function public.pay_office_today(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select t.staff_id
  from public.request_staff_today(s) t
  join public.staff st on st.id = t.staff_id and st.school_id = s
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  cross join today
  where not exists (
      select 1 from public.staff_abilities a
       where a.school_id = s and a.staff_id = st.id and a.code = 'pay.manage'
         and not a.given and a.scope = 'school'
         and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
    )
    and (
      'pay.manage' = any(coalesce(k.codes, '{}'))
      or exists (
        select 1 from public.staff_abilities a
         where a.school_id = s and a.staff_id = st.id and a.code = 'pay.manage' and a.given
           and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
      )
    );
$$;
revoke execute on function public.pay_office_today(uuid) from public, anon, authenticated, service_role;

create or replace function public.my_abilities(p_code text)
returns table (school_id uuid, given boolean, scope text, class_level_ids uuid[], section_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.school_id, a.given, a.scope, a.class_level_ids, a.section_id
  from public.staff_abilities a
  join public.my_staffing() me on me.staff_id = a.staff_id and me.school_id = a.school_id
  where a.code = p_code
    and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.my_abilities(text) from public, anon, authenticated, service_role;

drop function public.department_gives(uuid, uuid, text);
drop function public.department_access_code(text);

alter table public.department_members drop column carries_access;

reset lock_timeout;
