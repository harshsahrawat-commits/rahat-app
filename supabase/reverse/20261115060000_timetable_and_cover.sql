-- Reverse of migration 20261115060000_timetable_and_cover.sql: puts back
-- registers_i_cover() as 20261111020000 made it, school_setting_is_valid()
-- as 20261110150000 left it and seed_default_responsibilities() as
-- 20261003180000 made it; removes the Arrangement in-charge preset from every
-- school's list with everyone's assignments of it; and drops the five tables,
-- the functions and the trigger on teaching_groups the migration added.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every bell time, room, lesson, absence and cover entered
-- since, every Arrangement in-charge given, and the three cover settings a
-- school chose. Only the daily backup brings rows back.

set lock_timeout = '10s';

-- As 20261111020000 made it, before the tables it no longer reads go.
create or replace function public.registers_i_cover()
returns table (section_id uuid, day date)
language sql stable security definer set search_path = '' as $$
  select distinct r.about_section_id, r.about_on
  from public.requests r
  join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
  where r.closes_by = 'register'
    and r.kind = 'task'
    and r.state in ('open', 'done')
    and r.about_section_id is not null
    and r.about_on = (now() at time zone 'Asia/Kolkata')::date
    and rr.kind = 'staff'
    and rr.accepted_at is not null
    and rr.accepted_by = (select auth.uid())
    and rr.staff_id = public.my_staff_id(r.school_id);
$$;
comment on function public.registers_i_cover() is
  'The Sections whose register the signed-in person covers today, and the day: a cover request (closes_by = register) about today, still open or done, that reached them and that they took on ("I''ll do it"). Whoever covers a register reads, records and changes its marks for that day only (#718).';
revoke execute on function public.registers_i_cover() from public, anon;
grant execute on function public.registers_i_cover() to authenticated;

-- As 20261110150000 left it, after the three settings' rows go.
delete from public.school_settings where key in ('cover_max_a_day', 'cover_principal', 'cover_order');
create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, and by 20261110150000 with parents_may_message and standing_answer_hours.';

-- As 20261003180000 made it, and the preset gone from every school.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none'),
    ('section_allotment', 'Section allotment', 25, 'teacher', 'classes')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

delete from public.responsibility_assignments where code = 'arrangement_in_charge';
delete from public.vocab
 where domain = 'responsibility' and code = 'arrangement_in_charge' and school_id is not null
   and meta ->> 'built_in_key' = 'arrangement_in_charge';

drop trigger teaching_groups_close_covers on public.teaching_groups;
drop function public.teaching_groups_close_covers();
drop function public.cancel_cover(uuid);
drop function public.confirm_cover(uuid, jsonb);
drop function public.withdraw_absence(uuid);
drop function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid);
drop table public.substitutions;
drop table public.staff_absences;
drop function public.arranges_for_lesson(uuid);
drop function public.arranges_for_staff(uuid, uuid, date, date);
drop function public.schools_i_arrange();
drop function public.sections_i_arrange();
drop table public.lessons;
drop function public.lessons_remove_guard();
drop function public.lessons_guard();
drop table public.rooms;
drop table public.timetable_periods;
drop function public.timetable_periods_guard();

reset lock_timeout;
