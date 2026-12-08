-- Only a teacher takes a Section's attendance register for a day, whether
-- named for it or asked to take it (audit phase 4, after B2; decided by
-- Harsh on 8 December 2026).
--
-- WHY THIS EXISTS. name_register_teacher() (20261208100000) let Mrs Sharma,
-- 3-A's Class teacher, or the admin when she named nobody, name anyone on
-- the school's staff with a sign-in, the office and accounts included. Asked
-- "should it be teachers only?", Harsh answered "a", teachers only. Asked
-- next whether "Ask a colleague to take it" should follow the same rule,
-- since its "I'll do it" opened the register to anyone on the staff, "even
-- if they don't normally take it, such as the principal or the office" (his
-- decision of 10 November 2026, #718), he answered "a" again: teachers only
-- for the request too, so both ways in agree. A teacher here is someone on
-- the Teacher kind of account (PGT, TGT, PRT, NTT, PET) or the Principal kind
-- (Principal, Vice Principal, Headmistress, Headmaster, In-charge), whose
-- staff.role is 'teacher' or 'principal': a principal is a teacher with more
-- responsibilities (the owner, 27 November 2026, 20261128000000). The admin
-- was never accepted and still is not; she keeps every register anyway.
--
-- WHAT IT DOES. name_register_teacher() is re-poured from 20261208100000
-- with two changes. The person named must have staff.role 'teacher' or
-- 'principal'. Anyone else is refused with the hint it already gave for
-- someone it does not accept, register_name_staff ("Name a teacher of this
-- school who is still here that day."). And a name counts only while the
-- one named is still a teacher who has not left before that day: Mrs
-- Sharma names Mr Dev for Friday, he moves to the office's kind of account
-- on Wednesday (or his last day is Wednesday), and Mrs Rao, the admin, may
-- then name someone else for Friday, where before she was refused because
-- Mrs Sharma had named someone (register_name_taken). The class attendance
-- page leaves such a name out of "Named so far" the same way
-- (lib/attendance/naming.ts, nameStillCounts). Taking a name away is
-- otherwise unchanged.
-- registers_open_on() (20261208100000), which registers_i_cover() reads, is
-- re-poured with the same rule for each way in: a name, and an "I'll do it"
-- to the Class teacher's or the admin's request, hold the register on their
-- day only while that person is a teacher who has not left before it. Mr
-- Kapoor of the office may still say "I'll do it" to a request someone sent
-- him, and the register stays closed to him; the teacher of its first
-- lesson takes it as on a day nobody holds it. Named on Monday for Friday,
-- or asked for Friday, and moved to the office's kind of account on
-- Wednesday, Mr Dev no longer opens 3-A's register on Friday either. Named
-- for Friday with Wednesday his last day, he could not sign in to use it,
-- and until now his name still kept it from the first lesson's teacher
-- (found in review of #1262, #1264); now it no longer does. A name or a
-- request given before this migration is judged the same way; production
-- holds no school's data yet. Who may be sent a request is unchanged here: the app offers only
-- teachers for one about a register and refuses anyone else before it
-- reaches send_request() (lib/requests/cover.ts, app/actions/requests.ts),
-- and a request that reaches someone else anyway opens nothing.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Both functions keep their names,
-- inputs, columns and hints. The deployed page still offers every
-- colleague; naming one who is not a teacher now shows that refusal's
-- words, and an office colleague who says "I'll do it" finds the register
-- still closed to them.
--
-- The reverse is supabase/reverse/20261208190000_only_teachers_take_the_attendance_register_for_a_day.sql.

set lock_timeout = '10s';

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
    -- A name counts while the one named is a teacher who has not left before
    -- that day, as registers_open_on() holds it: moved to the office's kind
    -- of account, or gone, they are named for nothing (#1262 review).
    v_counts := exists (
      select 1 from public.staff st
      where st.id = v_named.staff_id and st.school_id = v_named.school_id
        and st.role in ('teacher', 'principal')
        and (st.left_on is null or st.left_on >= p_day)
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
  select st.id, st.role, st.left_on, st.user_id into v_staff
  from public.staff st where st.id = p_staff and st.school_id = v_sec.school_id;
  if not found or v_staff.role not in ('teacher', 'principal') or v_staff.user_id is null
     or (v_staff.left_on is not null and v_staff.left_on < p_day) then
    raise exception 'name a teacher of the school who is still here that day'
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
comment on function public.name_register_teacher(uuid, date, uuid) is
  'Names a teacher (staff.role teacher or principal, the Teacher and Principal kinds; Harsh, 8 December 2026) to take a Section''s attendance register on one day (today or the next fourteen, inside its session), or with p_staff null takes the name away: its Class teacher that day, or the admin when the Class teacher named nobody that day who still counts, a teacher not gone before it (audit F-046; #1262). Recorded in the ledger.';
revoke execute on function public.name_register_teacher(uuid, date, uuid) from public, anon;
grant execute on function public.name_register_teacher(uuid, date, uuid) to authenticated;

-- ─── a name opens the register only while the one named is a teacher ────────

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
    -- the first lesson's teacher taking it.
    join public.staff nst
      on nst.id = n.staff_id and nst.school_id = n.school_id and nst.role in ('teacher', 'principal')
    cross join now_in_india t
    where n.day = t.today
      and (nst.left_on is null or nst.left_on >= t.today)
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
comment on function public.registers_open_on(date, time) is
  'For registers_i_cover() only: the Sections whose attendance register is open to the signed-in person on a day only, at a time of that day, and why (named, or asked, each while that person is still a teacher, Harsh 8 December 2026, who has not left before the day, #1264; or first_lesson).';
revoke execute on function public.registers_open_on(date, time) from public, anon, authenticated;
