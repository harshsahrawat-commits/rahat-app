-- Work reaches a department: a request can be addressed to a department and
-- waits in its shared inbox, whoever opens or answers it first is handling
-- it and the others see who is, the head hands it on, and it goes back to
-- the others when whoever is handling it leaves or is away longer than it
-- can wait. The office's
-- conversations move under the Office department. The principal's tile gets
-- its counts. And only people who can sign in keep a department staffed
-- (docs/groundwork-plan.md, D3; docs/departments.md).
--
-- WHY THIS EXISTS. Mrs Sharma presses "I have not received it" under her
-- October payslip. It should go to Finance, where Ms Kapoor holds the job
-- "Payslips", so it reaches her first; if she is away it waits for the
-- rest of Finance; and the principal sees only "Finance: 1 open". Until now a request reached one person, a family or "the office"
-- (whoever admits children), and departments (20261120220000) held people
-- but received nothing. The owner decided on 20 November 2026 that work
-- reaches a department's shared inbox, that a department may have a head and
-- named jobs, that the Office department takes over "the office", that the
-- principal sees a department as counts only, and that a department with
-- nobody in it must never happen; on 21 November 2026 he decided that only
-- someone who can sign in keeps a department staffed (#901, "a").
--
-- WHAT IT CHANGES.
--   §1 Only people who can sign in keep a department staffed. A member on a
--      kind of account with no sign-in (a driver) no longer counts for the
--      never-empty rule, so moving the last such person's colleague out is
--      refused, and so is moving someone to a no-sign-in kind, or making
--      their kind no-sign-in, when a department would then have nobody who
--      can sign in.
--   §2 Who is in a department today and on Rahat, the department a
--      department's work reaches (itself while on, else the one named to
--      take its work), whether someone heads it today, and whether someone
--      is away on a day.
--   §3 request_recipients can name a department (kind 'department') and the
--      named job it reached first. A request to the office keeps its kind
--      'office' and now names the Office department too. Moved on because a
--      department was switched off is a new reason.
--   §4 Who reads: everyone in a department today reads the requests to it,
--      and so does the school's admin, in every department. The office's are
--      read by whoever is in the Office department, no longer by whoever
--      admits children, and the address book offers "the office" while
--      someone on Rahat is in it (request_office_today(), which
--      request_people() reads, now names the Office's people).
--   §5 request_departments(): the departments a member of staff may write
--      to. Parents still write only to the office.
--   §6 send_request() takes a department and a named job of Rahat's
--      ("payslips"): it goes to the department that takes that department's
--      work, and straight to the job's holder when exactly one is at work
--      today.
--   §7 Handling: whoever opens one first is handling it (claim_request, now
--      for any department; there is no button for it, by the owner's
--      decision of 21 November 2026), the head or the admin hands it on
--      (hand_request), and whoever is handling it, the head or the admin
--      lets it go back to the others (release_request). A first answer or
--      "I'll do it" makes an item nobody is handling the writer's, as the
--      office's did. Its asker never handles it: the member of staff who
--      asked it, or a parent of the child a family's question is from (a
--      clerk whose own child is at the school), which the office's claim
--      allowed until now.
--   §8 The clock: a request to a department that was switched off moves to
--      the department taking its work, and its asker is told; an item being
--      handled by someone who is no longer in the department today, or is
--      away for the whole of today and still away on the day it is needed by
--      (at once, when it gave no such day), goes back to the others. Rahat's prepared replies reach whoever is handling a
--      department's item, as they reached whoever had the office's.
--   §9 department_work_counts(): for the principal's tile, per switched-on
--      department, how many requests are open, how many nobody is handling
--      yet, and since when the oldest has waited. Counts only.
--
-- WHO READS WHAT. A request to a department is read by everyone in it today
-- who is on Rahat, by its asker, and by the school's admin, who reads and
-- acts on every department's work (the owner, 21 November 2026: "Treat admin
-- as the all powerful who can view anything and do anything inside a
-- school", in place of his decision 9 of 10 November that the admin reads no
-- one's conversations). That holds for the Office too: the office's
-- conversations, read until now by whoever admits children, are read by
-- whoever is in the Office department, and by the admin. The principal reads
-- none they are not in, and sees the counts, which carry no name and no
-- words. A conversation between two people is still read by its two sides
-- only: the owner's wider rule for the admin is later work.
--
-- HINTS raised here, put into words by the screens: request_not_department,
-- request_not_head, request_hand_to; and, as before, request_to,
-- request_out_of_reach, request_nobody, request_not_yours, request_closed,
-- request_not_office, department_would_be_empty.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only, and a change of who reads
-- the office's conversations. send_request() is dropped and created again
-- with two more arguments, both with defaults, at its end: the deployed app
-- calls it by name, so its calls reach the new function unchanged. The
-- deployed app never sends to a department, so no request it reads has the
-- new kind; a request to the office keeps its kind, and claim_request()
-- answers it as before, except that its asker (a clerk whose own child's
-- question it is) no longer takes it: the deployed page then says that a
-- colleague has it, a line this pull request's page drops, and production
-- holds no school. request_people() keeps its body and offers
-- the same people, with "the office" offered while someone on Rahat is in
-- the Office department rather than while someone admits children: D1 put
-- every admin and whoever admits children in the Office as it switched on,
-- so the two begin as the same people. The one rule that can
-- refuse something the deployed app does is §1's: changing someone's kind to
-- one with no sign-in when that would leave a department with nobody who
-- can sign in, which the deployed Staff page answers as a department left
-- with nobody, with the words under the last day (the code of this pull
-- request puts them under the kind). Production holds no school until the
-- owner sets up the first one (CLAUDE.md, "Working with the owner"), so no
-- conversation changes hands on the day this lands.
--
-- REVERSE: supabase/reverse/20261121180000_work_reaches_departments.sql.

set lock_timeout = '10s';

-- ─── §1 only people who can sign in keep a department staffed ───────────────

