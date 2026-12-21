-- Last year's teacher of a group takes on nothing of it once the year is over (#1462).
--
-- WHY THIS EXISTS. A teacher's assignment to a group may have no end day of
-- its own: it runs to the last day of the group's school year, and nothing
-- writes that day down. #1454 (20261221100000) made groups_i_teach() and
-- request_child_staff() read it so. Four more readings of who teaches a
-- group still took such an assignment as open after its year was over, so on
-- 5 April 2027, once 2026-27 had ended and before the admin switched the
-- school to 2027-28:
--   * a parent's request to Mrs Rao, who has left, as the teacher of
--     2026-27's Maths Olympiad group went to Mr Joshi, its other teacher that
--     year, in place of the office;
--   * the admin's leaving list for Mrs Rao named Mr Joshi as the one who takes
--     that request after her last day, though the group's year ended with it;
--   * a staff notice to "the teachers of Class VII", or of Maths, still
--     reached last year's teachers of Class VII's groups, and the Maths
--     department still counted them among its people.
--
-- WHAT IT DOES. The same rule as #1454, in the four places: an assignment
-- counts only on days up to its group's year's last day.
--   * requests_upkeep(): whether a request's subject teacher still teaches the
--     group, and who teaches it in their place. A teacher still here whose
--     group's year is over keeps the request, as she does today when nobody
--     else teaches the group; one who has left hands it to the office.
--   * staff_leaving_stands(uuid, uuid, date): who teaches the group the day
--     after the last day, for a request to her as its teacher.
--   * audience_staff(): the teachers of a Class or a subject a staff notice
--     reaches.
--   * subject_department_staff(): a subject department's people, who are
--     whoever teaches the subject (read as audience_staff() reads it).
-- Each function is otherwise as its last migration left it: requests_upkeep()
-- as 20261128100000, staff_leaving_stands() as 20261203090000,
-- audience_staff() as 20261122090000 and subject_department_staff() as
-- 20261120220000.
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant changes.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The same signatures and the same
-- answers for every group of a year not yet over. Production holds no school,
-- and no school has crossed a year in Rahat yet.
--
-- The reverse is supabase/reverse/20261221140000_last_years_teacher_takes_on_nothing.sql.

set lock_timeout = '10s';

-- ─── requests_upkeep(), as 20261128100000 left it ───────────────────────────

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

-- ─── staff_leaving_stands(uuid, uuid, date), as 20261203090000 left it ───────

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

  return query
  select 'request'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid,
         case when nh.who is null then v_office end,
         case when nh.who is null then '{}'::uuid[] else array[nh.who] end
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
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id <> p_staff and ta.staff_id is distinct from r.asker_staff_id
      ) x
      order by x.valid_from desc
      limit 1
    ) nh on true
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
revoke execute on function public.staff_leaving_stands(uuid, uuid, date) from public, anon;
grant execute on function public.staff_leaving_stands(uuid, uuid, date) to authenticated;
comment on function public.staff_leaving_stands(uuid, uuid, date) is
  'For the school''s admin: what stands on a member of staff after a last day, the day given (the one being typed, before Save) or else the saved one: substitutions, meetings they organise, leave waiting on them, requests to them or they are handling, department jobs and headships (C3), and their classes (handed over or not), Class teacher posts, signatures waiting on them, notices still collecting answers and working files (L7b), each with who takes it on.';

-- ─── audience_staff(), as 20261122090000 left it ────────────────────────────

create or replace function public.audience_staff(
  s uuid, p_audience text, p_targets uuid[]
) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  present as (
    select st.id from public.staff st cross join today
    where st.school_id = s and st.user_id is not null
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  ),
  cur as (
    select sec.id, sec.class_level_id
    from public.sections sec
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    where sec.school_id = s
  ),
  -- Who teaches which Section, and what, today; and the Class teachers.
  teaching as (
    select ta.staff_id, g.subject_id, cur.class_level_id
    from public.teaching_assignments ta
    join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = ta.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join cur on cur.id = gs.section_id
    -- An assignment with no end day runs to its group's year's last day, never past it (#1462).
    join public.academic_sessions ses on ses.id = g.session_id and ses.school_id = g.school_id
    cross join today
    where ta.school_id = s
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
      and today.d <= ses.ends_on
  ),
  class_teachers as (
    select ra.staff_id, cur.class_level_id
    from public.responsibility_assignments ra
    join cur on cur.id = ra.section_id
    cross join today
    where ra.school_id = s and ra.code = 'class_teacher'
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
  )
  select p.id from present p where p_audience = 'staff'
  union
  select p.id from present p
   where p_audience = 'staff_classes'
     and (p.id in (select staff_id from teaching where class_level_id = any(p_targets))
          or p.id in (select staff_id from class_teachers where class_level_id = any(p_targets)))
  union
  select p.id from present p
   where p_audience = 'staff_subject'
     and p.id in (select staff_id from teaching where subject_id = any(p_targets))
  union
  select p.id from present p
   where p_audience = 'staff_department'
     and p.id in (select public.department_people_today(s, t.id) from unnest(p_targets) as t(id));
$$;
revoke execute on function public.audience_staff(uuid, text, uuid[]) from public, anon, authenticated, service_role;

-- ─── subject_department_staff(), as 20261120220000 left it ──────────────────

create or replace function public.subject_department_staff(s uuid)
returns table (subject_id uuid, staff_id uuid, is_head boolean)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  present as (
    select st.id
    from public.staff st cross join today
    where st.school_id = s
      and (st.joined_on is null or st.joined_on <= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  ),
  teaching as (
    select distinct g.subject_id, ta.staff_id
    from public.teaching_assignments ta
    join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = ta.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join public.sections sec on sec.id = gs.section_id and sec.school_id = gs.school_id
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    -- An assignment with no end day runs to its group's year's last day, never past it (#1462).
    join public.academic_sessions ses on ses.id = g.session_id and ses.school_id = g.school_id
    cross join today
    where ta.school_id = s and g.subject_id is not null
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
      and today.d <= ses.ends_on
  ),
  heads as (
    select distinct ra.subject_id, ra.staff_id
    from public.responsibility_assignments ra cross join today
    where ra.school_id = s and ra.code = 'head_of_department' and ra.subject_id is not null
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
  )
  select m.subject_id, m.staff_id, bool_or(m.is_head)
  from (
    select t.subject_id, t.staff_id, false as is_head from teaching t
    union all
    select h.subject_id, h.staff_id, true from heads h
  ) m
  join present p on p.id = m.staff_id
  where public.is_school_staff(s)
  group by m.subject_id, m.staff_id;
$$;
revoke execute on function public.subject_department_staff(uuid) from public, anon;
grant execute on function public.subject_department_staff(uuid) to authenticated;
comment on function public.subject_department_staff(uuid) is
  'For the school''s own staff: each subject department''s people today. Whoever teaches the subject in the current session, and whoever holds Head of department for it, who is its head. A subject department keeps no list. docs/groundwork-plan.md, D1.';
