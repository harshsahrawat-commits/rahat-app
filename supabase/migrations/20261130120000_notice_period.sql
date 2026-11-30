-- The notice period: a member of staff gives notice of their last day in
-- Rahat and the admin confirms it, and a family tells the school their child
-- is leaving and the office records it (the leaving plan, docs/leaving-plan.md,
-- Part 1 and pull request L5; the owner's answers of 29 November 2026).
--
-- WHY THIS EXISTS. People leaving a school almost always tell it weeks ahead.
-- Until now nothing in Rahat held that: Mrs Gupta told the admin in the
-- corridor, and the admin had to remember to type her last day on her page;
-- Aarav's parents told the office at the gate, and someone had to remember to
-- press Record leaving. With this, Mrs Gupta gives notice on Monday 2 November
-- for a last day of Thursday 31 December, the admin sees it and confirms it,
-- and the confirmation is the admin's own Save of that last day. Aarav's
-- parents tell the school on Tuesday 10 November that his last day is
-- Tuesday 15 December, and the office's Record leaving is filled in from what
-- they said. The owner: a notice is never turned away, and a last day with
-- less notice than the school asks for is never refused (questions 4 and 7.1
-- question 4).
--
-- WHAT IT DOES.
--   §1 Three settings for each school (school_settings, lib/settings/registry.ts):
--      staff_notice_days, how many days' notice a member of staff gives
--      (0 to 180, 30 when unset); family_notice_days, how many days' notice a
--      family gives (0 to 60, 30 when unset: the office records a leaving at
--      most 60 days ahead, lib/admissions/leaving.ts); and leaver_access_days,
--      how many days after their last day a member of staff still signs in to
--      their own things (0 to 14, 2 when unset; the plan's Part 9, used from
--      pull request L10). None of them refuses anything: the screens say when
--      a last day comes with less notice than the school asks for.
--   §2 staff_leaving_notices: a member of staff's notice of their last day.
--      give_leaving_notice() and take_back_leaving_notice() are the only ways
--      in. The admin confirms by saving that last day on the person's page,
--      and any last day the admin saves settles the notice
--      (staff_leaving_notice_settles(), a trigger on staff).
--   §3 child_leaving_notices: a family telling the school their child is
--      leaving. tell_school_child_leaving() and take_back_child_leaving() are
--      the only ways in; parent_child_leaving_notices() is a parent's read.
--      The office's Record leaving settles it (child_leaving_notice_settles(),
--      a trigger on student_admissions).
--
-- THE RULES.
--   Staff: anyone on the school's staff today gives notice of a last day from
--     today on, never before they joined, one open notice at a time, and not
--     once their last day is already saved (the admin changes that). Only the
--     person takes it back, and only while it is open. However far ahead the
--     day, the notice is kept.
--   Families: a parent linked to the child (the confirmation gate,
--     is_guardian_of()) tells the school of a last day from today on, with a
--     reason (as Record leaving needs one) and, if they like, the new school,
--     while the child is admitted; one open notice for a child at a time.
--     Either parent takes it back while it is open. A day more than 60 days
--     ahead is kept: the office records it once it is within 60 days.
--   Nothing is deleted. A settled or taken-back notice stays as it was.
--
-- WHO SEES WHAT. A member of staff reads their own notices; the admin and
-- the principal read every member of staff's. Whoever records a child
-- leaving (pupils.admit: the office, and the admin), the admin and the
-- principal read every family's notice; the child's parents read their own
-- child's through parent_child_leaving_notices().

-- ─── §1 the settings ────────────────────────────────────────────────────────
-- As 20261128100000 left it, with the three settings of the notice period.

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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, and by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days.';

-- ─── §2 a member of staff's notice ──────────────────────────────────────────

