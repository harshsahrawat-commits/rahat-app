-- Families come to a parent-teacher meeting at a time by their child's roll
-- number (audit F-286; later item L-E, b6).
--
-- WHY THIS EXISTS. Harsh, 5 December 2026: "on parent-teacher meeting day,
-- the parents are expected to show at particular time gaps, depending on
-- their child's" roll number: "all the students from roll number 1 to 15 ...
-- should show up in the first hour", the next roll numbers in the second,
-- "specific to each school and hence be cleared out during the onboarding
-- week". Rahat's calendar holds the meeting day (kind 'ptm', 20261030140000)
-- but no times, so every family reads only the date.
--
-- WHAT IT DOES. One expand step.
--   1 The setting ptm_times joins school_setting_is_valid(): when the first
--     slot starts (24-hour, Indian time), how many roll numbers a slot holds
--     (1 to 100) and how many minutes it lasts (5 to 240), as
--     {"from": "09:00", "per_slot": 15, "minutes": 60}. No row means no
--     times, which is every school today. The admin alone writes it, as every
--     setting (school_settings' policies, 20260922180000).
--   2 parent_child_ptm_times(stu): for a confirmed parent (is_guardian_of(),
--     the gate of parent_child_calendar()), each of the child's places with
--     its roll number and the school's times, so the family's calendars show
--     the child's own slot (lib/calendar/ptm-times.ts works it out, for the
--     family and the Class teacher alike). Nothing when the school has set no
--     times. school_settings itself stays the staff's: a parent reads no
--     other setting, and never another family's child.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The validator only widens (a stored
-- row is never re-checked), and the deployed app reads an unknown setting's
-- row as nothing (settingsFromRows()). The new function no deployed code
-- calls.
--
-- Reverse: supabase/reverse/20261224175000_families_come_to_ptm_by_roll_number.sql.

set lock_timeout = '10s';

-- ─── 1 the setting ──────────────────────────────────────────────────────────
-- As 20261224080000 left it, with ptm_times.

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
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'private_visits_from_age' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 10 and 18 and value::numeric = trunc(value::numeric)
      end
    when 'bus_handover_class' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 12 and value::numeric = trunc(value::numeric)
      end
    when 'bus_phone' then jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{10,15}$'
    when 'progress_card_up_to' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 2 and value::numeric = trunc(value::numeric)
      end
    when 'ptm_times' then
      -- The types first, so a value of the wrong shape is refused, never an error.
      case when jsonb_typeof(value) <> 'object'
             or jsonb_typeof(value -> 'from') is distinct from 'string'
             or jsonb_typeof(value -> 'per_slot') is distinct from 'number'
             or jsonb_typeof(value -> 'minutes') is distinct from 'number'
           then false
           else (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value -> 'per_slot')::numeric between 1 and 100
             and (value -> 'per_slot')::numeric = trunc((value -> 'per_slot')::numeric)
             and (value -> 'minutes')::numeric between 5 and 240
             and (value -> 'minutes')::numeric = trunc((value -> 'minutes')::numeric)
             and (value - 'from' - 'per_slot' - 'minutes') = '{}'::jsonb
      end
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, by 20261224080000 with progress_card_up_to, and by 20261224175000 with ptm_times.';

-- ─── 2 the family's read ────────────────────────────────────────────────────

-- One row per place of the child in a Section, keyed as parent_child_calendar()
-- keys its places (from, to, the session's first day), with the place's roll
-- number as the school typed it and the school's times as stored.
create function public.parent_child_ptm_times(stu uuid)
returns table (
  place_from date,
  place_to date,
  session_starts date,
  roll_no text,
  ptm_times jsonb
)
language sql stable security definer set search_path = '' as $$
  select e.valid_from, e.valid_to, ses.starts_on, e.roll_no, ss.value
  from public.students s
  join public.enrollments e on e.student_id = s.id and e.school_id = s.school_id
  join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
  join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
  join public.school_settings ss on ss.school_id = s.school_id and ss.key = 'ptm_times'
  where s.id = stu
    and s.archived_at is null
    and public.is_guardian_of(s.school_id, s.id);
$$;
revoke execute on function public.parent_child_ptm_times(uuid) from public, anon, service_role;
grant execute on function public.parent_child_ptm_times(uuid) to authenticated;
comment on function public.parent_child_ptm_times(uuid) is
  'A confirmed parent''s read of one child''s parent-teacher meeting times (audit F-286): for each of the child''s places, its dates, its session''s first day, its roll number and the school''s setting ptm_times ({"from": "09:00", "per_slot": 15, "minutes": 60}). Nothing when the school has set no times, for anyone but the child''s confirmed parent, or for an archived child.';

reset lock_timeout;
