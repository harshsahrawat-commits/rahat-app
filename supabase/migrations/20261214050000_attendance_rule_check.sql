-- The fourth nightly check of the memory page plan (P4; Harsh approved the
-- plan on 14 December 2026): "attendance under the school's rule". For the
-- children the nightly checks list (child_patterns_to_check()), Rahat's server
-- reads each child's attendance rules for the Class they are in, with every
-- attendance mark the rule counts, so lib/memory/patterns.ts can say "Present
-- on 70.4% of school days to 1 Jan; the Class's rule is 75%" and prove it with
-- the marks themselves.
--
-- WHICH RULES. The rules of this school year (the one today, in India, falls
-- in) for the Class the child is placed in on the rule's last day counted, as
-- attendance_rule_counts() and parent_child_attendance_rules() pick them
-- (20261122100000_attendance_rules.sql), so a child moved to another Class is
-- counted under the new Class's rules, as the school counts them. A removed
-- rule is never read.
--
-- WHICH DAYS. The same day as attendance_rule_counts(): greatest(the year's
-- first day, least(today in India, the rule's day or the year's last day)).
-- The marks are the child's in that school year, in any Section, up to that
-- day, each with its status; lib/attendance-rules/count.ts counts them.
--
-- WHO RUNS IT. Rahat's server alone (service_role), like the other nightly
-- checks: it reads every child's marks without a person's read rule. What it
-- finds reaches a member of staff only through child_patterns, whose read
-- rule shows a pattern only to someone the attendance table hands every one
-- of the marks behind it.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new function that app never calls.
-- Nothing existing changes.
--
-- REVERSE: supabase/reverse/20261214050000_attendance_rule_check.sql.

create or replace function public.child_attendance_rules_to_check(p_students uuid[])
returns table (
  school_id uuid,
  student_id uuid,
  rule_id uuid,
  min_percent smallint,
  counted_until date,
  attendance jsonb
)
language sql stable security definer set search_path = '' as $$
  select s.school_id, s.id, r.id, r.min_percent, d.until,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'day', a.day, 'status', a.status) order by a.day, a.id)
      from public.attendance a
      where a.student_id = s.id and a.school_id = r.school_id and a.session_id = r.session_id
        and a.day <= d.until
    ), '[]'::jsonb)
  from public.students s
  join public.attendance_rules r on r.school_id = s.school_id and r.removed_at is null
  join public.academic_sessions ses on ses.id = r.session_id and ses.school_id = r.school_id
  cross join lateral (
    select greatest(ses.starts_on,
                    least((now() at time zone 'Asia/Kolkata')::date, coalesce(r.counted_until, ses.ends_on))) as until
  ) d
  where s.id = any (coalesce(p_students, '{}'::uuid[]))
    and s.archived_at is null
    and (now() at time zone 'Asia/Kolkata')::date between ses.starts_on and ses.ends_on
    -- Places never overlap (place_overlaps), so the child has at most one on the day.
    and exists (
      select 1
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      where e.student_id = s.id and e.school_id = s.school_id and e.session_id = r.session_id
        and sec.class_level_id = r.class_level_id
        and e.valid_from <= d.until and (e.valid_to is null or e.valid_to >= d.until)
    )
  order by s.id, r.min_percent desc, r.id;
$$;
revoke execute on function public.child_attendance_rules_to_check(uuid[]) from public, anon, authenticated;
grant execute on function public.child_attendance_rules_to_check(uuid[]) to service_role;
comment on function public.child_attendance_rules_to_check(uuid[]) is
  'For the nightly checks of the memory page: each listed child''s attendance rules this school year for the Class they are placed in on the rule''s last day counted, with that day and every attendance mark it counts (id, day, status), as attendance_rule_counts() counts them. Rahat''s server only (docs/attendance-rules.md).';
