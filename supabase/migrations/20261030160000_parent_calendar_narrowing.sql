-- A parent's read of a child's calendar now names each day, says whether it
-- is for the whole school, and says when it was added.
--
-- WHY THIS EXISTS. Rahat decides whether the school is open on a date by the
-- narrowest rule that covers it: one for chosen Classes before one for the
-- whole school, then the shorter, then the later added (20261030140000, "How
-- a day is decided"; lib/calendar/days.ts). parent_child_calendar() returned
-- neither whether a day was for the whole school nor when it was added, so
-- the parent's line on a closed day ("Today: school is closed (Diwali
-- break)", the school calendar flow, step 5) could not apply that rule where
-- a working Saturday for the whole school and a holiday for pre-primary fall
-- on the same date, and the parent's School calendar page had no name for a
-- day that two of a child's places, or two children, share.
--
-- WHAT IT DOES. Drops parent_child_calendar(uuid) and creates it again with
-- three more columns at the end: day_id, whole_school and created_at, empty
-- on the 'place' and 'week' rows. Everything else is as it was: the same
-- confirmation gate, the same rows, and never who added a day nor an exam
-- week's date for marks. Its grants and comment are set again.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Nothing in the deployed app calls
-- parent_child_calendar(): it came with 20261030140000 for this step, so a
-- new shape breaks no reader. The drop and the create run in one
-- transaction, so no caller ever finds the function missing.
--
-- REVERSE: supabase/reverse/20261030160000_parent_calendar_narrowing.sql puts
-- back the shape of 20261030140000.

set lock_timeout = '10s';

drop function public.parent_child_calendar(uuid);

-- A confirmed parent's read of one child's calendar: for each of the child's
-- places in a Section, the place's dates and session, then the week that
-- holds for the place's Class (its own, or the school's) and the days for the
-- whole school or that Class. A session with no calendar yet returns the
-- place alone (kind 'place'), so the app keeps its old rule for it. Never who
-- added a day, nor an exam week's date for marks, which is for staff.
create function public.parent_child_calendar(stu uuid)
returns table (
  place_from date,
  place_to date,
  session_starts date,
  session_ends date,
  kind text,
  name text,
  starts_on date,
  ends_on date,
  saturdays text,
  day_id uuid,
  whole_school boolean,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with places as (
    select e.valid_from, e.valid_to, e.session_id, e.school_id, sec.class_level_id,
           ses.starts_on as ses_from, ses.ends_on as ses_to
    from public.students s
    join public.enrollments e on e.student_id = s.id and e.school_id = s.school_id
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  )
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, 'place', null::text, null::date, null::date, null::text,
         null::uuid, null::boolean, null::timestamptz
  from places p
  union all
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, 'week', null, null, null,
         coalesce(own.saturdays, school.saturdays), null, null, null
  from places p
  join public.calendar_weeks school
    on school.session_id = p.session_id and school.school_id = p.school_id
   and school.class_level_id is null and school.removed_at is null
  left join public.calendar_weeks own
    on own.session_id = p.session_id and own.school_id = p.school_id
   and own.class_level_id = p.class_level_id and own.removed_at is null
  union all
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, d.kind, d.name, d.starts_on, d.ends_on, null,
         d.id, d.whole_school, d.created_at
  from places p
  join public.calendar_days d
    on d.session_id = p.session_id and d.school_id = p.school_id and d.removed_at is null
  where public.calendar_started(p.session_id)
    and (d.whole_school or exists (
      select 1 from public.calendar_day_classes c
      where c.day_id = d.id and c.school_id = d.school_id and c.class_level_id = p.class_level_id
    ));
$$;
revoke execute on function public.parent_child_calendar(uuid) from public, anon;
grant execute on function public.parent_child_calendar(uuid) to authenticated;
comment on function public.parent_child_calendar(uuid) is
  'A confirmed parent''s read of one child''s calendar: for each of the child''s places, a ''place'' row, the ''week'' that holds for its Class once the session has a calendar, and the days for the whole school or that Class (holidays and breaks, working days, exam weeks, PTMs, events), each with its id, whether it is for the whole school and when it was added. Never who added a day or an exam week''s date for marks.';

reset lock_timeout;
