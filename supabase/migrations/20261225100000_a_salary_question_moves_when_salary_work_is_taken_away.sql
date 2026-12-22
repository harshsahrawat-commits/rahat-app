-- A salary question moves on when its person's salary work is taken away
-- (issues #1561 and #860; audit F-128 (a) and F-129 (b)).
--
-- WHY. While Finance is off, "Not received" under a payslip goes to the one
-- person Rahat names for pay (pay_contact(); app/actions/pay-ask.ts), and a
-- salary question left where nobody can see payslips goes to that person
-- too (salary_question_contact(), 20261222060000). Once it is with them, it
-- stayed with them. So when the admin took Mr Arun's salary work away on the
-- Staff page, Mrs Sharma's "October 2026 salary not received", with what she
-- wrote about her bank, stayed his to read and answer, although he no longer
-- looks after salaries and only those who do, and the admin, read a salary
-- question (F-129 (b)); and nobody who now looks after salaries saw it
-- (#1561). When he left the school instead, it went to the office, where
-- whoever admits children read it (#860).
--
-- WHAT IT DOES.
--   1. requests_upkeep(): a salary question with one person who no longer
--      looks after salaries today, or who has left, moves on by the order a
--      new one follows (F-128 (a)): to Finance for its Payslips job while
--      Finance is on and someone in it besides the asker looks after
--      salaries (as pay_finance_route() gives it), already with its one
--      Payslips holder who reads salary questions and is at work today (as
--      send_request() does); else to the one person Rahat names for pay, and
--      else the admin (salary_question_contact()). Rahat's line tells the
--      asker ("Rahat moved this to Finance."), as every move does. A leaver's
--      goes to the office only when nobody at all takes it, as before.
--   2. requests_i_see() and request_side_of_me(): a salary question sent to
--      one person is theirs to read, answer, take on, decline or close only
--      while they read salary questions, so the moment the admin takes
--      their salary work away they stop reading it, before the clock moves it.
--
-- WHAT IT DOES NOT CHANGE. Every other question to one person, and every
-- salary question in a department or the office, is read and moved as
-- before. Each function below is its latest version with only these lines
-- added.
--
-- The way back is supabase/reverse/20261225100000_a_salary_question_moves_when_salary_work_is_taken_away.sql.

set lock_timeout = '10s';

-- ─── §1 reading one ────────────────────────────────────────────────────────

-- 20261222060000's requests_i_see(): a salary question sent to one person,
-- only while they read salary questions.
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
      and public.family_window_open(sg.school_id, sg.student_id)
  ),
  depts as (
    select d.department_id, d.school_id from public.my_departments_today() d
  ),
  -- The schools where they read salary questions: they look after salaries
  -- today, or they are the admin (audit F-129). A salary question sent to
  -- them alone is theirs only while they do (#1561).
  pay as (
    select me.school_id from me where public.reads_salary_questions_today(me.school_id, me.id)
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me)
           and (rr.school_id in (select pay.school_id from pay)
                or not exists (select 1 from public.requests rp where rp.id = rr.request_id and rp.about_pay)))
          or (rr.kind in ('office', 'department')
              and (rr.department_id, rr.school_id) in (select depts.department_id, depts.school_id from depts)
              and (rr.school_id in (select pay.school_id from pay)
                   or not exists (select 1 from public.requests rp where rp.id = rr.request_id and rp.about_pay)))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)))
  union
  select l.id from public.leaver_office_requests() l(id);
$$;


-- 20261222060000's request_side_of_me(): the same, for the reply, "I'll do
-- it", Decline, Done and Withdraw that ask it first.
create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id))
      or r.id in (select public.leaver_office_requests()) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id)
               and (not r.about_pay or public.reads_salary_questions_today(r.school_id, rr.staff_id)))
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d)
                  and (not r.about_pay or public.reads_salary_questions_today(r.school_id, public.my_staff_id(r.school_id))))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;


-- ─── §2 the clock moves it ─────────────────────────────────────────────────

