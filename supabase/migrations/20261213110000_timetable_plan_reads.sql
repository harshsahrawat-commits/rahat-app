-- The Timetable in Charge's check of an uploaded week reads the plans that made
-- colleagues' lessons temporary (a long leave's plan, a leaving teacher's
-- notice plan), as replace_timetable() does (20261213100000) when it saves.
-- Those tables show a plain teacher only the rows about themselves, so the
-- holder's check took their own Classes' temporary lessons for permanent ones
-- and said they would end, while the save keeps them (audit F-250, #1367).
--
-- Two read-only functions give the holder, and the admin, the columns the
-- check needs and nothing else: who took which group, from when, and which
-- lessons that made. Nothing is written and nothing existing changes. Its
-- reverse, supabase/reverse/20261213110000_timetable_plan_reads.sql, drops
-- both.

create or replace function public.timetable_leave_plans(p_school uuid)
returns table (id uuid, staff_id uuid, teaching_group_id uuid, from_on date, to_on date, lesson_ids uuid[])
language sql stable security definer set search_path = '' as $$
  select c.id, c.staff_id, c.teaching_group_id, c.from_on, c.to_on, c.lesson_ids
  from public.leave_plan_changes c
  where c.school_id = p_school and c.kind = 'group'
    and (
      public.is_admin(p_school)
      or exists (select 1 from public.sections s
                 where s.school_id = p_school and s.id in (select public.sections_i_timetable()))
    );
$$;
revoke execute on function public.timetable_leave_plans(uuid) from public, anon;
grant execute on function public.timetable_leave_plans(uuid) to authenticated;
comment on function public.timetable_leave_plans(uuid) is
  'The groups a long leave''s plan handed on, for the check of an uploaded week: whoever enters the timetable of some Section of the school (the admin, or the Timetable in Charge).';

create or replace function public.timetable_notice_plans(p_school uuid)
returns table (id uuid, leaver_id uuid, staff_id uuid, teaching_group_id uuid, from_on date, made_lessons uuid[], whole_lessons uuid[])
language sql stable security definer set search_path = '' as $$
  select n.id, n.leaver_id, n.staff_id, n.teaching_group_id, n.from_on, n.made_lessons, n.whole_lessons
  from public.notice_plan_changes n
  where n.school_id = p_school and n.kind = 'group'
    and (
      public.is_admin(p_school)
      or exists (select 1 from public.sections s
                 where s.school_id = p_school and s.id in (select public.sections_i_timetable()))
    );
$$;
revoke execute on function public.timetable_notice_plans(uuid) from public, anon;
grant execute on function public.timetable_notice_plans(uuid) to authenticated;
comment on function public.timetable_notice_plans(uuid) is
  'The classes a leaving teacher''s notice plan handed on, for the check of an uploaded week: whoever enters the timetable of some Section of the school (the admin, or the Timetable in Charge).';
