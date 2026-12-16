-- A school's whole-number setting stored as 10.0 is read as 10 (#1358).
--
-- WHY THIS EXISTS. my_leaving_days() read leaver_access_days and
-- staff_notice_began() read staff_notice_days with a plain ::integer cast of
-- the setting's text. school_setting_is_valid() accepts a whole number written
-- 10.0, which jsonb keeps as 10.0, and '10.0'::integer is an error, so a
-- school with such a value stored would have every leaver's access and every
-- staff notice fail. Both now read (value #>> '{}')::numeric::integer, as
-- long_leave_plan_days() does since #1355. Nothing else changes. The reverse is
-- in supabase/reverse/.

create or replace function public.my_leaving_days()
returns table (staff_id uuid, school_id uuid, last_day date, until_on date)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select st.id, st.school_id, st.left_on,
           st.left_on + coalesce(
             (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
               where ss.school_id = st.school_id and ss.key = 'leaver_access_days'),
             2) as until_on
      from public.staff st
     where st.user_id = (select auth.uid())
       and st.left_on is not null
  )
  select m.id, m.school_id, m.left_on, m.until_on
    from mine m, today t
   where m.left_on < t.d and m.until_on >= t.d
     and public.my_staff_id(m.school_id) is null;
$$;
revoke execute on function public.my_leaving_days() from public, anon;
grant execute on function public.my_leaving_days() to authenticated;
comment on function public.my_leaving_days() is
  'The signed-in person''s last days at a school: each staff row whose last day has passed and whose days after it (the school''s leaver_access_days, 2 by default) have not, unless they are on the school''s staff again. "Your time at the school" (the leaving plan, Part 9).';

create or replace function public.staff_notice_began(p_school uuid, p_staff uuid, p_last date, p_typing boolean) returns date
language sql stable security definer set search_path = '' as $$
  select least(
    (select st.left_on_saved_on from public.staff st where st.school_id = p_school and st.id = p_staff),
    -- Her Rahat notice, while open or settled by the save that began this
    -- stretch of a saved last day: one settled by a leaving later called off
    -- (her last day emptied since) belongs to that old leaving.
    (select min((n.given_at at time zone 'Asia/Kolkata')::date) from public.staff_leaving_notices n
       join public.staff st on st.id = n.staff_id and st.school_id = n.school_id
      where n.school_id = p_school and n.staff_id = p_staff and n.taken_back_at is null
        and (n.settled_at is null or (n.settled_at at time zone 'Asia/Kolkata')::date >= st.left_on_saved_on)),
    -- A last day being typed now would be saved today.
    case when p_typing then (now() at time zone 'Asia/Kolkata')::date end,
    -- The school's notice period before her last day always counts.
    p_last - coalesce(
      (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
        where ss.school_id = p_school and ss.key = 'staff_notice_days' and jsonb_typeof(ss.value) = 'number'),
      30));
$$;
revoke execute on function public.staff_notice_began(uuid, uuid, date, boolean) from public, anon, authenticated, service_role;
comment on function public.staff_notice_began(uuid, uuid, date, boolean) is
  'The day a member of staff''s notice period began (#1167): the earliest of the day her last day was first saved (staff.left_on_saved_on), the day she gave notice in Rahat (open, or settled by the save that began her current last day), today while a last day is being typed (p_typing), and her last day (p_last) less the school''s staff notice days (30 when unset). Called only by leaver_files_receiver_on().';