-- 20261120220000's walk, counting only members whose kind of account signs
-- in (#901): a department whose only member is a driver has nobody to read
-- its work. Someone not yet invited still counts: their kind signs in, and
-- the admin can invite them.
create or replace function public.department_first_empty_day(p_department uuid) returns date
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_until date;
begin
  loop
    select max(least(coalesce(m.valid_to, 'infinity'::date), coalesce(st.left_on, 'infinity'::date))) into v_until
    from public.department_members m
    join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
    join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id and not k.no_sign_in
    where m.department_id = p_department
      and m.valid_from <= v_day
      and coalesce(st.joined_on, m.valid_from) <= v_day
      and coalesce(m.valid_to, 'infinity'::date) >= v_day
      and coalesce(st.left_on, 'infinity'::date) >= v_day;
    if v_until is null then
      return v_day;
    end if;
    if v_until = 'infinity'::date then
      return null;
    end if;
    v_day := v_until + 1;
  end loop;
end;
$$;
revoke execute on function public.department_first_empty_day(uuid) from public, anon, authenticated, service_role;
comment on function public.department_first_empty_day(uuid) is
  'The first day from today on which a department has nobody in it who can sign in, by its memberships'' dates, its members'' joining and last days at the school, and their kinds of account (a kind with no sign-in does not count, #901); null when it is covered for good. Called only by the rules that keep a switched-on department from being empty.';

-- Moving someone to a kind of account with no sign-in takes them out of the
-- count, so it is asked as a last day is: refused when one of their
-- switched-on departments would then have nobody who can sign in. The
-- trigger names no column, as staff_admin_joins_office does, so a kind set by
-- another trigger is asked too. Their departments are locked in one order,
-- as staff_left_ends_departments() locks them.
create or replace function public.staff_kind_keeps_departments() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department uuid;
begin
  if exists (
    select 1 from public.staff_kinds k
    where k.id = new.kind_id and k.school_id = new.school_id and not k.no_sign_in
  ) then
    return null;
  end if;
  perform 1 from public.departments d
  where d.id in (
    select m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
  )
  order by d.id
  for no key update;
  for v_department in
    select distinct m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
    order by m.department_id
  loop
    perform public.department_must_stay_staffed(v_department);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_kind_keeps_departments() from public, anon, authenticated;
comment on function public.staff_kind_keeps_departments() is
  'A member of staff moved to a kind of account with no sign-in is refused when one of their switched-on departments would then have nobody who can sign in (hint department_would_be_empty; #901).';
create trigger staff_kind_keeps_departments
  after update on public.staff
  for each row when (new.kind_id is distinct from old.kind_id)
  execute function public.staff_kind_keeps_departments();

-- The same, when a kind itself becomes one with no sign-in. staff_kinds_guard
-- already refuses that while anyone with a sign-in holds it; this asks it of
-- the departments of those who hold it without one yet.
create or replace function public.staff_kinds_no_sign_in_keeps_departments() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department uuid;
begin
  for v_department in
    select distinct m.department_id
    from public.department_members m
    join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
    where st.kind_id = new.id and st.school_id = new.school_id
    order by m.department_id
  loop
    perform public.department_must_stay_staffed(v_department);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_kinds_no_sign_in_keeps_departments() from public, anon, authenticated;
comment on function public.staff_kinds_no_sign_in_keeps_departments() is
  'A kind of account switched to no sign-in is refused when a switched-on department of someone holding it would then have nobody who can sign in (hint department_would_be_empty; #901).';
create trigger staff_kinds_no_sign_in_keeps_departments
  after update of no_sign_in on public.staff_kinds
  for each row when (new.no_sign_in and not old.no_sign_in)
  execute function public.staff_kinds_no_sign_in_keeps_departments();

-- ─── §2 who is in a department today ────────────────────────────────────────

-- Who is in a department today and on Rahat: a place that covers today, of a
-- member of staff with a sign-in who has joined and not yet left, as
-- request_staff_today() reads "on Rahat". They read its inbox and may take
-- its work. Called only by the functions below.
create or replace function public.department_people_today(s uuid, p_department uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select distinct st.id
  from public.department_members m
  join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
  cross join today
  where m.school_id = s and m.department_id = p_department
    and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
    and st.user_id is not null
    and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
    and (st.joined_on is null or st.joined_on <= today.d)
    and (st.left_on is null or st.left_on >= today.d);
$$;
revoke execute on function public.department_people_today(uuid, uuid) from public, anon, authenticated, service_role;

-- Who may read and act on a department's work today: everyone in it
-- (department_people_today()), and the school's admin, who may see and do
-- anything inside the school (the owner, 21 November 2026), in every
-- department whether or not they are in it. Called only by the functions
-- below.
create or replace function public.department_readers_today(s uuid, p_department uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select p.id from public.department_people_today(s, p_department) as p(id)
  union
  select st.id
  from public.staff st
  join public.departments d on d.id = p_department and d.school_id = st.school_id
  cross join today
  where st.school_id = s and st.role = 'admin' and st.user_id is not null
    and (st.joined_on is null or st.joined_on <= today.d)
    and (st.left_on is null or st.left_on >= today.d);
$$;
revoke execute on function public.department_readers_today(uuid, uuid) from public, anon, authenticated, service_role;

-- The departments whose work the signed-in person reads today, in each
-- school they are on the staff of: department_readers_today() asked from the
-- person's side, so those they are in, and every department of a school
-- they are the admin of. Called only by the functions below.
create or replace function public.my_departments_today() returns table (department_id uuid, school_id uuid)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  me as (
    select st.id, st.school_id, st.role
    from public.staff st cross join today
    where st.user_id = (select auth.uid())
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  )
  select m.department_id, m.school_id
  from me
  join public.department_members m on m.staff_id = me.id and m.school_id = me.school_id
  cross join today
  where m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
  union
  select d.id, d.school_id
  from me
  join public.departments d on d.school_id = me.school_id
  where me.role = 'admin';
$$;
revoke execute on function public.my_departments_today() from public, anon, authenticated, service_role;

-- The department a department's work reaches: itself while it is on; while
-- it is off, the department named to take its work, else the Office. Rule 3
-- of 20261120220000 keeps that one switched on, and a department whose work
-- others take cannot be switched off, so one step always ends at a
-- department that is on. Null for a department of another school. Called
-- only by the functions below.
create or replace function public.department_for_work(s uuid, p_department uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case
           when d.is_on then d.id
           else coalesce(
             d.work_goes_to,
             (select o.id from public.departments o where o.school_id = s and o.built_in_key = 'office'))
         end
  from public.departments d
  where d.id = p_department and d.school_id = s;
$$;
revoke execute on function public.department_for_work(uuid, uuid) from public, anon, authenticated, service_role;

-- Whether a member of staff heads a department today: a headship whose days
-- cover today (head_from to head_to, never beyond their place), of someone in
-- the department today and on Rahat. Called only by the functions below.
create or replace function public.heads_department_today(s uuid, p_department uuid, p_staff uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
      select 1 from public.department_members m cross join today
      where m.school_id = s and m.department_id = p_department and m.staff_id = p_staff
        and m.is_head and m.head_from <= today.d and (m.head_to is null or m.head_to >= today.d)
        and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
    )
    and p_staff in (select public.department_people_today(s, p_department));
$$;
revoke execute on function public.heads_department_today(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- The last day a member of staff is away for whole days from a given day:
-- the end of an absence that covers the whole of that day (an approved leave
-- or a day marked, not withdrawn), carried on through any absence that
-- starts by the day after the last one ends, so a leave followed at once by
-- another counts as one. Null when they are not away for the whole of the
-- day. An absence of some periods leaves them at school that day. Called
-- only by the functions below.
create or replace function public.staff_away_until(s uuid, p_staff uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  with recursive away (until) as (
    select max(a.ends_on)
    from public.staff_absences a
    where a.school_id = s and a.staff_id = p_staff
      and a.starts_on <= p_day and a.ends_on >= p_day
      and a.period_ids is null and a.withdrawn_at is null
    union all
    -- Each step ends later than the one before, so the walk ends.
    select (
      select max(a.ends_on)
      from public.staff_absences a
      where a.school_id = s and a.staff_id = p_staff
        and a.starts_on <= w.until + 1 and a.ends_on > w.until
        and a.period_ids is null and a.withdrawn_at is null
    )
    from away w
    where w.until is not null
  )
  select max(away.until) from away;
$$;
revoke execute on function public.staff_away_until(uuid, uuid, date) from public, anon, authenticated, service_role;

-- ─── §3 a request can reach a department ────────────────────────────────────

alter table public.request_recipients
  add column department_id uuid,
  add column job_id uuid;
comment on column public.request_recipients.department_id is
  'The department a request reached: the Office for a request to the office (kind office), any other for kind department.';
comment on column public.request_recipients.job_id is
  'The named job of Rahat''s it reached first (Payslips), when it was sent for one.';

-- No department or named job is ever deleted (one is switched off, the other
-- retired), except with the whole school, whose requests go with it.
alter table public.request_recipients
  add constraint request_recipients_department_fk
    foreign key (department_id, school_id) references public.departments (id, school_id),
  add constraint request_recipients_job_fk
    foreign key (job_id, school_id) references public.department_jobs (id, school_id);
create index request_recipients_department_idx on public.request_recipients (department_id, school_id);
create index request_recipients_job_idx on public.request_recipients (job_id, school_id);

-- Every request to the office is the Office department's.
update public.request_recipients rr
   set department_id = d.id
  from public.departments d
 where rr.kind = 'office' and rr.department_id is null
   and d.school_id = rr.school_id and d.built_in_key = 'office';

alter table public.request_recipients drop constraint request_recipients_kind_check;
alter table public.request_recipients add constraint request_recipients_kind_check check (
  (kind = 'staff' and student_id is null and department_id is null and via in ('person', 'class_teacher', 'subject_teacher'))
  or (kind = 'office' and staff_id is null and student_id is null and department_id is not null and via = 'office')
  or (kind = 'department' and staff_id is null and student_id is null and department_id is not null and via = 'department')
  or (kind = 'family' and staff_id is null and student_id is not null and department_id is null and via = 'family')
);
alter table public.request_recipients add constraint request_recipients_job_check
  check (job_id is null or kind in ('office', 'department'));
alter table public.request_recipients drop constraint request_recipients_claim_check;
alter table public.request_recipients add constraint request_recipients_claim_check check (
  (claimed_at is null or kind in ('office', 'department')) and (claimed_by is null or claimed_at is not null)
);
alter table public.request_recipients drop constraint request_recipients_moved_check;
alter table public.request_recipients add constraint request_recipients_moved_check check (
  current = (moved_at is null)
  and (moved_at is null) = (moved_reason is null)
  and (moved_reason is null or moved_reason in ('handover', 'left', 'department_off'))
);
comment on table public.request_recipients is
  'Who a request reached: one current row (a member of staff, the office, another department, or a child''s family), and any it moved from, with when and why (a Class teacher handed over, the person left, or a department was switched off). A department''s claim (who has it), "I''ll do it" and the first answer''s time. No read state, by the owner''s decision.';

-- 20261110150000's guard, with the department and the named job kept as
-- written too.
create or replace function public.request_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.request_id, new.school_id, new.kind, new.student_id, new.via, new.name, new.label, new.reached_at,
      new.department_id, new.job_id)
       is distinct from (old.request_id, old.school_id, old.kind, old.student_id, old.via, old.name, old.label, old.reached_at,
      old.department_id, old.job_id)
     or (new.staff_id is not null and new.staff_id is distinct from old.staff_id)
     or (new.via_section_id is not null and new.via_section_id is distinct from old.via_section_id)
     or (new.via_teaching_group_id is not null and new.via_teaching_group_id is distinct from old.via_teaching_group_id)
     or (new.current and not old.current)
     or (old.moved_at is not null and (new.moved_at, new.moved_reason) is distinct from (old.moved_at, old.moved_reason))
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at)
     or (old.accepted_by is not null and new.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.first_reply_at is not null and new.first_reply_at is distinct from old.first_reply_at) then
    raise exception 'who a request reached stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.request_recipients_guard() from public, anon, authenticated, service_role;

-- ─── §4 who reads ───────────────────────────────────────────────────────────

-- The office today: whoever is in the Office department today and on Rahat,
-- in place of whoever admits children. It still decides whether the address
-- book offers "The office".
create or replace function public.request_office_today(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id
  from public.departments d
  cross join lateral public.department_people_today(s, d.id) as p(id)
  where d.school_id = s and d.built_in_key = 'office';
$$;
revoke execute on function public.request_office_today(uuid) from public, anon, authenticated, service_role;

-- 20261110150000's reader, with a department's requests read by everyone in
-- it today, the office's included.
create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id from public.staff st
    where st.user_id = (select auth.uid())
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kids as (
    select sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ),
  depts as (
    select d.department_id, d.school_id from public.my_departments_today() d
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me))
          or (rr.kind in ('office', 'department')
              and (rr.department_id, rr.school_id) in (select depts.department_id, depts.school_id from depts))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)));
$$;
revoke execute on function public.requests_i_see() from public, anon;
grant execute on function public.requests_i_see() to authenticated;
comment on function public.requests_i_see() is
  'The requests the signed-in person is a side of today: their own as asker (staff until their last day; any confirmed parent of an asking family), and those whose current recipient is them, a department they are in today (the office''s are the Office department''s), or their family. The admin is a reader of every department (my_departments_today()), so sees every department''s; the principal sees no one else''s.';

create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id)) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;
revoke execute on function public.request_side_of_me(uuid) from public, anon, authenticated, service_role;

