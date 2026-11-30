-- Reverse of migration 20261130120000_notice_period.sql: Rahat no longer
-- holds a member of staff's notice or a family's notice that their child is
-- leaving, and a school's settings no longer include the notice period, as
-- 20261128100000 left them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every row of staff_leaving_notices and child_leaving_notices
-- (who gave notice, of which day, and how it was settled), and every school's
-- staff_notice_days, family_notice_days and leaver_access_days settings; the
-- events ledger keeps each notice's giving, taking back and settling. A last
-- day the admin saved, and a leaving the office recorded, stay as they are.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop trigger child_leaving_notice_settles on public.student_admissions;
drop function public.child_leaving_notice_settles();
drop function public.parent_child_leaving_notices(uuid);
drop function public.take_back_child_leaving(uuid);
drop function public.tell_school_child_leaving(uuid, uuid, date, text, text, uuid);
drop function public.child_leaving_teller(uuid, uuid);
drop table public.child_leaving_notices;
drop function public.schools_i_read_leaving_children();

drop trigger staff_leaving_notice_settles on public.staff;
drop function public.staff_leaving_notice_settles();
drop function public.take_back_leaving_notice(uuid);
drop function public.give_leaving_notice(uuid, date, text, uuid);
drop table public.staff_leaving_notices;

-- The settings go before the rule that allowed them, so no stored row is left
-- that the rule would refuse.
delete from public.school_settings where key in ('staff_notice_days', 'family_notice_days', 'leaver_access_days');

-- 20261128100000's settings, as they were.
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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, and by 20261128100000 with late_work_step_days.';

reset lock_timeout;
