-- A family's deadline item: its sender sees which families have not done it
-- and may remind them once, and the Class teacher sees which of their
-- Section's families have not (requests, R10, its last part;
-- docs/communication-plan.md, decisions 11 and 19).
--
-- WHY THIS EXISTS. Decision 11 (25 October 2026): a deadline item, such as a
-- trip consent, "stays at the top of 'Waiting for you' ... after the deadline
-- it shows 'Overdue' until done or closed by the sender, who sees who is
-- waiting and may nudge once". Decision 19 (3 and 9 November 2026): "For
-- families' deadline items, such as a trip consent, the Class teacher sees
-- which families have not answered, because the Class teacher follows up
-- with each." Until now a notice to parents showed its sender counts only
-- ("30 of 34 done"), remind_notice() refused it (migration 20261110190000,
-- notice_not_to_staff), and a Class teacher who did not send the notice read
-- nothing of it: notice_recipients is read only by the sender, the principal
-- and the admin (20261103230000). The names are for families only: an
-- instruction to staff keeps counts, never names (decision 19).
--
-- WHAT IT DOES.
--   - remind_notice() also reminds a notice to parents: its sender, once, on
--     a notice with a deadline that still stands and asks something of the
--     family. It reminds the families not yet done that have a parent on
--     Rahat today (request_family_on_rahat() of 20261110150000, the same
--     test as on_rahat at sending; a family with none would never see it),
--     returns how many, and refuses with notice_none_on_rahat when every
--     family left has none.
--     A notice to staff is reminded as before.
--   - parent_notices() also returns reminded_at, so a reminded notice comes
--     back into the family's "Waiting for you" and bell. Its other columns
--     are unchanged; a function's columns cannot be added in place, so it is
--     dropped and made again, with its grants, in this one transaction.
--   - notice_waiting_families(): the families a notice to parents with a
--     deadline is still waiting on, each child by name with their Section
--     today and whether the family has a parent on Rahat. Its sender, the
--     principal and the admin read every one; a Class teacher reads the
--     children placed today in the Section they are Class teacher of; anyone
--     else reads nothing.
--   - class_family_notices(): for a Class teacher, the notices of this
--     session with a deadline that reached their Section's families today,
--     whoever sent them, with the notice's words and how many of those
--     families have done it. Anyone who is not that Section's Class teacher
--     today reads nothing.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New functions, one more column at the
-- end of parent_notices(), which the deployed app reads by name and so
-- ignores, and remind_notice() refusing nothing it allowed before: the
-- deployed app offers the reminder only on a notice to staff.
--
-- REVERSE: supabase/reverse/20261111010000_family_deadline_items.sql.

set lock_timeout = '10s';

-- As 20261110190000 made it, for a notice to parents too. The sender reminds
-- once a notice with a deadline that still stands; to staff, everyone not
-- done, how many and never who; to parents, the families not done that have
-- a parent on Rahat today.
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
  if v_notice.audience not in ('staff', 'staff_classes', 'staff_subject') then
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

-- As 20261029180000 made it, with when its sender reminded the families at
-- the end.
drop function public.parent_notices();
create function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz,
  reminded_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id and stu.archived_at is null
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  )
  select n.id, n.school_id, r.student_id, n.audience_label, n.sender_name,
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level,
         n.asks_reply,
         case when n.asks_reply then greatest(n.sent_on + 7, coalesce(n.due_on, n.sent_on)) end,
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at,
         n.reminded_at
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, with the family''s Done and reply, when replies close, and when its sender reminded the families not done (reminded_at). Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

-- The families a notice to parents with a deadline is still waiting on. Its
-- sender, the principal and the admin read every one; a Class teacher, the
-- children placed today in their Section; anyone else, nothing. Names, for
-- families only: an instruction to staff keeps counts (decision 19).
create or replace function public.notice_waiting_families(p_notice_id uuid)
returns table (student_id uuid, full_name text, section_id uuid, section_label text, on_rahat boolean)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  notice as (
    select n.id, n.school_id,
           (n.id in (select public.notices_i_sent())
            or n.school_id in (select public.schools_i_admin())
            or n.school_id in (select public.schools_i_principal())) as sees_all
      from public.notices n
     where n.id = p_notice_id
       and n.audience in ('school', 'classes', 'section', 'group', 'child')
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
comment on function public.notice_waiting_families(uuid) is
  'The families a notice to parents with a deadline (not withdrawn, not for information) is still waiting on: each child by name, their Section today and whether the family has a parent on Rahat. Its sender, the principal and the admin read every one; a Class teacher today, the children placed in their Section; anyone else nothing (decisions 11 and 19).';

-- For the Class teacher of a Section today: this session's notices with a
-- deadline that reached the families of the children placed in it today,
-- whoever sent them, with their words and how many of those families have
-- done each. Anyone else reads nothing.
create or replace function public.class_family_notices(p_section_id uuid)
returns table (
  notice_id uuid, title text, body text, sender_name text, audience_label text, sent_at timestamptz,
  due_on date, lead_days smallint, level text, reminded_at timestamptz, families integer, done integer
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select sec.id, sec.school_id, ses.starts_on
      from public.sections sec
      join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
      join public.academic_sessions ses on ses.id = sch.current_session_id and ses.school_id = sch.id
     where sec.id = p_section_id
       and exists (
         select 1 from public.my_responsibilities() mr
          where mr.school_id = sec.school_id and mr.code = 'class_teacher' and mr.section_id = sec.id
       )
  ),
  children as (
    select e.student_id, e.school_id, mine.starts_on
      from mine
      join public.enrollments e on e.section_id = mine.id and e.school_id = mine.school_id
      join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
      join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
     cross join today
     where e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  )
  select n.id, n.title, n.body, n.sender_name, n.audience_label, n.sent_at,
         n.due_on, n.lead_days, n.level, n.reminded_at,
         count(distinct c.student_id)::integer,
         (count(distinct c.student_id) filter (where r.done_at is not null))::integer
    from children c
    join public.notice_recipients r on r.student_id = c.student_id and r.school_id = c.school_id
    join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
   where n.due_on is not null and n.level <> 'information' and n.withdrawn_at is null
     and n.sent_on >= c.starts_on
   group by n.id
   order by n.due_on, n.sent_at desc, n.id;
$$;
revoke execute on function public.class_family_notices(uuid) from public, anon;
grant execute on function public.class_family_notices(uuid) to authenticated;
comment on function public.class_family_notices(uuid) is
  'For the Class teacher of a Section today: this session''s notices with a deadline (not withdrawn, not for information) that reached the families of the children placed in it today, whoever sent them, with their words and how many of those families have done each (decision 19). Anyone else reads nothing.';

reset lock_timeout;
