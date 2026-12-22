-- A child's family and the medical room record his standing health facts,
-- whoever reads his health adds dated notes, and a family's change reaches
-- the people Harsh named (lane A of the must-haves, P3; audit F-002 b, F-003,
-- F-010; Harsh, 5 December 2026 and 21 December 2026, Q1 a).
--
-- WHY THIS EXISTS. Harsh decided that a child's standing health facts (blood
-- group, conditions, allergies, regular medicines) are entered by his family
-- and the medical room, that staff add dated notes beside them (F-002 b),
-- that the admin sees health and records none (F-003), and that every change
-- keeps the old value, who made it and when (F-010). On 21 December 2026 he
-- chose who hears of a family's change (Q1 a): a health change puts a line in
-- "For your information" for the child's Class teacher and the medical room;
-- a change of name or date of birth puts one in the office's, who keep board
-- registration and certificates; a phone, address or email change tells
-- nobody, and the page shows who changed it. Today the family cannot record
-- health at all, nobody keeps dated notes, and no change of the family's
-- tells anyone.
--
-- Sunita Mehta (mother of Aarav, 4-A) records "asthma" on Saturday night; Ms
-- Joseph (medical room nurse) adds "inhaler used at 10:40 on 3 December";
-- Mrs Sharma (Class teacher of 4-A) reads both and has a line in "For your
-- information" on Monday, and so does Ms Joseph; Mrs Rao (admin) reads both
-- and records neither.
--
-- WHAT IT DOES.
--   §1 family_detail_changes also keeps a change of the child's blood group,
--      conditions, allergies and regular medicines, by his family or by the
--      medical room. A medical room line names the nurse (changed_by_name,
--      "medical room" as the relation) and no parent.
--   §2 family_change_health(): the family's way to record those four facts,
--      as family_change_detail() records the rest (his confirmed parent,
--      while he is at the school, naming which parent is making it). The
--      medical room keeps writing student_health directly, as 20261221200000
--      lets it.
--   §3 student_health_record_change(), a trigger on student_health: every
--      change of the four facts by the family (through §2) or by the medical
--      room is recorded, so the page never shows a value with no line saying
--      who set it. A write by anyone else (admission, a loader) is the
--      record's first version and is not a change.
--   §4 family_child_health(): the family reads the four facts for their own
--      page. Never the medical room's notes, never the dated notes: those are
--      the school's.
--   §5 student_health_notes: dated notes ("inhaler used at 10:40 on 3
--      December"), read by whoever reads the child's full health (the admin,
--      health.see, the medical room's health.manage; D-0029), added through
--      add_health_note() by the same people but the admin (the plan's reading
--      1; F-003), while the child is at the school. Append-only.
--   §6 child_detail_changes(): a health line only to whoever reads his full
--      health, and to his family.
--   §7 family_changes_to_tell_me(): the family's recent changes that Harsh
--      wants the signed-in member of staff to hear of (Q1 a): health to the
--      child's Class teacher and the medical room, name and date of birth to
--      the office (pupils.admit within reach; the admin is told nothing item
--      by item). The "For your information" list shows them.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds a table, a trigger and
-- functions, widens a check and replaces child_detail_changes() with the same
-- columns. The deployed app writes no health and reads none of these.
--
-- Its reverse, supabase/reverse/20261222130000_families_and_the_medical_room_record_health.sql,
-- puts child_detail_changes() and the check back as 20261222110000 left them,
-- deletes the health lines, and drops the rest.

set lock_timeout = '10s';

-- ─── §1 health in the history ────────────────────────────────────────────────
alter table public.family_detail_changes drop constraint family_detail_changes_field_check;
alter table public.family_detail_changes add constraint family_detail_changes_field_check check (field in (
  'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
  'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
  'emergency_contact',
  'blood_group', 'conditions', 'allergies', 'medicines'
));
comment on table public.family_detail_changes is
  'What a child''s family changed in his details, and what the family or the medical room changed in his standing health facts: the old and new value, who (a parent, their own pick; or the nurse, with "medical room" as the relation) and when (audit F-010, 5 December 2026). Append-only; nobody signed in reads or writes it directly: written by family_change_detail(), family_set_emergency_contact() and the student_health trigger, read through child_detail_changes() and family_changes_to_tell_me(); 20261222110000, 20261222130000.';

-- ─── §2 the family's health ──────────────────────────────────────────────────
create or replace function public.family_change_health(
  p_student uuid,
  p_field text,
  p_value text,
  p_who uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.family_may_change(p_student);
  v_text text := nullif(btrim(replace(coalesce(p_value, ''), E'\r\n', E'\n')), '');
  v_new text;
begin
  if v_school is null then
    raise exception 'only the child''s family records his health, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;

  if not exists (
    select 1 from public.student_guardians sg
    where sg.student_id = p_student and sg.school_id = v_school
      and sg.guardian_id = p_who and sg.denied_at is null
  ) or not public.family_speaks_for(p_student, p_who) then
    raise exception 'say which of the child''s parents is making the change'
      using errcode = 'invalid_parameter_value', hint = 'who';
  end if;

  case p_field
    when 'blood_group' then
      v_new := upper(replace(v_text, ' ', ''));
      if v_new not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') then
        raise exception 'a blood group is one of A+, A-, B+, B-, AB+, AB-, O+ or O-'
          using errcode = 'invalid_parameter_value', hint = 'blood_group';
      end if;
    when 'conditions', 'allergies', 'medicines' then
      if char_length(v_text) > 500 then
        raise exception 'at most 500 letters' using errcode = 'invalid_parameter_value', hint = p_field;
      end if;
      v_new := v_text;
    else
      raise exception 'the family does not record that here (%)', p_field
        using errcode = 'invalid_parameter_value', hint = 'field';
  end case;

  -- The trigger of §3 records the change, naming the parent picked here.
  perform set_config('rahat.family_who', p_who::text, true);
  insert into public.student_health (school_id, student_id, blood_group, conditions, allergies, medicines)
  select v_school, p_student,
         case when p_field = 'blood_group' then v_new end,
         case when p_field = 'conditions' then v_new end,
         case when p_field = 'allergies' then v_new end,
         case when p_field = 'medicines' then v_new end
  where v_new is not null
    and not exists (select 1 from public.student_health h where h.student_id = p_student);
  update public.student_health h
     set blood_group = case when p_field = 'blood_group' then v_new else h.blood_group end,
         conditions = case when p_field = 'conditions' then v_new else h.conditions end,
         allergies = case when p_field = 'allergies' then v_new else h.allergies end,
         medicines = case when p_field = 'medicines' then v_new else h.medicines end
   where h.student_id = p_student and h.school_id = v_school
     and case p_field
           when 'blood_group' then h.blood_group
           when 'conditions' then h.conditions
           when 'allergies' then h.allergies
           else h.medicines
         end is distinct from v_new;
  perform set_config('rahat.family_who', '', true);
end;
$$;
revoke execute on function public.family_change_health(uuid, text, text, uuid) from public, anon, service_role;
grant execute on function public.family_change_health(uuid, text, text, uuid) to authenticated;
comment on function public.family_change_health(uuid, text, text, uuid) is
  'The family records one of a child''s standing health facts (blood group, conditions, allergies, regular medicines), naming which of his parents is making it. Only his confirmed parent while he is at the school; applies at once and is recorded with the old value by the student_health trigger (audit F-002 b, F-010); 20261222130000.';

-- ─── §3 every change recorded ────────────────────────────────────────────────
create or replace function public.student_health_record_change()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_who uuid := nullif(current_setting('rahat.family_who', true), '')::uuid;
  v_name text;
  v_relation text;
  v_guardian uuid;
begin
  if v_who is not null then
    -- Through family_change_health() alone: check again that the signed-in
    -- person is this child's family and speaks for the parent named.
    if public.family_may_change(new.student_id) is distinct from new.school_id
       or not public.family_speaks_for(new.student_id, v_who) then
      raise exception 'only the child''s family records his health as a parent'
        using errcode = 'insufficient_privilege';
    end if;
    select g.full_name, sg.relation into v_name, v_relation
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = new.student_id and sg.guardian_id = v_who;
    v_guardian := v_who;
  elsif new.school_id in (select public.schools_i_record_health()) then
    -- The medical room, writing the table as 20261221200000 lets it.
    select coalesce(nullif(btrim(st.full_name), ''), 'Medical room'), 'medical room'
      into v_name, v_relation
    from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
  end if;
  if v_name is null then
    -- Admission or a loader writing the first version: not a change.
    return new;
  end if;

  insert into public.family_detail_changes
    (school_id, student_id, field, old_value, new_value,
     changed_by_guardian_id, changed_by_name, changed_by_relation, changed_by_user)
  select new.school_id, new.student_id, c.field, c.old_value, c.new_value,
         v_guardian, v_name, v_relation, (select auth.uid())
  from (values
    ('blood_group', case when tg_op = 'UPDATE' then old.blood_group end, new.blood_group),
    ('conditions', case when tg_op = 'UPDATE' then old.conditions end, new.conditions),
    ('allergies', case when tg_op = 'UPDATE' then old.allergies end, new.allergies),
    ('medicines', case when tg_op = 'UPDATE' then old.medicines end, new.medicines)
  ) as c(field, old_value, new_value)
  where c.old_value is distinct from c.new_value;
  return new;
end;
$$;
revoke execute on function public.student_health_record_change() from public, anon, authenticated, service_role;
comment on function public.student_health_record_change() is
  'Records each change of a child''s blood group, conditions, allergies or regular medicines in family_detail_changes: by his family (family_change_health(), naming the parent) or by the medical room (naming the nurse). A first version written by anyone else is not a change (audit F-010); 20261222130000.';
create trigger student_health_record_change
  after insert or update of blood_group, conditions, allergies, medicines on public.student_health
  for each row execute function public.student_health_record_change();

-- ─── §4 the family reads it ──────────────────────────────────────────────────
create or replace function public.family_child_health(p_student uuid)
returns table (blood_group text, conditions text, allergies text, medicines text)
language sql stable security definer set search_path = '' as $$
  select h.blood_group, h.conditions, h.allergies, h.medicines
  from public.students s
  left join public.student_health h on h.student_id = s.id and h.school_id = s.school_id
  where s.id = p_student
    and public.is_guardian_of(s.school_id, s.id);
$$;
revoke execute on function public.family_child_health(uuid) from public, anon, service_role;
grant execute on function public.family_child_health(uuid) to authenticated;
comment on function public.family_child_health(uuid) is
  'One child''s standing health facts (blood group, conditions, allergies, regular medicines) for his confirmed parent''s own page; no row for anyone else. Never the medical room''s notes or the dated notes (audit F-002 b); 20261222130000.';

-- ─── §5 dated notes ──────────────────────────────────────────────────────────
create table public.student_health_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  body text not null check (char_length(body) between 1 and 500),
  written_by uuid references auth.users(id) on delete set null,
  -- Kept as written then, so the note still says who wrote it after she
  -- leaves.
  written_by_name text not null,
  noted_at timestamptz not null default clock_timestamp(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
comment on table public.student_health_notes is
  'Dated notes on a child''s health ("inhaler used at 10:40 on 3 December"), beside the standing facts his family and the medical room keep (audit F-002 b, 5 December 2026). Read by whoever reads his full health (D-0029); written only through add_health_note(); append-only; 20261222130000.';
create index student_health_notes_student_idx on public.student_health_notes (student_id, noted_at desc);
create index student_health_notes_school_idx on public.student_health_notes (school_id);

alter table public.student_health_notes enable row level security;
grant select on public.student_health_notes to authenticated;
create policy student_health_notes_read on public.student_health_notes
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('health.see'))
    or student_id in (select public.children_in_scope('health.manage'))
  );
comment on policy student_health_notes_read on public.student_health_notes is
  'Read as student_health is (student_health_read, 20261222040000): the admin, and health.see or the medical room''s health.manage within reach (D-0029).';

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

-- ─── §6 who reads a health line ──────────────────────────────────────────────
create or replace function public.child_detail_changes(p_student uuid)
returns table (
  id uuid,
  field text,
  guardian_id uuid,
  "position" smallint,
  old_value text,
  new_value text,
  changed_by_name text,
  changed_by_relation text,
  changed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with kid as (
    select s.id, s.school_id from public.students s where s.id = p_student
  ),
  who as (
    select
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id) as staff,
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id where me.is_admin) as admin,
      exists (select 1 from kid where public.is_guardian_of(kid.school_id, kid.id)) as parent,
      p_student in (select public.children_in_scope('pupils.details')) as details,
      p_student in (select public.children_in_scope('pupils.family')) as family,
      p_student in (select public.children_in_scope('health.see'))
        or p_student in (select public.children_in_scope('health.manage')) as health
    -- A staff member's ability, and the admin, count only in the child's
    -- school (my_staffing() above is joined to it; children_in_scope() is
    -- per school already).
  )
  select f.id, f.field, f.guardian_id, f.position, f.old_value, f.new_value,
         f.changed_by_name, f.changed_by_relation, f.changed_at
  from public.family_detail_changes f
  join kid on kid.id = f.student_id and kid.school_id = f.school_id
  cross join who
  where (who.staff or who.parent)
    and case
      -- His name is on every list in the school.
      when f.field = 'full_name' then true
      -- His date of birth, Aadhaar and address, as child_record() shows them.
      when f.field in ('date_of_birth', 'aadhaar', 'address') then who.admin or who.parent or who.details
      -- His health, as student_health is read (D-0029).
      when f.field in ('blood_group', 'conditions', 'allergies', 'medicines') then who.admin or who.parent or who.health
      -- The rest is the family's record.
      else who.admin or who.parent or who.family
    end
    -- A line about a parent: the admin and pupils.family reach see it while
    -- the parent's link to the child is not denied, as child_family_contacts()
    -- shows them; the family only for a parent whose link to the child is its
    -- own, as 20261222110000 made it.
    and (
      f.guardian_id is null
      or ((who.admin or who.family) and exists (
        select 1
        from public.student_guardians sg
        where sg.student_id = p_student and sg.guardian_id = f.guardian_id
          and sg.denied_at is null
      ))
      or exists (
        select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where sg.student_id = p_student and sg.guardian_id = f.guardian_id
          and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id)
      )
    )
  order by f.changed_at desc, f.id;
