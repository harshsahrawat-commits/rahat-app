-- Reverse of migration 20261222010000_fee_plan_and_what_each_child_owes.sql:
-- the school's fee plan and what each child owes (fees, part 1) come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's fee plan, its children's bus choices and
-- concessions, and the fees module with every school's switch for it.
--
-- HOW TO USE IT: deploy application code that no longer reads fees first;
-- then copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

drop function public.fee_school_months(uuid, uuid);
drop function public.fee_child_months(uuid, uuid, uuid);
drop function public.fee_months_of(uuid, uuid, uuid);
drop table public.fee_child_concessions;
drop table public.fee_child_choices;
drop table public.fee_concession_heads;
drop table public.fee_concessions;
drop table public.fee_rates;
drop table public.fee_heads;
drop table public.fee_plans;
drop function public.fee_child_choices_guard();
drop function public.fee_child_concessions_guard();
drop function public.fee_rates_choice_in_use();
drop function public.fee_choice_priced(uuid, text, uuid, date, date);
drop function public.fee_heads_guard();
drop function public.fee_rates_guard();
drop function public.fee_concession_heads_guard();
drop function public.fee_child_readable(uuid, uuid);
drop function public.fees_class_teacher_today(uuid, uuid);
alter table public.staff_abilities drop constraint staff_abilities_fees_whole_school;
alter table public.staff_kinds drop constraint staff_kinds_fees_whole_school;
drop function public.schools_i_keep_fees();
drop function public.fees_on(uuid);
delete from public.school_modules where module_key = 'fees';
delete from public.rahat_modules where key = 'fees';
