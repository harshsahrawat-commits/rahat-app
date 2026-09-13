-- M1 re-pour (4/6): lock school_id (+ division) NOT NULL and install the
-- school_id composite-FK tenancy guard — mechanically identical to
-- 20260613120000 (parent unique(id, school_id); child FK (parent_id, school_id)
-- → parent(id, school_id)), re-keyed from teacher_id to school_id. The old
-- teacher_id columns / FKs / policies remain until migrations 5–6, so this step
-- leaves the system in a valid double-keyed state, not a broken one.

alter table public.classes
  alter column school_id set not null,
  alter column division set not null,
  add constraint classes_school_fkey foreign key (school_id) references public.schools(id) on delete cascade,
  add constraint classes_id_school_key unique (id, school_id);

alter table public.students
  alter column school_id set not null,
  alter column division set not null,
  add constraint students_school_fkey foreign key (school_id) references public.schools(id) on delete cascade,
  add constraint students_id_school_key unique (id, school_id),
  add constraint students_class_school_fkey foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade;

alter table public.assessments
  alter column school_id set not null,
  add constraint assessments_school_fkey foreign key (school_id) references public.schools(id) on delete cascade,
  add constraint assessments_id_school_key unique (id, school_id),
  add constraint assessments_class_school_fkey foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade;

alter table public.marks
  alter column school_id set not null,
  alter column division set not null,
  add constraint marks_school_fkey foreign key (school_id) references public.schools(id) on delete cascade,
  add constraint marks_assessment_school_fkey foreign key (assessment_id, school_id)
    references public.assessments(id, school_id) on delete cascade,
  add constraint marks_student_school_fkey foreign key (student_id, school_id)
    references public.students(id, school_id) on delete cascade;

alter table public.attendance
  alter column school_id set not null,
  alter column division set not null,
  add constraint attendance_school_fkey foreign key (school_id) references public.schools(id) on delete cascade,
  add constraint attendance_class_school_fkey foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade,
  add constraint attendance_student_school_fkey foreign key (student_id, school_id)
    references public.students(id, school_id) on delete cascade;

-- Complete the composite FKs from the migration-1 tables, now that classes and
-- students carry unique(id, school_id).
alter table public.class_assignments
  add constraint class_assignments_class_school_fkey foreign key (class_id, school_id)
    references public.classes(id, school_id) on delete cascade;

alter table public.student_health
  add constraint student_health_student_school_fkey foreign key (student_id, school_id)
    references public.students(id, school_id) on delete cascade;
