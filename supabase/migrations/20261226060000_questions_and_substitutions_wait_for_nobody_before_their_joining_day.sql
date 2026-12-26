-- Questions and substitutions go only to someone whose joining day has come
-- (#1760, after 20261226010000).
--
-- WHY THIS EXISTS. Mrs Iyer is given 4-B's Class teacher's job from
-- 28 December and joins the school on 4 January. Until then she sees no child
-- (the owner, 22 December 2026, #1580), but a family's open question about
-- 4-B moved to her at once and she could read it, and arranging
-- substitutions could wait with a Substitution in Charge who had not started
-- either.
--
-- WHAT IT DOES. Each of these now counts a person from their joining day as
-- well as to their last day; no joining day saved means already at work.
--   1. requests_upkeep(): whom an open question moves to. It stays with the
--      teacher who has it while they are at work here, goes to the office when
--      they have left or have not joined yet and nobody at work holds the job,
--      as when a Class has no Class teacher, and moves to a new holder from
--      the joining day.
--   2. requests_i_see() and request_side_of_me(): a question sent to one
--      person is read, and answered, by them only from their joining day.
--      What they asked themselves they still read. A new question is already
--      refused before it (request_staff_today()).
--   3. staff_leaving_stands(): whom the leaver's page names for that
--      question, so it names the same person. Who holds a leaver's Class
--      teacher's job or headship next is still named before they join: the
--      job is given, and "choose one" would be wrong.
--   4. cover_arrangers_on(): who arranges the substitutions for a Section on a
--      day. Until the Substitution in Charge joins, the principal does.
--   5. registers_open_on(): whose the Section's first lesson of the day is, for
--      an attendance register still not taken. A teacher on the timetable
--      before their joining day is passed over, and the next lesson's teacher
--      is offered it.
-- The page for arranging substitutions and its reminders already count the
-- joining day (sections_i_arrange(), sections_i_am_reminded_of(), #1580,
-- 20261225020000); the fourth keeps in step with them, the admin account
-- counting before any joining day as it does there.
-- NOT CHANGED, though #1760 named it: leaver_files_receiver_on(). A leaver's
-- files pass once, so sending them to the admin until her next Class teacher
-- joins would keep them there for good; they go to the next Class teacher at
-- once (the owner, 5 December 2026: they pass to whoever takes over her work).
-- A file made for one child opens only from the joining day
-- (document_access(), #1580); any other that passed from her still opens at
-- once here, which #2011 closes in a change of its own (20261227160000).
-- Everything else in the six is word for word what it was (20261201150000, 20261225100000, 20261226010000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Same functions, same inputs and
-- answers.
--
-- REVERSE: supabase/reverse/20261226060000_questions_and_substitutions_wait_for_nobody_before_their_joining_day.sql.

set lock_timeout = '10s';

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

    v_finance := public.salary_question_finance(v_r.school_id, v_r.asker_staff_id, v_r.staff_id);
    if v_finance is not null then
      select d.name into v_name from public.departments d where d.id = v_finance and d.school_id = v_r.school_id;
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
      v_new := public.salary_question_contact(v_r.school_id, v_r.asker_staff_id, v_r.staff_id);
      if v_new is null then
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
         and (st.role = 'admin' or st.joined_on is null or st.joined_on <= v_today)
    );
    v_new := null;
    v_office := false;

    if v_r.via = 'class_teacher' and v_r.via_section_id is not null then
      v_holds := v_present and exists (
        select 1 from public.responsibility_assignments ra
         where ra.school_id = v_r.school_id and ra.staff_id = v_r.staff_id and ra.section_id = v_r.via_section_id
           and ra.code = 'class_teacher'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
      );
      if not v_holds then
        select ra.staff_id into v_new
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where ra.school_id = v_r.school_id and ra.section_id = v_r.via_section_id and ra.code = 'class_teacher'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and (st.role = 'admin' or st.joined_on is null or st.joined_on <= v_today)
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
           and (st.role = 'admin' or st.joined_on is null or st.joined_on <= v_today)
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

create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id, st.held_since,
           -- A question sent to them opens on their joining day (#1760); the admin account works before any.
           (st.role = 'admin' or st.joined_on is null
            or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date) as has_joined
    from public.staff st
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
   where (r.asker_kind = 'staff' and exists (
           select 1 from me where me.id = r.asker_staff_id and me.school_id = r.school_id
             and (me.held_since is null or r.sent_at >= me.held_since
                  or (not r.about_pay
                      and exists (select 1 from public.request_recipients x
                                   where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff')))))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and exists (
            select 1 from me where me.id = rr.staff_id and me.school_id = rr.school_id and me.has_joined
              and (me.held_since is null or rr.reached_at >= me.held_since
                   or exists (select 1 from public.requests q
                               where q.id = rr.request_id and q.school_id = rr.school_id and q.asker_kind <> 'staff')
                   or exists (select 1 from public.request_recipients x
                               where x.request_id = rr.request_id and x.school_id = rr.school_id and x.kind <> 'staff')))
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

create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id)
          and (public.in_my_time(r.school_id, r.sent_at)
               or (not r.about_pay
                   and exists (select 1 from public.request_recipients x
                                where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff'))))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id))
      or r.id in (select public.leaver_office_requests()) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.staff_has_joined(r.school_id)
               and (public.in_my_time(r.school_id, rr.reached_at) or r.asker_kind <> 'staff'
                    or exists (select 1 from public.request_recipients x
                                where x.request_id = r.id and x.school_id = r.school_id and x.kind <> 'staff'))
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

create or replace function public.staff_leaving_stands(p_school uuid, p_staff uuid, p_day date)
returns table (
  item text, ref uuid, on_day date, until_day date, title text,
  person_id uuid, group_id uuid, period_id uuid, dept_id uuid, takers uuid[]
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_saved date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_after date;
  v_next date;
  v_office uuid;
  v_user uuid;
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin reads what stands on a member of staff'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_admin';
  end if;
  -- The day being typed, or else the one saved.
  select coalesce(p_day, st.left_on), st.left_on, st.user_id into v_left, v_saved, v_user
    from public.staff st where st.id = p_staff and st.school_id = p_school;
  if v_left is null then
    return;
  end if;
  v_after := greatest(v_left + 1, v_today);
  v_next := v_left + 1;
  select d.id into v_office from public.departments d where d.school_id = p_school and d.built_in_key = 'office';

  return query
  select 'substitution'::text, s.id, s.on_date, null::date, null::text,
         null::uuid, l.teaching_group_id, l.period_id, null::uuid,
         coalesce((
           select array_agg(distinct a.who order by a.who)
             from public.teaching_group_sections gs
            cross join lateral public.cover_arrangers_on(p_school, gs.section_id, s.on_date, p_staff) as a(who)
            where gs.teaching_group_id = l.teaching_group_id and gs.school_id = p_school
         ), '{}'::uuid[])
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
   where s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null and s.on_date >= v_after
   order by s.on_date, l.period_id;

  return query
  select 'meeting'::text, m.id, nd.day, m.until_on, m.title,
         null::uuid, null::uuid, null::uuid, null::uuid, '{}'::uuid[]
    from public.meetings m
    cross join lateral (
      select min(g.day)::date as day
        from generate_series(greatest(v_after, m.starts_on), coalesce(m.until_on, m.starts_on), interval '1 day') as g(day)
       where public.meeting_falls_on(m.starts_on, m.weekdays, m.until_on, g.day::date)
         and not exists (
           select 1 from public.meeting_days_off o where o.meeting_id = m.id and o.on_date = g.day::date
         )
    ) nd
   where m.school_id = p_school and m.organiser_staff_id = p_staff and m.cancelled_at is null
     and coalesce(m.until_on, m.starts_on) >= v_after and nd.day is not null
   order by nd.day, m.title;

  if p_day is not null or v_left >= v_today then
    return query
    select 'leave'::text, l.id, l.starts_on, l.ends_on, null::text,
           l.staff_id, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array_agg(a.who order by a.who)
               from public.leave_approvers_without(p_school, l.staff_id, v_after, p_staff) as a(who)
           ), '{}'::uuid[])
      from public.staff_leaves l
     where l.school_id = p_school and l.state = 'applied' and l.staff_id <> p_staff
       and p_staff in (select public.leave_approvers(p_school, l.staff_id, v_today))
     order by l.starts_on, l.id;
  end if;

  -- A salary question goes where requests_upkeep() sends it once its person
  -- has left: Finance, else the person Rahat names for pay, else the admin,
  -- as Rahat would send it today, leaving them out (#1561, #860); the office
  -- only when nobody takes it.
  return query
  select 'request'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid,
         case when nh.who is not null then null::uuid
              when r.about_pay and sq.finance is not null then sq.finance
              when r.about_pay and sq.person is not null then null::uuid
              else v_office end,
         case when nh.who is not null then array[nh.who]
              when r.about_pay and sq.finance is null and sq.person is not null then array[sq.person]
              else '{}'::uuid[] end
    from public.request_recipients rr
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
    left join lateral (
      -- The post's holder the day after, as requests_upkeep() finds them.
      select x.staff_id as who from (
        select ra.staff_id, ra.valid_from
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where rr.via = 'class_teacher' and ra.school_id = p_school and ra.section_id = rr.via_section_id
           and ra.code = 'class_teacher'
           and ra.valid_from <= v_after and (ra.valid_to is null or ra.valid_to >= v_after)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_after)
           and (st.role = 'admin' or st.joined_on is null or st.joined_on <= v_after)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ra.staff_id <> p_staff and ra.staff_id is distinct from r.asker_staff_id
        union all
        select ta.staff_id, ta.valid_from
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
          -- An assignment with no end day runs to its group's year's last day, never past it (#1462).
          join public.teaching_groups tg on tg.id = ta.teaching_group_id and tg.school_id = ta.school_id
          join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
         where rr.via = 'subject_teacher' and ta.school_id = p_school and ta.teaching_group_id = rr.via_teaching_group_id
           and ta.valid_from <= v_after and (ta.valid_to is null or ta.valid_to >= v_after)
           and v_after <= ses.ends_on
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_after)
           and (st.role = 'admin' or st.joined_on is null or st.joined_on <= v_after)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id <> p_staff and ta.staff_id is distinct from r.asker_staff_id
      ) x
      order by x.valid_from desc
      limit 1
    ) nh on true
    left join lateral (
      select f.finance,
             case when f.finance is null then public.salary_question_contact(p_school, r.asker_staff_id, p_staff) end as person
        from (select public.salary_question_finance(p_school, r.asker_staff_id, p_staff) as finance) f
       where r.about_pay
    ) sq on true
   where rr.school_id = p_school and rr.current and rr.kind = 'staff' and rr.staff_id = p_staff and r.state = 'open'
   order by r.sent_at, r.id;

  return query
  select 'handling'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid, rr.department_id, '{}'::uuid[]
    from public.request_recipients rr
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
   where rr.school_id = p_school and rr.current and rr.kind in ('office', 'department')
     and rr.claimed_by = p_staff and r.state = 'open'
   order by r.sent_at, r.id;

  if p_day is not null or v_left >= v_today then
    return query
    select 'job'::text, j.job_id, null::date, null::date, dj.name,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(distinct m2.staff_id order by m2.staff_id)
               from public.department_member_jobs j2
               join public.department_members m2 on m2.id = j2.member_id and m2.school_id = j2.school_id
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where j2.job_id = j.job_id and j2.school_id = p_school and m2.staff_id <> p_staff
                and m2.valid_from <= v_after and (m2.valid_to is null or m2.valid_to >= v_after)
                and (st2.joined_on is null or st2.joined_on <= v_after)
                and (st2.left_on is null or st2.left_on >= v_after)
           ), '{}'::uuid[])
      from public.department_members m
      join public.department_member_jobs j on j.member_id = m.id and j.school_id = m.school_id
      join public.department_jobs dj on dj.id = j.job_id and dj.school_id = j.school_id and dj.retired_at is null
     where m.school_id = p_school and m.staff_id = p_staff
       and m.valid_from <= v_left and (m.valid_to is null or m.valid_to >= v_left)
     order by m.department_id, dj.name;

    return query
    select 'head'::text, m.id, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(m2.staff_id order by m2.staff_id)
               from public.department_members m2
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where m2.department_id = m.department_id and m2.school_id = p_school and m2.staff_id <> p_staff
                and m2.is_head and m2.head_from <= v_after
                and least(coalesce(m2.head_to, 'infinity'::date), coalesce(m2.valid_to, 'infinity'::date)) >= v_after
                and (st2.left_on is null or st2.left_on >= v_after)
           ), '{}'::uuid[])
      from public.department_members m
     where m.school_id = p_school and m.staff_id = p_staff and m.is_head
       and m.head_from <= v_left
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_left
     order by m.department_id;
  end if;

  -- Her classes after the day: one handed over with Apply on the plan for
  -- her notice period goes to its colleague (person_id); one not handed over
  -- stays hers and needs a substitute each time it runs, arranged by whoever
  -- arranges substitutions for its Sections (L6b).
  return query
  select 'lesson'::text, g.teaching_group_id, hand.from_on, null::date, null::text,
         hand.staff_id, g.teaching_group_id, null::uuid, null::uuid,
         case when hand.staff_id is not null then '{}'::uuid[] else coalesce((
           select array_agg(distinct a.who order by a.who)
             from public.teaching_group_sections gs
            cross join lateral public.cover_arrangers_on(p_school, gs.section_id, v_after, p_staff) as a(who)
            where gs.teaching_group_id = g.teaching_group_id and gs.school_id = p_school
         ), '{}'::uuid[]) end
    from (
      -- A lesson runs until its own end, else its session's, and not on or
      -- after its group's closing day (notice_plan_apply(), the recheck).
      select l.teaching_group_id
        from public.lessons l
        join public.academic_sessions ses on ses.id = l.session_id and ses.school_id = l.school_id
        join public.teaching_groups tg on tg.id = l.teaching_group_id and tg.school_id = l.school_id
       where l.school_id = p_school and l.staff_id = p_staff and coalesce(l.valid_to, ses.ends_on) >= v_after
         and (tg.closed_on is null or tg.closed_on > v_after)
      union
      -- A class handed over with Apply, while its group still runs after the day.
      select c.teaching_group_id
        from public.notice_plan_changes c
        join public.teaching_groups tg on tg.id = c.teaching_group_id and tg.school_id = c.school_id
        join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
       where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'group' and c.last_change <> 'given_back'
         and ses.ends_on >= v_after and (tg.closed_on is null or tg.closed_on > v_after)
    ) g
    left join lateral (
      -- A hand-over not yet begun moves with a day typed in place of a saved
      -- one, as notice_plan_follows_last_day() moves it once that day is
      -- saved; otherwise it keeps its own day: with no saved day (saving a
      -- first day moves nothing) or one Rahat kept (refused again on save).
      select c.staff_id, hd.d as from_on
        from public.notice_plan_changes c
        join public.staff hs on hs.id = c.staff_id and hs.school_id = c.school_id
        cross join lateral (
          select case when c.from_on > v_today and c.last_change <> 'kept'
                           and p_day is not null and v_saved is not null and p_day <> v_saved
                      then greatest(v_next, v_today + 1, coalesce(hs.joined_on, v_next))
                      else c.from_on end as d
        ) hd
       where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'group'
         and c.teaching_group_id = g.teaching_group_id and c.last_change <> 'given_back'
         -- Only a colleague still here then (the day shown, or the day after
         -- hers if later): one whose own last day comes first takes nothing.
         and (hs.left_on is null or hs.left_on >= greatest(hd.d, v_after))
       order by c.applied_at desc, c.id
       limit 1
    ) hand on true
   order by g.teaching_group_id;

  if p_day is not null or v_left >= v_today then
    -- Her Class teacher posts, each with who holds it the day after: the
    -- colleague Apply gave it to, else whoever is already set to start then.
    -- With nobody, the admin's Waiting for you says so after the day.
    return query
    select 'class_teacher'::text, ra.section_id, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce(
             (select array[c.staff_id] from public.notice_plan_changes c
                join public.staff cs on cs.id = c.staff_id and cs.school_id = c.school_id
                -- The day the post reaches the colleague, moved with a typed
                -- day as for her classes above.
                cross join lateral (
                  select case when c.from_on > v_today and c.last_change <> 'kept'
                                   and p_day is not null and v_saved is not null and p_day <> v_saved
                              then greatest(v_next, v_today + 1, coalesce(cs.joined_on, v_next))
                              else c.from_on end as d
                ) hd
               where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher'
                 and c.section_id = ra.section_id and c.last_change <> 'given_back'
                 and (cs.left_on is null or cs.left_on >= greatest(hd.d, v_after))
                 -- and still holds the post Apply gave them then: one the
                 -- admin has since given to someone else is not named.
                 and (c.post_id is null or exists (
                   select 1 from public.responsibility_assignments pa
                    where pa.id = c.post_id and pa.school_id = c.school_id and pa.staff_id = c.staff_id
                      and (pa.valid_to is null or pa.valid_to >= greatest(hd.d, v_after))))
               order by c.applied_at desc, c.id limit 1),
             (select array[nx.staff_id] from public.responsibility_assignments nx
                join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
               where nx.school_id = p_school and nx.section_id = ra.section_id and nx.code = 'class_teacher'
                 and nx.staff_id <> p_staff and nx.valid_from <= v_after and (nx.valid_to is null or nx.valid_to >= v_after)
                 and (st.left_on is null or st.left_on >= v_after)
               order by nx.valid_from desc, nx.id limit 1),
             '{}'::uuid[])
      from public.responsibility_assignments ra
     where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'class_teacher'
       and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
     order by ra.section_id;

    -- The houses, clubs and teams she is in charge of, each with whoever else
    -- is in charge of it the day after. One closed by then needs nobody.
    return query
    select distinct 'student_group'::text, sg.id, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array_agg(distinct nx.staff_id order by nx.staff_id)
               from public.responsibility_assignments nx
               join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
              where nx.school_id = p_school and nx.student_group_id = sg.id and nx.staff_id <> p_staff
                and nx.valid_from <= v_after and (nx.valid_to is null or nx.valid_to >= v_after)
                and (st.joined_on is null or st.joined_on <= v_after)
                and (st.left_on is null or st.left_on >= v_after)
           ), '{}'::uuid[])
      from (
        select ra.student_group_id as id
          from public.responsibility_assignments ra
         where ra.school_id = p_school and ra.staff_id = p_staff
           and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
        union
        -- A day typed later than the one saved gives back what the saved one
        -- ended, or removed as it was to begin after it (staff_left_back()).
        select coalesce(ra.student_group_id, (e.removed_row -> 'row' ->> 'student_group_id')::uuid)
          from public.staff_leaving_ends e
          left join public.responsibility_assignments ra
            on ra.id = e.row_id and ra.school_id = e.school_id and ra.staff_id = e.staff_id
         where e.school_id = p_school and e.staff_id = p_staff and e.open and e.kind = 'responsibility'
           and p_day > v_saved and (e.ended_from is null or e.ended_from >= v_left)
           and (ra.valid_to = e.ended_to
                or (ra.id is null and (e.removed_row -> 'row' ->> 'valid_from')::date <= v_left))
      ) hers
      join public.student_groups sg on sg.id = hers.id and sg.school_id = p_school
     where (sg.closed_on is null or sg.closed_on > v_after)
       -- One closed since that day and opened again starts empty.
       and (sg.last_closed_on is null or sg.last_closed_on <= v_left or sg.last_closed_on > v_after)
     order by sg.id;
  end if;

  if v_user is not null then
    -- Signatures still waiting on her, each with who signs in her place the
    -- day after (signing_place_next_holder()).
    return query
    select 'signature'::text, g.id, null::date, null::date, i.title,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array[st.id] from public.staff st
              where st.school_id = p_school and st.user_id = public.signing_place_next_holder(ds.id, v_left, v_after)
                and st.id <> p_staff
           ), '{}'::uuid[])
      from public.document_signers ds
      join public.document_signings g on g.id = ds.signing_id and g.school_id = ds.school_id
      join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
     where ds.school_id = p_school and ds.user_id = v_user
       and g.withdrawn_at is null and g.completed_at is null
       and not exists (select 1 from public.document_signatures sg where sg.signer_id = ds.id)
     order by g.sent_at, ds.position;

    -- Her working files, each with whom it passes to the day after
    -- (leaver_files_receiver_on()), her posts judged against the day being
    -- typed, as her Class teacher posts above are (#1153).
    return query
    -- Counted only: the admin never reads a colleague's working files' names.
  select 'files'::text, null::uuid, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array[st.id] from public.staff st
              where st.school_id = p_school and st.user_id = public.leaver_files_receiver_on(p_school, p_staff, v_after, v_left)
                and st.id <> p_staff
           ), '{}'::uuid[])
      from public.workspace_documents d
     -- Every one she owns, those in her Deleted list too, as documents_pass_on_leavers() moves them,
     -- but a letter about a colleague, which stays with her account (§5).
     where d.school_id = p_school and d.owner_id = v_user and d.staff_id is null
     order by d.created_at, d.id;
  end if;

  -- Her notices still collecting answers after the day, each with who holds
  -- it then besides the admin (notice_next_holders()).
  return query
  select 'notice'::text, nt.id, nt.due_on, null::date, nt.title,
         null::uuid, null::uuid, null::uuid, null::uuid,
         public.notice_next_holders(nt.id, v_after)
    from public.notices nt
   where nt.school_id = p_school
     and (nt.sender_staff_id = p_staff or (nt.sender_staff_id is null and v_user is not null and nt.sender_user_id = v_user))
     and nt.withdrawn_at is null and nt.due_on is not null and nt.due_on >= v_after
   order by nt.due_on, nt.id;
