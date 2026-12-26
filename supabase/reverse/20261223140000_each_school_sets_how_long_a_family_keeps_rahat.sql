-- Reverse of 20261223140000_each_school_sets_how_long_a_family_keeps_rahat.sql:
-- every family keeps 90 days again, and their diary goes on the 97th, as
-- 20261202200000 and 20261202210000 left the three functions. The schools'
-- family_leaver_access_days rows and the function that read them go, and
-- school_setting_is_valid() is as 20261222210000 left it. The events that
-- recorded a school's choice stay, as the ledger always does.

set lock_timeout = '10s';

-- ─── the three functions as before ──────────────────────────────────────────

create or replace function public.family_window_open(s uuid, stu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.child_recorded_last_day(s, stu) + 90 >= (now() at time zone 'Asia/Kolkata')::date, true);
$$;
revoke execute on function public.family_window_open(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_window_open(uuid, uuid) is
  'Whether a child''s family still reads his pages and documents: until the 90th day after his recorded last day (child_recorded_last_day), in India; true with none. The leaving plan, Part 8, check 7.';

create or replace function public.parent_children_display()
returns table (
  student_id uuid, school_id uuid, school_name text, class_label text,
  last_day date, reads_until date, at_school boolean
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.school_id, sch.name, cur.label,
         ld.last_day, ld.last_day + 90, public.child_still_at_school(s.school_id, s.id)
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  cross join lateral (select public.child_recorded_last_day(s.school_id, s.id) as last_day) ld
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null
    and public.family_window_open(sg.school_id, sg.student_id);
$$;
revoke execute on function public.parent_children_display() from public, anon;
grant execute on function public.parent_children_display() to authenticated;
comment on function public.parent_children_display() is
  'Display-only projection for the parent child switcher: for each of the CALLER''S OWN confirmed children whose family still reads him (family_window_open), the student_id, school_id, school name and current class label, his recorded last day (empty when he has not left), the last day his family reads him (reads_until, the last day plus 90) and whether he is still at the school (at_school). Definer because schools, Sections and enrollments admit only staff. Takes no arguments so there is nothing to probe with.';

create or replace function public.family_leaver_due(s uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.family_last_day(s, p_user) + 97 <= (now() at time zone 'Asia/Kolkata')::date, false);
$$;
revoke execute on function public.family_leaver_due(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_leaver_due(uuid, uuid) is
  'Whether a family''s diary and Rahat''s records of them at a school are due to go: seven days after the 90 days that follow their last child''s last day there (family_last_day + 97), in India. The leaving plan, Part 8; #453.';

-- ─── what the forward migration added ───────────────────────────────────────

drop function public.family_leaver_access_days(uuid);
delete from public.school_settings where key = 'family_leaver_access_days';

-- As 20261222210000 (early collection) left it.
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
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, and by 20261222210000 with early_collection.';
