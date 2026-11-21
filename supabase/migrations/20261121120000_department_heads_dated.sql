-- A department's head gets dates of their own (docs/departments.md, "The
-- head"; the groundwork plan, D2).
--
-- WHY THIS EXISTS. 20261120220000_departments.sql made the head a flag on a
-- person's whole place in the department (is_head), and allowed one head at
-- a time by comparing the places' dates. That cannot hold a change of head.
-- Ms Kapoor heads Finance from 1 April and her place ends on 20 November; Mr
-- Arun has been in Finance since 1 April too. Making him head from 21
-- November is refused, because his flag would cover his whole place, from 1
-- April, on days Ms Kapoor was head. And "no longer head" took the flag off
-- the whole place, so Rahat forgot that someone was ever head. Members are
-- dated so Rahat can say who was in Finance on any day; the head has to be
-- dated for the same reason.
--
-- WHAT IT CHANGES.
--   1. department_members gains head_from and head_to: a member is head from
--      head_from up to head_to, and never beyond their place's own last day
--      (valid_to). is_head stays, and now means "this place holds a
--      headship"; a head always has head_from. A head already recorded is
--      head from the day their place began, as before. A place holds one
--      headship at a time: a member made head again after theirs ended has
--      the new days in place of the old ones here, and the events ledger
--      keeps the earlier days (department.head_set carries them).
--   2. One head at a time is asked of the headships' own days, so a member
--      can be made head from the day after the last head's place or
--      headship ended. A place whose first day moves later keeps its
--      headship inside it.
--   3. The never-empty rule is asked only of a change that could leave
--      fewer people in the department: a place ended earlier, begun later or
--      removed. Naming a head, ending a headship, or widening a place leaves
--      at least as many people on every day, so it is no longer refused when
--      a direct database change (which the rule lets through) has left a
--      switched-on department short; the admin can still put that right
--      from the page.
--
-- WHO READS AND WRITES. As before: every member of staff reads, the admin
-- writes. The admin may now write the two new columns.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only. No deployed screen
-- writes a department yet; the code that does (School set-up › Departments)
-- arrives with this migration and writes head_from with is_head. A head
-- written without head_from is refused by the check below, and nothing in
-- the deployed app writes one.
--
-- REVERSE: supabase/reverse/20261121120000_department_heads_dated.sql.

set lock_timeout = '10s';

alter table public.department_members
  add column head_from date,
  add column head_to date;

update public.department_members set head_from = valid_from where is_head and head_from is null;

alter table public.department_members
  add constraint department_members_head_check check (
    (is_head and head_from is not null and head_from >= valid_from and (head_to is null or head_to >= head_from))
    or (not is_head and head_from is null and head_to is null)
  );

comment on column public.department_members.head_from is
  'The first day this member is the department''s head; null when they hold no headship. They are head up to head_to, and never beyond valid_to.';
comment on column public.department_members.head_to is
  'The last day of the headship; null while it runs to the end of the place (valid_to).';
comment on table public.department_members is
  'Who is in a department, with dates, and when they are its head (head_from, head_to). A person can be in several departments. docs/departments.md.';

grant insert (head_from, head_to) on public.department_members to authenticated;
grant update (head_from, head_to) on public.department_members to authenticated;

-- 2. The guard of 20261120220000, with one head at a time asked of the
-- headships' own days. A headship's last day is the earlier of head_to and
-- the place's valid_to; one whose first day is after that (a place ended
-- before the headship was to begin) holds no day and stands in nobody's way.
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
revoke execute on function public.department_members_guard() from public, anon, authenticated;

-- 3. The never-empty rule of 20261120220000, asked only of a change that
-- could leave fewer people in the department. A place whose first day is no
-- later and whose last day is no earlier than before covers every day it
-- covered; what the member's joining and last days at the school allow is
-- not changed by this row.
create or replace function public.department_members_never_empty() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.valid_from <= old.valid_from
     and coalesce(new.valid_to, 'infinity'::date) >= coalesce(old.valid_to, 'infinity'::date) then
    return null;
  end if;
  perform public.department_must_stay_staffed(old.department_id);
  return null;
end;
$$;
revoke execute on function public.department_members_never_empty() from public, anon, authenticated;
