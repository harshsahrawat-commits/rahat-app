-- The office can correct a child's last day once it is recorded (#1871).
--
-- WHY THIS EXISTS. Whoever admits children records the day a child leaves
-- (withdraw_student()), and that day was then fixed for good: Meera's 20
-- January typed as 10 January left her out of 3-B, her groups, her house and
-- her bus ten days early, moved the end of what her family can open and of
-- her fee months, and no screen could put it right. A member of staff's last
-- day has been open to correction since #921 (20261123120000).
--
-- WHAT IT DOES.
--   §1 student_last_days: one line for each last day written down, with who
--      wrote it, when, and, for a correction, the day before it and why. The
--      line in force also holds what the day ended, as it stood before
--      (ended), so a correction can give it back. Nobody reads that column.
--   §2 The five guards that keep these dates fixed step aside while Rahat
--      itself gives back what a last day ended (rahat.gives_back), and for no
--      write a person makes.
--   §3 left_child_leaves_groups() ends every subject membership that runs
--      past the last day. It passed over a whole-Section one that was to
--      begin after the day (#1838) and any that was to end by itself after
--      it, so both ran on past the child's last day. child_leaving_stands(),
--      the list before saving, counts the same ones.
--   §4 correct_last_day(): takes the leaving back as if it was never
--      recorded (child_leaving_taken_back()), then records it again on the
--      right day through withdraw_student(), so every check of the first
--      time is made again and everything ends on the new day. It answers with
--      what changed and with what could not come back: a bus seat taken
--      since, a group closed since. What someone changed after the leaving
--      was recorded stays as they left it.
--   §5 preview_last_day(): does the same and undoes it, so the page shows
--      exactly what the save will do, or its refusal, before anything is
--      saved.
-- Certificates, the UDISE+ mark and papers already sent are not touched, and
-- a planned Section move the leaving called off stays called off.
--
-- WHO READS AND WRITES. student_last_days: as child_leaving_notices, the
-- admin, the principal and whoever admits that child; written by these
-- functions alone. Both functions ask i_admit_child(), as withdraw_student().
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a new table, a new
-- trigger, new functions, and two functions and five triggers replaced under
-- the same names. The deployed app never sets rahat.gives_back and records a
-- leaving as before.
--
-- The reverse is supabase/reverse/20261226210000_a_childs_last_day_can_be_corrected.sql.

set lock_timeout = '10s';

-- ─── §1 the last days written down for a child ──────────────────────────────

create table public.student_last_days (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  admission_id uuid not null,
  last_day date not null,
  -- For a correction: the last day it replaces, and why.
  was_last_day date,
  why text,
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  -- What this day ended, as each row stood before it: subject groups (group:
  -- those the child was ticked into, and a whole Section's that had an end of
  -- its own), houses, clubs and teams (student_group), posts in them (post)
  -- and bus places (bus). After a correction that found no seat, also the day
  -- that journey really stopped (bus_stopped), and the closed groups and clubs
  -- the child was to join only after this day. Emptied once the day is
  -- corrected, so the line that has it is the one in force.
  ended jsonb,
  constraint student_last_days_why_check
    check ((was_last_day is null) = (why is null) and (why is null or (why = btrim(why) and char_length(why) between 1 and 200))),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (admission_id, student_id, school_id) references public.student_admissions(id, student_id, school_id) on delete cascade,
  foreign key (recorded_by, school_id) references public.staff(id, school_id) on delete set null (recorded_by)
);
create unique index student_last_days_in_force on public.student_last_days (admission_id) where ended is not null;
create index student_last_days_admission_idx on public.student_last_days (admission_id, student_id, school_id);
create index student_last_days_student_idx on public.student_last_days (student_id, school_id);
create index student_last_days_school_idx on public.student_last_days (school_id);
create index student_last_days_recorded_by_idx on public.student_last_days (recorded_by, school_id);
comment on table public.student_last_days is
  'Each last day written down for a child, with who, when and, for a correction, the day it replaces and why (#1871). Written only by Rahat''s own functions.';

alter table public.student_last_days enable row level security;
revoke all on public.student_last_days from anon, authenticated, service_role;
grant select (id, school_id, student_id, admission_id, last_day, was_last_day, why, recorded_by, recorded_at)
  on public.student_last_days to authenticated;
create policy student_last_days_staff_read on public.student_last_days for select to authenticated
  using (
    school_id in (select public.schools_i_read_leaving_children())
    and (
      school_id in (select public.schools_i_admin())
      or school_id in (select public.schools_i_principal())
      or student_id in (select public.children_i_admit())
    )
  );

-- A last day is recorded: remember what it is about to end. Its name sorts
-- before the triggers student_admissions_left_ends_..., so it runs first. An
-- admission entered in error never was, and has nothing to give back.
create function public.student_admissions_leaving_remembers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.student_last_days (school_id, student_id, admission_id, last_day, recorded_by, ended)
  values (new.school_id, new.student_id, new.id, new.left_on, public.my_staff_id(new.school_id), jsonb_build_object(
    'group', (select coalesce(jsonb_agg(to_jsonb(se)), '[]') from public.subject_enrollments se
               where se.student_id = new.student_id and se.school_id = new.school_id
                 and se.status = 'active' and se.teaching_group_id is not null
                 -- The whole Section's others were given their end by the leaving itself, just before this.
                 and case when se.source = 'chosen' then coalesce(se.valid_to, 'infinity'::date) >= new.left_on
                          else se.valid_to > new.left_on end),
    'student_group', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from public.student_group_members m
               where m.student_id = new.student_id and m.school_id = new.school_id
                 and coalesce(m.valid_to, 'infinity'::date) >= new.left_on),
    'post', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.student_group_posts p
               join public.student_group_members m on m.id = p.member_id and m.school_id = p.school_id
               where m.student_id = new.student_id and m.school_id = new.school_id
                 and coalesce(p.valid_to, 'infinity'::date) >= new.left_on),
    'bus', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.bus_places b
               where b.student_id = new.student_id and b.school_id = new.school_id
                 and coalesce(b.valid_to, 'infinity'::date) >= new.left_on)
  ));
  return null;
