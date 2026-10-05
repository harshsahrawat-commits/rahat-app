-- The office's decisions on an application: under review, the waiting list,
-- a seat offered, declined, withdrawn, reopened; and the test result for
-- Classes IX and XI. Each one kept in the application's history.
--
-- WHY THIS EXISTS. Step 7 of the paperless admissions plan
-- (docs/admissions.md): an application's own page. Until now nobody could
-- change an application (migration 20261005160000 grants staff select only).
-- The owner decided on 5 October 2026 that the office gives the final yes:
-- whoever holds "admit children" (pupils.admit) decides, and the school's
-- admin sees applications without changing them.
--
-- WHAT IT DOES.
--   admission_applications.test_result  for Classes IX and XI only, where a
--     school may hold an admission test; free text, such as "62/100".
--   admission_application_steps  the history of an application: each change
--     of status (from, to, the office's note, such as a reason for declining)
--     and each test result, with who and when. Read by the admin and
--     pupils.admit holders; written only by the functions below; nothing is
--     changed or removed.
--   decide_admission_application(application, from, to, note)  moves an
--     application one step, only for a pupils.admit holder of its school,
--     only if it is still at "from" (so two people can't decide at once), and
--     only along the steps below. Records the step and
--     admission_application.status_changed in the ledger (ids only).
--   record_application_test_result(application, result)  sets or clears the
--     test result of a Class IX or XI application, for a pupils.admit holder.
--
-- THE STEPS. New (submitted) -> under review, waiting list, declined,
-- withdrawn. Under review -> waiting list, declined, withdrawn. Waiting list
-- -> under review, seat offered, declined, withdrawn. Seat offered ->
-- waiting list (the family didn't take it), withdrawn. Declined or withdrawn
-- -> under review (reopened). Accepting is step 8.
--
-- HINTS raised here: application_unknown, application_decide_not_allowed,
-- application_moved, application_step_invalid, application_no_test.
--
-- Safe for the app deployed before it: a new nullable column, a new table and
-- new functions.

set lock_timeout = '5s';

alter table public.admission_applications
  add column test_result text check (test_result is null or (char_length(test_result) between 1 and 200 and test_result = btrim(test_result)));
comment on column public.admission_applications.test_result is
  'The admission test result, for Classes IX and XI only (record_application_test_result). docs/admissions.md, step 7.';

create table public.admission_application_steps (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  application_id uuid not null,
  action text not null check (action in ('status', 'test_result')),
  from_status text check (from_status in ('submitted', 'under_review', 'waiting_list', 'offered', 'declined', 'withdrawn', 'accepted')),
  to_status text check (to_status in ('submitted', 'under_review', 'waiting_list', 'offered', 'declined', 'withdrawn', 'accepted')),
  -- The office's note with a status (a reason for declining), or the test result.
  note text check (note is null or (char_length(note) between 1 and 500 and note = btrim(note))),
  by_staff_id uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade,
  check ((action = 'status') = (from_status is not null and to_status is not null))
);
comment on table public.admission_application_steps is
  'An application''s history: each change of status and each test result, with who and when; written only by decide_admission_application and record_application_test_result. docs/admissions.md, step 7.';
create index admission_application_steps_application_idx on public.admission_application_steps (application_id, created_at);

alter table public.admission_application_steps enable row level security;
revoke all on public.admission_application_steps from anon, authenticated, service_role;
grant select on public.admission_application_steps to authenticated;
create policy admission_application_steps_read on public.admission_application_steps
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── deciding ───────────────────────────────────────────────────────────────

create or replace function public.decide_admission_application(
  p_application_id uuid,
  p_from text,
  p_to text,
  p_note text default null
) returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_status text;
  v_staff uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select a.school_id, a.status into v_school_id, v_status
  from public.admission_applications a
  where a.id = p_application_id
  for update;
  if not found then
    raise exception 'no such application' using errcode = 'no_data_found', hint = 'application_unknown';
  end if;
  if not public.has_ability(v_school_id, 'pupils.admit') then
    raise exception 'only staff who admit children decide on applications'
      using errcode = 'insufficient_privilege', hint = 'application_decide_not_allowed';
  end if;
  if v_status is distinct from p_from then
    raise exception 'the application has changed since it was read'
      using errcode = 'check_violation', hint = 'application_moved';
  end if;
  if (p_from, p_to) not in (
    ('submitted', 'under_review'), ('submitted', 'waiting_list'), ('submitted', 'declined'), ('submitted', 'withdrawn'),
    ('under_review', 'waiting_list'), ('under_review', 'declined'), ('under_review', 'withdrawn'),
    ('waiting_list', 'under_review'), ('waiting_list', 'offered'), ('waiting_list', 'declined'), ('waiting_list', 'withdrawn'),
    ('offered', 'waiting_list'), ('offered', 'withdrawn'),
    ('declined', 'under_review'), ('withdrawn', 'under_review')
  ) then
    raise exception 'an application does not move from % to %', p_from, p_to
      using errcode = 'check_violation', hint = 'application_step_invalid';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'the note is longer than 500 characters' using errcode = 'check_violation', hint = 'application_step_invalid';
  end if;

  v_staff := public.my_staff_id(v_school_id);
  update public.admission_applications set status = p_to, updated_at = now() where id = p_application_id;
  insert into public.admission_application_steps (school_id, application_id, action, from_status, to_status, note, by_staff_id)
  values (v_school_id, p_application_id, 'status', p_from, p_to, v_note, v_staff);
  -- Ids only: the note stays in the application's history, not the ledger.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school_id, v_staff, 'admission_application', p_application_id, 'admission_application.status_changed',
          jsonb_build_object('from', p_from, 'to', p_to));
  return p_to;
end;
$$;
revoke execute on function public.decide_admission_application(uuid, text, text, text) from public, anon;
grant execute on function public.decide_admission_application(uuid, text, text, text) to authenticated;
comment on function public.decide_admission_application(uuid, text, text, text) is
  'Moves an application one step (under review, waiting list, seat offered, declined, withdrawn, reopened) for a pupils.admit holder of its school, only from the status it was read at; records the step. docs/admissions.md, step 7.';

create or replace function public.record_application_test_result(p_application_id uuid, p_result text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_level smallint;
  v_staff uuid;
  v_result text := nullif(btrim(coalesce(p_result, '')), '');
begin
  select a.school_id, cl.standard_level into v_school_id, v_level
  from public.admission_applications a
  join public.class_levels cl on cl.id = a.class_level_id and cl.school_id = a.school_id
  where a.id = p_application_id
  for update of a;
  if not found then
    raise exception 'no such application' using errcode = 'no_data_found', hint = 'application_unknown';
  end if;
  if not public.has_ability(v_school_id, 'pupils.admit') then
    raise exception 'only staff who admit children record test results'
      using errcode = 'insufficient_privilege', hint = 'application_decide_not_allowed';
  end if;
  if v_level is null or v_level not in (9, 11) then
    raise exception 'only Classes IX and XI have an admission test' using errcode = 'check_violation', hint = 'application_no_test';
  end if;

  v_staff := public.my_staff_id(v_school_id);
  update public.admission_applications set test_result = v_result, updated_at = now() where id = p_application_id;
  insert into public.admission_application_steps (school_id, application_id, action, note, by_staff_id)
  values (v_school_id, p_application_id, 'test_result', v_result, v_staff);
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school_id, v_staff, 'admission_application', p_application_id, 'admission_application.test_recorded', '{}'::jsonb);
end;
$$;
revoke execute on function public.record_application_test_result(uuid, text) from public, anon;
grant execute on function public.record_application_test_result(uuid, text) to authenticated;
comment on function public.record_application_test_result(uuid, text) is
  'Sets or clears the admission test result of a Class IX or XI application, for a pupils.admit holder of its school; records it in the history. docs/admissions.md, step 7.';

reset lock_timeout;