create table public.staff_leaving_notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- The last day they named.
  last_day date not null,
  -- A few words for the admin, if they like.
  note text,
  given_at timestamptz not null default now(),
  -- They took it back before the admin confirmed it.
  taken_back_at timestamptz,
  -- The admin saved a last day for them, confirming this one or another:
  -- when, who, and the day saved.
  settled_at timestamptz,
  settled_by_staff_id uuid,
  settled_last_day date,
  -- The form's own id for one press: a second press finds this row.
  request_key uuid not null,
  unique (id, school_id),
  unique (school_id, request_key),
  -- A person added by mistake and removed takes their notice with them; a
  -- person with records stays (staff removal refuses them).
  foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete cascade,
  foreign key (settled_by_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (settled_by_staff_id),
  constraint staff_leaving_notices_day_check check (
    last_day >= (given_at at time zone 'Asia/Kolkata')::date
  ),
  constraint staff_leaving_notices_note_check check (
    note is null or (note = btrim(note) and char_length(note) between 1 and 500)
  ),
  constraint staff_leaving_notices_settled_check check (
    (settled_at is null) = (settled_last_day is null)
    and (settled_at is null or taken_back_at is null)
    and (settled_at is not null or settled_by_staff_id is null)
  )
);
comment on table public.staff_leaving_notices is
  'A member of staff''s notice of their last day (docs/leaving-plan.md, Part 1; the owner, 29 November 2026). Given and taken back only through give_leaving_notice() and take_back_leaving_notice(); settled when the admin saves a last day for the person (staff_leaving_notice_settles()). Read by the person, the admin and the principal. Nothing is deleted.';
alter table public.staff_leaving_notices enable row level security;
-- One open notice for a person at a time.
create unique index staff_leaving_notices_one_open on public.staff_leaving_notices (staff_id)
  where taken_back_at is null and settled_at is null;
create index staff_leaving_notices_school_idx on public.staff_leaving_notices (school_id, given_at);
create index staff_leaving_notices_settled_by_idx on public.staff_leaving_notices (settled_by_staff_id, school_id);

revoke all on public.staff_leaving_notices from anon, authenticated, service_role;
grant select on public.staff_leaving_notices to authenticated;
create policy staff_leaving_notices_read on public.staff_leaving_notices for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );

-- Gives notice of the signed-in person's last day at the school. A second
-- press with the same key returns the same notice.
create or replace function public.give_leaving_notice(
  p_school uuid,
  p_last_day date,
  p_note text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_note text := nullif(btrim(p_note), '');
  v_staff record;
  v_left date;
  v_id uuid;
begin
  select st.id, st.joined_on into v_staff
  from public.staff st
  where st.id = public.my_staff_id(p_school) and st.school_id = p_school;
  if not found then
    raise exception 'only someone on the school''s staff gives notice'
      using errcode = 'insufficient_privilege', hint = 'leaving_notice_not_staff';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'leaving_notice_key';
  end if;
  select n.id into v_id from public.staff_leaving_notices n
  where n.school_id = p_school and n.request_key = p_key and n.staff_id = v_staff.id;
  if found then
    return v_id;
  end if;

  if p_last_day is null or p_last_day < v_today
     or (v_staff.joined_on is not null and p_last_day < v_staff.joined_on) then
    raise exception 'a last day from today on, and not before the day they joined'
      using errcode = 'check_violation', hint = 'leaving_notice_day';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'a note is at most 500 characters'
      using errcode = 'check_violation', hint = 'leaving_notice_note';
  end if;

  -- Two presses at once wait for each other; a second press that waited
  -- finds the first one's row. The admin's Save of a last day waits too, so
  -- a day saved first is read here, and a notice given first is settled by it.
  select st.left_on into v_left from public.staff st where st.id = v_staff.id for no key update;
  select n.id into v_id from public.staff_leaving_notices n
  where n.school_id = p_school and n.request_key = p_key and n.staff_id = v_staff.id;
  if found then
    return v_id;
  end if;
  if v_left is not null then
    raise exception 'their last day is already saved; the admin changes it'
      using errcode = 'check_violation', hint = 'leaving_notice_day_saved';
  end if;
  if exists (
    select 1 from public.staff_leaving_notices n
    where n.staff_id = v_staff.id and n.taken_back_at is null and n.settled_at is null
  ) then
    raise exception 'their notice is already with the admin'
      using errcode = 'check_violation', hint = 'leaving_notice_open';
  end if;

  insert into public.staff_leaving_notices (school_id, staff_id, last_day, note, request_key)
  values (p_school, v_staff.id, p_last_day, v_note, p_key)
  returning id into v_id;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, v_staff.id, 'staff_leaving_notice', v_id, 'staff_leaving_notice.given',
          jsonb_build_object('staff_id', v_staff.id, 'last_day', p_last_day));
  return v_id;
