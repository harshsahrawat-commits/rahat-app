-- Reverse of 20261222135000_one_rule_for_who_adds_a_health_note.sql: puts
-- add_health_note() back as 20261222130000 left it, with the rule written in
-- it, then drops staff_may_add_health_note(). No data changes.

set lock_timeout = '10s';

create or replace function public.add_health_note(p_student uuid, p_body text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_name text;
  v_body text := nullif(btrim(replace(coalesce(p_body, ''), E'\r\n', E'\n')), '');
  v_id uuid;
begin
  select s.school_id into v_school
  from public.students s
  where s.id = p_student
    and s.archived_at is null
    and public.child_still_at_school(s.school_id, s.id)
    and (p_student in (select public.children_in_scope('health.see'))
         or p_student in (select public.children_in_scope('health.manage')))
    -- The admin sees health and records none (audit F-003).
    and s.school_id not in (select public.schools_i_admin());
  if v_school is null then
    raise exception 'only those who read a child''s health add a note to it, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;
  if v_body is null or char_length(v_body) > 500 then
    raise exception 'a note is needed, at most 500 letters'
      using errcode = 'invalid_parameter_value', hint = 'body';
  end if;
  select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_name
  from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_school;

  insert into public.student_health_notes (school_id, student_id, body, written_by, written_by_name)
  values (v_school, p_student, v_body, (select auth.uid()), coalesce(v_name, 'A member of staff'))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.add_health_note(uuid, text) from public, anon, service_role;
grant execute on function public.add_health_note(uuid, text) to authenticated;
comment on function public.add_health_note(uuid, text) is
  'Adds a dated note to a child''s health: whoever reads his full health (health.see or health.manage within reach) but the admin (audit F-002 b, F-003; the families plan, reading 1), while he is at the school; 20261222130000.';

drop function public.staff_may_add_health_note(uuid);

reset lock_timeout;