end;
$$;

create or replace function public.cover_arrangers_on(p_school uuid, p_section uuid, p_day date, p_leaver uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with sec as (
    select s.class_level_id from public.sections s where s.id = p_section and s.school_id = p_school
  ),
  held as (
    select ra.staff_id, st.user_id
      from public.responsibility_assignments ra
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
      cross join sec
     where ra.school_id = p_school and ra.code = 'arrangement_in_charge'
       and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
       and (st.left_on is null or st.left_on >= p_day)
       and (st.role = 'admin' or st.joined_on is null or st.joined_on <= p_day)
       and st.id is distinct from p_leaver
       and (ra.class_level_ids is null or sec.class_level_id = any (ra.class_level_ids))
  )
  select h.staff_id from held h where h.user_id is not null
  union
  select st.id from public.staff st
   where not exists (select 1 from held)
     and st.school_id = p_school and st.role = 'principal' and st.user_id is not null
     and (st.left_on is null or st.left_on >= p_day)
     and (st.joined_on is null or st.joined_on <= p_day)
     and st.id is distinct from p_leaver
     and not exists (
       select 1 from public.responsibility_assignments r
        where r.school_id = p_school and r.staff_id = st.id and r.code = 'in_charge'
          and r.class_level_ids is not null
          and r.valid_from <= p_day and (r.valid_to is null or r.valid_to >= p_day)
     );
$$;

create or replace function public.registers_open_on(p_day date, p_clock time)
returns table (section_id uuid, day date, why text)
language sql stable security definer set search_path = '' as $$
  with now_in_india as (select p_day as today, p_clock as clock),
  me as (select m.staff_id, m.school_id from public.my_staffing() m),
  -- Each lesson a Section has today, with whoever is there to teach it: the
  -- substitute when one stands, else the lesson's teacher unless she is away.
  todays as (
    select gs.section_id, l.school_id, tp.starts_at,
           coalesce(sub.staff_id, l.staff_id) as teacher
    from public.lessons l
    cross join now_in_india n
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    left join public.substitutions sub
      on sub.lesson_id = l.id and sub.school_id = l.school_id and sub.on_date = n.today and sub.cancelled_at is null
    where l.school_id in (select me.school_id from me)
      and l.weekday = extract(isodow from n.today)
      and n.today >= l.valid_from and (l.valid_to is null or n.today <= l.valid_to)
      and (g.closed_on is null or g.closed_on > n.today)
      -- Not before their joining day (#1760): the next lesson's teacher is then the first.
      and exists (
        select 1 from public.staff jst
        where jst.id = coalesce(sub.staff_id, l.staff_id) and jst.school_id = l.school_id
          and (jst.role = 'admin' or jst.joined_on is null or jst.joined_on <= n.today)
      )
      and (
        sub.id is not null
        or not exists (
          select 1 from public.staff_absences a
          where a.school_id = l.school_id and a.staff_id = l.staff_id and a.withdrawn_at is null
            and n.today between a.starts_on and a.ends_on
            and (a.period_ids is null or l.period_id = any(a.period_ids))
        )
      )
  ),
  firsts as (
    select t.*, min(t.starts_at) over (partition by t.section_id) as first_at from todays t
  ),
  -- Whoever holds a Section's register today besides its keepers: a teacher
  -- named for the day (§1), and a teacher who took on ("I'll do it") a
  -- cover request about today's register that the Section's Class teacher or
  -- the school's admin sent (#718, F-046; teachers only, Harsh, 8 December
  -- 2026).
  held as (
    select n.section_id, n.school_id, n.staff_id, null::uuid as accepted_by, 'named'::text as why
    from public.register_named_teachers n
    -- Only while the one named is still a teacher (Harsh, 8 December 2026)
    -- who has not left before the day: named, then moved to the office's
    -- kind of account or gone, they no longer hold it, and nor does it stop
    -- the first lesson's teacher taking it. The same before their joining
    -- day (#1616), for the one asked as well.
    join public.staff nst
      on nst.id = n.staff_id and nst.school_id = n.school_id and nst.role in ('teacher', 'principal')
    cross join now_in_india t
    where n.day = t.today
      and (nst.left_on is null or nst.left_on >= t.today)
      and (nst.joined_on is null or nst.joined_on <= t.today)
    union all
    select r.about_section_id, r.school_id, rr.staff_id, rr.accepted_by, 'asked'::text
    from public.requests r
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    -- Only while the one who took it on is a teacher (Harsh, 8 December 2026)
    -- who has not left before the day: the office's "I'll do it" opens
    -- nothing, and a teacher moved to the office's kind of account, or gone,
    -- no longer holds it.
    join public.staff ast
      on ast.id = rr.staff_id and ast.school_id = rr.school_id and ast.role in ('teacher', 'principal')
    cross join now_in_india t
    where r.closes_by = 'register'
      and (ast.left_on is null or ast.left_on >= t.today)
      and (ast.joined_on is null or ast.joined_on <= t.today)
      and r.kind = 'task'
      and r.state in ('open', 'done')
      and r.about_section_id is not null
      and r.about_on = t.today
      and rr.kind = 'staff'
      and rr.accepted_at is not null
      and r.asker_kind = 'staff'
      and (
        exists (
          select 1 from public.staff st
          where st.id = r.asker_staff_id and st.school_id = r.school_id and st.role = 'admin'
        )
        or exists (
          select 1 from public.responsibility_assignments ra
          where ra.school_id = r.school_id and ra.section_id = r.about_section_id
            and ra.code = 'class_teacher' and ra.staff_id = r.asker_staff_id
            and ra.valid_from <= r.about_on and (ra.valid_to is null or ra.valid_to >= r.about_on)
        )
      )
  )
  -- Named for today, or a cover request taken on, by the person.
  select h.section_id, t.today, h.why
  from held h
  join me on me.staff_id = h.staff_id and me.school_id = h.school_id
  cross join now_in_india t
  where h.why = 'named' or h.accepted_by = (select auth.uid())
  union
  -- The first teacher to teach the Section today, once her lesson has begun,
  -- while nobody else has marked a child there today and nobody else holds
  -- the register today: once someone is named or took it on, it is theirs
  -- (F-266: "once nobody was named and it is still not taken").
  select f.section_id, t.today, 'first_lesson'::text
  from firsts f
  join me on me.staff_id = f.teacher and me.school_id = f.school_id
  cross join now_in_india t
  where f.starts_at = f.first_at
    and t.clock >= f.starts_at
    and not exists (
      select 1 from public.attendance a
      where a.section_id = f.section_id and a.school_id = f.school_id and a.day = t.today
        and a.marked_by is distinct from me.staff_id
    )
    and not exists (
      select 1 from held h
      where h.section_id = f.section_id and h.school_id = f.school_id and h.staff_id is distinct from me.staff_id
    );
$$;
