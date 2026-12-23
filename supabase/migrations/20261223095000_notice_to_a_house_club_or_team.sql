-- A notice to the families of one house, club or team
-- (docs/school-architecture.md, "Houses, clubs and teams").
--
-- WHY THIS EXISTS. Mrs Sharma, in charge of the Chess Club, has to tell its
-- families that Friday's meeting has moved to the library. The children sit
-- in nine Sections, so today she asks nine Class teachers to pass it on, or
-- the principal writes to the whole school. Since 20261223080000 Rahat knows
-- who is in the club; this lets a notice reach exactly their families.
--
-- WHAT IT DOES.
--   §1 notices.audience may be 'student_group', and notices.student_group_id
--      keeps which house, club or team (null for every other audience). The
--      words the families see stay in audience_label as they were on the
--      day, "Parents of Chess Club".
--   §2 notice_audiences() offers a running one with a child in it today to
--      whoever writes to the whole school's families, and to the teacher in
--      charge of it who holds "Send notices to parents", unless a child in it
--      is of a Class or Section the school has taken that away from her for.
--      Meetings are unchanged: meeting_audiences() names the audiences it keeps.
--   §3 audience_children() reads one as the children in it today;
--      notice_audience_label() names it; notice_people() counts them.
--   §4 send_notice() writes which one; send_notice_carrying() lets it carry
--      what any notice to families may: a document to sign, a file to upload.
--   §5 notice_waiting_families() lists its families still to do it, and a
--      notice's holder after its sender has left reads every family still to
--      do it, whatever it was sent to, as the sender did (#1545): until now
--      her page read as if everyone had done it.
--   §6 Once its sender has left, a notice still collecting answers is held by
--      whoever is in charge of the house, club or team (notice_next_holders()).
--   §7 notices_guard() lets student_group_id be emptied, as the other
--      references are; nobody deletes a group today.
--   §8 notice_may_close() and close_notice() take one too: a notice that asks
--      a club's families for something by a day is closed by its sender once
--      that day has passed, as one to a Section is (20261223050000).
--   §9 Two gaps in 20261223080000 no screen has reached yet (#1791). A captain
--      ends with the place: a club closed and opened again the same day, and
--      a child admitted again the day after the last one, start with no
--      captain until somebody names one (student_groups_closed_ends(),
--      student_admissions_left_ends_student_groups(),
--      change_student_group_children()). And a teacher's last day no longer
--      waits for the closing of a club in her charge, which waited for it in
--      turn, so that one of the two saves failed
--      (responsibility_assignments_student_group_guard()).
--
-- WHAT IT DOES NOT CHANGE. No row. A notice reaches only the children who are
-- in the group on the day it is sent: one whose place ended yesterday, or
-- begins tomorrow, is not reached.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The column is new and empty, every
-- function keeps its name, arguments and columns, and the deployed app leaves
-- out an audience it does not know, in the form (audienceKinds()) and in the
-- side menu (menu-reach.ts), so nobody is offered one until the screens follow.
--
-- REVERSE: supabase/reverse/20261223095000_notice_to_a_house_club_or_team.sql.

set lock_timeout = '10s';

-- ─── §1 the house, club or team a notice went to ────────────────────────────

alter table public.notices drop constraint notices_audience_check;
alter table public.notices add constraint notices_audience_check check (
  audience in ('school', 'classes', 'section', 'group', 'student_group', 'child', 'staff', 'staff_classes', 'staff_subject', 'staff_department')
);
alter table public.notices add column student_group_id uuid;
alter table public.notices
  add constraint notices_student_group_fkey foreign key (student_group_id, school_id)
    references public.student_groups (id, school_id) on delete set null (student_group_id);
create index notices_student_group_idx on public.notices (student_group_id, school_id);
comment on column public.notices.student_group_id is
  'For a notice to a house, club or team (audience student_group): which one, as send_notice() wrote it. Its words stay in audience_label as they were on the day.';

-- ─── §2 who may write to one ────────────────────────────────────────────────

-- As 20261122090000 made it, with the houses, clubs and teams.
create or replace function public.notice_audiences(s uuid)
returns table (audience text, target_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  cur as (
    select sec.id, sec.class_level_id, sec.name, cl.name as class_name, cl.short_name, cl.sort_order
    from public.sections sec
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where sec.school_id = s
  ),
  mine as (select public.notice_sections(s) as id),
  -- A Class is offered to whoever reaches it as a Class (the whole school, an
  -- in-charge of it, an ability given for it) and every one of its Sections:
  -- a Class teacher of a Class's only Section is offered the Section alone.
  my_classes as (
    select cur.class_level_id, min(cur.class_name) as class_name, min(cur.sort_order) as sort_order
    from cur left join mine on mine.id = cur.id
    where public.notice_whole_school(s)
       or exists (
         select 1 from public.my_responsibilities() r
         where r.school_id = s and r.code = 'in_charge'
           and (r.class_level_ids is null or cur.class_level_id = any(r.class_level_ids))
       )
       or exists (
         select 1 from public.my_abilities('notices.send') a
         where a.school_id = s and a.given
           and (a.scope = 'school' or cur.class_level_id = any(a.class_level_ids))
       )
    group by cur.class_level_id
    having bool_and(mine.id is not null)
  ),
  groups as (
    select g.id, g.name, subj.name as subject_name,
           string_agg(public.section_label(cur.class_name, cur.short_name, cur.name), ', '
                      order by cur.sort_order, cur.name) as sections,
           min(cur.sort_order) as sort_order,
           bool_and(mine.id is not null) as all_mine
    from public.teaching_groups g
    join public.schools sch on sch.id = g.school_id and sch.current_session_id = g.session_id
    join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join cur on cur.id = gs.section_id
    left join mine on mine.id = gs.section_id
    cross join today
    where g.school_id = s and (g.closed_on is null or g.closed_on >= today.d)
    group by g.id, g.name, subj.name
  ),
  sends as (select public.has_ability(s, 'notices.send') as yes),
  -- The Sections whose families the school has taken "Send notices to
  -- parents" away from the person for.
  taken as (
    select cur.id from cur
     where exists (
       select 1 from public.my_abilities('notices.send') a
       where a.school_id = s and not a.given
         and (a.scope = 'school' or cur.class_level_id = any(a.class_level_ids) or a.section_id = cur.id)
     )
  ),
  leads as (select public.notice_leads_all_staff(s) as yes),
  in_charge as (
    select r.class_level_ids from public.my_responsibilities() r
    where r.school_id = s and r.code = 'in_charge'
  ),
  subject_lead as (
    select r.subject_id from public.my_responsibilities() r
    where r.school_id = s and r.code in ('head_of_department', 'subject_coordinator') and r.subject_id is not null
  ),
  -- The departments whose head the person is today: a place and a headship
  -- that both cover today (head_from to head_to, 20261121120000), as
  -- School set-up › Departments names them.
  dept_head as (
    select m.department_id from public.department_members m cross join today
    where m.school_id = s and m.staff_id = public.my_staff_id(s)
      and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
      and m.is_head and m.head_from <= today.d and (m.head_to is null or m.head_to >= today.d)
  )
  select 'school', null::uuid, 'Parents of the whole school', 0
   where public.notice_whole_school(s)
  union all
  select 'classes', c.class_level_id, c.class_name, c.sort_order from my_classes c
  union all
  select 'section', cur.id, public.section_label(cur.class_name, cur.short_name, cur.name), cur.sort_order
    from cur join mine on mine.id = cur.id
  union all
  select 'group', g.id, coalesce(g.name, g.subject_name || ', ' || g.sections), g.sort_order
    from groups g
   where g.all_mine
      or ((select yes from sends) and g.id in (select public.groups_i_teach()))
  union all
  -- A house, a club or a team with a child in it today (closing one ends every
  -- place in it): every one for whoever writes to the whole school, and to the
  -- teacher in charge the ones she leads, unless a child in it is of a Section
  -- she may not write to. Houses first, then clubs, then teams. One that shares
  -- its name with a running one of another kind says its kind, "Football (team)".
  select 'student_group', sg.id,
         sg.name || case when exists (
           select 1 from public.student_groups o
            where o.school_id = s and o.id <> sg.id and o.closed_on is null and lower(o.name) = lower(sg.name)
         ) then ' (' || sg.kind || ')' else '' end,
         case sg.kind when 'house' then 0 when 'club' then 1 else 2 end
    from public.student_groups sg
    cross join today
    cross join lateral public.audience_children(s, 'student_group', array[sg.id]) as c(id)
   where sg.school_id = s
     and ((select public.notice_whole_school(s))
          or ((select yes from sends) and sg.id in (select public.student_groups_i_lead())))
   group by sg.id
  having not bool_or(exists (
           select 1 from public.enrollments e
            where e.school_id = s and e.student_id = c.id and e.section_id in (select id from taken)
              and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
         ))
  union all
  select 'staff', null::uuid, 'All staff', 0 where (select yes from leads)
  union all
  select distinct on (cur.class_level_id) 'staff_classes', cur.class_level_id, cur.class_name, cur.sort_order
    from cur
   where (select yes from leads)
      or exists (
        select 1 from in_charge ic
        where ic.class_level_ids is null or cur.class_level_id = any(ic.class_level_ids)
      )
  union all
  select 'staff_subject', subj.id, subj.name, 0
    from public.subjects subj
   where subj.school_id = s and subj.archived_at is null
     and ((select yes from leads) or subj.id in (select subject_id from subject_lead))
  union all
  -- A department, switched on and with someone in it on Rahat today besides
  -- the person (department_people_today()), for whoever leads all staff and
  -- for its own head.
  select 'staff_department', d.id, d.name, d.sort_order::integer
    from public.departments d
   where d.school_id = s and d.is_on
     and ((select yes from leads) or d.id in (select department_id from dept_head))
     and exists (
       select 1 from public.department_people_today(s, d.id) as p(id)
        where p.id is distinct from public.my_staff_id(s)
     )
  order by 1, 4, 3;
$$;
revoke execute on function public.notice_audiences(uuid) from public, anon;
grant execute on function public.notice_audiences(uuid) to authenticated;
comment on function public.notice_audiences(uuid) is
  'Every audience the signed-in person may write a notice to in a school, with its words and order: the parents of the whole school, a Class, a Section or a teaching group (by notices.send and its reach; a Section they only teach a group in is not theirs, #326), the parents of a running house, club or team with a child in it today (for whoever writes to the whole school, and with notices.send for the teacher in charge of it), and the staff along the 19 October 2026 lines (all staff for the admin and the Principal kind; the teachers of a Class for them and for an in-charge of that Class; the teachers of a subject for them and for its head of department or coordinator; a department, switched on with someone in it on Rahat besides them, for them and for its head). One child''s parents are checked by send_notice().';

-- ─── §3 who is in it today, and its words ───────────────────────────────────

-- As 20261216200000 made it, with the children in a house, club or team today.
create or replace function public.audience_children(
  s uuid, p_audience text, p_targets uuid[]
) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  placed as (
    select e.student_id, e.section_id, sec.class_level_id
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
    cross join today
    where e.school_id = s
      and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  )
  select student_id from placed where p_audience = 'school'
  union
  select student_id from placed where p_audience = 'classes' and class_level_id = any(p_targets)
  union
  select student_id from placed where p_audience = 'section' and section_id = any(p_targets)
  union
  select se.student_id
    from public.subject_enrollments se
    join public.students stu on stu.id = se.student_id and stu.school_id = se.school_id and stu.archived_at is null
    -- A membership with no end day runs to its year's last day, never past it (#991).
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
    cross join today
   where p_audience = 'group' and se.school_id = s and se.teaching_group_id = any(p_targets)
     and se.status = 'active'
     and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
     and today.d <= ses.ends_on
  union
  select m.student_id
    from public.student_group_members m
    join public.students stu on stu.id = m.student_id and stu.school_id = m.school_id and stu.archived_at is null
    cross join today
   where p_audience = 'student_group' and m.school_id = s and m.group_id = any(p_targets)
     and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
  union
  select stu.id from public.students stu
   where p_audience = 'child' and stu.school_id = s and stu.id = any(p_targets) and stu.archived_at is null;
$$;
revoke execute on function public.audience_children(uuid, text, uuid[]) from public, anon, authenticated, service_role;
comment on function public.audience_children(uuid, text, uuid[]) is
  'The children a notice or a meeting sent to an audience reaches today: the school, Classes or Sections of the current year, a group (a membership open today, never past its year''s last day; #991), a house, club or team (a place in it today) or named children. For the notice and meeting functions alone.';

-- As 20261122090000 made it, with a house's, a club's or a team's words: its name.
create or replace function public.notice_audience_label(s uuid, p_audience text, p_targets uuid[])
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_targets uuid[] := coalesce(p_targets, '{}');
  v_names text;
begin
  if p_audience is null or p_audience not in ('school', 'classes', 'section', 'group', 'student_group', 'child', 'staff', 'staff_classes', 'staff_subject', 'staff_department') then
    raise exception 'no such audience' using errcode = 'check_violation', hint = 'notice_audience_unknown';
  end if;

  if p_audience = 'child' then
    select stu.full_name into v_names from public.students stu
     where stu.school_id = s and stu.id = v_targets[1] and stu.archived_at is null;
    if cardinality(v_targets) <> 1 or v_names is null
       or not (v_targets[1] in (select public.children_in_scope('notices.send'))) then
      raise exception 'that child is not within your reach' using errcode = 'insufficient_privilege', hint = 'notice_out_of_reach';
    end if;
    return v_names || '''s parents';
  end if;

  if (p_audience in ('school', 'staff') and cardinality(v_targets) <> 0)
     or (p_audience in ('section', 'group', 'student_group', 'staff_subject', 'staff_department') and cardinality(v_targets) <> 1)
     or (p_audience in ('classes', 'staff_classes') and cardinality(v_targets) = 0)
     or (p_audience in ('school', 'staff')
         and not exists (select 1 from public.notice_audiences(s) a where a.audience = p_audience))
     or exists (
       select 1 from unnest(v_targets) t(id)
       where not exists (
         select 1 from public.notice_audiences(s) a where a.audience = p_audience and a.target_id = t.id
       )
     ) then
    raise exception 'that audience is not within your reach' using errcode = 'insufficient_privilege', hint = 'notice_out_of_reach';
  end if;
  select string_agg(a.label, ', ' order by a.sort_order, a.label) into v_names
    from public.notice_audiences(s) a
   where a.audience = p_audience and (a.target_id = any(v_targets) or a.target_id is null);
  return case p_audience
    when 'school' then v_names
    when 'staff' then v_names
    when 'staff_classes' then 'Teachers of ' || v_names
    when 'staff_subject' then v_names || ' teachers'
    when 'staff_department' then v_names
    else 'Parents of ' || v_names
  end;
end;
$$;
revoke execute on function public.notice_audience_label(uuid, text, uuid[]) from public, anon, authenticated, service_role;

-- As 20261202200000 made it, with a house's, a club's or a team's children among the families.
create or replace function public.notice_people(s uuid, p_audience text, p_targets uuid[], p_sender uuid)
returns table (student_id uuid, staff_id uuid, on_rahat boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, null::uuid,
         exists (
           select 1 from public.student_guardians sg
           join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
           where sg.school_id = s and sg.student_id = c.id
             and g.user_id is not null
             and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
             and not (sg.denied_at is not null and sg.denied_by = g.user_id)
             and public.family_window_open(sg.school_id, sg.student_id)
         )
    from public.audience_children(s, p_audience, coalesce(p_targets, '{}')) as c(id)
   where p_audience in ('school', 'classes', 'section', 'group', 'student_group', 'child')
  union all
  select null::uuid, p.id, true
    from public.audience_staff(s, p_audience, coalesce(p_targets, '{}')) as p(id)
   where p_audience in ('staff', 'staff_classes', 'staff_subject', 'staff_department')
     and p.id is distinct from p_sender;
$$;
revoke execute on function public.notice_people(uuid, text, uuid[], uuid) from public, anon, authenticated, service_role;

-- ─── §4 sending ─────────────────────────────────────────────────────────────

-- As 20261122090000 made it, writing the house, club or team a notice went to.
create or replace function public.send_notice(
  p_school_id uuid,
  p_request_key uuid,
  p_audience text,
  p_targets uuid[],
  p_title text,
  p_body text default '',
  p_due_on date default null,
  p_lead_days integer default null,
  p_urgent boolean default false,
  p_asks_reply boolean default false
) returns table (notice_id uuid, recipient_count integer, no_sign_in_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_staff public.staff%rowtype;
  v_existing public.notices%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_targets uuid[] := coalesce(p_targets, '{}');
  v_urgent boolean := coalesce(p_urgent, false);
  v_asks boolean := coalesce(p_asks_reply, false);
  v_label text;
  v_children uuid[];
  v_off_rahat uuid[];
  v_people uuid[];
  v_count integer;
  v_no_sign_in integer := 0;
  v_id uuid := gen_random_uuid();
begin
  -- The sender: a member of staff of this school today.
  select st.* into v_staff from public.staff st
   where st.school_id = p_school_id and st.user_id = (select auth.uid())
     and (st.left_on is null or st.left_on >= v_today)
   limit 1;
  if not found or not public.is_school_staff(p_school_id) then
    raise exception 'only the school''s staff send notices'
      using errcode = 'insufficient_privilege', hint = 'notice_not_staff';
  end if;

  -- A second press of the same Send finds the notice the first one made.
  if p_request_key is null then
    raise exception 'a notice needs the form''s key' using errcode = 'check_violation', hint = 'notice_key_taken';
  end if;
  select n.* into v_existing from public.notices n
   where n.school_id = p_school_id and n.request_key = p_request_key;
  if found then
    if v_existing.sender_user_id is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another notice' using errcode = 'check_violation', hint = 'notice_key_taken';
    end if;
    return query select v_existing.id, v_existing.recipient_count, v_existing.no_sign_in_count;
    return;
  end if;

  -- The words and the dates.
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a notice needs a title of up to 120 characters' using errcode = 'check_violation', hint = 'notice_title';
  end if;
  if char_length(v_body) > 5000 then
    raise exception 'a notice holds up to 5000 characters' using errcode = 'check_violation', hint = 'notice_body';
  end if;
  if p_due_on is not null and p_due_on < v_today then
    raise exception 'a deadline cannot be before today' using errcode = 'check_violation', hint = 'notice_due';
  end if;
  if p_lead_days is not null and (p_due_on is null or p_lead_days not between 1 and 60) then
    raise exception 'how many days it takes goes with a deadline, from 1 to 60'
      using errcode = 'check_violation', hint = 'notice_lead_days';
  end if;
  if v_asks and p_audience is distinct from 'child' then
    raise exception 'only a notice to one child''s parents asks for a reply'
      using errcode = 'check_violation', hint = 'notice_reply_only_child';
  end if;

  -- Within the sender's reach, and the words the people reached see for it.
  v_label := public.notice_audience_label(p_school_id, p_audience, v_targets);

  -- Who it reaches, read now and fixed from here on.
  select coalesce(array_agg(np.student_id) filter (where np.student_id is not null), '{}'),
         coalesce(array_agg(np.student_id) filter (where np.student_id is not null and not np.on_rahat), '{}'),
         coalesce(array_agg(np.staff_id) filter (where np.staff_id is not null), '{}')
    into v_children, v_off_rahat, v_people
    from public.notice_people(p_school_id, p_audience, v_targets, v_staff.id) np;
  v_count := cardinality(v_children) + cardinality(v_people);
  v_no_sign_in := cardinality(v_off_rahat);
  if v_count = 0 then
    raise exception 'nobody is in that audience today' using errcode = 'check_violation', hint = 'notice_no_recipients';
  end if;

  insert into public.notices (
    id, school_id, sender_staff_id, sender_user_id, sender_name, request_key,
    audience, class_level_ids, section_id, teaching_group_id, student_group_id, student_id, subject_id, department_id, audience_label,
    title, body, due_on, lead_days, sender_urgent, asks_reply,
    level, sent_on, recipient_count, no_sign_in_count
  ) values (
    v_id, p_school_id, v_staff.id, (select auth.uid()), coalesce(nullif(btrim(v_staff.full_name), ''), 'A member of staff'),
    p_request_key, p_audience,
    case when p_audience in ('classes', 'staff_classes') then v_targets end,
    case when p_audience = 'section' then v_targets[1] end,
    case when p_audience = 'group' then v_targets[1] end,
    case when p_audience = 'student_group' then v_targets[1] end,
    case when p_audience = 'child' then v_targets[1] end,
    case when p_audience = 'staff_subject' then v_targets[1] end,
    case when p_audience = 'staff_department' then v_targets[1] end,
    v_label, v_title, v_body, p_due_on, p_lead_days, v_urgent, v_asks,
    -- The sender's own choices until JEV decides (lib/notices/level.ts,
    -- levelFromSender): Urgent; a deadline or a reply asked for; information.
    case when v_urgent then 'urgent' when p_due_on is not null or v_asks then 'waiting' else 'information' end,
    v_today, v_count, v_no_sign_in
  );

  insert into public.notice_recipients (notice_id, school_id, student_id, on_rahat)
  select v_id, p_school_id, c.id, not (c.id = any(v_off_rahat)) from unnest(v_children) c(id);
  insert into public.notice_recipients (notice_id, school_id, staff_id, on_rahat)
  select v_id, p_school_id, p.id, true from unnest(v_people) p(id);

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_staff.id, 'notice', v_id, 'notice.sent',
          jsonb_build_object('audience', p_audience, 'recipients', v_count, 'no_sign_in', v_no_sign_in));

  return query select v_id, v_count, v_no_sign_in;
end;
$$;
revoke execute on function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean) from public, anon;
grant execute on function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean) to authenticated;
comment on function public.send_notice(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean) is
  'Sends a notice as the signed-in member of staff: checks the audience is within their reach (notice_audiences, or children_in_scope for one child), reads who is in it today (audience_children, audience_staff; the sender is never their own recipient), sets how urgent it is by the sender''s own choices, and records it, with the house, club, team or department it went to when it went to one. The same request key sends once. Returns the notice, how many it reached, and how many of those children have no parent on Rahat yet.';

-- As 20261122090000 made it, a notice to a house, club or team carrying what
-- any notice to families may.
create or replace function public.send_notice_carrying(
  p_school_id uuid,
  p_request_key uuid,
  p_audience text,
  p_targets uuid[],
  p_title text,
  p_body text default '',
  p_due_on date default null,
  p_lead_days integer default null,
  p_urgent boolean default false,
  p_asks_reply boolean default false,
  p_issue_id uuid default null,
  p_families_sign smallint default null,
  p_template_id uuid default null,
  p_asks_file text default null
) returns table (notice_id uuid, recipient_count integer, no_sign_in_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_to_families boolean := p_audience in ('school', 'classes', 'section', 'group', 'student_group', 'child');
  v_issue public.issued_documents%rowtype;
  v_template public.workspace_documents%rowtype;
  v_body jsonb;
  v_ask text := nullif(btrim(coalesce(p_asks_file, '')), '');
  v_sent record;
  v_existed boolean;
  v_doc uuid;
  t record;
begin
  if p_issue_id is null and p_template_id is null and v_ask is null then
    raise exception 'a notice carrying nothing is sent with send_notice'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if p_template_id is not null and (p_issue_id is not null or v_ask is not null) then
    raise exception 'a template goes to staff; a document to sign or a file to upload goes to families'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if p_issue_id is not null then
    select i.* into v_issue from public.issued_documents i where i.id = p_issue_id;
    if v_issue.id is null or v_issue.school_id <> p_school_id or v_issue.pdf_file_id is null
       or not public.issued_document_readable(v_issue.id)
       or exists (select 1 from public.issued_documents n where n.replaces_id = v_issue.id and n.pdf_file_id is not null)
       or not v_to_families
       or (v_issue.student_id is not null and (p_audience <> 'child' or coalesce(p_targets, '{}') <> array[v_issue.student_id])) then
      raise exception 'a notice to families carries a valid issued document you may read: the school''s, or the one child''s it is for'
        using errcode = 'check_violation', hint = 'notice_attachment';
    end if;
  end if;
  if p_families_sign is not null and (p_families_sign not in (1, 2) or p_issue_id is null or p_due_on is null) then
    raise exception 'families sign an issued document, once or twice, by a deadline'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if v_ask is not null and (not v_to_families or p_due_on is null or char_length(v_ask) > 120) then
    raise exception 'families are asked for a file of up to 120 characters'' description, by a deadline'
      using errcode = 'check_violation', hint = 'notice_attachment';
  end if;
  if p_template_id is not null then
    select d.* into v_template from public.workspace_documents d where d.id = p_template_id;
    if v_template.id is null or v_template.school_id <> p_school_id or v_template.kind <> 'document'
       or v_template.deleted_at is not null or public.document_access(v_template.id) is null
       or p_audience not in ('staff', 'staff_classes', 'staff_subject', 'staff_department') then
      raise exception 'a notice to staff carries a Rahat document you may open as its template'
        using errcode = 'check_violation', hint = 'notice_attachment';
    end if;
    select v.body into v_body from public.document_versions v
     where v.document_id = v_template.id and v.version_no = v_template.version_no;
  end if;

  v_existed := exists (select 1 from public.notices n where n.school_id = p_school_id and n.request_key = p_request_key);
  select s.* into v_sent from public.send_notice(
    p_school_id, p_request_key, p_audience, p_targets, p_title, p_body, p_due_on, p_lead_days, p_urgent, p_asks_reply
  ) s;

  -- A second press of the same Send finds the notice, and what it carries,
  -- as the first press made them. A notice already sent carrying nothing
  -- never gains anything: its audience was not checked against what it
  -- would carry, so a child's document could reach every family.
  if v_existed then
    if not exists (select 1 from public.notice_attachments a where a.notice_id = v_sent.notice_id) then
      raise exception 'that key belongs to a notice sent carrying nothing'
        using errcode = 'check_violation', hint = 'notice_key_taken';
    end if;
    return query select v_sent.notice_id, v_sent.recipient_count, v_sent.no_sign_in_count;
    return;
  end if;
  insert into public.notice_attachments (notice_id, school_id, issue_id, families_sign, template_document_id, template_title, asks_file)
  values (v_sent.notice_id, p_school_id, p_issue_id, p_families_sign, v_template.id, v_template.title, v_ask);

  -- Each member of staff it reached gets their own copy of the template.
  if p_template_id is not null then
    for t in
      select r.staff_id, st.user_id
        from public.notice_recipients r
        join public.staff st on st.id = r.staff_id and st.school_id = r.school_id
       where r.notice_id = v_sent.notice_id and st.user_id is not null
    loop
      insert into public.workspace_documents (school_id, owner_id, kind, title)
      values (p_school_id, t.user_id, 'document', v_template.title)
      returning id into v_doc;
      perform public.save_document_version_unchecked(v_doc, p_school_id,
        coalesce(v_body, '{"type": "doc", "content": []}'::jsonb), null, (select auth.uid()));
      insert into public.notice_copies (notice_id, school_id, staff_id, document_id)
      values (v_sent.notice_id, p_school_id, t.staff_id, v_doc);
    end loop;
  end if;
  return query select v_sent.notice_id, v_sent.recipient_count, v_sent.no_sign_in_count;
end;
$$;
revoke execute on function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text) from public, anon;
grant execute on function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text) to authenticated;

-- ─── §5 the families still to do it ─────────────────────────────────────────

-- As 20261111010000 made it, for a notice to a house, club or team too.
create or replace function public.notice_waiting_families(p_notice_id uuid)
returns table (student_id uuid, full_name text, section_id uuid, section_label text, on_rahat boolean)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  notice as (
    select n.id, n.school_id,
           (n.id in (select public.notices_i_sent())
            or n.id in (select public.notices_i_hold())
            or n.school_id in (select public.schools_i_admin())
            or n.school_id in (select public.schools_i_principal())) as sees_all
      from public.notices n
     where n.id = p_notice_id
       and n.audience in ('school', 'classes', 'section', 'group', 'student_group', 'child')
       and n.due_on is not null and n.level <> 'information' and n.withdrawn_at is null
       and public.is_school_staff(n.school_id)
  ),
  waiting as (
    select stu.id as student_id, stu.full_name, stu.school_id, notice.sees_all,
           (select e.section_id
              from public.enrollments e
              join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
              cross join today
             where e.school_id = stu.school_id and e.student_id = stu.id
               and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
             limit 1) as section_id
      from notice
      join public.notice_recipients r on r.notice_id = notice.id and r.school_id = notice.school_id
      join public.students stu on stu.id = r.student_id and stu.school_id = r.school_id and stu.archived_at is null
     where r.done_at is null
  )
  select w.student_id, w.full_name, w.section_id,
         public.section_label(cl.name, cl.short_name, sec.name),
         public.request_family_on_rahat(w.school_id, w.student_id)
    from waiting w
    left join public.sections sec on sec.id = w.section_id and sec.school_id = w.school_id
    left join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
   where w.sees_all
      or w.section_id in (
        select mr.section_id from public.my_responsibilities() mr
         where mr.school_id = w.school_id and mr.code = 'class_teacher'
      )
   order by cl.sort_order nulls last, sec.name nulls last, w.full_name, w.student_id;
$$;
revoke execute on function public.notice_waiting_families(uuid) from public, anon;
grant execute on function public.notice_waiting_families(uuid) to authenticated;

-- ─── §6 who holds it once its sender has left ───────────────────────────────

-- As 20261201150000 made it, with whoever is in charge of the house, club or
-- team on that day.
create or replace function public.notice_next_holders(p_notice uuid, p_on date) returns uuid[]
language sql stable security definer set search_path = '' as $$
  with n as (
    select nt.id, nt.school_id, nt.audience, nt.section_id, nt.teaching_group_id, nt.student_group_id, nt.department_id, nt.student_id,
           coalesce(nt.sender_staff_id, (select st.id from public.staff st
                                          where st.school_id = nt.school_id and st.user_id = nt.sender_user_id)) as sender
      from public.notices nt
     where nt.id = p_notice
  ), holders as (
    select ct.staff_id
      from n
      join public.responsibility_assignments ct on ct.school_id = n.school_id and ct.code = 'class_teacher'
       and ct.valid_from <= p_on and (ct.valid_to is null or ct.valid_to >= p_on)
     where (n.audience = 'section' and ct.section_id = n.section_id)
        or (n.audience = 'child' and ct.section_id in (
              select e.section_id from public.enrollments e
               where e.school_id = n.school_id and e.student_id = n.student_id
                 and e.valid_from <= p_on and (e.valid_to is null or e.valid_to >= p_on)))
    union
    select l.staff_id
      from n
      join public.lessons l on l.school_id = n.school_id and l.teaching_group_id = n.teaching_group_id
       and l.valid_from <= p_on and (l.valid_to is null or l.valid_to >= p_on)
     where n.audience = 'group'
    union
    select ra.staff_id
      from n
      join public.responsibility_assignments ra on ra.school_id = n.school_id and ra.student_group_id = n.student_group_id
       and ra.valid_from <= p_on and (ra.valid_to is null or ra.valid_to >= p_on)
     where n.audience = 'student_group'
    union
    select m.staff_id
      from n
      join public.department_members m on m.school_id = n.school_id and m.department_id = n.department_id and m.is_head
       and m.head_from <= p_on
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= p_on
     where n.audience = 'staff_department'
  )
  select coalesce(array_agg(distinct h.staff_id order by h.staff_id), '{}'::uuid[])
    from holders h
    join n on true
    join public.staff st on st.id = h.staff_id and st.school_id = n.school_id
   where h.staff_id is distinct from n.sender and (st.left_on is null or st.left_on >= p_on);
$$;
revoke execute on function public.notice_next_holders(uuid, date) from public, anon, authenticated, service_role;
comment on function public.notice_next_holders(uuid, date) is
  'Who besides the admin holds a notice on a day: the Class teacher that day of the Section it was sent to (or of the child''s Section), whoever teaches its teaching group that day, whoever is in charge that day of its house, club or team, or its department''s head that day; never its sender, nor anyone whose last day has passed by then (L7a, #1109; L7b). Called only by notice_held_by_me() and staff_leaving_stands().';

-- ─── §7 which one it went to may be emptied, never changed ──────────────────

-- As 20261223050000 made it, with student_group_id among the references that
-- may go empty when what they name is removed.
create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_group_id', 'student_id', 'subject_id', 'department_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
  v_later text[] := array['withdrawn_at', 'withdrawn_by_user_id', 'withdrawn_by_name', 'reminded_at',
                          'closed_at', 'closed_by_user_id', 'closed_by_name'];
begin
  if (to_jsonb(new) - v_refs - v_level - v_later) is distinct from (to_jsonb(old) - v_refs - v_level - v_later)
     or exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
     ) then
    raise exception 'a notice is kept as it was sent (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  if old.withdrawn_at is not null and (new.withdrawn_at is distinct from old.withdrawn_at
       or new.withdrawn_by_user_id is distinct from old.withdrawn_by_user_id or new.withdrawn_by_name is distinct from old.withdrawn_by_name) then
    raise exception 'a withdrawn notice stays withdrawn (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if old.closed_at is not null and (new.closed_at is distinct from old.closed_at
       or new.closed_by_user_id is distinct from old.closed_by_user_id or new.closed_by_name is distinct from old.closed_by_name) then
    raise exception 'a closed notice stays closed (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  if old.reminded_at is not null and new.reminded_at is distinct from old.reminded_at then
    raise exception 'a notice is reminded once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_reminded';
  end if;
  if old.closed_at is not null and new.reminded_at is distinct from old.reminded_at then
    raise exception 'a closed notice is reminded no more (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  if (to_jsonb(new) - v_refs - v_later) is distinct from (to_jsonb(old) - v_refs - v_later)
     and (old.level_by <> 'sender' or new.level_by <> 'jev') then
    raise exception 'a notice''s level is decided once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_level_settled';
  end if;
  return new;
end;
$$;
revoke execute on function public.notices_guard() from public, anon, authenticated, service_role;

-- ─── §8 closed once its day has passed ──────────────────────────────────────

-- As 20261223050000 made them, for a notice to a house, club or team too: it
-- asks families for something by a day as one to a Section does, so once that
-- day has passed its sender may close it.
create or replace function public.notice_may_close(p_notice uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select n.audience in ('school', 'classes', 'section', 'group', 'student_group', 'child')
       and n.due_on is not null and n.level <> 'information'
       and n.due_on < (now() at time zone 'Asia/Kolkata')::date
       and n.withdrawn_at is null and n.closed_at is null
       and public.notice_closer_is_me(n.id)
      from public.notices n
     where n.id = p_notice
  ), false);
$$;
revoke execute on function public.notice_may_close(uuid) from public, anon;
grant execute on function public.notice_may_close(uuid) to authenticated;

create or replace function public.close_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_waiting integer;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and public.notice_closer_is_me(n.id)
   for update;
  if not found then
    raise exception 'only its sender closes a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if v_notice.closed_at is not null then
    raise exception 'that notice is already closed' using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  if v_notice.audience not in ('school', 'classes', 'section', 'group', 'student_group', 'child')
     or v_notice.due_on is null or v_notice.level = 'information' then
    raise exception 'only a notice asking families for something by a day is closed' using errcode = 'check_violation', hint = 'notice_no_deadline';
  end if;
  if v_notice.due_on >= (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'a notice is closed once its deadline has passed' using errcode = 'check_violation', hint = 'notice_not_overdue';
  end if;
  select count(*)::integer into v_waiting
    from public.notice_recipients r
   where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null;
  update public.notices
     set closed_at = now(),
         closed_by_user_id = (select auth.uid()),
         closed_by_name = (select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
                             from public.staff st where st.id = public.my_staff_id(v_notice.school_id))
   where id = p_notice_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', p_notice_id, 'notice.closed',
          jsonb_build_object('waiting', v_waiting));
end;
$$;
revoke execute on function public.close_notice(uuid) from public, anon;
grant execute on function public.close_notice(uuid) to authenticated;

-- ─── §9 a captain ends with the place, and a last day waits for no closing ──

-- As 20261223080000 made it, ending the captains with their places.
create or replace function public.student_groups_closed_ends() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.student_group_members where group_id = new.id and valid_from >= new.closed_on;
  update public.student_group_members set valid_to = new.closed_on - 1
   where group_id = new.id and coalesce(valid_to, 'infinity'::date) >= new.closed_on;
  -- Its captains end with their places, those taken out this morning too, so
  -- one opened again the same day starts with no captain.
  delete from public.student_group_posts p using public.student_group_members m
   where m.id = p.member_id and m.group_id = new.id and m.valid_to = new.closed_on - 1
     and p.valid_from >= new.closed_on;
  update public.student_group_posts p set valid_to = new.closed_on - 1
    from public.student_group_members m
   where m.id = p.member_id and m.group_id = new.id and m.valid_to = new.closed_on - 1
     and coalesce(p.valid_to, 'infinity'::date) >= new.closed_on;
  delete from public.responsibility_assignments where student_group_id = new.id and valid_from >= new.closed_on;
  update public.responsibility_assignments set valid_to = new.closed_on - 1
   where student_group_id = new.id and coalesce(valid_to, 'infinity'::date) >= new.closed_on;
  return null;
end;
$$;
revoke execute on function public.student_groups_closed_ends() from public, anon, authenticated, service_role;

-- As 20261223080000 made it, ending the child's posts with the places.
create or replace function public.student_admissions_left_ends_student_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- An admission entered in error never was, nor were its places.
  delete from public.student_group_members
   where student_id = new.student_id and school_id = new.school_id
     and (new.entered_in_error_at is not null or valid_from > new.left_on);
  update public.student_group_members set valid_to = new.left_on
   where student_id = new.student_id and school_id = new.school_id
     and coalesce(valid_to, 'infinity'::date) > new.left_on;
  -- A captain's post ends with the place, one given since that day too: not
  -- the child's any more if admitted again.
  delete from public.student_group_posts p using public.student_group_members m
   where m.id = p.member_id and m.student_id = new.student_id and m.school_id = new.school_id
     and p.valid_from > new.left_on;
  update public.student_group_posts p set valid_to = new.left_on
    from public.student_group_members m
   where m.id = p.member_id and m.student_id = new.student_id and m.school_id = new.school_id
     and coalesce(p.valid_to, 'infinity'::date) > new.left_on;
  return null;
end;
$$;
revoke execute on function public.student_admissions_left_ends_student_groups() from public, anon, authenticated, service_role;

-- As 20261223080000 made it, giving a post back only within one stay at the
-- school: one given once the last day was recorded has no last day of its own.
create or replace function public.change_student_group_children(p_school uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_admin boolean := coalesce(public.is_admin(p_school), false);
  v_by uuid := public.my_staff_id(p_school);
  v_groups uuid[];
  v_c record;
  v_h record;
  v_a record;
  v_member uuid;
  v_here boolean;
  v_new boolean;
  v_joined jsonb := '[]';
  v_left jsonb := '[]';
begin
  if v_by is null then
    raise exception 'only the admin or the teacher in charge changes who is in a house, club or team'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) not between 1 and 500 then
    raise exception 'one save takes from 1 to 500 changes'
      using errcode = 'check_violation', hint = 'student_group_changes_bad';
  end if;
  -- Each child once in each group, and joining one house at most.
  if exists (
       select 1 from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
        where x."group" is null or x.student is null or x.joins is null
     )
     or exists (
       select 1 from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
        group by x."group", x.student having count(*) > 1
     ) then
    raise exception 'each change names a group, a child and whether the child joins or leaves, once'
      using errcode = 'check_violation', hint = 'student_group_changes_bad';
  end if;

  -- The groups are locked in one order, so a group closing at this moment
  -- waits, or is seen closed.
  select array_agg(g.id) into v_groups
    from (
      select sg.id from public.student_groups sg
       where sg.school_id = p_school
         and sg.id in (select x."group" from jsonb_to_recordset(p_changes) as x("group" uuid))
       order by sg.id
       for no key update
    ) g;
  if exists (
    select 1 from jsonb_to_recordset(p_changes) as x("group" uuid)
     where not (x."group" = any(coalesce(v_groups, '{}')))
  ) then
    raise exception 'that house, club or team is not there'
      using errcode = 'check_violation', hint = 'student_group_gone';
  end if;
  -- Which house a child is in is the admin's alone.
  if not v_admin and exists (
    select 1 from public.student_groups sg
     where sg.id = any(v_groups)
       and (sg.kind = 'house' or sg.id not in (select public.student_groups_i_lead()))
  ) then
    raise exception 'only the admin or the teacher in charge changes who is in a house, club or team'
      using errcode = 'insufficient_privilege', hint = 'student_group_not_yours';
  end if;
  if exists (select 1 from public.student_groups sg where sg.id = any(v_groups) and sg.closed_on is not null) then
    raise exception 'that house, club or team is closed'
      using errcode = 'check_violation', hint = 'student_group_closed';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
      join public.student_groups sg on sg.id = x."group" and sg.kind = 'house'
     where x.joins
     group by x.student having count(*) > 1
  ) then
    raise exception 'a child is in one house at a time'
      using errcode = 'check_violation', hint = 'student_one_house';
  end if;
  perform 1 from public.students stu
   where stu.school_id = p_school
     and stu.id in (select x.student from jsonb_to_recordset(p_changes) as x(student uuid))
   order by stu.id
     for no key update;

  -- Those who leave, first.
  for v_c in
    select distinct m.group_id, m.student_id
      from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
      join public.student_group_members m on m.group_id = x."group" and m.student_id = x.student
     where not x.joins and coalesce(m.valid_to, 'infinity'::date) >= v_today
     order by m.student_id, m.group_id
  loop
    perform public.end_student_group_places(v_c.group_id, v_c.student_id);
    v_left := v_left || jsonb_build_object('group', v_c.group_id, 'student', v_c.student_id);
  end loop;

  for v_c in
    select x."group" as group_id, x.student as student_id, sg.kind
      from jsonb_to_recordset(p_changes) as x("group" uuid, student uuid, joins boolean)
      join public.student_groups sg on sg.id = x."group"
     where x.joins
     order by x.student, x."group"
  loop
    -- Joining a house is leaving the one the child was in.
    if v_c.kind = 'house' then
      for v_h in
        select distinct m.group_id
          from public.student_group_members m
          join public.student_groups sg on sg.id = m.group_id and sg.kind = 'house'
         where m.student_id = v_c.student_id and m.group_id <> v_c.group_id
           and coalesce(m.valid_to, 'infinity'::date) >= v_today
         order by m.group_id
      loop
        perform public.end_student_group_places(v_h.group_id, v_c.student_id);
        v_left := v_left || jsonb_build_object('group', v_h.group_id, 'student', v_c.student_id);
      end loop;
    end if;
    -- A place for each stay at the school not over yet, from today or from
    -- its first day: a child whose last day is recorded and who is already
    -- admitted again from a later day has two. The guard ends a place with
    -- its stay.
    v_here := false;
    v_new := false;
    for v_a in
      select greatest(v_today, a.admitted_on) as first_day, a.admitted_on, coalesce(a.left_on, 'infinity'::date) as last_day
        from public.student_admissions a
        join public.students stu on stu.id = a.student_id and stu.school_id = a.school_id and stu.archived_at is null
       where a.student_id = v_c.student_id and a.school_id = p_school and a.entered_in_error_at is null
         and coalesce(a.left_on, 'infinity'::date) >= v_today
       order by a.admitted_on
    loop
      v_here := true;
      continue when exists (
        select 1 from public.student_group_members m
         where m.group_id = v_c.group_id and m.student_id = v_c.student_id
           and m.valid_from <= v_a.last_day and coalesce(m.valid_to, 'infinity'::date) >= v_a.first_day
      );
      insert into public.student_group_members (school_id, group_id, student_id, valid_from)
      values (p_school, v_c.group_id, v_c.student_id, v_a.first_day)
      returning id into v_member;
      v_new := true;
      -- Taken out and put back the same day, a captain is still the captain:
      -- not one whose last day was yesterday and who is admitted again today,
      -- unless named today.
      insert into public.student_group_posts (school_id, member_id, post, valid_from)
      select p_school, v_member, p.post, v_a.first_day
        from public.student_group_members m
        join public.student_group_posts p on p.member_id = m.id and coalesce(p.valid_to, 'infinity'::date) >= v_today
       where m.group_id = v_c.group_id and m.student_id = v_c.student_id
         and v_a.first_day = v_today and m.valid_to = v_today - 1
         and (v_a.admitted_on < v_today or p.valid_from >= v_today);
    end loop;
    if not v_here then
      raise exception 'this child is not at the school (child %)', v_c.student_id
        using errcode = 'check_violation', hint = 'student_group_child_gone';
    end if;
    if v_new then
      v_joined := v_joined || jsonb_build_object('group', v_c.group_id, 'student', v_c.student_id);
    end if;
  end loop;

  -- One line in the ledger for each group that changed.
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select p_school, v_by, 'student_group', x.group_id, 'student_group.children_changed',
         jsonb_build_object(
           'joined', coalesce(jsonb_agg(x.student_id) filter (where x.joined), '[]'),
           'left', coalesce(jsonb_agg(x.student_id) filter (where not x.joined), '[]'))
    from (
      select (j ->> 'group')::uuid as group_id, j ->> 'student' as student_id, true as joined from jsonb_array_elements(v_joined) j
      union all
      select (l ->> 'group')::uuid, l ->> 'student', false from jsonb_array_elements(v_left) l
    ) x
   group by x.group_id;
  return jsonb_build_object('joined', jsonb_array_length(v_joined), 'left', jsonb_array_length(v_left));
end;
$$;
revoke execute on function public.change_student_group_children(uuid, jsonb) from public, anon, service_role;
grant execute on function public.change_student_group_children(uuid, jsonb) to authenticated;

-- As 20261223080000 made it, locking the group only when a charge is given or
-- made longer.
create or replace function public.responsibility_assignments_student_group_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_closed_on date;
begin
  if tg_op = 'UPDATE' and new.student_group_id is distinct from old.student_group_id then
    raise exception 'a responsibility keeps its house, club or team (assignment %)', old.id
      using errcode = 'check_violation', hint = 'responsibility_moves';
  end if;
  if new.student_group_id is null then
    return new;
  end if;
  -- Ending one is always allowed and leaves the group alone. A teacher's last
  -- day ends hers while a closing holds the group and waits for her row: to
  -- lock the group here would leave each waiting for the other.
  if tg_op = 'UPDATE' and new.code = old.code and new.school_id = old.school_id
     and coalesce(new.valid_to, 'infinity'::date) <= coalesce(old.valid_to, 'infinity'::date) then
    return new;
  end if;
  -- The group is locked, so closing it and naming its teacher at the same
  -- moment cannot miss each other. One of another school finds nothing here
  -- and is refused by the foreign key.
  select sg.kind, sg.closed_on into v_kind, v_closed_on
    from public.student_groups sg
   where sg.id = new.student_group_id and sg.school_id = new.school_id
     for no key update;
  if found and new.code <> (case v_kind when 'house' then 'house_master' else 'club_in_charge' end) then
    raise exception 'a house has a House master or mistress, a club or a team its in-charge (assignment %)', new.id
      using errcode = 'check_violation', hint = 'responsibility_group_wrong';
  end if;
  -- Only while it runs. One a person's last day ended stays ended when that day
  -- is taken back after the group has closed (staff_left_back() and
  -- leaving_put_back() take this refusal as "taken").
  if v_closed_on is not null
     and (tg_op = 'INSERT' or coalesce(new.valid_to, 'infinity'::date) > coalesce(old.valid_to, 'infinity'::date)) then
    raise exception 'that house, club or team is closed (group %)', new.student_group_id
      using errcode = 'check_violation', hint = 'student_group_closed';
  end if;
  return new;
end;
$$;
revoke execute on function public.responsibility_assignments_student_group_guard() from public, anon, authenticated, service_role;
