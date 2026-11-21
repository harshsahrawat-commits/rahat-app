-- Re-checking what depends on a change, first case: a cover on a day the
-- school calendar later closes (docs/groundwork-plan.md, section 3, C1;
-- docs/recheck.md).
--
-- WHY THIS EXISTS. On Monday the Arrangement in-charge confirms Ms Rao to
-- cover Mr Mehta's Period 4 Maths in 4-A on Friday. On Wednesday the admin
-- closes Friday for Classes 1 to 5. Nothing happens to the cover: Rahat stops
-- counting it (#870), but it still stands, and the Cover page for Friday
-- lists no lessons, so nobody can call it off (#868). With this migration the
-- in-charge gets one card the moment the admin saves the change: "Friday 27
-- November is now closed for Class 4. Call off Ms Rao's cover of 4-A, Period
-- 4?" One tap calls it off and tells Ms Rao and Mr Mehta. Nothing changes
-- without that tap. If the admin takes the holiday back, a card nobody
-- answered is withdrawn, and a cover called off through one is offered back.
--
-- WHAT IT DOES.
--   §1 A cover called off because the school is closed keeps its own reason,
--      school_closed, so the screens can say why.
--   §2 class_open_on(): lib/calendar/days.ts's schoolDayIn() for one Class,
--      as school_open_on() is for the school as a whole, kept equal by a
--      test in the tenant suite. calendar_closes_lesson(): the calendar
--      closes every Section of a lesson's group on a day (lessonsOn() in
--      lib/timetable/cover-day.ts: a lesson is taught while any of its
--      Sections is at school).
--   §3 recheck_cards: the record of what was raised. One card for each cover
--      a change reached, with the step proposed (call_off, or put_back once
--      the change is taken back) and what became of it: open, done, kept,
--      withdrawn (Rahat closed it: the change was taken back, the cover ended
--      some other way, or its period passed) or lapsed (a kept card whose
--      change was taken back, so a later closure asks again). Read by
--      whoever arranges cover for the lesson's Section, decided as they read,
--      so a new in-charge sees the cards of the old one. Nobody writes it
--      directly.
--   §4 recheck_covers(): works the cards out again from the covers and the
--      calendar as they stand, so it can run any number of times. Deferred
--      triggers on calendar_days, calendar_day_classes and calendar_weeks call
--      it once for the school when the transaction that changed the calendar
--      commits, however many rows it changed and however it was changed
--      (School set-up, the year planner, the Rahat bar), so the card is there
--      as soon as the change is.
--   §5 answer_recheck(): Call off, Put back or Keep, by whoever arranges
--      cover for the lesson. Put back confirms the same cover again through
--      confirm_cover(), which checks again that the teacher is away and the
--      one covering is present and free.
--   §6 recheck_all(): every school's cards, for Rahat's clock each hour, the
--      safety net for a card whose period has passed.
--
-- WHO READS AND WRITES. Cards: whoever arranges cover for the lesson's
-- Section reads them; only the functions write them. The functions in §2
-- and §4 are called by other functions and triggers only.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a new reason, new
-- functions, a new table and triggers that write only that table. The
-- deployed Cover reader treats a reason it does not know as "called off"
-- (app/[school]/cover/read.ts), and nothing deployed writes school_closed.
--
-- REVERSE: supabase/reverse/20261121150000_recheck_covers_on_closed_days.sql.

set lock_timeout = '10s';

-- ─── §1 a cover's own reason ────────────────────────────────────────────────

alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed'));

-- ─── §2 whether a Class is open, and whether the calendar closes a lesson ───

-- Whether the school is open on a day for one Class: schoolDayIn(calendars,
-- day, class) of lib/calendar/days.ts. A session with no whole-school week
-- keeps Rahat's old rule (Sundays off). Otherwise a holiday or working day
-- that reaches the Class decides, the narrowest first: one for chosen
-- Classes before one for the whole school, then the shorter, then the later
-- added; then Sunday is off, and a Saturday follows the Class's own week, or
-- the school's.
create or replace function public.class_open_on(p_school uuid, p_class_level uuid, p_day date) returns boolean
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
  own_wk as (
    select w.saturdays from public.calendar_weeks w
    where w.school_id = p_school and w.session_id = (select id from sess)
      and w.class_level_id = p_class_level and w.removed_at is null
    order by w.created_at desc
    limit 1
  ),
  rule as (
    select d.kind from public.calendar_days d
    where d.school_id = p_school and d.session_id = (select id from sess)
      and d.removed_at is null
      and d.kind in ('closed', 'open')
      and p_day between d.starts_on and d.ends_on
      and (d.whole_school or exists (
        select 1 from public.calendar_day_classes c
        where c.day_id = d.id and c.school_id = d.school_id and c.class_level_id = p_class_level))
    order by d.whole_school, (d.ends_on - d.starts_on), d.created_at desc, d.starts_on
    limit 1
  )
  select case
    when not exists (select 1 from wk) then extract(isodow from p_day) <> 7
    when exists (select 1 from rule) then (select r.kind from rule r) = 'open'
    when extract(isodow from p_day) = 7 then false
    when extract(isodow from p_day) = 6 then
      case coalesce((select o.saturdays from own_wk o), (select w.saturdays from wk w))
        when 'all' then true
        when 'none' then false
        when 'second_fourth_off' then ceil(extract(day from p_day) / 7.0) not in (2, 4)
        when 'first_third_off' then ceil(extract(day from p_day) / 7.0) not in (1, 3)
        else true
      end
    else true
  end;
$$;
revoke execute on function public.class_open_on(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.class_open_on(uuid, uuid, date) is
  'Whether the school is open on a day for one Class: the rule of lib/calendar/days.ts for that Class, which a test keeps equal.';

-- Whether the school calendar closes every Section of a lesson's group on a
-- day. A lesson whose group has no Sections is never closed by the calendar,
-- as lessonsOn() keeps it.
create or replace function public.calendar_closes_lesson(p_lesson uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.lessons l
      join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
      where l.id = p_lesson
    )
    and not exists (
      select 1 from public.lessons l
      join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
      join public.sections sec on sec.id = gs.section_id and sec.school_id = gs.school_id
      where l.id = p_lesson and public.class_open_on(l.school_id, sec.class_level_id, p_day)
    );
$$;
revoke execute on function public.calendar_closes_lesson(uuid, date) from public, anon, authenticated, service_role;
comment on function public.calendar_closes_lesson(uuid, date) is
  'Whether the school calendar closes every Section of a lesson''s group on a day, so the lesson is not taught then.';

-- ─── §3 the record of what was raised ───────────────────────────────────────

create table public.recheck_cards (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- What changed: a day of the school calendar. A Section and a person come
  -- with C3 and C4.
  change_kind text not null,
  -- What stood on it: a cover.
  flow text not null,
  substitution_id uuid,
  -- The day it is about, for the card's order and its date.
  on_date date not null,
  -- The step proposed: call it off, or, once the change is taken back, put
  -- it back.
  step text not null,
  state text not null default 'open',
  raised_at timestamptz not null default now(),
  -- Done or kept: who answered, and when.
  answered_at timestamptz,
  answered_by uuid,
  -- Withdrawn or lapsed: when Rahat closed it.
  closed_at timestamptz,
  unique (id, school_id),
  foreign key (substitution_id, school_id) references public.substitutions (id, school_id),
  foreign key (answered_by, school_id) references public.staff (id, school_id),
  constraint recheck_cards_change_kind_check check (change_kind in ('day')),
  constraint recheck_cards_flow_check check (flow = 'cover' and substitution_id is not null),
  constraint recheck_cards_step_check check (step in ('call_off', 'put_back')),
  -- A lapsed card was kept first, so it keeps who kept it.
  constraint recheck_cards_state_check check (
    (state = 'open' and answered_at is null and answered_by is null and closed_at is null)
    or (state in ('done', 'kept') and answered_at is not null and answered_by is not null and closed_at is null)
    or (state = 'withdrawn' and answered_at is null and answered_by is null and closed_at is not null)
    or (state = 'lapsed' and answered_at is not null and answered_by is not null and closed_at is not null)
  )
);
comment on table public.recheck_cards is
  'A card Rahat raised because something a cover stood on changed: the step proposed, and what became of it (docs/recheck.md). Read by whoever arranges cover for the lesson''s Section; written only by recheck_covers() and answer_recheck().';

alter table public.recheck_cards enable row level security;
-- Raised once: one open card per cover and step.
create unique index recheck_cards_open_uq on public.recheck_cards (substitution_id, step) where state = 'open';
create index recheck_cards_school_idx on public.recheck_cards (school_id, state, on_date);
create index recheck_cards_substitution_idx on public.recheck_cards (substitution_id, school_id);
create index recheck_cards_answered_by_idx on public.recheck_cards (answered_by, school_id);

-- Whether the signed-in person arranges cover for a cover's lesson: the rule
-- cancel_cover() asks, for the cards' read.
create or replace function public.arranges_for_cover(p_substitution uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.substitutions s
    where s.id = p_substitution and public.arranges_for_lesson(s.lesson_id)
  );
$$;
revoke execute on function public.arranges_for_cover(uuid) from public, anon;
grant execute on function public.arranges_for_cover(uuid) to authenticated;
comment on function public.arranges_for_cover(uuid) is
  'Whether the signed-in person arranges cover for the Section of a cover''s lesson.';

revoke all on public.recheck_cards from anon, authenticated, service_role;
grant select on public.recheck_cards to authenticated;

create policy recheck_cards_arranger_read on public.recheck_cards for select to authenticated
  using (public.is_school_staff(school_id) and public.arranges_for_cover(substitution_id));

-- ─── §4 working the cards out again ─────────────────────────────────────────

-- From the covers and the calendar as they stand: raised once, withdrawn or
-- lapsed when what raised them is gone. Returns what it did, as counts.
create or replace function public.recheck_covers(p_school uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_raised int;
  v_withdrawn int;
  v_lapsed int;
  v_back int;
  v_back_withdrawn int;
begin
  -- A live cover whose period has not ended, on a day the calendar now
  -- closes for its lesson: ask whoever arranges it, unless a card is open or
  -- they already chose to keep it.
  insert into public.recheck_cards (school_id, change_kind, flow, substitution_id, on_date, step)
  select s.school_id, 'day', 'cover', s.id, s.on_date, 'call_off'
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where s.school_id = p_school and s.cancelled_at is null
     and s.on_date + tp.ends_at > v_now
     and public.calendar_closes_lesson(s.lesson_id, s.on_date)
     and not exists (
       select 1 from public.recheck_cards c
        where c.substitution_id = s.id and c.step = 'call_off' and c.state in ('open', 'kept'))
  on conflict (substitution_id, step) where state = 'open' do nothing;
  get diagnostics v_raised = row_count;

  -- An open Call off whose cover ended another way, whose day is open again,
  -- or whose period passed with nobody answering: nothing left to ask.
  update public.recheck_cards c
     set state = 'withdrawn', closed_at = now()
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where c.school_id = p_school and c.state = 'open' and c.step = 'call_off'
     and s.id = c.substitution_id and s.school_id = c.school_id
     and (s.cancelled_at is not null
          or s.on_date + tp.ends_at <= v_now
          or not public.calendar_closes_lesson(s.lesson_id, s.on_date));
  get diagnostics v_withdrawn = row_count;

  -- A kept cover whose day is open again: the choice was about a closure
  -- that is gone, so a later one asks again. A kept card for a day gone by
  -- stays as it is, so the cards asked about here do not grow with time.
  update public.recheck_cards c
     set state = 'lapsed', closed_at = now()
    from public.substitutions s
   where c.school_id = p_school and c.state = 'kept' and c.step = 'call_off'
     and c.on_date >= v_now::date
     and s.id = c.substitution_id and s.school_id = c.school_id
     and not public.calendar_closes_lesson(s.lesson_id, s.on_date);
  get diagnostics v_lapsed = row_count;

  -- A cover called off because the school was closed, whose day is open
  -- again, its lesson still taught that day, its period still to come, its
  -- teacher still away, and no cover arranged for that lesson and day since:
  -- offer it back, once. The lesson is taught that day as confirm_cover()
  -- asks it before it raises cover_lesson_not_that_day: its weekday, within
  -- its dates, its group not closed by then. Its teacher is still away as
  -- confirm_cover() asks it before it raises cover_teacher_present: the
  -- absence the cover was arranged for stands, and it is the absence of the
  -- teacher the lesson names now, since the admin can give a lesson not yet
  -- taught to another teacher in place (changeLesson()). An absence's days
  -- and periods, and a lesson's day and period, never change. A lesson the
  -- admin ended or gave to someone else meanwhile is not offered back, since
  -- Put back would be refused every time. A cover
  -- arranged since, standing or called off, speaks for the lesson instead,
  -- so a cover the in-charge replaced is never offered back, and one lesson
  -- never gets two cards. One cover stands per lesson and day
  -- (substitutions_live_uq), so one arranged since was confirmed at or after
  -- this one was called off, as the cover news reads it (news.ts).
  insert into public.recheck_cards (school_id, change_kind, flow, substitution_id, on_date, step)
  select s.school_id, 'day', 'cover', s.id, s.on_date, 'put_back'
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.staff_absences a on a.id = s.absence_id and a.school_id = s.school_id
   where s.school_id = p_school and s.cancelled_why = 'school_closed'
     and s.on_date + tp.starts_at > v_now
     and extract(isodow from s.on_date) = l.weekday
     and s.on_date >= l.valid_from
     and (l.valid_to is null or s.on_date <= l.valid_to)
     and (g.closed_on is null or s.on_date < g.closed_on)
     and a.withdrawn_at is null
     and a.staff_id = l.staff_id
     and not public.calendar_closes_lesson(s.lesson_id, s.on_date)
     and not exists (
       select 1 from public.substitutions live
        where live.lesson_id = s.lesson_id and live.on_date = s.on_date and live.id <> s.id
          and (live.cancelled_at is null or live.confirmed_at >= s.cancelled_at))
     and not exists (
       select 1 from public.recheck_cards c
        where c.substitution_id = s.id and c.step = 'put_back' and c.state in ('open', 'done', 'kept'))
  on conflict (substitution_id, step) where state = 'open' do nothing;
  get diagnostics v_back = row_count;

  -- An open Put back whose day closed again, whose lesson is no longer
  -- taught that day, whose lesson someone now covers or had a cover
  -- arranged since, whose teacher is back or no longer teaches the lesson,
  -- or whose period has begun.
  update public.recheck_cards c
     set state = 'withdrawn', closed_at = now()
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.staff_absences a on a.id = s.absence_id and a.school_id = s.school_id
   where c.school_id = p_school and c.state = 'open' and c.step = 'put_back'
     and s.id = c.substitution_id and s.school_id = c.school_id
     and (s.on_date + tp.starts_at <= v_now
          or extract(isodow from s.on_date) <> l.weekday
          or s.on_date < l.valid_from
          or (l.valid_to is not null and s.on_date > l.valid_to)
          or (g.closed_on is not null and s.on_date >= g.closed_on)
          or a.withdrawn_at is not null
          or a.staff_id <> l.staff_id
          or public.calendar_closes_lesson(s.lesson_id, s.on_date)
          or exists (
            select 1 from public.substitutions live
             where live.lesson_id = s.lesson_id and live.on_date = s.on_date and live.id <> s.id
               and (live.cancelled_at is null or live.confirmed_at >= s.cancelled_at)));
  get diagnostics v_back_withdrawn = row_count;

  return jsonb_build_object(
    'raised', v_raised, 'withdrawn', v_withdrawn + v_back_withdrawn, 'lapsed', v_lapsed, 'offered_back', v_back);
end;
$$;
revoke execute on function public.recheck_covers(uuid) from public, anon, authenticated, service_role;
comment on function public.recheck_covers(uuid) is
  'Works out a school''s cards for covers on days the calendar closes, from the covers and the calendar as they stand: raised once, withdrawn or lapsed when what raised them is gone, and a cover called off for a closure offered back when the day opens again.';

-- When the transaction that changed the calendar commits, however it was
-- changed. Deferred, so a day replaced by another (the old one removed, the
-- new one and its Classes added) is read once it is whole, and a Call off
-- the in-charge kept is not lapsed and asked again in between.
--
-- Once per school, not once per row. A constraint trigger fires for every
-- row, and a year's holidays saved for a dozen Classes touch hundreds of
-- rows, each of which would work every cover out again at commit. So each
-- row changed marks its school as waiting (the 'mark' triggers, at once),
-- and the first deferred firing for that school does the work and clears
-- the mark; the rest find nothing waiting. A change made after the
-- deferred triggers have fired (set constraints all immediate) marks the
-- school again. The mark is a setting local to the transaction, so it
-- never outlives it.
create or replace function public.calendar_recheck_covers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_mark text;
begin
  if tg_op = 'DELETE' then
    v_school := old.school_id;
  else
    v_school := new.school_id;
  end if;
  v_mark := 'rahat.recheck_' || replace(v_school::text, '-', '');
  if tg_argv[0] = 'mark' then
    perform set_config(v_mark, 'waiting', true);
  elsif current_setting(v_mark, true) = 'waiting' then
    perform set_config(v_mark, '', true);
    perform public.recheck_covers(v_school);
  end if;
  return null;
end;
$$;
revoke execute on function public.calendar_recheck_covers() from public, anon, authenticated, service_role;
comment on function public.calendar_recheck_covers() is
  'Trigger: works out the school''s cover cards again when a change to its calendar commits.';

create trigger calendar_days_recheck_mark
  after insert or update on public.calendar_days
  for each row execute function public.calendar_recheck_covers('mark');
create trigger calendar_day_classes_recheck_mark
  after insert or delete on public.calendar_day_classes
  for each row execute function public.calendar_recheck_covers('mark');
create trigger calendar_weeks_recheck_mark
  after insert or update on public.calendar_weeks
  for each row execute function public.calendar_recheck_covers('mark');
create constraint trigger calendar_days_recheck_covers
  after insert or update on public.calendar_days
  deferrable initially deferred
  for each row execute function public.calendar_recheck_covers('run');
create constraint trigger calendar_day_classes_recheck_covers
  after insert or delete on public.calendar_day_classes
  deferrable initially deferred
  for each row execute function public.calendar_recheck_covers('run');
create constraint trigger calendar_weeks_recheck_covers
  after insert or update on public.calendar_weeks
  deferrable initially deferred
  for each row execute function public.calendar_recheck_covers('run');

-- ─── §5 answering a card ────────────────────────────────────────────────────

-- call_off: the cover is called off as school_closed. put_back: the same
-- cover is confirmed again (confirm_cover() checks it all again). keep: the
-- cover stays as it is, or stays called off. Returns the cover put back.
create or replace function public.answer_recheck(p_card uuid, p_choice text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_me uuid;
  v_new uuid;
begin
  select c.id, c.school_id, c.step, c.state, s.id as cover_id, s.lesson_id, s.on_date, s.kind, s.staff_id,
         s.cancelled_at, tp.starts_at, tp.ends_at, l.weekday, l.valid_from, l.valid_to, g.closed_on,
         l.staff_id as teacher_id, a.staff_id as away_id, a.withdrawn_at as back_at
    into v
    from public.recheck_cards c
    join public.substitutions s on s.id = c.substitution_id and s.school_id = c.school_id
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.staff_absences a on a.id = s.absence_id and a.school_id = s.school_id
   where c.id = p_card
   for update of c;
  if not found then
    raise exception 'no such card'
      using errcode = 'check_violation', hint = 'recheck_unknown';
  end if;
  v_me := public.my_staff_id(v.school_id);
  if v_me is null then
    raise exception 'no such card'
      using errcode = 'check_violation', hint = 'recheck_unknown';
  end if;
  if not public.arranges_for_lesson(v.lesson_id) then
    raise exception 'you do not arrange cover for this lesson''s Section'
      using errcode = 'insufficient_privilege', hint = 'cover_not_yours';
  end if;
  if p_choice is null or p_choice not in ('keep', v.step) then
    raise exception 'not an answer this card takes'
      using errcode = 'check_violation', hint = 'recheck_choice';
  end if;
  if v.state <> 'open' then
    raise exception 'this card is no longer open'
      using errcode = 'check_violation', hint = 'recheck_closed';
  end if;

  if p_choice = 'call_off' then
    if v.cancelled_at is not null or not public.calendar_closes_lesson(v.lesson_id, v.on_date) then
      raise exception 'this card is no longer open'
        using errcode = 'check_violation', hint = 'recheck_closed';
    end if;
    if v.on_date + v.ends_at <= (now() at time zone 'Asia/Kolkata') then
      raise exception 'that period is over'
        using errcode = 'check_violation', hint = 'cover_past';
    end if;
    -- Only while it still stands: one called off another way since the card
    -- was read keeps its own reason.
    update public.substitutions
       set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'school_closed'
     where id = v.cover_id and cancelled_at is null;
    if not found then
      raise exception 'this card is no longer open'
        using errcode = 'check_violation', hint = 'recheck_closed';
    end if;
  elsif p_choice = 'put_back' then
    -- What recheck_covers() would withdraw the card for, asked again here:
    -- the clock runs hourly, confirm_cover() would quietly replace a cover
    -- someone arranged on the Cover page meanwhile, and a cover arranged and
    -- called off meanwhile was the in-charge's later choice for the lesson.
    -- A lesson no longer taught that day, and a teacher back or no longer
    -- teaching the lesson, are settled here too, rather than by
    -- confirm_cover()'s cover_lesson_not_that_day or cover_teacher_present,
    -- so the card reads as settled and the screen leaves it out.
    if public.calendar_closes_lesson(v.lesson_id, v.on_date)
       or v.on_date + v.starts_at <= (now() at time zone 'Asia/Kolkata')
       or extract(isodow from v.on_date) <> v.weekday
       or v.on_date < v.valid_from
       or (v.valid_to is not null and v.on_date > v.valid_to)
       or (v.closed_on is not null and v.on_date >= v.closed_on)
       or v.back_at is not null
       or v.away_id <> v.teacher_id
       or exists (
         select 1 from public.substitutions live
          where live.lesson_id = v.lesson_id and live.on_date = v.on_date and live.id <> v.cover_id
            and (live.cancelled_at is null or live.confirmed_at >= v.cancelled_at)) then
      raise exception 'this card is no longer open'
        using errcode = 'check_violation', hint = 'recheck_closed';
    end if;
    select x into v_new
      from public.confirm_cover(
        v.school_id,
        jsonb_build_array(jsonb_build_object('lesson', v.lesson_id, 'on_date', v.on_date, 'kind', v.kind, 'staff', v.staff_id))
      ) x;
  end if;

  update public.recheck_cards
     set state = case when p_choice = 'keep' then 'kept' else 'done' end,
         answered_at = now(), answered_by = v_me
   where id = v.id;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v.school_id, v_me, 'substitution', v.cover_id, 'recheck.' || p_choice,
          jsonb_build_object('card', v.id, 'step', v.step, 'on_date', v.on_date, 'put_back_as', v_new));
  return v_new;
end;
$$;
revoke execute on function public.answer_recheck(uuid, text) from public, anon;
grant execute on function public.answer_recheck(uuid, text) to authenticated;
comment on function public.answer_recheck(uuid, text) is
  'Answers a card by whoever arranges cover for its lesson: call_off (the cover is called off as school_closed), put_back (the cover is confirmed again through confirm_cover()) or keep. Recorded in the ledger.';

-- ─── §6 every school, on Rahat's clock ──────────────────────────────────────

-- Each hour: closes the cards whose period passed unanswered, and raises any
-- a trigger could not (a change made with the triggers off). Counts only.
create or replace function public.recheck_all() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_one jsonb;
  v_total jsonb := jsonb_build_object('schools', 0, 'raised', 0, 'withdrawn', 0, 'lapsed', 0, 'offered_back', 0);
begin
  for v_school in
    select distinct s.school_id from public.substitutions s
     where s.on_date >= (now() at time zone 'Asia/Kolkata')::date
    union
    select distinct c.school_id from public.recheck_cards c
     where c.state = 'open'
        or (c.state = 'kept' and c.on_date >= (now() at time zone 'Asia/Kolkata')::date)
  loop
    v_one := public.recheck_covers(v_school);
    v_total := jsonb_build_object(
      'schools', (v_total->>'schools')::int + 1,
      'raised', (v_total->>'raised')::int + (v_one->>'raised')::int,
      'withdrawn', (v_total->>'withdrawn')::int + (v_one->>'withdrawn')::int,
      'lapsed', (v_total->>'lapsed')::int + (v_one->>'lapsed')::int,
      'offered_back', (v_total->>'offered_back')::int + (v_one->>'offered_back')::int);
  end loop;
  return v_total;
end;
$$;
revoke execute on function public.recheck_all() from public, anon, authenticated;
grant execute on function public.recheck_all() to service_role;
comment on function public.recheck_all() is
  'For Rahat''s clock, as service_role: works out every school''s cover cards again. Counts only.';
