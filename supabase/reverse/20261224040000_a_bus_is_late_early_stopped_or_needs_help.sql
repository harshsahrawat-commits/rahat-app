-- Reverse of 20261224040000_a_bus_is_late_early_stopped_or_needs_help.sql.
--
-- What it loses: every message about a bus that is late, early, stopped or
-- needs help, what was answered, whose families were told, which messages
-- were not saved because nothing was new, and each school's transport number.
-- Nothing else reads them. record_bus_taps() and the settings check go back to
-- what 20261224030000 left. Run it only while no app that calls these
-- functions is deployed.

set lock_timeout = '10s';

create or replace function public.record_bus_taps(p_school uuid, p_taps jsonb)
returns table (tap text, done boolean, answer text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tap jsonb;
  v_hint text;
begin
  if jsonb_typeof(p_taps) is distinct from 'array' or jsonb_array_length(p_taps) > 500 then
    raise exception 'a list of at most 500 taps' using errcode = 'check_violation', hint = 'bus_tap_unreadable';
  end if;
  for v_tap in select t.value from jsonb_array_elements(p_taps) with ordinality as t(value, place) order by t.place loop
    tap := v_tap ->> 'id';
    begin
      answer := public.bus_tap(p_school, v_tap);
    exception when integrity_constraint_violation or insufficient_privilege or data_exception then
      get stacked diagnostics v_hint = pg_exception_hint;
      answer := case when v_hint like 'bus\_%' then v_hint else 'bus_tap_unreadable' end;
    end;
    done := answer not like 'bus\_%';
    -- Kept here and not in bus_tap(), whose refusal takes back what it wrote.
    -- A tap that cannot be read, or that is not theirs to make, leaves nothing;
    -- nor does one that another phone's Start or "Bus has left" can put right.
    if answer not in ('bus_tap_unreadable', 'bus_tap_day', 'bus_tap_not_yours', 'bus_tap_not_started', 'bus_tap_not_left', 'saved') then
      update public.bus_journeys j
         set answered = j.answered || jsonb_build_object(((v_tap ->> 'id')::uuid)::text, answer)
       where j.school_id = p_school and j.route_id = (v_tap ->> 'route')::uuid and j.trip = v_tap ->> 'trip' and j.on_day = (v_tap ->> 'day')::date
         and not j.answered ? ((v_tap ->> 'id')::uuid)::text
         and not exists (select 1 from public.bus_marks m where m.id = (v_tap ->> 'id')::uuid);
    end if;
    return next;
  end loop;
end;
$$;
revoke execute on function public.record_bus_taps(uuid, jsonb) from public, anon, service_role;
grant execute on function public.record_bus_taps(uuid, jsonb) to authenticated;
comment on function public.record_bus_taps(uuid, jsonb) is
  'Saves the marshal''s taps on today''s or yesterday''s journeys (docs/transport.md, "The boarding record"): by the bus''s marshal of that day or whoever keeps transport, each tap on its own, the same tap once. Answers each tap''s id, whether it is dealt with, and saved, already, not_needed or the hint of its refusal; 20261224030000.';

drop function if exists public.bus_phone(uuid);
drop function if exists public.child_bus_crew(uuid, uuid);
drop function if exists public.bus_messages_to_family(uuid);
drop function if exists public.bus_messages_to_school(uuid, date);
drop function if exists public.my_bus_messages(uuid);
drop function if exists public.bus_mine_today(uuid);
drop function if exists public.answer_bus_message(uuid, text);
drop function if exists public.bus_message_answers(uuid);
drop function if exists public.bus_say(uuid, jsonb);
drop table if exists public.bus_messages_not_saved;
drop table if exists public.bus_message_children;
drop table if exists public.bus_messages;

delete from public.school_settings where key = 'bus_phone';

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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, and by 20261224030000 with bus_handover_class.';
