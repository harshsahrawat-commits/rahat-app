-- The list before Save (L7b of docs/leaving-plan.md, Part 4, check 5's
-- first sentence). Until now the admin saw what stands on a member of staff
-- only once her last day was saved (staff_leaving_stands(), migration
-- 20261123120000), and the office recorded a child's last day with no list
-- at all. Now each sees the list for the day being typed, before Save.
--
--   §1 Rules made reusable for a day other than today, with the same answers
--      today: who signs a leaver's place (signing_place_next_holder(),
--      behind signing_place_holder()), who holds her notice still collecting
--      answers (notice_next_holders(), behind notice_held_by_me()), and who
--      receives her working files (leaver_files_receiver_on(), behind
--      leaver_files_receiver()). The list asks them for the day after the
--      typed day, so it names who Rahat would pass each thing to.
--   §2 staff_leaving_stands(school, staff, day): the list after a last day,
--      for the typed day (or the saved one when none is typed), with five
--      more kinds: her classes not handed over (each needs a substitute; who
--      arranges them) and those handed over (to whom), her Class teacher
--      posts (who takes each), signatures waiting on her, her notices still
--      collecting answers, and her working files (each with whom it passes
--      to). The two-argument form stays, the list it gave for the saved day.
--   §3 child_leaving_stands(school, child, day): for whoever records a child
--      leaving, what already depends on him after the typed day: his
--      groups, the tests after it that would refuse the save, notices
--      waiting on his family, documents being signed for him, meetings that
--      invite him by name, and open requests about him or his family; of the
--      last four, only what the person may already read. It moves nothing.
--   §1 also adds cover_arrangers_on(school, section, day, leaver) and
--      files_receiver_choices(), so the list leaves out a leaver whose day is
--      not yet saved, and the admin's choice of files receiver offers exactly
--      whom choose_files_receiver() accepts.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Functions remade with the same
-- signatures and the same answers, the two-argument staff_leaving_stands()
-- among them (it keeps to the kinds the deployed page knows); new functions
-- it never calls.
--
-- REVERSE: supabase/reverse/20261201150000_list_before_save.sql.

set lock_timeout = '10s';

-- ─── §1 the rules, for any day ──────────────────────────────────────────────

-- Who would sign a signer's place on p_on if her last day were p_left: her
-- post's next holder, as signing_place_holder() has said since 20261201140000.
create or replace function public.signing_place_next_holder(p_signer uuid, p_left date, p_on date) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  x record;
  v_staff uuid;
  v_role text;
  v_child uuid;
  v_next uuid;
begin
  select s.id, s.school_id, s.user_id, s.signing_id, s.role_label into x from public.document_signers s where s.id = p_signer;
  if x.id is null or x.user_id is null or p_left is null or p_on is null then
    return x.user_id;
  end if;
  select st.id, st.role into v_staff, v_role
    from public.staff st where st.user_id = x.user_id and st.school_id = x.school_id;
  if v_staff is null then
    return x.user_id;
  end if;
  -- A place titled "Class teacher", held by the Class teacher on her last day
  -- of a Section the document's child was in: that Section's Class teacher
  -- on the day. A place under any other title goes to the principal or the
  -- admin (as 20261201140000 decided).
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
       and now_ct.valid_from <= p_on and (now_ct.valid_to is null or now_ct.valid_to >= p_on)
      join public.staff nst on nst.id = now_ct.staff_id and nst.school_id = now_ct.school_id
     where mine.school_id = x.school_id and mine.staff_id = v_staff and mine.code = 'class_teacher'
       and mine.valid_from <= p_left and (mine.valid_to is null or mine.valid_to >= p_left)
       and nst.user_id is not null and nst.id <> v_staff and (nst.left_on is null or nst.left_on >= p_on)
     order by e.valid_from desc, nst.id
     limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  if v_role = 'principal' then
    select st.user_id into v_next from public.staff st
     where st.school_id = x.school_id and st.role = 'principal' and st.id <> v_staff and st.user_id is not null
       and (st.left_on is null or st.left_on >= p_on)
     order by st.created_at, st.id limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  -- Never the leaver herself (once her day is saved, she has left by then anyway).
  select st.user_id into v_next from public.staff st
   where st.school_id = x.school_id and st.role = 'admin' and st.user_id is not null and st.id <> v_staff
     and (st.left_on is null or st.left_on >= p_on)
   order by st.created_at, st.id limit 1;
  return v_next;
