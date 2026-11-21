-- Reverse of migration 20261121120000_department_heads_dated.sql: a
-- department's head is a flag on the member's whole place again, one head
-- at a time is asked of the places' dates, and the never-empty rule is asked
-- of every change to a place, as 20261120220000_departments.sql made them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The days of each headship. Only the headship that holds
-- today keeps its flag, on the member's whole place; every other one, ended
-- or still to come, is forgotten, so no two places hold the flag over the
-- same days.
--
-- HOW TO USE IT: deploy application code that no longer reads or writes
-- head_from and head_to first; then copy this file to a new timestamped
-- migration and promote it like any other.

set lock_timeout = '10s';

alter table public.department_members drop constraint department_members_head_check;

-- Only today's head keeps the flag, as "no longer head" forgot a headship
-- before.
update public.department_members
set is_head = false
where is_head
  and not (head_from <= (now() at time zone 'Asia/Kolkata')::date
    and least(coalesce(head_to, 'infinity'::date), coalesce(valid_to, 'infinity'::date))
      >= (now() at time zone 'Asia/Kolkata')::date);

alter table public.department_members drop column head_to, drop column head_from;

comment on table public.department_members is
  'Who is in a department, with dates, and whether they are its head. A person can be in several departments. docs/groundwork-plan.md, D1.';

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

create or replace function public.department_members_never_empty() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.department_must_stay_staffed(old.department_id);
  return null;
end;
$$;
revoke execute on function public.department_members_never_empty() from public, anon, authenticated;
