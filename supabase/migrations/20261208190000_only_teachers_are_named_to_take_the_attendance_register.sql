-- Only a teacher is named to take a Section's attendance register for a day
-- (audit phase 4, after B2; decided by Harsh on 8 December 2026).
--
-- WHY THIS EXISTS. name_register_teacher() (20261208100000) let Mrs Sharma,
-- 3-A's Class teacher, or the admin when she named nobody, name anyone on
-- the school's staff with a sign-in, the office and accounts included. Asked
-- "should it be teachers only?", Harsh answered "a", teachers only. A
-- teacher here is someone on the Teacher kind of account (PGT, TGT, PRT,
-- NTT, PET) or the Principal kind (Principal, Vice Principal, Headmistress,
-- Headmaster, In-charge), whose staff.role is 'teacher' or 'principal': a
-- principal is a teacher with more responsibilities (the owner, 27 November
-- 2026, 20261128000000). The admin was never accepted and still is not.
--
-- WHAT IT DOES. name_register_teacher() is re-poured from 20261208100000
-- with one change: the person named must have staff.role 'teacher' or
-- 'principal'. Anyone else is refused with the hint it already gave for
-- someone it does not accept, register_name_staff ("Name a teacher of this
-- school who is still here that day."). Taking a name away is unchanged.
-- A name given before this migration stays as it was given; production
-- holds no school's data yet.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The function keeps its name, inputs
-- and hints. The deployed page still offers every colleague; naming one who
-- is not a teacher now shows that refusal's words.
--
-- The reverse is supabase/reverse/20261208190000_only_teachers_are_named_to_take_the_attendance_register.sql.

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
    -- The admin names a teacher only when the Class teacher named nobody.
    if not v_class_teacher and not v_by_admin then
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
  'Names a teacher (staff.role teacher or principal, the Teacher and Principal kinds; Harsh, 8 December 2026) to take a Section''s attendance register on one day (today or the next fourteen, inside its session), or with p_staff null takes the name away: its Class teacher that day, or the admin when the Class teacher named nobody that day (audit F-046). Recorded in the ledger.';
revoke execute on function public.name_register_teacher(uuid, date, uuid) from public, anon;
grant execute on function public.name_register_teacher(uuid, date, uuid) to authenticated;
