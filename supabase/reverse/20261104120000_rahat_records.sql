-- Reverse of migration 20261104120000_rahat_records.sql: takes Rahat's
-- records (chats, messages, runs, steps, cards, scheduled tasks, skills and
-- their versions) out again, and narrows school_setting_is_valid() back to
-- the three settings before it, leaving the schema as the migrations before
-- it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every chat with Rahat and its messages, every run with its
-- cost, every step and its Undo, every card, scheduled task and skill, and
-- any quiet hours a school chose: the older validator refuses that setting,
-- so its rows are removed before the function is narrowed.
--
-- HOW TO USE IT, only if Rahat's records have to come out: deploy
-- application code that no longer uses them first; then copy this file to a
-- new timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- §11: the quiet-hours rows, then the validator as 20260922180000 left it.
delete from public.school_settings where key = 'quiet_hours';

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
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration.';

-- §10 and §9.
drop function public.rahat_records_upkeep();
drop function public.rahat_decide_school_skill(uuid, boolean);
drop function public.rahat_stop_skill(uuid);
drop function public.rahat_skill_use_version(uuid, integer);
drop function public.rahat_skill_new_version(uuid, text);
drop function public.rahat_skill_to_change(uuid);
drop function public.rahat_stop_task(uuid);
drop function public.rahat_decide_card(uuid, text, jsonb);

-- §1 to §8: the tables, each with its policies, indexes and guard trigger,
-- the referring ones first; then the guard functions.
drop table public.rahat_messages;
drop table public.rahat_steps;
alter table public.rahat_runs drop constraint rahat_runs_scheduled_task_id_school_id_fkey;
alter table public.rahat_runs drop constraint rahat_runs_skill_version_id_school_id_fkey;
drop table public.rahat_scheduled_tasks;
drop table public.rahat_skill_versions;
drop table public.rahat_skills;
drop table public.rahat_cards;
drop table public.rahat_runs;
drop table public.rahat_chats;

drop function public.rahat_skills_guard();
drop function public.rahat_steps_guard();
drop function public.rahat_cards_guard();
drop function public.rahat_runs_guard();