-- ─── §5 the departments a member of staff may write to ─────────────────────

-- For the school's own staff: every department that is switched on and has
-- someone in it on Rahat today, other than the Office, which the address
-- book offers as "The office" (request_people()). Parents write only to the
-- office (the groundwork plan's reading, 20 November 2026).
create or replace function public.request_departments(s uuid)
returns table (department_id uuid, name text, purpose text, sort_order smallint)
language sql stable security definer set search_path = '' as $$
  select d.id, d.name, d.purpose, d.sort_order
  from public.departments d
  where d.school_id = s and d.is_on and d.built_in_key is distinct from 'office'
    and public.my_staff_id(s) is not null and public.is_school_staff(s)
    and exists (
      select 1 from public.department_people_today(s, d.id) as p(id) where p.id is distinct from public.my_staff_id(s)
    )
  order by d.sort_order, d.name;
$$;
revoke execute on function public.request_departments(uuid) from public, anon;
grant execute on function public.request_departments(uuid) to authenticated;
comment on function public.request_departments(uuid) is
  'For the school''s own staff: the departments they may write to, switched on and with someone in them on Rahat today besides the asker, in the school''s order. The Office is offered as "The office" by request_people(); parents write only to it.';

-- ─── §6 send_request() ──────────────────────────────────────────────────────

drop function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean);

