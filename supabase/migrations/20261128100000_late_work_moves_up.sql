-- Late work moves up the line: a piece of work one member of staff asked of
-- another, with a needed-by day, that is still not done after that day, and
-- a family's message to the office or a department that nobody has answered,
-- go first back to whoever has it, then to the one above them, and only then
-- to the principal, one school day at each step unless the school changes it
-- (the owner, 27 November 2026, proposal 5a).
--
-- WHY THIS EXISTS. Mrs Sharma asks Finance about her October payslip, needed
-- by Monday. Mr Arun in Finance is handling it and it is still open on
-- Tuesday. Until now nothing happened: a question between people got no
-- reminder and closed itself seven days after its last message (decision 11
-- of docs/communication.md). The owner decided on 27 November 2026 that late
-- work moves up the line instead: "if a task is pending, which is the
-- responsibility of a finance guy in the finance department (not the head),
-- and let's say that guy is late on his work: first, it escalates to the
-- person that is on top of that guy (in this case, the finance department
-- head). If, even after that, the work is still not done, then it escalates
-- to the principal", and that this is never monitoring: "if a task is being
-- delayed again and again, it should escalate to the principal when
-- required". He chose one school day at each step, changeable in School
-- set-up ("all yes", 27 November 2026, 22:56 UTC). The example he said yes
-- to was a family's: "a parent wrote to the office on Monday about a bus
-- pass, and by Thursday nobody has replied", so a family's unanswered message
-- to the office or a department moves up the line too.
--
-- WHAT IT DOES.
--   §1 The setting late_work_step_days (1 to 5 school days, 1 when unset) in
--      school_setting_is_valid(), and late_work_step_days(school).
--   §2 school_days_late(school, from, today): the school days after a day up
--      to today, by school_open_on(), the calendar leave counts by; and
--      request_late_from(): the day a request's lateness counts from (its
--      needed-by day, or the day a family first wrote since the school last
--      answered),
--      null when it is not late work.
--   §3 request_escalations: one row each time late work reached someone, the
--      holder's reminder (step 1), the one above (step 2) and the principal
--      (step 3), with whom it reached, as what, and how late it was then.
--      Written only by Rahat's clock; never changed; each person reads only
--      the rows that reached them.
--   §4 late_work_above(): who is above whoever has it. For work to a
--      department, its head today; for work to a person, the head of a
--      department they are in (and do not head), else the in-charge of the
--      Class it is about (one of only some Classes before one of the whole
--      school), else the school's admin. Never the person who has it, never
--      the person who asked, and never anyone below whoever has it
--      (late_work_rank(): the principal, then an in-charge of the whole
--      school, then one of only some Classes), so the principal's own late
--      work goes to the admin and stops there.
--   §5 late_work_steps(today), for the clock: on the first school day late,
--      the holder's reminder; one step later, the one above; one step later
--      still, the principal (the Principal kind, not an in-charge of only
--      some Classes). Each step once, each person at most once for each
--      piece of work, and each step only once its school days have passed,
--      so a clock that missed a day catches up at its next run.
--   §6 requests_upkeep() as 20261121180000 left it, with two changes: late
--      work no longer closes itself for silence (it would close before it
--      could move up), and it runs late_work_steps() last and answers how
--      many it reached as 'late'.
--   §7 late_work_i_see(school): the late work waiting for the signed-in
--      person: what they hold and was found late, and what reached them as
--      the one above or the principal, with its title, who asked, who has it,
--      the day it counts from, how many school days late it is now, and
--      whether they may open the conversation.
--
-- WHAT COUNTS AS LATE WORK. Two kinds of open request:
--   - work a member of staff sent with a needed-by day, to a member of
--     staff, a department or the office, once past that day;
--   - a family's message to the office or a department whose last message
--     is still the family's, from the school day after it was written (or
--     after it reached the office, if Rahat moved it there later). A reply
--     stops it; the family's first message after a reply starts it again
--     from that day, and a family chasing it ("Any update?") changes
--     nothing.
-- Left out: a substitution request, which closes when its register is taken
-- and means nothing once its day is over; a family's message to a member of
-- staff, such as their child's Class teacher, and anything sent to a family,
-- which keep decision 11's seven quiet days; and a request between staff
-- with no needed-by day, which keeps them too.
--
-- NOT MONITORING. Nobody gets a list of who is slow or a count per person.
-- The one above and the principal each see one item per piece of work that
-- reached their step, with its title and who has it, never its messages,
-- unless they are already a side of it (the head of the department it went
-- to, the admin, who reads every department's). The item goes once the work
-- is done, declined or taken back.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table and new functions that
-- nothing deployed reads; school_setting_is_valid() only widens.
-- requests_upkeep() keeps its name, its grant and its answer's keys, with
-- 'late' added, which the deployed clock (lib/requests/clock.ts) logs as it
-- is. The one change the deployed app can notice is that late work (a dated
-- request between staff, a family's unanswered message to the office) stays
-- open past its seventh quiet day, while its page still says Rahat closes it
-- on that day (this pull request's pages say it stays open); production holds no school until the owner sets up the first one
-- (CLAUDE.md, "Working with the owner").
--
-- REVERSE: supabase/reverse/20261128100000_late_work_moves_up.sql.

set lock_timeout = '10s';

-- ─── §1 the setting ─────────────────────────────────────────────────────────
-- As 20261115060000 left it, with late_work_step_days: how many school days
-- late work waits at each step before it moves up (1 by default; the owner,
-- 27 November 2026).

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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, and by 20261128100000 with late_work_step_days.';

-- How many school days late work waits at each step: the school's setting,
-- else 1. Called only by the functions below.
create or replace function public.late_work_step_days(s uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (ss.value)::integer from public.school_settings ss
      where ss.school_id = s and ss.key = 'late_work_step_days' and jsonb_typeof(ss.value) = 'number'),
    1);
$$;
revoke execute on function public.late_work_step_days(uuid) from public, anon, authenticated, service_role;
comment on function public.late_work_step_days(uuid) is
  'How many school days late work waits at each step before it moves up the line: the school''s late_work_step_days, else 1 (the owner, 27 November 2026).';

-- ─── §2 school days late ────────────────────────────────────────────────────

-- The school days after a day, up to and including today, by the
-- calendar leave counts by (school_open_on()): needed by Friday, with
-- Saturday and Sunday off, is 1 school day late on Monday. Counted over at
-- most a year, which is far beyond the last step. Called only by the
-- functions below.
create or replace function public.school_days_late(s uuid, p_from date, p_today date) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from generate_series(p_from + 1, least(p_today, p_from + 366), interval '1 day') as g(d)
  where public.school_open_on(s, g.d::date);
$$;
revoke execute on function public.school_days_late(uuid, date, date) from public, anon, authenticated, service_role;
comment on function public.school_days_late(uuid, date, date) is
  'The school days after a day (a needed-by day, the day a family''s message was written) up to and including today (school_open_on()), counted over at most a year. For late work moving up the line.';

-- The first school day on or after a day (school_open_on()), looking a
-- year ahead; the day itself when none is found. Called only by the
-- functions below.
create or replace function public.first_school_day_from(s uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select min(g.d::date) from generate_series(p_day, p_day + 366, interval '1 day') as g(d)
      where public.school_open_on(s, g.d::date)),
    p_day);
$$;
revoke execute on function public.first_school_day_from(uuid, date) from public, anon, authenticated, service_role;

-- The day a request's lateness counts from, or null when it is not late
-- work:
--   - work a member of staff asked, with a needed-by day, of a member of
--     staff, a department or the office: its needed-by day. Not a
--     substitution request, which its register closes.
--   - a family's message to the office or a department still waiting for an
--     answer (the last message is the family's): the first school day on or
--     after the day in India it was written, or after the day it reached the
--     office if Rahat moved it there later (from a Class teacher who left),
--     so the office is not counted late for days it never had it, and a
--     message written on a Sunday is first late on Tuesday, as one written
--     on Monday is. A reply stops it; the family writing again starts it
--     from that day.
-- Such a request moves up the line once late and does not close itself for
-- silence. Called only by the functions below.
create or replace function public.request_late_from(p_request uuid, s uuid) returns date
language sql stable security definer set search_path = '' as $$
  select case
           when r.asker_kind = 'staff' then r.needed_by
           else public.first_school_day_from(r.school_id,
                  greatest((coalesce(asked.first_at, r.last_message_at) at time zone 'Asia/Kolkata')::date,
                           (rr.reached_at at time zone 'Asia/Kolkata')::date))
         end
    from public.requests r
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    -- A family's round starts at its first message since the school last
    -- answered, so a parent's own "Any update?" never starts it again.
    left join lateral (
      select min(m.sent_at) as first_at
        from public.request_messages m
       where m.request_id = r.id and m.school_id = r.school_id and m.side = 'asker'
         and m.sent_at > coalesce((select max(a.sent_at) from public.request_messages a
                                    where a.request_id = r.id and a.school_id = r.school_id
                                      and a.side = 'recipient'), '-infinity'::timestamptz)
    ) asked on r.asker_kind = 'family'
   where r.id = p_request and r.school_id = s and r.closes_by is null
     and ((r.asker_kind = 'staff' and r.needed_by is not null and rr.kind in ('staff', 'office', 'department'))
          or (r.asker_kind = 'family' and r.last_message_side = 'asker' and rr.kind in ('office', 'department')));
$$;
revoke execute on function public.request_late_from(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.request_late_from(uuid, uuid) is
  'The day a request''s lateness counts from, null when it is not late work: the needed-by day of work a member of staff asked of a member of staff, a department or the office (never a substitution request); the first school day on or after the day a family first wrote since the school last answered, to the office or a department (or the day it reached them, if later), so the family writing again does not start it afresh. Late work moves up the line and does not close itself for silence.';

-- Whether a member of staff is on Rahat today: a sign-in, a role that signs
-- in, joined and not yet left, as department_people_today() reads it.
-- Called only by the functions below.
create or replace function public.staff_on_rahat_today(s uuid, p_staff uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.id = p_staff and st.school_id = s and st.user_id is not null
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
revoke execute on function public.staff_on_rahat_today(uuid, uuid) from public, anon, authenticated, service_role;

-- How high a member of staff stands in the line late work climbs, so it only
-- ever moves up: 3 the principal (the Principal kind, in charge of no part of
-- the school); 2 an in-charge of the whole school (a vice principal); 1 an
-- in-charge of only some Classes (a wing's in-charge); 0 everyone else.
-- Counted today. Called only by the functions below.
create or replace function public.late_work_rank(s uuid, p_staff uuid) returns integer
language sql stable security definer set search_path = '' as $$
  with charge as (
    select bool_or(ra.class_level_ids is null) as whole
      from public.responsibility_assignments ra
     where ra.school_id = s and ra.staff_id = p_staff and ra.code = 'in_charge'
       and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
       and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  )
  select case
           when p_staff is null then 0
           when (select c.whole from charge c) then 2
           when (select c.whole from charge c) is not null then 1
           when exists (select 1 from public.staff st where st.id = p_staff and st.school_id = s and st.role = 'principal') then 3
           else 0
         end;
$$;
revoke execute on function public.late_work_rank(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.late_work_rank(uuid, uuid) is
  'How high a member of staff stands in the line late work climbs, today: 3 the principal (Principal kind, in charge of no part), 2 an in-charge of the whole school, 1 an in-charge of only some Classes, 0 everyone else. Late work only moves to someone higher than whoever has it.';

-- ─── §3 request_escalations ─────────────────────────────────────────────────

create table public.request_escalations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- 1: the holder is reminded; 2: the one above them; 3: the principal.
  step smallint not null,
  -- Whom it reached. On step 1, whoever had it then, or nobody when it was
  -- a department's that nobody was handling yet (it waits for all of them).
  staff_id uuid,
  -- As what: the holder, the head of a department, the in-charge of the
  -- Class, the admin, or the principal.
  reached_as text not null,
  -- The day its lateness counted from (request_late_from()): a round of
  -- the climb. A family's message answered and written again climbs again
  -- from its new day; the rows of the earlier round stay as they were.
  late_from date not null,
  -- How many school days late it was when it reached them.
  school_days_late integer not null,
  reached_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (request_id, school_id) references public.requests (id, school_id) on delete cascade,
  foreign key (staff_id, school_id)
    references public.staff (id, school_id) on delete set null (staff_id),
  constraint request_escalations_step_check check (
    (step = 1 and reached_as = 'holder')
    or (step = 2 and reached_as in ('head', 'in_charge', 'admin'))
    or (step = 3 and reached_as = 'principal')
  ),
  constraint request_escalations_late_check check (school_days_late >= 1)
);

comment on table public.request_escalations is
  'Each time late work reached someone (the owner, 27 November 2026): the holder''s reminder (step 1), the one above them (step 2: a department''s head, the in-charge of the Class, or the admin) and the principal (step 3), with whom it reached, the day its lateness counted from (one round of the climb each) and how many school days late it was. Written only by Rahat''s clock (late_work_steps()); never changed; each member of staff reads only the rows that reached them.';

alter table public.request_escalations enable row level security;
-- One reminder per piece of work, and each person reached at most once by it.
create unique index request_escalations_one_reminder on public.request_escalations (request_id, late_from) where step = 1;
create unique index request_escalations_once_each on public.request_escalations (request_id, late_from, staff_id) where step > 1;
create index request_escalations_request_idx on public.request_escalations (request_id, school_id);
create index request_escalations_staff_idx on public.request_escalations (staff_id, school_id);
create index request_escalations_school_idx on public.request_escalations (school_id);

-- Never changed once written. A whole school's deletion still takes its
-- rows with it, and a member of staff removed from the list leaves their
-- rows with nobody named, as the foreign keys say.
create or replace function public.request_escalations_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (to_jsonb(new) - 'staff_id') is distinct from (to_jsonb(old) - 'staff_id')
     or (new.staff_id is not null and new.staff_id is distinct from old.staff_id) then
    raise exception 'late work''s steps are kept as they were (row %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.request_escalations_guard() from public, anon, authenticated, service_role;
create trigger request_escalations_guard before update on public.request_escalations
  for each row execute function public.request_escalations_guard();

grant select on public.request_escalations to authenticated;
create policy request_escalations_own_read on public.request_escalations for select
  to authenticated
  using (
    (staff_id, school_id) in (
      select st.id, st.school_id from public.staff st where st.user_id = (select auth.uid())
    )
  );

-- ─── §4 who is above whoever has it ─────────────────────────────────────────

-- The one above whoever has a piece of work (the owner, 27 November 2026):
--   - work to a department (the office's included): the department's head
--     today, unless whoever took it is the principal or in charge of the
--     whole school;
--   - work to a person: the head today of a switched-on department they are
--     in and do not head, unless they are the principal or in charge of the
--     whole school, whom a department's head is not above;
--   - else, for work to a person, the in-charge of the Class it is about
--     (its Section, the Class teacher's Section it went through, or the
--     teaching group's Sections): one of those Classes first, else one of
--     the whole school; only one higher than the person who has it
--     (late_work_rank()), so a wing's in-charge's work goes only to one of
--     the whole school, and the principal's or a whole-school in-charge's
--     to none;
--   - else the school's admin.
-- Each on Rahat today, and never the person who has it or the person who
-- asked. Several are named when several hold the same place (two heads).
-- Called only by late_work_steps().
create or replace function public.late_work_above(s uuid, p_request uuid, p_holder uuid, p_asker uuid)
returns table (staff_id uuid, reached_as text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_rr public.request_recipients%rowtype;
  v_about uuid;
  v_rank integer := public.late_work_rank(s, p_holder);
begin
  select rr.* into v_rr from public.request_recipients rr
   where rr.request_id = p_request and rr.school_id = s and rr.current;
  if not found then
    return;
  end if;
  select r.about_section_id into v_about from public.requests r where r.id = p_request and r.school_id = s;

  if v_rr.kind in ('office', 'department') then
    return query
      select distinct m.staff_id, 'head'::text
        from public.department_members m
       where m.school_id = s and m.department_id = v_rr.department_id and m.is_head and v_rank < 2
         and public.heads_department_today(s, v_rr.department_id, m.staff_id)
         and m.staff_id is distinct from p_holder and m.staff_id is distinct from p_asker;
    if found then
      return;
    end if;
  else
    return query
      select distinct h.staff_id, 'head'::text
        from public.department_members mine
        join public.departments d on d.id = mine.department_id and d.school_id = mine.school_id and d.is_on
        join public.department_members h on h.department_id = mine.department_id and h.school_id = mine.school_id and h.is_head
       where mine.school_id = s and mine.staff_id = p_holder and v_rank < 2
         and mine.valid_from <= v_today and (mine.valid_to is null or mine.valid_to >= v_today)
         and not public.heads_department_today(s, mine.department_id, p_holder)
         and public.heads_department_today(s, h.department_id, h.staff_id)
         and h.staff_id is distinct from p_holder and h.staff_id is distinct from p_asker;
    if found then
      return;
    end if;

    return query
      with secs as (
        select v_about as id where v_about is not null
        union
        select v_rr.via_section_id where v_rr.via_section_id is not null
        union
        select tgs.section_id from public.teaching_group_sections tgs
         where tgs.school_id = s and tgs.teaching_group_id = v_rr.via_teaching_group_id
      ),
      levels as (
        select sec.class_level_id from public.sections sec join secs on secs.id = sec.id
         where sec.school_id = s and sec.class_level_id is not null
      ),
      charge as (
        select ra.staff_id, (ra.class_level_ids is null) as whole_school
          from public.responsibility_assignments ra
         where ra.school_id = s and ra.code = 'in_charge'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and (ra.class_level_ids is null or ra.class_level_ids && array(select l.class_level_id from levels l))
           -- Only someone higher than the holder: a whole-school in-charge
           -- (2) above anyone below 2, one of some Classes (1) only above 0.
           and (case when ra.class_level_ids is null then 2 else 1 end) > v_rank
           and ra.staff_id is distinct from p_holder and ra.staff_id is distinct from p_asker
           and public.staff_on_rahat_today(s, ra.staff_id)
      )
      select distinct c.staff_id, 'in_charge'::text from charge c
       where c.whole_school = not exists (select 1 from charge c2 where not c2.whole_school);
    if found then
      return;
    end if;
  end if;

  return query
    select st.id, 'admin'::text from public.staff st
     where st.school_id = s and st.role = 'admin'
       and public.staff_on_rahat_today(s, st.id)
       and st.id is distinct from p_holder and st.id is distinct from p_asker;
end;
$$;
revoke execute on function public.late_work_above(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.late_work_above(uuid, uuid, uuid, uuid) is
  'Who is above whoever has a piece of late work: a department''s head; for work to a person, the head of a department they are in and do not head (not for the principal or a whole-school in-charge), else an in-charge of the Class it is about higher than the holder (late_work_rank()), else the admin. On Rahat today, never the holder or the asker.';

-- The principal late work reaches last: the Principal kind on Rahat today,
-- not an in-charge of only some Classes (as schools_i_principal() reads the
-- signed-in person), never the holder or the asker, and only someone higher
-- than the holder (late_work_rank()): a vice principal's late work reaches
-- the principal, not another vice principal, and the principal's own has no
-- one at this step. Called only by
-- late_work_steps().
create or replace function public.late_work_principals(s uuid, p_holder uuid, p_asker uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id from public.staff st
   where st.school_id = s and st.role = 'principal'
     and public.staff_on_rahat_today(s, st.id)
     and st.id is distinct from p_holder and st.id is distinct from p_asker
     and public.late_work_rank(s, st.id) > public.late_work_rank(s, p_holder)
     and not exists (
       select 1 from public.responsibility_assignments ra
        where ra.school_id = s and ra.staff_id = st.id and ra.code = 'in_charge' and ra.class_level_ids is not null
          and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
          and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
     );
$$;
revoke execute on function public.late_work_principals(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- ─── §5 the steps, for the clock ────────────────────────────────────────────

-- Each open piece of late work (request_late_from()), by its school days
-- late:
-- school days late 1, its holder is reminded; 1 + N, the one above; 1 + 2N,
-- the principal, N being the school's step (1 by default). Each step is
-- taken once, to whoever holds that place on the day it is taken (a head
-- named later is not sent work already past her step), each person at most
-- once for each piece of work, and an event is kept for each. A step that
-- found nobody (no head, no admin) is taken again at the next run, so it
-- reaches whoever holds the place once someone does. Each round of the
-- climb (its late_from) takes its steps afresh: a family's message answered
-- and written again starts from the reminder. Answers how many rows
-- it wrote.
-- Called only by requests_upkeep().
create or replace function public.late_work_steps(p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_r record;
  v_late integer;
  v_step integer;
  v_holder uuid;
  v_n integer;
  v_count integer := 0;
begin
  for v_r in
    select w.* from (
      select r.id, r.school_id, r.asker_staff_id, r.sent_at,
             public.request_late_from(r.id, r.school_id) as late_from,
             rr.kind as to_kind, rr.staff_id as to_staff, rr.claimed_by
        from public.requests r
        join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
       where r.state = 'open'
         -- Only these can be late work (request_late_from() decides).
         and ((r.asker_kind = 'staff' and r.needed_by < p_today)
              or (r.asker_kind = 'family' and r.last_message_side = 'asker'))
    ) w
     where w.late_from < p_today
     order by w.sent_at, w.id
  loop
    v_late := public.school_days_late(v_r.school_id, v_r.late_from, p_today);
    if v_late < 1 then
      continue;
    end if;
    v_step := public.late_work_step_days(v_r.school_id);
    v_holder := case when v_r.to_kind = 'staff' then v_r.to_staff else v_r.claimed_by end;

    with put as (
      insert into public.request_escalations (request_id, school_id, step, staff_id, reached_as, late_from, school_days_late)
      values (v_r.id, v_r.school_id, 1, v_holder, 'holder', v_r.late_from, v_late)
      on conflict (request_id, late_from) where step = 1 do nothing
      returning request_id, school_id, step, reached_as
    )
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    select p.school_id, null, 'request', p.request_id, 'request.late',
           jsonb_build_object('step', p.step, 'as', p.reached_as)
      from put p;
    get diagnostics v_n = row_count;
    v_count := v_count + v_n;

    if v_late >= 1 + v_step then
      with put as (
        insert into public.request_escalations (request_id, school_id, step, staff_id, reached_as, late_from, school_days_late)
        select v_r.id, v_r.school_id, 2, a.staff_id, a.reached_as, v_r.late_from, v_late
          from public.late_work_above(v_r.school_id, v_r.id, v_holder, v_r.asker_staff_id) a
         where not exists (
           select 1 from public.request_escalations e where e.request_id = v_r.id and e.late_from = v_r.late_from and e.step = 2
         )
        on conflict (request_id, late_from, staff_id) where step > 1 do nothing
        returning request_id, school_id, step, reached_as
      )
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      select p.school_id, null, 'request', p.request_id, 'request.late',
             jsonb_build_object('step', p.step, 'as', p.reached_as)
        from put p;
      get diagnostics v_n = row_count;
      v_count := v_count + v_n;
    end if;

    if v_late >= 1 + 2 * v_step then
      with put as (
        insert into public.request_escalations (request_id, school_id, step, staff_id, reached_as, late_from, school_days_late)
        select v_r.id, v_r.school_id, 3, p.id, 'principal', v_r.late_from, v_late
          from public.late_work_principals(v_r.school_id, v_holder, v_r.asker_staff_id) as p(id)
         where not exists (
           select 1 from public.request_escalations e where e.request_id = v_r.id and e.late_from = v_r.late_from and e.step = 3
         )
        on conflict (request_id, late_from, staff_id) where step > 1 do nothing
        returning request_id, school_id, step, reached_as
      )
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      select p.school_id, null, 'request', p.request_id, 'request.late',
             jsonb_build_object('step', p.step, 'as', p.reached_as)
        from put p;
      get diagnostics v_n = row_count;
      v_count := v_count + v_n;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.late_work_steps(date) from public, anon, authenticated, service_role;
comment on function public.late_work_steps(date) is
  'For Rahat''s clock, through requests_upkeep(): moves each open piece of late work (request_late_from()) up the line by its school days late (1: the holder is reminded; 1 + N: the one above; 1 + 2N: the principal; N the school''s late_work_step_days), each step once and each person at most once, with an event for each. Answers how many it reached.';

-- ─── §6 the clock ───────────────────────────────────────────────────────────

-- 20261121180000's upkeep, with late work kept open past its
-- quiet days and late_work_steps() run last.
create or replace function public.requests_upkeep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_closed integer;
  v_expired integer;
  v_moved integer := 0;
  v_freed integer;
  v_late integer;
  v_r record;
  v_present boolean;
  v_holds boolean;
  v_new uuid;
  v_reason text;
  v_office boolean;
  v_name text;
  v_label text;
  v_dept public.departments%rowtype;
begin
  -- A cover request closes as done once that Section's register for that
  -- day has every child placed in it marked.
  with done as (
    update public.requests r
       set state = 'done', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.closes_by = 'register'
       and r.about_section_id is not null and r.about_on <= v_today
       and exists (
         select 1 from public.enrollments e
         join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
          where e.school_id = r.school_id and e.section_id = r.about_section_id
            and e.valid_from <= r.about_on and (e.valid_to is null or e.valid_to >= r.about_on)
       )
       and not exists (
         select 1 from public.enrollments e
         join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
          where e.school_id = r.school_id and e.section_id = r.about_section_id
            and e.valid_from <= r.about_on and (e.valid_to is null or e.valid_to >= r.about_on)
            and not exists (
              select 1 from public.attendance a
               where a.school_id = e.school_id and a.student_id = e.student_id and a.day = r.about_on
            )
       )
    returning r.id, r.school_id
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select d.id, d.school_id, 'rahat', 'The register for that day was taken, so Rahat closed this.', 'closed_by_record'
      from done d
    returning request_id, school_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select s.school_id, null, 'request', s.request_id, 'request.closed_by_record', '{}'::jsonb from said s;
  get diagnostics v_closed = row_count;

  -- Nothing written for seven days, and past its needed-by day: it expires.
  -- Late work does not (request_late_from(): dated work between staff, a
  -- family's unanswered message to the office): once late it moves up the
  -- line (late_work_steps(), below) and stays until it is answered, done,
  -- declined or taken back (the owner, 27 November 2026).
  with gone as (
    update public.requests r
       set state = 'expired', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.expires_on < v_today
       and public.request_late_from(r.id, r.school_id) is null
    returning r.id, r.school_id
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select g.id, g.school_id, 'rahat', 'Nothing more was written in time, so Rahat closed this.', 'expired'
      from gone g
    returning request_id, school_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select s.school_id, null, 'request', s.request_id, 'request.expired', '{}'::jsonb from said s;
  get diagnostics v_expired = row_count;

  -- An open request to a member of staff moves on: one to a Section's Class
  -- teacher to the new Class teacher on the handover date; one to a teaching
  -- group's teacher to its new teacher; and one to someone who has left, when
  -- nobody took their post, to the office. The asker is told by Rahat's line.
  for v_r in
    select r.id, r.school_id, r.asker_staff_id, rr.id as rr_id, rr.staff_id, rr.via,
           rr.via_section_id, rr.via_teaching_group_id
      from public.requests r
      join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
     where r.state = 'open' and rr.kind = 'staff'
     order by r.sent_at
  loop
    v_present := v_r.staff_id is not null and exists (
      select 1 from public.staff st
       where st.id = v_r.staff_id and st.school_id = v_r.school_id and st.user_id is not null
         and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
         and (st.left_on is null or st.left_on >= v_today)
    );
    v_new := null;
    v_office := false;

    if v_r.via = 'class_teacher' and v_r.via_section_id is not null then
      v_holds := v_present and exists (
        select 1 from public.responsibility_assignments ra
         where ra.school_id = v_r.school_id and ra.staff_id = v_r.staff_id and ra.section_id = v_r.via_section_id
           and ra.code in ('class_teacher', 'co_class_teacher')
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
      );
      if not v_holds then
        select ra.staff_id into v_new
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where ra.school_id = v_r.school_id and ra.section_id = v_r.via_section_id and ra.code = 'class_teacher'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ra.staff_id is distinct from v_r.staff_id
           and ra.staff_id is distinct from v_r.asker_staff_id
         order by ra.valid_from desc
         limit 1;
      end if;
    elsif v_r.via = 'subject_teacher' and v_r.via_teaching_group_id is not null then
      v_holds := v_present and exists (
        select 1 from public.teaching_assignments ta
         where ta.school_id = v_r.school_id and ta.staff_id = v_r.staff_id
           and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
      );
      if not v_holds then
        select ta.staff_id into v_new
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
         where ta.school_id = v_r.school_id and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id is distinct from v_r.staff_id
           and ta.staff_id is distinct from v_r.asker_staff_id
         order by ta.valid_from desc
         limit 1;
      end if;
    else
      v_holds := v_present;
    end if;

    if v_holds then
      continue;
    end if;
    if v_new is null then
      if v_present then
        continue;
      end if;
      v_office := true;
    end if;
    v_reason := case when v_present then 'handover' else 'left' end;

    update public.request_recipients set current = false, moved_at = now(), moved_reason = v_reason
     where id = v_r.rr_id;
    if v_office then
      v_name := 'The office';
      v_label := null;
      insert into public.request_recipients (request_id, school_id, kind, via, name, department_id)
      select v_r.id, v_r.school_id, 'office', 'office', v_name, o.id
        from public.departments o
       where o.school_id = v_r.school_id and o.built_in_key = 'office';
    else
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_name
        from public.staff st where st.id = v_new and st.school_id = v_r.school_id;
      v_label := public.request_via_label(v_r.school_id, v_r.via, v_r.via_section_id, v_r.via_teaching_group_id);
      insert into public.request_recipients (
        request_id, school_id, kind, staff_id, via, via_section_id, via_teaching_group_id, name, label
      ) values (
        v_r.id, v_r.school_id, 'staff', v_new, v_r.via, v_r.via_section_id, v_r.via_teaching_group_id, v_name, v_label
      );
    end if;
    insert into public.request_messages (request_id, school_id, side, body, line)
    values (v_r.id, v_r.school_id, 'rahat', 'Rahat moved this to ' || v_name || coalesce(', ' || v_label, '') || '.', 'moved');
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_r.school_id, null, 'request', v_r.id, 'request.moved',
            jsonb_build_object('reason', v_reason, 'to', case when v_office then 'office' else 'staff' end));
    v_moved := v_moved + 1;
  end loop;

  -- An open request to a department that has since been switched off moves
  -- to the department that takes its work. The asker is told by Rahat's line.
  for v_r in
    select r.id, r.school_id, rr.id as rr_id, rr.department_id
      from public.requests r
      join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
      join public.departments d on d.id = rr.department_id and d.school_id = rr.school_id
     where r.state = 'open' and rr.kind = 'department' and not d.is_on
     order by r.sent_at
  loop
    select d.* into v_dept from public.departments d
     where d.id = public.department_for_work(v_r.school_id, v_r.department_id) and d.school_id = v_r.school_id;
    if not found then
      continue;
    end if;
    v_name := case when v_dept.built_in_key = 'office' then 'The office' else v_dept.name end;
    update public.request_recipients set current = false, moved_at = now(), moved_reason = 'department_off'
     where id = v_r.rr_id;
    insert into public.request_recipients (request_id, school_id, kind, via, name, department_id)
    values (v_r.id, v_r.school_id,
            case when v_dept.built_in_key = 'office' then 'office' else 'department' end,
            case when v_dept.built_in_key = 'office' then 'office' else 'department' end,
            v_name, v_dept.id);
    insert into public.request_messages (request_id, school_id, side, body, line)
    values (v_r.id, v_r.school_id, 'rahat', 'Rahat moved this to ' || v_name || '.', 'moved');
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_r.school_id, null, 'request', v_r.id, 'request.moved',
            jsonb_build_object('reason', 'department_off',
                               'to', case when v_dept.built_in_key = 'office' then 'office' else 'department' end));
    v_moved := v_moved + 1;
  end loop;

  -- A department's open request (the office's included) taken by someone
  -- who is no longer in the department today, or who is away for the whole
  -- of today and still away on the day it is needed by (at once, when it
  -- gave no such day), is nobody's again: waiting for everyone in it.
  with due as (
    select rr.id, rr.request_id, rr.school_id,
           case when rr.claimed_by in (select public.department_readers_today(rr.school_id, rr.department_id))
                then 'away' else 'not_in_department' end as why
      from public.request_recipients rr
      join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
     where r.state = 'open' and rr.current and rr.kind in ('office', 'department') and rr.claimed_by is not null
       and (rr.claimed_by not in (select public.department_readers_today(rr.school_id, rr.department_id))
            or public.staff_away_until(rr.school_id, rr.claimed_by, v_today) >= coalesce(r.needed_by, v_today))
  ),
  freed as (
    update public.request_recipients rr
       set claimed_by = null, claimed_at = null
      from due
     where rr.id = due.id
    returning due.request_id, due.school_id, due.why
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select f.school_id, null, 'request', f.request_id, 'request.released', jsonb_build_object('reason', f.why) from freed f;
  get diagnostics v_freed = row_count;

  -- Late work moves up the line, once everything above has settled who has
  -- each request today.
  v_late := public.late_work_steps(v_today);

  return jsonb_build_object('closed_by_record', v_closed, 'expired', v_expired, 'moved', v_moved, 'freed', v_freed,
                            'late', v_late);
end;
$$;
revoke execute on function public.requests_upkeep() from public, anon, authenticated;
grant execute on function public.requests_upkeep() to service_role;
comment on function public.requests_upkeep() is
  'For Rahat''s clock only: closes a cover request once its register is taken; expires a request seven days after its last message, or after its needed-by day if later, unless it is late work (request_late_from()); moves an open request on from a Class teacher who handed over, a group''s teacher who no longer teaches it, a leaver (to the office, when nobody took their post), or a department switched off (to the department taking its work), telling the asker in Rahat''s own line; and puts a department''s request back to the others when whoever was handling it is no longer in the department, or is away for the whole of today and still away on the day it is needed by; and moves late work up the line (late_work_steps()). Answers counts only.';

-- ─── §7 what late work waits for the signed-in person ───────────────────────

-- The signed-in member of staff's late work at a school, while it is open:
--   - 'holder': work they have (sent to them, a department's they are
--     handling, or a department's of theirs nobody is handling yet) that
--     Rahat found late;
--   - 'head', 'in_charge', 'admin', 'principal': work that reached them
--     because it is late with someone else.
-- With its title, whether a member of staff or a family asked and who, who
-- has it (nobody named for a department's that nobody is handling), the
-- department it went to, the needed-by day (staff work only), the day it
-- counts from, the school days late today (only this round's steps: a
-- family's message answered and written again reaches each person again
-- only when its new round reaches their step), when it reached them, and whether they may
-- open the conversation (they are a side of it: requests_i_see()). One
-- item per piece of work, and never the asker's own as its holder. Never
-- its messages.
create or replace function public.late_work_i_see(s uuid)
returns table (
  request_id uuid, reached_as text, reached_at timestamptz, kind text, title text, asker_kind text, asker_name text,
  holder_staff_id uuid, holder_name text, department_name text, needed_by date, late_from date,
  school_days_late integer, opens boolean
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  me as (
    select st.id from public.staff st
     where st.user_id = (select auth.uid()) and st.school_id = s
       and public.staff_on_rahat_today(s, st.id)
  ),
  mine as (
    select e.request_id, e.reached_as, e.reached_at
      from public.request_escalations e
      join me on me.id = e.staff_id
     where e.school_id = s and e.step > 1
       and e.late_from = public.request_late_from(e.request_id, s)
    union all
    select e.request_id, 'holder', e.reached_at
      from public.request_escalations e
      join public.request_recipients rr on rr.request_id = e.request_id and rr.school_id = e.school_id and rr.current
      cross join me
     where e.school_id = s and e.step = 1
       and e.late_from = public.request_late_from(e.request_id, s)
       and not exists (
         select 1 from public.requests ra where ra.id = e.request_id and ra.school_id = s and ra.asker_staff_id = me.id
       )
       and ((rr.kind = 'staff' and rr.staff_id = me.id)
            or (rr.kind in ('office', 'department') and rr.claimed_by = me.id)
            or (rr.kind in ('office', 'department') and rr.claimed_by is null
                and me.id in (select public.department_people_today(s, rr.department_id))))
  ),
  -- One item per piece of work: what reached them as the one above or the
  -- principal before what they hold (a head of a department nobody has
  -- taken the work in is both).
  one_each as (
    select distinct on (mine.request_id) mine.request_id, mine.reached_as, mine.reached_at
      from mine
     order by mine.request_id, (mine.reached_as = 'holder'), mine.reached_at
  ),
  seen as (select public.requests_i_see() as id),
  late as (
    select m.*, public.request_late_from(m.request_id, s) as late_from from one_each m
  )
  select r.id, m.reached_as, m.reached_at, r.kind, r.title, r.asker_kind, r.asker_name,
         case when rr.kind = 'staff' then rr.staff_id else rr.claimed_by end,
         case when rr.kind = 'staff' then rr.name
              when rr.claimed_by is not null then coalesce(nullif(btrim(h.full_name), ''), 'A member of staff')
         end,
         case when rr.kind = 'office' then 'The office' when rr.kind = 'department' then d.name end,
         r.needed_by,
         m.late_from,
         public.school_days_late(s, m.late_from, (select today.d from today)),
         r.id in (select seen.id from seen)
    from late m
    join public.requests r on r.id = m.request_id and r.school_id = s
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    left join public.staff h on h.id = rr.claimed_by and h.school_id = rr.school_id
    left join public.departments d on d.id = rr.department_id and d.school_id = rr.school_id
   where r.state = 'open' and m.late_from is not null
     and public.school_days_late(s, m.late_from, (select today.d from today)) >= 1
   order by m.late_from, r.id;
$$;
revoke execute on function public.late_work_i_see(uuid) from public, anon;
grant execute on function public.late_work_i_see(uuid) to authenticated;
comment on function public.late_work_i_see(uuid) is
  'The signed-in member of staff''s late work at a school while it is open: what they hold that Rahat found late, and what reached them as the one above or the principal, with its title, who asked (a member of staff or a family), who has it, the department, the needed-by day, the day it counts from, the school days late today, when it reached them, and whether they may open the conversation. Never its messages (the owner, 27 November 2026: never monitoring).';

reset lock_timeout;
