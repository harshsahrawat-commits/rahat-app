-- Reverse of migration 20261201150000_list_before_save.sql: the admin sees
-- what stands on a member of staff only once her last day is saved, and the
-- office's Record leaving shows no list.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the migration added only reads.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop function public.child_leaving_stands(uuid, uuid, date);

-- The list for the saved day, as 20261123120000 made it.
create or replace function public.staff_leaving_stands(p_school uuid, p_staff uuid)
returns table (
  item text, ref uuid, on_day date, until_day date, title text,
  person_id uuid, group_id uuid, period_id uuid, dept_id uuid, takers uuid[]
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_after date;
  v_next date;
  v_office uuid;
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin reads what stands on a member of staff'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_admin';
  end if;
  select st.left_on into v_left from public.staff st where st.id = p_staff and st.school_id = p_school;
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
            cross join lateral public.cover_arrangers_on(p_school, gs.section_id, s.on_date) as a(who)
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

  if v_left >= v_today then
    return query
    select 'leave'::text, l.id, l.starts_on, l.ends_on, null::text,
           l.staff_id, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array_agg(a.who order by a.who)
               from public.leave_approvers(p_school, l.staff_id, v_next) as a(who)
              where a.who <> p_staff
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
         where rr.via = 'subject_teacher' and ta.school_id = p_school and ta.teaching_group_id = rr.via_teaching_group_id
           and ta.valid_from <= v_after and (ta.valid_to is null or ta.valid_to >= v_after)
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

  if v_left >= v_today then
    return query
    select 'job'::text, j.job_id, null::date, null::date, dj.name,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(distinct m2.staff_id order by m2.staff_id)
               from public.department_member_jobs j2
               join public.department_members m2 on m2.id = j2.member_id and m2.school_id = j2.school_id
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where j2.job_id = j.job_id and j2.school_id = p_school and m2.staff_id <> p_staff
                and m2.valid_from <= v_next and (m2.valid_to is null or m2.valid_to >= v_next)
                and (st2.joined_on is null or st2.joined_on <= v_next)
                and (st2.left_on is null or st2.left_on >= v_next)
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
                and m2.is_head and m2.head_from <= v_next
                and least(coalesce(m2.head_to, 'infinity'::date), coalesce(m2.valid_to, 'infinity'::date)) >= v_next
                and (st2.left_on is null or st2.left_on >= v_next)
           ), '{}'::uuid[])
      from public.department_members m
     where m.school_id = p_school and m.staff_id = p_staff and m.is_head
       and m.head_from <= v_left
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_left
     order by m.department_id;
  end if;
end;
$$;
revoke execute on function public.staff_leaving_stands(uuid, uuid) from public, anon;
grant execute on function public.staff_leaving_stands(uuid, uuid) to authenticated;
comment on function public.staff_leaving_stands(uuid, uuid) is
  'For the school''s admin: what stands on a member of staff after their last day (substitutions, meetings they organise, leave waiting on them, requests to them or they are handling, department jobs and headships), each with who takes it on (docs/groundwork-plan.md 3.5, C3).';

drop function public.staff_leaving_stands(uuid, uuid, date);