$$;
revoke execute on function public.child_detail_changes(uuid) from public, anon, service_role;
grant execute on function public.child_detail_changes(uuid) to authenticated;
comment on function public.child_detail_changes(uuid) is
  'What changed in a child''s details and standing health facts, newest first, each line only to whoever reads that detail (his name: the school''s staff; date of birth and Aadhaar: as child_record() shows them; health: as student_health is read; the rest: the family''s record), and to his confirmed parent (audit F-010, 5 December 2026); 20261222110000, 20261222130000.';

-- ─── §7 who hears of a family's change ───────────────────────────────────────
create or replace function public.family_changes_to_tell_me(p_since timestamptz)
returns table (
  id uuid,
  school_id uuid,
  student_id uuid,
  student_name text,
  field text,
  old_value text,
  new_value text,
  changed_by_name text,
  changed_by_relation text,
  changed_at timestamptz,
  told_as text
)
language sql stable security definer set search_path = '' as $$
  with me as (
    select m.staff_id, m.school_id, m.is_admin from public.my_staffing() m
  ),
  recent as (
    select f.*
    from public.family_detail_changes f
    join me on me.school_id = f.school_id
    where f.changed_at >= p_since
      -- A change the family made, not the medical room.
      and f.changed_by_guardian_id is not null
      and f.field in ('blood_group', 'conditions', 'allergies', 'medicines', 'full_name', 'date_of_birth')
  ),
  told as (
    -- A health change: the child's Class teacher today, while she reads his
    -- health.
    select r.id, 'class_teacher' as told_as
    from recent r
    join me on me.school_id = r.school_id and not me.is_admin
    where r.field in ('blood_group', 'conditions', 'allergies', 'medicines')
      and exists (
        select 1
        from public.enrollments e
        join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
        join public.responsibility_assignments ra
          on ra.school_id = e.school_id and ra.section_id = e.section_id and ra.code = 'class_teacher'
         and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
         and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
        where e.school_id = r.school_id and e.student_id = r.student_id
          and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
          and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
          and ra.staff_id = me.staff_id
      )
      and (r.student_id in (select public.children_in_scope('health.see'))
           or r.student_id in (select public.children_in_scope('health.manage')))
    union
    -- A health change: the medical room.
    select r.id, 'medical_room'
    from recent r
    where r.field in ('blood_group', 'conditions', 'allergies', 'medicines')
      and r.school_id in (select public.schools_i_record_health())
      and r.student_id in (select public.children_in_scope('health.manage'))
    union
    -- His name or date of birth: the office, who admit children and keep
    -- board registration and certificates. The admin is told nothing item by
    -- item.
    select r.id, 'office'
    from recent r
    join me on me.school_id = r.school_id and not me.is_admin
    where r.field in ('full_name', 'date_of_birth')
      and r.student_id in (select public.children_in_scope('pupils.admit'))
  )
  select distinct on (r.id)
         r.id, r.school_id, r.student_id, s.full_name, r.field, r.old_value, r.new_value,
         r.changed_by_name, r.changed_by_relation, r.changed_at, t.told_as
  from recent r
  join told t on t.id = r.id
  join public.students s on s.id = r.student_id and s.school_id = r.school_id
  order by r.id, t.told_as;
$$;
revoke execute on function public.family_changes_to_tell_me(timestamptz) from public, anon, service_role;
grant execute on function public.family_changes_to_tell_me(timestamptz) to authenticated;
comment on function public.family_changes_to_tell_me(timestamptz) is
  'The family''s changes since a time that the signed-in member of staff hears of in "For your information" (Harsh, 21 December 2026, Q1 a): a health change to the child''s Class teacher and the medical room; a change of name or date of birth to the office (pupils.admit within reach, not the admin); a phone, address or email change to nobody. told_as says why; 20261222130000.';

reset lock_timeout;
