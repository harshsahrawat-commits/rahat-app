-- D7 of the departments' groundwork (docs/groundwork-plan.md, section 2,
-- "Notices"; Change 4): a staff notice can go to a department.
--
-- WHY. The principal wants everyone in Finance to know that salary slips
-- move to the new format from December. Today a staff notice goes to all
-- staff, the teachers of some Classes or the teachers of a subject, so the
-- notice reaches the whole staff room or has to be sent person by person.
-- Departments exist since D1 (20261120220000) and take work since D3
-- (20261121180000); this lets a notice reach one of them, beside today's
-- groups.
--
-- WHAT IT DOES.
--   §1 notices.audience may be 'staff_department', and notices.department_id
--      keeps which department (null for every other audience). The words the
--      people reached see stay in audience_label: the department's name on
--      the day.
--   §2 notice_audiences() offers a department that is switched on and has
--      someone in it on Rahat today besides the person, to whoever leads all
--      staff (the admin, the Principal kind) and to the department's own
--      head. Meetings are unchanged: meeting_audiences() keeps only the
--      families' audiences of this list.
--   §3 audience_staff() reads a department as everyone in it today
--      (department_people_today()); notice_audience_label() names it;
--      notice_people() counts its people as staff.
--   §4 send_notice() writes the department; send_notice_carrying() lets a
--      Rahat document go to it as a template, as to any staff group.
--   §5 remind_notice() reminds a department's notice as any staff notice.
--   §6 notices_guard() lets department_id be emptied, as the other
--      references are, so a department can still be removed one day
--      (the foreign key empties it) while a notice keeps its words.
--
-- WHAT IT DOES NOT CHANGE. No row, and no other function. A notice to a
-- department reaches only the people it names on the day it is sent, as
-- every notice does; the department's inbox (D3) is untouched.
--
-- The way back is supabase/reverse/20261122090000_notice_to_a_department.sql.

-- ─── §1 the audience, and the department a notice went to ──────────────────

alter table public.notices drop constraint notices_audience_check;
alter table public.notices add constraint notices_audience_check check (
  audience in ('school', 'classes', 'section', 'group', 'child', 'staff', 'staff_classes', 'staff_subject', 'staff_department')
);
alter table public.notices add column department_id uuid;
alter table public.notices
  add constraint notices_department_fkey foreign key (department_id, school_id)
    references public.departments (id, school_id) on delete set null (department_id);
create index notices_department_idx on public.notices (department_id, school_id);
comment on column public.notices.department_id is
  'For a notice to a department (audience staff_department): the department, as send_notice() wrote it. Its words stay in audience_label as they were on the day.';

-- ─── §2 who may write to a department ───────────────────────────────────────

-- As 20261029180000 made it, with a department for whoever leads all staff
-- and for the department's own head.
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
  'Every audience the signed-in person may write a notice to in a school, with its words and order: the parents of the whole school, a Class, a Section or a teaching group (by notices.send and its reach; a Section they only teach a group in is not theirs, #326), and the staff along the 19 October 2026 lines (all staff for the admin and the Principal kind; the teachers of a Class for them and for an in-charge of that Class; the teachers of a subject for them and for its head of department or coordinator; a department, switched on with someone in it on Rahat besides them, for them and for its head). One child''s parents are checked by send_notice().';

-- ─── §3 who is in a department's audience today ─────────────────────────────

-- As 20261029180000 made it, with everyone in the department today
-- (department_people_today(): a place that covers today, with a sign-in,
-- joined and not yet left).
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
    cross join today
    where ta.school_id = s
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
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

-- As 20261029180000 made it, with a department's words: its name.
create or replace function public.notice_audience_label(s uuid, p_audience text, p_targets uuid[])
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_targets uuid[] := coalesce(p_targets, '{}');
  v_names text;
begin
  if p_audience is null or p_audience not in ('school', 'classes', 'section', 'group', 'child', 'staff', 'staff_classes', 'staff_subject', 'staff_department') then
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
     or (p_audience in ('section', 'group', 'staff_subject', 'staff_department') and cardinality(v_targets) <> 1)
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

-- As 20261029180000 made it, with a department's people among the staff.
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
         )
    from public.audience_children(s, p_audience, coalesce(p_targets, '{}')) as c(id)
   where p_audience in ('school', 'classes', 'section', 'group', 'child')
  union all
  select null::uuid, p.id, true
    from public.audience_staff(s, p_audience, coalesce(p_targets, '{}')) as p(id)
   where p_audience in ('staff', 'staff_classes', 'staff_subject', 'staff_department')
     and p.id is distinct from p_sender;