-- 20261222060000's requests_upkeep(): a salary question with one person who
-- no longer looks after salaries, or who has left, moves on by the order a
-- new one follows.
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
  v_finance uuid;
  v_job uuid;
  v_holders uuid[];
  v_holder uuid;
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

  -- A salary question with one person (sent while Finance was off, or moved
  -- to the person Rahat names for pay) whose person no longer looks after
  -- salaries today, or has left the school, moves on by the order a new one
  -- follows (app/actions/pay-ask.ts): to Finance for its Payslips job while
  -- it is on and someone in it besides the asker looks after salaries
  -- (pay_finance_route()), already with its one Payslips holder who reads
  -- salary questions and is at work today (send_request()); else to the one
  -- person Rahat names for pay, and else the admin
  -- (salary_question_contact()). The asker is told by Rahat's line. With
  -- nobody to take it, it stays for the loop below, which gives a leaver's
  -- to the office as before (#1561, #860).
  for v_r in
    select r.id, r.school_id, r.asker_staff_id, rr.id as rr_id, rr.staff_id
      from public.requests r
      join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
     where r.state = 'open' and r.about_pay and rr.kind = 'staff'
       and not coalesce(
         rr.staff_id in (select t.staff_id from public.request_staff_today(r.school_id) t)
         and public.reads_salary_questions_today(r.school_id, rr.staff_id),
         false)
     order by r.sent_at
  loop
    v_present := v_r.staff_id is not null
      and v_r.staff_id in (select t.staff_id from public.request_staff_today(v_r.school_id) t);
    v_reason := case when v_present then 'no_pay_view' else 'left' end;
    v_new := null;
    v_job := null;
    v_holder := null;
    v_label := null;

    select d.id, d.name into v_finance, v_name
      from public.departments d
     where d.school_id = v_r.school_id and d.built_in_key = 'finance' and d.is_on
       and exists (
         select 1 from public.department_people_today(v_r.school_id, d.id) as p(id)
          where p.id is distinct from v_r.asker_staff_id
            and p.id in (select public.pay_office_today(v_r.school_id))
       );
    if v_finance is not null then
      select j.id, j.name into v_job, v_label
        from public.department_jobs j
       where j.department_id = v_finance and j.school_id = v_r.school_id and j.built_in_key = 'payslips'
         and j.retired_at is null;
      if v_job is not null then
        select coalesce(array_agg(distinct m.staff_id), '{}') into v_holders
          from public.department_member_jobs mj
          join public.department_members m on m.id = mj.member_id and m.school_id = mj.school_id
         where mj.job_id = v_job and mj.school_id = v_r.school_id
           and m.valid_from <= v_today and (m.valid_to is null or m.valid_to >= v_today)
           and m.staff_id in (select public.department_people_today(v_r.school_id, v_finance))
           and public.reads_salary_questions_today(v_r.school_id, m.staff_id)
           and m.staff_id is distinct from v_r.asker_staff_id
           and m.staff_id is distinct from v_r.staff_id
           and public.staff_away_until(v_r.school_id, m.staff_id, v_today) is null;
        if cardinality(v_holders) = 1 then
          v_holder := v_holders[1];
        end if;
      end if;
    else
      v_new := public.salary_question_contact(v_r.school_id, v_r.asker_staff_id);
      if v_new is null or v_new = v_r.staff_id then
        continue;
      end if;
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_name
        from public.staff st where st.id = v_new and st.school_id = v_r.school_id;
    end if;

    update public.request_recipients set current = false, moved_at = now(), moved_reason = v_reason
     where id = v_r.rr_id;
    if v_finance is not null then
      insert into public.request_recipients (
        request_id, school_id, kind, via, name, label, department_id, job_id, claimed_by, claimed_at
      ) values (
        v_r.id, v_r.school_id, 'department', 'department', v_name, v_label, v_finance, v_job,
        v_holder, case when v_holder is not null then now() end
      );
    else
      insert into public.request_recipients (request_id, school_id, kind, staff_id, via, name)
      values (v_r.id, v_r.school_id, 'staff', v_new, 'person', v_name);
    end if;
    insert into public.request_messages (request_id, school_id, side, body, line)
    values (v_r.id, v_r.school_id, 'rahat', 'Rahat moved this to ' || v_name || '.', 'moved');
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_r.school_id, null, 'request', v_r.id, 'request.moved',
            jsonb_build_object('reason', v_reason, 'to', case when v_finance is not null then 'department' else 'staff' end));
    if v_holder is not null then
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_r.school_id, null, 'request', v_r.id, 'request.claimed', jsonb_build_object('job', 'payslips', 'by', v_holder));
    end if;
    v_moved := v_moved + 1;
  end loop;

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
      -- An assignment with no end day runs to its group's year's last day, never past it (#1462).
      v_holds := v_present and exists (
        select 1 from public.teaching_assignments ta
          join public.teaching_groups tg on tg.id = ta.teaching_group_id and tg.school_id = ta.school_id
          join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
         where ta.school_id = v_r.school_id and ta.staff_id = v_r.staff_id
           and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
           and v_today <= ses.ends_on
      );
      if not v_holds then
        select ta.staff_id into v_new
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
          join public.teaching_groups tg on tg.id = ta.teaching_group_id and tg.school_id = ta.school_id
          join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
         where ta.school_id = v_r.school_id and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
           and v_today <= ses.ends_on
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
           case when rr.claimed_by not in (select public.department_readers_today(rr.school_id, rr.department_id))
                then 'not_in_department'
                when r.about_pay and not public.reads_salary_questions_today(rr.school_id, rr.claimed_by)
                then 'no_pay_view'
                else 'away' end as why
      from public.request_recipients rr
      join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
     where r.state = 'open' and rr.current and rr.kind in ('office', 'department') and rr.claimed_by is not null
       and (rr.claimed_by not in (select public.department_readers_today(rr.school_id, rr.department_id))
            -- A salary question's handler who no longer looks after salaries
            -- gives it back to those who do (audit F-129).
            or (r.about_pay and not public.reads_salary_questions_today(rr.school_id, rr.claimed_by))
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

  -- A salary question left where nobody besides its asker looks after
  -- salaries today (Finance switched off and its work gone to a department
  -- where nobody does, or the last such person's view taken off) would wait
  -- for nobody: only the admin reads it there, and the admin's list leaves
  -- out a department's work. It goes to the one person Rahat names for pay,
  -- as a question sent then would have (audit F-129; E-2's second check).
  for v_r in
    select r.id, r.school_id, r.asker_staff_id, rr.id as rr_id
      from public.requests r
      join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
     where r.state = 'open' and r.about_pay and rr.kind in ('office', 'department')
       and not exists (
         select 1 from public.department_people_today(rr.school_id, rr.department_id) as p(id)
          where p.id is distinct from r.asker_staff_id
            and public.reads_salary_questions_today(rr.school_id, p.id)
       )
     order by r.sent_at
  loop
    v_new := public.salary_question_contact(v_r.school_id, v_r.asker_staff_id);
    if v_new is null then
      continue;
    end if;
    select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_name
      from public.staff st where st.id = v_new and st.school_id = v_r.school_id;
    update public.request_recipients set current = false, moved_at = now(), moved_reason = 'no_pay_view'
     where id = v_r.rr_id;
    insert into public.request_recipients (request_id, school_id, kind, staff_id, via, name)
    values (v_r.id, v_r.school_id, 'staff', v_new, 'person', v_name);
    insert into public.request_messages (request_id, school_id, side, body, line)
    values (v_r.id, v_r.school_id, 'rahat', 'Rahat moved this to ' || v_name || '.', 'moved');
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_r.school_id, null, 'request', v_r.id, 'request.moved',
            jsonb_build_object('reason', 'no_pay_view', 'to', 'staff'));
    v_moved := v_moved + 1;
  end loop;

  -- Late work moves up the line, once everything above has settled who has
  -- each request today.
  v_late := public.late_work_steps(v_today);

  return jsonb_build_object('closed_by_record', v_closed, 'expired', v_expired, 'moved', v_moved, 'freed', v_freed,
                            'late', v_late);
end;
$$;


reset lock_timeout;
