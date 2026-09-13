-- Student IDENTITY reads go school-wide (ADR 0011): any staff member of the
-- school can look at any student's register entry — what stays scoped is
-- marks, attendance, health, and WRITES. This is the paper-world access model
-- (anyone in the staff room reads the register; the class teacher maintains
-- it), and it is what lets Tier-1 resolution match an admission number against
-- the WHOLE school under the caller's own session — no privileged client.
--
-- Writes are reproduced BYTE-FOR-BYTE from the previous students_school_scope
-- policy (division + privileged roles): narrowing writes now would break the
-- shipped teacher roster-import flow. The class-teacher/subject-teacher write
-- model is the recorded M4/M5 target (ADR 0011, decision 4).
--
-- Marks, attendance, student_health, guardians, identity_claims, enrollments:
-- UNTOUCHED. Cross-school isolation: unchanged (is_member gates everything).

drop policy students_school_scope on public.students;

-- STAFF-wide, not member-wide: a parent is also a school member (staff row,
-- role 'parent'), and a bare is_member() read would show every parent every
-- child in the school — caught red by the RLS suite's parent deny-by-default
-- test. Parents get their OWN children (and only those) via the M4
-- guardian_links design, never via this policy.
create policy students_select_school_staff on public.students for select
  using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor', 'teacher'])
  );

create policy students_insert_division_scope on public.students for insert
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy students_update_division_scope on public.students for update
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

create policy students_delete_division_scope on public.students for delete
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );
