-- One operations department for each person: nobody is in two of the Office,
-- Finance, HR and IT on the same day, a teacher is in none of them, and an
-- admin is in no one of them but the Office.
--
-- WHY. Harsh, 26 December 2026: "a person would belong to only one
-- department, I was trying to basically keep the operation type of kind of
-- departments separate", and "A teacher would only carry the responsibilities
-- of a teacher ... And for whoever works in the office, will only work in the
-- office." Until now one person could be in several departments, of any kind.
--
-- WHAT. is_operations_department() is the one list, so a later department
-- joins it by one word. Every other department (Medical, Sports, the Exam
-- cell, Transport, Library, the school's own and the subject departments)
-- stays as it was: anyone can be in it, beside any other.
--   1. department_members_guard() refuses a place that breaks the rule when
--      it is written or its days grow. A place that breaks it already can
--      still be ended, headed and unticked.
--   2. staff_keeps_one_department() refuses a change of someone's kind of
--      account to Teacher, or to Admin, while a place they could then not
--      hold runs past today.
--   3. my_staffing(): a kind of account that gives "admit children" stops
--      giving it once the person's place in the Office has ended and they
--      have none there today, so ending the place is all the admin does. What
--      the admin gave that person by name on the Staff page stays, and someone
--      who was never in the Office keeps what their kind gives, so a clerk
--      nobody has put there yet still works. The admin holds it anyway.
-- A teacher is someone on Rahat's Teacher kind of account (staff.role), as
-- everywhere else in the database. No row changes.
--
-- WHY 3. Harsh, the same day: "How about we let everyone in the office
-- department handle admissions as well as when a child is leaving?" It comes
-- with being in the Office, so it goes with it (20261226120000 left the
-- Office kind of account admitting children after the place ended).
--
-- The app deployed today keeps working: it shows a refusal it does not know
-- as "couldn't save".

set lock_timeout = '10s';

create or replace function public.is_operations_department(p_key text) returns boolean
  language sql immutable set search_path = '' as $$
  select coalesce(p_key = any (array['office', 'finance', 'hr', 'it']), false);
$$;
revoke execute on function public.is_operations_department(text) from public, anon, authenticated, service_role;
comment on function public.is_operations_department(text) is
  'Whether a department, by its built-in key, is one of the operations departments a person is in only one of: the Office, Finance, HR and IT (Harsh, 26 December 2026). lib/school/departments.ts keeps the same list. Called only by the guards on department_members and staff.';

-- 1. The guard of 20261121120000, with the rule after "already in it".
create or replace function public.department_members_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
  v_role text;
  v_other text;
  v_other_key text;
  v_other_from date;
  v_other_to date;
  v_gained datemultirange;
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
  -- One operations department for each person. Asked only of the days a place
  -- gains, so one that breaks the rule already can still be ended, and one a
  -- last day ended comes back when that is cleared, whatever overlapped it
  -- before (staff_left_back()).
  if tg_op = 'INSERT' or new.valid_from < old.valid_from
     or coalesce(new.valid_to, 'infinity'::date) > coalesce(old.valid_to, 'infinity'::date) then
    select d.built_in_key into v_key from public.departments d where d.id = new.department_id;
    if public.is_operations_department(v_key) then
      -- One writer at a time for a person, across departments and with a
      -- change of their kind of account (staff_keeps_one_department).
      perform pg_advisory_xact_lock(hashtextextended('one_operations_department:' || new.staff_id::text, 0));
      select st.role into v_role from public.staff st where st.id = new.staff_id and st.school_id = new.school_id;
      -- A kind of account has no dates, so it is asked of places still running.
      if coalesce(new.valid_to, 'infinity'::date) >= (now() at time zone 'Asia/Kolkata')::date then
        if v_role = 'teacher' then
          raise exception 'a teacher is in no operations department'
            using errcode = 'check_violation', hint = 'department_not_for_teacher';
        elsif v_role = 'admin' and v_key <> 'office' then
          raise exception 'an admin is in no operations department but the Office'
            using errcode = 'check_violation', hint = 'department_not_for_admin';
        end if;
      end if;
      -- Days the wrong way round gain nothing: department_members_dates_check refuses them.
      v_gained := case when coalesce(new.valid_to, 'infinity'::date) < new.valid_from then '{}'::datemultirange
                       else datemultirange(daterange(new.valid_from, new.valid_to, '[]')) end;
      if tg_op = 'UPDATE' then
        v_gained := v_gained - datemultirange(daterange(old.valid_from, old.valid_to, '[]'));
      end if;
      select d.name, d.built_in_key, m.valid_from, m.valid_to into v_other, v_other_key, v_other_from, v_other_to
      from public.department_members m
      join public.departments d on d.id = m.department_id
      where m.staff_id = new.staff_id and m.school_id = new.school_id and m.department_id <> new.department_id
        and public.is_operations_department(d.built_in_key)
        and daterange(m.valid_from, m.valid_to, '[]') && v_gained
      order by d.sort_order, m.valid_from limit 1;
      if v_other is not null then
        raise exception 'this person is in another operations department on those days'
          using errcode = 'check_violation', hint = 'department_one_of_operations',
                detail = json_strip_nulls(json_build_object('department', v_other, 'key', v_other_key,
                  -- Only one that has not begun, which can be removed and not ended.
                  'from', case when v_other_from > (now() at time zone 'Asia/Kolkata')::date then v_other_from end,
                  -- One with a last day, past or to come, needs no ending: this place begins the day after it.
                  'to', v_other_to))::text;
      end if;
    end if;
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

-- 2. The same rule from the other side: the kind of account changes.
create or replace function public.staff_keeps_one_department() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department text;
  v_key text;
  v_from date;
begin
  perform pg_advisory_xact_lock(hashtextextended('one_operations_department:' || new.id::text, 0));
  select d.name, d.built_in_key, m.valid_from into v_department, v_key, v_from
  from public.department_members m
  join public.departments d on d.id = m.department_id
  where m.staff_id = new.id and m.school_id = new.school_id
    and public.is_operations_department(d.built_in_key)
    and (new.role = 'teacher' or d.built_in_key <> 'office')
    and coalesce(m.valid_to, 'infinity'::date) > (now() at time zone 'Asia/Kolkata')::date
  order by d.sort_order, m.valid_from limit 1;
  if v_department is not null then
    raise exception 'this person is in a department their new kind of account cannot be in'
      using errcode = 'check_violation', hint = 'staff_in_operations_department',
            detail = json_strip_nulls(json_build_object('department', v_department, 'key', v_key,
              'from', case when v_from > (now() at time zone 'Asia/Kolkata')::date then v_from end))::text;
  end if;
  return null;
end;
$$;
revoke execute on function public.staff_keeps_one_department() from public, anon, authenticated, service_role;
comment on function public.staff_keeps_one_department() is
  'Refuses a change of kind of account to Teacher, or to Admin, while a place in an operations department they could then not hold runs past today (Harsh, 26 December 2026).';

-- Names no column, as staff_admin_joins_office_update does: the role is
-- worked out from the kind by a before trigger.
create trigger staff_keeps_one_department
  after update on public.staff
  for each row
  when (new.role is distinct from old.role and new.role in ('teacher', 'admin'))
  execute function public.staff_keeps_one_department();

-- 3. Leaving the Office ends its work. The one place every rule reads what a
-- person's kind of account gives. Its version of 20261225020000 (from the
-- joining day to the last day), which goes live before this one.
create or replace function public.my_staffing()
  returns table (staff_id uuid, school_id uuid, codes text[], reach text, is_admin boolean)
  language sql stable security definer set search_path = '' as $$
  select st.id, st.school_id,
         case when 'pupils.admit' = any(k.codes)
                and exists (
                  select 1 from public.department_members m
                  join public.departments d on d.id = m.department_id and d.built_in_key = 'office'
                  where m.staff_id = st.id and m.school_id = st.school_id
                    and m.valid_to < (now() at time zone 'Asia/Kolkata')::date)
                and not exists (
                  select 1 from public.department_members m
                  join public.departments d on d.id = m.department_id and d.built_in_key = 'office'
                  where m.staff_id = st.id and m.school_id = st.school_id
                    and m.valid_from <= (now() at time zone 'Asia/Kolkata')::date
                    and (m.valid_to is null or m.valid_to >= (now() at time zone 'Asia/Kolkata')::date))
              then array_remove(k.codes, 'pupils.admit')
              else coalesce(k.codes, '{}') end,
         coalesce(k.reach, 'own'), st.role = 'admin'
  from public.staff st
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (st.role = 'admin' or st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date);
$$;
comment on function public.my_staffing() is
  'The signed-in person''s staff rows in force today, with their kind''s abilities and reach: from their joining day (the admin account from the day it is added) to their last day (#1580). "Admit children" leaves the kind''s abilities once their place in the Office has ended and they have none there today (Harsh, 26 December 2026). Every ability, responsibility and scope is built on it.';

reset lock_timeout;
