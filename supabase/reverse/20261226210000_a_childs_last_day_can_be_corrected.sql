-- Reverse of 20261226210000_a_childs_last_day_can_be_corrected.sql: a child's
-- last day is fixed again once recorded. Corrections already made stay, and
-- only the lines of who changed a last day and why are lost (the ledger,
-- events, keeps each as student.last_day_corrected). left_child_leaves_groups()
-- goes back as 20261216180000 left it and child_leaving_stands() as
-- 20261223115000 left it.

set lock_timeout = '10s';

drop function public.preview_last_day(uuid, date, date);
drop function public.correct_last_day(uuid, date, date, text);
drop function public.last_day_corrected(uuid, date, date, text);
drop function public.child_days_end(uuid);
drop function public.child_leaving_taken_back(uuid, date);
drop function public.child_bus_without_last_day(uuid, date, jsonb);
drop function public.bus_stopped_on(date, jsonb, text);

create or replace function public.left_child_leaves_groups(p_school uuid, p_student uuid, p_on date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m record;
  v_undated uuid;
begin
  for v_m in
    select se.id, se.valid_from, se.teaching_group_id
      from public.subject_enrollments se
      join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
     where se.student_id = p_student and se.school_id = p_school
       and se.source = 'chosen' and se.status = 'active'
       and se.teaching_group_id is not null and se.valid_to is null
       and p_on between ses.starts_on and ses.ends_on
     order by se.id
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
  'Ends, on a child''s last day at the school, their open memberships of groups the admin ticked them into (source chosen) in that day''s session; one that began after the day is removed. Refused when a mark in the group would be stranded: a test held from its first day on (hint membership_would_strand_marks), or a test with no date that only this membership explains (hint membership_has_undated_marks, #1063). Called only by the admission''s trigger (#981).';
comment on function public.student_admissions_left_ends_groups() is
  'A child''s last day at the school ends their memberships of the groups the admin ticked them into, as it ends their place (#981).';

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

  -- His groups: each membership still open in the year of the day ends on
  -- his last day (the save ends his place, and the groups with it).
  return query
  select distinct on (se.teaching_group_id) 'group'::text, se.teaching_group_id, null::date, null::text, se.teaching_group_id
    from public.subject_enrollments se
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and se.valid_to is null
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
     and se.teaching_group_id is not null and se.valid_to is null
     and p_day between ses.starts_on and ses.ends_on
     and case
           when se.valid_from > p_day and se.source = 'chosen' then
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

create or replace trigger student_admissions_guard
  before insert or update on public.student_admissions
  for each row execute function public.student_admissions_guard();
create or replace trigger enrollments_guard
  before insert or update on public.enrollments
  for each row execute function public.enrollments_guard();
create or replace trigger enrollments_follow
  after insert or update of valid_to, status on public.enrollments
  for each row execute function public.enrollments_follow();
create or replace trigger subject_enrollments_guard
  before insert or update on public.subject_enrollments
  for each row execute function public.subject_enrollments_guard();
create or replace trigger student_group_members_guard
  before insert or update on public.student_group_members
  for each row execute function public.student_group_members_guard();

drop trigger student_admissions_leaving_remembers on public.student_admissions;
drop function public.student_admissions_leaving_remembers();
drop table public.student_last_days;
