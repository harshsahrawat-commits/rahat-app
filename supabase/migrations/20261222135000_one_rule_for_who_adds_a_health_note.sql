-- One rule for who adds a dated note to a child's health, which the child's
-- record page asks before it offers "Add note".
--
-- Why: add_health_note() (20261222130000) refuses a note once the child's
-- last day has passed, but the page worked that out again from his admission,
-- which the medical room cannot read; so after his last day the nurse was
-- offered "Add note" and every note she wrote was refused (review of #1518).
-- staff_may_add_health_note() now holds the rule, add_health_note() checks it,
-- and the page asks it, so the two cannot disagree. The rule itself is
-- unchanged.

set lock_timeout = '10s';

create or replace function public.staff_may_add_health_note(p_student uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.students s
    where s.id = p_student
      and s.archived_at is null
      and public.child_still_at_school(s.school_id, s.id)
      and (p_student in (select public.children_in_scope('health.see'))
           or p_student in (select public.children_in_scope('health.manage')))
      -- The admin sees health and records none (audit F-003).
      and s.school_id not in (select public.schools_i_admin())
  );
$$;
revoke execute on function public.staff_may_add_health_note(uuid) from public, anon, service_role;
grant execute on function public.staff_may_add_health_note(uuid) to authenticated;
comment on function public.staff_may_add_health_note(uuid) is
  'Whether the signed-in person may add a dated note to this child''s health: whoever reads his full health (health.see or health.manage within reach) but the admin, while he is on the roll and at the school (his last day not yet past). add_health_note() checks it and the child''s record page asks it before offering "Add note"; 20261222135000.';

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
    and public.staff_may_add_health_note(p_student);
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
  'Adds a dated note to a child''s health, for whoever staff_may_add_health_note() allows (audit F-002 b, F-003; the families plan, reading 1); 20261222130000, its rule in one place since 20261222135000.';

reset lock_timeout;