$$;
revoke execute on function public.notice_people(uuid, text, uuid[], uuid) from public, anon, authenticated, service_role;

-- ─── §4 sending ─────────────────────────────────────────────────────────────

-- As 20261029180000 made it, writing the department a notice went to.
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
    audience, class_level_ids, section_id, teaching_group_id, student_id, subject_id, department_id, audience_label,
    title, body, due_on, lead_days, sender_urgent, asks_reply,
    level, sent_on, recipient_count, no_sign_in_count
  ) values (
    v_id, p_school_id, v_staff.id, (select auth.uid()), coalesce(nullif(btrim(v_staff.full_name), ''), 'A member of staff'),
    p_request_key, p_audience,
    case when p_audience in ('classes', 'staff_classes') then v_targets end,
    case when p_audience = 'section' then v_targets[1] end,
    case when p_audience = 'group' then v_targets[1] end,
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
  'Sends a notice as the signed-in member of staff: checks the audience is within their reach (notice_audiences, or children_in_scope for one child), reads who is in it today (audience_children, audience_staff; the sender is never their own recipient), sets how urgent it is by the sender''s own choices, and records it, with the department it went to when it went to one. The same request key sends once. Returns the notice, how many it reached, and how many of those children have no parent on Rahat yet.';

-- As 20261111060000 made it, with a template going to a department as to any
-- staff group.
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
  v_to_families boolean := p_audience in ('school', 'classes', 'section', 'group', 'child');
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
comment on function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text) is
  'Sends a notice as send_notice() does, in the same transaction, carrying either, to families, a valid issued document the sender may read (the school''s, or the one child''s the notice is for), which each family signs once or twice by the deadline when families_sign is set, a file families are asked to upload by the deadline, or both; or, to staff, a Rahat document the sender may open, as a template copied into the Workspace of each member of staff it reached. The same request key sends once, and never adds anything to a notice it already sent carrying nothing.';

-- ─── §5 the reminder ────────────────────────────────────────────────────────

-- As 20261111010000 made it, with a department among the staff a reminder
-- reaches.
create or replace function public.remind_notice(p_notice_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_left integer;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and n.id in (select public.notices_i_sent())
   for update;
  if not found then
    raise exception 'only its sender reminds about a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if v_notice.due_on is null or v_notice.level = 'information' then
    raise exception 'that notice asks for nothing by a day' using errcode = 'check_violation', hint = 'notice_no_deadline';
  end if;
  if v_notice.reminded_at is not null then
    raise exception 'that notice was already reminded' using errcode = 'check_violation', hint = 'notice_reminded';
  end if;
  select count(*)::integer into v_left
    from public.notice_recipients r
   where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null;
  if v_left = 0 then
    raise exception 'everyone has done it' using errcode = 'check_violation', hint = 'notice_all_done';
  end if;
  if v_notice.audience not in ('staff', 'staff_classes', 'staff_subject', 'staff_department') then
    -- A family with no parent on Rahat today would never see the reminder.
    select count(*)::integer into v_left
      from public.notice_recipients r
     where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null
       and r.student_id is not null and public.request_family_on_rahat(r.school_id, r.student_id);
    if v_left = 0 then
      raise exception 'no family left to do it has a parent on Rahat' using errcode = 'check_violation', hint = 'notice_none_on_rahat';
    end if;
  end if;
  update public.notices set reminded_at = now() where id = v_notice.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', v_notice.id, 'notice.reminded',
          jsonb_build_object('reminded', v_left));
  return v_left;
end;
$$;
revoke execute on function public.remind_notice(uuid) from public, anon;
grant execute on function public.remind_notice(uuid) to authenticated;
comment on function public.remind_notice(uuid) is
  'The sender, still staff of the school, reminds once a notice with a deadline that still stands: to staff, everyone not done (how many, never who); to parents, the families not done that have a parent on Rahat today. Returns how many it reminded.';

-- ─── §6 a notice's department may be emptied, never changed ────────────────

-- As 20261110190000 made it, with department_id among the references that
-- may go empty when what they name is removed (the foreign key's set null),
-- as subject_id does.
create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id', 'department_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
  v_later text[] := array['withdrawn_at', 'reminded_at'];
begin
  if (to_jsonb(new) - v_refs - v_level - v_later) is distinct from (to_jsonb(old) - v_refs - v_level - v_later)
     or exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
     ) then
    raise exception 'a notice is kept as it was sent (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'a withdrawn notice stays withdrawn (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if old.reminded_at is not null and new.reminded_at is distinct from old.reminded_at then
    raise exception 'a notice is reminded once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_reminded';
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