-- 20261110150000's send, with two more ways to say whom: p_to_kind
-- 'department' with p_to_department_id, for a member of staff; and
-- p_to_job, Rahat's key of a named job in it ("payslips"). It goes to the
-- department that takes that department's work (department_for_work), and
-- to the job's holder first: already theirs when exactly one holder is in
-- the department today, at work and not the asker; otherwise waiting for
-- everyone in it, nobody handling it yet. A request to the office, or to a department whose work the
-- Office takes, is the Office department's, with the kind 'office' it has
-- always had.
create function public.send_request(
  p_school_id uuid,
  p_request_key uuid,
  p_side text,
  p_to_kind text,
  p_to_staff_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_about_student_id uuid default null,
  p_about_section_id uuid default null,
  p_about_on date default null,
  p_needed_by date default null,
  p_closes_by text default null,
  p_drafted boolean default false,
  p_to_department_id uuid default null,
  p_to_job text default null
) returns table (request_id uuid, recipient_name text, recipient_label text)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_name text;
  v_existing public.requests%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_to record;
  v_dept public.departments%rowtype;
  v_office uuid;
  v_job uuid;
  v_holder uuid;
  v_holders uuid[];
  v_id uuid := gen_random_uuid();
begin
  -- The asking side: a member of staff of this school today, or a confirmed
  -- parent of the child the request is about.
  if p_side = 'staff' then
    v_me := public.my_staff_id(p_school_id);
    if v_me is null or not public.is_school_staff(p_school_id) then
      raise exception 'only the school''s staff ask as staff'
        using errcode = 'insufficient_privilege', hint = 'request_not_staff';
    end if;
    v_name := public.request_writer_name(p_school_id, 'staff', null);
  elsif p_side = 'parent' then
    if p_about_student_id is null
       or not exists (
         select 1 from public.students stu
          where stu.id = p_about_student_id and stu.school_id = p_school_id and stu.archived_at is null
       ) then
      v_name := null;
    else
      v_name := public.request_writer_name(p_school_id, 'family', p_about_student_id);
    end if;
    if v_name is null then
      raise exception 'only a child''s parent asks about the child'
        using errcode = 'insufficient_privilege', hint = 'request_not_parent';
    end if;
  else
    raise exception 'no such side' using errcode = 'check_violation', hint = 'request_side';
  end if;

  -- A second press of the same Send finds the request the first one made.
  -- Two presses at once wait their turn on the key, so the second looks only
  -- once the first has finished, and finds its request rather than failing
  -- on the unique key.
  if p_request_key is null then
    raise exception 'a request needs the form''s key' using errcode = 'check_violation', hint = 'request_key_taken';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('request:' || p_school_id::text || ':' || p_request_key::text, 0));
  select r.* into v_existing from public.requests r
   where r.school_id = p_school_id and r.request_key = p_request_key;
  if found then
    if v_existing.sent_by is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another request' using errcode = 'check_violation', hint = 'request_key_taken';
    end if;
    return query
      select v_existing.id, rr.name, rr.label from public.request_recipients rr
       where rr.request_id = v_existing.id and rr.school_id = v_existing.school_id
       order by rr.reached_at, rr.id
       limit 1;
    return;
  end if;

  -- The words and the dates.
  if p_kind is null or p_kind not in ('question', 'task') or (p_kind = 'task' and p_side <> 'staff') then
    raise exception 'a request is a question, or something to do asked by staff'
      using errcode = 'check_violation', hint = 'request_kind';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a request needs a title of up to 120 characters' using errcode = 'check_violation', hint = 'request_title';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  if p_needed_by is not null and p_needed_by < v_today then
    raise exception 'needed by cannot be before today' using errcode = 'check_violation', hint = 'request_needed_by';
  end if;

  -- What it is about, within the asker's reach. A parent writes about their
  -- own child, nothing else. A member of staff writes to a child's family
  -- within their reach for notices, as request_people() offers it, and to a
  -- colleague, the office or a department about a child within their reach
  -- for the details.
  if p_side = 'parent' and p_about_section_id is not null then
    raise exception 'a parent writes about their own child' using errcode = 'check_violation', hint = 'request_about';
  end if;
  if p_side = 'staff' and p_about_student_id is not null
     and not (p_about_student_id in (
       select public.children_in_scope(case when p_to_kind = 'family' then 'notices.send' else 'pupils.details' end)
     )) then
    raise exception 'that child is not within your reach' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;
  if p_about_section_id is not null
     and not exists (select 1 from public.sections sec where sec.id = p_about_section_id and sec.school_id = p_school_id) then
    raise exception 'that Section is not the school''s' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;
  if p_closes_by is not null
     and (p_closes_by <> 'register' or p_kind <> 'task' or p_about_section_id is null or p_about_on is null) then
    raise exception 'only something to do about one Section''s register on one day closes by the register'
      using errcode = 'check_violation', hint = 'request_closes_by';
  end if;

  -- Who it goes to: someone the address book offers the asker, or a
  -- department of the school, for a member of staff.
  if p_to_kind is null or p_to_kind not in ('staff', 'office', 'family', 'department')
     or (p_to_kind = 'staff') <> (p_to_staff_id is not null)
     or (p_to_kind = 'department') <> (p_to_department_id is not null)
     or (p_to_job is not null and (p_to_kind <> 'department' or p_to_job not in ('payslips'))) then
    raise exception 'a request goes to a member of staff, the office, a department or a family'
      using errcode = 'check_violation', hint = 'request_to';
  end if;
  if p_to_kind = 'staff' and p_to_staff_id = v_me then
    raise exception 'a request goes to someone else' using errcode = 'check_violation', hint = 'request_to_self';
  end if;
  select o.id into v_office from public.departments o where o.school_id = p_school_id and o.built_in_key = 'office';

  if p_to_kind = 'department' then
    if p_side <> 'staff' then
      raise exception 'a parent writes to the office' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
    end if;
    select d.* into v_dept from public.departments d
     where d.id = public.department_for_work(p_school_id, p_to_department_id) and d.school_id = p_school_id;
    if not found then
      raise exception 'that department is not the school''s' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
    end if;
    -- Someone besides the asker: a request the asker alone could read would
    -- wait for nobody.
    if not exists (
      select 1 from public.department_people_today(p_school_id, v_dept.id) as p(id) where p.id is distinct from v_me
    ) then
      raise exception 'nobody is there to answer it today' using errcode = 'check_violation', hint = 'request_nobody';
    end if;
    -- Rahat's named job in the department the work reaches. A department
    -- standing in for another has none of its jobs: everyone in it sees it.
    if p_to_job is not null then
      select j.id into v_job from public.department_jobs j
       where j.department_id = v_dept.id and j.school_id = p_school_id and j.built_in_key = p_to_job
         and j.retired_at is null;
    end if;
    if v_job is not null then
      select coalesce(array_agg(distinct m.staff_id), '{}') into v_holders
        from public.department_member_jobs mj
        join public.department_members m on m.id = mj.member_id and m.school_id = mj.school_id
       where mj.job_id = v_job and mj.school_id = p_school_id
         and m.valid_from <= v_today and (m.valid_to is null or m.valid_to >= v_today)
         and m.staff_id in (select public.department_people_today(p_school_id, v_dept.id))
         and m.staff_id is distinct from v_me
         and public.staff_away_until(p_school_id, m.staff_id, v_today) is null;
      if cardinality(v_holders) = 1 then
        v_holder := v_holders[1];
      end if;
    end if;
    select case when v_dept.built_in_key = 'office' then 'office' else 'department' end as kind,
           null::uuid as staff_id, null::uuid as student_id,
           case when v_dept.built_in_key = 'office' then 'office' else 'department' end as via,
           null::uuid as via_section_id, null::uuid as via_teaching_group_id,
           case when v_dept.built_in_key = 'office' then 'The office' else v_dept.name end as name,
           (select j.name from public.department_jobs j where j.id = v_job) as label,
           v_dept.id as department_id
      into v_to;
  else
    select p.*, case when p.kind = 'office' then v_office end as department_id into v_to
      from public.request_people(p_school_id, p_side, p_about_student_id) p
     where p.kind = p_to_kind
       and (p_to_kind <> 'staff' or p.staff_id = p_to_staff_id)
       and (p_to_kind <> 'family' or p.student_id = p_about_student_id)
     order by p.sort_order
     limit 1;
    if not found then
      if p_to_kind = 'office'
         or (p_to_kind = 'family' and p_side = 'staff' and p_about_student_id is not null
             and p_about_student_id in (select public.children_in_scope('notices.send'))) then
        raise exception 'nobody is there to answer it today' using errcode = 'check_violation', hint = 'request_nobody';
      end if;
      raise exception 'that person is not someone you may write to'
        using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
    end if;
  end if;

  insert into public.requests (
    id, school_id, request_key, asker_kind, asker_staff_id, asker_student_id, sent_by, asker_name,
    kind, title, about_student_id, about_section_id, about_on, closes_by, needed_by, sent_on, expires_on
  ) values (
    v_id, p_school_id, p_request_key,
    case when p_side = 'staff' then 'staff' else 'family' end,
    v_me,
    case when p_side = 'parent' then p_about_student_id end,
    (select auth.uid()), v_name,
    p_kind, v_title, p_about_student_id, p_about_section_id, p_about_on, p_closes_by, p_needed_by,
    v_today, greatest(v_today + 7, coalesce(p_needed_by, v_today))
  );

  insert into public.request_recipients (
    request_id, school_id, kind, staff_id, student_id, via, via_section_id, via_teaching_group_id, name, label,
    department_id, job_id, claimed_by, claimed_at
  ) values (
    v_id, p_school_id, v_to.kind, v_to.staff_id, v_to.student_id, v_to.via, v_to.via_section_id,
    v_to.via_teaching_group_id, v_to.name, v_to.label,
    v_to.department_id, v_job, v_holder, case when v_holder is not null then now() end
  );

  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, drafted, message_key
  ) values (
    v_id, p_school_id, 'asker', (select auth.uid()), v_me, v_name, v_body, coalesce(p_drafted, false), p_request_key
  );

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_me, 'request', v_id, 'request.sent',
          jsonb_build_object('to', v_to.kind, 'via', v_to.via, 'kind', p_kind, 'drafted', coalesce(p_drafted, false))
          || case when p_to_kind = 'department'
                  then jsonb_build_object('department', v_to.department_id, 'job', p_to_job)
                  else '{}'::jsonb end);
  if v_holder is not null then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school_id, null, 'request', v_id, 'request.claimed', jsonb_build_object('job', p_to_job, 'by', v_holder));
  end if;

  return query select v_id, v_to.name, v_to.label;
