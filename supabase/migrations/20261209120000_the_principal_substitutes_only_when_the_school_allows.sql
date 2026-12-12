-- The database refuses the principal as the substitute while the school's
-- setting says never (audit phase 4, C-2; #1238).
--
-- WHY THIS EXISTS. Harsh decided on 5 December 2026 (audit F-259) that the
-- principal is never the substitute unless the school switches it on
-- (cover_principal, "never" by default, or "last"). Since 8 December the
-- Substitution page and the Rahat bar leave her out of the people they
-- offer (lib/timetable/suggest.ts, choicesFor), but confirm_cover() accepted
-- anyone on the staff: a Substitution page left open from before Mrs Rao
-- switched the setting off could still confirm Mrs Kapoor, the principal.
-- Rahat's pattern is that the database decides who may do what.
--
-- WHAT IT DOES. confirm_cover() is re-poured from 20261201130000 with one
-- more refusal, cover_staff_principal: the person chosen is the principal,
-- as the Substitution page counts her (staff.role 'principal', not in charge
-- of only some Classes that day), and the school's cover_principal is
-- "never" or unset. Only a new choice of her is refused: a lesson she
-- already takes that day may be confirmed again, of either kind (the page
-- still lists her for it), and one of hers called off because the school
-- closed that day may be put back from its card. With the setting on, she
-- can be confirmed.
--
-- REVERSE: supabase/reverse/20261209120000_the_principal_substitutes_only_when_the_school_allows.sql.

set lock_timeout = '10s';

create or replace function public.confirm_cover(p_school uuid, p_items jsonb)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_item record;
  v_l record;
  v_who record;
  v_absence uuid;
  v_left date;
  v_old record;
  v_new uuid;
  v_had boolean;
begin
  if v_me is null then
    raise exception 'only the school''s staff arrange cover'
      using errcode = 'insufficient_privilege', hint = 'cover_not_staff';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object')
     or (select count(*) from jsonb_array_elements(p_items) e)
        <> (select count(distinct (x.lesson, x.on_date))
              from jsonb_to_recordset(p_items) as x(lesson uuid, on_date date)) then
    raise exception 'between 1 and 200 covers, each lesson and date once'
      using errcode = 'check_violation', hint = 'cover_items';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(lesson uuid, on_date date, kind text, staff uuid)
  loop
    select l.id, l.staff_id, l.period_id, l.weekday, l.valid_from, l.valid_to, l.teaching_group_id,
           tp.starts_at, tp.ends_at, g.closed_on
      into v_l
      from public.lessons l
      join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
      join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
     where l.id = v_item.lesson and l.school_id = p_school
     -- The admin changing this lesson's teacher or closing its group at this
     -- moment is waited for (and then refused, or calls this cover off), so
     -- the cover is checked against the lesson as it stands.
     for share of l, g;
    if not found then
      raise exception 'no such lesson'
        using errcode = 'check_violation', hint = 'cover_lesson_unknown';
    end if;
    if not public.arranges_for_lesson(v_l.id) then
      raise exception 'you do not arrange cover for this lesson''s Section'
        using errcode = 'insufficient_privilege', hint = 'cover_not_yours';
    end if;
    if v_item.on_date is null or v_item.on_date < v_today or v_item.on_date > v_today + 14 then
      raise exception 'cover is arranged for today up to 14 days ahead'
        using errcode = 'check_violation', hint = 'cover_when';
    end if;
    if extract(isodow from v_item.on_date) <> v_l.weekday
       or v_item.on_date < v_l.valid_from
       or (v_l.valid_to is not null and v_item.on_date > v_l.valid_to)
       or (v_l.closed_on is not null and v_item.on_date >= v_l.closed_on) then
      raise exception 'the lesson is not taught that day'
        using errcode = 'check_violation', hint = 'cover_lesson_not_that_day';
    end if;
    if v_item.on_date + v_l.ends_at <= v_now then
      raise exception 'that period is over'
        using errcode = 'check_violation', hint = 'cover_past';
    end if;

    select a.id into v_absence
      from public.staff_absences a
     where a.school_id = p_school and a.staff_id = v_l.staff_id
       and v_item.on_date between a.starts_on and a.ends_on
       and (a.period_ids is null or v_l.period_id = any (a.period_ids))
       and (a.withdrawn_at is null
            or (a.withdrawn_at at time zone 'Asia/Kolkata') > v_item.on_date + v_l.starts_at)
     order by a.created_at
     limit 1
     -- "I'm back" pressed at this moment is waited for, and the absence read
     -- again after it, so no cover is saved for a teacher who is in school.
     for share;
    if v_absence is null then
      -- A teacher who has left the school by then, whose lesson nobody has
      -- taken over: a substitute for the day, with no absence behind it.
      -- Her Save of a later last day at this moment is waited for, and her
      -- last day read again after it.
      select st.left_on into v_left
        from public.staff st where st.id = v_l.staff_id and st.school_id = p_school
         for share;
      if v_left is null or v_left >= v_item.on_date then
        raise exception 'the lesson''s teacher is not away then'
          using errcode = 'check_violation', hint = 'cover_teacher_present';
      end if;
    end if;

    if v_item.kind is null or v_item.kind not in ('substitute', 'supervision') then
      raise exception 'a cover is a substitute or supervision'
        using errcode = 'check_violation', hint = 'cover_kind';
    end if;

    select st.id, st.role, st.left_on into v_who
      from public.staff st where st.id = v_item.staff and st.school_id = p_school;
    if not found or v_who.role = 'admin' then
      raise exception 'not a member of this school''s staff'
        using errcode = 'check_violation', hint = 'cover_staff_unknown';
    end if;
    if v_who.left_on is not null and v_who.left_on < v_item.on_date then
      raise exception 'they have left the school by then'
        using errcode = 'check_violation', hint = 'cover_staff_left';
    end if;
    -- Two confirmations at once for one person wait for each other.
    perform 1 from public.staff st where st.id = v_who.id for no key update;
    if v_who.id = v_l.staff_id or exists (
      select 1 from public.staff_absences a
      where a.school_id = p_school and a.staff_id = v_who.id
        and v_item.on_date between a.starts_on and a.ends_on
        and (a.period_ids is null or v_l.period_id = any (a.period_ids))
        and (a.withdrawn_at is null
             or (a.withdrawn_at at time zone 'Asia/Kolkata') > v_item.on_date + v_l.starts_at)
    ) then
      raise exception 'they are away then'
        using errcode = 'check_violation', hint = 'cover_staff_away';
    end if;
    if exists (
      select 1 from public.lessons l2
      join public.teaching_groups g2 on g2.id = l2.teaching_group_id and g2.school_id = l2.school_id
      where l2.school_id = p_school and l2.staff_id = v_who.id
        and l2.weekday = v_l.weekday and l2.period_id = v_l.period_id
        and v_item.on_date >= l2.valid_from and (l2.valid_to is null or v_item.on_date <= l2.valid_to)
        and (g2.closed_on is null or v_item.on_date < g2.closed_on)
    ) or exists (
      select 1 from public.substitutions s2
      join public.lessons l3 on l3.id = s2.lesson_id and l3.school_id = s2.school_id
      where s2.school_id = p_school and s2.staff_id = v_who.id and s2.on_date = v_item.on_date
        and s2.cancelled_at is null and l3.period_id = v_l.period_id and s2.lesson_id <> v_l.id
    ) then
      raise exception 'they teach or cover another class then'
        using errcode = 'check_violation', hint = 'cover_staff_busy';
    end if;

    select s.id, s.staff_id, s.kind into v_old
      from public.substitutions s
     where s.lesson_id = v_l.id and s.on_date = v_item.on_date and s.cancelled_at is null
     for update;
    v_had := found;
    -- The principal is never chosen as the substitute while the school's
    -- setting says never, its default (audit F-259; #1238). "The principal" is
    -- the Substitution page's: someone on the Principal kind of account who is
    -- not in charge of only some Classes that day (isThePrincipal() in
    -- lib/timetable/cover-day.ts). Only a new choice of her is refused: a
    -- lesson she already takes that day may be confirmed again, of either
    -- kind, as the page still lists her for it, and one of hers called off
    -- because the school closed that day may be put back (answer_recheck()).
    if v_who.role = 'principal'
       and not (v_had and v_old.staff_id = v_who.id)
       and not exists (
         select 1 from public.substitutions was
          where was.lesson_id = v_l.id and was.on_date = v_item.on_date
            and was.staff_id = v_who.id and was.cancelled_why = 'school_closed')
       and not exists (
         select 1 from public.responsibility_assignments ra
          where ra.school_id = p_school and ra.staff_id = v_who.id
            and ra.code = 'in_charge' and ra.class_level_ids is not null
            and ra.valid_from <= v_item.on_date
            and (ra.valid_to is null or ra.valid_to >= v_item.on_date))
       and coalesce((select ss.value #>> '{}' from public.school_settings ss
                      where ss.school_id = p_school and ss.key = 'cover_principal'), 'never') = 'never' then
      raise exception 'this school does not ask the principal to substitute'
        using errcode = 'check_violation', hint = 'cover_staff_principal';
    end if;
    if v_had and v_old.staff_id = v_who.id and v_old.kind = v_item.kind then
      return next v_old.id;
      continue;
    end if;
    if v_had then
      update public.substitutions
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'changed'
       where id = v_old.id;
    end if;
    insert into public.substitutions
      (school_id, lesson_id, on_date, absence_id, kind, staff_id, confirmed_by)
    values
      (p_school, v_l.id, v_item.on_date, v_absence, v_item.kind, v_who.id, v_me)
    returning id into v_new;
    return next v_new;
  end loop;
  return;
end;
$$;
revoke execute on function public.confirm_cover(uuid, jsonb) from public, anon;
grant execute on function public.confirm_cover(uuid, jsonb) to authenticated;
comment on function public.confirm_cover(uuid, jsonb) is
  'Confirms covers in one call, all or nothing (decision 3a): [{lesson, on_date, kind, staff}]. The caller arranges each lesson''s Section; its teacher is away then, or has left the school by then (no absence behind it); whoever covers is on the staff, present and free in that period, and the principal only while the school''s cover_principal allows it (audit F-259). Returns each cover''s id, keeping one already confirmed for the same person and kind.';
