-- Reverse of migration 20261201130000_substitute_for_a_leaver.sql: nobody
-- can confirm a substitute for a leaving teacher's lesson any more, and a
-- last day moved later, or a change in the timetable, no longer calls one
-- off.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing is deleted. A substitution is write-once, so the
-- reverse cannot run while any substitution has no absence behind it, or was
-- called off because her last day moved later (those have none either): it stops and names how many.
-- Those rows are kept; settle them with the owner before going back.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

do $$
declare
  v_n bigint;
begin
  select count(*) into v_n from public.substitutions where absence_id is null;
  if v_n > 0 then
    raise exception '% substitutions belong to a leaver''s lessons; the reverse would have to change them', v_n;
  end if;
end;
$$;

drop trigger lessons_a_leavers_substitutes_give_way on public.lessons;
drop function public.lessons_a_leavers_substitutes_give_way();
drop trigger staff_stays_takes_back_substitutions on public.staff;
drop function public.staff_stays_takes_back_substitutions();

-- confirm_cover() as migration 20261115060000 made it.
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
      raise exception 'the lesson''s teacher is not away then'
        using errcode = 'check_violation', hint = 'cover_teacher_present';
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
  'Confirms covers in one call, all or nothing (decision 3a): [{lesson, on_date, kind, staff}]. The caller arranges each lesson''s Section; its teacher is away then; whoever covers is on the staff, present and free in that period. Returns each cover''s id, keeping one already confirmed for the same person and kind.';

alter table public.substitutions alter column absence_id set not null;
comment on column public.substitutions.absence_id is null;

-- recheck_covers() and answer_recheck() as migration 20261121150000 made them.

