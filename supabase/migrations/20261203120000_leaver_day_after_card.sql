-- The day-after card (the leaving plan, L14; Part 6; Harsh's decision 4 (a)
-- of 29 November 2026 and check 5; the answer key approved on 3 December
-- 2026): the day after a member of staff's last day, anything still pointing
-- at them becomes one card in the admin's "Waiting for you", and if it is
-- ignored it moves up the line like late work (docs/communication.md,
-- section 3; the owner, 27 November 2026): after the school's
-- late_work_step_days school days it reaches the principal as well, and the
-- climb stops there.
--
-- WHY THIS EXISTS. Mrs Gupta's last day is Thursday 31 December 2026. On
-- Friday 1 January nobody has taken on her Hindi in 7-B, and 6-B has no
-- Class teacher. Her leaving list (staff_leaving_stands()) told the admin
-- before the day, but after it nothing reached anyone: that list leaves out
-- a Class teacher post, a headship and a department job once the day has
-- passed, and nothing went to "Waiting for you". The same holds for anyone
-- on the staff, not only a teacher: an accountant who heads Finance and
-- holds its Payslips job leaves both empty just the same (Harsh, 3 December
-- 2026: "whether it be someone that is leaving the finance department or the
-- legal department, or any other department").
--
-- WHAT IT DOES.
--   §1 leaver_loose_ends_on(school, staff, today): what still points at a
--      member of staff whose last day has passed, by the leaving list's own
--      rules (staff_leaving_stands(), 20261203090000), keeping only what
--      nobody takes on: a class of theirs still running that no colleague was
--      handed (it runs only with a substitute each time), a Class teacher
--      post, a department headship or a department job nobody holds after
--      them, and a substitution, a signature or their working files nobody
--      would take. What passes on by itself (notices, requests, leave to
--      decide, signatures and files with someone to take them) does not
--      count, and a meeting they organised is simply not held after the day.
--      A headship or a job counts only in a switched-on department, which is
--      the only kind work reaches. Worked out each time from the records, so
--      it goes the moment the last thing is taken on: nothing is stored, and
--      no record is kept of who saw it.
--   §2 leaver_cards_on(school, today, user): one row for each leaver with
--      anything left, for that user: as the school's admin from the day after
--      the last day (day 1 even when the school is closed, so the admin is
--      never late in seeing it); as the principal once late_work_step_days
--      school days have passed since the first school day the admin had it
--      (late_work_principals()' Principal kind: not an in-charge of only some
--      Classes). Nobody else. A count of things for each leaver, never a list
--      of who left or what.
--   §3 leaver_cards(school): §2 for the signed-in person today, for the home
--      page's "Waiting for you".
--   §4 leaver_loose_ends(school, staff): §1 for the admin today, for the
--      leaver's page in School set-up, which the admin's card opens.
--
-- One read path and no new table; the reverse drops the four functions.

set lock_timeout = '5s';

-- ─── §1 what still points at a leaver ───────────────────────────────────────

create or replace function public.leaver_loose_ends_on(p_school uuid, p_staff uuid, p_today date)
returns table (item text, ref uuid, on_day date, title text, group_id uuid, period_id uuid, dept_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_user uuid;
begin
  select st.left_on, st.user_id into v_left, v_user
    from public.staff st where st.id = p_staff and st.school_id = p_school;
  -- Only once the last day has passed: on it, they still work at the school.
  if p_today is null or v_left is null or v_left >= p_today then
    return;
  end if;
  -- From here on p_today is the leaving list's "day after" (greatest of the
  -- day after the last day and today): what holds today.

  -- Substitutions they were to take from today, with nobody to arrange
  -- another (cover_arrangers_on(), as the leaving list asks it).
  return query
  select 'substitution'::text, s.id, s.on_date, null::text, l.teaching_group_id, l.period_id, null::uuid
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
   where s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null and s.on_date >= p_today
     and not exists (
       select 1 from public.teaching_group_sections gs
        cross join lateral public.cover_arrangers_on(p_school, gs.section_id, s.on_date, p_staff) as a(who)
        where gs.teaching_group_id = l.teaching_group_id and gs.school_id = p_school)
   order by s.on_date, l.period_id;

  -- Their classes still running today that no colleague was handed with
  -- Apply (a hand-over to someone still here then, as the leaving list
  -- reads it): each runs only with a substitute every time.
  return query
  select 'lesson'::text, g.teaching_group_id, null::date, null::text, g.teaching_group_id, null::uuid, null::uuid
    from (
      select distinct l.teaching_group_id
        from public.lessons l
        join public.academic_sessions ses on ses.id = l.session_id and ses.school_id = l.school_id
        join public.teaching_groups tg on tg.id = l.teaching_group_id and tg.school_id = l.school_id
       where l.school_id = p_school and l.staff_id = p_staff and coalesce(l.valid_to, ses.ends_on) >= p_today
         and (tg.closed_on is null or tg.closed_on > p_today)
    ) g
   where not exists (
     select 1 from public.notice_plan_changes c
       join public.staff hs on hs.id = c.staff_id and hs.school_id = c.school_id
      where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'group'
        and c.teaching_group_id = g.teaching_group_id and c.last_change <> 'given_back'
        and (hs.left_on is null or hs.left_on >= greatest(c.from_on, p_today)))
   order by g.teaching_group_id;

  -- Their Class teacher posts on the last day, in a session still running,
  -- that nobody has held since: neither the colleague Apply gave it to (still
  -- holding the post it gave them) nor anyone else on the staff at any time
  -- from the day after the last day until today. Once someone has, an empty
  -- post points at whoever held it last, never back at an earlier leaver.
  return query
  select distinct 'class_teacher'::text, ra.section_id, null::date, null::text, null::uuid, null::uuid, null::uuid
    from public.responsibility_assignments ra
    join public.sections sec on sec.id = ra.section_id and sec.school_id = ra.school_id
    join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
   where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'class_teacher'
     and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
     and ses.ends_on >= p_today
     and not exists (
       select 1 from public.notice_plan_changes c
         join public.staff cs on cs.id = c.staff_id and cs.school_id = c.school_id
        where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher'
          and c.section_id = ra.section_id and c.last_change <> 'given_back'
          and (cs.left_on is null or cs.left_on >= greatest(c.from_on, p_today))
          and (c.post_id is null or exists (
            select 1 from public.responsibility_assignments pa
             where pa.id = c.post_id and pa.school_id = c.school_id and pa.staff_id = c.staff_id
               and (pa.valid_to is null or pa.valid_to >= greatest(c.from_on, p_today)))))
     and not exists (
       select 1 from public.responsibility_assignments nx
         join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
        where nx.school_id = p_school and nx.section_id = ra.section_id and nx.code = 'class_teacher'
          and nx.staff_id <> p_staff and nx.valid_from <= p_today
          and least(coalesce(nx.valid_to, 'infinity'::date), coalesce(st.left_on, 'infinity'::date)) > v_left);

  -- The headships they held on the last day of a switched-on department
  -- that has had no other head since the day after it.
  return query
  select 'head'::text, m.id, null::date, null::text, null::uuid, null::uuid, m.department_id
    from public.department_members m
    join public.departments d on d.id = m.department_id and d.school_id = m.school_id
   where m.school_id = p_school and m.staff_id = p_staff and m.is_head and d.is_on
     and m.head_from <= v_left
     and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_left
     and not exists (
       select 1 from public.department_members m2
         join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
        where m2.department_id = m.department_id and m2.school_id = p_school and m2.staff_id <> p_staff
          and m2.is_head and m2.head_from <= p_today
          and least(coalesce(m2.head_to, 'infinity'::date), coalesce(m2.valid_to, 'infinity'::date),
                    coalesce(st2.left_on, 'infinity'::date)) > v_left)
   order by m.department_id;

  -- The named jobs they held on the last day, still in use in a switched-on
  -- department, that nobody else has held since the day after it.
  return query
  select distinct 'job'::text, j.job_id, null::date, dj.name, null::uuid, null::uuid, m.department_id
    from public.department_members m
    join public.department_member_jobs j on j.member_id = m.id and j.school_id = m.school_id
    join public.department_jobs dj on dj.id = j.job_id and dj.school_id = j.school_id and dj.retired_at is null
    join public.departments d on d.id = m.department_id and d.school_id = m.school_id
   where m.school_id = p_school and m.staff_id = p_staff and d.is_on
     and m.valid_from <= v_left and (m.valid_to is null or m.valid_to >= v_left)
     and not exists (
       select 1 from public.department_member_jobs j2
         join public.department_members m2 on m2.id = j2.member_id and m2.school_id = j2.school_id
         join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
        where j2.job_id = j.job_id and j2.school_id = p_school and m2.staff_id <> p_staff
          and m2.valid_from <= p_today and (st2.joined_on is null or st2.joined_on <= p_today)
          and least(coalesce(m2.valid_to, 'infinity'::date), coalesce(st2.left_on, 'infinity'::date)) > v_left);

  if v_user is not null then
    -- Signatures still waiting on them that nobody signs in their place
    -- (signing_place_next_holder()).
    return query
    select 'signature'::text, g.id, null::date, i.title, null::uuid, null::uuid, null::uuid
      from public.document_signers ds
      join public.document_signings g on g.id = ds.signing_id and g.school_id = ds.school_id
      join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
     where ds.school_id = p_school and ds.user_id = v_user
       and g.withdrawn_at is null and g.completed_at is null
       and not exists (select 1 from public.document_signatures sg where sg.signer_id = ds.id)
       and not exists (
         select 1 from public.staff st
          where st.school_id = p_school and st.id <> p_staff
            and st.user_id = public.signing_place_next_holder(ds.id, v_left, p_today))
     order by g.sent_at, ds.position;

    -- Their working files, as one thing, when nobody would take them
    -- (leaver_files_receiver_on()); a letter about a colleague stays theirs.
    if exists (select 1 from public.workspace_documents wd
                where wd.school_id = p_school and wd.owner_id = v_user and wd.staff_id is null)
       and not exists (
         select 1 from public.staff st
          where st.school_id = p_school and st.id <> p_staff
            and st.user_id = public.leaver_files_receiver_on(p_school, p_staff, p_today, v_left)) then
      return query
      select 'files'::text, null::uuid, null::date, null::text, null::uuid, null::uuid, null::uuid;
    end if;
  end if;
end;
$$;
revoke execute on function public.leaver_loose_ends_on(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leaver_loose_ends_on(uuid, uuid, date) is
  'What still points at a member of staff once their last day has passed, on a day: by the leaving list''s rules (staff_leaving_stands()), only what nobody takes on: their classes still running that no colleague was handed, a Class teacher post, a headship or a job of a switched-on department nobody holds, and a substitution, a signature or their working files nobody would take. Nothing before or on the last day. Called only by leaver_cards_on() and leaver_loose_ends() (L14).';

-- ─── §2 whom the card reaches ───────────────────────────────────────────────

-- The card's school days: the first school day on or after the day after the
-- last day is the admin's first (first_school_day_from()); late work's
-- step, late_work_step_days school days after it, brings in the principal.
create or replace function public.leaver_cards_on(p_school uuid, p_today date, p_user uuid)
returns table (staff_id uuid, name text, left_on date, things integer, reached_as text, reached_on date)
language sql stable security definer set search_path = '' as $$
  with me as (
    select case
      when exists (
        select 1 from public.staff st
         where st.school_id = p_school and st.user_id = p_user and st.role = 'admin'
           and (st.joined_on is null or st.joined_on <= p_today)
           and (st.left_on is null or st.left_on >= p_today)) then 'admin'
      when exists (
        select 1 from public.staff st
         where st.school_id = p_school and st.user_id = p_user and st.role = 'principal'
           and (st.joined_on is null or st.joined_on <= p_today)
           and (st.left_on is null or st.left_on >= p_today)
           and not exists (
             select 1 from public.responsibility_assignments ra
              where ra.school_id = p_school and ra.staff_id = st.id and ra.code = 'in_charge'
                and ra.class_level_ids is not null
                and ra.valid_from <= p_today and (ra.valid_to is null or ra.valid_to >= p_today))) then 'principal'
    end as k
  ),
  leavers as (
    select lv.id, coalesce(nullif(btrim(lv.full_name), ''), lv.email) as name, lv.left_on, me.k
      from me
      join public.staff lv on lv.school_id = p_school and lv.left_on < p_today
     where me.k is not null and lv.user_id is distinct from p_user
  ),
  -- Only a leaver with anything left is worked out further.
  counted as materialized (
    select x.id, x.name, x.left_on, x.k, n.things
      from leavers x
      cross join lateral (select count(*)::integer as things from public.leaver_loose_ends_on(p_school, x.id, p_today)) n
     where n.things > 0
  ),
  reached as (
    select c.*,
           case when c.k = 'admin' then c.left_on + 1
                else (select g.d::date
                        from public.first_school_day_from(p_school, c.left_on + 1) as f(d0)
                        cross join lateral generate_series(f.d0 + 1, least(p_today, f.d0 + 366), interval '1 day') as g(d)
                       where public.school_open_on(p_school, g.d::date)
                       order by g.d
                       offset greatest(public.late_work_step_days(p_school), 1) - 1
                       limit 1) end as reached_on
      from counted c
  )
  select x.id, x.name, x.left_on, x.things, x.k, x.reached_on
    from reached x
   where x.reached_on is not null
   order by x.left_on, x.id;
$$;
revoke execute on function public.leaver_cards_on(uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_cards_on(uuid, date, uuid) is
  'The day-after cards for a user on a day: for each member of staff whose last day has passed and at whom anything still points (leaver_loose_ends_on()), a count of those things; to the school''s admin from the day after the last day, to the principal (not an in-charge of only some Classes) once late_work_step_days school days have passed since the first school day the admin had it, with the day it reached them. Nobody else. Called only by leaver_cards() (L14).';

-- ─── §3 for the home page ───────────────────────────────────────────────────

create or replace function public.leaver_cards(p_school uuid)
returns table (staff_id uuid, name text, left_on date, things integer, reached_as text, reached_on date)
language sql stable security definer set search_path = '' as $$
  select c.staff_id, c.name, c.left_on, c.things, c.reached_as, c.reached_on
    from public.leaver_cards_on(p_school, (now() at time zone 'Asia/Kolkata')::date, (select auth.uid())) c
   where public.is_school_staff(p_school);
$$;
revoke execute on function public.leaver_cards(uuid) from public, anon;
grant execute on function public.leaver_cards(uuid) to authenticated;
comment on function public.leaver_cards(uuid) is
  'The signed-in member of staff''s day-after cards today (leaver_cards_on()): the admin''s from the day after a last day, the principal''s once the card has climbed. For "Waiting for you" (L14).';

-- ─── §4 for the leaver's page ───────────────────────────────────────────────

create or replace function public.leaver_loose_ends(p_school uuid, p_staff uuid)
returns table (item text, ref uuid, on_day date, title text, group_id uuid, period_id uuid, dept_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin reads what still points at a member of staff'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_admin';
  end if;
  return query
  select e.item, e.ref, e.on_day, e.title, e.group_id, e.period_id, e.dept_id
    from public.leaver_loose_ends_on(p_school, p_staff, (now() at time zone 'Asia/Kolkata')::date) e;
end;
$$;
revoke execute on function public.leaver_loose_ends(uuid, uuid) from public, anon;
grant execute on function public.leaver_loose_ends(uuid, uuid) to authenticated;
comment on function public.leaver_loose_ends(uuid, uuid) is
  'For the school''s admin: what still points at a member of staff whose last day has passed, today (leaver_loose_ends_on()), for their page in School set-up, which the day-after card opens (L14).';

reset lock_timeout;