end;
$$;
revoke execute on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean, uuid, text) from public, anon;
grant execute on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean, uuid, text) to authenticated;
comment on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean, uuid, text) is
  'Sends a request as the signed-in person, on the staff side or as a parent about their own child: checks what it is about is within their reach and that the address book offers them its recipient (request_people), or, for a member of staff, that the department is the school''s, and records the request, who it reached and the first message. A department''s request goes to the department that takes its work, already with the holder of Rahat''s named job (p_to_job) when exactly one is at work today. The same key sends once. Returns the request and the recipient''s name and words.';

-- ─── §7 handling, hand on, back to the others ───────────────────────────────

-- 20261110150000's reply: a department's first answer takes it for whoever
-- wrote, if nobody had, as the office's did.
create or replace function public.reply_to_request(
  p_request_id uuid, p_message_key uuid, p_body text, p_choice text default null, p_drafted boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_side text := public.request_side_of_me(p_request_id);
  v_as text;
  v_me uuid;
  v_name text;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_author uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or v_side is null then
    raise exception 'you are not a side of that request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if p_message_key is null then
    raise exception 'a message needs the screen''s key' using errcode = 'check_violation', hint = 'request_key_taken';
  end if;
  -- Two presses at once wait their turn on the key, as send_request()'s do.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('request_message:' || p_request_id::text || ':' || p_message_key::text, 0));
  select m.id, m.author_user_id into v_id, v_author from public.request_messages m
   where m.request_id = p_request_id and m.message_key = p_message_key;
  if found then
    if v_author is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another message' using errcode = 'check_violation', hint = 'request_key_taken';
    end if;
    return v_id;
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  if p_choice is not null and p_choice !~ '^[a-z][a-z_]{0,39}$' then
    raise exception 'no such button' using errcode = 'check_violation', hint = 'request_choice';
  end if;

  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  v_as := case when v_side = 'asker' then v_req.asker_kind when v_rr.kind = 'family' then 'family' else 'staff' end;
  if v_as = 'staff' then
    v_me := public.my_staff_id(v_req.school_id);
    v_name := public.request_writer_name(v_req.school_id, 'staff', null);
  else
    v_name := public.request_writer_name(v_req.school_id, 'family',
                case when v_side = 'asker' then v_req.asker_student_id else v_rr.student_id end);
  end if;

  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, choice, drafted, message_key
  ) values (
    p_request_id, v_req.school_id, v_side, (select auth.uid()), v_me, v_name, v_body, p_choice,
    coalesce(p_drafted, false), p_message_key
  ) returning id into v_id;

  update public.requests
     set last_message_at = now(), last_message_side = v_side,
         expires_on = greatest(v_today + 7, coalesce(needed_by, v_today))
   where id = p_request_id;

  if v_side = 'recipient' then
    update public.request_recipients rr
       set first_reply_at = coalesce(rr.first_reply_at, now()),
           claimed_by = case when rr.kind in ('office', 'department') and rr.claimed_by is null then v_me else rr.claimed_by end,
           claimed_at = case when rr.kind in ('office', 'department') and rr.claimed_by is null then now() else rr.claimed_at end
     where rr.id = v_rr.id;
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.replied',
          jsonb_build_object('side', v_side, 'drafted', coalesce(p_drafted, false)));

  return v_id;
