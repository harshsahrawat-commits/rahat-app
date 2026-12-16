-- Her own absence today needs her reason and her words (#914). Same-day
-- emergency leave (#897, migration 20261121090000) asks someone who can't
-- come today for a reason (Unwell or medical, Family emergency or Other
-- emergency) and a line in her own words, for whoever approves her leave.
-- Only the screens and the server actions insisted on both, so that the app
-- deployed before them kept working while the migration went first; every
-- screen and the Rahat bar now send both. report_absence() now
-- refuses her own absence starting today, while the school offers a kind of
-- leave (a leave_types row not retired), without one of those three reasons
-- (absence_emergency_reason: none, Personal, Training or School duty) or
-- without her words (absence_emergency_words), as ownAbsenceRefusal() in
-- app/[school]/cover/own-absence.ts decides for "Can't come" and the Rahat
-- bar. Whoever marks a colleague absent stays free to leave both out, and a
-- school that offers no kind of leave keeps absences as they were. The rest
-- of the function is 20261216110000's, unchanged.
create or replace function public.report_absence(
  p_school uuid,
  p_staff uuid,
  p_starts date,
  p_ends date,
  p_periods uuid[],
  p_reason text,
  p_key uuid,
  p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id uuid;
  v_source text;
  v_staff record;
  v_periods uuid[];
  v_note text := nullif(btrim(p_note), '');
begin
  if v_me is null then
    raise exception 'only the school''s staff say who is away'
      using errcode = 'insufficient_privilege', hint = 'absence_not_staff';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;
  select a.id into v_id from public.staff_absences a
  where a.school_id = p_school and a.request_key = p_key;
  if found then
    return v_id;
  end if;

  if p_starts is null or p_ends is null
     or p_starts < v_today or p_starts > v_today + 14
     or p_ends < p_starts or p_ends > p_starts + 30 then
    raise exception 'an absence starts today or within 14 days, and lasts at most 31 days'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;

  select st.id, st.role, st.left_on into v_staff
  from public.staff st where st.id = p_staff and st.school_id = p_school;
  if not found or v_staff.role = 'admin' then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'absence_not_staff';
  end if;

  if p_staff = v_me then
    if p_starts >= v_today and exists (
      select 1 from public.leave_types t where t.school_id = p_school and t.retired_at is null
    ) then
      if p_starts > v_today then
        raise exception 'her own day ahead is leave: apply for it on the Leave page'
          using errcode = 'check_violation', hint = 'absence_ahead_is_leave';
      end if;
      -- Today is an emergency: one of its three reasons, and her own words.
      -- A reason Rahat does not know at all is left to absence_reason below.
      if p_reason is null or p_reason in ('personal', 'training', 'school_duty') then
        raise exception 'her own absence today is an emergency: choose unwell, family emergency or other'
          using errcode = 'check_violation', hint = 'absence_emergency_reason';
      end if;
      if v_note is null or v_note !~ '[^[:space:]]' then
        raise exception 'her own absence today is an emergency: write a line about what happened'
          using errcode = 'check_violation', hint = 'absence_emergency_words';
      end if;
    end if;
    v_source := 'self';
  elsif public.arranges_for_staff(p_school, p_staff, p_starts, p_ends) then
    v_source := 'in_charge';
  else
    raise exception 'you do not arrange this teacher''s cover'
      using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
  end if;

  if v_staff.left_on is not null and v_staff.left_on < p_ends then
    raise exception 'the teacher has left the school by then'
      using errcode = 'check_violation', hint = 'absence_after_leaving';
  end if;

  if p_periods is not null then
    v_periods := array(select distinct x from unnest(p_periods) as x where x is not null order by 1);
    if p_starts <> p_ends
       or cardinality(v_periods) = 0
       or cardinality(v_periods) <> cardinality(p_periods)
       or exists (
         select 1 from unnest(v_periods) as x
         where not exists (
           select 1 from public.timetable_periods tp
           join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
           where tp.id = x and tp.school_id = p_school
             and p_starts between s.starts_on and s.ends_on
         )
       ) then
      raise exception 'some periods are chosen for one day only, each once, from that day''s bell times'
        using errcode = 'check_violation', hint = 'absence_periods';
    end if;
  end if;

  if p_reason is not null and p_reason not in ('unwell', 'family_emergency', 'personal', 'training', 'school_duty', 'other') then
    raise exception 'not a reason Rahat knows'
      using errcode = 'check_violation', hint = 'absence_reason';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'what happened is at most 300 characters'
      using errcode = 'check_violation', hint = 'absence_note';
  end if;

  -- Two reports at once for one person wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.staff st where st.id = p_staff for no key update;
  select a.id into v_id from public.staff_absences a
  where a.school_id = p_school and a.request_key = p_key;
  if found then
    return v_id;
  end if;
  if exists (
    select 1 from public.staff_absences a
    where a.staff_id = p_staff and a.school_id = p_school and a.withdrawn_at is null
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(p_starts, p_ends, '[]')
      and (a.period_ids is null or v_periods is null or a.period_ids && v_periods)
  ) then
    raise exception 'already away on some of those days or periods'
      using errcode = 'check_violation', hint = 'absence_already';
  end if;

  insert into public.staff_absences
    (school_id, staff_id, starts_on, ends_on, period_ids, reason, source, reported_by, request_key)
  values
    (p_school, p_staff, p_starts, p_ends, v_periods, p_reason, v_source, v_me, p_key)
  returning id into v_id;

  -- A same-day absence that is leave (the trigger staff_absences_make_leave
  -- has just settled its days) waits for whoever approves her leave to say
  -- paid or without pay, with her reason and her words (#897). A day ahead,
  -- training and school duty are not leave.
  if p_starts <= v_today and coalesce(p_reason, '') not in ('training', 'school_duty') then
    insert into public.leave_emergencies (absence_id, school_id, staff_id, starts_on, ends_on, reason, note)
    values (v_id, p_school, p_staff, p_starts, p_ends, p_reason, v_note);
  end if;

  -- Whoever is away covers nothing then: their covers still to come in the
  -- absence are called off, and those classes need cover again.
  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'substitute_away'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null
     and s.on_date between p_starts and p_ends
     and (v_periods is null or l.period_id = any (v_periods))
     and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');
  return v_id;
end;
$$;
revoke execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text) from public, anon;
grant execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text) to authenticated;
comment on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text) is
  'Records that a member of staff is away: she herself, or whoever arranges cover for her lessons (decision 4a). Today up to 14 days ahead, up to 31 days, or some periods of one day; a reason from a short list. A same-day absence that is leave also records her words for whoever approves her leave, who decides paid or without pay (decide_emergency_pay(); the owner, 20 November 2026). Her own absence starting after today is refused while the school offers a kind of leave: her own day ahead is leave (absence_ahead_is_leave, #1219). Her own absence today, while the school offers a kind of leave, needs one of the three emergency reasons and her words (absence_emergency_reason, absence_emergency_words, #914). A second press with the same key returns the same absence.';

