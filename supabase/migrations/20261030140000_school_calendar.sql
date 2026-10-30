-- The school calendar: each session's working week, the days that break it
-- (holidays and breaks, working days, exam weeks, PTMs and events), the year
-- planner the admin uploaded, and the short-notice changes the admin chose to
-- tell people about.
--
-- WHY THIS EXISTS. Rahat could not tell a holiday from a school day, so on a
-- holiday a Class teacher's register still waited in the bell and a parent
-- read "Today's attendance isn't marked yet" (docs/build-plan.md, step 1,
-- section 4.1; the calendar is one of the pieces built once, section 4.2).
-- The owner, 28 October 2026: the admin uploads the school's calendar for the
-- year during School set-up, with every holiday and working Saturday. The
-- owner's answers of 30 October 2026 (the calendar plan,
-- /mnt/project-files/step-1/calendar-plan.md):
--   1. Rahat reads the uploaded planner and proposes every date; the admin
--      checks, corrects and confirms, and can change any day by hand later.
--      The file is kept with the calendar.
--   2. Everyone sees the calendar: staff the whole school's, parents only
--      their children's Classes. Only the admin changes it.
--   3. For a change in the next seven days Rahat asks the admin "Tell staff
--      and families?"; if yes, it reaches their "For your information".
--   4. The examination in-charge (or the principal) sets each exam week's
--      "Marks due by"; a test held in that week starts with that date.
-- The school configuration model (docs/school-configuration-model.md): the
-- session's dates stay separate from its teaching days, scope is explicit
-- (an empty choice of Classes never means every Class), and a change keeps
-- the past (section 7).
--
-- HOW A DAY IS DECIDED (lib/calendar/days.ts holds the same rule). A session
-- with no whole-school week has no calendar yet, and Rahat keeps its old rule
-- (Sundays off, Saturdays count). Otherwise Monday to Friday are school days
-- and Sunday is not; Saturdays follow the week of the child's Class, or the
-- school's; and a holiday or a working day covering the date overrides the
-- week. When several cover it, the narrowest wins: one for chosen Classes
-- before one for the whole school, then the shorter, then the later added
-- (a closure for heavy rain on a working Saturday). Exam weeks, PTMs and
-- events never close the school.
--
-- WHAT IT DOES.
--   §1 calendar_weeks: a session's Saturdays, for the whole school or for
--      chosen Classes (pre-primary often has none).
--   §2 calendar_days and calendar_day_classes: one row per holiday or break,
--      working day, exam week, PTM or event, for the whole school or for the
--      Classes listed beside it.
--   §3 calendar_files: the pages of an uploaded planner, kept in the private
--      school-guides file area under <school>/calendars/<session>/, as the
--      book lists are, until the file store (step 4) exists.
--   §4 calendar_announcements: what the admin chose to tell staff and
--      families about a change.
--   §5 The guard: a row never changes, apart from being marked removed once;
--      a change is a new row that names the one it replaces. Nothing here is
--      deleted by anyone signed in.
--   §6 Writing, for the admin: save_calendar_week(), remove_calendar_week(),
--      save_calendar_days(), remove_calendar_day(), record_calendar_file(),
--      announce_calendar_change(); for the examination in-charge, the
--      principal or the admin: set_exam_marks_due().
--   §7 Reading: the table rule (the school's staff); parent_child_calendar()
--      and parent_child_calendar_news() for a confirmed parent.
--
-- HINTS raised here: calendar_not_allowed, calendar_not_started,
-- calendar_saturdays, calendar_class_unknown, calendar_week_unknown,
-- calendar_week_school, calendar_days_list, calendar_day_kind,
-- calendar_day_name, calendar_day_dates, calendar_day_classes,
-- calendar_marks_due, calendar_day_unknown, calendar_not_exam,
-- calendar_file_unknown, calendar_file_empty, calendar_announcement.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions only; the
-- bucket already exists (20261006140000) and gains no policy.

set lock_timeout = '10s';

-- ─── §1 the session's week ──────────────────────────────────────────────────

create table public.calendar_weeks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  -- Empty for the whole school's week; a Class for that Class's own.
  class_level_id uuid,
  saturdays text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.staff(id) on delete set null,
  removed_at timestamptz,
  removed_by uuid references public.staff(id) on delete set null,
  unique (id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade,
  foreign key (class_level_id, school_id)
    references public.class_levels (id, school_id) on delete cascade,
  constraint calendar_weeks_saturdays_check
    check (saturdays in ('all', 'none', 'second_fourth_off', 'first_third_off')),
  constraint calendar_weeks_removed_check check (removed_at is not null or removed_by is null)
);
comment on table public.calendar_weeks is
  'A session''s Saturdays (every one, none, the 2nd and 4th off, the 1st and 3rd off), for the whole school or one Class. Monday to Friday are school days, Sunday is not. The whole school''s week is what starts a session''s calendar. A change is a new row; the old one is marked removed.';
alter table public.calendar_weeks enable row level security;
create unique index calendar_weeks_school_uq on public.calendar_weeks (session_id)
  where class_level_id is null and removed_at is null;
create unique index calendar_weeks_class_uq on public.calendar_weeks (session_id, class_level_id)
  where class_level_id is not null and removed_at is null;
create index calendar_weeks_school_idx on public.calendar_weeks (school_id);
create index calendar_weeks_class_idx on public.calendar_weeks (class_level_id, school_id);

-- ─── §2 the days that break the week ────────────────────────────────────────

create table public.calendar_days (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  -- closed: a holiday or a break; open: a working day on a day usually off;
  -- exam: an exam week; ptm: a parent-teacher meeting; event: Sports Day and
  -- the like. Only closed and open change whether the school is open.
  kind text not null,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  -- False means the Classes in calendar_day_classes, at least one.
  whole_school boolean not null,
  -- An exam week's date for every test held in it (the owner's answer 4).
  marks_due_on date,
  -- The upload it was read from (calendar_files.file_id), or empty when typed.
  source_file_id uuid,
  -- The day this one changed, marked removed in the same step.
  replaces_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid references public.staff(id) on delete set null,
  removed_at timestamptz,
  removed_by uuid references public.staff(id) on delete set null,
  unique (id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade,
  foreign key (replaces_id, school_id)
    references public.calendar_days (id, school_id),
  constraint calendar_days_kind_check check (kind in ('closed', 'open', 'exam', 'ptm', 'event')),
  constraint calendar_days_name_check check (name = btrim(name) and name <> '' and char_length(name) <= 80),
  constraint calendar_days_dates_check check (ends_on >= starts_on),
  constraint calendar_days_marks_due_check
    check (marks_due_on is null or (kind = 'exam' and marks_due_on >= ends_on)),
  constraint calendar_days_removed_check check (removed_at is not null or removed_by is null)
);
comment on table public.calendar_days is
  'A day or a run of days that breaks a session''s week: a holiday or break (closed), a working day (open), an exam week, a PTM or an event; for the whole school or chosen Classes. A change is a new row naming the one it replaces; a removed day is marked removed, never erased.';
alter table public.calendar_days enable row level security;
create index calendar_days_session_idx on public.calendar_days (session_id, starts_on) where removed_at is null;
create index calendar_days_school_idx on public.calendar_days (school_id);
create index calendar_days_replaces_idx on public.calendar_days (replaces_id, school_id);

create table public.calendar_day_classes (
  day_id uuid not null,
  school_id uuid not null,
  class_level_id uuid not null,
  primary key (day_id, class_level_id),
  foreign key (day_id, school_id) references public.calendar_days (id, school_id) on delete cascade,
  foreign key (class_level_id, school_id) references public.class_levels (id, school_id) on delete cascade
);
comment on table public.calendar_day_classes is
  'The Classes a calendar day is for, when it is not for the whole school. Written with the day, never changed.';
alter table public.calendar_day_classes enable row level security;
create index calendar_day_classes_school_idx on public.calendar_day_classes (school_id);
create index calendar_day_classes_class_idx on public.calendar_day_classes (class_level_id, school_id);

-- ─── §3 the uploaded planner ────────────────────────────────────────────────

create table public.calendar_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  -- The pages of one upload share it; the newest upload of a session is its planner.
  file_id uuid not null,
  n smallint not null check (n between 1 and 3),
  storage_path text not null unique,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid references public.staff(id) on delete set null,
  unique (id, school_id),
  unique (file_id, n),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade
);
comment on table public.calendar_files is
  'A page of a session''s year planner as the admin uploaded it, in the private bucket school-guides; the newest upload is the planner, the earlier ones its records; write-once.';
