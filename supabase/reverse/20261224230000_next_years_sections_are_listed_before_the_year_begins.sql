-- Reverse of 20261224230000_next_years_sections_are_listed_before_the_year_begins.sql:
-- drops next year's lists with their functions and the trigger on their
-- lines, removes the school's way of filling them (its setting rows too, which
-- the validator put back below would no longer allow), and puts
-- school_setting_is_valid() back as 20261224180000 left it. The lists are lost
-- with their tables and the ledger keeps its lines; no child's place was ever
-- changed by them.

set lock_timeout = '10s';

drop function if exists public.next_year_seats(uuid);
drop function if exists public.next_year_list_lines(uuid);
drop function if exists public.save_next_year_list(uuid);
drop function if exists public.set_next_year_place(uuid, uuid, text, uuid);
drop function if exists public.open_next_year_list(uuid, uuid);
-- Each table takes its read rule, and the lines their trigger, with it.
drop table if exists public.next_year_list_children;
drop table if exists public.next_year_lists;
drop function if exists public.next_year_list_children_section_gone();
drop function if exists public.next_year_children_waiting(uuid);
drop function if exists public.next_year_list_members(uuid);
drop function if exists public.next_year_children_lines(uuid);
drop function if exists public.next_year_children_here(uuid);
drop function if exists public.next_year_start_class(uuid, uuid);
drop function if exists public.class_after(uuid, uuid);
drop function if exists public.class_before(uuid, uuid);
drop function if exists public.next_year_year_before(uuid);
drop function if exists public.next_year_list_visible(uuid, uuid, uuid);
drop function if exists public.next_year_list_arranger(uuid, uuid, uuid);
drop function if exists public.next_year_sections_way(uuid);

delete from public.school_settings where key = 'next_year_sections_way';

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
    when 'homework_hand_in' then value in ('"in_class"'::jsonb, '"online_too"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, by 20261224080000 with progress_card_up_to, by 20261224175000 with ptm_times, and by 20261224180000 with homework_hand_in.';