end;
$$;
revoke execute on function public.signing_place_next_holder(uuid, date, date) from public, anon, authenticated, service_role;
comment on function public.signing_place_next_holder(uuid, date, date) is
  'Who would sign a signer''s place on a day if her last day were the one given: the Class teacher that day of the Section of the document''s child, when she was its Class teacher on her last day; else the principal, when she was the principal; else the admin (L7a, #1107; L7b). Called only by signing_place_holder() and staff_leaving_stands().';

create or replace function public.signing_place_holder(p_signer uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  x record;
  v_left date;
begin
  select s.id, s.school_id, s.user_id into x from public.document_signers s where s.id = p_signer;
  if x.id is null or x.user_id is null then
    return x.user_id;
  end if;
  select st.left_on into v_left from public.staff st where st.user_id = x.user_id and st.school_id = x.school_id;
  if v_left is null or v_left >= v_today then
    return x.user_id;
  end if;
  return public.signing_place_next_holder(p_signer, v_left, v_today);
end;
$$;
revoke execute on function public.signing_place_holder(uuid) from public, anon, authenticated, service_role;
comment on function public.signing_place_holder(uuid) is
  'Who signs a signer''s place today: the signer until her last day has passed; then her post''s next holder (signing_place_next_holder()). L7a, #1107. Called only by the signing functions.';

-- Who holds a notice on p_on besides the admin: the next holder of what it
-- was sent to (a Section's or a child's: the Section's Class teacher that
-- day; a teaching group's: whoever teaches it that day; a department's: its
-- head that day), never its sender, as notice_held_by_me() has said since
-- 20261201140000.
create or replace function public.notice_next_holders(p_notice uuid, p_on date) returns uuid[]
language sql stable security definer set search_path = '' as $$
  with n as (
    select nt.id, nt.school_id, nt.audience, nt.section_id, nt.teaching_group_id, nt.department_id, nt.student_id,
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
  'Who besides the admin holds a notice on a day: the Class teacher that day of the Section it was sent to (or of the child''s Section), whoever teaches its teaching group that day, or its department''s head that day; never its sender, nor anyone whose last day has passed by then (L7a, #1109; L7b). Called only by notice_held_by_me() and staff_leaving_stands().';

create or replace function public.notice_held_by_me(p_notice uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  n record;
  v_me uuid;
begin
  select nt.id, nt.school_id, nt.withdrawn_at, nt.due_on, st.id as sender, st.left_on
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
  return v_me = any(public.notice_next_holders(p_notice, v_today));
end;
$$;
revoke execute on function public.notice_held_by_me(uuid) from public, anon;
grant execute on function public.notice_held_by_me(uuid) to authenticated;
comment on function public.notice_held_by_me(uuid) is
  'Whether the signed-in member of staff holds a notice still collecting answers (not withdrawn, due today or later) whose sender''s last day has passed, to remind about it or withdraw it: the admin, or the next holder of what it was sent to today (notice_next_holders()). L7a, #1109.';

-- Whom a leaver's files would pass to on p_on: the colleague the admin
-- chose, else the colleague who took her Class teacher post with Apply,
-- else the admin;
-- each only while their own last day has not passed by then.
create or replace function public.leaver_files_receiver_on(p_school uuid, p_staff uuid, p_on date) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    -- The admin's own choice first, then the colleague who took her Class teacher post (20261201140000).
    (select st.user_id from public.leaver_files lf
       join public.staff st on st.id = lf.chosen_id and st.school_id = lf.school_id
      where lf.school_id = p_school and lf.staff_id = p_staff
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)),
    (select st.user_id from public.notice_plan_changes c
       join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
      where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher' and c.last_change <> 'given_back'
        and st.user_id is not null and (st.left_on is null or st.left_on >= p_on)
      order by c.applied_at, c.id limit 1),
    (select st.user_id from public.staff st
      where st.school_id = p_school and st.role = 'admin' and st.user_id is not null and st.id <> p_staff
        and (st.left_on is null or st.left_on >= p_on)
      order by st.created_at, st.id limit 1));
$$;
revoke execute on function public.leaver_files_receiver_on(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver_on(uuid, uuid, date) is
  'Who would receive a member of staff''s working files on a day: the colleague the admin chose (leaver_files), else the colleague who took her Class teacher post (notice_plan_changes), else the admin; each only while their own last day has not passed by then (L7a; L7b). Called only by leaver_files_receiver() and staff_leaving_stands().';

create or replace function public.leaver_files_receiver(p_school uuid, p_staff uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select public.leaver_files_receiver_on(p_school, p_staff, (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.leaver_files_receiver(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.leaver_files_receiver(uuid, uuid) is
  'Who receives a member of staff''s working files after her last day, today (leaver_files_receiver_on()). Called only by the files functions (it names an account, so nobody calls it directly). L7a.';

-- Who arranges substitutions for a Section on a day, as cover_arrangers_on()
-- has said since 20261123120000, leaving out a leaver whose last day is
-- being typed and not yet saved (once saved, she has left by then anyway).
create or replace function public.cover_arrangers_on(p_school uuid, p_section uuid, p_day date, p_leaver uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with sec as (
    select s.class_level_id from public.sections s where s.id = p_section and s.school_id = p_school
  ),
  held as (
    select ra.staff_id, st.user_id
      from public.responsibility_assignments ra
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
      cross join sec
     where ra.school_id = p_school and ra.code = 'arrangement_in_charge'
       and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
       and (st.left_on is null or st.left_on >= p_day)
       and st.id is distinct from p_leaver
       and (ra.class_level_ids is null or sec.class_level_id = any (ra.class_level_ids))
  )
  select h.staff_id from held h where h.user_id is not null
  union
  select st.id from public.staff st
   where not exists (select 1 from held)
     and st.school_id = p_school and st.role = 'principal' and st.user_id is not null
     and (st.left_on is null or st.left_on >= p_day)
     and st.id is distinct from p_leaver
     and not exists (
       select 1 from public.responsibility_assignments r
        where r.school_id = p_school and r.staff_id = st.id and r.code = 'in_charge'
          and r.class_level_ids is not null
          and r.valid_from <= p_day and (r.valid_to is null or r.valid_to >= p_day)
     );
$$;
revoke execute on function public.cover_arrangers_on(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;
comment on function public.cover_arrangers_on(uuid, uuid, date, uuid) is
  'Who arranges substitutions for a Section on a day (Arrangement in-charge for its Class, else the principal), leaving out the leaver named. Called only by staff_leaving_stands() (L7b).';

-- The colleagues a leaver's working files may go to: current staff with a
-- sign-in and no last day, not the admin, not her. The admin's alone; the
-- screen offers exactly these, and choose_files_receiver() accepts only them.
create or replace function public.files_receiver_choices(p_school uuid, p_staff uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id from public.staff st
   where p_school is not null and public.is_admin(p_school)
     and st.school_id = p_school and st.id <> p_staff and st.user_id is not null
     and st.role <> 'admin' and st.left_on is null;
$$;
revoke execute on function public.files_receiver_choices(uuid, uuid) from public, anon;
grant execute on function public.files_receiver_choices(uuid, uuid) to authenticated;
comment on function public.files_receiver_choices(uuid, uuid) is
  'For the school''s admin: the colleagues who may receive a member of staff''s working files (current staff with a sign-in and no last day, not the admin, not the person). L7b.';

create or replace function public.choose_files_receiver(p_school uuid, p_staff uuid, p_receiver uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin chooses who receives a person''s files'
      using errcode = 'insufficient_privilege', hint = 'files_not_admin';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school)
     or (p_receiver is not null and p_receiver not in (select public.files_receiver_choices(p_school, p_staff))) then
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
comment on function public.choose_files_receiver(uuid, uuid, uuid) is
  'The admin chooses the colleague who receives a member of staff''s working files the day after her last day (one of files_receiver_choices()), or clears the choice; refused once they have passed. L7a, #1108; L7b.';

-- ─── §2 the staff list, for the day being typed ────────────────────────────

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
               where c.school_id = p_school and c.leaver_id = p_staff and c.kind = 'class_teacher'
                 and c.section_id = ra.section_id and c.last_change <> 'given_back'
                 and (cs.left_on is null or cs.left_on >= v_next)
               order by c.applied_at desc, c.id limit 1),
             (select array[nx.staff_id] from public.responsibility_assignments nx
                join public.staff st on st.id = nx.staff_id and st.school_id = nx.school_id
               where nx.school_id = p_school and nx.section_id = ra.section_id and nx.code = 'class_teacher'
                 and nx.staff_id <> p_staff and nx.valid_from <= v_next and (nx.valid_to is null or nx.valid_to >= v_next)
                 and (st.left_on is null or st.left_on >= v_next)
               order by nx.valid_from desc, nx.id limit 1),
             '{}'::uuid[])
      from public.responsibility_assignments ra
     where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'class_teacher'
       and ra.valid_from <= v_left and (ra.valid_to is null or ra.valid_to >= v_left)
     order by ra.section_id;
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
    -- (leaver_files_receiver_on()).
    return query
    -- Counted only: the admin never reads a colleague's working files' names.
  select 'files'::text, null::uuid, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array[st.id] from public.staff st
              where st.school_id = p_school and st.user_id = public.leaver_files_receiver_on(p_school, p_staff, v_after)
                and st.id <> p_staff
           ), '{}'::uuid[])
      from public.workspace_documents d
     -- Every one she owns, those in her Deleted list too, as documents_pass_on_leavers() moves them all.
     where d.school_id = p_school and d.owner_id = v_user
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
  'For the school''s admin: what stands on a member of staff after a last day, the day given (the one being typed, before Save) or else the saved one: substitutions, meetings they organise, leave waiting on them, requests to them or they are handling, department jobs and headships (C3), and their classes (handed over or not), Class teacher posts, signatures waiting on them, notices still collecting answers and working files (L7b), each with who takes it on.';

-- The list for the saved day, as the page has read it since 20261123120000.
create or replace function public.staff_leaving_stands(p_school uuid, p_staff uuid)
returns table (
  item text, ref uuid, on_day date, until_day date, title text,
  person_id uuid, group_id uuid, period_id uuid, dept_id uuid, takers uuid[]
)
language sql stable security definer set search_path = '' as $$
  select * from public.staff_leaving_stands(p_school, p_staff, null::date) x
   where x.item in ('substitution', 'meeting', 'leave', 'request', 'handling', 'job', 'head');
$$;
revoke execute on function public.staff_leaving_stands(uuid, uuid) from public, anon;
grant execute on function public.staff_leaving_stands(uuid, uuid) to authenticated;
comment on function public.staff_leaving_stands(uuid, uuid) is
  'For the school''s admin: what stands on a member of staff after their saved last day, the kinds of C3 alone (staff_leaving_stands(school, staff, day) with no day typed). Kept for the page deployed before L7b.';

-- ─── §3 the child list, for the day being typed ────────────────────────────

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
revoke execute on function public.child_leaving_stands(uuid, uuid, date) from public, anon;
grant execute on function public.child_leaving_stands(uuid, uuid, date) to authenticated;
comment on function public.child_leaving_stands(uuid, uuid, date) is
  'For whoever records a child leaving (pupils.admit): what already depends on the child after the day being typed, before Save: his groups (they end), the tests that would refuse the save, notices still waiting on his family, documents being signed for him, meetings that invite him by name, and open requests about him or his family (they go on). It moves nothing (L7b).';
