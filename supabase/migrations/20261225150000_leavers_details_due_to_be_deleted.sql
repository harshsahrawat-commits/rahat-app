-- The list of leavers whose details are due to be deleted, each school's own
-- time for it, and the admin's Confirm and Keep (Harsh, 22 December 2026,
-- option A).
--
-- WHY THIS EXISTS. Aarav Mehta (student, 3-A) leaves Sunrise School on 31
-- March 2027. Today Rahat keeps everything about him for good: his allergies,
-- what his teachers noted, every message with his father, each day he was
-- absent. Harsh decided that his report cards and marks, the transfer
-- certificate and other issued documents, and the fee receipts stay, and that
-- the rest (health details, staff notes, messages with the family and daily
-- attendance) goes after a time each school sets when it joins. Rahat first
-- shows the admin what is due, and nothing goes until the admin confirms.
--
-- On 1 March 2028 Mrs Kapoor (admin) sees Aarav on the list, due on 31 March,
-- with how many of each kind will go. She confirms him, or keeps him with a
-- reason ("Court case") and is asked again 90 days later. If she does
-- neither, Mr Rao (principal) hears a number from 31 March, and from 30 April
-- Rahat's team sees "Sunrise School, 1 child" and calls the school.
--
-- THIS MIGRATION DELETES NOTHING. The deletion is a migration of its own,
-- after Harsh has settled what else goes; until it is live no screen offers
-- Confirm, so nobody confirms something that does not happen.
--
-- WHAT IT DOES.
--   §1 The setting leaver_details_months (school_settings): a whole number of
--      months from 12 to 120; a school with no row has 12. Never less than
--      12: from 13 May 2027 rule 8(3) of the Digital Personal Data Protection
--      Rules, 2025 has every school keep personal data for at least a year.
--      school_setting_is_valid() is widened with it, and the admin saves it as
--      every other setting. leaver_details_months() reads it, and
--      child_details_kept_months() tells a child's parents and his school's
--      staff, for the parents' consent page.
--   §2 leaver_details_decisions: what the admin decided for a child, 'delete'
--      or 'keep' (with the reason and the day Rahat asks again), who decided
--      and when, and how it ended. One stands at a time; the others stay as a
--      record. Read by the admin; written only through §4.
--   §3 child_details_due_on(): the day a child's details are due. The latest
--      of three: his last day and the school's months; seven days after his
--      family stops reading his pages; and twelve months after the last
--      message, staff note or health note written about him, so that nothing
--      written after he left goes inside its own year. Null while he is at
--      the school, so a child who comes back is on no list.
--      leaver_details_on(): a school's list on a day: every child due within
--      30 days or already due, and whether he is waiting, confirmed or kept.
--      A Confirm counts only for the last day and the due day the admin saw:
--      when the office corrects his last day, or the school keeps details
--      longer, he is asked about again.
--      leaver_details_counts(): how many of each kind Rahat holds about him,
--      never the words.
--   §4 confirm_leaver_details(), keep_leaver_details() and
--      take_back_leaver_details(): the admin's alone. One press confirms every
--      child ticked or none, and a child who is not on the list is refused.
--   §5 Reads for the screens: leaver_details_due() (the admin's list),
--      leaver_details_waiting() (how many wait, for the admin from 30 days
--      before and for the principal from the day itself, with no name), and
--      leaver_details_late_schools() (Rahat's team: the schools 30 days late,
--      with a number and no child's name).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It widens a check, and adds a table and
-- functions that the deployed app never reads. Nothing a screen uses today
-- changes.
--
-- Its reverse, supabase/reverse/20261225150000_leavers_details_due_to_be_deleted.sql,
-- deletes the setting's rows and every decision, puts
-- school_setting_is_valid() back as 20261222210000 left it, and drops the
-- rest.

set lock_timeout = '10s';

-- ─── §1 the school's time ────────────────────────────────────────────────────
create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'leaver_details_months' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 12 and 120 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, and by 20261225150000 with leaver_details_months.';

create function public.leaver_details_months(s uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
      where ss.school_id = s and ss.key = 'leaver_details_months'),
    12);
$$;
revoke execute on function public.leaver_details_months(uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_details_months(uuid) is
  'How many months a school keeps the details of a child who has left (his health details, staff notes, messages with his family and daily attendance): its leaver_details_months setting, or 12 when it chose none (Harsh, 22 December 2026). For the functions of 20261225150000 only.';

-- For the parents' consent page. It does not ask is_guardian_of(): a parent
-- reads the page before agreeing, and one who does not agree is closed out of
-- the family's other pages, never out of this answer.
create function public.child_details_kept_months(p_student uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select public.leaver_details_months(s.school_id)
  from public.students s
  where s.id = p_student
    and (
      public.my_staff_id(s.school_id) is not null
      or exists (
        select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where sg.student_id = s.id and sg.school_id = s.school_id
          and g.user_id = (select auth.uid())
          and not (sg.denied_at is not null and sg.denied_by = g.user_id)
      )
    );
$$;
revoke execute on function public.child_details_kept_months(uuid) from public, anon, service_role;
grant execute on function public.child_details_kept_months(uuid) to authenticated;
comment on function public.child_details_kept_months(uuid) is
  'How many months a child''s school keeps his details after he leaves (12 unless it chose another number), for the parents'' consent page: to a parent whose sign-in is on his record and has not answered that he is not theirs, and to his school''s staff; null for anyone else; 20261225150000.';

-- ─── §2 what the admin decided ───────────────────────────────────────────────
create table public.leaver_details_decisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- 'delete' is Confirm, 'keep' is Keep.
  decision text not null check (decision in ('delete', 'keep')),
  -- The child's last day and due day as the admin saw them.
  last_day date not null,
  due_on date not null,
  -- Keep only: why, and the day Rahat asks again.
  reason text check (char_length(reason) between 1 and 200),
  ask_again_on date,
  decided_by_staff_id uuid references public.staff(id) on delete set null,
  decided_by_name text not null,
  decided_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  ended_because text check (ended_because in ('taken_back', 'decided_again')),
  ended_by_staff_id uuid references public.staff(id) on delete set null,
  ended_by_name text,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  check ((decision = 'keep') = (reason is not null)),
  check ((decision = 'keep') = (ask_again_on is not null)),
  check ((ended_at is null) = (ended_because is null)),
  check ((ended_at is null) = (ended_by_name is null))
);
comment on table public.leaver_details_decisions is
  'What a school''s admin decided about the details of a child who has left: Confirm (delete) or Keep, with the reason and the day Rahat asks again, who decided and when, and how it ended (Harsh, 22 December 2026). One stands for a child at a time; the ended ones stay as a record. Written only through confirm_leaver_details(), keep_leaver_details() and take_back_leaver_details(); 20261225150000.';
create unique index leaver_details_decisions_one_stands
  on public.leaver_details_decisions (student_id) where ended_at is null;
create index leaver_details_decisions_student_idx on public.leaver_details_decisions (student_id, school_id);
create index leaver_details_decisions_school_idx on public.leaver_details_decisions (school_id);
create index leaver_details_decisions_decided_by_idx on public.leaver_details_decisions (decided_by_staff_id);
create index leaver_details_decisions_ended_by_idx on public.leaver_details_decisions (ended_by_staff_id);

alter table public.leaver_details_decisions enable row level security;
grant select on public.leaver_details_decisions to authenticated;
-- No insert, update or delete for anyone signed in: §4 is the only way in.
create policy leaver_details_decisions_read on public.leaver_details_decisions
  for select to authenticated
  using (school_id in (select public.schools_i_admin()));

-- ─── §3 when a child is due, and what is held ────────────────────────────────

-- Kept through this day; they go the night after it, once confirmed.
create function public.child_details_due_on(s uuid, stu uuid) returns date
language sql stable security definer set search_path = '' as $$
  select case when left_school.last_day is not null then greatest(
    (left_school.last_day + make_interval(months => public.leaver_details_months(s)))::date,
    -- Seven days after his family stops reading his pages: 90 days after his
    -- last day unless the school chose another number.
    left_school.last_day
      + coalesce(
          (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
            where ss.school_id = s and ss.key = 'family_leaver_access_days'),
          90)
      + 7,
    -- A year after the last thing anyone wrote about him.
    ((
      select max(written.at)
      from (
        select max(m.sent_at) as at
        from public.requests r
        join public.request_messages m on m.request_id = r.id and m.side <> 'rahat'
        where r.school_id = s
          and (r.asker_student_id = stu or r.about_student_id = stu
               or exists (select 1 from public.request_recipients rr where rr.request_id = r.id and rr.student_id = stu))
        union all
        select max(n.noted_at) from public.record_notes n where n.school_id = s and n.student_id = stu
        union all
        select max(h.noted_at) from public.student_health_notes h where h.school_id = s and h.student_id = stu
      ) written
    ) at time zone 'Asia/Kolkata' + interval '12 months')::date
  ) end
  from (select public.child_recorded_last_day(s, stu) as last_day) left_school;
$$;
revoke execute on function public.child_details_due_on(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.child_details_due_on(uuid, uuid) is
  'The day the details of a child who has left are due to be deleted, in India: the latest of his last day and the school''s months (leaver_details_months()), seven days after his family stops reading his pages, and twelve months after the last message, staff note or health note written about him; null while he is at the school (Harsh, 22 December 2026). They are kept through that day. For the functions of 20261225150000 only.';

create function public.leaver_details_on(p_school uuid, p_day date)
returns table (
  student_id uuid,
  student_name text,
  admission_no text,
  class_name text,
  section_name text,
  last_day date,
  due_on date,
  -- 'waiting' for the admin, 'confirmed' or 'kept'.
  status text,
  -- The day it became late from: the due day, or the day a Keep ran out or
  -- was taken back when that is later.
  asked_from date,
  decided_by_name text,
  decided_at timestamptz,
  keep_reason text,
  ask_again_on date
)
language sql stable security definer set search_path = '' as $$
  with old_enough as (
    -- Whoever cannot be due yet is left out before anything of theirs is read.
    select distinct a.student_id
    from public.student_admissions a
    where a.school_id = p_school and a.entered_in_error_at is null
      and (a.left_on + make_interval(months => public.leaver_details_months(p_school)))::date - 30 <= p_day
  ), due as (
    select o.student_id,
           public.child_recorded_last_day(p_school, o.student_id) as last_day,
           public.child_details_due_on(p_school, o.student_id) as due_on
    from old_enough o
  )
  select st.id, st.full_name, st.admission_no, place.class_name, place.section_name,
         due.last_day, due.due_on, now_is.status,
         greatest(due.due_on, kept.until_day),
         case when d.decision = 'keep' or now_is.status = 'confirmed' then d.decided_by_name end,
         case when d.decision = 'keep' or now_is.status = 'confirmed' then d.decided_at end,
         d.reason, d.ask_again_on
  from due
  join public.students st on st.id = due.student_id and st.school_id = p_school
  left join public.leaver_details_decisions d on d.student_id = st.id and d.school_id = p_school and d.ended_at is null
  cross join lateral (
    select case
      when d.decision = 'delete' and d.last_day = due.last_day and d.due_on = due.due_on then 'confirmed'
      when d.decision = 'keep' and p_day < d.ask_again_on then 'kept'
      else 'waiting'
    end as status
  ) now_is
  left join lateral (
    select max(least(k.ask_again_on, (k.ended_at at time zone 'Asia/Kolkata')::date)) as until_day
    from public.leaver_details_decisions k
    where k.student_id = st.id and k.school_id = p_school and k.decision = 'keep'
  ) kept on true
  left join lateral (
    -- The last Section he was in.
    select l.name as class_name, sec.name as section_name
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels l on l.id = sec.class_level_id and l.school_id = sec.school_id
    where e.student_id = st.id and e.school_id = p_school
    order by e.valid_to desc nulls first, e.valid_from desc
    limit 1
  ) place on true
  where due.due_on - 30 <= p_day;
$$;
revoke execute on function public.leaver_details_on(uuid, date) from public, anon, authenticated, service_role;
comment on function public.leaver_details_on(uuid, date) is
  'A school''s children who have left and whose details are due to be deleted within 30 days of a day, or were due before it, and whether each waits for the admin, is confirmed or is kept. A Confirm counts only for the last day and the due day the admin saw; a Keep until the day Rahat asks again. For the functions of 20261225150000 only.';

create function public.leaver_details_counts(s uuid, stu uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'health',
      coalesce((select num_nonnulls(nullif(btrim(h.blood_group), ''), nullif(btrim(h.conditions), ''), nullif(btrim(h.allergies), ''),
                                    nullif(btrim(h.medicines), ''), nullif(btrim(h.notes), ''))
                from public.student_health h where h.school_id = s and h.student_id = stu), 0)
      + (select count(*) from public.student_health_notes n where n.school_id = s and n.student_id = stu)
      + (select count(*) from public.student_emergency_contacts c where c.school_id = s and c.student_id = stu),
    -- A note changed by its writer is one note.
    'staff_notes',
      (select count(distinct n.chain_id) from public.record_notes n where n.school_id = s and n.student_id = stu),
    'messages',
      (select count(*)
       from public.requests r
       join public.request_messages m on m.request_id = r.id and m.side <> 'rahat'
       where r.school_id = s
         and (r.asker_student_id = stu
              or exists (select 1 from public.request_recipients rr where rr.request_id = r.id and rr.student_id = stu))),
    'attendance_days',
      (select count(distinct a.day) from public.attendance a where a.school_id = s and a.student_id = stu)
  );
$$;
revoke execute on function public.leaver_details_counts(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_details_counts(uuid, uuid) is
  'How many of each kind Rahat holds about a child who has left, for the admin''s list, never the words: health (the details filled in, the health notes and the emergency contacts), staff_notes, messages (with his family) and attendance_days. The deletion''s own migration replaces it with everything that migration removes. For leaver_details_due() only; 20261225150000.';

-- ─── §4 the admin's Confirm, Keep and Take back ──────────────────────────────
create function public.confirm_leaver_details(p_school uuid, p_students uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_students uuid[];
  v_me uuid;
  v_name text;
  v_listed integer;
  v_done integer;
begin
  if p_school is null or p_school not in (select public.schools_i_admin()) then
    raise exception 'only the school''s admin confirms that a leaver''s details are deleted'
      using errcode = 'insufficient_privilege';
  end if;

  select array_agg(distinct x) into v_students from unnest(p_students) x where x is not null;
  if v_students is null then
    raise exception 'tick at least one child' using errcode = 'invalid_parameter_value', hint = 'none';
  end if;

  -- Two admins pressing at once take turns.
  perform 1 from public.students st
  where st.id = any (v_students) and st.school_id = p_school
  order by st.id for no key update;

  select count(*) into v_listed
  from public.leaver_details_on(p_school, v_today) l where l.student_id = any (v_students);
  if v_listed <> cardinality(v_students) then
    raise exception 'one of these children is no longer on the list'
      using errcode = 'check_violation', hint = 'not_due';
  end if;

  v_me := public.my_staff_id(p_school);
  select coalesce(st.full_name, 'The admin') into v_name from public.staff st where st.id = v_me;

  -- Those already confirmed stay as they are.
  select array_agg(l.student_id) into v_students
  from public.leaver_details_on(p_school, v_today) l
  where l.student_id = any (v_students) and l.status <> 'confirmed';
  if v_students is null then
    return 0;
  end if;

  update public.leaver_details_decisions d
     set ended_at = clock_timestamp(), ended_because = 'decided_again', ended_by_staff_id = v_me, ended_by_name = v_name
   where d.student_id = any (v_students) and d.school_id = p_school and d.ended_at is null;

  insert into public.leaver_details_decisions (school_id, student_id, decision, last_day, due_on, decided_by_staff_id, decided_by_name)
  select p_school, l.student_id, 'delete', l.last_day, l.due_on, v_me, v_name
  from public.leaver_details_on(p_school, v_today) l
  where l.student_id = any (v_students);
  get diagnostics v_done = row_count;
  return v_done;
end;
$$;
revoke execute on function public.confirm_leaver_details(uuid, uuid[]) from public, anon, service_role;
grant execute on function public.confirm_leaver_details(uuid, uuid[]) to authenticated;
comment on function public.confirm_leaver_details(uuid, uuid[]) is
  'The school''s admin confirms that the details of these children who have left are deleted once due (Harsh, 22 December 2026): all of them or none, each on the list now (leaver_details_on()). Returns how many were newly confirmed; one already confirmed stays as it is. It deletes nothing itself; 20261225150000.';

create function public.keep_leaver_details(p_student uuid, p_reason text) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
  v_school uuid;
  v_me uuid;
  v_name text;
  v_listed record;
begin
  select st.school_id into v_school from public.students st
  where st.id = p_student and st.school_id in (select public.schools_i_admin())
  for no key update;
  if v_school is null then
    raise exception 'only the school''s admin keeps a leaver''s details'
      using errcode = 'insufficient_privilege';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'write why the details are kept, at most 200 letters'
      using errcode = 'invalid_parameter_value', hint = 'reason';
  end if;

  select l.last_day, l.due_on into v_listed
  from public.leaver_details_on(v_school, v_today) l where l.student_id = p_student;
  if v_listed.due_on is null then
    raise exception 'this child is no longer on the list' using errcode = 'check_violation', hint = 'not_due';
  end if;

  v_me := public.my_staff_id(v_school);
  select coalesce(st.full_name, 'The admin') into v_name from public.staff st where st.id = v_me;

  update public.leaver_details_decisions d
     set ended_at = clock_timestamp(), ended_because = 'decided_again', ended_by_staff_id = v_me, ended_by_name = v_name
   where d.student_id = p_student and d.school_id = v_school and d.ended_at is null;

  insert into public.leaver_details_decisions (school_id, student_id, decision, last_day, due_on, reason, ask_again_on, decided_by_staff_id, decided_by_name)
  values (v_school, p_student, 'keep', v_listed.last_day, v_listed.due_on, v_reason, v_today + 90, v_me, v_name);
  return v_today + 90;
end;
$$;
revoke execute on function public.keep_leaver_details(uuid, text) from public, anon, service_role;
grant execute on function public.keep_leaver_details(uuid, text) to authenticated;
comment on function public.keep_leaver_details(uuid, text) is
  'The school''s admin keeps the details of a child on the list, with a reason (a court case, a complaint). Returns the day Rahat asks again, 90 days on; 20261225150000.';

create function public.take_back_leaver_details(p_student uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_me uuid;
  v_name text;
begin
  select st.school_id into v_school from public.students st
  where st.id = p_student and st.school_id in (select public.schools_i_admin())
  for no key update;
  if v_school is null then
    raise exception 'only the school''s admin takes back what was decided about a leaver''s details'
      using errcode = 'insufficient_privilege';
  end if;

  v_me := public.my_staff_id(v_school);
  select coalesce(st.full_name, 'The admin') into v_name from public.staff st where st.id = v_me;

  update public.leaver_details_decisions d
     set ended_at = clock_timestamp(), ended_because = 'taken_back', ended_by_staff_id = v_me, ended_by_name = v_name
   where d.student_id = p_student and d.school_id = v_school and d.ended_at is null;
  if not found then
    raise exception 'nothing is decided about this child' using errcode = 'check_violation', hint = 'nothing';
  end if;
end;
$$;
revoke execute on function public.take_back_leaver_details(uuid) from public, anon, service_role;
grant execute on function public.take_back_leaver_details(uuid) to authenticated;
comment on function public.take_back_leaver_details(uuid) is
  'The school''s admin takes back a Confirm or a Keep, so the child waits on the list again; 20261225150000.';

-- ─── §5 the reads ────────────────────────────────────────────────────────────
create function public.leaver_details_due(p_school uuid)
returns table (
  student_id uuid,
  student_name text,
  admission_no text,
  class_name text,
  section_name text,
  last_day date,
  due_on date,
  status text,
  asked_from date,
  decided_by_name text,
  decided_at timestamptz,
  keep_reason text,
  ask_again_on date,
  goes jsonb
)
language sql stable security definer set search_path = '' as $$
  select l.student_id, l.student_name, l.admission_no, l.class_name, l.section_name, l.last_day, l.due_on, l.status,
         l.asked_from, l.decided_by_name, l.decided_at, l.keep_reason, l.ask_again_on,
         public.leaver_details_counts(p_school, l.student_id)
  from public.leaver_details_on(p_school, (now() at time zone 'Asia/Kolkata')::date) l
  where p_school in (select public.schools_i_admin())
  order by l.due_on, l.student_name;
$$;
revoke execute on function public.leaver_details_due(uuid) from public, anon, service_role;
grant execute on function public.leaver_details_due(uuid) to authenticated;
comment on function public.leaver_details_due(uuid) is
  'The admin''s list of children who have left and whose details are due to be deleted within 30 days or already are (leaver_details_on()), with how many of each kind will go (leaver_details_counts()); no row for anyone else; 20261225150000.';

create function public.leaver_details_waiting(p_school uuid)
returns table (reads_as text, children integer, asked_from date)
language sql stable security definer set search_path = '' as $$
  select me.reads_as, count(*)::integer, min(l.asked_from)
  from (
    select case
      when p_school in (select public.schools_i_admin()) then 'admin'
      when p_school in (select public.schools_i_principal()) then 'principal'
    end as reads_as
  ) me
  cross join lateral public.leaver_details_on(p_school, (now() at time zone 'Asia/Kolkata')::date) l
  where me.reads_as is not null
    and l.status = 'waiting'
    and (me.reads_as = 'admin' or l.asked_from <= (now() at time zone 'Asia/Kolkata')::date)
  group by me.reads_as;
$$;
revoke execute on function public.leaver_details_waiting(uuid) from public, anon, service_role;
grant execute on function public.leaver_details_waiting(uuid) to authenticated;
comment on function public.leaver_details_waiting(uuid) is
  'How many leavers'' details wait for the admin''s Confirm or Keep, and since or from which day, for "Waiting for you": the admin''s from 30 days before the due day, the principal''s from the day itself, with no name; no row for anyone else or when none wait; 20261225150000.';

create function public.leaver_details_late_schools()
returns table (school_id uuid, name text, children integer, asked_from date)
language sql stable security definer set search_path = '' as $$
  select sc.id, sc.name, count(*)::integer, min(l.asked_from)
  from public.schools sc
  cross join lateral public.leaver_details_on(sc.id, (now() at time zone 'Asia/Kolkata')::date) l
  where public.is_rahat_team()
    and l.status = 'waiting'
    and l.asked_from + 30 <= (now() at time zone 'Asia/Kolkata')::date
  group by sc.id, sc.name
  order by 4, 2;
$$;
revoke execute on function public.leaver_details_late_schools() from public, anon, service_role;
grant execute on function public.leaver_details_late_schools() to authenticated;
comment on function public.leaver_details_late_schools() is
  'For Rahat''s team only (is_rahat_team()): the schools where leavers'' details have waited 30 days or more for the admin''s Confirm or Keep, how many children and since which day, never a child''s name, so the team can call the school; 20261225150000.';