end;
$$;
revoke execute on function public.reply_to_request(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.reply_to_request(uuid, uuid, text, text, boolean) to authenticated;
comment on function public.reply_to_request(uuid, uuid, text, text, boolean) is
  'The signed-in person writes on an open request they are a side of: the asker (or any parent of an asking family), or the current recipient (that member of staff, anyone in the department it reached, the office''s included, any parent of the family). A department''s first answer takes it for its writer if nobody had. The same key writes once. Moves its expiry to seven days on, or the needed-by day if later.';

-- 20261110150000's "I'll do it", making a department's item nobody is
-- handling yet the writer's too.
create or replace function public.accept_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or public.request_side_of_me(p_request_id) is distinct from 'recipient' then
    raise exception 'only its recipient takes a request on' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if v_req.kind <> 'task' then
    raise exception 'only something to do is taken on' using errcode = 'check_violation', hint = 'request_not_task';
  end if;
  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  if v_rr.accepted_at is not null then
    raise exception 'that request is already taken on' using errcode = 'check_violation', hint = 'request_accepted';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  update public.request_recipients rr
     set accepted_at = now(), accepted_by = (select auth.uid()),
         first_reply_at = coalesce(rr.first_reply_at, now()),
         claimed_by = case when rr.kind in ('office', 'department') and rr.claimed_by is null then v_me else rr.claimed_by end,
         claimed_at = case when rr.kind in ('office', 'department') and rr.claimed_by is null then now() else rr.claimed_at end
   where rr.id = v_rr.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.accepted', '{}'::jsonb);
end;
$$;
revoke execute on function public.accept_request(uuid) from public, anon;
grant execute on function public.accept_request(uuid) to authenticated;
comment on function public.accept_request(uuid) is
  '"I''ll do it": the current recipient of an open request to do something takes it on, once; a department''s item nobody is handling yet becomes theirs.';

-- Opening a department's request takes it, if nobody has: the office's
-- claim of 20261110150000 for every department. Someone else in it is told
-- who has it, and is not locked out. Returns who has it and whether that is
-- the signed-in person. A closed request is not taken, and neither is one
-- its own asker opens: the member of staff who asked it, or a parent of the
-- child it is from (a clerk whose own child is at the school).
create or replace function public.claim_request(p_request_id uuid)
returns table (claimed_by_name text, mine boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
  v_n integer;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if found then
    select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  end if;
  if v_req.id is null or v_rr.kind is null or v_rr.kind not in ('office', 'department') then
    raise exception 'that request is not a department''s' using errcode = 'check_violation', hint = 'request_not_office';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  if v_me is null or not (v_me in (select public.department_readers_today(v_req.school_id, v_rr.department_id))) then
    raise exception 'only the department takes its requests' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  -- Its asker, in the department too, reads it but never handles their own
  -- request: they are told who is, as anyone else in it would be. That is
  -- the member of staff who asked it, or a parent of the child a family's
  -- request is from, who asked it from the parent side and opens it here.
  if v_req.state = 'open' and v_rr.claimed_by is null
     and not (v_req.asker_kind = 'staff' and v_req.asker_staff_id is not distinct from v_me)
     and not (v_req.asker_kind = 'family' and public.is_guardian_of(v_req.school_id, v_req.asker_student_id)) then
    update public.request_recipients rr set claimed_by = v_me, claimed_at = now()
     where rr.id = v_rr.id and rr.claimed_by is null;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_req.school_id, v_me, 'request', p_request_id, 'request.claimed', '{}'::jsonb);
    end if;
  end if;
  return query
    select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff'), rr.claimed_by = v_me
      from public.request_recipients rr
      left join public.staff st on st.id = rr.claimed_by and st.school_id = rr.school_id
     where rr.id = v_rr.id and rr.claimed_by is not null;
end;
$$;
revoke execute on function public.claim_request(uuid) from public, anon;
grant execute on function public.claim_request(uuid) to authenticated;
comment on function public.claim_request(uuid) is
  'Someone in the department a request reached (the office''s included) opens it: if it is open, nobody has it and they did not ask it (as staff, or as a parent of the child it is from), it becomes theirs. Returns who has it and whether that is them (no row when nobody does); someone else in it is warned, never locked out.';

-- The current recipient row of a department's open request, locked, for the
-- head's and the holder's changes below; or why not. Called only by them.
-- Someone who may not read the department's work today learns nothing here:
-- they are told it is not a department's request before anything shows
-- whether it is open, and its row is not locked for them.
create or replace function public.department_request_row(p_request_id uuid)
returns public.request_recipients
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
begin
  select rr.* into v_rr from public.request_recipients rr
   where rr.request_id = p_request_id and rr.current;
  if found and v_rr.kind in ('office', 'department') then
    v_me := public.my_staff_id(v_rr.school_id);
  end if;
  if v_me is null
     or not (v_me in (select public.department_readers_today(v_rr.school_id, v_rr.department_id))) then
    raise exception 'that request is not a department''s' using errcode = 'check_violation', hint = 'request_not_department';
  end if;
  -- A reader: lock the row, and check again, since it may have moved since.
  select rr.* into v_rr from public.request_recipients rr
   where rr.request_id = p_request_id and rr.current
   for update;
  if not found or v_rr.kind not in ('office', 'department')
     or not (v_me in (select public.department_readers_today(v_rr.school_id, v_rr.department_id))) then
    raise exception 'that request is not a department''s' using errcode = 'check_violation', hint = 'request_not_department';
  end if;
  select r.state into v_state from public.requests r where r.id = p_request_id;
  if v_state is distinct from 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  return v_rr;
end;
$$;
revoke execute on function public.department_request_row(uuid) from public, anon, authenticated, service_role;

-- The head, or the school's admin, hands a department's open request to
-- someone in it today, on Rahat, who is not its asker (the member of staff
-- who asked it, or a parent of the child a family's request is from); it
-- becomes theirs, whoever had it.
create or replace function public.hand_request(p_request_id uuid, p_to_staff_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rr public.request_recipients%rowtype := public.department_request_row(p_request_id);
  v_me uuid := public.my_staff_id(v_rr.school_id);
  v_req public.requests%rowtype;
begin
  if v_me is null
     or not (public.heads_department_today(v_rr.school_id, v_rr.department_id, v_me) or public.is_admin(v_rr.school_id)) then
    raise exception 'only the department''s head, or the admin, hands its work on'
      using errcode = 'insufficient_privilege', hint = 'request_not_head';
  end if;
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if p_to_staff_id is null
     or (v_req.asker_kind = 'staff' and p_to_staff_id is not distinct from v_req.asker_staff_id)
     or (v_req.asker_kind = 'family' and exists (
           -- the same confirmed link is_guardian_of() reads, for the person named
           select 1
             from public.staff st
             join public.guardians g on g.user_id = st.user_id and g.school_id = st.school_id
             join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id
            where st.id = p_to_staff_id and st.school_id = v_req.school_id
              and sg.student_id = v_req.asker_student_id
              and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
              and not (sg.denied_at is not null and sg.denied_by = g.user_id)))
     or not (p_to_staff_id in (select public.department_people_today(v_rr.school_id, v_rr.department_id))) then
    raise exception 'it is handed to someone else in the department today'
      using errcode = 'check_violation', hint = 'request_hand_to';
  end if;
  if v_rr.claimed_by is distinct from p_to_staff_id then
    update public.request_recipients rr set claimed_by = p_to_staff_id, claimed_at = now() where rr.id = v_rr.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_rr.school_id, v_me, 'request', p_request_id, 'request.handed', jsonb_build_object('to', p_to_staff_id));
  end if;
end;
$$;
revoke execute on function public.hand_request(uuid, uuid) from public, anon;
grant execute on function public.hand_request(uuid, uuid) to authenticated;
comment on function public.hand_request(uuid, uuid) is
  'The head of the department an open request reached (the office''s included), or the school''s admin, hands it to someone else in the department today, on Rahat and not its asker (nor a parent of the child a family''s request is from); it becomes theirs.';

-- Back to the others: whoever is handling a department's open request,
-- while they may still read it, its head, or the school's admin, lets it go
-- for anyone in it to pick up.
create or replace function public.release_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rr public.request_recipients%rowtype := public.department_request_row(p_request_id);
  v_me uuid := public.my_staff_id(v_rr.school_id);
  v_head boolean;
begin
  v_head := v_me is not null
            and (public.heads_department_today(v_rr.school_id, v_rr.department_id, v_me) or public.is_admin(v_rr.school_id));
  if v_me is null
     or not (v_head or (v_rr.claimed_by = v_me
                        and v_me in (select public.department_readers_today(v_rr.school_id, v_rr.department_id)))) then
    raise exception 'only whoever has it, the department''s head or the admin lets it go'
      using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_rr.claimed_by is not null then
    update public.request_recipients rr set claimed_by = null, claimed_at = null where rr.id = v_rr.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_rr.school_id, v_me, 'request', p_request_id, 'request.released',
            jsonb_build_object('by', case when v_rr.claimed_by = v_me then 'holder'
                                          when public.heads_department_today(v_rr.school_id, v_rr.department_id, v_me) then 'head'
                                          else 'admin' end));
  end if;
end;
$$;
revoke execute on function public.release_request(uuid) from public, anon;
grant execute on function public.release_request(uuid) to authenticated;
comment on function public.release_request(uuid) is
  'Back to the others: whoever is handling a department''s open request (while they may still read it), the department''s head, or the school''s admin, lets it go for anyone in the department to pick up.';

-- ─── §8 the clock ───────────────────────────────────────────────────────────

-- 20261110150000's upkeep, with a department's work kept moving: a request
-- to a department switched off moves to the department taking its work, a
-- request to a leaver goes to the Office department as "the office", and a
-- department's item goes back to the others when whoever is handling it is no
-- longer in the department today, or is away for the whole of today and
-- still away on the day it is needed by (at once, when it gave no such day).
create or replace function public.requests_upkeep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_closed integer;
  v_expired integer;
  v_moved integer := 0;
  v_freed integer;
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
  with gone as (
    update public.requests r
       set state = 'expired', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.expires_on < v_today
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

  return jsonb_build_object('closed_by_record', v_closed, 'expired', v_expired, 'moved', v_moved, 'freed', v_freed);
end;
$$;
revoke execute on function public.requests_upkeep() from public, anon, authenticated;
grant execute on function public.requests_upkeep() to service_role;
comment on function public.requests_upkeep() is
  'For Rahat''s clock only: closes a cover request once its register is taken; expires a request seven days after its last message, or after its needed-by day if later; moves an open request on from a Class teacher who handed over, a group''s teacher who no longer teaches it, a leaver (to the office, when nobody took their post), or a department switched off (to the department taking its work), telling the asker in Rahat''s own line; and puts a department''s request back to the others when whoever was handling it is no longer in the department, or is away for the whole of today and still away on the day it is needed by. Answers counts only.';

-- 20261110200000's finder of replies Rahat may prepare, reaching whoever has
-- a department's request as it reached whoever had the office's.
create or replace function public.rahat_away_prepare_due(p_now timestamptz, p_limit integer)
returns table (school_id uuid, user_id uuid, last_message_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.user_id, max(r.last_message_at)
    from public.rahat_away_switches w
    join public.staff st on st.user_id = w.user_id and st.school_id = w.school_id
    join public.request_recipients rr
      on rr.school_id = st.school_id and rr.current
     and ((rr.kind = 'staff' and rr.staff_id = st.id) or (rr.kind in ('office', 'department') and rr.claimed_by = st.id))
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
   where w.on_since is not null
     and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
     and (st.left_on is null or st.left_on >= (p_now at time zone 'Asia/Kolkata')::date)
     and r.state = 'open'
     and r.kind = 'question'
     and r.last_message_side = 'asker'
     and public.rahat_remembered_live(w.user_id, null, p_now)
     and not public.rahat_quiet_at(st.school_id, p_now)
     and not exists (
       select 1 from public.rahat_runs ru
        where ru.request_key = public.rahat_prepared_reply_key(r.id, w.user_id, r.last_message_at)
     )
     and not exists (
       select 1 from public.rahat_cards c
        where c.school_id = r.school_id and c.user_id = w.user_id and c.side = 'staff'
          and c.tool = 'draft_reply' and c.status = 'waiting' and c.expires_at > p_now
          and c.proposal ->> 'requestId' = r.id::text
          and c.created_at >= r.last_message_at
     )
   group by st.school_id, st.user_id
   order by max(r.last_message_at) desc, st.user_id
   limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;
revoke execute on function public.rahat_away_prepare_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.rahat_away_prepare_due(timestamptz, integer) to service_role;

-- ─── §9 the principal's counts ──────────────────────────────────────────────

-- For the principal's tile (D7): each switched-on work department of the
-- school, in its order, with how many requests to it are open, how many of
-- those nobody is handling yet, and when the oldest open one reached it. Counts
-- only: no name, no words, nothing item by item. For the admin and the
-- Principal kind; anyone else gets no rows.
create or replace function public.department_work_counts(s uuid)
returns table (department_id uuid, open_count integer, unhandled_count integer, oldest_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id,
         count(r.id)::integer,
         (count(r.id) filter (where rr.claimed_by is null))::integer,
         min(rr.reached_at) filter (where r.id is not null)
  from public.departments d
  left join public.request_recipients rr
    on rr.department_id = d.id and rr.school_id = d.school_id and rr.current and rr.kind in ('office', 'department')
  left join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id and r.state = 'open'
  where d.school_id = s and d.is_on
    and (public.is_admin(s) or public.has_role(s, array['principal']))
  group by d.id, d.sort_order, d.name
  order by d.sort_order, d.name;
$$;
revoke execute on function public.department_work_counts(uuid) from public, anon;
grant execute on function public.department_work_counts(uuid) to authenticated;
comment on function public.department_work_counts(uuid) is
  'For the principal''s tile, read by the admin and the Principal kind: each switched-on department of the school with how many requests to it are open, how many of those nobody is handling yet, and when the oldest open one reached it. Counts only, never a name or a word (docs/groundwork-plan.md, D3).';

reset lock_timeout;