alter table public.calendar_files enable row level security;
create index calendar_files_session_idx on public.calendar_files (session_id, uploaded_at desc);
create index calendar_files_school_idx on public.calendar_files (school_id);

-- ─── §4 telling people about a change ───────────────────────────────────────

create table public.calendar_announcements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  -- The day added, the new row of a changed day, or a removed day. Its
  -- Classes are the families it reaches; every member of staff sees it.
  day_id uuid not null,
  what text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.staff(id) on delete set null,
  unique (id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete cascade,
  foreign key (day_id, school_id) references public.calendar_days (id, school_id) on delete cascade,
  constraint calendar_announcements_what_check
    check (what = btrim(what) and what <> '' and char_length(what) <= 200)
);
comment on table public.calendar_announcements is
  'A change to the calendar the admin chose to tell people about ("School is closed on Tue, 4 Nov 2026: heavy rain"): every member of staff and the families of the day''s Classes see it under For your information. Write-once.';
alter table public.calendar_announcements enable row level security;
create index calendar_announcements_session_idx on public.calendar_announcements (session_id, created_at desc);
create index calendar_announcements_school_idx on public.calendar_announcements (school_id);
create index calendar_announcements_day_idx on public.calendar_announcements (day_id, school_id);

-- ─── §5 the guard ───────────────────────────────────────────────────────────
-- Weeks and days change only by being marked removed, once; the Classes of a
-- day, the uploaded pages and the announcements never change. For everyone,
-- the owner connection included: the history is the record of what the
-- school said and when.