end;
$$;
revoke execute on function public.give_leaving_notice(uuid, date, text, uuid) from public, anon;
grant execute on function public.give_leaving_notice(uuid, date, text, uuid) to authenticated;
comment on function public.give_leaving_notice(uuid, date, text, uuid) is
  'Gives notice of the signed-in member of staff''s last day: from today on, not before they joined, one open notice at a time, and not once their last day is saved. However far ahead, it is kept (the owner, 29 November 2026: a notice is never turned away). A second press with the same key returns the same notice; recorded in the ledger.';

-- Takes back the signed-in person's own notice, while the admin has not
-- saved a last day for them.
create or replace function public.take_back_leaving_notice(p_notice uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n record;
begin
  -- The lock waits for the admin's Save of a last day if one is under way,
  -- so a notice it settled is seen as settled.
  select n.id, n.school_id, n.staff_id, n.taken_back_at, n.settled_at into v_n
  from public.staff_leaving_notices n
  where n.id = p_notice and n.staff_id = public.my_staff_id(n.school_id)
  for update;
  if not found then
    raise exception 'only the person who gave a notice takes it back'
      using errcode = 'insufficient_privilege', hint = 'leaving_notice_not_yours';
  end if;
  if v_n.taken_back_at is not null then
    return;
  end if;
  if v_n.settled_at is not null then
    raise exception 'the admin has saved the last day; the admin changes it'
      using errcode = 'check_violation', hint = 'leaving_notice_settled';
  end if;
  update public.staff_leaving_notices set taken_back_at = now() where id = v_n.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_n.school_id, v_n.staff_id, 'staff_leaving_notice', v_n.id, 'staff_leaving_notice.taken_back',
          jsonb_build_object('staff_id', v_n.staff_id));
end;
$$;
revoke execute on function public.take_back_leaving_notice(uuid) from public, anon;
grant execute on function public.take_back_leaving_notice(uuid) to authenticated;
comment on function public.take_back_leaving_notice(uuid) is
  'Takes back the signed-in member of staff''s own notice while it is open; once the admin has saved a last day, the admin changes it. Taking back twice does nothing more. Recorded in the ledger.';

-- The admin's Save of a last day settles the person's open notice: the day
-- they named, or another the admin chose. Whoever saved it is kept.
create or replace function public.staff_leaving_notice_settles() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid;
  v_id uuid;
begin
  select st.id into v_by from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  update public.staff_leaving_notices n
     set settled_at = now(), settled_by_staff_id = v_by, settled_last_day = new.left_on
   where n.staff_id = new.id and n.school_id = new.school_id
     and n.taken_back_at is null and n.settled_at is null
  returning n.id into v_id;
  if v_id is not null then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (new.school_id, v_by, 'staff_leaving_notice', v_id, 'staff_leaving_notice.settled',
            jsonb_build_object('staff_id', new.id, 'last_day', new.left_on));
  end if;
  return null;
end;
$$;
revoke execute on function public.staff_leaving_notice_settles() from public, anon, authenticated, service_role;
create trigger staff_leaving_notice_settles
  after update of left_on on public.staff
  for each row
  when (new.left_on is not null and new.left_on is distinct from old.left_on)
  execute function public.staff_leaving_notice_settles();

-- ─── §3 a family's notice ───────────────────────────────────────────────────