end;
$$;
revoke execute on function public.student_admissions_leaving_remembers() from public, anon, authenticated, service_role;
create trigger student_admissions_leaving_remembers
  after update of left_on on public.student_admissions
  for each row when (old.left_on is null and new.left_on is not null and new.entered_in_error_at is null)
  execute function public.student_admissions_leaving_remembers();

-- ─── §2 the guards step aside while Rahat gives back ────────────────────────
-- Only for Rahat's own functions: a write a person makes runs as one of the
-- three roles named here, whatever the setting says.

create or replace trigger student_admissions_guard
  before insert or update on public.student_admissions
  for each row when (not (coalesce(current_setting('rahat.gives_back', true), '') = 'on'
                          and current_user not in ('authenticated', 'anon', 'service_role')))
  execute function public.student_admissions_guard();
create or replace trigger enrollments_guard
  before insert or update on public.enrollments
  for each row when (not (coalesce(current_setting('rahat.gives_back', true), '') = 'on'
                          and current_user not in ('authenticated', 'anon', 'service_role')))
  execute function public.enrollments_guard();
create or replace trigger enrollments_follow
  after insert or update of valid_to, status on public.enrollments
  for each row when (not (coalesce(current_setting('rahat.gives_back', true), '') = 'on'
                          and current_user not in ('authenticated', 'anon', 'service_role')))
  execute function public.enrollments_follow();
create or replace trigger subject_enrollments_guard
  before insert or update on public.subject_enrollments
  for each row when (not (coalesce(current_setting('rahat.gives_back', true), '') = 'on'
                          and current_user not in ('authenticated', 'anon', 'service_role')))
  execute function public.subject_enrollments_guard();
create or replace trigger student_group_members_guard
  before insert or update on public.student_group_members
  for each row when (not (coalesce(current_setting('rahat.gives_back', true), '') = 'on'
                          and current_user not in ('authenticated', 'anon', 'service_role')))
  execute function public.student_group_members_guard();

-- ─── §3 a last day ends every subject group that runs past it ───────────────

