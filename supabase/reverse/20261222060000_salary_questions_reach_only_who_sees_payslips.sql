-- Reverse of migration 20261222060000_salary_questions_reach_only_who_sees_payslips.sql:
-- everyone in a department reads a salary question sent to it again, as
-- before audit F-129 was built.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES TO PEOPLE. Mr Bose (Finance; payslip view taken off) reads
-- the salary questions sent to Finance again, and may be handed one. Which
-- requests were salary questions is forgotten with the column. A salary
-- question the clock moved to the person Rahat names for pay stays with that
-- person; its move is recorded as the department's work moving on
-- ('department_off'), the nearest reason the older rule knows, and the clock
-- moves no more of them. "Hand to" goes back to listing the department's
-- people from the page alone.
--
-- HOW TO USE IT: first put back app/actions/pay-ask.ts as it was before this
-- change (it names Rahat's Payslips job only when pay_finance_route() says
-- to_payslips) and the request page's "Hand to" list
-- (app/[school]/messages/[requestId]/page.tsx, which asks
-- request_hand_to_today()), then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

-- Each function as its latest migration before 20261222060000 left it.
-- send_request(), as 20261121180000_work_reaches_departments left it.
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

-- requests_i_see(), as 20261202230000_staff_last_days left it.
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
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)))
  union
  select l.id from public.leaver_office_requests() l(id);
$$;

-- request_side_of_me(), as 20261202230000_staff_last_days left it.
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
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;

-- department_request_row(), as 20261121180000_work_reaches_departments left it.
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

-- claim_request(), as 20261121180000_work_reaches_departments left it.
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

-- hand_request(), as 20261121211000_hand_over_waits_for_its_person left it.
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
    update public.request_recipients rr set claimed_by = p_to_staff_id, claimed_at = now(), handed_at = now() where rr.id = v_rr.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_rr.school_id, v_me, 'request', p_request_id, 'request.handed', jsonb_build_object('to', p_to_staff_id));
  end if;
end;
$$;

-- requests_upkeep(), as 20261221140000_last_years_teacher_takes_on_nothing left it.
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

-- late_work_i_see(), as 20261128100000_late_work_moves_up left it.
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

drop function public.request_hand_to_today(uuid);
drop function public.salary_question_contact(uuid, uuid);
drop function public.reads_salary_questions_today(uuid, uuid);
alter table public.requests drop column about_pay;

-- The moves' reasons, as 20261121180000 left them.
-- The guard keeps who a request reached as it was, so it steps aside for this one update.
alter table public.request_recipients disable trigger request_recipients_guard;
update public.request_recipients set moved_reason = 'department_off' where moved_reason = 'no_pay_view';
alter table public.request_recipients enable trigger request_recipients_guard;
alter table public.request_recipients drop constraint request_recipients_moved_check;
alter table public.request_recipients add constraint request_recipients_moved_check check (
  current = (moved_at is null)
  and (moved_at is null) = (moved_reason is null)
  and (moved_reason is null or moved_reason in ('handover', 'left', 'department_off'))
);

reset lock_timeout;
