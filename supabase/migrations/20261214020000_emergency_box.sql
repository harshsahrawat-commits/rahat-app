-- The "In an emergency" box on a child's page (the memory page plan, DB1;
-- Harsh, 14 December 2026). When a child is hurt on the playground or in
-- another Class, the nearest member of staff runs to help, and they are
-- rarely the child's own teachers. Harsh's words: health "will only be used
-- in a scenario where it is actually required to help the person in need",
-- so every employee of the school sees what they need to help a child, in
-- place of only the staff in the child's care, the medical room and the
-- admin (audit F-003, 5 December 2026), for these facts.
--
-- What the box holds, and nothing more: the child's blood group, health
-- conditions and allergies, and the family's main contact (name, relation,
-- phone). The free-text health notes stay with the readers the table rule on
-- student_health already names, because they don't help in an emergency and
-- are the most private part; so do the family's emails and every other
-- contact.
--
-- One read-only function, security definer because the table rules on
-- student_health and guardians keep these rows from most staff: it answers
-- only a current member of staff of the child's school (is_school_staff(),
-- which ends the day after their last day), only for a child still in the
-- school (not archived, and up to his recorded last day:
-- child_recorded_last_day(), 20261202200000), and never a parent or another school's staff. Nothing is written
-- and nothing existing changes.
--
-- Its reverse, supabase/reverse/20261214020000_emergency_box.sql, drops it.

create or replace function public.child_emergency_card(p_student uuid)
returns table (
  blood_group text,
  conditions text,
  allergies text,
  contact_name text,
  contact_relation text,
  contact_phone text
)
language sql stable security definer set search_path = '' as $$
  select h.blood_group, h.conditions, h.allergies,
         c.full_name, c.relation, c.phone
  from public.students stu
  left join public.student_health h
    on h.student_id = stu.id and h.school_id = stu.school_id
  -- The family's main contact: a parent with a phone before one without,
  -- since the box is for calling; among those, the one marked main, then by
  -- name. A link the parent denied is no contact.
  left join lateral (
    select g.full_name, sg.relation, g.phone
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = stu.id and sg.school_id = stu.school_id
      and sg.denied_at is null
    order by (g.phone is null), sg.is_primary_contact desc, g.full_name, g.id
    limit 1
  ) c on true
  where stu.id = p_student
    and stu.archived_at is null
    -- Still in the school: no last day recorded, or not yet past it.
    and coalesce(public.child_recorded_last_day(stu.school_id, stu.id) >= (now() at time zone 'Asia/Kolkata')::date, true)
    and public.is_school_staff(stu.school_id);
$$;
revoke execute on function public.child_emergency_card(uuid) from public, anon;
grant execute on function public.child_emergency_card(uuid) to authenticated;
comment on function public.child_emergency_card(uuid) is
  'The "In an emergency" box of one child: blood group, conditions, allergies and the family''s main contact (name, relation, phone), for every current member of staff of the child''s school (Harsh, 14 December 2026); never the health notes, never a parent or another school.';
