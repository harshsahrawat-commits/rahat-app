-- Parents see a substitution as a quiet line (audit F-281, the owner's pick
-- C3). Until now, when a substitute took a lesson, the absent teacher, the
-- substitute and the Class teacher were told, and parents never were. Now,
-- on Monday 14 December, when Mr Arun takes 3-A's Maths in Period 2 as
-- substitute, Aarav's mother reads under "For your information": "Maths,
-- Period 2: taken today by Mr Arun as substitute". It never raises her bell,
-- which counts only what waits for her (lib/waiting/substitution-items.ts).
--
-- WHY A FUNCTION. A parent reads no lessons, substitutions, periods or staff
-- rows directly; every parent read is a security definer function that
-- carries the confirmation gate (is_guardian_of), as parent_child_changes()
-- does (migration 20261101160000).
--
-- WHAT IT ANSWERS, for one child the caller has confirmed, today in India
-- only (the line shows on the day itself, check 6 of the plan):
--   each substitution still standing (not called off) for a lesson of a
--   whole-Section teaching group of the Section the child is in today:
--   the subject, the period and when it starts, substitute or supervision,
--   and the name of whoever takes it.
-- It never answers why the teacher is away, nor who is away: the reason
-- stays with the few who need it (audit F-071). A substitution called off
-- before the day, or on it, is gone from the answer (check 4). Parents of
-- another Section read nothing of it (check 3).
--
-- Reading: a lesson of a custom group (a batch of some children of one or
-- more Sections) is left out, because Rahat records no list of which
-- children are in a custom group, so it cannot tell which families it
-- reaches.
--
-- Each row says when it reached the family (arrived_at): when it was
-- confirmed, or the start of the day in India when it was confirmed ahead of
-- it, as parent_child_changes() counts.
--
-- Safe for the app deployed before it: one new function, nothing changed.
-- Its reverse is supabase/reverse/20261209140000_parents_see_a_substitution_as_a_quiet_line.sql.

set lock_timeout = '5s';

create or replace function public.parent_child_substitutions(stu uuid)
returns table (
  ref_id uuid,
  on_day date,
  section_label text,
  subject text,
  period text,
  starts_at time,
  kind text,
  substitute text,
  arrived_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with child as (
    select s.id, s.school_id
    from public.students s
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select sb.id as ref_id,
         sb.on_date as on_day,
         public.section_label(cl.name, cl.short_name, sec.name) as section_label,
         subj.name as subject,
         tp.name as period,
         tp.starts_at,
         sb.kind,
         st.full_name as substitute,
         greatest(sb.confirmed_at, t.d::timestamp at time zone 'Asia/Kolkata') as arrived_at
  from child c
  cross join today t
  -- The child's place today: their Section.
  join public.enrollments e
    on e.student_id = c.id and e.school_id = c.school_id
   and e.valid_from <= t.d and (e.valid_to is null or e.valid_to >= t.d)
  join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
  join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  -- That Section's own whole-Section lessons in force today.
  join public.teaching_group_sections tgs on tgs.section_id = e.section_id and tgs.school_id = e.school_id
  join public.teaching_groups g
    on g.id = tgs.teaching_group_id and g.school_id = tgs.school_id and g.kind = 'whole_section'
  join public.lessons l
    on l.teaching_group_id = g.id and l.school_id = g.school_id
   and l.valid_from <= t.d and (l.valid_to is null or l.valid_to >= t.d)
  -- Today's substitution for one of them, still standing.
  join public.substitutions sb
    on sb.lesson_id = l.id and sb.school_id = l.school_id
   and sb.on_date = t.d and sb.cancelled_at is null
   -- Not on a day the calendar closed after it was confirmed, which whoever
   -- arranges it has not yet answered (the staff screens show nothing of it either).
   and not public.calendar_closes_lesson(l.id, t.d)
  join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
  join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
  join public.staff st on st.id = sb.staff_id and st.school_id = sb.school_id
  order by tp.starts_at, sb.id;
$$;
revoke execute on function public.parent_child_substitutions(uuid) from public, anon;
grant execute on function public.parent_child_substitutions(uuid) to authenticated;
comment on function public.parent_child_substitutions(uuid) is
  'A confirmed parent''s read of today''s substitutions in their child''s own Section (audit F-281): subject, period, substitute or supervision, and who takes it; never why or who is away. Carries the confirmation gate (is_guardian_of).';

reset lock_timeout;
