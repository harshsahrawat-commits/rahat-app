-- Day-by-day substitutes for a leaving teacher's lessons (L6b of
-- docs/leaving-plan.md, moved there from L3; #1106). From the day after
-- Mrs Gupta's last day, each of her lessons nobody has taken over shows on
-- the Substitution page (L3). Until now nobody could be confirmed for one:
-- a substitution always covered an absence. Now whoever arranges
-- substitutions for the lesson's Section can confirm a substitute for a
-- lesson whose teacher has left the school by that day, with every other
-- check confirm_cover() makes; such a substitution has no absence.
--
--   §1 substitutions.absence_id may be empty, for a leaver's lesson only,
--      and a new reason to call one off: her last day moved later.
--   §2 confirm_cover(): a leaver's lesson needs no absence.
--   §3 A last day moved later or cleared calls off the substitutions still
--      to come for the days she is back, as Apply on the notice plan does.
--   §4 Giving her lesson to another teacher in the timetable (or ending
--      it) calls off its substitutes for the days it no longer covers,
--      instead of being refused: the page tells the admin to do just that.
--
-- Everything that reads substitutions by their absence (re-checks, an
-- absence withdrawn, a leave ended early) is unchanged: it finds no
-- leaver's substitution, which is what it should find.

set lock_timeout = '10s';

-- ─── §1 the table ───────────────────────────────────────────────────────────

alter table public.substitutions alter column absence_id drop not null;
comment on column public.substitutions.absence_id is
  'The absence it covers; empty for a lesson whose teacher had left the school by that day (confirm_cover()).';

alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied', 'plan_ended', 'notice_plan', 'teacher_stays'));

-- ─── §2 confirming a substitute ─────────────────────────────────────────────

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
    if found and v_old.staff_id = v_who.id and v_old.kind = v_item.kind then
      return next v_old.id;
      continue;
    end if;
    if found then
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
  'Confirms covers in one call, all or nothing (decision 3a): [{lesson, on_date, kind, staff}]. The caller arranges each lesson''s Section; its teacher is away then, or has left the school by then (no absence behind it); whoever covers is on the staff, present and free in that period. Returns each cover''s id, keeping one already confirmed for the same person and kind.';

-- ─── §3 her last day moved later or cleared ─────────────────────────────────

-- The substitutions confirmed for her lessons, with no absence behind them,
-- on the days she now teaches again are called off. Those of days still
-- after the new last day stand.
create or replace function public.staff_stays_takes_back_substitutions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
begin
  select st.id into v_me from public.staff st where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me,
         cancelled_why = case when v_me is null then 'lesson_ended' else 'teacher_stays' end
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and l.staff_id = new.id and s.school_id = new.school_id
     and s.absence_id is null and s.cancelled_at is null
     and (new.left_on is null or s.on_date <= new.left_on)
     -- Only periods still to come: a substitution taught stays on record and counts (decision 8a).
     and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');
  return null;
end;
$$;
revoke execute on function public.staff_stays_takes_back_substitutions() from public, anon, authenticated, service_role;
comment on function public.staff_stays_takes_back_substitutions() is
  'A last day moved later or cleared: the substitutes confirmed for her lessons in periods still to come on the days she teaches again are called off (teacher_stays).';

create trigger staff_stays_takes_back_substitutions
  after update of left_on on public.staff
  for each row
  when (old.left_on is not null and (new.left_on is null or new.left_on > old.left_on))
  execute function public.staff_stays_takes_back_substitutions();

-- ─── §4 her lesson given to another teacher, or ended ───────────────────────

-- Before lessons_guard() (triggers before an update run in name order): a
-- substitute confirmed for a leaver's lesson, with no absence behind it, is
-- called off for each day the lesson no longer covers as it is saved, so the
-- admin's change is not refused (lesson_has_cover). An absent teacher's
-- substitutes still hold the lesson as before.
create or replace function public.lessons_a_leavers_substitutes_give_way()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
begin
  if not exists (
    select 1 from public.substitutions s
    where s.lesson_id = new.id and s.school_id = new.school_id and s.absence_id is null and s.cancelled_at is null
  ) then
    return new;
  end if;
  select st.id into v_me from public.staff st where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'lesson_ended'
   where s.lesson_id = new.id and s.school_id = new.school_id
     and s.absence_id is null and s.cancelled_at is null
     and (new.staff_id is distinct from old.staff_id
          or s.on_date < new.valid_from
          or (new.valid_to is not null and s.on_date > new.valid_to));
  return new;
end;
$$;
revoke execute on function public.lessons_a_leavers_substitutes_give_way() from public, anon, authenticated, service_role;
comment on function public.lessons_a_leavers_substitutes_give_way() is
  'A leaver''s lesson changed in the timetable: its substitutes with no absence behind them, on the days it no longer covers, are called off (lesson_ended) before lessons_guard() checks the change.';

create trigger lessons_a_leavers_substitutes_give_way
  before update of staff_id, valid_from, valid_to on public.lessons
  for each row
  execute function public.lessons_a_leavers_substitutes_give_way();
