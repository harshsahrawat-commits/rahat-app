-- Reverse of migration 20261110150000_requests.sql: requests between people
-- go, with their tables, their functions and the two settings.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Every request, message and standing answer is
-- deleted with its table, and a school's choice of the two settings with its
-- rows: they come back only from the daily backup. The ledger keeps its
-- request lines, which name requests that no longer exist. No deployed screen
-- uses requests when this pull request merges, so this can run before or
-- after any deploy; revert any later code that calls these functions first.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function if exists public.requests_upkeep();
drop function if exists public.claim_request(uuid);
drop function if exists public.withdraw_request(uuid);
drop function if exists public.mark_request_done(uuid);
drop function if exists public.decline_request(uuid, text, text);
drop function if exists public.accept_request(uuid);
drop function if exists public.reply_to_request(uuid, uuid, text, text, boolean);
drop function if exists public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean);

drop table if exists public.request_standing_answers;
drop table if exists public.request_messages;
drop table if exists public.request_recipients;
drop table if exists public.requests;

drop function if exists public.request_writer_name(uuid, text, uuid);
drop function if exists public.request_side_of_me(uuid);
drop function if exists public.requests_i_see();
drop function if exists public.request_people(uuid, text, uuid);
drop function if exists public.request_family_on_rahat(uuid, uuid);
drop function if exists public.request_child_staff(uuid, uuid);
drop function if exists public.request_office_today(uuid);
drop function if exists public.request_staff_today(uuid);
drop function if exists public.request_via_label(uuid, text, uuid, uuid);
drop function if exists public.request_messages_guard();
drop function if exists public.request_recipients_guard();
drop function if exists public.requests_guard();

-- The two settings: their rows first, since the check on school_settings is
-- not run again on rows already stored, then the check as 20261104120000
-- left it.
delete from public.school_settings where key in ('parents_may_message', 'standing_answer_hours');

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
    else false
  end;
$$;

comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours.';

reset lock_timeout;
