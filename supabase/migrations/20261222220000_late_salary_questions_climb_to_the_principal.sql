-- A late salary question climbs to the principal (audit F-034, pick (b);
-- Harsh, 5 December 2026: "Late items climb to the principal one by one,
-- payslips included: Mrs Kapoor sees Mrs Sharma's name and question").
--
-- WHY. Late work moves up the line (20261128100000): work one member of
-- staff asks of another with a needed-by day reminds its holder once late,
-- then reaches the one above them, then the principal. "Not received" under
-- a payslip sends its question with no needed-by day, so it was never late
-- and closed itself after seven quiet days; and since audit F-129
-- (20261222060000) a late salary question was listed only to those who may
-- open it, so even one that climbed was never shown to the principal.
--
-- WHAT IT DOES.
--   1. salary_question_needed_by(school): the needed-by day "Not received"
--      carries (app/actions/pay-ask.ts): the first school day on or after
--      today, by the calendar late work counts by (first_school_day_from()),
--      so Finance is first late the school day after, as the office is with
--      a family's message, and a question sent on a Sunday counts from
--      Monday. Asked by the signed-in member of staff, for their own school
--      (the same staff send_request() lets send).
--   2. send_request(): "Not received" sent to one person, as it is while
--      Finance is off, names the Payslips job too (p_to_job), so it is
--      marked as a salary question like one sent to Finance, and goes only
--      to someone who reads salary questions (request_out_of_reach for
--      anyone else). Before, such a question was unmarked, so once late it
--      would have climbed to a head who cannot see payslips. The principal's
--      "Ask" to whoever holds a late salary question goes the same way. Only
--      a member of staff names a job (request_to for a family), so no family
--      marks a question about their child as a salary question or learns
--      who looks after salaries.
--   3. late_work_above(): a salary question's one above reads salary
--      questions (reads_salary_questions_today(): looks after salaries, or
--      the admin), so with Finance's head's payslip view taken off it goes
--      to the admin rather than to her (audit F-129: "Mr Rao never sees it").
--   4. late_work_i_see(): a late salary question is listed to the principal
--      it climbed to as one item, Mrs Sharma's name and its title, how late
--      and with whom, never its words, which she still cannot open
--      (requests_i_see() is unchanged); and to the one above it reached,
--      who reads salary questions, also when one person holds it and only
--      its two sides open it. It now also says whether a row is a salary
--      question and its department, so her "Ask Finance" goes as a salary
--      question to that department (Rahat's Payslips job) and only those
--      there who look after salaries read it, and whether whoever holds it
--      still reads salary questions, since "Ask" writes to them about it
--      only then. Dropped and made again, since its columns change.
--
-- WHAT IT DOES NOT CHANGE. A salary question still goes to Finance and
-- never to the principal to answer (audit F-128 a); the principal reads
-- one only where she is among those it goes to; a Finance member whose
-- payslip view is taken off is never reminded of one and never shown it;
-- every other piece of late work climbs as before. Each function below is
-- its latest version with only these lines added.
--
-- The way back is supabase/reverse/20261222220000_late_salary_questions_climb_to_the_principal.sql.

set lock_timeout = '10s';

-- ─── §1 the needed-by day of "Not received" ────────────────────────────────

-- The first school day on or after today, for a member of staff of the
-- school who may send a request there; null for anyone else.
create function public.salary_question_needed_by(s uuid) returns date
language sql stable security definer set search_path = '' as $$
  -- The same staff send_request() lets send, so "Not received" works for
  -- everyone it worked for before (a start date still ahead included).
  select public.first_school_day_from(s, (now() at time zone 'Asia/Kolkata')::date)
   where public.my_staff_id(s) is not null and public.is_school_staff(s);
$$;
revoke execute on function public.salary_question_needed_by(uuid) from public, anon;
grant execute on function public.salary_question_needed_by(uuid) to authenticated;
comment on function public.salary_question_needed_by(uuid) is
  'The needed-by day "Not received" under a payslip carries: the first school day on or after today (first_school_day_from()), for the signed-in member of staff send_request() lets send (my_staff_id(), is_school_staff()); null for anyone else. Makes a salary question late work, which climbs to the principal (audit F-034 b).';

-- ─── §2 a salary question to one person ────────────────────────────────────

-- 20261222060000's send_request(): "Not received" sent to one person (while
-- Finance is off) names the Payslips job too, so it is marked as a salary
-- question, and goes only to someone who reads salary questions.
create or replace function public.send_request(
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
  -- A salary question ("Not received" under a payslip) is sent for Rahat's
  -- Payslips job, and stays one wherever it is read (audit F-129).
  v_about_pay boolean := coalesce(p_to_job = 'payslips', false);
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
  -- department of the school, for a member of staff. Only a member of staff
  -- names one of Rahat's jobs: a family naming the Payslips job would mark a
  -- question about their child as a salary question, and learn from the
  -- answer who looks after salaries.
  if p_to_kind is null or p_to_kind not in ('staff', 'office', 'family', 'department')
     or (p_to_kind = 'staff') <> (p_to_staff_id is not null)
     or (p_to_kind = 'department') <> (p_to_department_id is not null)
     or (p_to_job is not null and (p_side <> 'staff' or p_to_kind not in ('department', 'staff') or p_to_job not in ('payslips'))) then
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
         and (not v_about_pay or public.reads_salary_questions_today(p_school_id, p.id))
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
         and (not v_about_pay or public.reads_salary_questions_today(p_school_id, m.staff_id))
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
    -- A salary question to one person ("Not received" while Finance is off)
    -- goes only to someone who reads salary questions, and is marked as one,
    -- so it climbs only to those who may see it (audit F-129, F-034 b).
    if p_to_kind = 'staff' and v_about_pay and not public.reads_salary_questions_today(p_school_id, p_to_staff_id) then
      raise exception 'they do not look after salaries' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
    end if;
  end if;

  insert into public.requests (
    id, school_id, request_key, asker_kind, asker_staff_id, asker_student_id, sent_by, asker_name,
    kind, title, about_student_id, about_section_id, about_on, closes_by, needed_by, sent_on, expires_on, about_pay
  ) values (
    v_id, p_school_id, p_request_key,
    case when p_side = 'staff' then 'staff' else 'family' end,
    v_me,
    case when p_side = 'parent' then p_about_student_id end,
    (select auth.uid()), v_name,
    p_kind, v_title, p_about_student_id, p_about_section_id, p_about_on, p_closes_by, p_needed_by,
    v_today, greatest(v_today + 7, coalesce(p_needed_by, v_today)), v_about_pay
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
                  when p_to_job is not null then jsonb_build_object('job', p_to_job)
                  else '{}'::jsonb end);
  if v_holder is not null then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school_id, null, 'request', v_id, 'request.claimed', jsonb_build_object('job', p_to_job, 'by', v_holder));
  end if;

  return query select v_id, v_to.name, v_to.label;
end;
$$;

-- ─── §3 the one above a salary question ────────────────────────────────────

-- 20261128100000's late_work_above(): a salary question's one above reads
-- salary questions.
create or replace function public.late_work_above(s uuid, p_request uuid, p_holder uuid, p_asker uuid)
returns table (staff_id uuid, reached_as text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_rr public.request_recipients%rowtype;
  v_about uuid;
  v_about_pay boolean;
  v_rank integer := public.late_work_rank(s, p_holder);
begin
  select rr.* into v_rr from public.request_recipients rr
   where rr.request_id = p_request and rr.school_id = s and rr.current;
  if not found then
    return;
  end if;
  select r.about_section_id, r.about_pay into v_about, v_about_pay from public.requests r where r.id = p_request and r.school_id = s;

  if v_rr.kind in ('office', 'department') then
    return query
      select distinct m.staff_id, 'head'::text
        from public.department_members m
       where m.school_id = s and m.department_id = v_rr.department_id and m.is_head and v_rank < 2
         and public.heads_department_today(s, v_rr.department_id, m.staff_id)
         and m.staff_id is distinct from p_holder and m.staff_id is distinct from p_asker
         -- A salary question's one above reads salary questions (audit F-129).
         and (not v_about_pay or public.reads_salary_questions_today(s, m.staff_id));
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
         and h.staff_id is distinct from p_holder and h.staff_id is distinct from p_asker
         and (not v_about_pay or public.reads_salary_questions_today(s, h.staff_id));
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
           and (not v_about_pay or public.reads_salary_questions_today(s, ra.staff_id))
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
  'Who is above whoever has a piece of late work: a department''s head; for work to a person, the head of a department they are in and do not head (not for the principal or a whole-school in-charge), else an in-charge of the Class it is about higher than the holder (late_work_rank()), else the admin. On Rahat today, never the holder or the asker. For a salary question, only someone who reads salary questions (reads_salary_questions_today(); audit F-129), so the admin when the head does not.';

-- ─── §4 what late work a person sees ───────────────────────────────────────

-- 20261222060000's late_work_i_see(): a late salary question is listed to the
-- principal it climbed to too, and each row says whether it is a salary
-- question, its department, and whether whoever holds it still reads salary
-- questions.
drop function public.late_work_i_see(uuid);

create function public.late_work_i_see(s uuid)
returns table (
  request_id uuid, reached_as text, reached_at timestamptz, kind text, title text, asker_kind text, asker_name text,
  holder_staff_id uuid, holder_name text, department_name text, needed_by date, late_from date,
  school_days_late integer, opens boolean, about_pay boolean, department_id uuid, holder_looks_after_salaries boolean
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
         r.id in (select seen.id from seen),
         r.about_pay,
         rr.department_id,
         -- Whether whoever holds a salary question still reads salary
         -- questions: "Ask" writes to them about it only then (audit F-129).
         not r.about_pay
           or (case when rr.kind = 'staff' then rr.staff_id else rr.claimed_by end) is null
           or public.reads_salary_questions_today(s, case when rr.kind = 'staff' then rr.staff_id else rr.claimed_by end)
    from late m
    join public.requests r on r.id = m.request_id and r.school_id = s
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    left join public.staff h on h.id = rr.claimed_by and h.school_id = rr.school_id
    left join public.departments d on d.id = rr.department_id and d.school_id = rr.school_id
   where r.state = 'open' and m.late_from is not null
     -- A late salary question is listed to those who may open it (audit F-129),
     -- to the one above it reached, who reads salary questions
     -- (late_work_above()) though one held by one person opens only for its
     -- two sides, and to the principal it climbed to, who sees the item and
     -- never its words (audit F-034 b).
     and (not r.about_pay or r.id in (select seen.id from seen) or m.reached_as = 'principal'
          or (m.reached_as <> 'holder' and public.reads_salary_questions_today(s, (select me.id from me))))
     and public.school_days_late(s, m.late_from, (select today.d from today)) >= 1
   order by m.late_from, r.id;
$$;

revoke execute on function public.late_work_i_see(uuid) from public, anon;
grant execute on function public.late_work_i_see(uuid) to authenticated;
comment on function public.late_work_i_see(uuid) is
  'The signed-in member of staff''s late work at a school while it is open: what they hold that Rahat found late, and what reached them as the one above or the principal, with its title, who asked (a member of staff or a family), who has it, the department, the needed-by day, the day it counts from, the school days late today, when it reached them, whether they may open the conversation, whether it is a salary question, its department''s id, and whether whoever holds a salary question still reads salary questions. Never its messages (the owner, 27 November 2026: never monitoring). A salary question is listed to those who may open it and to the principal it climbed to (audit F-129, F-034 b).';

reset lock_timeout;
