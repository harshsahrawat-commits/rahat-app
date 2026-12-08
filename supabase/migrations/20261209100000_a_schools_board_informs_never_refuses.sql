-- A school's board informs, never refuses (audit F-158; decided by Harsh on
-- 5 December 2026).
--
-- WHY THIS EXISTS. save_attendance_rule() (20261122100000) refused three
-- lines: a board's rule under 75% for a Class numbered 10 or 12
-- (attendance_rule_board_floor), a school's own rule at or below the
-- board's rule for the same Class (attendance_rule_not_stricter), and a
-- board's rule at or above the school's own (attendance_rule_school_lower).
-- Harsh's words: "I don't want Rahat to enforce a rule, enforce a CBSE, ICSE,
-- or any other board-specific rule. Rahat should only make the school aware
-- of how these are the rules and regulations: 'Here's how you might be
-- deviating from them'". So Mrs Rao (admin) could not set Class 10's own
-- line at 70%, below CBSE's 75%.
--
-- WHAT IT DOES. save_attendance_rule() is poured again without those three
-- refusals; every other check stays as it was (only the admin; a Class of
-- the school; board or school; 1 to 100; a day inside the school year;
-- "close" 0 to 60; where it comes from in 200 characters). Both lines are
-- still kept and a child under both still takes the worse of the two, as
-- before. School set-up › Attendance rules now says beside the rule where a
-- line is below the board's (lib/attendance-rules/setup.ts, boardGap()).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. That app checks the same three lines
-- in the form before it calls this function, so with it nothing new is
-- saved; the function only refuses less. Its arguments, its answer and who
-- may run it are unchanged.
--
-- REVERSE: supabase/reverse/20261209100000_a_schools_board_informs_never_refuses.sql.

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
  v_source text := nullif(btrim(p_source), '');
  v_close integer := coalesce(p_close_days, 5);
  v_staff uuid;
  v_id uuid;
begin
  select ses.school_id, ses.starts_on, ses.ends_on into v_school, v_starts, v_ends
  from public.academic_sessions ses where ses.id = p_session;
  if v_school is null or not public.is_admin(v_school) then
    raise exception 'only the school''s admin sets its attendance rules'
      using errcode = 'insufficient_privilege', hint = 'attendance_rule_not_allowed';
  end if;
  perform 1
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
  'For the school''s admin: sets a Class''s attendance rule of one kind (the board''s or the school''s own) for a school year, replacing the one before. Any line from 1 to 100 saves: a board''s rule informs and is never enforced, and School set-up says where a line is below the board''s (audit F-158, docs/attendance-rules.md).';