-- The three rules as 20261201140000 made them.
create or replace function public.signing_place_holder(p_signer uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  x record;
  v_staff uuid;
  v_left date;
  v_role text;
  v_child uuid;
  v_next uuid;
begin
  select s.id, s.school_id, s.user_id, s.signing_id, s.role_label into x from public.document_signers s where s.id = p_signer;
  if x.id is null or x.user_id is null then
    return x.user_id;
  end if;
  select st.id, st.left_on, st.role into v_staff, v_left, v_role
    from public.staff st where st.user_id = x.user_id and st.school_id = x.school_id;
  if v_staff is null or v_left is null or v_left >= v_today then
    return x.user_id;
  end if;
  -- A place titled "Class teacher", held by the Class teacher on her last day
  -- of a Section the document's child was in: that Section's Class teacher
  -- today. A place under any other title ("Principal", "Vice Principal")
  -- does not follow the Section: a Class teacher who signs a TC as Vice
  -- Principal is followed by the principal or the admin, never by a junior
  -- colleague who took her Section.
  if lower(regexp_replace(btrim(coalesce(x.role_label, '')), '\s+', ' ', 'g')) = 'class teacher' then
    select i.student_id into v_child
      from public.document_signings g
      join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
     where g.id = x.signing_id;
  end if;
  if v_child is not null then
    select nst.user_id into v_next
      from public.responsibility_assignments mine
      join public.enrollments e on e.section_id = mine.section_id and e.school_id = mine.school_id and e.student_id = v_child
      join public.responsibility_assignments now_ct
        on now_ct.section_id = mine.section_id and now_ct.school_id = mine.school_id and now_ct.code = 'class_teacher'
       and now_ct.valid_from <= v_today and (now_ct.valid_to is null or now_ct.valid_to >= v_today)
      join public.staff nst on nst.id = now_ct.staff_id and nst.school_id = now_ct.school_id
     where mine.school_id = x.school_id and mine.staff_id = v_staff and mine.code = 'class_teacher'
       and mine.valid_from <= v_left and (mine.valid_to is null or mine.valid_to >= v_left)
       and nst.user_id is not null and nst.id <> v_staff and (nst.left_on is null or nst.left_on >= v_today)
     order by e.valid_from desc, nst.id
     limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  if v_role = 'principal' then
    select st.user_id into v_next from public.staff st
     where st.school_id = x.school_id and st.role = 'principal' and st.id <> v_staff and st.user_id is not null
       and (st.left_on is null or st.left_on >= v_today)
     order by st.created_at, st.id limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  select st.user_id into v_next from public.staff st
   where st.school_id = x.school_id and st.role = 'admin' and st.user_id is not null
     and (st.left_on is null or st.left_on >= v_today)
   order by st.created_at, st.id limit 1;
  return v_next;
end;
$$;
revoke execute on function public.signing_place_holder(uuid) from public, anon, authenticated, service_role;
comment on function public.signing_place_holder(uuid) is
  'Who signs a signer''s place today: the signer until her last day has passed; then, for a place titled Class teacher, the Class teacher today of the Section of the document''s child, when she was its Class teacher on her last day; else the principal, when she was the principal; else the admin (L7a, #1107). Called only by the signing functions.';

create or replace function public.notice_held_by_me(p_notice uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  n record;
  v_me uuid;
begin
  select nt.id, nt.school_id, nt.audience, nt.section_id, nt.teaching_group_id, nt.department_id, nt.student_id,
         nt.withdrawn_at, nt.due_on, st.id as sender, st.left_on
    into n
    from public.notices nt
    join public.staff st on st.school_id = nt.school_id
     and (st.id = nt.sender_staff_id or (nt.sender_staff_id is null and st.user_id = nt.sender_user_id))
   where nt.id = p_notice
   limit 1;
  if n.id is null or n.left_on is null or n.left_on >= v_today then
    return false;
  end if;
  -- Only a notice still collecting answers passes; the rest stay as she left them.
  if n.withdrawn_at is not null or n.due_on is null or n.due_on < v_today then
    return false;
  end if;
  v_me := public.my_staff_id(n.school_id);
  if v_me is null or v_me = n.sender then
    return false;
  end if;
  if public.is_admin(n.school_id) then
    return true;
  end if;
  return case
    when n.audience = 'section' or n.audience = 'child' then exists (
      select 1 from public.responsibility_assignments ct
       where ct.school_id = n.school_id and ct.staff_id = v_me and ct.code = 'class_teacher'
         and ct.valid_from <= v_today and (ct.valid_to is null or ct.valid_to >= v_today)
         and ct.section_id in (
           select n.section_id where n.audience = 'section'
           union all
           select e.section_id from public.enrollments e
            where e.school_id = n.school_id and e.student_id = n.student_id and n.audience = 'child'
              and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)))
    when n.audience = 'group' then exists (
      select 1 from public.lessons l
       where l.school_id = n.school_id and l.teaching_group_id = n.teaching_group_id and l.staff_id = v_me
         and l.valid_from <= v_today and (l.valid_to is null or l.valid_to >= v_today))
    when n.audience = 'staff_department' then exists (
      select 1 from public.department_members m
       where m.school_id = n.school_id and m.department_id = n.department_id and m.staff_id = v_me and m.is_head
         and m.head_from <= v_today
         and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_today)
    else false
  end;
end;
$$;
revoke execute on function public.notice_held_by_me(uuid) from public, anon;
grant execute on function public.notice_held_by_me(uuid) to authenticated;
comment on function public.notice_held_by_me(uuid) is
  'Whether the signed-in member of staff holds a notice still collecting answers (not withdrawn, due today or later) whose sender''s last day has passed, to remind about it or withdraw it: the admin, or the next holder of what it was sent to (a Section''s or a child''s: the Section''s Class teacher today; a teaching group''s: whoever teaches it today; a department''s: its head today). L7a, #1109.';

comment on function public.choose_files_receiver(uuid, uuid, uuid) is
  'The admin chooses the colleague (current staff with no last day, not the admin) who receives a member of staff''s working files the day after her last day, or clears the choice; refused once they have passed. L7a, #1108.';

-- Whom a leaver's files pass to today: the colleague who took her Class
-- teacher post with Apply, else the admin's choice, else the admin.
create or replace function public.leaver_files_receiver(p_school uuid, p_staff uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select coalesce(
    (select st.user_id from public.leaver_files lf
       join public.staff st on st.id = lf.chosen_id and st.school_id = lf.school_id, today
      where lf.school_id = p_school and lf.staff_id = p_staff
        and st.user_id is not null and (st.left_on is null or st.left_on >= today.d)),
    (select st.user_id from public.notice_plan_changes c
       join public.staff st on st.id = c.staff_id and st.school_id = c.school_id, today
      where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher' and c.last_change <> 'given_back'
        and st.user_id is not null and (st.left_on is null or st.left_on >= today.d)
      order by c.applied_at, c.id limit 1),
    (select st.user_id from public.staff st, today
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null
        and (st.left_on is null or st.left_on >= today.d)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver(uuid, uuid) is
  'Who receives a member of staff''s working files after her last day: the colleague the admin chose (leaver_files), else the colleague who took her Class teacher post (notice_plan_changes), else the admin. Called only by the files functions (it names an account, so nobody calls it directly). L7a.';

drop function public.leaver_files_receiver_on(uuid, uuid, date);
drop function public.notice_next_holders(uuid, date);
drop function public.signing_place_next_holder(uuid, date, date);

-- choose_files_receiver() as 20261201140000 made it.
create or replace function public.choose_files_receiver(p_school uuid, p_staff uuid, p_receiver uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin chooses who receives a person''s files'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school)
     or (p_receiver is not null and (p_receiver = p_staff or not exists (
          select 1 from public.staff st where st.id = p_receiver and st.school_id = p_school and st.user_id is not null
            and st.role <> 'admin' and st.left_on is null))) then
    raise exception 'files pass to a colleague with no last day'
      using errcode = 'check_violation', hint = 'files_receiver';
  end if;
  if exists (select 1 from public.leaver_files lf where lf.school_id = p_school and lf.staff_id = p_staff and lf.passed_at is not null) then
    raise exception 'her files have passed already'
      using errcode = 'check_violation', hint = 'files_passed';
  end if;
  insert into public.leaver_files (school_id, staff_id, chosen_id, chosen_by, chosen_at)
  values (p_school, p_staff, p_receiver, (select auth.uid()), case when p_receiver is not null then now() end)
  on conflict (school_id, staff_id) do update
    set chosen_id = excluded.chosen_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at;
end;
$$;
revoke execute on function public.choose_files_receiver(uuid, uuid, uuid) from public, anon;
grant execute on function public.choose_files_receiver(uuid, uuid, uuid) to authenticated;

drop function public.files_receiver_choices(uuid, uuid);
drop function public.cover_arrangers_on(uuid, uuid, date, uuid);
