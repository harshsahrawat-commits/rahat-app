-- Staff leave: the school's leave types and each person's days, applying,
-- approving, and the sick day that counts by itself (group 2's leave flow;
-- the owner's answers of 17 November 2026; docs/leave.md).
--
-- WHY THIS EXISTS. Mrs Sharma, Class teacher of 3-A, needs Thursday and
-- Friday off for her sister's wedding. Today she writes a paper application or
-- a WhatsApp to the vice principal, doesn't know how many casual leaves she
-- has left, and the approver counts them by hand. With Rahat she sees "Casual
-- leave: 7 of 12 days left", applies, and whoever approves her leave taps
-- Approve; from that moment she is away on those days, so her lessons come up
-- for cover exactly as if she had said "I can't come today". Rahat held
-- absences and cover, but no leave types, no days, no applications and no
-- approver.
--
-- The owner decided (17 November 2026, answers to six questions and two
-- follow-ups; /mnt/project-files/step-6/group-2/leave-brief.md):
--   1   Approving leave is a responsibility the admin gives to anyone ("Leave
--       approver", for some Classes or the whole school), like the
--       Arrangement in-charge.
--   2   Rahat keeps track of the days each person has left of their paid
--       leave.
--   3   A same-day sick call counts as paid leave by itself; once paid leave
--       is used up, it is leave without pay. Nobody applies or approves it.
--   4   The whole staff sees who is on leave and when.
--   A   Colleagues see names and dates only; the kind of leave and the note
--       stay with the approvers, the principal and the admin; Accounts sees
--       each person's days without pay for a month.
--   5   Maternity and paternity leave have their own days, apart from paid
--       leave. (The plan for a long leave's lessons comes with the screens.)
-- And, from the timetable's decision 4a (15 November 2026): approved leave
-- feeds the same absences as "I can't come today".
--
-- WHAT IT DOES.
--   §1 The preset responsibility leave_approver (Classes, or the whole
--      school) in every school's list.
--   §2 school_open_on(): whether the school as a whole is open on a day, the
--      rule of lib/calendar/days.ts for no Class (a test keeps the two
--      equal); leave_year_start(): the academic session a day falls in, or
--      April to March when it falls in none; school_day_begun(): whether a
--      day's first period had started by a moment.
--   §3 leave_types, the school's own list, seeded in every school: Casual 12
--      a year and Medical 10, both paid and taken for a sick day in that
--      order; Maternity 182 days and Paternity 15 days each time, counted
--      every day; Duty leave, which counts against nothing; and Leave without
--      pay, which every school keeps. The admin edits the list directly.
--      leave_staff_days: one person's days in place of the type's, and days
--      taken before the school used Rahat, for one leave year; written only
--      by set_leave_staff_days().
--   §4 staff_leaves: one leave, applied for, made by a sick day, or recorded
--      by an approver for someone; its state; the absence it made or came
--      from. staff_absences takes leave as a source and runs longer than 31
--      days when it is one.
--   §5 Who approves: leave_approvers() for one person, staff_i_approve_leave()
--      for the signed-in person.
--   §6 Counting: leave_counted_days(), leave_balances() and
--      leave_without_pay_days(); staff_on_leave() for every member of staff.
--   §7 apply_leave(), withdraw_leave(), decide_leave(), cancel_leave() and
--      leave_back_today(), the only ways in, and set_leave_staff_days() for
--      the admin. withdraw_absence() is replaced so that an absence a leave
--      made is withdrawn only as the leave is ended: by herself or her
--      approver, never by someone who only arranges her cover.
--   §8 A sick day is leave by itself (decision 3). What a day of it counts
--      is worked out in one place, leave_sick_day_target(), from every period
--      she is away that day, however many reports make it up, and
--      leave_settle_sick_days() makes her sick-day leave on that day match
--      it. Two triggers on staff_absences call it: when an absence is
--      reported, and when one is withdrawn ("I'm back").
--
-- WHO SEES WHAT. Leave types: every member of staff. A person's leave and
-- days: herself, whoever approves her leave today, the principal and the
-- admin. Everyone else on the staff reads only names and dates, through
-- staff_on_leave(). Accounts (pay.manage) reads one number per person for a
-- month through leave_without_pay_days(). No parent reads any of it.
--
-- HINTS raised here, put into words by the screens: leave_not_staff,
-- leave_not_yours, leave_key, leave_type, leave_when, leave_half,
-- leave_note, leave_after_leaving, leave_overlap, leave_already_away,
-- leave_unknown, leave_decided, leave_reason, leave_started,
-- leave_not_started, leave_sick_day, leave_has_cover, leave_days, leave_year.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Three new tables that app never reads;
-- new functions it never calls; a new preset in every school's list of
-- responsibilities, which the deployed Staff page offers like any other; and
-- two triggers on staff_absences. The first writes only to staff_leaves when
-- an absence is reported, and the second only to staff_leaves when one is
-- withdrawn, so report_absence() answers exactly as before.
-- withdraw_absence() is replaced, and answers exactly as before for every
-- absence but one a leave made, and none exists until this migration's
-- functions make one. staff_absences' two checks are widened, never narrowed: a row
-- with the source 'leave' is written only by this migration's functions,
-- which no deployed screen calls, and the deployed Cover page reads any
-- source it does not know as "self" (app/[school]/cover/read.ts). Nothing
-- existing is taken away.
--
-- REVERSE: supabase/reverse/20261117060000_staff_leave.sql.

set lock_timeout = '10s';

-- ─── §1 the Leave approver ──────────────────────────────────────────────────

-- The same list as lib/school/presets.ts; a test keeps the two equal.
-- Callable by no one: it runs from the schools trigger and from this migration.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('arrangement_in_charge', 'Arrangement in-charge', 14, 'principal', 'classes'),
    ('leave_approver', 'Leave approver', 15, 'principal', 'classes'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none'),
    ('section_allotment', 'Section allotment', 25, 'teacher', 'classes')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

select public.seed_default_responsibilities(s.id) from public.schools s;

-- ─── §2 the school's open days, and the leave year ──────────────────────────

-- Whether the school as a whole is open on a day: lib/calendar/days.ts's
-- schoolDayIn(calendars, day, null), kept equal by a test in the tenant
-- suite. A session with no whole-school week keeps Rahat's old rule (Sundays
-- off). Otherwise a whole-school holiday or working day that covers the day
-- decides, the shortest first, then the later added, then the earlier
-- starting (the reader's order); then Sunday is off,
-- and a Saturday follows the school's week. Exam weeks, PTMs and events
-- never close the school. A staff day counts by the school as a whole, since
-- a member of staff belongs to no one Class.
create or replace function public.school_open_on(p_school uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  with sess as (
    select s.id from public.academic_sessions s
    where s.school_id = p_school and p_day between s.starts_on and s.ends_on
    order by s.starts_on
    limit 1
  ),
  wk as (
    select w.saturdays from public.calendar_weeks w
    where w.school_id = p_school and w.session_id = (select id from sess)
      and w.class_level_id is null and w.removed_at is null
    order by w.created_at desc
    limit 1
  ),
  rule as (
    select d.kind from public.calendar_days d
    where d.school_id = p_school and d.session_id = (select id from sess)
      and d.removed_at is null and d.whole_school
      and d.kind in ('closed', 'open')
      and p_day between d.starts_on and d.ends_on
    order by (d.ends_on - d.starts_on), d.created_at desc, d.starts_on
    limit 1
  )
  select case
    when not exists (select 1 from wk) then extract(isodow from p_day) <> 7
    when exists (select 1 from rule) then (select r.kind from rule r) = 'open'
    when extract(isodow from p_day) = 7 then false
    when extract(isodow from p_day) = 6 then
      case (select w.saturdays from wk w)
        when 'all' then true
        when 'none' then false
        when 'second_fourth_off' then ceil(extract(day from p_day) / 7.0) not in (2, 4)
        when 'first_third_off' then ceil(extract(day from p_day) / 7.0) not in (1, 3)
        else true
      end
    else true
  end;
$$;
revoke execute on function public.school_open_on(uuid, date) from public, anon, authenticated, service_role;
comment on function public.school_open_on(uuid, date) is
  'Whether the school as a whole is open on a day: the rule of lib/calendar/days.ts for no Class, which a test keeps equal. Leave counts these days.';

-- The first day of the leave year a day falls in: its academic session's
-- first day, or 1 April when it falls in no session (Indian schools' year).
create or replace function public.leave_year_start(p_school uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.starts_on from public.academic_sessions s
      where s.school_id = p_school and p_day between s.starts_on and s.ends_on
      order by s.starts_on limit 1),
    make_date(extract(year from p_day)::int - case when extract(month from p_day) < 4 then 1 else 0 end, 4, 1)
  );
$$;
revoke execute on function public.leave_year_start(uuid, date) from public, anon, authenticated, service_role;

-- The leave year's last day, for the year that starts on a day.
create or replace function public.leave_year_end(p_school uuid, p_starts date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.ends_on from public.academic_sessions s
      where s.school_id = p_school and s.starts_on = p_starts
      order by s.ends_on limit 1),
    (p_starts + interval '1 year' - interval '1 day')::date
  );
$$;
revoke execute on function public.leave_year_end(uuid, date) from public, anon, authenticated, service_role;

-- Whether the school day of a moment had begun by then: the first of that
-- day's bell times had started, or 08:00 when the session has none. Back
-- after it began, she was away part of it, so that day still counts; back
-- before it, it does not (a teacher reporting sick at 7:00 and back by
-- 15:00 would otherwise take a whole day away and count none).
create or replace function public.school_day_begun(p_school uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select (p_at at time zone 'Asia/Kolkata')::time >= coalesce(
    (select min(tp.starts_at)
       from public.timetable_periods tp
       join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
      where tp.school_id = p_school
        and (p_at at time zone 'Asia/Kolkata')::date between s.starts_on and s.ends_on),
    time '08:00'
  );
$$;
revoke execute on function public.school_day_begun(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ─── §3 the school's leave types, and one person's days ─────────────────────

create table public.leave_types (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Rahat's own seven keep a key, so a renamed one is still known; the
  -- school's own have none.
  built_in_key text,
  name text not null,
  -- Paid leave never counts as leave without pay while days are left.
  paid boolean not null,
  -- year: so many days in a leave year; each_time: so many days each time
  -- (maternity); none: counts against nothing (duty leave, leave without pay).
  allowance text not null,
  days numeric(5,1),
  -- school_days: only days the school is open count; all_days: every day
  -- counts (weeks of maternity leave).
  counts text not null default 'school_days',
  -- The order a sick day is taken from (decision 3): 1 first. Paid, yearly
  -- types only.
  emergency_order smallint,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A type is never deleted: leave on record keeps it. A retired type takes
  -- no new leave.
  retired_at timestamptz,
  unique (id, school_id),
  constraint leave_types_built_in_check
    check (built_in_key is null or built_in_key in ('casual', 'medical', 'earned', 'maternity', 'paternity', 'duty', 'without_pay')),
  constraint leave_types_name_check check (name = btrim(name) and char_length(name) between 1 and 40),
  constraint leave_types_allowance_check check (allowance in ('year', 'each_time', 'none')),
  constraint leave_types_days_check check (
    (allowance = 'none') = (days is null)
    and (days is null or (days between 0 and 366 and days * 2 = trunc(days * 2)))
  ),
  constraint leave_types_counts_check check (counts in ('school_days', 'all_days')),
  constraint leave_types_emergency_check check (
    emergency_order is null
    or (emergency_order between 1 and 9 and paid and allowance = 'year' and retired_at is null)
  ),
  -- Every school keeps its leave without pay: a sick day with no paid days
  -- left becomes one (decision 3).
  constraint leave_types_without_pay_check check (
    built_in_key is distinct from 'without_pay'
    or (not paid and allowance = 'none' and retired_at is null)
  )
);
comment on table public.leave_types is
  'The school''s own leave types (docs/leave.md; the owner, 17 November 2026): paid or not, so many days a year, each time, or counting against nothing, counted on school days or every day, and the order a sick day is taken from. Every member of staff reads them; the admin writes them. Never deleted, only retired.';

alter table public.leave_types enable row level security;
create unique index leave_types_built_in_uq on public.leave_types (school_id, built_in_key) where built_in_key is not null;
create unique index leave_types_name_uq on public.leave_types (school_id, lower(name)) where retired_at is null;
create unique index leave_types_emergency_uq on public.leave_types (school_id, emergency_order) where emergency_order is not null;
create trigger leave_types_updated_at before update on public.leave_types
  for each row execute function public.set_updated_at();

revoke all on public.leave_types from anon, authenticated, service_role;
grant select on public.leave_types to authenticated;
-- The admin writes the list; Rahat's own key and the school are never theirs to set.
grant insert (school_id, name, paid, allowance, days, counts, emergency_order, sort_order) on public.leave_types to authenticated;
grant update (name, paid, allowance, days, counts, emergency_order, sort_order, retired_at) on public.leave_types to authenticated;

create policy leave_types_staff_read on public.leave_types for select to authenticated
  using (public.is_school_staff(school_id));
create policy leave_types_admin_insert on public.leave_types for insert to authenticated
  with check (public.is_admin(school_id));
create policy leave_types_admin_update on public.leave_types for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));

-- Rahat's starting list, which the school renames, changes or adds to.
-- Callable by no one: it runs from the schools trigger and from this migration.
create or replace function public.seed_default_leave_types(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.leave_types (school_id, built_in_key, name, paid, allowance, days, counts, emergency_order, sort_order)
  values
    (s, 'casual', 'Casual leave', true, 'year', 12, 'school_days', 1, 10),
    (s, 'medical', 'Medical leave', true, 'year', 10, 'school_days', 2, 20),
    (s, 'maternity', 'Maternity leave', true, 'each_time', 182, 'all_days', null, 30),
    (s, 'paternity', 'Paternity leave', true, 'each_time', 15, 'all_days', null, 40),
    (s, 'duty', 'Duty leave', true, 'none', null, 'school_days', null, 50),
    (s, 'without_pay', 'Leave without pay', false, 'none', null, 'school_days', null, 60)
  on conflict (school_id, built_in_key) where built_in_key is not null do nothing;
$$;
revoke execute on function public.seed_default_leave_types(uuid) from public, anon, authenticated, service_role;

select public.seed_default_leave_types(s.id) from public.schools s;

-- A new school starts with every list, leave types included.
create or replace function public.schools_seed_staff_kinds() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_default_staff_kinds(new.id);
  perform public.seed_default_staff_designations(new.id);
  perform public.seed_default_responsibilities(new.id);
  perform public.seed_default_leave_types(new.id);
  return new;
end;
$$;
revoke execute on function public.schools_seed_staff_kinds() from public, anon, authenticated;

create table public.leave_staff_days (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  leave_type_id uuid not null,
  -- The leave year's first day (leave_year_start()).
  year_starts_on date not null,
  -- This person's days in place of the type's (a teacher who joined in
  -- October); empty keeps the type's. Yearly types only.
  days numeric(5,1),
  -- Days taken this leave year before the school used Rahat.
  taken_before numeric(5,1) not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  unique (id, school_id),
  unique (staff_id, leave_type_id, year_starts_on),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (leave_type_id, school_id) references public.leave_types (id, school_id),
  foreign key (updated_by, school_id) references public.staff (id, school_id),
  constraint leave_staff_days_days_check check (days is null or (days between 0 and 366 and days * 2 = trunc(days * 2))),
  constraint leave_staff_days_taken_check check (taken_before between 0 and 366 and taken_before * 2 = trunc(taken_before * 2))
);
comment on table public.leave_staff_days is
  'One person''s days of one leave type for one leave year, in place of the type''s, and the days they took before the school used Rahat (docs/leave.md). Read by the person and the admin; written only by set_leave_staff_days().';

alter table public.leave_staff_days enable row level security;
create index leave_staff_days_school_idx on public.leave_staff_days (school_id, year_starts_on);
create index leave_staff_days_type_idx on public.leave_staff_days (leave_type_id, school_id);
create index leave_staff_days_updated_by_idx on public.leave_staff_days (updated_by, school_id);

revoke all on public.leave_staff_days from anon, authenticated, service_role;
grant select on public.leave_staff_days to authenticated;
create policy leave_staff_days_own_or_admin_read on public.leave_staff_days for select to authenticated
  using (staff_id = public.my_staff_id(school_id) or public.is_admin(school_id));

-- ─── §4 one leave ───────────────────────────────────────────────────────────

create table public.staff_leaves (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  leave_type_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  -- A single day only: the first or the second half of it, or some periods
  -- (a sick day for some periods, decision 3). Each counts half a day.
  half text,
  -- Hers, for her approvers: never shown to colleagues (decision A).
  note text,
  -- applied: she asked for it; emergency: a sick day made it (decision 3);
  -- recorded: an approver entered it for her, already approved.
  source text not null,
  state text not null,
  applied_by uuid not null,
  applied_at timestamptz not null default now(),
  -- Who approved or declined it, and when. A sick day's leave is approved by
  -- nobody: it counts by itself.
  decided_by uuid,
  decided_at timestamptz,
  decline_reason text,
  -- The absence it made when approved, or the sick day it came from.
  absence_id uuid,
  -- She is back from this day: the days from it no longer count.
  back_on date,
  -- Who withdrew it, cancelled it or said she was back, and when.
  ended_by uuid,
  ended_at timestamptz,
  -- The form's own id for one press: a second press finds this row.
  request_key uuid not null,
  unique (id, school_id),
  unique (school_id, request_key),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (leave_type_id, school_id) references public.leave_types (id, school_id),
  foreign key (applied_by, school_id) references public.staff (id, school_id),
  foreign key (decided_by, school_id) references public.staff (id, school_id),
  foreign key (ended_by, school_id) references public.staff (id, school_id),
  foreign key (absence_id, school_id) references public.staff_absences (id, school_id),
  constraint staff_leaves_dates_check check (ends_on >= starts_on and ends_on <= starts_on + 365),
  constraint staff_leaves_half_check check (half is null or (half in ('first', 'second', 'periods') and starts_on = ends_on)),
  constraint staff_leaves_note_check check (note is null or (note = btrim(note) and char_length(note) between 1 and 300)),
  constraint staff_leaves_source_check check (source in ('applied', 'emergency', 'recorded')),
  constraint staff_leaves_state_check check (state in ('applied', 'approved', 'declined', 'withdrawn', 'cancelled')),
  constraint staff_leaves_decided_check check (
    (state in ('applied', 'withdrawn')) = (decided_at is null)
    or (state = 'cancelled' and decided_at is not null)
  ),
  constraint staff_leaves_decider_check check (decided_at is null or decided_by is not null or source = 'emergency'),
  constraint staff_leaves_decline_check check (
    (decline_reason is null or state = 'declined')
    and (decline_reason is null or (decline_reason = btrim(decline_reason) and char_length(decline_reason) between 1 and 300))
  ),
  constraint staff_leaves_back_check check (back_on is null or (state = 'approved' and back_on > starts_on and back_on <= ends_on)),
  constraint staff_leaves_ended_check check (
    (ended_at is null) = (ended_by is null)
    and ((state in ('withdrawn', 'cancelled') or back_on is not null) = (ended_at is not null))
  )
);
comment on table public.staff_leaves is
  'One leave of one member of staff (docs/leave.md; the owner, 17 November 2026): applied for and approved or declined by whoever approves her leave, made by a sick day by itself, or recorded by an approver. Read by herself, her approvers, the principal and the admin; colleagues read names and dates through staff_on_leave(). Written only through apply_leave(), withdraw_leave(), decide_leave(), cancel_leave(), leave_back_today() and the triggers on staff_absences. Nothing is deleted.';

alter table public.staff_leaves enable row level security;
create index staff_leaves_staff_idx on public.staff_leaves (staff_id, starts_on);
create index staff_leaves_school_idx on public.staff_leaves (school_id, starts_on);
create index staff_leaves_type_idx on public.staff_leaves (leave_type_id, school_id);
create index staff_leaves_absence_idx on public.staff_leaves (absence_id, school_id);
create index staff_leaves_applied_by_idx on public.staff_leaves (applied_by, school_id);
create index staff_leaves_decided_by_idx on public.staff_leaves (decided_by, school_id);
create index staff_leaves_ended_by_idx on public.staff_leaves (ended_by, school_id);

-- A leave is an absence: from the day it is approved her lessons come up for
-- cover. It may run longer than 31 days (maternity leave).
alter table public.staff_absences drop constraint staff_absences_source_check;
alter table public.staff_absences add constraint staff_absences_source_check
  check (source in ('self', 'in_charge', 'leave'));
alter table public.staff_absences drop constraint staff_absences_dates_check;
alter table public.staff_absences add constraint staff_absences_dates_check
  check (ends_on >= starts_on and (ends_on <= starts_on + 30 or (source = 'leave' and ends_on <= starts_on + 365)));
comment on table public.staff_absences is
  'A member of staff away for a day, a run of days or some periods of one day, as she said, as whoever arranges her cover marked it, or as her approved leave made it (docs/timetable.md, docs/leave.md; decision 4a). Read by herself, those who arrange cover in the school, the principal and the admin; written only by report_absence(), withdraw_absence() and the leave functions (apply_leave(), decide_leave(), cancel_leave(), leave_back_today()).';

-- ─── §5 who approves ────────────────────────────────────────────────────────

-- The Classes a member of staff works in on a day: those of the teaching
-- groups she teaches, and the Section she is Class teacher of.
create or replace function public.leave_staff_classes(p_school uuid, p_staff uuid, p_day date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sec.class_level_id
  from public.teaching_assignments ta
  join public.teaching_group_sections gs on gs.teaching_group_id = ta.teaching_group_id and gs.school_id = ta.school_id
  join public.sections sec on sec.id = gs.section_id and sec.school_id = gs.school_id
  where ta.school_id = p_school and ta.staff_id = p_staff
    and ta.valid_from <= p_day and (ta.valid_to is null or ta.valid_to >= p_day)
  union
  select sec.class_level_id
  from public.responsibility_assignments ra
  join public.sections sec on sec.id = ra.section_id and sec.school_id = ra.school_id
  where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'class_teacher'
    and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day);
$$;
revoke execute on function public.leave_staff_classes(uuid, uuid, date) from public, anon, authenticated, service_role;

-- Whoever approves one person's leave on a day (decision 1): every holder of
-- "Leave approver" then, other than herself and not past their last day,
-- whose Classes include one she works in, or who holds it for the whole
-- school. A person who works in no Class (the office, support staff) reaches
-- the whole-school holders. When nobody holds it for her, the principal does
-- (the Principal kind, not an in-charge of only some Classes). Empty for the
-- principal's own leave when nobody holds it for her, which is approved as
-- she applies, and in a school with no principal on Rahat.
create or replace function public.leave_approvers(p_school uuid, p_staff uuid, p_day date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with held as (
    select ra.staff_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    where ra.school_id = p_school and ra.code = 'leave_approver' and ra.staff_id <> p_staff
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
      and (st.left_on is null or st.left_on >= p_day)
  ),
  reach as (
    select h.staff_id from held h
    where h.class_level_ids is null
       or exists (
         select 1 from public.leave_staff_classes(p_school, p_staff, p_day) as c(lvl)
         where c.lvl = any (h.class_level_ids)
       )
  )
  select r.staff_id from reach r
  union
  select st.id from public.staff st
  where not exists (select 1 from reach)
    and st.school_id = p_school and st.role = 'principal' and st.id <> p_staff
    and (st.left_on is null or st.left_on >= p_day)
    and not exists (
      select 1 from public.responsibility_assignments ra
      where ra.school_id = p_school and ra.staff_id = st.id and ra.code = 'in_charge'
        and ra.class_level_ids is not null
        and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
    );
$$;
revoke execute on function public.leave_approvers(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leave_approvers(uuid, uuid, date) is
  'Whoever approves one person''s leave on a day: the holders of "Leave approver" whose Classes she works in, or who hold it for the whole school; else the principal (the owner, 17 November 2026, decision 1).';

-- The staff whose leave the signed-in person approves today, in every school
-- they are on the staff of: a leave's readers and the screens' "To decide".
create or replace function public.staff_i_approve_leave() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select st.id
  from public.my_staffing() me
  join public.staff st on st.school_id = me.school_id and st.id <> me.staff_id and st.role <> 'admin'
  cross join today
  where me.staff_id in (select public.leave_approvers(st.school_id, st.id, today.d));
$$;
revoke execute on function public.staff_i_approve_leave() from public, anon;
grant execute on function public.staff_i_approve_leave() to authenticated;
comment on function public.staff_i_approve_leave() is
  'The staff whose leave the signed-in person approves today (decision 1). They read those people''s leave and decide it.';

revoke all on public.staff_leaves from anon, authenticated, service_role;
grant select on public.staff_leaves to authenticated;
create policy staff_leaves_read on public.staff_leaves for select to authenticated
  using (
    staff_id = public.my_staff_id(school_id)
    or public.is_admin(school_id)
    or school_id in (select public.schools_i_principal())
    or staff_id in (select public.staff_i_approve_leave())
  );

-- ─── §6 counting ────────────────────────────────────────────────────────────

-- Each day an approved leave counts between two days, for one person or the
-- whole school: its type's days (school days, or every day), up to the day
-- before she came back; half a day for a half or some periods.
create or replace function public.leave_counted_days(p_school uuid, p_staff uuid, p_from date, p_to date)
returns table (leave_id uuid, staff_id uuid, leave_type_id uuid, day date, amount numeric)
language sql stable security definer set search_path = '' as $$
  select l.id, l.staff_id, l.leave_type_id, d.day::date,
         case when l.half is null then 1.0 else 0.5 end
  from public.staff_leaves l
  join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
  cross join lateral generate_series(
    greatest(l.starts_on, p_from),
    least(l.ends_on, coalesce(l.back_on - 1, l.ends_on), p_to),
    interval '1 day'
  ) as d(day)
  where l.school_id = p_school and l.state = 'approved'
    and (p_staff is null or l.staff_id = p_staff)
    and l.starts_on <= p_to and l.ends_on >= p_from
    and (t.counts = 'all_days' or public.school_open_on(p_school, d.day::date));
$$;
revoke execute on function public.leave_counted_days(uuid, uuid, date, date) from public, anon, authenticated, service_role;

-- One person's days of each leave type in the leave year a day falls in:
-- what they have (the type's, or their own), what they took (before Rahat
-- and since), what is waiting for a decision, and what is left. Left can go
-- below nothing: those days are leave without pay (decision 3). A type with
-- days each time shows its days and what was taken this year; one counting
-- against nothing shows only what was taken. Read by the person, whoever
-- approves her leave today, the principal and the admin.
create or replace function public.leave_balances(p_school uuid, p_staff uuid, p_day date)
returns table (
  leave_type_id uuid, name text, paid boolean, allowance text, retired boolean,
  days_allowed numeric, days_taken numeric, days_waiting numeric, days_left numeric,
  year_starts_on date, year_ends_on date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date;
  v_end date;
begin
  if p_day is null or not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school) then
    raise exception 'no such member of staff'
      using errcode = 'check_violation', hint = 'leave_not_staff';
  end if;
  -- coalesce: for someone not on this school's staff my_staff_id() is null,
  -- and a null here would let them through.
  if not (
    coalesce(p_staff = public.my_staff_id(p_school), false)
    or public.is_admin(p_school)
    or p_school in (select public.schools_i_principal())
    or p_staff in (select public.staff_i_approve_leave())
  ) then
    raise exception 'only she, whoever approves her leave, the principal and the admin read her days'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  v_start := public.leave_year_start(p_school, p_day);
  v_end := public.leave_year_end(p_school, v_start);
  return query
  with counted as (
    select c.leave_type_id, sum(c.amount) as taken
    from public.leave_counted_days(p_school, p_staff, v_start, v_end) c
    group by c.leave_type_id
  ),
  waiting as (
    select l.leave_type_id,
           sum(public.leave_days(p_school, t.counts, greatest(l.starts_on, v_start), least(l.ends_on, v_end), l.half)) as w
    from public.staff_leaves l
    join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
    where l.school_id = p_school and l.staff_id = p_staff and l.state = 'applied'
      and l.starts_on <= v_end and l.ends_on >= v_start
    group by l.leave_type_id
  )
  select t.id, t.name, t.paid, t.allowance, t.retired_at is not null,
         case when t.allowance = 'none' then null else coalesce(sd.days, t.days) end,
         coalesce(sd.taken_before, 0) + coalesce(c.taken, 0),
         coalesce(w.w, 0),
         case when t.allowance = 'year'
              then coalesce(sd.days, t.days) - coalesce(sd.taken_before, 0) - coalesce(c.taken, 0) end,
         v_start, v_end
  from public.leave_types t
  -- A person's own days and days before Rahat are for yearly types only, as
  -- leave_without_pay_days() and the sick day read them.
  left join public.leave_staff_days sd
    on t.allowance = 'year' and sd.leave_type_id = t.id and sd.staff_id = p_staff and sd.year_starts_on = v_start
  left join counted c on c.leave_type_id = t.id
  left join waiting w on w.leave_type_id = t.id
  where t.school_id = p_school
    and (t.retired_at is null or c.taken is not null or sd.taken_before > 0)
  order by t.sort_order, t.name;
end;
$$;
revoke execute on function public.leave_balances(uuid, uuid, date) from public, anon;
grant execute on function public.leave_balances(uuid, uuid, date) to authenticated;
comment on function public.leave_balances(uuid, uuid, date) is
  'One person''s days of each leave type in the leave year of a day: allowed, taken, waiting and left; below nothing means leave without pay (the owner, 17 November 2026, decisions 2 and 3). Read by the person, her approvers, the principal and the admin.';

-- How many days a leave between two days counts, before any approval: its
-- type's days (school days or every day), half a day for a half.
-- Only the school's own staff ask: the answer shows the school's calendar.
create or replace function public.leave_days(p_school uuid, p_counts text, p_from date, p_to date, p_half text) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_school_staff(p_school) then
    raise exception 'only the school''s staff count its days'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  if p_from is null or p_to is null or p_to > p_from + 366 then
    raise exception 'count at most a year'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  return case
    when p_to < p_from then 0::numeric
    when p_half is not null then case when p_counts = 'all_days' or public.school_open_on(p_school, p_from) then 0.5 else 0 end
    when p_counts = 'all_days' then (p_to - p_from + 1)::numeric
    else (select count(*) from generate_series(p_from, p_to, interval '1 day') as d(day)
          where public.school_open_on(p_school, d.day::date))::numeric
  end;
end;
$$;
revoke execute on function public.leave_days(uuid, text, date, date, text) from public, anon;
grant execute on function public.leave_days(uuid, text, date, date, text) to authenticated;
comment on function public.leave_days(uuid, text, date, date, text) is
  'How many days a leave between two days would count: school days or every day, half a day for a half. The apply form shows it before Apply.';

-- Each person's days of leave without pay in a month, for whoever looks
-- after salaries (decision A): the days of an unpaid type, and the days of a
-- paid type beyond what the person has, counted in the order they fall (a
-- yearly type over its leave year, a type with days each time over that one
-- leave). Duty leave never counts. One number per person: no type, no note.
create or replace function public.leave_without_pay_days(p_school uuid, p_month date)
returns table (staff_id uuid, days numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  v_last date := (date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date;
  v_from date;
begin
  if p_school is null or p_month is null or p_school not in (select public.schools_i_pay()) then
    raise exception 'only whoever looks after salaries reads days without pay'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  -- Counting starts at the leave year of the month's first day; a leave with
  -- days each time that began earlier is counted from its own start.
  v_from := least(
    public.leave_year_start(p_school, v_first),
    coalesce((
      select min(l.starts_on) from public.staff_leaves l
      join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
      where l.school_id = p_school and l.state = 'approved' and t.allowance = 'each_time'
        and l.starts_on < v_first and l.ends_on >= v_first
    ), v_first)
  );
  return query
  with c as (
    select c.leave_id, c.staff_id, c.leave_type_id, c.day, c.amount,
           t.paid, t.allowance, t.days as type_days,
           public.leave_year_start(p_school, c.day) as yr
    from public.leave_counted_days(p_school, null, v_from, v_last) c
    join public.leave_types t on t.id = c.leave_type_id and t.school_id = p_school
  ),
  run as (
    select c.*,
           coalesce(sd.days, c.type_days) as allowed,
           case when c.allowance = 'year' then coalesce(sd.taken_before, 0) else 0 end
             + sum(c.amount) over (
                 partition by c.staff_id, c.leave_type_id,
                   case when c.allowance = 'year' then c.yr::text else c.leave_id::text end
                 order by c.day, c.leave_id
                 rows unbounded preceding
               ) as upto
    from c
    left join public.leave_staff_days sd
      on c.allowance = 'year' and sd.staff_id = c.staff_id and sd.leave_type_id = c.leave_type_id and sd.year_starts_on = c.yr
  )
  select r.staff_id,
         sum(case
               when not r.paid then r.amount
               when r.allowance = 'none' then 0
               else greatest(0, least(r.amount, r.upto - r.allowed))
             end)::numeric
  from run r
  where r.day between v_first and v_last
  group by r.staff_id
  having sum(case
               when not r.paid then r.amount
               when r.allowance = 'none' then 0
               else greatest(0, least(r.amount, r.upto - r.allowed))
             end) > 0;
end;
$$;
revoke execute on function public.leave_without_pay_days(uuid, date) from public, anon;
grant execute on function public.leave_without_pay_days(uuid, date) to authenticated;
comment on function public.leave_without_pay_days(uuid, date) is
  'Each person''s days of leave without pay in a month, for whoever looks after salaries: unpaid leave, and paid leave beyond the days a person has (the owner, 17 November 2026, decisions 3 and A). Numbers only.';

-- Who is on leave between two days, for every member of staff of the school
-- (decisions 4 and A): names and dates only, never the type or the note.
create or replace function public.staff_on_leave(p_school uuid, p_from date, p_to date)
returns table (staff_id uuid, full_name text, starts_on date, ends_on date, half boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_school_staff(p_school) then
    raise exception 'only the school''s staff see who is on leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'ask about at most 63 days'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  return query
  select l.staff_id, coalesce(nullif(btrim(st.full_name), ''), 'A member of staff'),
         l.starts_on, least(l.ends_on, coalesce(l.back_on - 1, l.ends_on)), l.half is not null
  from public.staff_leaves l
  join public.staff st on st.id = l.staff_id and st.school_id = l.school_id
  where l.school_id = p_school and l.state = 'approved'
    and l.starts_on <= p_to and least(l.ends_on, coalesce(l.back_on - 1, l.ends_on)) >= p_from
  order by l.starts_on, st.full_name;
end;
$$;
revoke execute on function public.staff_on_leave(uuid, date, date) from public, anon;
grant execute on function public.staff_on_leave(uuid, date, date) to authenticated;
comment on function public.staff_on_leave(uuid, date, date) is
  'Who is on leave between two days (at most 63), for every member of the school''s staff: names and dates only (the owner, 17 November 2026, decisions 4 and A).';

-- ─── §7 applying, deciding and coming back ──────────────────────────────────

-- The absence an approved leave makes: from that moment her lessons come up
-- for cover, and her own covers then are called off, as report_absence()
-- does. A half day is the first or the second half of that day's bell times;
-- with fewer than two periods there is nothing to cover and no absence.
-- Called only by the functions below.
create or replace function public.leave_make_absence(p_leave uuid, p_by uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_periods uuid[];
  v_n integer;
  v_id uuid;
begin
  select l.* into v_l from public.staff_leaves l where l.id = p_leave;
  if v_l.half is not null then
    select array_agg(tp.id order by tp.starts_at), count(*) into v_periods, v_n
    from public.timetable_periods tp
    join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
    where tp.school_id = v_l.school_id and v_l.starts_on between s.starts_on and s.ends_on;
    if coalesce(v_n, 0) < 2 then
      return null;
    end if;
    if v_l.half = 'first' then
      v_periods := v_periods[1:ceil(v_n / 2.0)::int];
    else
      v_periods := v_periods[ceil(v_n / 2.0)::int + 1:v_n];
    end if;
  end if;

  insert into public.staff_absences
    (school_id, staff_id, starts_on, ends_on, period_ids, reason, source, reported_by, request_key)
  values
    (v_l.school_id, v_l.staff_id, v_l.starts_on, v_l.ends_on, v_periods, null, 'leave', p_by, v_l.request_key)
  returning id into v_id;

  update public.substitutions s
     set cancelled_at = now(), cancelled_by = p_by, cancelled_why = 'substitute_away'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.school_id = v_l.school_id and s.staff_id = v_l.staff_id and s.cancelled_at is null
     and s.on_date between v_l.starts_on and v_l.ends_on
     and (v_periods is null or l.period_id = any (v_periods))
     and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');

  update public.staff_leaves set absence_id = v_id where id = p_leave;
  return v_id;
end;
$$;
revoke execute on function public.leave_make_absence(uuid, uuid) from public, anon, authenticated, service_role;

-- Ends the absence a leave made, from now: covers still to come are called
-- off and those taught stay, as withdraw_absence() does. Called only by the
-- functions below, after the leave itself is ended.
create or replace function public.leave_end_absence(p_absence uuid, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_absence is null then
    return;
  end if;
  update public.substitutions s
     set cancelled_at = now(), cancelled_by = p_by, cancelled_why = 'absence_withdrawn'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.absence_id = p_absence and s.cancelled_at is null
     and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');
  update public.staff_absences
     set withdrawn_at = now(), withdrawn_by = p_by
   where id = p_absence and withdrawn_at is null;
end;
$$;
revoke execute on function public.leave_end_absence(uuid, uuid) from public, anon, authenticated, service_role;

-- Applies for leave, or records it. She herself applies for today up to a
-- year ahead, and it waits for whoever approves her leave; the principal's
-- own, with nobody to approve it, is approved at once. Anyone else nobody
-- approves (a school with no principal on Rahat yet) waits until the admin
-- gives someone Leave approver. Whoever approves her leave may record one for her, from a month
-- back up to a year ahead, already approved (a driver who never signs in).
-- A second press with the same key returns the same leave.
create or replace function public.apply_leave(
  p_school uuid,
  p_staff uuid,
  p_type uuid,
  p_starts date,
  p_ends date,
  p_half text,
  p_note text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id uuid;
  v_staff record;
  v_source text;
  v_state text;
  v_note text := nullif(btrim(p_note), '');
begin
  if v_me is null then
    raise exception 'only the school''s staff apply for leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'leave_key';
  end if;
  select l.id into v_id from public.staff_leaves l
  where l.school_id = p_school and l.request_key = p_key;
  if found then
    return v_id;
  end if;

  select st.id, st.role, st.left_on into v_staff
  from public.staff st where st.id = p_staff and st.school_id = p_school;
  if not found or v_staff.role = 'admin' then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'leave_not_staff';
  end if;

  if p_staff = v_me then
    v_source := 'applied';
    v_state := case
      when exists (select 1 from public.leave_approvers(p_school, p_staff, v_today)) then 'applied'
      when v_staff.role = 'principal' and not exists (
        select 1 from public.responsibility_assignments ra
        where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'in_charge'
          and ra.class_level_ids is not null
          and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
      ) then 'approved'
      else 'applied'
    end;
  elsif v_me in (select public.leave_approvers(p_school, p_staff, v_today)) then
    v_source := 'recorded';
    v_state := 'approved';
  else
    raise exception 'you do not approve this person''s leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;

  if p_starts is null or p_ends is null or p_ends < p_starts or p_ends > p_starts + 365
     or p_starts > v_today + 366
     or p_starts < v_today - (case when v_source = 'recorded' then 31 else 0 end) then
    raise exception 'leave starts today or within a year (an approver may record one from a month back), and lasts at most a year'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  if p_half is not null and (p_half not in ('first', 'second') or p_starts <> p_ends) then
    raise exception 'half a day is the first or the second half of one day'
      using errcode = 'check_violation', hint = 'leave_half';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'a note is at most 300 characters'
      using errcode = 'check_violation', hint = 'leave_note';
  end if;
  if not exists (
    select 1 from public.leave_types t
    where t.id = p_type and t.school_id = p_school and t.retired_at is null
  ) then
    raise exception 'not one of the school''s leave types'
      using errcode = 'check_violation', hint = 'leave_type';
  end if;
  if v_staff.left_on is not null and v_staff.left_on < p_ends then
    raise exception 'the person has left the school by then'
      using errcode = 'check_violation', hint = 'leave_after_leaving';
  end if;

  -- Two applications at once for one person wait for each other; a second
  -- press that waited finds the first one's row.
  perform 1 from public.staff st where st.id = p_staff for no key update;
  select l.id into v_id from public.staff_leaves l
  where l.school_id = p_school and l.request_key = p_key;
  if found then
    return v_id;
  end if;
  if exists (
    select 1 from public.staff_leaves l
    where l.staff_id = p_staff and l.school_id = p_school and l.state in ('applied', 'approved')
      and daterange(l.starts_on, least(l.ends_on, coalesce(l.back_on - 1, l.ends_on)), '[]') && daterange(p_starts, p_ends, '[]')
  ) then
    raise exception 'already on leave, or waiting for leave, on some of those days'
      using errcode = 'check_violation', hint = 'leave_overlap';
  end if;
  if v_state = 'approved' and exists (
    select 1 from public.staff_absences a
    where a.staff_id = p_staff and a.school_id = p_school and a.withdrawn_at is null
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(p_starts, p_ends, '[]')
  ) then
    raise exception 'already marked away on some of those days'
      using errcode = 'check_violation', hint = 'leave_already_away';
  end if;

  insert into public.staff_leaves
    (school_id, staff_id, leave_type_id, starts_on, ends_on, half, note, source, state,
     applied_by, decided_by, decided_at, request_key)
  values
    (p_school, p_staff, p_type, p_starts, p_ends, p_half, v_note, v_source, v_state,
     v_me,
     case when v_state = 'approved' then v_me end,
     case when v_state = 'approved' then now() end,
     p_key)
  returning id into v_id;

  if v_state = 'approved' then
    perform public.leave_make_absence(v_id, v_me);
  end if;
  return v_id;
end;
$$;
revoke execute on function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid) from public, anon;
grant execute on function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid) to authenticated;
comment on function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid) is
  'Applies for leave (she herself, today up to a year ahead; it waits for whoever approves her leave), or records it for someone (an approver, from a month back; approved at once). A second press with the same key returns the same leave (the owner, 17 November 2026).';

-- She takes back an application nobody has decided yet.
create or replace function public.withdraw_leave(p_leave uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  if v_l.staff_id <> v_me then
    raise exception 'only she takes back her application'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.state = 'withdrawn' then
    return;
  end if;
  if v_l.state <> 'applied' then
    raise exception 'it has been decided; cancel it instead'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  update public.staff_leaves
     set state = 'withdrawn', ended_at = now(), ended_by = v_me
   where id = v_l.id;
end;
$$;
revoke execute on function public.withdraw_leave(uuid) from public, anon;
grant execute on function public.withdraw_leave(uuid) to authenticated;

-- Whoever approves her leave today approves or declines her application,
-- the first of them to decide settling it. Approved, it is an absence at
-- once. Declined, it carries an optional reason, which she reads.
create or replace function public.decide_leave(p_leave uuid, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  if v_me not in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today)) then
    raise exception 'you do not approve this person''s leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.state <> 'applied' then
    raise exception 'it has already been decided or taken back'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if p_approve is null or (v_reason is not null and (p_approve or char_length(v_reason) > 300)) then
    raise exception 'a reason goes with a decline, in at most 300 characters'
      using errcode = 'check_violation', hint = 'leave_reason';
  end if;

  if p_approve then
    if v_l.ends_on < v_today then
      raise exception 'that leave is over; record it instead'
        using errcode = 'check_violation', hint = 'leave_when';
    end if;
    perform 1 from public.staff st where st.id = v_l.staff_id for no key update;
    -- As apply_leave() checks: a sick day's leave may have come since she
    -- applied, and one day never counts twice.
    if exists (
      select 1 from public.staff_leaves o
      where o.staff_id = v_l.staff_id and o.school_id = v_l.school_id and o.id <> v_l.id
        and o.state in ('applied', 'approved')
        and daterange(o.starts_on, least(o.ends_on, coalesce(o.back_on - 1, o.ends_on)), '[]') && daterange(v_l.starts_on, v_l.ends_on, '[]')
    ) then
      raise exception 'already on leave, or waiting for leave, on some of those days'
        using errcode = 'check_violation', hint = 'leave_overlap';
    end if;
    if exists (
      select 1 from public.staff_absences a
      where a.staff_id = v_l.staff_id and a.school_id = v_l.school_id and a.withdrawn_at is null
        and daterange(a.starts_on, a.ends_on, '[]') && daterange(v_l.starts_on, v_l.ends_on, '[]')
    ) then
      raise exception 'she is already marked away on some of those days'
        using errcode = 'check_violation', hint = 'leave_already_away';
    end if;
    update public.staff_leaves
       set state = 'approved', decided_by = v_me, decided_at = now()
     where id = v_l.id;
    perform public.leave_make_absence(v_l.id, v_me);
  else
    update public.staff_leaves
       set state = 'declined', decided_by = v_me, decided_at = now(), decline_reason = v_reason
     where id = v_l.id;
  end if;
end;
$$;
revoke execute on function public.decide_leave(uuid, boolean, text) from public, anon;
grant execute on function public.decide_leave(uuid, boolean, text) to authenticated;
comment on function public.decide_leave(uuid, boolean, text) is
  'Approves or declines an application, by whoever approves her leave today; the first to decide settles it. Approved, it is an absence at once (the owner, 17 November 2026).';

-- Who may end an approved leave before its time, and when: she herself or
-- whoever approves her leave. A sick day's leave ends only when its absence
-- does ("I'm back", through withdraw_absence()), since one absence may have
-- made several. Once cover is arranged for days still to come, she ends it
-- herself only if she arranges her own cover, as withdraw_absence() asks;
-- her approver may at any time. Called only by the two functions below.
create or replace function public.leave_end_check(p_id uuid, p_me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_l public.staff_leaves;
  v_approver boolean;
begin
  select l.* into v_l from public.staff_leaves l where l.id = p_id;
  v_approver := p_me in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today));
  if v_l.staff_id <> p_me and not v_approver then
    raise exception 'only she or whoever approves her leave ends it'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.source = 'emergency' then
    raise exception 'a sick day ends when she says she is back'
      using errcode = 'check_violation', hint = 'leave_sick_day';
  end if;
  if not v_approver and v_l.absence_id is not null
     and exists (
       select 1 from public.substitutions s
       join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
       join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
       where s.absence_id = v_l.absence_id and s.cancelled_at is null
         and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata')
     )
     and not public.arranges_for_staff(v_l.school_id, v_l.staff_id, greatest(v_l.starts_on, v_today), v_l.ends_on) then
    raise exception 'cover is already arranged; ask whoever approves your leave'
      using errcode = 'check_violation', hint = 'leave_has_cover';
  end if;
end;
$$;
revoke execute on function public.leave_end_check(uuid, uuid) from public, anon, authenticated, service_role;

-- She, or whoever approves her leave, cancels an approved leave that has not
-- started: its absence ends and covers still to come are called off.
create or replace function public.cancel_leave(p_leave uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  perform public.leave_end_check(v_l.id, v_me);
  if v_l.state = 'cancelled' then
    return;
  end if;
  if v_l.state <> 'approved' then
    raise exception 'only an approved leave is cancelled'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if v_l.starts_on <= v_today then
    raise exception 'it has started; say she is back instead'
      using errcode = 'check_violation', hint = 'leave_started';
  end if;
  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = v_me
   where id = v_l.id;
  perform public.leave_end_absence(v_l.absence_id, v_me);
end;
$$;
revoke execute on function public.cancel_leave(uuid) from public, anon;
grant execute on function public.cancel_leave(uuid) to authenticated;

-- She is back today, before her leave ends: its absence ends, covers still
-- to come are called off, and the days from her return no longer count.
-- Back before today's first period, today does not count either; after it,
-- today does (school_day_begun()). A leave with no day left to give back is
-- cancelled when none of it was taken, and otherwise counts in full.
create or replace function public.leave_back_today(p_leave uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_back date;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  perform public.leave_end_check(v_l.id, v_me);
  if v_l.state <> 'approved' or v_l.back_on is not null then
    raise exception 'only an approved leave still running ends early'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if v_l.starts_on > v_today then
    raise exception 'it has not started; cancel it instead'
      using errcode = 'check_violation', hint = 'leave_not_started';
  end if;
  if v_l.ends_on < v_today then
    raise exception 'that leave is over'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  v_back := v_today + case when public.school_day_begun(v_l.school_id, now()) then 1 else 0 end;
  if v_l.starts_on >= v_back then
    update public.staff_leaves
       set state = 'cancelled', ended_at = now(), ended_by = v_me
     where id = v_l.id;
  elsif v_l.ends_on >= v_back then
    update public.staff_leaves
       set back_on = v_back, ended_at = now(), ended_by = v_me
     where id = v_l.id;
  end if;
  perform public.leave_end_absence(v_l.absence_id, v_me);
end;
$$;
revoke execute on function public.leave_back_today(uuid) from public, anon;
grant execute on function public.leave_back_today(uuid) to authenticated;

-- "Back after all" on the Cover page withdraws an absence. An absence her
-- approved leave made ends that leave (staff_absences_end_leave below), so
-- it is withdrawn only as the leave is ended: by herself or whoever approves
-- her leave, as leave_end_check() says, and never by someone who only
-- arranges her cover. Every other absence is withdrawn exactly as
-- 20261115060000 made it: by herself while no cover of a period still to
-- come is arranged, or by whoever arranges her cover at any time.
create or replace function public.withdraw_absence(p_absence uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_arranges boolean;
  v_covered boolean;
  v_leave uuid;
begin
  -- The caller is on the absence's school's staff before its row is locked.
  select public.my_staff_id(a.school_id) into v_me from public.staff_absences a where a.id = p_absence;
  if v_me is null then
    raise exception 'no such absence'
      using errcode = 'check_violation', hint = 'absence_unknown';
  end if;
  select a.* into v_a from public.staff_absences a where a.id = p_absence for update;
  if v_a.withdrawn_at is not null then
    return;
  end if;
  if v_a.ends_on < v_today then
    raise exception 'that absence is over'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;

  if v_a.source = 'leave' then
    select l.id into v_leave from public.staff_leaves l
    where l.absence_id = v_a.id and l.school_id = v_a.school_id
    limit 1;
    if v_leave is null then
      raise exception 'you do not arrange this teacher''s cover'
        using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
    end if;
    perform public.leave_end_check(v_leave, v_me);
  else
    v_arranges := public.arranges_for_staff(v_a.school_id, v_a.staff_id, greatest(v_a.starts_on, v_today), v_a.ends_on);
    select exists (
      select 1 from public.substitutions s
      join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
      join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
      where s.absence_id = v_a.id and s.cancelled_at is null
        and s.on_date + tp.starts_at > v_now
    ) into v_covered;

    if v_a.staff_id = v_me and not v_arranges then
      if v_covered then
        raise exception 'cover is already arranged; ask whoever arranged it'
          using errcode = 'check_violation', hint = 'absence_has_cover';
      end if;
    elsif not v_arranges then
      raise exception 'you do not arrange this teacher''s cover'
        using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
    end if;
  end if;

  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'absence_withdrawn'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.absence_id = v_a.id and s.cancelled_at is null
     and s.on_date + tp.starts_at > v_now;

  update public.staff_absences
     set withdrawn_at = now(), withdrawn_by = v_me
   where id = v_a.id;
end;
$$;
revoke execute on function public.withdraw_absence(uuid) from public, anon;
grant execute on function public.withdraw_absence(uuid) to authenticated;
comment on function public.withdraw_absence(uuid) is
  'She is back from now: by herself while no cover of a later period is arranged, or by whoever arranges her cover at any time, cancelling the covers still to come. Covers already taught stay and count. An absence her approved leave made is withdrawn only by herself or whoever approves her leave, as ending the leave (leave_end_check()).';

-- The admin sets one person's days of one yearly type for a leave year, and
-- the days they took before the school used Rahat.
create or replace function public.set_leave_staff_days(
  p_school uuid,
  p_staff uuid,
  p_type uuid,
  p_year_starts_on date,
  p_days numeric,
  p_taken_before numeric
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
begin
  if v_me is null or not public.is_admin(p_school) then
    raise exception 'only the admin sets a person''s days'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school and st.role <> 'admin') then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'leave_not_staff';
  end if;
  if not exists (select 1 from public.leave_types t where t.id = p_type and t.school_id = p_school and t.allowance = 'year') then
    raise exception 'not one of the school''s leave types with days a year'
      using errcode = 'check_violation', hint = 'leave_type';
  end if;
  if p_year_starts_on is null or p_year_starts_on <> public.leave_year_start(p_school, p_year_starts_on) then
    raise exception 'a leave year starts on its first day'
      using errcode = 'check_violation', hint = 'leave_year';
  end if;
  if (p_days is not null and (p_days < 0 or p_days > 366 or p_days * 2 <> trunc(p_days * 2)))
     or p_taken_before is null or p_taken_before < 0 or p_taken_before > 366
     or p_taken_before * 2 <> trunc(p_taken_before * 2) then
    raise exception 'days are whole or half, from 0 to 366'
      using errcode = 'check_violation', hint = 'leave_days';
  end if;
  insert into public.leave_staff_days (school_id, staff_id, leave_type_id, year_starts_on, days, taken_before, updated_by)
  values (p_school, p_staff, p_type, p_year_starts_on, p_days, p_taken_before, v_me)
  on conflict (staff_id, leave_type_id, year_starts_on)
  do update set days = excluded.days, taken_before = excluded.taken_before,
                updated_at = now(), updated_by = excluded.updated_by;
end;
$$;
revoke execute on function public.set_leave_staff_days(uuid, uuid, uuid, date, numeric, numeric) from public, anon;
grant execute on function public.set_leave_staff_days(uuid, uuid, uuid, date, numeric, numeric) to authenticated;

-- ─── §8 a sick day is leave by itself, and "I'm back" gives days back ───────

-- An absence she says she can't come for, or an in-charge marks, starting on
-- the day it is reported, is a sick day and becomes leave by itself, unless it
-- is for training or school duty (decision 3). An absence reported for a later
-- day is planned, not a sick day: the screens send it to apply_leave() as an
-- application.
--
-- What a school day of sick-day leave counts is worked out here and nowhere
-- else, from the union of every period she is away that day, whatever number
-- or kind of reports made it up: every period of the day's bell times is a
-- whole day, some periods are half a day, none is nothing. A period counts
-- when one of her absences that day covers it (a whole-day absence covers
-- them all) and it began before she came back from that absence, if she did.
-- So one report ticking every period is a whole day; Periods 1 to 4, then 5
-- to 8, are a whole day; Periods 1 and 2, then Period 3, are half a day; and
-- back at 10 am from "I can't come today", having missed the first periods,
-- is half a day. A day with no bell times is a whole day when a whole-day
-- absence of hers stands, or she came back after 8 am (school_day_begun()'s
-- start for a school with none). Training and school duty, and absences
-- reported for a later day, are never counted; the absences an approved leave
-- made are, and what that leave already counts of the day is taken off, so
-- an approved half day and a sick afternoon make one whole day.
create or replace function public.leave_sick_day_target(p_school uuid, p_staff uuid, p_day date) returns numeric
language sql stable security definer set search_path = '' as $$
  with periods as (
    select tp.id, tp.starts_at
    from public.timetable_periods tp
    join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
    where tp.school_id = p_school and p_day between s.starts_on and s.ends_on
  ),
  away as (
    select a.period_ids, a.withdrawn_at
    from public.staff_absences a
    where a.school_id = p_school and a.staff_id = p_staff
      and p_day between a.starts_on and a.ends_on
      and coalesce(a.reason, '') not in ('training', 'school_duty')
      and (a.source = 'leave'
           or (a.source in ('self', 'in_charge')
               and a.starts_on <= (a.created_at at time zone 'Asia/Kolkata')::date))
  ),
  charge as (
    select case
      when not exists (select 1 from periods) then
        case when exists (
          select 1 from away w
          where w.period_ids is null
            and (w.withdrawn_at is null or p_day + time '08:00' <= (w.withdrawn_at at time zone 'Asia/Kolkata'))
        ) then 1.0 else 0.0 end
      else (
        select case when bool_and(x.missed) then 1.0 when bool_or(x.missed) then 0.5 else 0.0 end
        from (
          select exists (
            select 1 from away w
            where (w.period_ids is null or p.id = any (w.period_ids))
              and (w.withdrawn_at is null or p_day + p.starts_at <= (w.withdrawn_at at time zone 'Asia/Kolkata'))
          ) as missed
          from periods p
        ) x
      )
    end as amount
  )
  select greatest(0.0, (select amount from charge) - coalesce((
    select sum(c.amount)
    from public.leave_counted_days(p_school, p_staff, p_day, p_day) c
    join public.staff_leaves l on l.id = c.leave_id
    where l.source <> 'emergency'
  ), 0.0));
$$;
revoke execute on function public.leave_sick_day_target(uuid, uuid, date) from public, anon, authenticated, service_role;

-- Makes her sick-day leave on each school day from p_from to p_to count what
-- leave_sick_day_target() says, and nothing else does. First what is too
-- much (she came back, or one of two reports was taken back): single-day
-- sick-day leaves of that day are cancelled, the absence's own first and
-- then the latest, until it no longer counts more. Then what is missing:
-- each day's shortfall is taken from the first paid type in the school's
-- order that still has the day (or half day) left in its leave year, else it
-- is leave without pay; whole days in a row from one type make one leave,
-- and half a day is a leave of its own (half 'periods'). What it makes
-- belongs to p_absence. Called only by the two triggers below.
create or replace function public.leave_settle_sick_days(p_absence uuid, p_from date, p_to date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_a record;
  v_day date;
  v_target numeric;
  v_counted numeric;
  v_need numeric;
  v_half text;
  v_type uuid;
  v_unpaid uuid;
  v_run_type uuid;
  v_run_half text;
  v_run_start date;
  v_run_end date;
  v_left_of jsonb := '{}';
  v_key text;
  v_yr date;
  v_left numeric;
  v_t record;
  v_r record;
begin
  select a.* into v_a from public.staff_absences a where a.id = p_absence;
  select t.id into v_unpaid from public.leave_types t
  where t.school_id = v_a.school_id and t.built_in_key = 'without_pay';

  -- Too much first, so what is left of each type below counts it.
  v_day := p_from;
  while v_day <= p_to loop
    if public.school_open_on(v_a.school_id, v_day) then
      v_target := public.leave_sick_day_target(v_a.school_id, v_a.staff_id, v_day);
      select coalesce(sum(c.amount), 0.0) into v_counted
      from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_day, v_day) c
      join public.staff_leaves l on l.id = c.leave_id
      where l.source = 'emergency';
      for v_r in
        select l.id, c.amount
        from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_day, v_day) c
        join public.staff_leaves l on l.id = c.leave_id
        where l.source = 'emergency' and l.starts_on = l.ends_on
        order by (l.absence_id is not distinct from p_absence) desc, l.applied_at desc, l.id desc
      loop
        exit when v_counted <= v_target;
        update public.staff_leaves
           set state = 'cancelled', ended_at = now(), ended_by = coalesce(v_a.withdrawn_by, v_a.reported_by)
         where id = v_r.id;
        v_counted := v_counted - v_r.amount;
      end loop;
    end if;
    v_day := v_day + 1;
  end loop;

  v_day := p_from;
  while v_day <= p_to loop
    if public.school_open_on(v_a.school_id, v_day) then
      v_type := null;
      select greatest(0.0, public.leave_sick_day_target(v_a.school_id, v_a.staff_id, v_day) - coalesce(sum(c.amount), 0.0))
        into v_need
      from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_day, v_day) c
      join public.staff_leaves l on l.id = c.leave_id
      where l.source = 'emergency';
      v_half := case when v_need < 1.0 then 'periods' end;
      if v_need > 0 then
        v_yr := public.leave_year_start(v_a.school_id, v_day);
        for v_t in
          select t.id, coalesce(sd.days, t.days) as allowed, coalesce(sd.taken_before, 0) as before
          from public.leave_types t
          left join public.leave_staff_days sd
            on sd.leave_type_id = t.id and sd.staff_id = v_a.staff_id and sd.year_starts_on = v_yr
          where t.school_id = v_a.school_id and t.emergency_order is not null and t.retired_at is null
          order by t.emergency_order
        loop
          -- What is left of a type in a leave year, counted once and then kept
          -- as these days are taken from it.
          v_key := v_t.id::text || ':' || v_yr::text;
          if not v_left_of ? v_key then
            select v_t.allowed - v_t.before - coalesce(sum(c.amount), 0) into v_left
            from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_yr, public.leave_year_end(v_a.school_id, v_yr)) c
            where c.leave_type_id = v_t.id;
            v_left_of := v_left_of || jsonb_build_object(v_key, v_left);
          end if;
          v_left := (v_left_of ->> v_key)::numeric;
          if v_left >= v_need then
            v_type := v_t.id;
            v_left_of := v_left_of || jsonb_build_object(v_key, v_left - v_need);
            exit;
          end if;
        end loop;
        v_type := coalesce(v_type, v_unpaid);
      end if;
      -- Whole days in a row from one type make one leave; half a day is a
      -- leave of its own, and a day that needs nothing ends the run.
      if v_type is not null and v_run_start is not null and v_run_type = v_type
         and v_half is null and v_run_half is null then
        v_run_end := v_day;
      else
        if v_run_start is not null then
          insert into public.staff_leaves
            (school_id, staff_id, leave_type_id, starts_on, ends_on, half, source, state,
             applied_by, decided_at, absence_id, request_key)
          values
            (v_a.school_id, v_a.staff_id, v_run_type, v_run_start, v_run_end,
             v_run_half, 'emergency', 'approved',
             v_a.reported_by, now(), v_a.id, gen_random_uuid());
        end if;
        v_run_type := v_type;
        v_run_half := v_half;
        v_run_start := case when v_type is null then null else v_day end;
        v_run_end := v_run_start;
      end if;
    end if;
    v_day := v_day + 1;
  end loop;
  if v_run_start is not null then
    insert into public.staff_leaves
      (school_id, staff_id, leave_type_id, starts_on, ends_on, half, source, state,
       applied_by, decided_at, absence_id, request_key)
    values
      (v_a.school_id, v_a.staff_id, v_run_type, v_run_start, v_run_end,
       v_run_half, 'emergency', 'approved',
       v_a.reported_by, now(), v_a.id, gen_random_uuid());
  end if;
end;
$$;
revoke execute on function public.leave_settle_sick_days(uuid, date, date) from public, anon, authenticated, service_role;

-- A sick day reported: its days are settled.
create or replace function public.staff_absences_make_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.source in ('self', 'in_charge') and coalesce(new.reason, '') not in ('training', 'school_duty')
     and new.starts_on <= (new.created_at at time zone 'Asia/Kolkata')::date then
    perform public.leave_settle_sick_days(new.id, new.starts_on, new.ends_on);
  end if;
  return null;
end;
$$;
revoke execute on function public.staff_absences_make_leave() from public, anon, authenticated, service_role;

create trigger staff_absences_make_leave after insert on public.staff_absences
  for each row execute function public.staff_absences_make_leave();

-- "I'm back". An approved leave the absence came from (applied for or
-- recorded) counts the days it was approved for, up to her return: from the
-- day she came back, or the day after when that day's first period had begun
-- (school_day_begun()); one that had not started by then is cancelled. A
-- sick day's leave counts what she missed instead: a run of whole days stops
-- at the day she came back (or goes, if it starts then or later), and that
-- day and the rest of the absence are settled again from every period she is
-- away (leave_settle_sick_days()), which also takes back what another
-- report's leave no longer needs. A leave already ended by its own functions
-- is left as it is.
create or replace function public.staff_absences_end_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date;
  v_back date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date
    + case when public.school_day_begun(new.school_id, new.withdrawn_at) then 1 else 0 end;
begin
  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and back_on is null and starts_on >= v_back;
  update public.staff_leaves
     set back_on = v_back, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and back_on is null and starts_on < v_back and ends_on >= v_back;

  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source = 'emergency'
     and state = 'approved' and back_on is null and starts_on < ends_on and starts_on >= v_day;
  update public.staff_leaves
     set back_on = v_day, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source = 'emergency'
     and state = 'approved' and back_on is null and starts_on < v_day and ends_on >= v_day;
  if v_day <= new.ends_on
     and (new.source = 'leave'
          or (new.source in ('self', 'in_charge') and coalesce(new.reason, '') not in ('training', 'school_duty')
              and new.starts_on <= (new.created_at at time zone 'Asia/Kolkata')::date)) then
    perform public.leave_settle_sick_days(new.id, greatest(new.starts_on, v_day), new.ends_on);
  end if;
  return null;
end;
$$;
revoke execute on function public.staff_absences_end_leave() from public, anon, authenticated, service_role;

create trigger staff_absences_end_leave after update of withdrawn_at on public.staff_absences
  for each row when (old.withdrawn_at is null and new.withdrawn_at is not null)
  execute function public.staff_absences_end_leave();
