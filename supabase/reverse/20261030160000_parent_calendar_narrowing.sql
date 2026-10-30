-- Reverse of migration 20261030160000_parent_calendar_narrowing.sql: puts
-- parent_child_calendar(uuid) back in the shape 20261030140000 gave it,
-- without its day_id, whole_school and created_at columns.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the function only reads. An app that reads
-- the three columns (the parent's closed-day line and School calendar page)
-- must be put back first, or its read fails.

set lock_timeout = '10s';

drop function public.parent_child_calendar(uuid);

-- As 20261030140000 created it.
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
  saturdays text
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
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, 'place', null::text, null::date, null::date, null::text
  from places p
  union all
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, 'week', null, null, null,
         coalesce(own.saturdays, school.saturdays)
  from places p
  join public.calendar_weeks school
    on school.session_id = p.session_id and school.school_id = p.school_id
   and school.class_level_id is null and school.removed_at is null
  left join public.calendar_weeks own
    on own.session_id = p.session_id and own.school_id = p.school_id
   and own.class_level_id = p.class_level_id and own.removed_at is null
  union all
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, d.kind, d.name, d.starts_on, d.ends_on, null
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
  'A confirmed parent''s read of one child''s calendar: for each of the child''s places, a ''place'' row, the ''week'' that holds for its Class once the session has a calendar, and the days for the whole school or that Class (holidays and breaks, working days, exam weeks, PTMs, events). Never who added a day or an exam week''s date for marks.';

reset lock_timeout;
