-- Reverse of 20261224080000_progress_card_for_the_youngest_classes.sql.
--
-- Takes away the progress card: its table and functions, the check that
-- refuses a new test in a Class that keeps one, the school setting
-- progress_card_up_to (its rows, and school_setting_is_valid() as
-- 20261224040000 left it), and the module with every school's switch for it.
--
-- The cards written while the change was live go with their table, shared
-- ones included, and the families no longer read them. The ledger keeps its
-- progress_cards.shared rows, as it keeps every row.

set lock_timeout = '10s';

drop trigger assessments_progress_card on public.assessments;
drop function public.assessments_progress_card_guard();
drop function public.parent_child_progress_cards(uuid);
drop function public.share_progress_cards(uuid, uuid);
drop function public.write_progress_card(uuid, uuid, jsonb, timestamptz);
drop table public.progress_cards;
drop function public.progress_cards_of_my_sections();
drop function public.progress_card_sections();
drop function public.progress_card_last_year(uuid);
drop function public.progress_card_finished(jsonb);
drop function public.progress_card_children(uuid, uuid);
drop function public.progress_cards_guard();
drop function public.progress_card_areas_ok(jsonb);
drop function public.progress_card_groups(uuid);
drop function public.progress_card_classes(uuid);

delete from public.school_settings where key = 'progress_card_up_to';

-- As 20261224040000 left it.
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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, and by 20261224040000 with bus_phone.';

delete from public.school_modules where module_key = 'progress_card';
delete from public.rahat_modules where key = 'progress_card';