create table public.child_leaving_notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The last day they named, and why, as Record leaving keeps it
  -- (student_admissions.leaving_reason, at most 200 characters).
  last_day date not null,
  reason text not null,
  -- The school the child goes to, if they said.
  new_school text,
  -- Who told it: their guardian row and their name as it stood that day, so
  -- the line "told by Sunita Mehta" outlives a changed name or a removed row.
  told_by_guardian_id uuid,
  told_by_name text not null,
  told_at timestamptz not null default now(),
  -- Taken back by either parent while it was open.
  taken_back_at timestamptz,
  taken_back_by_guardian_id uuid,
  -- The office recorded the child's leaving: when, who, and the day recorded.
  settled_at timestamptz,
  settled_by_staff_id uuid,
  settled_last_day date,
  -- The form's own id for one press: a second press finds this row.
  request_key uuid not null,
  unique (id, school_id),
  unique (school_id, request_key),
  -- A child is never deleted once anything holds their records (#146).
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (told_by_guardian_id, school_id)
    references public.guardians (id, school_id) on delete set null (told_by_guardian_id),
  foreign key (taken_back_by_guardian_id, school_id)
    references public.guardians (id, school_id) on delete set null (taken_back_by_guardian_id),
  foreign key (settled_by_staff_id, school_id)
    references public.staff (id, school_id) on delete set null (settled_by_staff_id),
  constraint child_leaving_notices_day_check check (
    last_day >= (told_at at time zone 'Asia/Kolkata')::date
  ),
  constraint child_leaving_notices_reason_check check (
    reason = btrim(reason) and char_length(reason) between 1 and 200
  ),
  constraint child_leaving_notices_new_school_check check (
    new_school is null or (new_school = btrim(new_school) and char_length(new_school) between 1 and 200)
  ),
  constraint child_leaving_notices_name_check check (
    told_by_name = btrim(told_by_name) and char_length(told_by_name) between 1 and 200
  ),
  constraint child_leaving_notices_settled_check check (
    (settled_at is null) = (settled_last_day is null)
    and (settled_at is null or taken_back_at is null)
    and (settled_at is not null or settled_by_staff_id is null)
    and (taken_back_at is not null or taken_back_by_guardian_id is null)
  )
);
comment on table public.child_leaving_notices is
  'A family telling the school their child is leaving (docs/leaving-plan.md, Part 1; the owner, 29 November 2026): the last day, the reason and, if they said, the new school. Told and taken back only through tell_school_child_leaving() and take_back_child_leaving(); settled when the office records the leaving (child_leaving_notice_settles()). Read by whoever records a child leaving (pupils.admit), the admin and the principal; a parent reads their own child''s through parent_child_leaving_notices(). Nothing is deleted.';
alter table public.child_leaving_notices enable row level security;
-- One open notice for a child at a time.
create unique index child_leaving_notices_one_open on public.child_leaving_notices (student_id)
  where taken_back_at is null and settled_at is null;
create index child_leaving_notices_school_idx on public.child_leaving_notices (school_id, last_day);
create index child_leaving_notices_told_by_idx on public.child_leaving_notices (told_by_guardian_id, school_id);
create index child_leaving_notices_taken_back_by_idx on public.child_leaving_notices (taken_back_by_guardian_id, school_id);
create index child_leaving_notices_settled_by_idx on public.child_leaving_notices (settled_by_staff_id, school_id);

-- The schools in which the signed-in person reads every family's notice:
-- whoever records a child leaving there (pupils.admit, by their own place or
-- as the admin), and the principal. A helper, so the table's rule asks once
-- for a request and not once for each row.
create or replace function public.schools_i_read_leaving_children() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id from public.my_staffing() me
  where public.has_ability(me.school_id, 'pupils.admit')
  union
  select public.schools_i_admin()
  union
  select public.schools_i_principal();
$$;
revoke execute on function public.schools_i_read_leaving_children() from public, anon;
grant execute on function public.schools_i_read_leaving_children() to authenticated;
comment on function public.schools_i_read_leaving_children() is
  'The schools in which the signed-in person reads every family''s notice that their child is leaving: whoever records a child leaving (pupils.admit), the admin and the principal (docs/leaving-plan.md, Part 1).';

revoke all on public.child_leaving_notices from anon, authenticated, service_role;
grant select on public.child_leaving_notices to authenticated;
create policy child_leaving_notices_staff_read on public.child_leaving_notices for select to authenticated
  using (school_id in (select public.schools_i_read_leaving_children()));

