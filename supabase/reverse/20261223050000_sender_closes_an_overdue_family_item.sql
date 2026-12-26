-- Reverses 20261223050000_sender_closes_an_overdue_family_item.sql: the
-- family's notices and the Class teacher's list as 20261202200000 and
-- 20261111010000 left them, the guard as 20261202170000 left it, no closing
-- functions or triggers, and no closing columns. Run only before any notice
-- is closed: a closed notice's closing is lost with its columns.

set lock_timeout = '10s';

drop trigger notice_closed_takes_no_answer on public.notice_recipients;
drop trigger notice_closed_takes_no_file on public.notice_files;
drop trigger notice_closed_takes_no_copy on public.signed_copies;
drop trigger notice_closed_takes_no_signature on public.document_signatures;
drop function public.notice_closed_takes_nothing();
drop function public.close_notice(uuid);
drop function public.notice_may_close(uuid);
drop function public.notice_closer_is_me(uuid);

drop function public.parent_notices();
create function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz,
  reminded_at timestamptz, withdrawn_by_name text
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
      and public.family_window_open(sg.school_id, sg.student_id)
  )
  select n.id, n.school_id, r.student_id, n.audience_label, n.sender_name,
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level,
         n.asks_reply,
         case when n.asks_reply then greatest(n.sent_on + 7, coalesce(n.due_on, n.sent_on)) end,
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at,
         n.reminded_at, n.withdrawn_by_name
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, with the family''s Done and reply, when replies close, when its sender reminded the families not done (reminded_at), and who withdrew it (withdrawn_by_name, #1149; empty when its sender did before Rahat kept it). Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

-- The Class teacher's list, as 20261111010000 left it.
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
comment on function public.class_family_notices(uuid) is
  'For the Class teacher of a Section today: this session''s notices with a deadline (not withdrawn, not for information) that reached the families of the children placed in it today, whoever sent them, with their words and how many of those families have done each (decision 19). Anyone else reads nothing.';

-- The guard, as 20261202170000 left it.
create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id', 'department_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
  v_later text[] := array['withdrawn_at', 'withdrawn_by_user_id', 'withdrawn_by_name', 'reminded_at'];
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

alter table public.notices
  drop column closed_at,
  drop column closed_by_user_id,
  drop column closed_by_name;

reset lock_timeout;
