-- Reverse of 20261209100000_a_schools_board_informs_never_refuses.sql:
-- save_attendance_rule() is put back as 20261122100000 made it, refusing a
-- board's rule under 75% for Classes 10 and 12, a school's own rule at or
-- below the board's, and a board's rule at or above the school's own. Rules
-- saved in between stay as they are: the reverse changes no row.

set lock_timeout = '10s';

create or replace function public.save_attendance_rule(
  p_session uuid,
  p_class_level uuid,
  p_set_by text,
  p_min_percent integer,
  p_counted_until date,
  p_close_days integer,
  p_source text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_starts date;
  v_ends date;
  v_standard smallint;
  v_source text := nullif(btrim(p_source), '');
  v_close integer := coalesce(p_close_days, 5);
  v_other smallint;
  v_staff uuid;
  v_id uuid;
begin
  select ses.school_id, ses.starts_on, ses.ends_on into v_school, v_starts, v_ends
  from public.academic_sessions ses where ses.id = p_session;
  if v_school is null or not public.is_admin(v_school) then
    raise exception 'only the school''s admin sets its attendance rules'
      using errcode = 'insufficient_privilege', hint = 'attendance_rule_not_allowed';
  end if;
  select c.standard_level into v_standard
  from public.class_levels c where c.id = p_class_level and c.school_id = v_school;
  if not found then
    raise exception 'no such Class at this school'
      using errcode = 'check_violation', hint = 'attendance_rule_class';
  end if;
  if p_set_by is null or p_set_by not in ('board', 'school') then
    raise exception 'a rule is the board''s or the school''s'
      using errcode = 'check_violation', hint = 'attendance_rule_kind';
  end if;
  if p_min_percent is null or p_min_percent not between 1 and 100 then
    raise exception 'the least attendance is a whole percentage from 1 to 100'
      using errcode = 'check_violation', hint = 'attendance_rule_percent';
  end if;
  if p_counted_until is not null and (p_counted_until < v_starts or p_counted_until > v_ends) then
    raise exception 'the day it is counted up to falls inside the school year'
      using errcode = 'check_violation', hint = 'attendance_rule_until';
  end if;
  if v_close not between 0 and 60 then
    raise exception '"close" is from 0 to 60 school days'
      using errcode = 'check_violation', hint = 'attendance_rule_close';
  end if;
  if v_source is not null and char_length(v_source) > 200 then
    raise exception 'where the rule comes from fits in 200 characters'
      using errcode = 'check_violation', hint = 'attendance_rule_source';
  end if;
  if p_set_by = 'board' and v_standard in (10, 12) and p_min_percent < 75 then
    raise exception 'the Board''s rule for Classes 10 and 12 is never under 75%%'
      using errcode = 'check_violation', hint = 'attendance_rule_board_floor';
  end if;
  select r.min_percent into v_other
  from public.attendance_rules r
  where r.session_id = p_session and r.class_level_id = p_class_level and r.removed_at is null
    and r.set_by = case p_set_by when 'board' then 'school' else 'board' end;
  if v_other is not null and p_set_by = 'school' and p_min_percent <= v_other then
    raise exception 'the school''s own rule is stricter than the board''s'
      using errcode = 'check_violation', hint = 'attendance_rule_not_stricter';
  end if;
  if v_other is not null and p_set_by = 'board' and p_min_percent >= v_other then
    raise exception 'the school''s own rule for this Class would no longer be stricter than the board''s'
      using errcode = 'check_violation', hint = 'attendance_rule_school_lower';
  end if;

  v_staff := public.my_staff_id(v_school);
  update public.attendance_rules r set removed_at = now(), removed_by = v_staff
   where r.session_id = p_session and r.class_level_id = p_class_level and r.set_by = p_set_by
     and r.removed_at is null;
  insert into public.attendance_rules
    (school_id, session_id, class_level_id, set_by, min_percent, counted_until, close_days, source, created_by)
  values (v_school, p_session, p_class_level, p_set_by, p_min_percent, p_counted_until, v_close, v_source, v_staff)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'academic_session', p_session, 'attendance_rule.saved',
          jsonb_build_object('rule_id', v_id, 'class_level_id', p_class_level, 'set_by', p_set_by,
                             'min_percent', p_min_percent, 'counted_until', p_counted_until, 'close_days', v_close));
  return v_id;
end;
$$;
revoke execute on function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text) from public, anon;
grant execute on function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text) to authenticated;
comment on function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text) is
  'For the school''s admin: sets a Class''s attendance rule of one kind (the board''s or the school''s own) for a school year, replacing the one before. A board''s rule for Classes 10 and 12 is never under 75%; a school''s own rule is stricter than the board''s for the same Class (docs/attendance-rules.md).';

