-- Parent model, slice 1b: the child-switcher display projection.
--
-- WHAT THIS RESOLVES. Slice 1 asked GET /api/parent/children to carry the
-- school name and the child's class alongside the identity fields, while also
-- limiting a parent's row-level reads to three tables. Those two cannot both
-- hold: schools, classes and enrollments all gate on is_member(), which a parent
-- fails by construction (a parent is never staff — 20260801220000 made a
-- parent-as-staff row unrepresentable). The endpoint shipped without the two
-- fields rather than promise permanently-null ones.
--
-- THE RULING (founder-side, 2026-08-05): a scoped read function, NOT more
-- policies. Adding parent SELECT policies to schools, classes and enrollments
-- would grant row-level read on three whole tables to obtain two display
-- strings. This projection returns exactly the four columns the child switcher
-- needs and nothing else — the narrower grant — and it matches the precedent the
-- events ledger set: a future read surface must be purpose-designed, not
-- borrowed from the staff one.
--
-- Same shape and the same reasons as is_guardian_of (20260805120000):
--   * SECURITY DEFINER — it crosses the is_member() policies DELIBERATELY, and
--     only for these four columns.
--   * set search_path = '' — a definer function without it is a privilege-
--     escalation seam; every reference below is schema-qualified.
--   * self-scoped to auth.uid() — the caller is not a parameter. The function
--     takes NO arguments precisely so there is no identifier to probe with: a
--     caller can only ever obtain their own children.
--   * EXECUTE revoked from public/anon, granted to authenticated only.
--
-- The guardian join is (guardian_id, school_id), the same composite the tenancy
-- FKs use, so a link can never resolve to another school's guardian.
--
-- archived_at is filtered here for the same reason the endpoint filters it: the
-- list and the single-child read must agree about which children exist.
create or replace function public.parent_children_display()
  returns table (
    student_id uuid,
    school_id uuid,
    school_name text,
    class_label text
  )
  language sql stable security definer set search_path = '' as $$
  select s.id, s.school_id, sch.name, c.name
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  -- LEFT joins: a child between enrolments has no current class, and the
  -- switcher must still list her. valid_to is null is the current enrolment
  -- (20260629140000); the class join carries school_id so a row can never
  -- borrow another school's class name.
  left join public.enrollments e
    on e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
  left join public.classes c
    on c.id = e.class_id and c.school_id = e.school_id
  where g.user_id = (select auth.uid())
    and s.archived_at is null;
$$;

comment on function public.parent_children_display() is
  'Display-only projection for the parent child switcher: student_id, school_id, school name and current class label for the CALLER''S OWN children. Definer because schools/classes/enrollments gate on is_member(), which a parent fails by design. Takes no arguments so there is nothing to probe with.';

revoke execute on function public.parent_children_display() from public, anon;
grant execute on function public.parent_children_display() to authenticated;
