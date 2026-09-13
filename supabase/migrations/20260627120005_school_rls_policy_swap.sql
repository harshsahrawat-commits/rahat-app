-- M1 re-pour (5/6): the ATOMIC policy swap on the live tables. Create the new
-- school/role/division policies AND drop the old teacher_id policies in this one
-- file — never a window where both exist (double-permissive leak) or neither
-- exists (every read 404s / every write fails).
--
-- classes/assessments are school-wide (is_member). students/marks/attendance are
-- everything-wide-per-division: a member who is a privileged role (principal/
-- office/counselor) OR is in the row's division sees it (ADR 0008).

-- ── create the new policies ─────────────────────────────────────────────────
create policy classes_school_member on public.classes for all
  using (public.is_member(school_id))
  with check (public.is_member(school_id));

create policy assessments_school_member on public.assessments for all
  using (public.is_member(school_id))
  with check (public.is_member(school_id));

create policy students_school_scope on public.students for all
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  )
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy marks_school_scope on public.marks for all
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  )
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy attendance_school_scope on public.attendance for all
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  )
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

-- ── drop the old teacher_id policies (same migration — atomic) ───────────────
drop policy classes_owner_all on public.classes;
drop policy students_owner_all on public.students;
drop policy assessments_owner_all on public.assessments;
drop policy marks_owner_all on public.marks;
drop policy attendance_owner_all on public.attendance;
