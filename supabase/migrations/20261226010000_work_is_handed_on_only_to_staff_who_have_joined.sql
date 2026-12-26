-- Rahat hands work on only to someone whose joining day has come (#1616).
--
-- WHY THIS EXISTS. Mrs Iyer, 4-B's Class teacher from 4 January, is added on
-- 28 December. Until her joining day she sees no child (the owner, 22 December
-- 2026, #1580), but four places where Rahat itself picks the next person
-- checked only the last day, so a signature, a notice's answers or 4-B's
-- attendance register could wait with her while someone at work could act.
--
-- WHAT IT DOES. Each of these now counts a person from their joining day as
-- well as to their last day; no joining day saved means already at work.
--   1. signing_place_next_holder(): the next Class teacher and the other
--      principal. The admin, its last resort, is taken as before: the admin
--      account is open from the day it is set up (#1580).
--   2. notice_next_holders(): who holds a leaver's notice still collecting
--      answers. The admin holds it as well, as before.
--   3. pattern_telling_class_teacher(): the Class teacher asked about a line
--      Rahat noticed about a child.
--   4. registers_open_on(): the teacher named for the day and the one who
--      took on a request to take the attendance register, so until then
--      neither keeps it from the first lesson's teacher.
--   5. name_register_teacher(): keeps in step with 4. A teacher is named only
--      for a day from their joining day on, and a name that opens nothing no
--      longer stops the admin naming someone else.
-- Everything else in the five is word for word what it was (20261201150000,
-- 20261223095000 with houses, clubs and teams, 20261214070000 and 20261208190000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Same functions, same inputs, answers
-- and hints.
--
-- REVERSE: supabase/reverse/20261226010000_work_is_handed_on_only_to_staff_who_have_joined.sql.

set lock_timeout = '10s';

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
       and (nst.joined_on is null or nst.joined_on <= p_on)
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
       and (st.joined_on is null or st.joined_on <= p_on)
     order by st.created_at, st.id limit 1;
    if v_next is not null then
      return v_next;
    end if;
  end if;
  -- Never the leaver herself (once her day is saved, she has left by then anyway).
  -- The admin's own joining day is not asked for: the account is open from the
  -- day it is set up (#1580), and somebody has to be able to sign.
  select st.user_id into v_next from public.staff st
   where st.school_id = x.school_id and st.role = 'admin' and st.user_id is not null and st.id <> v_staff
     and (st.left_on is null or st.left_on >= p_on)
   order by st.created_at, st.id limit 1;
  return v_next;
end;
$$;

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
   where h.staff_id is distinct from n.sender and (st.left_on is null or st.left_on >= p_on)
     and (st.joined_on is null or st.joined_on <= p_on);
$$;

create or replace function public.pattern_telling_class_teacher(s uuid, p_student uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select st.user_id
    from public.enrollments e
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.responsibility_assignments ra
      on ra.school_id = e.school_id and ra.section_id = e.section_id and ra.code = 'class_teacher'
     and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
   where e.school_id = s and e.student_id = p_student
     and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
     and st.user_id is not null
     and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
     and (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
   order by ra.valid_from desc, ra.id
   limit 1;
$$;

create or replace function public.registers_open_on(p_day date, p_clock time)
returns table (section_id uuid, day date, why text)
language sql stable security definer set search_path = '' as $$
  with now_in_india as (select p_day as today, p_clock as clock),
  me as (select m.staff_id, m.school_id from public.my_staffing() m),
  -- Each lesson a Section has today, with whoever is there to teach it: the
  -- substitute when one stands, else the lesson's teacher unless she is away.
  todays as (
    select gs.section_id, l.school_id, tp.starts_at,
           coalesce(sub.staff_id, l.staff_id) as teacher
    from public.lessons l
    cross join now_in_india n
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    left join public.substitutions sub
      on sub.lesson_id = l.id and sub.school_id = l.school_id and sub.on_date = n.today and sub.cancelled_at is null
    where l.school_id in (select me.school_id from me)
      and l.weekday = extract(isodow from n.today)
      and n.today >= l.valid_from and (l.valid_to is null or n.today <= l.valid_to)
      and (g.closed_on is null or g.closed_on > n.today)
      and (
        sub.id is not null
        or not exists (
          select 1 from public.staff_absences a
          where a.school_id = l.school_id and a.staff_id = l.staff_id and a.withdrawn_at is null
            and n.today between a.starts_on and a.ends_on
            and (a.period_ids is null or l.period_id = any(a.period_ids))
        )
      )
  ),
  firsts as (
    select t.*, min(t.starts_at) over (partition by t.section_id) as first_at from todays t
  ),
  -- Whoever holds a Section's register today besides its keepers: a teacher
  -- named for the day (§1), and a teacher who took on ("I'll do it") a
  -- cover request about today's register that the Section's Class teacher or
  -- the school's admin sent (#718, F-046; teachers only, Harsh, 8 December
  -- 2026).
  held as (
    select n.section_id, n.school_id, n.staff_id, null::uuid as accepted_by, 'named'::text as why
    from public.register_named_teachers n
    -- Only while the one named is still a teacher (Harsh, 8 December 2026)
    -- who has not left before the day: named, then moved to the office's
    -- kind of account or gone, they no longer hold it, and nor does it stop
    -- the first lesson's teacher taking it. The same before their joining
    -- day (#1616), for the one asked as well.
    join public.staff nst
      on nst.id = n.staff_id and nst.school_id = n.school_id and nst.role in ('teacher', 'principal')
    cross join now_in_india t
    where n.day = t.today
      and (nst.left_on is null or nst.left_on >= t.today)
      and (nst.joined_on is null or nst.joined_on <= t.today)
    union all
    select r.about_section_id, r.school_id, rr.staff_id, rr.accepted_by, 'asked'::text
    from public.requests r
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    -- Only while the one who took it on is a teacher (Harsh, 8 December 2026)
    -- who has not left before the day: the office's "I'll do it" opens
    -- nothing, and a teacher moved to the office's kind of account, or gone,
    -- no longer holds it.
    join public.staff ast
      on ast.id = rr.staff_id and ast.school_id = rr.school_id and ast.role in ('teacher', 'principal')
    cross join now_in_india t
    where r.closes_by = 'register'
      and (ast.left_on is null or ast.left_on >= t.today)
      and (ast.joined_on is null or ast.joined_on <= t.today)
      and r.kind = 'task'
      and r.state in ('open', 'done')
      and r.about_section_id is not null
      and r.about_on = t.today
      and rr.kind = 'staff'
      and rr.accepted_at is not null
      and r.asker_kind = 'staff'
      and (
        exists (
          select 1 from public.staff st
          where st.id = r.asker_staff_id and st.school_id = r.school_id and st.role = 'admin'
        )
        or exists (
          select 1 from public.responsibility_assignments ra
          where ra.school_id = r.school_id and ra.section_id = r.about_section_id
            and ra.code = 'class_teacher' and ra.staff_id = r.asker_staff_id
            and ra.valid_from <= r.about_on and (ra.valid_to is null or ra.valid_to >= r.about_on)
        )
      )
  )
  -- Named for today, or a cover request taken on, by the person.
  select h.section_id, t.today, h.why
  from held h
  join me on me.staff_id = h.staff_id and me.school_id = h.school_id
  cross join now_in_india t
  where h.why = 'named' or h.accepted_by = (select auth.uid())
  union
  -- The first teacher to teach the Section today, once her lesson has begun,
  -- while nobody else has marked a child there today and nobody else holds
  -- the register today: once someone is named or took it on, it is theirs
  -- (F-266: "once nobody was named and it is still not taken").
  select f.section_id, t.today, 'first_lesson'::text
  from firsts f
  join me on me.staff_id = f.teacher and me.school_id = f.school_id
  cross join now_in_india t
  where f.starts_at = f.first_at
    and t.clock >= f.starts_at
    and not exists (
      select 1 from public.attendance a
      where a.section_id = f.section_id and a.school_id = f.school_id and a.day = t.today
        and a.marked_by is distinct from me.staff_id
    )
    and not exists (
      select 1 from held h
      where h.section_id = f.section_id and h.school_id = f.school_id and h.staff_id is distinct from me.staff_id
    );
$$;

create or replace function public.name_register_teacher(p_section uuid, p_day date, p_staff uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_sec record;
  v_me uuid;
  v_admin boolean;
  v_class_teacher boolean;
  v_named public.register_named_teachers%rowtype;
  v_by_admin boolean;
  v_had boolean;
  v_counts boolean;
  v_staff record;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to name a teacher' using errcode = 'insufficient_privilege', hint = 'register_name_sign_in';
  end if;
  select sec.id, sec.school_id, s.starts_on, s.ends_on into v_sec
  from public.sections sec
  join public.academic_sessions s on s.id = sec.session_id and s.school_id = sec.school_id
  where sec.id = p_section;
  v_me := case when found then public.my_staff_id(v_sec.school_id) end;
  if v_me is null then
    raise exception 'that Section is not within your reach' using errcode = 'insufficient_privilege', hint = 'register_name_not_yours';
  end if;
  v_admin := public.is_admin(v_sec.school_id);
  v_class_teacher := exists (
    select 1 from public.responsibility_assignments ra
    where ra.school_id = v_sec.school_id and ra.section_id = p_section and ra.code = 'class_teacher'
      and ra.staff_id = v_me
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
  );
  if not v_admin and not v_class_teacher then
    raise exception 'only the Class teacher or the admin names a teacher for the register'
      using errcode = 'insufficient_privilege', hint = 'register_name_not_yours';
  end if;
  if p_day is null or p_day < v_today or p_day > v_today + 14 or p_day < v_sec.starts_on or p_day > v_sec.ends_on then
    raise exception 'a teacher is named for today or one of the next fourteen days of the session'
      using errcode = 'check_violation', hint = 'register_name_day';
  end if;

  select n.* into v_named from public.register_named_teachers n
  where n.section_id = p_section and n.day = p_day for update;
  v_had := found;
  if v_had then
    v_by_admin := exists (
      select 1 from public.staff st where st.id = v_named.named_by and st.school_id = v_named.school_id and st.role = 'admin'
    );
    -- A name counts while the one named is a teacher who has joined by that
    -- day (#1616) and has not left before it, as registers_open_on() holds it: moved to the office's kind
    -- of account, or gone, they are named for nothing (#1262 review).
    v_counts := exists (
      select 1 from public.staff st
      where st.id = v_named.staff_id and st.school_id = v_named.school_id
        and st.role in ('teacher', 'principal')
        and (st.left_on is null or st.left_on >= p_day)
        and (st.joined_on is null or st.joined_on <= p_day)
    );
    -- The admin names a teacher only when the Class teacher named nobody who
    -- still counts.
    if not v_class_teacher and not v_by_admin and v_counts then
      raise exception 'the Class teacher already named a teacher for that day'
        using errcode = 'check_violation', hint = 'register_name_taken';
    end if;
  end if;

  if p_staff is null then
    if v_had then
      delete from public.register_named_teachers n where n.id = v_named.id;
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_sec.school_id, v_me, 'section', p_section, 'register.unnamed',
              jsonb_build_object('day', p_day, 'staff_id', v_named.staff_id));
    end if;
    return;
  end if;

  -- A teacher, on the Teacher or the Principal kind of account (Harsh, 8 December 2026), who
  -- can sign in and open it: a member of staff with no sign-in never could. Never the admin.
  select st.id, st.role, st.left_on, st.joined_on, st.user_id into v_staff
  from public.staff st where st.id = p_staff and st.school_id = v_sec.school_id;
  if not found or v_staff.role not in ('teacher', 'principal') or v_staff.user_id is null
     or (v_staff.left_on is not null and v_staff.left_on < p_day)
     or (v_staff.joined_on is not null and v_staff.joined_on > p_day) then
    raise exception 'name a teacher of the school who works there that day'
      using errcode = 'check_violation', hint = 'register_name_staff';
  end if;
  if p_staff = v_me then
    raise exception 'name someone else' using errcode = 'check_violation', hint = 'register_name_self';
  end if;

  insert into public.register_named_teachers (school_id, section_id, day, staff_id, named_by)
  values (v_sec.school_id, p_section, p_day, p_staff, v_me)
  on conflict (section_id, day) do update
    set staff_id = excluded.staff_id, named_by = excluded.named_by, named_at = now();
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_sec.school_id, v_me, 'section', p_section, 'register.named',
          jsonb_build_object('day', p_day, 'staff_id', p_staff));
end;
$$;
