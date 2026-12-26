-- The leaving list and the day-after card name the house, club or team a member of staff is in charge of.
--
-- WHY THIS EXISTS. 20261223080000 lets a teacher be in charge of a house, a
-- club or a team, and her time in charge ends on her last day at the school
-- with her other responsibilities. Nothing told the admin so. Before Mrs
-- Sharma's last day is saved, the admin's list says 3-A will have no Class
-- teacher after her, but not that the Chess Club will have nobody in charge;
-- and the day after, the card about what still points at her leaves it out.
-- The club's children and parents would find out first.
--
-- WHAT IT DOES. One more kind of row, 'student_group', with the group's id, in
-- the two functions behind those two lists, by the rules a Class teacher post
-- already follows there:
--   * staff_leaving_stands(uuid, uuid, date): each house, club or team she is
--     in charge of on the last day, saved or being typed, with whoever else is
--     in charge of it the day after (several people may be, and all are
--     named). One closed by then is left out: nobody needs to take it on. A
--     day typed later than the one saved also names what the saved one ended
--     and the later one gives back (staff_left_back()).
--   * leaver_loose_ends_on(uuid, uuid, date): the day after her last day and
--     from then on, each of them still running that nobody else has been in
--     charge of since. leaver_cards_on() counts it, so it reaches the admin's
--     "Waiting for you", and the principal's later, as a Class teacher post
--     nobody took does. Once someone has been in charge, it never points back
--     at her, and neither does one closed since: a club opened again in July
--     starts empty, so it is not hers to pass on.
--   * student_groups.last_closed_on: the day it was last closed, kept when it is
--     opened again, which empties closed_on. student_groups_close_today() writes
--     it with the closing; nobody writes it by hand.
-- Each function is otherwise as its last migration left it:
-- staff_leaving_stands() as 20261221140000, leaver_loose_ends_on() as
-- 20261203120000, student_groups_close_today() as 20261223080000.
--
-- WHO READS AND WRITES. Nobody new: no table, no grant changes. The new day is
-- read by the school's staff, as the group is. The list and the card stay the admin's (the card also the principal's, as a
-- count), and only the group's id is given: the admin already reads the groups.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The same signatures. The deployed pages
-- leave out a kind of row they do not know, so a list is as it was; until the
-- app that names it is deployed, the card may count one thing more than the
-- page it opens lists. Production holds no school.
--
-- The reverse is supabase/reverse/20261223190000_the_leaving_list_names_the_club_she_is_in_charge_of.sql.

set lock_timeout = '10s';

-- ─── when a house, club or team was last closed ──────────────────────────────

alter table public.student_groups add column last_closed_on date;
comment on column public.student_groups.last_closed_on is
  'The day it was last closed, kept when it is opened again. Whoever was in charge of it before that day has nothing left to pass on (leaver_loose_ends_on()). Written only by student_groups_close_today().';
update public.student_groups set last_closed_on = closed_on where closed_on is not null;

create or replace function public.student_groups_close_today() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.closed_on is not null then
    new.closed_on := coalesce(old.closed_on, (now() at time zone 'Asia/Kolkata')::date);
    new.last_closed_on := new.closed_on;
  end if;
  return new;
end;
$$;

-- ─── staff_leaving_stands(uuid, uuid, date), as 20261221140000 left it ───────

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
revoke execute on function public.staff_leaving_stands(uuid, uuid, date) from public, anon;
grant execute on function public.staff_leaving_stands(uuid, uuid, date) to authenticated;
comment on function public.staff_leaving_stands(uuid, uuid, date) is
  'For the school''s admin: what stands on a member of staff after a last day, the day given (the one being typed, before Save) or else the saved one: substitutions, meetings they organise, leave waiting on them, requests to them or they are handling, department jobs and headships (C3), and their classes (handed over or not), Class teacher posts, the houses, clubs and teams they are in charge of, signatures waiting on them, notices still collecting answers and working files (L7b), each with who takes it on.';

-- ─── leaver_loose_ends_on(), as 20261203120000 left it ──────────────────────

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

  -- The houses, clubs and teams they were in charge of on the last day, still
  -- running, that nobody else has been in charge of since the day after it.
  return query
  select distinct 'student_group'::text, ra.student_group_id, null::date, null::text, null::uuid, null::uuid, null::uuid
    from public.responsibility_assignments ra
    join public.student_groups sg on sg.id = ra.student_group_id and sg.school_id = ra.school_id
   where ra.school_id = p_school and ra.staff_id = p_staff
     and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
     and (sg.closed_on is null or sg.closed_on > p_today)
     -- One closed since then and opened again starts empty: not theirs to pass on.
     and (sg.last_closed_on is null or sg.last_closed_on <= v_left or sg.last_closed_on > p_today)
     and not exists (
       select 1 from public.responsibility_assignments nx
         join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
        where nx.school_id = p_school and nx.student_group_id = sg.id
          and nx.staff_id <> p_staff and nx.valid_from <= p_today
          and (st.joined_on is null or st.joined_on <= p_today)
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
  'What still points at a member of staff once their last day has passed, on a day: by the leaving list''s rules (staff_leaving_stands()), only what nobody takes on: their classes still running that no colleague was handed, a Class teacher post, a house, club or team nobody is in charge of, a headship or a job of a switched-on department nobody holds, and a substitution, a signature or their working files nobody would take. Nothing before or on the last day. Called only by leaver_cards_on() and leaver_loose_ends() (L14).';
