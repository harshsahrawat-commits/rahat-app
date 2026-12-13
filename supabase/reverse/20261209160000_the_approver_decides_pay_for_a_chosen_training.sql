-- Reverse of 20261209160000_the_approver_decides_pay_for_a_chosen_training.sql:
-- apply_leave() and decide_leave() as 20261117060000 made them, and
-- staff_leaves without its reason. A training approved as unpaid leave stays
-- Leave without pay; only the mark that it was a training goes.

drop function public.decide_leave(uuid, boolean, text, boolean);
drop function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid, text);

alter table public.staff_leaves drop constraint staff_leaves_reason_check;
alter table public.staff_leaves drop column reason;


-- Applies for leave, or records it. She herself applies for today up to a
-- year ahead, and it waits for whoever approves her leave; the principal's
-- own, with nobody to approve it, is approved at once. Anyone else nobody
-- approves (a school with no principal on Rahat yet) waits until the admin
-- gives someone Leave approver. Whoever approves her leave may record one for her, from a month
-- back up to a year ahead, already approved (a driver who never signs in).
-- A second press with the same key returns the same leave.
create or replace function public.apply_leave(
  p_school uuid,
  p_staff uuid,
  p_type uuid,
  p_starts date,
  p_ends date,
  p_half text,
  p_note text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id uuid;
  v_staff record;
  v_source text;
  v_state text;
  v_note text := nullif(btrim(p_note), '');
begin
  if v_me is null then
    raise exception 'only the school''s staff apply for leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'leave_key';
  end if;
  select l.id into v_id from public.staff_leaves l
  where l.school_id = p_school and l.request_key = p_key;
  if found then
    return v_id;
  end if;

  select st.id, st.role, st.left_on into v_staff
  from public.staff st where st.id = p_staff and st.school_id = p_school;
  if not found or v_staff.role = 'admin' then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'leave_not_staff';
  end if;

  if p_staff = v_me then
    v_source := 'applied';
    v_state := case
      when exists (select 1 from public.leave_approvers(p_school, p_staff, v_today)) then 'applied'
      when v_staff.role = 'principal' and not exists (
        select 1 from public.responsibility_assignments ra
        where ra.school_id = p_school and ra.staff_id = p_staff and ra.code = 'in_charge'
          and ra.class_level_ids is not null
          and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
      ) then 'approved'
      else 'applied'
    end;
  elsif v_me in (select public.leave_approvers(p_school, p_staff, v_today)) then
    v_source := 'recorded';
    v_state := 'approved';
  else
    raise exception 'you do not approve this person''s leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;

  if p_starts is null or p_ends is null or p_ends < p_starts or p_ends > p_starts + 365
     or p_starts > v_today + 366
     or p_starts < v_today - (case when v_source = 'recorded' then 31 else 0 end) then
    raise exception 'leave starts today or within a year (an approver may record one from a month back), and lasts at most a year'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  if p_half is not null and (p_half not in ('first', 'second') or p_starts <> p_ends) then
    raise exception 'half a day is the first or the second half of one day'
      using errcode = 'check_violation', hint = 'leave_half';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'a note is at most 300 characters'
      using errcode = 'check_violation', hint = 'leave_note';
  end if;
  if not exists (
    select 1 from public.leave_types t
    where t.id = p_type and t.school_id = p_school and t.retired_at is null
  ) then
    raise exception 'not one of the school''s leave types'
      using errcode = 'check_violation', hint = 'leave_type';
  end if;
  if v_staff.left_on is not null and v_staff.left_on < p_ends then
    raise exception 'the person has left the school by then'
      using errcode = 'check_violation', hint = 'leave_after_leaving';
  end if;

  -- Two applications at once for one person wait for each other; a second
  -- press that waited finds the first one's row.
  perform 1 from public.staff st where st.id = p_staff for no key update;
  select l.id into v_id from public.staff_leaves l
  where l.school_id = p_school and l.request_key = p_key;
  if found then
    return v_id;
  end if;
  if exists (
    select 1 from public.staff_leaves l
    where l.staff_id = p_staff and l.school_id = p_school and l.state in ('applied', 'approved')
      and daterange(l.starts_on, least(l.ends_on, coalesce(l.back_on - 1, l.ends_on)), '[]') && daterange(p_starts, p_ends, '[]')
  ) then
    raise exception 'already on leave, or waiting for leave, on some of those days'
      using errcode = 'check_violation', hint = 'leave_overlap';
  end if;
  if v_state = 'approved' and exists (
    select 1 from public.staff_absences a
    where a.staff_id = p_staff and a.school_id = p_school and a.withdrawn_at is null
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(p_starts, p_ends, '[]')
  ) then
    raise exception 'already marked away on some of those days'
      using errcode = 'check_violation', hint = 'leave_already_away';
  end if;

  insert into public.staff_leaves
    (school_id, staff_id, leave_type_id, starts_on, ends_on, half, note, source, state,
     applied_by, decided_by, decided_at, request_key)
  values
    (p_school, p_staff, p_type, p_starts, p_ends, p_half, v_note, v_source, v_state,
     v_me,
     case when v_state = 'approved' then v_me end,
     case when v_state = 'approved' then now() end,
     p_key)
  returning id into v_id;

  if v_state = 'approved' then
    perform public.leave_make_absence(v_id, v_me);
  end if;
  return v_id;
end;
$$;
revoke execute on function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid) from public, anon;
grant execute on function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid) to authenticated;
comment on function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid) is
  'Applies for leave (she herself, today up to a year ahead; it waits for whoever approves her leave), or records it for someone (an approver, from a month back; approved at once). A second press with the same key returns the same leave (the owner, 17 November 2026).';

