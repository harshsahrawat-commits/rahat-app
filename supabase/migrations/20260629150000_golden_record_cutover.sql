-- M2 (4b/n): golden-record CONTRACT — students becomes class-less & durable.
--
-- The expand migration (20260629140000) added enrollments and left students.class_id
-- in place so the live app kept working. This is the contract half: class membership
-- now lives ONLY in enrollments, so students.class_id / roll_no / position are dropped
-- and the student row is a durable, school-scoped record. A student can move 5-A→5-B
-- (close one enrollment, open another) and her marks — keyed on student_id — follow her.
--
-- DEPLOY ORDER (important): this migration must be applied AFTER the matching code is
-- deployed. The new code reads the roster via the `class_roster` view / enrollments and
-- never touches students.class_id; applying this before that code ships would break the
-- live roster reads. (Empty academic data + no users make the window harmless either way.)
--
-- father_name / mother_name / admission_no stay on students for now — moving them into
-- guardians / identity_claims isn't needed for the durable-student goal and lands more
-- naturally with M3's ingestion commit.

-- ── drop the class coupling from students ─────────────────────────────────────
-- Order: drop the constraints that reference class_id / position, then the columns.
alter table public.students drop constraint if exists students_class_school_fkey;
alter table public.students drop constraint if exists students_class_position_unique;

alter table public.students
  drop column class_id,
  drop column roll_no,
  drop column position;

-- ── class_roster: the join that read paths use in place of students-by-class ──
-- A security-invoker view so the querying user's RLS on BOTH enrollments and students
-- applies (a teacher sees only enrolled students in her division). Exposes the durable
-- student fields + the per-enrollment fields (roll_no, position) under the old shape, so
-- read sites swap `from("students").eq("class_id", …)` for `from("class_roster").eq("class_id", …)`.
-- Only ACTIVE enrollments (valid_to is null) appear.
create view public.class_roster
  with (security_invoker = true)
  as
  select
    s.id,                 -- the durable student id
    e.class_id,
    e.school_id,
    e.division,
    e.roll_no,
    e.position,
    e.id as enrollment_id,
    s.full_name,
    s.admission_no,
    s.father_name,
    s.mother_name,
    s.date_of_birth,
    s.archived_at
  from public.enrollments e
  join public.students s
    on s.id = e.student_id and s.school_id = e.school_id
  where e.valid_to is null;

grant select on public.class_roster to authenticated;