-- The signed-in parent's guardian row for a child, and their name: the
-- confirmation gate, as child_leave_teller() reads it. Called only by the two
-- functions below.
create or replace function public.child_leaving_teller(s uuid, p_student uuid)
returns table (guardian_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select g.id, coalesce(nullif(btrim(left(btrim(g.full_name), 200)), ''), 'A parent')
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where g.user_id = (select auth.uid())
    and sg.school_id = s and sg.student_id = p_student
    and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  order by g.created_at, g.id
  limit 1;
$$;
revoke execute on function public.child_leaving_teller(uuid, uuid) from public, anon, authenticated, service_role;

-- Tells the school a child is leaving. A second press with the same key
-- returns the same notice.
create or replace function public.tell_school_child_leaving(
  p_school uuid,
  p_student uuid,
  p_last_day date,
  p_reason text,
  p_new_school text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
  v_new_school text := nullif(btrim(regexp_replace(coalesce(p_new_school, ''), '\s+', ' ', 'g')), '');
  v_who record;
  v_id uuid;
  v_of uuid;
begin
  select t.* into v_who from public.child_leaving_teller(p_school, p_student) t;
  if not found then
    raise exception 'only the child''s parents tell the school the child is leaving'
      using errcode = 'insufficient_privilege', hint = 'child_leaving_not_yours';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'child_leaving_key';
  end if;
  select n.id, n.student_id into v_id, v_of from public.child_leaving_notices n
  where n.school_id = p_school and n.request_key = p_key;
  if found then
    if v_of <> p_student then
      raise exception 'that key belongs to another child''s notice'
        using errcode = 'check_violation', hint = 'child_leaving_key';
    end if;
    return v_id;
  end if;

  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'a reason, in at most 200 characters'
      using errcode = 'check_violation', hint = 'child_leaving_reason';
  end if;
  if v_new_school is not null and char_length(v_new_school) > 200 then
    raise exception 'the new school''s name is at most 200 characters'
      using errcode = 'check_violation', hint = 'child_leaving_new_school';
  end if;
  -- The child is admitted today, and the day is not before the admission
  -- began. However far ahead, it is kept.
  if p_last_day is null or p_last_day < v_today or not exists (
    select 1 from public.student_admissions a
    join public.students stu on stu.id = a.student_id and stu.school_id = a.school_id
    where a.student_id = p_student and a.school_id = p_school
      and stu.archived_at is null and a.entered_in_error_at is null
      and a.left_on is null and a.admitted_on <= p_last_day
  ) then
    raise exception 'a last day from today on, for a child admitted at the school'
      using errcode = 'check_violation', hint = 'child_leaving_day';
  end if;

  -- Two tellings at once for one child wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.students stu where stu.id = p_student for no key update;
  select n.id into v_id from public.child_leaving_notices n
  where n.school_id = p_school and n.request_key = p_key and n.student_id = p_student;
  if found then
    return v_id;
  end if;
  -- The office's Record leaving waits for this, and this for it: a leaving
  -- recorded first is seen here, and a notice told first is settled by it.
  perform 1 from public.student_admissions a
  where a.student_id = p_student and a.school_id = p_school
    and a.entered_in_error_at is null and a.left_on is null and a.admitted_on <= p_last_day
  for no key update;
  if not found then
    raise exception 'a last day from today on, for a child admitted at the school'
      using errcode = 'check_violation', hint = 'child_leaving_day';
  end if;
  if exists (
    select 1 from public.child_leaving_notices n
    where n.student_id = p_student and n.taken_back_at is null and n.settled_at is null
  ) then
    raise exception 'the school already holds the family''s notice for this child'
      using errcode = 'check_violation', hint = 'child_leaving_open';
  end if;

  insert into public.child_leaving_notices
    (school_id, student_id, last_day, reason, new_school, told_by_guardian_id, told_by_name, request_key)
  values
    (p_school, p_student, p_last_day, v_reason, v_new_school, v_who.guardian_id, v_who.name, p_key)
  returning id into v_id;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, null, 'child_leaving_notice', v_id, 'child_leaving_notice.told',
          jsonb_build_object('student_id', p_student, 'guardian_id', v_who.guardian_id, 'last_day', p_last_day));
  return v_id;
end;
$$;
revoke execute on function public.tell_school_child_leaving(uuid, uuid, date, text, text, uuid) from public, anon;
grant execute on function public.tell_school_child_leaving(uuid, uuid, date, text, text, uuid) to authenticated;
comment on function public.tell_school_child_leaving(uuid, uuid, date, text, text, uuid) is
  'Tells the school a child is leaving: a parent of the child (the confirmation gate), for a child admitted today, a last day from today on, with a reason and, if they like, the new school; one open notice for a child at a time. However far ahead, it is kept: the office records it once it is within 60 days (the owner, 29 November 2026). A second press with the same key returns the same notice; recorded in the ledger.';

-- Takes back a family's notice, by either parent, while the office has not
-- recorded the leaving.
create or replace function public.take_back_child_leaving(p_notice uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n record;
  v_guardian uuid;
begin
  select n.id, n.school_id, n.student_id, n.taken_back_at, n.settled_at into v_n
  from public.child_leaving_notices n where n.id = p_notice;
  if found then
    select t.guardian_id into v_guardian from public.child_leaving_teller(v_n.school_id, v_n.student_id) t;
  end if;
  if v_guardian is null then
    raise exception 'only the child''s parents take back their notice'
      using errcode = 'insufficient_privilege', hint = 'child_leaving_not_yours';
  end if;
  -- The lock waits for the office's Record leaving if one is under way, so a
  -- notice it settled is seen as settled.
  select n.id, n.school_id, n.student_id, n.taken_back_at, n.settled_at into v_n
  from public.child_leaving_notices n where n.id = p_notice for update;
  if v_n.taken_back_at is not null then
    return;
  end if;
  if v_n.settled_at is not null then
    raise exception 'the school has recorded the leaving; the office changes it'
      using errcode = 'check_violation', hint = 'child_leaving_settled';
  end if;
  update public.child_leaving_notices
     set taken_back_at = now(), taken_back_by_guardian_id = v_guardian
   where id = v_n.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_n.school_id, null, 'child_leaving_notice', v_n.id, 'child_leaving_notice.taken_back',
          jsonb_build_object('student_id', v_n.student_id, 'guardian_id', v_guardian));
end;
$$;
revoke execute on function public.take_back_child_leaving(uuid) from public, anon;
grant execute on function public.take_back_child_leaving(uuid) to authenticated;
comment on function public.take_back_child_leaving(uuid) is
  'Takes back a family''s notice that their child is leaving, by either parent, while the office has not recorded the leaving. Taking back twice does nothing more. Recorded in the ledger.';

-- A parent's read of their own child's notices, newest first.
create or replace function public.parent_child_leaving_notices(stu uuid)
returns table (
  id uuid,
  last_day date,
  reason text,
  new_school text,
  told_by_name text,
  told_at timestamptz,
  taken_back_at timestamptz,
  settled_at timestamptz,
  settled_last_day date
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.last_day, n.reason, n.new_school, n.told_by_name, n.told_at,
         n.taken_back_at, n.settled_at, n.settled_last_day
  from public.child_leaving_notices n
  where n.student_id = stu and public.is_guardian_of(n.school_id, stu)
  order by n.told_at desc, n.id;
$$;
revoke execute on function public.parent_child_leaving_notices(uuid) from public, anon;
grant execute on function public.parent_child_leaving_notices(uuid) to authenticated;
comment on function public.parent_child_leaving_notices(uuid) is
  'A parent''s read of the notices their family gave that this child is leaving, newest first; nothing for anyone else.';

-- The office's Record leaving settles the child's open notice: the day the
-- family named, or another the office recorded. Whoever recorded it is kept.
-- An admission entered in error is not a leaving, though it too sets
-- left_on (enter_admission_in_error(), 20261120200000): the notice stays
-- open, for the child's admission once it is entered again.
create or replace function public.child_leaving_notice_settles() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid;
  v_id uuid;
begin
  select st.id into v_by from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  update public.child_leaving_notices n
     set settled_at = now(), settled_by_staff_id = v_by, settled_last_day = new.left_on
   where n.student_id = new.student_id and n.school_id = new.school_id
     and n.taken_back_at is null and n.settled_at is null
  returning n.id into v_id;
  if v_id is not null then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (new.school_id, v_by, 'child_leaving_notice', v_id, 'child_leaving_notice.settled',
            jsonb_build_object('student_id', new.student_id, 'last_day', new.left_on));
  end if;
  return null;
end;
$$;
revoke execute on function public.child_leaving_notice_settles() from public, anon, authenticated, service_role;
create trigger child_leaving_notice_settles
  after update of left_on on public.student_admissions
  for each row
  when (new.left_on is not null and old.left_on is null and new.entered_in_error_at is null)
  execute function public.child_leaving_notice_settles();
