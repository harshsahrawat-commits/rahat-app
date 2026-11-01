-- Habits (capability 4), its first migration: the record of which screens a
-- member of staff opens, the nightly habit summaries, the person's own
-- arrangement of their screens, and the no-names counts for the Rahat team.
--
-- WHY THIS EXISTS. A good staff room knows its people without being told: the
-- Class teacher of 8-B is at the register at 8:10, the office opens the
-- applications every morning in admission season. Rahat is to notice the same
-- things and put each person's usual work one tap away, quietly, saying why,
-- with "Put it back" beside it (docs/habits-plan.md, agreed with the owner on
-- 19 and 20 October 2026; the build plan, step 4; Harsh's answers of 31
-- October 2026). Nothing records which screens a person opens today, and
-- nothing keeps what a person arranged by hand. This migration holds every
-- table and every write the screens need; the nightly summary that fills
-- habit_summaries, the no-names counts and the 90-day deletion is the second
-- migration, with the pull request that uses it.
--
-- WHAT IS RECORDED, AND WHAT NEVER IS. Which screen (its address pattern
-- below the school, "/students/[studentId]", never the address itself), about
-- which Section, child, application, staff member, Class, teaching group,
-- test or notice (the id in the address), which screen it came from, and
-- when. Never keystrokes, the mouse, scrolling, time on a page, anything
-- typed, or anything about another school. Parents are outside habits
-- (decision 13): every table here is for current staff only.
--
-- WHO READS IT. The person alone, on their own page: not a colleague, not the
-- principal, not the admin (the same rule as the diary, the memory plan's
-- decision 3). The no-names counts are the Rahat team's only (decision 12):
-- nobody signed in reads them. A member of staff whose last day has passed
-- reads nothing here from the next day; the clock removes their rows on the
-- seventh day (the build plan, decision 8; the second migration), and an
-- admin who corrects a wrong leaving date brings them back untouched.
--
-- WHAT IT DOES.
--   §1 habit_visits: one row per screen opened, written by record_visit()
--      after the page is on screen. Kept 90 days (the nightly deletion is the
--      second migration's).
--   §2 habit_summaries: one row per person per night, kept, not overwritten,
--      as the person's habit history (decision 4). Written only by the
--      nightly summary.
--   §3 habit_arrangement: what the person arranged and what Rahat changed,
--      with its history. One row per pin, remembered choice, item taken out
--      of Recent, suggestion put back, habit forgotten, change Rahat made
--      (with its rule and evidence in words) and exit ("Stop changing my
--      screens", "Forget everything"). Ending a row keeps it, so the page
--      "How Rahat arranges your screens" can show the history.
--   §4 habit_counts: no names, by school, kind of account, month, weekday,
--      hour and screen; kept for good; the Rahat team's only.
--   §5 record_visit(): the recorder's one call.
--   §6 The person's own writes: pin_page(), unpin_page(), remember_choice(),
--      remove_from_recent(), put_it_back(), forget_habit(),
--      stop_changing_my_screens(), forget_everything(),
--      start_arranging_again().
--
-- HINTS raised here: habits_not_staff, habits_screen, habits_subject,
-- habits_key, habits_four_pins, habits_not_yours.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Four new tables and new functions;
-- nothing existing changes, and the deployed app uses none of them.
--
-- REVERSE: supabase/reverse/20261101090000_habits.sql.

set lock_timeout = '10s';

-- ─── §1 habit_visits: the screens a person opened ───────────────────────────

create table public.habit_visits (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- The address pattern below the school: "/" for the home page,
  -- "/students/[studentId]", "/admin/houses". Never an id, never the school.
  screen text not null,
  -- What the screen was about: the one id in its address, and its kind.
  subject_kind text,
  subject_id uuid,
  -- The screen the person came from, the same way; empty when Rahat cannot
  -- tell (the first page after signing in, a link from outside).
  from_screen text,
  visited_at timestamptz not null default now(),
  constraint habit_visits_screen_check check (
    char_length(screen) <= 160
    and screen ~ '^(/|(/([a-z][a-z0-9-]*|\[[a-zA-Z]+\]))+)$'
    and screen !~ '[0-9a-f]{8}-[0-9a-f]{4}-'
  ),
  constraint habit_visits_from_screen_check check (
    from_screen is null or (
      char_length(from_screen) <= 160
      and from_screen ~ '^(/|(/([a-z][a-z0-9-]*|\[[a-zA-Z]+\]))+)$'
      and from_screen !~ '[0-9a-f]{8}-[0-9a-f]{4}-'
    )
  ),
  constraint habit_visits_subject_check check ((subject_kind is null) = (subject_id is null)),
  constraint habit_visits_subject_kind_check check (
    subject_kind in ('section', 'child', 'application', 'staff', 'class', 'group', 'test', 'notice')
  )
);

comment on table public.habit_visits is
  'Capability 4''s record: one row per screen a member of staff opened, written by record_visit() after the page is on screen (so a page only prefetched records nothing). screen is the address pattern below the school, never an id; subject_kind and subject_id the one id in the address. Read only by the person, while they are current staff. Kept 90 days (docs/habits-plan.md, decision 4).';

alter table public.habit_visits enable row level security;
create index habit_visits_person_idx on public.habit_visits (user_id, school_id, visited_at desc);
create index habit_visits_school_idx on public.habit_visits (school_id, visited_at);

grant select on public.habit_visits to authenticated;

create policy habit_visits_own_read on public.habit_visits for select
  to authenticated
  using (user_id = (select auth.uid()) and public.is_school_staff(school_id));

-- ─── §2 habit_summaries: one per person per night, kept ─────────────────────

create table public.habit_summaries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- The night it describes, as a date in India.
  summarised_on date not null,
  -- The person's month: the school days (days on which they opened Rahat)
  -- in the window, at most 20, and the day their record starts.
  school_days integer not null default 0,
  first_seen_on date,
  -- The habits found, as an array of objects, each with its key (the same
  -- key forget_habit() takes), screen, subject_kind, subject_id, weekday
  -- (1 Monday to 7 Sunday, or empty for every day), hour, days (the school
  -- days it was seen on), of (the days it could have been) and since (the
  -- first night it held). The shape is lib/habits' to read.
  habits jsonb not null default '[]'::jsonb,
  -- The silent scoring per slot (decision 8): occasions, would-have-been-
  -- right and plain recency's score, as an object keyed by slot.
  scores jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint habit_summaries_night_key unique (user_id, school_id, summarised_on),
  constraint habit_summaries_days_check check (school_days between 0 and 20),
  constraint habit_summaries_habits_check check (jsonb_typeof(habits) = 'array'),
  constraint habit_summaries_scores_check check (jsonb_typeof(scores) = 'object')
);

comment on table public.habit_summaries is
  'Capability 4''s nightly summary: one row per member of staff per night, kept as their habit history (decision 4), so the seasonal shifts survive the 90-day deletion of visits. The slots read the latest. Written only by the nightly summary on Rahat''s clock; read only by the person while they are current staff; "Forget this" removes one habit from every row (forget_habit()).';

alter table public.habit_summaries enable row level security;
create index habit_summaries_school_idx on public.habit_summaries (school_id);

grant select on public.habit_summaries to authenticated;

create policy habit_summaries_own_read on public.habit_summaries for select
  to authenticated
  using (user_id = (select auth.uid()) and public.is_school_staff(school_id));

-- ─── §3 habit_arrangement: what the person arranged, and what Rahat did ─────

create table public.habit_arrangement (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- pin: a Quick link the person pinned (up to four).
  -- choice: the person's last choice in a picker or filter, by its control.
  -- recent_removed: an item taken out of Recent; it returns once the person
  --   opens it again (record_visit() ends the row).
  -- dismissed: a change put back or a suggestion refused; Rahat does not
  --   offer it again for four weeks (the nightly summary reads started_at).
  -- forgotten: a habit the person forgot with "Forget this".
  -- change: something Rahat put on the person's screens, with its rule and
  --   evidence in words (because).
  -- exit: "Stop changing my screens" (stop_changing) or "Forget everything"
  --   (forget_everything, which also stops the recording).
  kind text not null,
  -- What the row is about, within its kind: a pin's or a change's
  -- destination, a control's name, a "<kind>:<id>" item, a habit's key.
  key text not null,
  value jsonb not null default '{}'::jsonb,
  because text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by text,
  constraint habit_arrangement_kind_check check (
    kind in ('pin', 'choice', 'recent_removed', 'dismissed', 'forgotten', 'change', 'exit')
  ),
  constraint habit_arrangement_key_check check (char_length(key) between 1 and 300 and key !~ '\s'),
  constraint habit_arrangement_value_check check (jsonb_typeof(value) = 'object'),
  constraint habit_arrangement_because_check check (
    (kind = 'change') = (because is not null)
    and (because is null or char_length(because) between 1 and 300)
  ),
  constraint habit_arrangement_exit_check check (kind <> 'exit' or key in ('stop_changing', 'forget_everything')),
  constraint habit_arrangement_ended_check check (
    (ended_at is null) = (ended_by is null)
    and (ended_by is null or ended_by in ('person', 'rahat'))
    and (ended_at is null or ended_at >= started_at)
  )
);

comment on table public.habit_arrangement is
  'Capability 4''s arrangement and its history: each member of staff''s pins, remembered choices, items taken out of Recent, things put back, habits forgotten, every change Rahat made with its rule and evidence in words (because), and the two exits. A row in force has no ended_at; ending one keeps it, so "How Rahat arranges your screens" shows the history. Read only by the person while current staff; written only through the functions of the habits migration and, for changes, the nightly summary.';

alter table public.habit_arrangement enable row level security;
create unique index habit_arrangement_in_force_key
  on public.habit_arrangement (user_id, school_id, kind, key) where ended_at is null;
create index habit_arrangement_school_idx on public.habit_arrangement (school_id);

grant select on public.habit_arrangement to authenticated;

create policy habit_arrangement_own_read on public.habit_arrangement for select
  to authenticated
  using (user_id = (select auth.uid()) and public.is_school_staff(school_id));

-- ─── §4 habit_counts: no names, for the Rahat team ──────────────────────────

create table public.habit_counts (
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The kind of account (staff.role): admin, principal, teacher, office,
  -- counselor or custom. Never a person.
  account_kind text not null,
  -- The first day of the month, in India.
  month date not null,
  weekday smallint not null,
  hour smallint not null,
  screen text not null,
  visits integer not null default 0,
  primary key (school_id, account_kind, month, weekday, hour, screen),
  constraint habit_counts_kind_check check (char_length(account_kind) between 1 and 40),
  constraint habit_counts_month_check check (extract(day from month) = 1),
  constraint habit_counts_weekday_check check (weekday between 1 and 7),
  constraint habit_counts_hour_check check (hour between 0 and 23),
  constraint habit_counts_screen_check check (char_length(screen) between 1 and 160),
  constraint habit_counts_visits_check check (visits >= 0)
);

comment on table public.habit_counts is
  'Capability 4''s no-names counts (decision 12): visits by school, kind of account, month, weekday, hour and screen, kept for good, never naming a person. The Rahat team''s only: nobody signed in reads it, because in a small school a count by kind is a count by person. Written by the nightly summary.';

alter table public.habit_counts enable row level security;
revoke all on public.habit_counts from anon, authenticated, service_role;

-- ─── shared checks for the functions below ──────────────────────────────────

-- The signed-in person, current staff of the school; refused otherwise.
create or replace function public.habits_staff_check(s uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.is_school_staff(s) then
    raise exception 'only the school''s current staff have habits here'
      using errcode = 'insufficient_privilege', hint = 'habits_not_staff';
  end if;
  return (select auth.uid());
end;
$$;
revoke execute on function public.habits_staff_check(uuid) from public, anon;
comment on function public.habits_staff_check(uuid) is
  'The signed-in person''s id, if they are current staff of the school (is_school_staff); refused with the hint habits_not_staff otherwise. Called only by the habits functions.';

-- A screen's address pattern, as habit_visits keeps it.
create or replace function public.habits_screen_check(p_screen text) returns void
language plpgsql immutable security definer set search_path = '' as $$
begin
  if p_screen is null
     or char_length(p_screen) > 160
     or p_screen !~ '^(/|(/([a-z][a-z0-9-]*|\[[a-zA-Z]+\]))+)$'
     or p_screen ~ '[0-9a-f]{8}-[0-9a-f]{4}-' then
    raise exception 'a screen is its address pattern below the school, such as /students/[studentId]'
      using errcode = 'check_violation', hint = 'habits_screen';
  end if;
end;
$$;
revoke execute on function public.habits_screen_check(text) from public, anon;
comment on function public.habits_screen_check(text) is
  'Refuses anything that is not a screen''s address pattern below the school (hint habits_screen). Called only by the habits functions.';

-- What a screen is about must be a record of this school: a Section, child,
-- application, staff member, Class, teaching group, test or notice. Reach is
-- not checked here: the screen itself checked it before the page was shown,
-- and every slot checks it again when it draws (docs/habits-plan.md, "What
-- never changes").
create or replace function public.habits_subject_check(s uuid, p_kind text, p_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_found boolean;
begin
  if p_kind is null and p_id is null then
    return;
  end if;
  v_found := case p_kind
    when 'section' then exists (select 1 from public.sections x where x.id = p_id and x.school_id = s)
    when 'child' then exists (select 1 from public.students x where x.id = p_id and x.school_id = s)
    when 'application' then exists (select 1 from public.admission_applications x where x.id = p_id and x.school_id = s)
    when 'staff' then exists (select 1 from public.staff x where x.id = p_id and x.school_id = s)
    when 'class' then exists (select 1 from public.class_levels x where x.id = p_id and x.school_id = s)
    when 'group' then exists (select 1 from public.teaching_groups x where x.id = p_id and x.school_id = s)
    when 'test' then exists (select 1 from public.assessments x where x.id = p_id and x.school_id = s)
    when 'notice' then exists (select 1 from public.notices x where x.id = p_id and x.school_id = s)
    else false
  end;
  if p_id is null or not coalesce(v_found, false) then
    raise exception 'what a screen is about must be one record of this school'
      using errcode = 'check_violation', hint = 'habits_subject';
  end if;
end;
$$;
revoke execute on function public.habits_subject_check(uuid, text, uuid) from public, anon;
comment on function public.habits_subject_check(uuid, text, uuid) is
  'Refuses a subject that is not one record of the school of its kind (hint habits_subject); nothing is fine. Called only by the habits functions.';

-- A key for habit_arrangement: one to 300 characters, no spaces.
create or replace function public.habits_key_check(p_key text) returns void
language plpgsql immutable security definer set search_path = '' as $$
begin
  if p_key is null or char_length(p_key) not between 1 and 300 or p_key ~ '\s' then
    raise exception 'a key is one to 300 characters with no spaces'
      using errcode = 'check_violation', hint = 'habits_key';
  end if;
end;
$$;
revoke execute on function public.habits_key_check(text) from public, anon;
comment on function public.habits_key_check(text) is
  'Refuses an arrangement key that is empty, longer than 300 characters or holds a space (hint habits_key). Called only by the habits functions.';

-- ─── §5 record_visit(): the recorder's one call ─────────────────────────────

create or replace function public.record_visit(
  p_school_id uuid,
  p_screen text,
  p_subject_kind text default null,
  p_subject_id uuid default null,
  p_from_screen text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  perform public.habits_screen_check(p_screen);
  if p_from_screen is not null then
    perform public.habits_screen_check(p_from_screen);
  end if;
  perform public.habits_subject_check(p_school_id, p_subject_kind, p_subject_id);

  -- "Forget everything" keeps the switch: nothing is recorded again.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = v_me and a.school_id = p_school_id
       and a.kind = 'exit' and a.key = 'forget_everything' and a.ended_at is null
  ) then
    return false;
  end if;

  -- An item taken out of Recent returns once the person opens it again,
  -- even within the minute below, when no new visit is written.
  if p_subject_id is not null then
    update public.habit_arrangement a
       set ended_at = now(), ended_by = 'person'
     where a.user_id = v_me and a.school_id = p_school_id
       and a.kind = 'recent_removed' and a.key = p_subject_kind || ':' || p_subject_id::text
       and a.ended_at is null;
  end if;

  -- The same screen about the same thing within a minute is one visit: a
  -- reload, or the back button, is not a second opening.
  if exists (
    select 1 from public.habit_visits v
     where v.user_id = v_me and v.school_id = p_school_id
       and v.visited_at > now() - interval '1 minute'
       and v.screen = p_screen
       and v.subject_id is not distinct from p_subject_id
  ) then
    return false;
  end if;

  insert into public.habit_visits (school_id, user_id, screen, subject_kind, subject_id, from_screen)
  values (p_school_id, v_me, p_screen, p_subject_kind, p_subject_id, p_from_screen);
  return true;
end;
$$;
revoke execute on function public.record_visit(uuid, text, text, uuid, text) from public, anon;
grant execute on function public.record_visit(uuid, text, text, uuid, text) to authenticated;
comment on function public.record_visit(uuid, text, text, uuid, text) is
  'The recorder''s one call, made after a staff page is on screen: records that the signed-in member of staff opened this screen (its address pattern), about this record, from that screen. Returns false and records nothing after "Forget everything", or for the same screen about the same thing within a minute. Opening an item again brings it back into Recent. Refused for anyone who is not current staff of the school.';

-- ─── §6 the person's own writes ─────────────────────────────────────────────

-- "Pin this page": up to four Quick links. Pinning a page already pinned
-- answers its pin.
create or replace function public.pin_page(
  p_school_id uuid,
  p_screen text,
  p_subject_kind text default null,
  p_subject_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
  v_key text;
  v_id uuid;
begin
  perform public.habits_screen_check(p_screen);
  perform public.habits_subject_check(p_school_id, p_subject_kind, p_subject_id);
  v_key := p_screen || coalesce('|' || p_subject_kind || ':' || p_subject_id::text, '');

  -- One pin at a time, so the count of four holds.
  perform pg_advisory_xact_lock(hashtextextended('habits.pins:' || v_me::text || ':' || p_school_id::text, 0));

  select a.id into v_id from public.habit_arrangement a
   where a.user_id = v_me and a.school_id = p_school_id
     and a.kind = 'pin' and a.key = v_key and a.ended_at is null;
  if v_id is not null then
    return v_id;
  end if;

  if (select count(*) from public.habit_arrangement a
       where a.user_id = v_me and a.school_id = p_school_id
         and a.kind = 'pin' and a.ended_at is null) >= 4 then
    raise exception 'Quick links hold four pages; unpin one first'
      using errcode = 'check_violation', hint = 'habits_four_pins';
  end if;

  insert into public.habit_arrangement (school_id, user_id, kind, key, value)
  values (
    p_school_id, v_me, 'pin', v_key,
    jsonb_strip_nulls(jsonb_build_object('screen', p_screen, 'subject_kind', p_subject_kind, 'subject_id', p_subject_id))
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.pin_page(uuid, text, text, uuid) from public, anon;
grant execute on function public.pin_page(uuid, text, text, uuid) to authenticated;
comment on function public.pin_page(uuid, text, text, uuid) is
  '"Pin this page": the signed-in member of staff pins a screen (and the record it is about) to their Quick links, up to four (hint habits_four_pins). Pinning a page already pinned answers its pin. Returns the pin''s id.';

-- The rows the signed-in person may end: their own, in force, of a kind.
create or replace function public.habits_own_in_force(p_id uuid, p_kinds text[]) returns public.habit_arrangement
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.habit_arrangement%rowtype;
begin
  select a.* into v from public.habit_arrangement a
   where a.id = p_id and a.user_id = (select auth.uid())
     and a.kind = any (p_kinds) and a.ended_at is null;
  if v.id is null then
    raise exception 'this is not something on your screens now'
      using errcode = 'insufficient_privilege', hint = 'habits_not_yours';
  end if;
  perform public.habits_staff_check(v.school_id);
  return v;
end;
$$;
revoke execute on function public.habits_own_in_force(uuid, text[]) from public, anon;
comment on function public.habits_own_in_force(uuid, text[]) is
  'The signed-in member of staff''s own arrangement row in force, of one of the kinds; refused otherwise (hint habits_not_yours). Called only by the habits functions.';

-- Unpin a Quick link. The row is kept, ended, for the history.
create or replace function public.unpin_page(p_pin uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.habit_arrangement%rowtype := public.habits_own_in_force(p_pin, array['pin']);
begin
  update public.habit_arrangement a set ended_at = now(), ended_by = 'person' where a.id = v.id;
end;
$$;
revoke execute on function public.unpin_page(uuid) from public, anon;
grant execute on function public.unpin_page(uuid) to authenticated;
comment on function public.unpin_page(uuid) is
  'The signed-in member of staff unpins one of their Quick links. The pin is kept, ended, for the history.';

-- A picker or filter remembers the person's last choice: the control's
-- value, in place (a last choice keeps no history). An empty value resets
-- it, in one step.
create or replace function public.remember_choice(p_school_id uuid, p_control text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  perform public.habits_key_check(p_control);
  if p_value is null or p_value = 'null'::jsonb then
    update public.habit_arrangement a set ended_at = now(), ended_by = 'person'
     where a.user_id = v_me and a.school_id = p_school_id
       and a.kind = 'choice' and a.key = p_control and a.ended_at is null;
    return;
  end if;
  if octet_length(p_value::text) > 2000 then
    raise exception 'a remembered choice is a small value'
      using errcode = 'check_violation', hint = 'habits_key';
  end if;
  insert into public.habit_arrangement (school_id, user_id, kind, key, value)
  values (p_school_id, v_me, 'choice', p_control, jsonb_build_object('value', p_value))
  on conflict (user_id, school_id, kind, key) where ended_at is null
  do update set value = excluded.value, started_at = now();
end;
$$;
revoke execute on function public.remember_choice(uuid, text, jsonb) from public, anon;
grant execute on function public.remember_choice(uuid, text, jsonb) to authenticated;
comment on function public.remember_choice(uuid, text, jsonb) is
  'The signed-in member of staff''s last choice on a control (a picker or a filter, named by the screen, such as admissions.filters), kept as {"value": ...} in place; an empty value resets it.';

-- Take an item out of Recent. It returns once the person opens it again.
create or replace function public.remove_from_recent(p_school_id uuid, p_subject_kind text, p_subject_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  if p_subject_kind is null or p_subject_id is null then
    raise exception 'Recent holds records, each of one kind'
      using errcode = 'check_violation', hint = 'habits_subject';
  end if;
  perform public.habits_subject_check(p_school_id, p_subject_kind, p_subject_id);
  insert into public.habit_arrangement (school_id, user_id, kind, key)
  values (p_school_id, v_me, 'recent_removed', p_subject_kind || ':' || p_subject_id::text)
  on conflict (user_id, school_id, kind, key) where ended_at is null do nothing;
end;
$$;
revoke execute on function public.remove_from_recent(uuid, text, uuid) from public, anon;
grant execute on function public.remove_from_recent(uuid, text, uuid) to authenticated;
comment on function public.remove_from_recent(uuid, text, uuid) is
  'The signed-in member of staff takes a record out of their Recent list. It returns once they open it again (record_visit()).';

-- "Put it back" on something Rahat changed, or "Don't suggest this" on a
-- suggestion: the change ends, and the same change is not made again for
-- four weeks (the nightly summary reads the dismissed row's start).
create or replace function public.put_it_back(p_change uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.habit_arrangement%rowtype := public.habits_own_in_force(p_change, array['change']);
begin
  update public.habit_arrangement a set ended_at = now(), ended_by = 'person' where a.id = v.id;
  -- A second "Put it back" of the same change starts its four weeks again.
  update public.habit_arrangement a set ended_at = now(), ended_by = 'rahat'
   where a.user_id = v.user_id and a.school_id = v.school_id
     and a.kind = 'dismissed' and a.key = v.key and a.ended_at is null;
  insert into public.habit_arrangement (school_id, user_id, kind, key, value)
  values (v.school_id, v.user_id, 'dismissed', v.key, jsonb_build_object('change', v.id, 'slot', v.value -> 'slot'));
end;
$$;
revoke execute on function public.put_it_back(uuid) from public, anon;
grant execute on function public.put_it_back(uuid) to authenticated;
comment on function public.put_it_back(uuid) is
  '"Put it back" (or "Don''t suggest this"): the signed-in member of staff ends one change Rahat made to their screens. The change is kept, ended, and a dismissed row with its key keeps it away for four weeks.';

-- "Forget this": a habit goes from every kept summary, every change resting
-- on it ends, and the next night ignores the earlier visits for that habit
-- alone (the forgotten row's start). The visits stay, for Recent and for any
-- other habit they support.
create or replace function public.forget_habit(p_school_id uuid, p_habit_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  perform public.habits_key_check(p_habit_key);
  update public.habit_summaries h
     set habits = (
       select coalesce(jsonb_agg(e order by o), '[]'::jsonb)
         from jsonb_array_elements(h.habits) with ordinality as t(e, o)
        where e ->> 'key' is distinct from p_habit_key
     )
   where h.user_id = v_me and h.school_id = p_school_id
     and h.habits @> jsonb_build_array(jsonb_build_object('key', p_habit_key));
  update public.habit_arrangement a set ended_at = now(), ended_by = 'person'
   where a.user_id = v_me and a.school_id = p_school_id
     and a.kind = 'change' and a.value ->> 'habit' = p_habit_key and a.ended_at is null;
  update public.habit_arrangement a set ended_at = now(), ended_by = 'rahat'
   where a.user_id = v_me and a.school_id = p_school_id
     and a.kind = 'forgotten' and a.key = p_habit_key and a.ended_at is null;
  insert into public.habit_arrangement (school_id, user_id, kind, key)
  values (p_school_id, v_me, 'forgotten', p_habit_key);
end;
$$;
revoke execute on function public.forget_habit(uuid, text) from public, anon;
grant execute on function public.forget_habit(uuid, text) to authenticated;
comment on function public.forget_habit(uuid, text) is
  '"Forget this": the signed-in member of staff removes one habit (by its key) from every kept summary and ends every change resting on it; a forgotten row records when, so the next night ignores the earlier visits for that habit alone.';

-- "Stop changing my screens": everything Rahat changed is put back, and
-- nothing changes again until the person starts it again. What was noticed
-- is kept.
create or replace function public.stop_changing_my_screens(p_school_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  update public.habit_arrangement a set ended_at = now(), ended_by = 'person'
   where a.user_id = v_me and a.school_id = p_school_id
     and a.kind = 'change' and a.ended_at is null;
  insert into public.habit_arrangement (school_id, user_id, kind, key)
  values (p_school_id, v_me, 'exit', 'stop_changing')
  on conflict (user_id, school_id, kind, key) where ended_at is null do nothing;
end;
$$;
revoke execute on function public.stop_changing_my_screens(uuid) from public, anon;
grant execute on function public.stop_changing_my_screens(uuid) to authenticated;
comment on function public.stop_changing_my_screens(uuid) is
  '"Stop changing my screens": the signed-in member of staff puts back everything Rahat changed and stops further changes. The record and the summaries are kept.';

-- "Forget everything": stops the changes, removes the record, and keeps the
-- switch, so recording stays off, and the pins the person made by hand.
create or replace function public.forget_everything(p_school_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  delete from public.habit_visits v where v.user_id = v_me and v.school_id = p_school_id;
  delete from public.habit_summaries h where h.user_id = v_me and h.school_id = p_school_id;
  delete from public.habit_arrangement a
   where a.user_id = v_me and a.school_id = p_school_id
     and not (a.kind = 'pin' and a.ended_at is null)
     and not (a.kind = 'exit' and a.ended_at is null);
  insert into public.habit_arrangement (school_id, user_id, kind, key)
  values (p_school_id, v_me, 'exit', 'stop_changing')
  on conflict (user_id, school_id, kind, key) where ended_at is null do nothing;
  insert into public.habit_arrangement (school_id, user_id, kind, key)
  values (p_school_id, v_me, 'exit', 'forget_everything')
  on conflict (user_id, school_id, kind, key) where ended_at is null do nothing;
end;
$$;
revoke execute on function public.forget_everything(uuid) from public, anon;
grant execute on function public.forget_everything(uuid) to authenticated;
comment on function public.forget_everything(uuid) is
  '"Forget everything": the signed-in member of staff''s visits, summaries and arrangement history are removed; the pins they made and the switch stay, so nothing is recorded or changed again until they start it again.';

-- The way back from either exit: recording (after "Forget everything") and
-- changes start again. A new month starts from the first visit after it.
create or replace function public.start_arranging_again(p_school_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.habits_staff_check(p_school_id);
begin
  update public.habit_arrangement a set ended_at = now(), ended_by = 'person'
   where a.user_id = v_me and a.school_id = p_school_id
     and a.kind = 'exit' and a.ended_at is null;
end;
$$;
revoke execute on function public.start_arranging_again(uuid) from public, anon;
grant execute on function public.start_arranging_again(uuid) to authenticated;
comment on function public.start_arranging_again(uuid) is
  'The signed-in member of staff ends either exit: Rahat records and arranges their screens again.';

reset lock_timeout;