create or replace function public.left_child_leaves_groups(p_school uuid, p_student uuid, p_on date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m record;
  v_undated uuid;
begin
  for v_m in
    select se.id, se.valid_from, se.valid_to, se.teaching_group_id
      from public.subject_enrollments se
      join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
     where se.student_id = p_student and se.school_id = p_school
       and se.status = 'active' and se.teaching_group_id is not null
       and coalesce(se.valid_to, 'infinity'::date) > p_on
       and p_on between ses.starts_on and ses.ends_on
     -- Those that go first, so the group's open place is free for one ending below.
     order by (se.valid_from > p_on) desc, se.id
     for update of se
  loop
    if v_m.valid_from > p_on then
      -- It began after the child's last day, so it never held. Removing a
      -- row runs no guard, so the rule the guard keeps for one that ends is
      -- kept here: no mark is left standing on it. A mark in a test held
      -- from its first day on can only have come through it; one in a test
      -- not yet given its date only when the child has no other membership
      -- of the group, which is all Rahat asked before taking it (marks_guard()).
      -- A dated test is named first, in this group or any other: a later day
      -- is its cure. So an undated one is only noted here, and refuses the
      -- leaving after the loop, once no dated test has (#1063).
      if exists (
        select 1
          from public.marks mk
          join public.assessments a on a.id = mk.assessment_id
         where mk.student_id = p_student and a.teaching_group_id = v_m.teaching_group_id
           and a.conducted_on >= v_m.valid_from
      ) then
        raise exception 'this child has marks in that group after that day (membership %)', v_m.id
          using errcode = 'check_violation', hint = 'membership_would_strand_marks';
      end if;
      if exists (
        select 1
          from public.marks mk
          join public.assessments a on a.id = mk.assessment_id
         where mk.student_id = p_student and a.teaching_group_id = v_m.teaching_group_id
           and a.conducted_on is null
           and not exists (
                 select 1 from public.subject_enrollments o
                  where o.student_id = p_student and o.teaching_group_id = v_m.teaching_group_id
                    and o.id <> v_m.id and o.status = 'active')
      ) then
        v_undated := coalesce(v_undated, v_m.id);
        continue;
      end if;
      delete from public.subject_enrollments where id = v_m.id;
    else
      -- One that was to end by itself later: its end is fixed once written, so
      -- it is opened first, and ends below as any other.
      if v_m.valid_to is not null then
        perform pg_catalog.set_config('rahat.gives_back', 'on', true);
        update public.subject_enrollments set valid_to = null where id = v_m.id;
        perform pg_catalog.set_config('rahat.gives_back', '', true);
      end if;
      -- subject_enrollments_guard() refuses it when a mark would be stranded.
      update public.subject_enrollments set valid_to = p_on where id = v_m.id;
    end if;
  end loop;
  if v_undated is not null then
    raise exception 'this child has a mark in a test of that group with no date yet (membership %)', v_undated
      using errcode = 'check_violation', hint = 'membership_has_undated_marks';
  end if;
end;
$$;
comment on function public.left_child_leaves_groups(uuid, uuid, date) is
  'Ends, on a child''s last day at the school, every subject group of that day''s session that runs past it: those the admin ticked them into, those of a whole Section (#1838), and one that was to end by itself later. One that began after the day is removed. Refused when a mark in the group would be stranded: a test held from its first day on (hint membership_would_strand_marks), or a test with no date that only this membership explains (hint membership_has_undated_marks, #1063). Called only by the admission''s trigger (#981).';
-- What runs it, the admission's trigger, is the one it was; only its words told
-- the old rule.
comment on function public.student_admissions_left_ends_groups() is
  'A child''s last day at the school ends every subject group of theirs that runs past it, as it ends their place (#981, #1838): left_child_leaves_groups().';

create or replace function public.child_leaving_stands(p_school uuid, p_student uuid, p_day date)
returns table (item text, ref uuid, on_day date, title text, group_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or not public.has_ability(p_school, 'pupils.admit') then
    raise exception 'only whoever records a child leaving reads what depends on them'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if p_day is null or not exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = p_school) then
    return;
  end if;
  if not public.i_admit_child(p_student) then
    raise exception 'only whoever records this child leaving reads what depends on them'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;

  -- His groups: each membership that runs past the day, in the year of the
  -- day, ends on it (left_child_leaves_groups()).
  return query
  select distinct on (se.teaching_group_id) 'group'::text, se.teaching_group_id, null::date, null::text, se.teaching_group_id
    from public.subject_enrollments se
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and coalesce(se.valid_to, 'infinity'::date) > p_day
     and p_day between ses.starts_on and ses.ends_on
   order by se.teaching_group_id;

  -- His house, clubs and teams: his place in each ends with his last day too.
  return query
  select distinct on (sg.id) 'student_group'::text, sg.id, null::date, sg.name, null::uuid
    from public.student_group_members m
    join public.student_groups sg on sg.id = m.group_id and sg.school_id = m.school_id
   where m.school_id = p_school and m.student_id = p_student
     and (m.valid_to is null or m.valid_to > p_day)
   order by sg.id;

  -- The tests that would refuse the save: a mark of his in a test of one of
  -- those groups that the ending membership no longer covers (the rule of
  -- subject_enrollments_guard() and left_child_leaves_groups()): held after
  -- the day, or, for a membership that begins after the day and so is
  -- removed, held from its first day or not yet given a date.
  return query
  -- Its name and day only when the person may read the test (assessments_read):
  -- otherwise the group alone, so the list tells nobody more.
  select distinct on (a.id) 'test'::text, a.id,
         case when rd.ok then a.conducted_on end, case when rd.ok then a.name end, a.teaching_group_id
    from public.subject_enrollments se
    join public.assessments a on a.teaching_group_id = se.teaching_group_id and a.school_id = se.school_id
    join public.marks mk on mk.assessment_id = a.id and mk.student_id = p_student
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
    cross join lateral (
      select a.teaching_group_id in (select public.groups_i_may_mark())
             or (a.published_at is not null and a.teaching_group_id in (select public.groups_i_see_published())) as ok
    ) rd
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and coalesce(se.valid_to, 'infinity'::date) > p_day
     and p_day between ses.starts_on and ses.ends_on
     and case
           when se.valid_from > p_day then
             a.conducted_on >= se.valid_from
             or (a.conducted_on is null and not exists (
                   select 1 from public.subject_enrollments o
                    where o.student_id = p_student and o.teaching_group_id = se.teaching_group_id
                      and o.id <> se.id and o.status = 'active'))
           else
             a.conducted_on > p_day
             and not exists (
               select 1 from public.subject_enrollments o
                where o.student_id = p_student and o.teaching_group_id = se.teaching_group_id
                  and o.id <> se.id and o.status = 'active'
                  and a.conducted_on between o.valid_from and coalesce(o.valid_to, a.conducted_on))
         end
   order by a.id;

  -- Notices still collecting his family's answer after the day: they stay
  -- open. Only those the person may read, so the list tells nobody more.
  return query
  select distinct on (nt.id) 'notice'::text, nt.id, nt.due_on, nt.title, null::uuid
    from public.notice_recipients nr
    join public.notices nt on nt.id = nr.notice_id and nt.school_id = nr.school_id
   where nr.school_id = p_school and nr.student_id = p_student and nr.done_at is null
     and nt.withdrawn_at is null and nt.due_on is not null and nt.due_on >= greatest(p_day + 1, v_today)
     -- Only what the person may already read (the notices read rule).
     and (nt.id in (select public.notices_i_sent()) or nt.school_id in (select public.schools_i_admin())
          or nt.school_id in (select public.schools_i_principal()) or public.notice_held_by_me(nt.id))
   order by nt.id;

  -- Documents being signed for him: the signing carries on. Only those the
  -- person may read.
  return query
  select 'signing'::text, g.id, null::date, i.title, null::uuid
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
   where g.school_id = p_school and i.student_id = p_student
     and g.withdrawn_at is null and g.completed_at is null
     -- Only signings the person may read (the signings read rule).
     and public.signing_reaches_me(g.id)
   order by g.sent_at, g.id;

  -- Meetings that invite him by name, next held after the day: his family
  -- stays invited.
  return query
  select 'meeting'::text, m.id, nd.day, m.title, null::uuid
    from public.meetings m
    cross join lateral (
      select min(gd.day)::date as day
        from generate_series(greatest(p_day + 1, v_today, m.starts_on), coalesce(m.until_on, m.starts_on), interval '1 day') as gd(day)
       where public.meeting_falls_on(m.starts_on, m.weekdays, m.until_on, gd.day::date)
         and not exists (select 1 from public.meeting_days_off o where o.meeting_id = m.id and o.on_date = gd.day::date)
    ) nd
   where m.school_id = p_school and m.cancelled_at is null and nd.day is not null
     -- Only meetings the person set up: nobody else is shown whom a meeting invites (staff_meetings()).
     and m.organiser_staff_id = public.my_staff_id(p_school)
     and exists (
       select 1 from public.meeting_invites mi
        where mi.meeting_id = m.id and mi.school_id = p_school and mi.audience = 'child' and p_student = any(mi.targets))
   order by nd.day, m.id;

  -- Open requests about him, from his family or to them: they stay open.
  return query
  select 'request'::text, r.id, r.needed_by, r.title, null::uuid
    from public.requests r
   where r.school_id = p_school and r.state = 'open'
     -- Only the requests the person is part of (requests_i_see()).
     and r.id in (select public.requests_i_see())
     and (r.about_student_id = p_student or r.asker_student_id = p_student
          or exists (select 1 from public.request_recipients rr
                      where rr.request_id = r.id and rr.school_id = p_school and rr.current and rr.student_id = p_student))
   order by r.sent_at, r.id;
end;
$$;

-- ─── §4 the correction ──────────────────────────────────────────────────────

-- The day the last day stopped one journey: itself, or an earlier day when a
-- correction since found no seat and left the bus ended there.
create function public.bus_stopped_on(p_last date, p_ended jsonb, p_trip text) returns date
language sql immutable set search_path = '' as $$
  select coalesce((p_ended -> 'bus_stopped' ->> p_trip)::date, p_last);
$$;
revoke execute on function public.bus_stopped_on(date, jsonb, text) from public, anon, authenticated, service_role;

-- The child's bus days as they would stand had the last day never been
-- written: a place still ending on the day it stopped runs to its own end
-- again (with no end when it had none, or was given since), and one that was
-- to begin later is back, unless the child was taken off the bus since.
create function public.child_bus_without_last_day(p_student uuid, p_last date, p_ended jsonb)
returns setof public.bus_places
language sql stable security definer set search_path = '' as $$
  with was as (
    select w.*, public.bus_stopped_on(p_last, p_ended, w.trip) as stopped
      from jsonb_populate_recordset(null::public.bus_places, p_ended -> 'bus') w
  ), held as (
    select p.*, public.bus_stopped_on(p_last, p_ended, p.trip) as stopped
      from public.bus_places p where p.student_id = p_student
  ), ahead as (
    select w.* from was w
     where w.valid_from > w.stopped
       and (exists (select 1 from held h where h.trip = w.trip and h.valid_to = h.stopped)
            or not exists (select 1 from was o where o.trip = w.trip and o.valid_from <= o.stopped))
       -- Placed again by hand since, on days this one would take: that stands.
       and not exists (select 1 from held h where h.trip = w.trip and h.valid_from > h.stopped)
  )
  select h.id, h.school_id, h.student_id, h.stop_id, h.trip, h.valid_from,
         case when h.valid_to = h.stopped and not exists (select 1 from held o where o.trip = h.trip and o.valid_from > h.stopped)
              then least(w.valid_to, (select min(a.valid_from) - 1 from ahead a where a.trip = h.trip))
              when h.valid_to = p_last then null
              else h.valid_to end,
         h.created_at, h.updated_at
    from held h
    left join was w on w.trip = h.trip and w.stop_id = h.stop_id and w.valid_from <= w.stopped
  union all
  select a.id, a.school_id, a.student_id, a.stop_id, a.trip, a.valid_from, a.valid_to, a.created_at, a.updated_at from ahead a;
$$;
revoke execute on function public.child_bus_without_last_day(uuid, date, jsonb) from public, anon, authenticated, service_role;

-- Takes a leaving back: the admission and the places in Sections are open
-- again, and what the last day ended runs to where it ran before. p_next is
-- the last day about to be written in its place, or null when the child
-- stays; the bus is given back up to it alone, so no seat is asked for on a
-- day the child will not ride, and what cannot come back is named only when
-- it would have begun by then. Answers {missing, later}: missing, those named,
-- [{item, ref, title, why}], a bus also with the day it stopped (on); later,
-- the groups, houses, clubs and teams (with posts) that cannot come back and
-- would begin only after p_next, as they stood (group, student_group, post).
-- The new last day never sees them, so they are kept with it, and a later
-- correction that reaches them names them.
create function public.child_leaving_taken_back(p_admission uuid, p_next date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_student uuid;
  v_school uuid;
  v_last date;
  v_ended jsonb;
  v_sections uuid[];
  v_sessions uuid[];
  v_session uuid;
  v_group public.subject_enrollments%rowtype;
  v_member public.student_group_members%rowtype;
  v_closed date;
  v_name text;
  v_bus record;
  v_trip text;
  v_stopped text[] := '{}';
  v_days record;
  v_was jsonb;
  v_becomes jsonb;
  v_hint text;
  v_missing jsonb := '[]';
  v_row jsonb;
  v_later_groups jsonb := '[]';
  v_later_members jsonb := '[]';
  v_later_posts jsonb;
begin
  select a.student_id, a.school_id, a.left_on into strict v_student, v_school, v_last
    from public.student_admissions a where a.id = p_admission and a.left_on is not null;
  -- Null for a leaving recorded before this migration: what ended on that
  -- day then runs on with no end.
  select l.ended into v_ended from public.student_last_days l where l.admission_id = p_admission and l.ended is not null;

  perform pg_catalog.set_config('rahat.gives_back', 'on', true);
  update public.student_admissions set left_on = null, leaving_reason = null where id = p_admission;
  with opened as (
    update public.enrollments set valid_to = null, status = 'active'
     where admission_id = p_admission and status = 'withdrawn' and valid_to = v_last
    returning section_id, session_id
  )
  select array_agg(o.section_id), array_agg(distinct o.session_id) into v_sections, v_sessions from opened o;
  -- The groups the child was ticked into, and a whole Section's that had an
  -- end of its own, never past the day one closed. One the child was ticked
  -- into with no line in ended was given since, and only the last day ends it.
  update public.subject_enrollments se
     set valid_to = least((select w.valid_to from jsonb_populate_recordset(null::public.subject_enrollments, v_ended -> 'group') w where w.id = se.id), g.closed_on)
    from public.teaching_groups g
   where g.id = se.teaching_group_id and (g.closed_on is null or g.closed_on > v_last)
     and se.student_id = v_student and se.school_id = v_school
     and se.status = 'active' and se.valid_to = v_last
     and (se.source = 'chosen'
          or se.id in (select w.id from jsonb_populate_recordset(null::public.subject_enrollments, v_ended -> 'group') w));
  -- The other whole-Section subjects of those places. One that ended that day
  -- for a reason of its own stays ended: its group had closed, or the child
  -- was excused from the next day.
  update public.subject_enrollments se set valid_to = null
   where se.student_id = v_student and se.school_id = v_school and se.source = 'section_default' and se.valid_to = v_last
     and exists (
       select 1 from public.teaching_groups g
         join public.teaching_group_sections gs on gs.teaching_group_id = g.id
        where g.id = se.teaching_group_id and (g.closed_on is null or g.closed_on > v_last) and gs.section_id = any(v_sections))
     and not exists (
       select 1 from public.subject_enrollments o
        where o.student_id = se.student_id and o.id <> se.id
          and ((o.teaching_group_id = se.teaching_group_id and o.valid_to is null)
               or (o.teaching_group_id is null and o.session_id = se.session_id and o.subject_id = se.subject_id
                   and o.valid_from = v_last + 1)));
  -- Houses, clubs and teams (places end the day before one closes), then posts.
  update public.student_group_members m
     set valid_to = least((select w.valid_to from jsonb_populate_recordset(null::public.student_group_members, v_ended -> 'student_group') w where w.id = m.id), sg.closed_on - 1)
    from public.student_groups sg
   where sg.id = m.group_id and (sg.closed_on is null or sg.closed_on > v_last + 1)
     and m.student_id = v_student and m.school_id = v_school and m.valid_to = v_last;
  update public.student_group_posts p
     set valid_to = least((select w.valid_to from jsonb_populate_recordset(null::public.student_group_posts, v_ended -> 'post') w where w.id = p.id), m.valid_to)
    from public.student_group_members m
   where m.id = p.member_id and m.student_id = v_student and m.school_id = v_school and p.valid_to = v_last;
  perform pg_catalog.set_config('rahat.gives_back', '', true);

  -- What was to begin after the last day, and so was removed: written again
  -- under every rule for a new one.
  for v_group in
    select w.* from jsonb_populate_recordset(null::public.subject_enrollments, v_ended -> 'group') w
     where w.valid_from > v_last and not exists (select 1 from public.subject_enrollments se where se.id = w.id)
     order by w.valid_from, w.id
  loop
    v_row := to_jsonb(v_group);
    begin
      select g.closed_on into v_closed from public.teaching_groups g where g.id = v_group.teaching_group_id;
      v_group.valid_to := least(v_group.valid_to, v_closed);
      insert into public.subject_enrollments
        (id, school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from, valid_to, created_at)
      values (v_group.id, v_group.school_id, v_group.student_id, v_group.session_id, v_group.subject_id, v_group.teaching_group_id,
              v_group.source, v_group.status, v_group.valid_from, v_group.valid_to, v_group.created_at);
    exception when check_violation or unique_violation or foreign_key_violation then
      get stacked diagnostics v_hint = pg_exception_hint;
      if p_next is null or v_group.valid_from <= p_next then
        v_missing := v_missing || jsonb_build_object('item', 'group', 'ref', v_group.teaching_group_id, 'title', null,
                                                     'why', case when v_hint = 'group_closed' then 'closed' else 'changed' end);
      else
        v_later_groups := v_later_groups || v_row;
      end if;
    end;
  end loop;
  for v_member in
    select w.* from jsonb_populate_recordset(null::public.student_group_members, v_ended -> 'student_group') w
     where w.valid_from > v_last and not exists (select 1 from public.student_group_members m where m.id = w.id)
     order by w.valid_from, w.id
  loop
    v_row := to_jsonb(v_member);
    select sg.closed_on - 1, sg.name into v_closed, v_name from public.student_groups sg where sg.id = v_member.group_id;
    v_member.valid_to := least(v_member.valid_to, v_closed);
    if v_member.valid_to < v_member.valid_from then
      if p_next is null or v_member.valid_from <= p_next then
        v_missing := v_missing || jsonb_build_object('item', 'student_group', 'ref', v_member.group_id, 'title', v_name, 'why', 'closed');
      else
        v_later_members := v_later_members || v_row;
      end if;
      continue;
    end if;
    begin
      insert into public.student_group_members (id, school_id, group_id, student_id, valid_from, valid_to, created_at)
      values (v_member.id, v_member.school_id, v_member.group_id, v_member.student_id, v_member.valid_from, v_member.valid_to, v_member.created_at);
    exception when check_violation then
      -- In another house, or already in this group, on those days: someone's
      -- own choice since, and it stands.
      null;
    end;
  end loop;
  insert into public.student_group_posts (id, school_id, member_id, post, valid_from, valid_to, created_at)
  select w.id, w.school_id, w.member_id, w.post, w.valid_from, least(w.valid_to, m.valid_to), w.created_at
    from jsonb_populate_recordset(null::public.student_group_posts, v_ended -> 'post') w
    join public.student_group_members m on m.id = w.member_id and m.school_id = w.school_id
   where w.valid_from > v_last and w.valid_from <= coalesce(m.valid_to, 'infinity'::date)
  on conflict do nothing;
  select coalesce(jsonb_agg(p), '[]') into v_later_posts
    from jsonb_array_elements(v_ended -> 'post') p
   where p ->> 'member_id' in (select m ->> 'id' from jsonb_array_elements(v_later_members) m);

  if p_next is null or p_next > v_last then
    -- The whole-Section subjects that were to begin later, and groups made
    -- since, as for every child of the Section.
    foreach v_session in array coalesce(v_sessions, '{}') loop
      perform public.sync_student_subjects(v_student, v_session);
    end loop;

    -- A move to another Section that the leaving called off is not planned again.
    select v_missing || coalesce(jsonb_agg(jsonb_build_object('item', 'move', 'ref', p.to_section_id, 'title', p.first_day, 'why', 'called_off')
                                           order by p.first_day), '[]')
      into v_missing
      from public.section_move_plans p
      join public.enrollments e on e.id = p.place_id and e.school_id = p.school_id
     where e.admission_id = p_admission and p.status = 'called_off' and p.reason = 'left'
       and p.first_day > v_last and (p_next is null or p.first_day <= p_next);
  end if;

  -- The bus, one stop and stretch of days at a time, as Mr Khan (transport
  -- in-charge) would place the child, and each journey by itself. Also when
  -- the new day is the earlier one: a journey an earlier correction found no
  -- seat for is asked for again. One refused stops there, with its later days.
  perform public.bus_one_at_a_time(v_school);
  for v_bus in
    select b.stop_id, st.route_id, st.removed_at, d.begins, d.ends, array_agg(b.trip order by b.trip) as trips
      from public.child_bus_without_last_day(v_student, v_last, v_ended) b
      join public.bus_stops st on st.id = b.stop_id
      left join public.bus_places h on h.id = b.id
     cross join lateral (select greatest(b.valid_from, h.valid_to + 1) as begins, least(b.valid_to, p_next) as ends) d
     where coalesce(d.ends, 'infinity'::date) >= d.begins and (h.id is null or h.valid_to is not null)
     group by b.stop_id, st.route_id, st.removed_at, d.begins, d.ends
     order by d.begins, b.stop_id
  loop
    v_was := '{}';
    v_becomes := '{}';
    foreach v_trip in array v_bus.trips loop
      continue when v_trip = any(v_stopped);
      begin
        -- Only the days still to come need a stop, a bus and a seat.
        if coalesce(v_bus.ends, 'infinity'::date) >= v_today
           and (v_bus.removed_at is not null
                or not public.bus_stops_there(v_bus.stop_id, v_trip, greatest(v_bus.begins, v_today), v_bus.ends)
                or not public.bus_runs_route(v_bus.route_id, greatest(v_bus.begins, v_today), v_bus.ends)) then
          raise exception 'that bus does not stop there any more' using errcode = 'check_violation', hint = 'gone';
        end if;
        select d.was, d.becomes into v_days
          from public.bus_days_set('bus_places', v_school, v_student, v_trip, v_bus.stop_id::text, v_bus.begins, v_bus.ends) d;
        if coalesce(v_bus.ends, 'infinity'::date) >= v_today
           and public.bus_route_overfull(v_bus.route_id, greatest(v_bus.begins, v_today)) then
          raise exception 'no seat is free on that bus' using errcode = 'check_violation', hint = 'full';
        end if;
        v_was := v_was || jsonb_build_object(v_trip, v_days.was);
        v_becomes := v_becomes || jsonb_build_object(v_trip, v_days.becomes);
      exception when check_violation then
        get stacked diagnostics v_hint = pg_exception_hint;
        v_stopped := v_stopped || v_trip;
        v_missing := v_missing || jsonb_build_object('item', 'bus', 'ref', v_student, 'title', v_trip, 'why', v_hint, 'on', v_bus.begins - 1);
      end;
    end loop;
    perform public.bus_change_logged(v_school, 'child_placed', v_was, v_becomes, v_bus.begins, v_bus.ends, 'Last day corrected',
              p_route => v_bus.route_id, p_stop => v_bus.stop_id, p_student => v_student);
  end loop;

  update public.student_last_days set ended = null where admission_id = p_admission and ended is not null;
  return jsonb_build_object('missing', v_missing,
                            'later', jsonb_build_object('group', v_later_groups, 'student_group', v_later_members, 'post', v_later_posts));
end;
$$;
revoke execute on function public.child_leaving_taken_back(uuid, date) from public, anon, authenticated, service_role;

-- When each thing a last day ends now ends, for one admission: the places in
-- Sections, the subject groups, houses, clubs and teams, posts, and the bus
-- each way (never its stop or its bus, which the office may not read).
create function public.child_days_end(p_admission uuid)
returns table (n integer, item text, ref uuid, title text, ends date)
language sql stable security definer set search_path = '' as $$
  with child as (
    select a.id, a.student_id, a.school_id from public.student_admissions a where a.id = p_admission
  )
  select 1, 'place', e.section_id, null, max(coalesce(e.valid_to, 'infinity'::date))
    from child c join public.enrollments e on e.admission_id = c.id and e.status <> 'entered_in_error'
   group by e.section_id
  union all
  -- One with no end of its own ends with its session.
  select 2, 'group', se.teaching_group_id, null, max(coalesce(se.valid_to, ses.ends_on))
    from child c join public.subject_enrollments se on se.student_id = c.student_id and se.school_id = c.school_id
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
   where se.status = 'active' and se.teaching_group_id is not null
   group by se.teaching_group_id
  union all
  select 3, 'student_group', sg.id, sg.name, max(coalesce(m.valid_to, 'infinity'::date))
    from child c join public.student_group_members m on m.student_id = c.student_id and m.school_id = c.school_id
    join public.student_groups sg on sg.id = m.group_id
   group by sg.id, sg.name
  union all
  select 4, 'post', sg.id, sg.name, max(coalesce(p.valid_to, 'infinity'::date))
    from child c join public.student_group_members m on m.student_id = c.student_id and m.school_id = c.school_id
    join public.student_group_posts p on p.member_id = m.id
    join public.student_groups sg on sg.id = m.group_id
   group by sg.id, sg.name
  union all
  select 5, 'bus', c.student_id, b.trip, max(coalesce(b.valid_to, 'infinity'::date))
    from child c join public.bus_places b on b.student_id = c.student_id and b.school_id = c.school_id
   group by c.student_id, b.trip;
$$;
revoke execute on function public.child_days_end(uuid) from public, anon, authenticated, service_role;

-- The correction itself, for correct_last_day() and preview_last_day().
-- Answers {changes: [{item, ref, title, was, now}], missing: [...]}.
create function public.last_day_corrected(p_student uuid, p_from date, p_on date, p_why text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_why text := nullif(btrim(regexp_replace(coalesce(p_why, ''), '\s+', ' ', 'g')), '');
  v_adm public.student_admissions%rowtype;
  v_before jsonb;
  v_bus jsonb;
  v_stopped jsonb;
  v_back jsonb;
  v_missing jsonb;
begin
  -- One answer for a child that is not there and one the person does not
  -- admit for, so the refusal says nothing of either.
  if (select auth.uid()) is null or not public.i_admit_child(p_student) then
    raise exception 'only whoever admits children for this child''s Class corrects their last day'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  -- The child's turn first, as every move, plan and place takes it.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || p_student::text, 0));
  perform 1 from public.students s where s.id = p_student for no key update;
  select a.* into v_adm from public.student_admissions a
   where a.student_id = p_student and a.entered_in_error_at is null
   order by a.admitted_on desc, a.id limit 1
   for update;
  if not found or v_adm.left_on is null then
    raise exception 'this child has no last day recorded (child %)', p_student
      using errcode = 'check_violation', hint = 'last_day_not_recorded';
  end if;
  if v_adm.left_on is distinct from p_from then
    raise exception 'this child''s last day was changed since (child %)', p_student
      using errcode = 'check_violation', hint = 'last_day_changed';
  end if;
  if p_on is null or p_on = v_adm.left_on then
    raise exception 'that is already this child''s last day (child %)', p_student
      using errcode = 'check_violation', hint = 'last_day_same';
  end if;
  if v_why is null or char_length(v_why) > 200 then
    raise exception 'a correction needs a reason of up to 200 characters'
      using errcode = 'check_violation', hint = 'last_day_needs_reason';
  end if;

  select jsonb_agg(to_jsonb(d)) into v_before from public.child_days_end(v_adm.id) d;
  select coalesce(jsonb_agg(to_jsonb(b)), '[]') into v_bus
    from public.child_bus_without_last_day(p_student, v_adm.left_on,
           (select l.ended from public.student_last_days l where l.admission_id = v_adm.id and l.ended is not null)) b;

  v_back := public.child_leaving_taken_back(v_adm.id, p_on);
  v_missing := v_back -> 'missing';
  perform public.withdraw_student(p_student, p_on, v_adm.leaving_reason);

  -- The line for the new day was written as the leaving was recorded again.
  -- The bus came back only up to this day, or not at all, so what it was
  -- before is kept from above, for a later correction, with the day each
  -- journey that found no seat stopped. So are the closed groups and clubs the
  -- child was to join only after this day: nobody has been told of them yet.
  select coalesce(jsonb_object_agg(m ->> 'title', m -> 'on'), '{}') into v_stopped
    from jsonb_array_elements(v_missing) m where m ->> 'item' = 'bus';
  update public.student_last_days
     set was_last_day = v_adm.left_on, why = v_why,
         ended = ended || (
           select jsonb_object_agg(l.key, (ended -> l.key) || l.value) from jsonb_each(v_back -> 'later') l
         ) || jsonb_build_object('bus_stopped', v_stopped, 'bus', (
           select coalesce(jsonb_agg(b), '[]') from jsonb_array_elements(v_bus) b
            where coalesce((b ->> 'valid_to')::date, 'infinity'::date) >= coalesce((v_stopped ->> (b ->> 'trip'))::date, p_on)))
   where admission_id = v_adm.id and ended is not null;
  update public.child_leaving_notices set settled_last_day = p_on
   where student_id = p_student and school_id = v_adm.school_id and settled_last_day = v_adm.left_on;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_adm.school_id, public.my_staff_id(v_adm.school_id), 'student', p_student, 'student.last_day_corrected',
          jsonb_build_object('admission_id', v_adm.id, 'from', v_adm.left_on, 'on', p_on));

  return jsonb_build_object(
    'changes', (
      select coalesce(jsonb_agg(jsonb_build_object('item', coalesce(w.item, d.item), 'ref', coalesce(w.ref, d.ref), 'title', coalesce(w.title, d.title),
                                                   'was', w.ends, 'now', d.ends)
                                order by coalesce(w.n, d.n), coalesce(w.title, d.title), coalesce(w.ref, d.ref)), '[]')
        from jsonb_to_recordset(v_before) as w(n integer, item text, ref uuid, title text, ends date)
        full join public.child_days_end(v_adm.id) d on d.item = w.item and d.ref = w.ref and coalesce(d.title, '') = coalesce(w.title, '')
       where w.ends is distinct from d.ends),
    'missing', v_missing);
end;
$$;
revoke execute on function public.last_day_corrected(uuid, date, date, text) from public, anon, authenticated, service_role;

create function public.correct_last_day(p_student uuid, p_from date, p_on date, p_why text) returns jsonb
language sql security definer set search_path = '' as $$
  select public.last_day_corrected(p_student, p_from, p_on, p_why);
$$;
revoke execute on function public.correct_last_day(uuid, date, date, text) from public, anon;
grant execute on function public.correct_last_day(uuid, date, date, text) to authenticated;
comment on function public.correct_last_day(uuid, date, date, text) is
  'Moves a child''s recorded last day to the right one, for whoever admits that child: what ended on the old day ends on the new one, and the answer says what changed and what could not come back (#1871).';

-- ─── §5 the same, shown before saving ───────────────────────────────────────

create function public.preview_last_day(p_student uuid, p_from date, p_on date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_shown jsonb;
begin
  begin
    v_shown := public.last_day_corrected(p_student, p_from, p_on, 'Shown before saving');
    -- Undoes every write above; the answer, a variable, stays.
    raise exception 'shown, not saved' using errcode = 'RH871';
  exception when sqlstate 'RH871' then
    return v_shown;
  end;
end;
$$;
revoke execute on function public.preview_last_day(uuid, date, date) from public, anon;
grant execute on function public.preview_last_day(uuid, date, date) to authenticated;
comment on function public.preview_last_day(uuid, date, date) is
  'What correct_last_day() would change, or its refusal, with nothing saved (#1871).';