create or replace function public.calendar_row_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Nested, so the tables with no removal stamp never read one.
  if tg_table_name in ('calendar_weeks', 'calendar_days') then
    if old.removed_at is null and new.removed_at is not null
       and (to_jsonb(new) - 'removed_at' - 'removed_by') = (to_jsonb(old) - 'removed_at' - 'removed_by') then
      return new;
    end if;
  end if;
  raise exception 'a calendar row is never changed: a change is a new row, and a removal is marked once'
    using errcode = 'check_violation', hint = 'calendar_row_fixed';
end;
$$;
revoke execute on function public.calendar_row_guard() from public, anon, authenticated;

create trigger calendar_weeks_guard before update on public.calendar_weeks
  for each row execute function public.calendar_row_guard();
create trigger calendar_days_guard before update on public.calendar_days
  for each row execute function public.calendar_row_guard();
create trigger calendar_day_classes_guard before update on public.calendar_day_classes
  for each row execute function public.calendar_row_guard();
create trigger calendar_files_guard before update on public.calendar_files
  for each row execute function public.calendar_row_guard();
create trigger calendar_announcements_guard before update on public.calendar_announcements
  for each row execute function public.calendar_row_guard();

-- ─── §6 writing ─────────────────────────────────────────────────────────────

-- The session and its school, for an admin of that school; refused for
-- anyone else, and for a session that does not exist, alike.
create or replace function public.calendar_session_for_admin(p_session uuid)
returns table (school_id uuid, starts_on date, ends_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_school uuid;
  v_starts date;
  v_ends date;
begin
  select ses.school_id, ses.starts_on, ses.ends_on into v_school, v_starts, v_ends
  from public.academic_sessions ses where ses.id = p_session;
  if v_school is null or not public.is_admin(v_school) then
    raise exception 'only the school''s admin changes its calendar'
      using errcode = 'insufficient_privilege', hint = 'calendar_not_allowed';
  end if;
  return query select v_school, v_starts, v_ends;
end;
$$;
revoke execute on function public.calendar_session_for_admin(uuid) from public, anon, authenticated, service_role;

-- Whether a session's calendar has been started (its whole-school week).
create or replace function public.calendar_started(p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.calendar_weeks w
    where w.session_id = p_session and w.class_level_id is null and w.removed_at is null
  );
$$;
revoke execute on function public.calendar_started(uuid) from public, anon, authenticated, service_role;

-- The admin sets a session's Saturdays, for the whole school (which starts
-- the session's calendar) or for one Class. The week it replaces is marked
-- removed.
create or replace function public.save_calendar_week(p_session uuid, p_class_level uuid, p_saturdays text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_staff uuid;
  v_id uuid;
begin
  select a.school_id into v_school from public.calendar_session_for_admin(p_session) a;
  if p_saturdays is null or p_saturdays not in ('all', 'none', 'second_fourth_off', 'first_third_off') then
    raise exception 'Saturdays are every one, none, the 2nd and 4th off, or the 1st and 3rd off'
      using errcode = 'check_violation', hint = 'calendar_saturdays';
  end if;
  if p_class_level is not null then
    if not exists (select 1 from public.class_levels c where c.id = p_class_level and c.school_id = v_school) then
      raise exception 'no such Class at this school'
        using errcode = 'check_violation', hint = 'calendar_class_unknown';
    end if;
    if not public.calendar_started(p_session) then
      raise exception 'set the whole school''s Saturdays first'
        using errcode = 'check_violation', hint = 'calendar_not_started';
    end if;
  end if;
  v_staff := public.my_staff_id(v_school);
  update public.calendar_weeks w set removed_at = now(), removed_by = v_staff
   where w.session_id = p_session and w.class_level_id is not distinct from p_class_level and w.removed_at is null;
  insert into public.calendar_weeks (school_id, session_id, class_level_id, saturdays, created_by)
  values (v_school, p_session, p_class_level, p_saturdays, v_staff)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'academic_session', p_session, 'calendar.week_saved',
          jsonb_build_object('week_id', v_id, 'class_level_id', p_class_level, 'saturdays', p_saturdays));
  return v_id;
end;
$$;
revoke execute on function public.save_calendar_week(uuid, uuid, text) from public, anon;
grant execute on function public.save_calendar_week(uuid, uuid, text) to authenticated;
comment on function public.save_calendar_week(uuid, uuid, text) is
  'For the school''s admin: a session''s Saturdays for the whole school (which starts its calendar) or for one Class; the week it replaces is marked removed. Returns the new week.';

-- The admin takes back a Class's own week, so the Class follows the school's.
-- The school's own week is changed, never taken back.
create or replace function public.remove_calendar_week(p_week uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  w public.calendar_weeks;
  v_staff uuid;
begin
  select * into w from public.calendar_weeks x where x.id = p_week;
  if w.id is null or not public.is_admin(w.school_id) then
    raise exception 'only the school''s admin changes its calendar'
      using errcode = 'insufficient_privilege', hint = 'calendar_not_allowed';
  end if;
  if w.removed_at is not null then
    raise exception 'that week has already been changed or removed'
      using errcode = 'check_violation', hint = 'calendar_week_unknown';
  end if;
  if w.class_level_id is null then
    raise exception 'the whole school''s Saturdays are changed, not removed'
      using errcode = 'check_violation', hint = 'calendar_week_school';
  end if;
  v_staff := public.my_staff_id(w.school_id);
  update public.calendar_weeks x set removed_at = now(), removed_by = v_staff where x.id = p_week;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (w.school_id, v_staff, 'academic_session', w.session_id, 'calendar.week_removed',
          jsonb_build_object('week_id', p_week, 'class_level_id', w.class_level_id));
end;
$$;
revoke execute on function public.remove_calendar_week(uuid) from public, anon;
grant execute on function public.remove_calendar_week(uuid) to authenticated;
comment on function public.remove_calendar_week(uuid) is
  'For the school''s admin: a Class''s own Saturdays are taken back, so the Class follows the school''s week.';

-- The admin saves one day or many (an uploaded planner, once confirmed), all
-- or nothing. Each element of p_days:
--   {"kind": "closed" | "open" | "exam" | "ptm" | "event",
--    "name": "Diwali break", "starts_on": "2026-11-06", "ends_on": "2026-11-10",
--    "whole_school": true | false, "class_level_ids": [uuid, ...],
--    "marks_due_on": "2026-10-10" (an exam week only, optional),
--    "replaces": uuid (the day it changes, optional)}
-- p_file is the upload the days were read from, when they were.
create or replace function public.save_calendar_days(p_session uuid, p_days jsonb, p_file uuid default null)
returns uuid[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_starts date;
  v_ends date;
  v_staff uuid;
  d jsonb;
  i integer := 0;
  v_kind text;
  v_name text;
  v_from date;
  v_to date;
  v_whole boolean;
  v_classes uuid[];
  v_due date;
  v_replaces uuid;
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  select a.school_id, a.starts_on, a.ends_on into v_school, v_starts, v_ends
  from public.calendar_session_for_admin(p_session) a;
  if not public.calendar_started(p_session) then
    raise exception 'set the whole school''s Saturdays first'
      using errcode = 'check_violation', hint = 'calendar_not_started';
  end if;
  if p_days is null or jsonb_typeof(p_days) <> 'array'
     or jsonb_array_length(p_days) = 0 or jsonb_array_length(p_days) > 400 then
    raise exception 'between 1 and 400 days at a time'
      using errcode = 'check_violation', hint = 'calendar_days_list';
  end if;
  if p_file is not null
     and not exists (select 1 from public.calendar_files f where f.file_id = p_file and f.session_id = p_session) then
    raise exception 'no such upload for this session'
      using errcode = 'check_violation', hint = 'calendar_file_unknown';
  end if;
  v_staff := public.my_staff_id(v_school);

  for d in select x.value from jsonb_array_elements(p_days) x loop
    i := i + 1;
    if jsonb_typeof(d) <> 'object' then
      raise exception 'day %: not a day', i using errcode = 'check_violation', hint = 'calendar_days_list';
    end if;
    v_kind := d->>'kind';
    if v_kind is null or v_kind not in ('closed', 'open', 'exam', 'ptm', 'event') then
      raise exception 'day %: a holiday, a working day, an exam week, a PTM or an event', i
        using errcode = 'check_violation', hint = 'calendar_day_kind';
    end if;
    v_name := btrim(coalesce(d->>'name', ''));
    if v_name = '' or char_length(v_name) > 80 then
      raise exception 'day %: a name of up to 80 characters', i
        using errcode = 'check_violation', hint = 'calendar_day_name';
    end if;
    begin
      v_from := (d->>'starts_on')::date;
      v_to := (d->>'ends_on')::date;
      v_due := (d->>'marks_due_on')::date;
    exception when others then
      raise exception 'day %: not a date', i using errcode = 'check_violation', hint = 'calendar_day_dates';
    end;
    if v_from is null or v_to is null or v_to < v_from or v_from < v_starts or v_to > v_ends then
      raise exception 'day %: dates inside the session, the last on or after the first', i
        using errcode = 'check_violation', hint = 'calendar_day_dates';
    end if;
    if jsonb_typeof(d->'whole_school') is distinct from 'boolean' then
      raise exception 'day %: for the whole school or for chosen Classes', i
        using errcode = 'check_violation', hint = 'calendar_day_classes';
    end if;
    v_whole := (d->>'whole_school')::boolean;
    begin
      select coalesce(array_agg(distinct x::uuid), '{}') into v_classes
      from jsonb_array_elements_text(coalesce(d->'class_level_ids', '[]'::jsonb)) x;
    exception when others then
      raise exception 'day %: not a Class', i using errcode = 'check_violation', hint = 'calendar_day_classes';
    end;
    -- Scope is explicit: no Classes is never "every Class".
    if (v_whole and cardinality(v_classes) > 0) or (not v_whole and cardinality(v_classes) = 0)
       or exists (
         select 1 from unnest(v_classes) c(id)
         where not exists (select 1 from public.class_levels cl where cl.id = c.id and cl.school_id = v_school)
       ) then
      raise exception 'day %: the whole school, or one or more of its Classes', i
        using errcode = 'check_violation', hint = 'calendar_day_classes';
    end if;
    if v_due is not null and (v_kind <> 'exam' or v_due < v_to or v_due > v_to + 90) then
      raise exception 'day %: marks are due on or after the exam week''s last day, within 90 days', i
        using errcode = 'check_violation', hint = 'calendar_marks_due';
    end if;
    begin
      v_replaces := (d->>'replaces')::uuid;
    exception when others then
      raise exception 'day %: not a day of this calendar', i using errcode = 'check_violation', hint = 'calendar_day_unknown';
    end;
    if v_replaces is not null then
      update public.calendar_days cd set removed_at = now(), removed_by = v_staff
       where cd.id = v_replaces and cd.session_id = p_session and cd.removed_at is null;
      if not found then
        raise exception 'day %: the day it changes is not on this calendar any more', i
          using errcode = 'check_violation', hint = 'calendar_day_unknown';
      end if;
    end if;
    insert into public.calendar_days
      (school_id, session_id, kind, name, starts_on, ends_on, whole_school, marks_due_on, source_file_id, replaces_id, created_by)
    values (v_school, p_session, v_kind, v_name, v_from, v_to, v_whole, v_due, p_file, v_replaces, v_staff)
    returning id into v_id;
    insert into public.calendar_day_classes (day_id, school_id, class_level_id)
    select v_id, v_school, c from unnest(v_classes) c;
    v_ids := v_ids || v_id;
  end loop;

  -- Ids and a count only.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'academic_session', p_session, 'calendar.days_saved',
          jsonb_build_object('days', cardinality(v_ids), 'file_id', p_file));
  return v_ids;
end;
$$;
revoke execute on function public.save_calendar_days(uuid, jsonb, uuid) from public, anon;
grant execute on function public.save_calendar_days(uuid, jsonb, uuid) to authenticated;
comment on function public.save_calendar_days(uuid, jsonb, uuid) is
  'For the school''s admin: saves one calendar day or many, all or nothing; a day that changes another names it in "replaces", which is marked removed. Returns the new days, in order.';

-- The admin removes a day from the calendar; it is marked removed, not erased.
create or replace function public.remove_calendar_day(p_day uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  cd public.calendar_days;
  v_staff uuid;
begin
  select * into cd from public.calendar_days x where x.id = p_day;
  if cd.id is null or not public.is_admin(cd.school_id) then
    raise exception 'only the school''s admin changes its calendar'
      using errcode = 'insufficient_privilege', hint = 'calendar_not_allowed';
  end if;
  if cd.removed_at is not null then
    raise exception 'that day is not on the calendar any more'
      using errcode = 'check_violation', hint = 'calendar_day_unknown';
  end if;
  v_staff := public.my_staff_id(cd.school_id);
  update public.calendar_days x set removed_at = now(), removed_by = v_staff where x.id = p_day;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (cd.school_id, v_staff, 'academic_session', cd.session_id, 'calendar.day_removed',
          jsonb_build_object('day_id', p_day));
end;
$$;
revoke execute on function public.remove_calendar_day(uuid) from public, anon;
grant execute on function public.remove_calendar_day(uuid) to authenticated;
comment on function public.remove_calendar_day(uuid) is
  'For the school''s admin: a calendar day is marked removed, never erased.';

-- The examination in-charge, the principal or the admin sets the date the
-- marks of an exam week are due (the owner's answer 4), or clears it. The
-- week is written again with the new date, naming the one it replaces.
create or replace function public.set_exam_marks_due(p_day uuid, p_marks_due date) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  cd public.calendar_days;
  v_staff uuid;
  v_id uuid;
begin
  select * into cd from public.calendar_days x where x.id = p_day;
  if cd.id is null or not (
       public.is_admin(cd.school_id)
       or public.has_role(cd.school_id, array['principal'])
       or exists (
         select 1 from public.my_responsibilities() r
         where r.school_id = cd.school_id and r.code = 'examination_in_charge'
       )
     ) then
    raise exception 'only the examination in-charge, the principal or the admin sets when an exam''s marks are due'
      using errcode = 'insufficient_privilege', hint = 'calendar_not_allowed';
  end if;
  if cd.removed_at is not null then
    raise exception 'that exam week is not on the calendar any more'
      using errcode = 'check_violation', hint = 'calendar_day_unknown';
  end if;
  if cd.kind <> 'exam' then
    raise exception 'only an exam week has a date for its marks'
      using errcode = 'check_violation', hint = 'calendar_not_exam';
  end if;
  if p_marks_due is not null and (p_marks_due < cd.ends_on or p_marks_due > cd.ends_on + 90) then
    raise exception 'marks are due on or after the exam week''s last day, within 90 days'
      using errcode = 'check_violation', hint = 'calendar_marks_due';
  end if;
  v_staff := public.my_staff_id(cd.school_id);
  update public.calendar_days x set removed_at = now(), removed_by = v_staff where x.id = p_day;
  insert into public.calendar_days
    (school_id, session_id, kind, name, starts_on, ends_on, whole_school, marks_due_on, source_file_id, replaces_id, created_by)
  values (cd.school_id, cd.session_id, cd.kind, cd.name, cd.starts_on, cd.ends_on, cd.whole_school, p_marks_due,
          cd.source_file_id, cd.id, v_staff)
  returning id into v_id;
  insert into public.calendar_day_classes (day_id, school_id, class_level_id)
  select v_id, c.school_id, c.class_level_id from public.calendar_day_classes c where c.day_id = cd.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (cd.school_id, v_staff, 'academic_session', cd.session_id, 'calendar.marks_due_set',
          jsonb_build_object('day_id', v_id, 'replaces', cd.id, 'marks_due_on', p_marks_due));
  return v_id;
end;
$$;
revoke execute on function public.set_exam_marks_due(uuid, date) from public, anon;
grant execute on function public.set_exam_marks_due(uuid, date) to authenticated;
comment on function public.set_exam_marks_due(uuid, date) is
  'For the examination in-charge, the principal or the admin: the date an exam week''s marks are due (or none). The week is written again with it. Returns the new row.';

-- The admin records the pages of a planner upload that have arrived in the
-- session's folder of the school-guides bucket and fit the rules, as
-- record_book_list() does for book lists; returns how many pages it has.
create or replace function public.record_calendar_file(p_session uuid, p_file uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_folder text;
  v_staff uuid;
  v_new integer;
  v_pages integer;
begin
  select a.school_id into v_school from public.calendar_session_for_admin(p_session) a;
  if p_file is null then
    raise exception 'no page of this upload has arrived'
      using errcode = 'no_data_found', hint = 'calendar_file_empty';
  end if;
  v_folder := v_school::text || '/calendars/' || p_session::text || '/';
  v_staff := public.my_staff_id(v_school);

  insert into public.calendar_files (school_id, session_id, file_id, n, storage_path, content_type, size_bytes, uploaded_by)
  select v_school, p_session, p_file, f.n, f.name, f.content_type, f.size_bytes, v_staff
  from (
    select o.name,
           m[1]::smallint as n,
           o.metadata->>'mimetype' as content_type,
           (o.metadata->>'size')::bigint as size_bytes,
           m[2] as ext
    from storage.objects o
    cross join lateral regexp_match(
      substr(o.name, char_length(v_folder) + 1),
      '^' || p_file::text || '-([1-3])\.(jpg|png|pdf)$'
    ) m
    where o.bucket_id = 'school-guides'
      and left(o.name, char_length(v_folder)) = v_folder
      and m is not null
  ) f
  where f.size_bytes between 1 and 10485760
    and (f.content_type, f.ext) in (('image/jpeg', 'jpg'), ('image/png', 'png'), ('application/pdf', 'pdf'))
  on conflict do nothing;
  get diagnostics v_new = row_count;

  select count(*) into v_pages from public.calendar_files f where f.file_id = p_file and f.school_id = v_school;
  if v_pages = 0 then
    raise exception 'no page of this upload has arrived'
      using errcode = 'no_data_found', hint = 'calendar_file_empty';
  end if;
  if v_new > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, v_staff, 'academic_session', p_session, 'calendar.file_uploaded',
            jsonb_build_object('file_id', p_file, 'pages', v_pages));
  end if;
  return v_pages;
end;
$$;
revoke execute on function public.record_calendar_file(uuid, uuid) from public, anon;
grant execute on function public.record_calendar_file(uuid, uuid) to authenticated;
comment on function public.record_calendar_file(uuid, uuid) is
  'For the school''s admin: records the pages of a year planner upload that have arrived in the session''s folder of the school-guides bucket and fit the rules; returns how many.';

-- The admin tells staff and families about a change (the owner's answer 3).
-- The words are Rahat's, shown to the admin before they agree.
create or replace function public.announce_calendar_change(p_day uuid, p_what text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  cd public.calendar_days;
  v_staff uuid;
  v_what text := btrim(coalesce(p_what, ''));
  v_id uuid;
begin
  select * into cd from public.calendar_days x where x.id = p_day;
  if cd.id is null or not public.is_admin(cd.school_id) then
    raise exception 'only the school''s admin changes its calendar'
      using errcode = 'insufficient_privilege', hint = 'calendar_not_allowed';
  end if;
  if v_what = '' or char_length(v_what) > 200 then
    raise exception 'a sentence of up to 200 characters'
      using errcode = 'check_violation', hint = 'calendar_announcement';
  end if;
  v_staff := public.my_staff_id(cd.school_id);
  insert into public.calendar_announcements (school_id, session_id, day_id, what, created_by)
  values (cd.school_id, cd.session_id, cd.id, v_what, v_staff)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (cd.school_id, v_staff, 'academic_session', cd.session_id, 'calendar.announced',
          jsonb_build_object('announcement_id', v_id, 'day_id', cd.id));
  return v_id;
end;
$$;
revoke execute on function public.announce_calendar_change(uuid, text) from public, anon;
grant execute on function public.announce_calendar_change(uuid, text) to authenticated;
comment on function public.announce_calendar_change(uuid, text) is
  'For the school''s admin: tells every member of staff, and the families of the day''s Classes, about a change to the calendar, in the words shown before they agreed.';

-- ─── §7 reading ─────────────────────────────────────────────────────────────
-- The school's staff read the whole calendar (the owner's answer 2); nobody
-- signed in writes a table directly.

revoke all on public.calendar_weeks from anon, authenticated, service_role;
revoke all on public.calendar_days from anon, authenticated, service_role;
revoke all on public.calendar_day_classes from anon, authenticated, service_role;
revoke all on public.calendar_files from anon, authenticated, service_role;
revoke all on public.calendar_announcements from anon, authenticated, service_role;
grant select on public.calendar_weeks to authenticated;
grant select on public.calendar_days to authenticated;
grant select on public.calendar_day_classes to authenticated;
grant select on public.calendar_files to authenticated;
grant select on public.calendar_announcements to authenticated;

create policy calendar_weeks_staff_read on public.calendar_weeks
  for select to authenticated using (public.is_school_staff(school_id));
create policy calendar_days_staff_read on public.calendar_days
  for select to authenticated using (public.is_school_staff(school_id));
create policy calendar_day_classes_staff_read on public.calendar_day_classes
  for select to authenticated using (public.is_school_staff(school_id));
create policy calendar_files_staff_read on public.calendar_files
  for select to authenticated using (public.is_school_staff(school_id));
create policy calendar_announcements_staff_read on public.calendar_announcements
  for select to authenticated using (public.is_school_staff(school_id));

-- A confirmed parent's read of one child's calendar: for each of the child's
-- places in a Section, the place's dates and session, then the week that
-- holds for the place's Class (its own, or the school's) and the days for the
-- whole school or that Class. A session with no calendar yet returns the
-- place alone (kind 'place'), so the app keeps its old rule for it. Never who
-- added a day, nor an exam week's date for marks, which is for staff.
create or replace function public.parent_child_calendar(stu uuid)
returns table (
  place_from date,
  place_to date,
  session_starts date,
  session_ends date,
  kind text,
  name text,
  starts_on date,
  ends_on date,
  saturdays text
)
language sql stable security definer set search_path = '' as $$
  with places as (
    select e.valid_from, e.valid_to, e.session_id, e.school_id, sec.class_level_id,
           ses.starts_on as ses_from, ses.ends_on as ses_to
    from public.students s
    join public.enrollments e on e.student_id = s.id and e.school_id = s.school_id
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  )
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, 'place', null::text, null::date, null::date, null::text
  from places p
  union all
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, 'week', null, null, null,
         coalesce(own.saturdays, school.saturdays)
  from places p
  join public.calendar_weeks school
    on school.session_id = p.session_id and school.school_id = p.school_id
   and school.class_level_id is null and school.removed_at is null
  left join public.calendar_weeks own
    on own.session_id = p.session_id and own.school_id = p.school_id
   and own.class_level_id = p.class_level_id and own.removed_at is null
  union all
  select p.valid_from, p.valid_to, p.ses_from, p.ses_to, d.kind, d.name, d.starts_on, d.ends_on, null
  from places p
  join public.calendar_days d
    on d.session_id = p.session_id and d.school_id = p.school_id and d.removed_at is null
  where public.calendar_started(p.session_id)
    and (d.whole_school or exists (
      select 1 from public.calendar_day_classes c
      where c.day_id = d.id and c.school_id = d.school_id and c.class_level_id = p.class_level_id
    ));
$$;
revoke execute on function public.parent_child_calendar(uuid) from public, anon;
grant execute on function public.parent_child_calendar(uuid) to authenticated;
comment on function public.parent_child_calendar(uuid) is
  'A confirmed parent''s read of one child''s calendar: for each of the child''s places, a ''place'' row, the ''week'' that holds for its Class once the session has a calendar, and the days for the whole school or that Class (holidays and breaks, working days, exam weeks, PTMs, events). Never who added a day or an exam week''s date for marks.';

-- What the admin told families in the last 30 days about changes that touch
-- this child's Class (the owner's answer 3).
create or replace function public.parent_child_calendar_news(stu uuid)
returns table (announcement_id uuid, what text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct a.id, a.what, a.created_at
  from public.students s
  join public.enrollments e on e.student_id = s.id and e.school_id = s.school_id
  join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
  join public.calendar_announcements a on a.session_id = e.session_id and a.school_id = e.school_id
  join public.calendar_days d on d.id = a.day_id and d.school_id = a.school_id
  where s.id = stu
    and s.archived_at is null
    and public.is_guardian_of(s.school_id, s.id)
    and a.created_at >= now() - interval '30 days'
    and (d.whole_school or exists (
      select 1 from public.calendar_day_classes c
      where c.day_id = d.id and c.school_id = d.school_id and c.class_level_id = sec.class_level_id
    ))
  order by a.created_at desc;
$$;
revoke execute on function public.parent_child_calendar_news(uuid) from public, anon;
grant execute on function public.parent_child_calendar_news(uuid) to authenticated;
comment on function public.parent_child_calendar_news(uuid) is
  'A confirmed parent''s read of what the admin told families in the last 30 days about calendar changes that touch one child''s Class.';

reset lock_timeout;