-- Whoever approves her leave today approves or declines her application,
-- the first of them to decide settling it. Approved, it is an absence at
-- once. Declined, it carries an optional reason, which she reads.
create or replace function public.decide_leave(p_leave uuid, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  if v_me not in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today)) then
    raise exception 'you do not approve this person''s leave'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.state <> 'applied' then
    raise exception 'it has already been decided or taken back'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if p_approve is null or (v_reason is not null and (p_approve or char_length(v_reason) > 300)) then
    raise exception 'a reason goes with a decline, in at most 300 characters'
      using errcode = 'check_violation', hint = 'leave_reason';
  end if;

  if p_approve then
    if v_l.ends_on < v_today then
      raise exception 'that leave is over; record it instead'
        using errcode = 'check_violation', hint = 'leave_when';
    end if;
    perform 1 from public.staff st where st.id = v_l.staff_id for no key update;
    -- As apply_leave() checks: a sick day's leave may have come since she
    -- applied, and one day never counts twice.
    if exists (
      select 1 from public.staff_leaves o
      where o.staff_id = v_l.staff_id and o.school_id = v_l.school_id and o.id <> v_l.id
        and o.state in ('applied', 'approved')
        and daterange(o.starts_on, least(o.ends_on, coalesce(o.back_on - 1, o.ends_on)), '[]') && daterange(v_l.starts_on, v_l.ends_on, '[]')
    ) then
      raise exception 'already on leave, or waiting for leave, on some of those days'
        using errcode = 'check_violation', hint = 'leave_overlap';
    end if;
    if exists (
      select 1 from public.staff_absences a
      where a.staff_id = v_l.staff_id and a.school_id = v_l.school_id and a.withdrawn_at is null
        and daterange(a.starts_on, a.ends_on, '[]') && daterange(v_l.starts_on, v_l.ends_on, '[]')
    ) then
      raise exception 'she is already marked away on some of those days'
        using errcode = 'check_violation', hint = 'leave_already_away';
    end if;
    update public.staff_leaves
       set state = 'approved', decided_by = v_me, decided_at = now()
     where id = v_l.id;
    perform public.leave_make_absence(v_l.id, v_me);
  else
    update public.staff_leaves
       set state = 'declined', decided_by = v_me, decided_at = now(), decline_reason = v_reason
     where id = v_l.id;
  end if;
end;
$$;
revoke execute on function public.decide_leave(uuid, boolean, text) from public, anon;
grant execute on function public.decide_leave(uuid, boolean, text) to authenticated;
comment on function public.decide_leave(uuid, boolean, text) is
  'Approves or declines an application, by whoever approves her leave today; the first to decide settles it. Approved, it is an absence at once (the owner, 17 November 2026).';
