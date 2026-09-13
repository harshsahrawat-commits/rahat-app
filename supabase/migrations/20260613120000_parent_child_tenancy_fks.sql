-- Parent-child tenancy enforcement (defense-in-depth on top of RLS).
--
-- RLS guarantees a row's own teacher_id = auth.uid(), but it does NOT guarantee
-- that a CHILD row's parent belongs to the same teacher. The server actions set
-- teacher_id to the caller, so the RLS WITH CHECK always passes — yet nothing at
-- the DB level stopped a teacher from inserting a mark/attendance/student row
-- stamped with their own teacher_id while pointing class_id / student_id /
-- assessment_id at ANOTHER teacher's record.
--
-- These composite foreign keys close that gap: a child's (parent_id, teacher_id)
-- pair must match an existing parent (id, teacher_id) pair. Combined with RLS
-- (teacher_id = auth.uid()), a teacher can only attach rows to parents they own.
-- The server actions also pre-check ownership for clean error messages; this is
-- the wall standing behind that check.

-- Composite-unique targets so the child FKs can reference (id, teacher_id).
-- id is already the primary key; these add the (id, teacher_id) pair a
-- composite FK requires as its referenced columns.
alter table public.classes     add constraint classes_id_teacher_key     unique (id, teacher_id);
alter table public.students    add constraint students_id_teacher_key    unique (id, teacher_id);
alter table public.assessments add constraint assessments_id_teacher_key unique (id, teacher_id);

-- students.class_id must point at one of THIS teacher's classes.
alter table public.students drop constraint if exists students_class_id_fkey;
alter table public.students
  add constraint students_class_tenant_fkey
  foreign key (class_id, teacher_id)
  references public.classes (id, teacher_id) on delete cascade;

-- assessments.class_id must point at one of THIS teacher's classes.
alter table public.assessments drop constraint if exists assessments_class_id_fkey;
alter table public.assessments
  add constraint assessments_class_tenant_fkey
  foreign key (class_id, teacher_id)
  references public.classes (id, teacher_id) on delete cascade;

-- marks.assessment_id and marks.student_id must both belong to THIS teacher.
alter table public.marks drop constraint if exists marks_assessment_id_fkey;
alter table public.marks
  add constraint marks_assessment_tenant_fkey
  foreign key (assessment_id, teacher_id)
  references public.assessments (id, teacher_id) on delete cascade;
alter table public.marks drop constraint if exists marks_student_id_fkey;
alter table public.marks
  add constraint marks_student_tenant_fkey
  foreign key (student_id, teacher_id)
  references public.students (id, teacher_id) on delete cascade;

-- attendance.class_id and attendance.student_id must both belong to THIS teacher.
alter table public.attendance drop constraint if exists attendance_class_id_fkey;
alter table public.attendance
  add constraint attendance_class_tenant_fkey
  foreign key (class_id, teacher_id)
  references public.classes (id, teacher_id) on delete cascade;
alter table public.attendance drop constraint if exists attendance_student_id_fkey;
alter table public.attendance
  add constraint attendance_student_tenant_fkey
  foreign key (student_id, teacher_id)
  references public.students (id, teacher_id) on delete cascade;

-- ─── Marks sanity CHECKs (audit finding: no DB-level bound on marks) ─────────
-- obtained_marks must be non-negative; max_marks must be positive. The action
-- layer already enforces this, but the constraint is the backstop for any
-- direct/forged write.
alter table public.marks
  add constraint marks_obtained_nonneg
  check (obtained_marks is null or obtained_marks >= 0);
alter table public.assessments
  add constraint assessments_max_marks_positive
  check (max_marks > 0);

-- ─── Indexes for the teacher_id filter every RLS policy applies ─────────────
-- All RLS policies filter on teacher_id; marks/attendance had no index on it,
-- so cross-table scans walked every row. Cheap insurance as data grows.
create index if not exists marks_teacher_idx      on public.marks(teacher_id);
create index if not exists attendance_teacher_idx on public.attendance(teacher_id);
