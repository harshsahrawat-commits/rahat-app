-- The way back from 20261226140000_one_operations_department_for_each_person.sql:
-- one person can be in several departments of any kind again, and leaving the
-- Office no longer ends what a kind of account gives. Places are left
-- as they are. The app can stay: it only stops being refused.

set lock_timeout = '10s';

drop trigger if exists staff_keeps_one_department on public.staff;
drop function if exists public.staff_keeps_one_department();

-- department_members_guard(): its version of 20261121120000.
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
  -- A place whose first day moves later keeps its headship inside it; a
  -- headship left wholly before the new first day is no headship. Only then:
  -- a head written to begin before their place is refused by
  -- department_members_head_check, not moved.
  if tg_op = 'UPDATE' and new.valid_from > old.valid_from
     and new.is_head and new.head_from is not null and new.head_from < new.valid_from then
    if new.head_to is not null and new.head_to < new.valid_from then
      new.is_head := false;
      new.head_from := null;
      new.head_to := null;
    else
      new.head_from := new.valid_from;
    end if;
  end if;
  if new.is_head and new.head_from is not null
    and new.head_from <= least(coalesce(new.head_to, 'infinity'::date), coalesce(new.valid_to, 'infinity'::date))
    and exists (
      select 1 from public.department_members m
      where m.department_id = new.department_id and m.is_head and m.id <> new.id
        and m.head_from <= least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date))
        and m.head_from <= least(coalesce(new.head_to, 'infinity'::date), coalesce(new.valid_to, 'infinity'::date))
        and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= new.head_from
    ) then
    raise exception 'the department already has a head on those days'
      using errcode = 'check_violation', hint = 'department_head_taken';
  end if;
  return new;
end;
$$;
revoke execute on function public.department_members_guard() from public, anon, authenticated, service_role;

drop function if exists public.is_operations_department(text);

-- my_staffing(): its version of 20261225020000, so a kind of account gives
-- "admit children" whether or not a place in the Office has ended.
create or replace function public.my_staffing()
returns table (staff_id uuid, school_id uuid, codes text[], reach text, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select st.id, st.school_id, coalesce(k.codes, '{}'), coalesce(k.reach, 'own'), st.role = 'admin'
  from public.staff st
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (st.role = 'admin' or st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date);
$$;
comment on function public.my_staffing() is
  'The signed-in person''s staff rows in force today, with their kind''s abilities and reach: from their joining day (the admin account from the day it is added) to their last day (#1580). Every ability, responsibility and scope is built on it.';
revoke execute on function public.my_staffing() from public, anon, authenticated, service_role;

reset lock_timeout;