create or replace function public.recheck_covers(p_school uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_raised int;
  v_withdrawn int;
  v_lapsed int;
  v_back int;
  v_back_withdrawn int;
begin
  -- A live cover whose period has not ended, on a day the calendar now
  -- closes for its lesson: ask whoever arranges it, unless a card is open or
  -- they already chose to keep it.
  insert into public.recheck_cards (school_id, change_kind, flow, substitution_id, on_date, step)
  select s.school_id, 'day', 'cover', s.id, s.on_date, 'call_off'
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where s.school_id = p_school and s.cancelled_at is null
     and s.on_date + tp.ends_at > v_now
     and public.calendar_closes_lesson(s.lesson_id, s.on_date)
     and not exists (
       select 1 from public.recheck_cards c
        where c.substitution_id = s.id and c.step = 'call_off' and c.state in ('open', 'kept'))
  on conflict (substitution_id, step) where state = 'open' do nothing;
  get diagnostics v_raised = row_count;

  -- An open Call off whose cover ended another way, whose day is open again,
  -- or whose period passed with nobody answering: nothing left to ask.
  update public.recheck_cards c
     set state = 'withdrawn', closed_at = now()
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where c.school_id = p_school and c.state = 'open' and c.step = 'call_off'
     and s.id = c.substitution_id and s.school_id = c.school_id
     and (s.cancelled_at is not null
          or s.on_date + tp.ends_at <= v_now
          or not public.calendar_closes_lesson(s.lesson_id, s.on_date));
  get diagnostics v_withdrawn = row_count;

  -- A kept cover whose day is open again: the choice was about a closure
  -- that is gone, so a later one asks again. A kept card for a day gone by
  -- stays as it is, so the cards asked about here do not grow with time.
  update public.recheck_cards c
     set state = 'lapsed', closed_at = now()
    from public.substitutions s
   where c.school_id = p_school and c.state = 'kept' and c.step = 'call_off'
     and c.on_date >= v_now::date
     and s.id = c.substitution_id and s.school_id = c.school_id
     and not public.calendar_closes_lesson(s.lesson_id, s.on_date);
  get diagnostics v_lapsed = row_count;

  -- A cover called off because the school was closed, whose day is open
  -- again, its lesson still taught that day, its period still to come, its
  -- teacher still away, and no cover arranged for that lesson and day since:
  -- offer it back, once. The lesson is taught that day as confirm_cover()
  -- asks it before it raises cover_lesson_not_that_day: its weekday, within
  -- its dates, its group not closed by then. Its teacher is still away as
  -- confirm_cover() asks it before it raises cover_teacher_present: the
  -- absence the cover was arranged for stands, and it is the absence of the
  -- teacher the lesson names now, since the admin can give a lesson not yet
  -- taught to another teacher in place (changeLesson()). An absence's days
  -- and periods, and a lesson's day and period, never change. A lesson the
  -- admin ended or gave to someone else meanwhile is not offered back, since
  -- Put back would be refused every time. A cover
  -- arranged since, standing or called off, speaks for the lesson instead,
  -- so a cover the in-charge replaced is never offered back, and one lesson
  -- never gets two cards. One cover stands per lesson and day
  -- (substitutions_live_uq), so one arranged since was confirmed at or after
  -- this one was called off, as the cover news reads it (news.ts).
  insert into public.recheck_cards (school_id, change_kind, flow, substitution_id, on_date, step)
  select s.school_id, 'day', 'cover', s.id, s.on_date, 'put_back'
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.staff_absences a on a.id = s.absence_id and a.school_id = s.school_id
   where s.school_id = p_school and s.cancelled_why = 'school_closed'
     and s.on_date + tp.starts_at > v_now
     and extract(isodow from s.on_date) = l.weekday
     and s.on_date >= l.valid_from
     and (l.valid_to is null or s.on_date <= l.valid_to)
     and (g.closed_on is null or s.on_date < g.closed_on)
     and a.withdrawn_at is null
     and a.staff_id = l.staff_id
     and not public.calendar_closes_lesson(s.lesson_id, s.on_date)
     and not exists (
       select 1 from public.substitutions live
        where live.lesson_id = s.lesson_id and live.on_date = s.on_date and live.id <> s.id
          and (live.cancelled_at is null or live.confirmed_at >= s.cancelled_at))
     and not exists (
       select 1 from public.recheck_cards c
        where c.substitution_id = s.id and c.step = 'put_back' and c.state in ('open', 'done', 'kept'))
  on conflict (substitution_id, step) where state = 'open' do nothing;
  get diagnostics v_back = row_count;

  -- An open Put back whose day closed again, whose lesson is no longer
  -- taught that day, whose lesson someone now covers or had a cover
  -- arranged since, whose teacher is back or no longer teaches the lesson,
  -- or whose period has begun.
  update public.recheck_cards c
     set state = 'withdrawn', closed_at = now()
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.staff_absences a on a.id = s.absence_id and a.school_id = s.school_id
   where c.school_id = p_school and c.state = 'open' and c.step = 'put_back'
     and s.id = c.substitution_id and s.school_id = c.school_id
     and (s.on_date + tp.starts_at <= v_now
          or extract(isodow from s.on_date) <> l.weekday
          or s.on_date < l.valid_from
          or (l.valid_to is not null and s.on_date > l.valid_to)
          or (g.closed_on is not null and s.on_date >= g.closed_on)
          or a.withdrawn_at is not null
          or a.staff_id <> l.staff_id
          or public.calendar_closes_lesson(s.lesson_id, s.on_date)
          or exists (
            select 1 from public.substitutions live
             where live.lesson_id = s.lesson_id and live.on_date = s.on_date and live.id <> s.id
               and (live.cancelled_at is null or live.confirmed_at >= s.cancelled_at)));
  get diagnostics v_back_withdrawn = row_count;

  return jsonb_build_object(
    'raised', v_raised, 'withdrawn', v_withdrawn + v_back_withdrawn, 'lapsed', v_lapsed, 'offered_back', v_back);
end;
$$;
revoke execute on function public.recheck_covers(uuid) from public, anon, authenticated, service_role;
comment on function public.recheck_covers(uuid) is
  'Works out a school''s cards for covers on days the calendar closes, from the covers and the calendar as they stand: raised once, withdrawn or lapsed when what raised them is gone, and a cover called off for a closure offered back when the day opens again.';

create or replace function public.answer_recheck(p_card uuid, p_choice text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_me uuid;
  v_new uuid;
begin
  select c.id, c.school_id, c.step, c.state, s.id as cover_id, s.lesson_id, s.on_date, s.kind, s.staff_id,
         s.cancelled_at, tp.starts_at, tp.ends_at, l.weekday, l.valid_from, l.valid_to, g.closed_on,
         l.staff_id as teacher_id, a.staff_id as away_id, a.withdrawn_at as back_at
    into v
    from public.recheck_cards c
    join public.substitutions s on s.id = c.substitution_id and s.school_id = c.school_id
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.staff_absences a on a.id = s.absence_id and a.school_id = s.school_id
   where c.id = p_card
   for update of c;
  if not found then
    raise exception 'no such card'
      using errcode = 'check_violation', hint = 'recheck_unknown';
  end if;
  v_me := public.my_staff_id(v.school_id);
  if v_me is null then
    raise exception 'no such card'
      using errcode = 'check_violation', hint = 'recheck_unknown';
  end if;
  if not public.arranges_for_lesson(v.lesson_id) then
    raise exception 'you do not arrange cover for this lesson''s Section'
      using errcode = 'insufficient_privilege', hint = 'cover_not_yours';
  end if;
  if p_choice is null or p_choice not in ('keep', v.step) then
    raise exception 'not an answer this card takes'
      using errcode = 'check_violation', hint = 'recheck_choice';
  end if;
  if v.state <> 'open' then
    raise exception 'this card is no longer open'
      using errcode = 'check_violation', hint = 'recheck_closed';
  end if;

  if p_choice = 'call_off' then
    if v.cancelled_at is not null or not public.calendar_closes_lesson(v.lesson_id, v.on_date) then
      raise exception 'this card is no longer open'
        using errcode = 'check_violation', hint = 'recheck_closed';
    end if;
    if v.on_date + v.ends_at <= (now() at time zone 'Asia/Kolkata') then
      raise exception 'that period is over'
        using errcode = 'check_violation', hint = 'cover_past';
    end if;
    -- Only while it still stands: one called off another way since the card
    -- was read keeps its own reason.
    update public.substitutions
       set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'school_closed'
     where id = v.cover_id and cancelled_at is null;
    if not found then
      raise exception 'this card is no longer open'
        using errcode = 'check_violation', hint = 'recheck_closed';
    end if;
  elsif p_choice = 'put_back' then
    -- What recheck_covers() would withdraw the card for, asked again here:
    -- the clock runs hourly, confirm_cover() would quietly replace a cover
    -- someone arranged on the Cover page meanwhile, and a cover arranged and
    -- called off meanwhile was the in-charge's later choice for the lesson.
    -- A lesson no longer taught that day, and a teacher back or no longer
    -- teaching the lesson, are settled here too, rather than by
    -- confirm_cover()'s cover_lesson_not_that_day or cover_teacher_present,
    -- so the card reads as settled and the screen leaves it out.
    if public.calendar_closes_lesson(v.lesson_id, v.on_date)
       or v.on_date + v.starts_at <= (now() at time zone 'Asia/Kolkata')
       or extract(isodow from v.on_date) <> v.weekday
       or v.on_date < v.valid_from
       or (v.valid_to is not null and v.on_date > v.valid_to)
       or (v.closed_on is not null and v.on_date >= v.closed_on)
       or v.back_at is not null
       or v.away_id <> v.teacher_id
       or exists (
         select 1 from public.substitutions live
          where live.lesson_id = v.lesson_id and live.on_date = v.on_date and live.id <> v.cover_id
            and (live.cancelled_at is null or live.confirmed_at >= v.cancelled_at)) then
      raise exception 'this card is no longer open'
        using errcode = 'check_violation', hint = 'recheck_closed';
    end if;
    select x into v_new
      from public.confirm_cover(
        v.school_id,
        jsonb_build_array(jsonb_build_object('lesson', v.lesson_id, 'on_date', v.on_date, 'kind', v.kind, 'staff', v.staff_id))
      ) x;
  end if;

  update public.recheck_cards
     set state = case when p_choice = 'keep' then 'kept' else 'done' end,
         answered_at = now(), answered_by = v_me
   where id = v.id;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v.school_id, v_me, 'substitution', v.cover_id, 'recheck.' || p_choice,
          jsonb_build_object('card', v.id, 'step', v.step, 'on_date', v.on_date, 'put_back_as', v_new));
  return v_new;
end;
$$;
revoke execute on function public.answer_recheck(uuid, text) from public, anon;
grant execute on function public.answer_recheck(uuid, text) to authenticated;
comment on function public.answer_recheck(uuid, text) is
  'Answers a card by whoever arranges cover for its lesson: call_off (the cover is called off as school_closed), put_back (the cover is confirmed again through confirm_cover()) or keep. Recorded in the ledger.';
