-- School structure, step 5a: the records move onto Sections and teaching groups.
--
-- WHY THIS EXISTS. docs/school-architecture.md, parts 4, 8 and 9: a child is
-- one lasting person who is ADMITTED to the school, holds a dated PLACE in one
-- Section each session ("8-B from 1 April"), and studies SUBJECTS in teaching
-- groups. Attendance is marked once a day on the Section the child was in that
-- day; a test belongs to a teaching group. Until now every attendance mark,
-- test and mark hung off an old one-subject "class" ("4-A Mathematics"), and
-- `class_assignments` decided what a teacher could reach. Steps 3 and 4 built
-- the school's Sections, teaching groups, teaching assignments and Class
-- teachers; this step puts the children and their records on them.
--
-- STEP 5 CARRIES NOTHING ACROSS (owner's decision, 29 September 2026). The
-- live system's test-era data was wiped on 30 September 2026 (#8). So the old
-- class tables are dropped outright and the record tables are rebuilt empty.
-- §0 refuses to run if any child or old record exists, so this can never meet
-- real data by accident. This is the rebuild's short maintenance window (part
-- 15): the app that reads the old tables is replaced in the same pull request.
--
-- WHAT IT DOES.
--   §0  The tripwire.
--   §1  Drops classes, class_assignments and the old record tables.
--   §2  Three helpers for the rules below: has_original_kind(),
--       sees_every_child(), may_change_child(); normalize_admission_no().
--   §3  students: never deleted by anyone signed in (#146); its changes are
--       kept in the ledger (#98); two children of one school never share an
--       admission number, compared the way the form reader compares them
--       (#86). The number stays on the child, not on an admission: the owner
--       decided a returning child keeps it (23 September 2026), so it belongs
--       to the child. A child's links to parents are no longer deleted with
--       the child.
--   §4  student_admissions: admitted on, the Class admitted into, left on, and
--       the reason. One open at a time; a returning child gets a new one.
--   §5  enrollments, rebuilt: a child's place in a Section, from and to, a
--       roll number, and what happened to it (active, section_changed,
--       promoted, repeated, withdrawn, completed). One open place per session;
--       places never overlap and sit inside their admission and session.
--       "withdrawn" on a place with the admission still open means the child
--       was taken out of that Section but is still at the school (#78).
--   §6  subject_enrollments: which subjects and teaching groups a child is in,
--       with dates. Rahat fills the whole-Section ones itself (part 6) and
--       never touches a child's own choice or an exemption.
--   §7  attendance, rebuilt on the Section: one mark per child per day, only
--       for a child who held a place in that Section that day (#87).
--   §8  assessments (tests), rebuilt on the teaching group, with an optional
--       term, a part of assessment and how it is scored. Never deleted (#73).
--   §9  marks, rebuilt: only for a child in the test's group (#87).
--   §10 validate_status_vocab() accepts only Rahat's own words, so attendance
--       takes only the four basic marks and a mark only its two statuses (#88).
--   §11 The hidden primary/secondary split, re-poured (part 14). in_division()
--       now comes from a person's current teaching assignments and Class-
--       teacher responsibilities (dated, judged by today's date in India),
--       not from old classes; teaches_group() becomes date-aware too. A
--       child's split follows their current place; records keep the split of
--       the Section they were recorded in.
--   §12 The functions that admit, place, move, end a place and withdraw.
--   §13 The parent functions, same names and signatures, on the new tables;
--       a parent sees each child once, by the place in the current session
--       (#66).
--   §14 commit_document_identity: a new child takes the Class the office
--       chooses (#84) and is admitted; a form's tasks are linked to the child
--       by the database, not by a follow-up update a teacher's sign-in cannot
--       make (#110).
--   §15 The school's own kinds reach only what they need (#187): tests,
--       uploaded forms and their links admit the five original kinds only;
--       forms are never deleted and their links are add-only (#146). The
--       documents bucket's two rules are not a migration: the same change is
--       in supabase/storage/documents_bucket.sql, applied to hosted by hand.
--   §16 A session's dates cannot be narrowed past its places, attendance and
--       tests; a term can be named by a test of its own session only.
--   §17 The class_roster view, rebuilt on Sections.
--   §18 Access: explicit grants, one policy per command, to authenticated.
--
-- WHO MAY DO WHAT, until the access rule is rebuilt (#64). "Staff who see
-- every child" are the admin, principal, office and counsellor, as before.
-- A teacher reaches the records of their half of the hidden split. The
-- school's own kinds (Accounts, Medical, Library and laboratory, Transport,
-- and kinds a school adds; role word 'custom') read every child's name and
-- which Section they are in, and nothing else here. Parents read only through
-- the three parent functions.
--
-- DATES. A place's valid_to, a membership's valid_to and an admission's
-- left_on are each the LAST day, inclusive: moving from 8-B to 8-C on
-- 1 November ends the 8-B place on 31 October. An open place lasts at most to
-- its session's last day, so next session's places can be made in advance. Records are dated, never
-- overwritten (principle 5): once made, a place, an admission and a membership
-- can only be ended (and a roll number, the Class admitted into or a leaving
-- reason corrected); anything else is refused and recorded afresh.
--
-- HINTS raised here (a screen turns them into words in step 5b):
-- record_moves, place_is_dated, place_needs_admission, place_before_admission,
-- place_after_leaving, place_outside_session, place_overlaps, already_placed,
-- place_would_strand_attendance, move_same_session, move_date, place_status,
-- not_admitted, already_admitted, admission_is_dated, admission_overlaps,
-- admission_has_open_place, admission_no_taken, class_unknown,
-- membership_is_dated, membership_group_subject, membership_needs_place,
-- membership_outside_session, membership_conflict, membership_section_default,
-- membership_would_strand_marks, exemption_would_strand_marks, group_closed,
-- attendance_needs_place, mark_needs_membership, mark_over_max,
-- test_component_unknown, test_outside_session, test_date_strands_marks,
-- test_max_below_mark, session_would_strand_records.

set lock_timeout = '10s';

-- ─── §0 the tripwire ─────────────────────────────────────────────────────────

do $$
begin
  if exists (select 1 from public.students)
     or exists (select 1 from public.classes)
     or exists (select 1 from public.class_assignments)
     or exists (select 1 from public.enrollments)
     or exists (select 1 from public.attendance)
     or exists (select 1 from public.assessments)
     or exists (select 1 from public.marks)
  then
    raise exception 'step 5a carries nothing across: this database still holds children or old-class records (docs/school-architecture.md, part 15)';
  end if;
end;
$$;

-- ─── §1 the old classes go ───────────────────────────────────────────────────
-- The function bodies that read them (in_division, the parent functions,
-- commit_document_identity) are replaced below.

drop view public.class_roster;
drop table public.marks;
drop table public.assessments;
drop table public.attendance;
drop table public.enrollments;
drop table public.class_assignments;
drop table public.classes;

-- ─── §2 helpers ──────────────────────────────────────────────────────────────

-- The five original kinds of account (admin, principal, teacher, office,
-- counsellor) are the ones whose role word the database's rules still use.
-- Every other kind derives the role word 'custom' (20260929120000). Until the
-- kinds' own permissions reach the database (#186, #64), this is the floor
-- for tests, uploaded forms and the records below.
create or replace function public.has_original_kind(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor')
  );
$$;
comment on function public.has_original_kind(uuid) is
  'True when the signed-in person holds one of the five original kinds of account (admin, principal, teacher, office, counsellor) in school s. The floor for tests, forms and records until #64. Step 5a.';
revoke execute on function public.has_original_kind(uuid) from public, anon;
grant execute on function public.has_original_kind(uuid) to authenticated;

-- Staff who see every child's records: the admin, principal, office and
-- counsellor, the same list the older rules write inline.
create or replace function public.sees_every_child(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'office', 'counselor')
  );
$$;
comment on function public.sees_every_child(uuid) is
  'True when the signed-in person is staff who see every child''s records in school s (admin, principal, office, counsellor). Step 5a.';
revoke execute on function public.sees_every_child(uuid) from public, anon;
grant execute on function public.sees_every_child(uuid) to authenticated;

-- One admission number, compared the way the form reader compares it
-- (normalizeAdmissionNo in lib/ingestion/resolution.ts): trimmed, runs of
-- white space made one space, capitals. Blank is no number. White space is
-- JavaScript's \s, spelled out: Postgres's \s leaves out the no-break and
-- other Unicode spaces a scanned or pasted number can carry, and then
-- "DEV-1" with a no-break space would be a second number to the database
-- and the same number to the form reader.
create or replace function public.normalize_admission_no(raw text) returns text
  language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(regexp_replace(raw,
    '^[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'),
    '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')), '');
$$;
comment on function public.normalize_admission_no(text) is
  'An admission number as Rahat compares it: trimmed, inner white space one space, capitals; blank is null. Same rule as normalizeAdmissionNo in lib/ingestion/resolution.ts. Step 5a.';
revoke execute on function public.normalize_admission_no(text) from public, anon;
grant execute on function public.normalize_admission_no(text) to authenticated;

-- ─── §3 students ─────────────────────────────────────────────────────────────

-- A child leaves the school by the dated withdrawal (§12), never by deletion
-- (#146). Adding a child is one database step (admit_and_place_student), so
-- the app never has to delete a child it added only half way.
drop policy students_delete_division_scope on public.students;
revoke delete, truncate, references, trigger on public.students from anon, authenticated, service_role;

create unique index students_admission_no_uq
  on public.students (school_id, public.normalize_admission_no(admission_no))
  where public.normalize_admission_no(admission_no) is not null;

-- Correcting a child's details keeps the old values (#98), as marks and
-- attendance already do. An update that changes nothing but the timestamp is
-- not history.
create trigger students_history
  after update on public.students
  for each row
  when ((to_jsonb(old) - 'updated_at') is distinct from (to_jsonb(new) - 'updated_at'))
  execute function public.log_entity_history('student');

-- Parent links are not deleted with the child (#146). Marks, attendance and
-- places refuse the same way where they are created below.
alter table public.student_guardians
  drop constraint student_guardians_student_id_school_id_fkey,
  add constraint student_guardians_student_id_school_id_fkey
    foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict;

-- A child's numbers are one of a fixed set of kinds (#86).
alter table public.identity_claims
  add constraint identity_claims_claim_type_check
    check (claim_type in ('admission_no', 'pen', 'apaar', 'board_registration'));

-- Who may change a child's record: staff who see every child, or a teacher in
-- the child's half of the hidden split. The same rule students' own write
-- policies make, for the tables that carry no copy of the split.
create or replace function public.may_change_child(s uuid, stu uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.sees_every_child(s)
    or exists (
      select 1 from public.students c
      where c.id = stu and c.school_id = s and public.in_division(s, c.division)
    );
$$;
comment on function public.may_change_child(uuid, uuid) is
  'True when the signed-in person may change child stu''s records in school s: staff who see every child, or a teacher in the child''s half of the hidden split (until #64). Step 5a.';
revoke execute on function public.may_change_child(uuid, uuid) from public, anon;
grant execute on function public.may_change_child(uuid, uuid) to authenticated;

-- ─── §4 admissions ───────────────────────────────────────────────────────────

create table public.student_admissions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  admitted_on date not null,
  -- The Class the child was admitted into. Empty only for a child a form
  -- added by itself; the first place in a Section fills it (§12).
  class_level_id uuid,
  -- The last day at the school, and why the child left.
  left_on date,
  leaving_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  -- For enrollments: a place belongs to an admission of the same child.
  unique (id, student_id, school_id),
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (class_level_id, school_id)
    references public.class_levels (id, school_id) on delete restrict,
  constraint student_admissions_dates_check check (left_on is null or left_on >= admitted_on),
  constraint student_admissions_reason_check check ((left_on is null) = (leaving_reason is null)),
  constraint student_admissions_reason_text_check check (
    leaving_reason is null
    or (leaving_reason = btrim(leaving_reason) and leaving_reason <> '' and char_length(leaving_reason) <= 200)
  )
);
comment on table public.student_admissions is
  'A child''s time at the school: admitted on, the Class admitted into, and, once they leave, the last day and the reason. A returning child gets a new admission and keeps their admission number (docs/school-architecture.md, part 4).';

alter table public.student_admissions enable row level security;
create unique index student_admissions_open_uq on public.student_admissions (student_id) where left_on is null;
create index student_admissions_student_idx on public.student_admissions (student_id, school_id);
create index student_admissions_class_level_idx on public.student_admissions (class_level_id, school_id);
create index student_admissions_school_idx on public.student_admissions (school_id);
create trigger student_admissions_updated_at before update on public.student_admissions
  for each row execute function public.set_updated_at();
create trigger student_admissions_history after update on public.student_admissions
  for each row
  when ((to_jsonb(old) - 'updated_at') is distinct from (to_jsonb(new) - 'updated_at'))
  execute function public.log_entity_history('admission');

-- ─── §5 places in Sections ───────────────────────────────────────────────────

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  admission_id uuid not null,
  section_id uuid not null,
  -- Filled from the Section by §5's guard; it lets one open place per session
  -- be a plain unique index.
  session_id uuid not null,
  status text not null default 'active',
  valid_from date not null,
  valid_to date,
  roll_no text,
  -- The hidden split of the Section, copied by the guard so the row rules
  -- need no joins (ADR 0008).
  division text not null default 'primary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (admission_id, student_id, school_id)
    references public.student_admissions (id, student_id, school_id) on delete restrict,
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (section_id, session_id, school_id)
    references public.sections (id, session_id, school_id) on delete restrict,
  constraint enrollments_status_check check (
    status in ('active', 'section_changed', 'promoted', 'repeated', 'withdrawn', 'completed')
  ),
  -- An open place is the active one; an ended place says what happened.
  constraint enrollments_open_is_active check ((valid_to is null) = (status = 'active')),
  constraint enrollments_dates_check check (valid_to is null or valid_to >= valid_from),
  constraint enrollments_roll_no_check check (
    roll_no is null or (roll_no = btrim(roll_no) and roll_no <> '' and char_length(roll_no) <= 16)
  ),
  constraint enrollments_division_check check (division in ('primary', 'secondary'))
);
comment on table public.enrollments is
  'A child''s place in a Section: from, to (the last day), roll number and what happened to it. One open place per child per session; places never overlap (docs/school-architecture.md, parts 4 and 8).';

alter table public.enrollments enable row level security;
create unique index enrollments_open_uq on public.enrollments (student_id, session_id) where valid_to is null;
create index enrollments_student_idx on public.enrollments (student_id, school_id);
create index enrollments_admission_idx on public.enrollments (admission_id, student_id, school_id);
create index enrollments_section_idx on public.enrollments (section_id, session_id, school_id);
create index enrollments_school_div_idx on public.enrollments (school_id, division);
create trigger enrollments_updated_at before update on public.enrollments
  for each row execute function public.set_updated_at();
create trigger enrollments_history after update on public.enrollments
  for each row
  when ((to_jsonb(old) - 'updated_at') is distinct from (to_jsonb(new) - 'updated_at'))
  execute function public.log_entity_history('enrollment');

-- ─── §6 subject memberships ──────────────────────────────────────────────────

create table public.subject_enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  session_id uuid not null,
  subject_id uuid not null,
  -- Which group teaches it. Empty for an exemption, or for a subject the child
  -- chose before the school set up its group (part 6).
  teaching_group_id uuid,
  -- 'section_default': made by Rahat from a subject taught to the whole
  -- Section. 'chosen': recorded by staff for this child.
  source text not null,
  -- 'exempt': the child is excused from the subject.
  status text not null default 'active',
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id) on delete restrict,
  foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete restrict,
  foreign key (teaching_group_id, session_id, school_id)
    references public.teaching_groups (id, session_id, school_id) on delete restrict,
  constraint subject_enrollments_source_check check (source in ('section_default', 'chosen')),
  constraint subject_enrollments_status_check check (status in ('active', 'exempt')),
  constraint subject_enrollments_exempt_has_no_group check (status <> 'exempt' or teaching_group_id is null),
  constraint subject_enrollments_default_has_group check (
    source <> 'section_default' or (teaching_group_id is not null and status = 'active')
  ),
  constraint subject_enrollments_dates_check check (valid_to is null or valid_to >= valid_from)
);
comment on table public.subject_enrollments is
  'Which subjects a child studies each session and, once set, which teaching group teaches them, with dates. Rahat fills the whole-Section ones; staff record choices and exemptions (docs/school-architecture.md, part 6).';

alter table public.subject_enrollments enable row level security;
create unique index subject_enrollments_open_group_uq
  on public.subject_enrollments (student_id, teaching_group_id)
  where valid_to is null and teaching_group_id is not null;
create unique index subject_enrollments_open_ungrouped_uq
  on public.subject_enrollments (student_id, session_id, subject_id)
  where valid_to is null and teaching_group_id is null;
create index subject_enrollments_student_idx on public.subject_enrollments (student_id, school_id);
create index subject_enrollments_session_idx on public.subject_enrollments (session_id, school_id);
create index subject_enrollments_subject_idx on public.subject_enrollments (subject_id, school_id);
create index subject_enrollments_group_idx on public.subject_enrollments (teaching_group_id, session_id, school_id);
create index subject_enrollments_school_idx on public.subject_enrollments (school_id);
create trigger subject_enrollments_updated_at before update on public.subject_enrollments
  for each row execute function public.set_updated_at();

-- ─── §7 attendance ───────────────────────────────────────────────────────────

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  section_id uuid not null,
  session_id uuid not null,
  day date not null,
  -- Which part of the day the mark covers. Always the whole day for now; a
  -- school can take it more often later without a rebuild (part 9).
  slot text not null default 'day',
  -- Kept for period-wise attendance, which is designed but not built.
  teaching_group_id uuid,
  status text not null,
  notes text,
  division text not null default 'primary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  -- One mark for each child for each part of each day.
  unique (student_id, day, slot),
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  foreign key (section_id, session_id, school_id)
    references public.sections (id, session_id, school_id) on delete restrict,
  foreign key (teaching_group_id, session_id, school_id)
    references public.teaching_groups (id, session_id, school_id) on delete restrict,
  constraint attendance_slot_check check (slot = 'day'),
  constraint attendance_group_unused check (teaching_group_id is null),
  constraint attendance_notes_check check (notes is null or char_length(notes) <= 500),
  constraint attendance_division_check check (division in ('primary', 'secondary'))
);
comment on table public.attendance is
  'One attendance mark for each child for each day, kept with the Section the child was in that day (docs/school-architecture.md, part 9).';

alter table public.attendance enable row level security;
create index attendance_section_day_idx on public.attendance (section_id, day);
create index attendance_section_fk_idx on public.attendance (section_id, session_id, school_id);
create index attendance_student_idx on public.attendance (student_id, school_id);
create index attendance_group_idx on public.attendance (teaching_group_id, session_id, school_id);
create index attendance_school_div_idx on public.attendance (school_id, division);
create trigger attendance_updated_at before update on public.attendance
  for each row execute function public.set_updated_at();
create trigger attendance_status_vocab before insert or update on public.attendance
  for each row execute function public.validate_status_vocab('attendance_status');
create trigger attendance_history after update or delete on public.attendance
  for each row execute function public.log_entity_history('attendance');

-- ─── §8 tests ────────────────────────────────────────────────────────────────

-- A test can name a term of its own session only.
alter table public.session_terms
  add constraint session_terms_id_session_school_key unique (id, session_id, school_id);

-- The parts of a subject's assessment Rahat starts every school with; a school
-- adds its own as its own rows of the same domain (the admin writes vocab).
insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'assessment_component', 'theory', 'Theory', 1),
  (null, 'assessment_component', 'practical', 'Practical', 2),
  (null, 'assessment_component', 'internal_assessment', 'Internal assessment', 3),
  (null, 'assessment_component', 'project', 'Project', 4),
  (null, 'assessment_component', 'oral', 'Oral', 5);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teaching_group_id uuid not null,
  -- The group's session, filled by the guard, so a term must be its own.
  session_id uuid not null,
  term_id uuid,
  name text not null,
  -- A part of assessment (theory, practical …), or none.
  component text,
  -- How it is scored. Only marks today; grade scales arrive later and widen
  -- this (part 13, "Designed now, built later").
  grading text not null default 'marks',
  max_marks numeric(6,2) not null,
  conducted_on date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (teaching_group_id, session_id, school_id)
    references public.teaching_groups (id, session_id, school_id) on delete restrict,
  foreign key (term_id, session_id, school_id)
    references public.session_terms (id, session_id, school_id) on delete restrict,
  constraint assessments_name_check check (name = btrim(name) and name <> '' and char_length(name) <= 80),
  constraint assessments_grading_check check (grading = 'marks'),
  constraint assessments_max_marks_positive check (max_marks > 0)
);
comment on table public.assessments is
  'A test of one teaching group ("Mathematics for 8-B, Unit Test 1, out of 25"), with an optional term and part of assessment. Never deleted (docs/school-architecture.md, part 9; #73).';

alter table public.assessments enable row level security;
create index assessments_group_idx on public.assessments (teaching_group_id, session_id, school_id);
create index assessments_term_idx on public.assessments (term_id, session_id, school_id);
create index assessments_school_idx on public.assessments (school_id);
create trigger assessments_updated_at before update on public.assessments
  for each row execute function public.set_updated_at();

-- ─── §9 marks ────────────────────────────────────────────────────────────────

create table public.marks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  assessment_id uuid not null,
  student_id uuid not null,
  obtained_marks numeric(6,2),
  status text not null default 'submitted',
  notes text,
  division text not null default 'primary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  unique (assessment_id, student_id),
  foreign key (assessment_id, school_id)
    references public.assessments (id, school_id) on delete restrict,
  foreign key (student_id, school_id)
    references public.students (id, school_id) on delete restrict,
  constraint marks_obtained_nonneg check (obtained_marks is null or obtained_marks >= 0),
  constraint marks_notes_check check (notes is null or char_length(notes) <= 500),
  constraint marks_division_check check (division in ('primary', 'secondary'))
);
comment on table public.marks is
  'One mark for each child for each test: a number out of the test''s maximum, or absent. Only for a child in the test''s teaching group (#87).';

alter table public.marks enable row level security;
create index marks_assessment_idx on public.marks (assessment_id, school_id);
create index marks_student_idx on public.marks (student_id, school_id);
create index marks_school_div_idx on public.marks (school_id, division);
create trigger marks_updated_at before update on public.marks
  for each row execute function public.set_updated_at();
create trigger marks_status_vocab before insert or update on public.marks
  for each row execute function public.validate_status_vocab('marks_status');
create trigger marks_history after update or delete on public.marks
  for each row execute function public.log_entity_history('mark');

-- ─── §10 only Rahat's own words for statuses (#88) ───────────────────────────
-- The admin may add school rows to vocab, but a status is one of Rahat's: the
-- four attendance marks, the two mark statuses, and the claim and task states
-- the code is written for. A school's own attendance marks are designed for
-- later (part 13).

create or replace function public.validate_status_vocab()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text := tg_argv[0];
begin
  if not exists (
    select 1 from public.vocab v
    where v.domain = v_domain and v.code = new.status and v.school_id is null
  ) then
    raise exception '% is not a valid % value', new.status, v_domain
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ─── §11 the hidden split, re-poured ─────────────────────────────────────────
-- Same signature, same callers. A person counts in a half while they hold,
-- today (the day in India), a teaching assignment on an open group drawn from
-- a Section of that half, or a Class-teacher or co-class-teacher
-- responsibility for such a Section (part 14). Ended assignments confer
-- nothing (#64's note of 22 September 2026).

create or replace function public.in_division(s uuid, div text) returns boolean
  language sql stable security definer set search_path = '' as $$
  -- Only the original kinds count in a half: a school's own kind given a
  -- teaching assignment reaches no records through it (#187) until its codes
  -- reach the database (#186, #64).
  with me as (
    select st.id
    from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor')
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
    select 1
    from me
    cross join today
    join public.teaching_assignments ta on ta.staff_id = me.id and ta.school_id = s
    join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = s
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id
    join public.sections sec on sec.id = gs.section_id and sec.school_id = s
    where sec.division = div
      -- A group counts until the day it closes, as its assignments do.
      and (g.closed_on is null or g.closed_on >= today.d)
      and ta.valid_from <= today.d
      and (ta.valid_to is null or ta.valid_to >= today.d)
  ) or exists (
    select 1
    from me
    cross join today
    join public.responsibility_assignments ra on ra.staff_id = me.id and ra.school_id = s
    join public.sections sec on sec.id = ra.section_id and sec.school_id = s
    where ra.code in ('class_teacher', 'co_class_teacher')
      and sec.division = div
      and ra.valid_from <= today.d
      and (ra.valid_to is null or ra.valid_to >= today.d)
  );
$$;
comment on function public.in_division(uuid, text) is
  'True when the signed-in person, on one of the original kinds, today teaches an open group drawn from a Section of half div, or is Class teacher or co-class teacher of such a Section. The hidden primary/secondary split until #64 (docs/school-architecture.md, part 14). Re-poured in step 5a.';

create or replace function public.teaches_group(g uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.teaching_assignments ta
    join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
    where ta.teaching_group_id = g
      and st.user_id = (select auth.uid())
      and ta.valid_from <= (now() at time zone 'Asia/Kolkata')::date
      and (ta.valid_to is null or ta.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;
comment on function public.teaches_group(uuid) is
  'True when the signed-in person holds, today, a teaching assignment on group g in their own school. Decides who adds and changes a group''s tests (#73). Date-aware since step 5a.';

-- A child's split follows their current place (part 14): their place in the
-- school's current session (the one that covers today, else the latest), else
-- their latest place. A place made in advance for next session does not move
-- the child until the school makes that session current, which re-runs this
-- (schools_current_session_divisions). A child with no place keeps the split
-- they have. The copies on the child's parent links and
-- claims follow, so the teachers of the child's new half maintain them.
-- Records keep the split of the Section they were recorded in.
create or replace function public.student_division_follows(p_student uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_div text;
  v_school uuid;
begin
  select sec.division, e.school_id into v_div, v_school
  from public.enrollments e
  join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
  join public.academic_sessions ses on ses.id = e.session_id and ses.school_id = e.school_id
  join public.schools sch on sch.id = e.school_id
  where e.student_id = p_student
  order by (e.session_id is not distinct from sch.current_session_id) desc,
           ((now() at time zone 'Asia/Kolkata')::date
              between e.valid_from and coalesce(e.valid_to, ses.ends_on)) desc,
           e.valid_from desc
  limit 1;
  if v_div is null then
    return;
  end if;
  update public.students set division = v_div
    where id = p_student and school_id = v_school and division is distinct from v_div;
  update public.student_guardians set division = v_div
    where student_id = p_student and school_id = v_school and division is distinct from v_div;
  update public.identity_claims set division = v_div
    where student_id = p_student and school_id = v_school and division is distinct from v_div;
  update public.student_claims set division = v_div
    where student_id = p_student and school_id = v_school and division is distinct from v_div;
end;
$$;
comment on function public.student_division_follows(uuid) is
  'Sets a child''s hidden split from their current place, and the copies on their parent links and claims. Trigger-only. Step 5a.';
revoke execute on function public.student_division_follows(uuid) from public, anon, authenticated, service_role;

-- When the school chooses another current session, its children follow.
create or replace function public.schools_current_session_divisions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
begin
  for v_student in
    select distinct e.student_id from public.enrollments e where e.school_id = new.id
  loop
    perform public.student_division_follows(v_student);
  end loop;
  return null;
end;
$$;
revoke execute on function public.schools_current_session_divisions() from public, anon, authenticated;
create trigger schools_current_session_divisions
  after update of current_session_id on public.schools
  for each row when (old.current_session_id is distinct from new.current_session_id)
  execute function public.schools_current_session_divisions();

-- When a Class's level is corrected, step 3 moves its Sections to the other
-- half (class_levels_division_follows). Their places, attendance and marks,
-- and the children placed there, follow.
create or replace function public.sections_division_follows_records()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
begin
  update public.enrollments set division = new.division where section_id = new.id;
  update public.attendance set division = new.division where section_id = new.id;
  update public.marks m set division = new.division
  from public.assessments a, public.teaching_group_sections gs, public.enrollments e
  where a.id = m.assessment_id and gs.teaching_group_id = a.teaching_group_id
    and gs.section_id = new.id and e.section_id = new.id and e.student_id = m.student_id;
  for v_student in select distinct e.student_id from public.enrollments e where e.section_id = new.id loop
    perform public.student_division_follows(v_student);
  end loop;
  return null;
end;
$$;
revoke execute on function public.sections_division_follows_records() from public, anon, authenticated;
create trigger sections_division_follows_records
  after update of division on public.sections
  for each row when (old.division is distinct from new.division)
  execute function public.sections_division_follows_records();

-- ─── the rules on the records ────────────────────────────────────────────────
-- BEFORE triggers with stable HINTs. Each first steps aside for a signed-in
-- caller who holds none of the original kinds in the row's school, so the
-- policy refuses them and no wording here describes another school's records.
-- Trigger functions are security definer, search_path locked, callable by no
-- one.

create or replace function public.student_admissions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
    return new;
  end if;
  -- Serialise changes to one child's admissions and places.
  perform 1 from public.students where id = new.student_id for no key update;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id or new.school_id is distinct from old.school_id then
      raise exception 'an admission keeps its child (admission %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    -- Dated, never overwritten: the start stays; an open admission may be
    -- ended once; the Class admitted into and a leaving reason may be
    -- corrected.
    if new.admitted_on is distinct from old.admitted_on
       or (old.left_on is not null and new.left_on is distinct from old.left_on) then
      raise exception 'an admission''s dates are fixed once recorded (admission %)', old.id
        using errcode = 'check_violation', hint = 'admission_is_dated';
    end if;
    if old.left_on is null and new.left_on is not null then
      if exists (
        select 1 from public.enrollments e
        where e.admission_id = new.id and e.valid_to is null
      ) then
        raise exception 'end the child''s place in a Section before the admission (admission %)', new.id
          using errcode = 'check_violation', hint = 'admission_has_open_place';
      end if;
      if exists (
        select 1 from public.enrollments e
        where e.admission_id = new.id and e.valid_to > new.left_on
      ) then
        raise exception 'a place would last beyond the last day at school (admission %)', new.id
          using errcode = 'check_violation', hint = 'place_after_leaving';
      end if;
    end if;
    return new;
  end if;

  -- A child's admissions never overlap; the unique index keeps one open.
  if exists (
    select 1 from public.student_admissions a
    where a.student_id = new.student_id and a.id <> new.id
      and daterange(a.admitted_on, a.left_on, '[]') && daterange(new.admitted_on, new.left_on, '[]')
  ) then
    raise exception 'this child already has an admission covering those dates (child %)', new.student_id
      using errcode = 'check_violation', hint = 'admission_overlaps';
  end if;
  return new;
end;
$$;
revoke execute on function public.student_admissions_guard() from public, anon, authenticated;
create trigger student_admissions_guard
  before insert or update on public.student_admissions
  for each row execute function public.student_admissions_guard();

create or replace function public.enrollments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec record;
  v_adm record;
begin
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
    return new;
  end if;
  perform 1 from public.students where id = new.student_id for no key update;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.admission_id is distinct from old.admission_id
       or new.section_id is distinct from old.section_id
       or new.session_id is distinct from old.session_id
       or new.school_id is distinct from old.school_id then
      raise exception 'a place keeps its child, admission and Section; record a move instead (place %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    -- The split is the Section's, never the caller's.
    select sec.division into new.division from public.sections sec where sec.id = new.section_id;
    -- Dated, never overwritten: a roll number may be corrected, and an open
    -- place may be ended once. Nothing else changes.
    if new.valid_from is distinct from old.valid_from
       or (old.valid_to is not null and (new.valid_to is distinct from old.valid_to or new.status is distinct from old.status)) then
      raise exception 'a place''s dates are fixed once recorded (place %)', old.id
        using errcode = 'check_violation', hint = 'place_is_dated';
    end if;
    if old.valid_to is null and new.valid_to is not null then
      -- Ending a place: its attendance stays inside it.
      if exists (
        select 1 from public.attendance a
        where a.student_id = new.student_id and a.section_id = new.section_id and a.day > new.valid_to
          and a.day >= new.valid_from
          and not exists (
            select 1 from public.enrollments e
            where e.student_id = a.student_id and e.section_id = a.section_id and e.id <> new.id
              and a.day between e.valid_from and coalesce(e.valid_to, a.day)
          )
      ) then
        raise exception 'this child has attendance in the Section after that day (place %)', new.id
          using errcode = 'check_violation', hint = 'place_would_strand_attendance';
      end if;
      select a.left_on into v_adm from public.student_admissions a where a.id = new.admission_id;
      if v_adm.left_on is not null and new.valid_to > v_adm.left_on then
        raise exception 'a place cannot last beyond the last day at school (place %)', new.id
          using errcode = 'check_violation', hint = 'place_after_leaving';
      end if;
    end if;
    return new;
  end if;

  -- INSERT. The Section gives the session and the split.
  select sec.session_id, sec.division, ses.starts_on, ses.ends_on into v_sec
  from public.sections sec
  join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
  where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    -- The foreign key refuses it with its own message.
    return new;
  end if;
  new.session_id := v_sec.session_id;
  new.division := v_sec.division;

  if new.valid_from < v_sec.starts_on or new.valid_from > v_sec.ends_on
     or (new.valid_to is not null and new.valid_to > v_sec.ends_on) then
    raise exception 'a place lies inside its Section''s session (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_outside_session';
  end if;

  select a.admitted_on, a.left_on into v_adm
  from public.student_admissions a
  where a.id = new.admission_id and a.student_id = new.student_id and a.school_id = new.school_id;
  if not found then
    raise exception 'a place belongs to one of the child''s admissions (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_needs_admission';
  end if;
  if new.valid_from < v_adm.admitted_on then
    raise exception 'a place cannot start before the child''s admission (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_before_admission';
  end if;
  if v_adm.left_on is not null and (new.valid_to is null or new.valid_to > v_adm.left_on) then
    raise exception 'a place cannot last beyond the last day at school (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_after_leaving';
  end if;

  if new.valid_to is null and exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.session_id = new.session_id and e.valid_to is null
  ) then
    raise exception 'this child already has a place this session; move them instead (child %)', new.student_id
      using errcode = 'check_violation', hint = 'already_placed';
  end if;
  -- An open place lasts at most to its session's last day, so next session's
  -- place can be made before this session's place is ended (promotion).
  if exists (
    select 1
    from public.enrollments e
    join public.academic_sessions es on es.id = e.session_id and es.school_id = e.school_id
    where e.student_id = new.student_id and e.id <> new.id
      and daterange(e.valid_from, coalesce(e.valid_to, es.ends_on), '[]')
          && daterange(new.valid_from, coalesce(new.valid_to, v_sec.ends_on), '[]')
  ) then
    raise exception 'this child already has a place covering those dates (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_overlaps';
  end if;
  return new;
end;
$$;
revoke execute on function public.enrollments_guard() from public, anon, authenticated;
create trigger enrollments_guard
  before insert or update on public.enrollments
  for each row execute function public.enrollments_guard();

-- ─── how whole-Section subjects fill themselves, for children (part 6) ───────
-- Idempotent. For one child in one session: every open whole-section group of
-- a Section the child holds an open place in has an open 'section_default'
-- membership, unless the child is exempt from that subject; a 'section_default'
-- membership ends with the place it came from, with its group, or the day
-- before an exemption starts. 'chosen' memberships are never touched.

create or replace function public.sync_student_subjects(p_student uuid, p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m record;
  v_end date;
  v_place_end date;
  v_closed date;
  v_exempt date;
begin
  perform 1 from public.students where id = p_student for no key update;

  -- 1) End the memberships nothing justifies any more.
  for v_m in
    select se.*
    from public.subject_enrollments se
    where se.student_id = p_student and se.session_id = p_session
      and se.source = 'section_default' and se.valid_to is null
  loop
    v_end := null;
    -- The place it came from: the child's place in a Section of its group
    -- that covers its first day.
    select e.valid_to into v_place_end
    from public.enrollments e
    join public.teaching_group_sections gs
      on gs.section_id = e.section_id and gs.teaching_group_id = v_m.teaching_group_id
    where e.student_id = p_student
      and v_m.valid_from between e.valid_from and coalesce(e.valid_to, v_m.valid_from)
    order by e.valid_from desc
    limit 1;
    if v_place_end is not null then
      v_end := v_place_end;
    end if;
    select g.closed_on into v_closed from public.teaching_groups g where g.id = v_m.teaching_group_id;
    if v_closed is not null then
      v_end := least(coalesce(v_end, v_closed), greatest(v_closed, v_m.valid_from));
    end if;
    select min(x.valid_from) into v_exempt
    from public.subject_enrollments x
    where x.student_id = p_student and x.session_id = p_session and x.subject_id = v_m.subject_id
      and x.status = 'exempt' and x.valid_to is null;
    if v_exempt is not null then
      v_end := least(coalesce(v_end, v_exempt - 1), v_exempt - 1);
    end if;

    if v_end is not null then
      if v_end < v_m.valid_from then
        -- Exempt from before it began: it never held. No mark can depend on
        -- it (the exemption's own rule refuses one that would).
        delete from public.subject_enrollments where id = v_m.id;
      else
        update public.subject_enrollments set valid_to = v_end where id = v_m.id;
      end if;
    end if;
  end loop;

  -- 2) Add the missing ones, from the place's first day (or the day after the
  --    child's last membership of that group, so two never cover one day).
  insert into public.subject_enrollments
    (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from)
  select e.school_id, e.student_id, e.session_id, g.subject_id, g.id, 'section_default', 'active',
    greatest(
      e.valid_from,
      coalesce((
        select max(old.valid_to) + 1
        from public.subject_enrollments old
        where old.student_id = e.student_id and old.teaching_group_id = g.id
      ), e.valid_from)
    )
  from public.enrollments e
  join public.teaching_group_sections gs on gs.section_id = e.section_id
  join public.teaching_groups g on g.id = gs.teaching_group_id
  where e.student_id = p_student and e.session_id = p_session and e.valid_to is null
    and g.kind = 'whole_section' and g.closed_on is null
    and not exists (
      select 1 from public.subject_enrollments se
      where se.student_id = e.student_id and se.teaching_group_id = g.id and se.valid_to is null
    )
    -- Never against the child's own record of the subject: an exemption, or a
    -- choice not yet in a group.
    and not exists (
      select 1 from public.subject_enrollments se
      where se.student_id = e.student_id and se.session_id = e.session_id
        and se.subject_id = g.subject_id and se.teaching_group_id is null and se.valid_to is null
    );
end;
$$;
comment on function public.sync_student_subjects(uuid, uuid) is
  'Makes one child''s whole-Section subject memberships in one session match their open places, the open whole-section groups of those Sections and their exemptions. Never touches a chosen membership. Trigger-only. Step 5a.';
revoke execute on function public.sync_student_subjects(uuid, uuid) from public, anon, authenticated, service_role;

-- After a place is made or ended: the child's subjects and split follow.
create or replace function public.enrollments_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_student_subjects(new.student_id, new.session_id);
  perform public.student_division_follows(new.student_id);
  return null;
end;
$$;
revoke execute on function public.enrollments_follow() from public, anon, authenticated;
create trigger enrollments_follow
  after insert or update of valid_to, status on public.enrollments
  for each row execute function public.enrollments_follow();

-- A new whole-section group for a Section (step 4b's sync_section_teaching):
-- the children placed in the Section join it.
create or replace function public.teaching_group_sections_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e record;
begin
  for v_e in
    select e.student_id, e.session_id from public.enrollments e
    where e.section_id = new.section_id and e.valid_to is null
  loop
    perform public.sync_student_subjects(v_e.student_id, v_e.session_id);
  end loop;
  return null;
end;
$$;
revoke execute on function public.teaching_group_sections_follow() from public, anon, authenticated;
create trigger teaching_group_sections_follow
  after insert on public.teaching_group_sections
  for each row execute function public.teaching_group_sections_follow();

-- A closed group's memberships end on the day it closes, as its teaching
-- assignments do (step 4b, §7), or on their own first day if that is later,
-- and never after their session's last day.
create or replace function public.teaching_groups_closed_ends_memberships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.subject_enrollments se
  set valid_to = least(greatest(new.closed_on, se.valid_from), ses.ends_on)
  from public.academic_sessions ses
  where se.teaching_group_id = new.id and se.school_id = new.school_id and se.valid_to is null
    and ses.id = se.session_id and ses.school_id = se.school_id;
  return null;
end;
$$;
revoke execute on function public.teaching_groups_closed_ends_memberships() from public, anon, authenticated;
create trigger teaching_groups_closed_ends_memberships
  after update of closed_on on public.teaching_groups
  for each row when (old.closed_on is null and new.closed_on is not null)
  execute function public.teaching_groups_closed_ends_memberships();

-- Step 4b's sections_remove_teaching, re-poured with one more line: a whole
-- school being deleted takes its records with it, as for every table (and as
-- class_subjects_subject_in_use already says). Without it the school's
-- Sections, removed by the cascade, delete their whole-section groups ahead
-- of the cascade, and the children's memberships of those groups (on delete
-- restrict, above) refuse the whole delete. An empty Section's removal is
-- unchanged.
create or replace function public.sections_remove_teaching()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.schools sc where sc.id = old.school_id) then
    return old;
  end if;
  delete from public.teaching_groups g
  where g.kind = 'whole_section' and g.school_id = old.school_id
    and exists (
      select 1 from public.teaching_group_sections gs
      where gs.teaching_group_id = g.id and gs.section_id = old.id
    );
  delete from public.teaching_group_sections gs where gs.section_id = old.id;
  return old;
end;
$$;

create or replace function public.subject_enrollments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group record;
  v_ses record;
begin
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.session_id is distinct from old.session_id
       or new.subject_id is distinct from old.subject_id
       or new.school_id is distinct from old.school_id
       or new.source is distinct from old.source
       or new.status is distinct from old.status
       or new.valid_from is distinct from old.valid_from
       or (old.teaching_group_id is not null and new.teaching_group_id is distinct from old.teaching_group_id)
       or (old.valid_to is not null and new.valid_to is distinct from old.valid_to) then
      raise exception 'a subject membership is dated: it can be given its group once, and ended once (membership %)', old.id
        using errcode = 'check_violation', hint = 'membership_is_dated';
    end if;
    if old.valid_to is null and new.valid_to is not null and new.teaching_group_id is not null and exists (
      select 1
      from public.marks mk
      join public.assessments a on a.id = mk.assessment_id
      where mk.student_id = new.student_id and a.teaching_group_id = new.teaching_group_id
        and a.conducted_on > new.valid_to
        and not exists (
          select 1 from public.subject_enrollments o
          where o.student_id = new.student_id and o.teaching_group_id = new.teaching_group_id
            and o.id <> new.id and o.status = 'active'
            and a.conducted_on between o.valid_from and coalesce(o.valid_to, a.conducted_on)
        )
    ) then
      raise exception 'this child has marks in that group after that day (membership %)', new.id
        using errcode = 'check_violation', hint = 'membership_would_strand_marks';
    end if;
  end if;

  select ses.starts_on, ses.ends_on into v_ses
  from public.academic_sessions ses where ses.id = new.session_id and ses.school_id = new.school_id;
  if found and (new.valid_from < v_ses.starts_on or new.valid_from > v_ses.ends_on
                or (new.valid_to is not null and new.valid_to > v_ses.ends_on)) then
    raise exception 'a subject membership lies inside its session (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_outside_session';
  end if;

  -- A group (new, or given now) teaches this subject, and draws from a Section
  -- the child is placed in on the membership's first day.
  if new.teaching_group_id is not null
     and (tg_op = 'INSERT' or old.teaching_group_id is null) then
    select g.subject_id, g.closed_on into v_group
    from public.teaching_groups g
    where g.id = new.teaching_group_id and g.school_id = new.school_id;
    if found then
      if v_group.closed_on is not null and new.valid_from > v_group.closed_on then
        raise exception 'that teaching group has closed (child %)', new.student_id
          using errcode = 'check_violation', hint = 'group_closed';
      end if;
      if v_group.subject_id <> new.subject_id then
        raise exception 'that teaching group teaches another subject (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_group_subject';
      end if;
      if not exists (
        select 1
        from public.enrollments e
        join public.teaching_group_sections gs
          on gs.section_id = e.section_id and gs.teaching_group_id = new.teaching_group_id
        where e.student_id = new.student_id
          and new.valid_from between e.valid_from and coalesce(e.valid_to, new.valid_from)
      ) then
        raise exception 'the child is not in a Section that group draws from on that day (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_needs_place';
      end if;
    end if;
  elsif tg_op = 'INSERT' and not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.session_id = new.session_id
      and new.valid_from between e.valid_from and coalesce(e.valid_to, new.valid_from)
  ) then
    raise exception 'the child has no place this session on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_needs_place';
  end if;

  -- One account of each subject at a time: an exemption, or a choice not yet
  -- in a group, stands alone; grouped memberships (theory and a practical
  -- batch) may sit side by side. Rahat's own whole-Section memberships give
  -- way to an exemption (sync above).
  if tg_op = 'INSERT' and new.valid_to is null then
    if new.teaching_group_id is null then
      if exists (
        select 1 from public.subject_enrollments o
        where o.student_id = new.student_id and o.session_id = new.session_id
          and o.subject_id = new.subject_id and o.valid_to is null
          and (o.teaching_group_id is null or o.source = 'chosen' or new.status <> 'exempt')
      ) then
        raise exception 'this child already has that subject recorded this session (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_conflict';
      end if;
    elsif exists (
      select 1 from public.subject_enrollments o
      where o.student_id = new.student_id and o.session_id = new.session_id
        and o.subject_id = new.subject_id and o.valid_to is null and o.teaching_group_id is null
    ) then
      raise exception 'this child is exempt from that subject, or has it recorded without a group (child %)', new.student_id
        using errcode = 'check_violation', hint = 'membership_conflict';
    end if;
  end if;

  -- An exemption cannot start before marks already given in that subject.
  if tg_op = 'INSERT' and new.status = 'exempt' and exists (
    select 1
    from public.marks mk
    join public.assessments a on a.id = mk.assessment_id
    join public.teaching_groups g on g.id = a.teaching_group_id
    where mk.student_id = new.student_id and g.session_id = new.session_id
      and g.subject_id = new.subject_id and a.conducted_on >= new.valid_from
  ) then
    raise exception 'this child has marks in that subject from that day on (child %)', new.student_id
      using errcode = 'check_violation', hint = 'exemption_would_strand_marks';
  end if;
  return new;
end;
$$;
revoke execute on function public.subject_enrollments_guard() from public, anon, authenticated;
create trigger subject_enrollments_guard
  before insert or update on public.subject_enrollments
  for each row execute function public.subject_enrollments_guard();

-- Whole-Section memberships are Rahat's to make and end (sync above); a
-- person records a choice or an exemption instead. SECURITY INVOKER on
-- purpose: current_user is then the role that made the change, which is the
-- API's role for a person and the function owner inside Rahat's own sync.
create or replace function public.subject_enrollments_section_default_is_rahats()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon', 'service_role')
     and (new.source = 'section_default' or (tg_op = 'UPDATE' and old.source = 'section_default')) then
    raise exception 'whole-Section subjects follow the child''s Section; record an exemption instead (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_section_default';
  end if;
  return new;
end;
$$;
revoke execute on function public.subject_enrollments_section_default_is_rahats() from public, anon, authenticated;
create trigger subject_enrollments_section_default_is_rahats
  before insert or update on public.subject_enrollments
  for each row execute function public.subject_enrollments_section_default_is_rahats();

-- An exemption recorded or ended: Rahat's whole-Section memberships follow.
create or replace function public.subject_enrollments_exemption_follows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_student_subjects(new.student_id, new.session_id);
  return null;
end;
$$;
revoke execute on function public.subject_enrollments_exemption_follows() from public, anon, authenticated;
create trigger subject_enrollments_exemption_follows
  after insert or update of valid_to on public.subject_enrollments
  for each row when (new.teaching_group_id is null)
  execute function public.subject_enrollments_exemption_follows();

create or replace function public.attendance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec record;
begin
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.section_id is distinct from old.section_id
       or new.session_id is distinct from old.session_id
       or new.day is distinct from old.day
       or new.slot is distinct from old.slot
       or new.school_id is distinct from old.school_id then
      raise exception 'an attendance mark keeps its child, Section and day (mark %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    select sec.division into new.division from public.sections sec where sec.id = new.section_id;
    return new;
  end if;

  select sec.session_id, sec.division into v_sec
  from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    return new;
  end if;
  new.session_id := v_sec.session_id;
  new.division := v_sec.division;
  -- The child held a place in this Section that day (#87).
  if not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.section_id = new.section_id
      and new.day between e.valid_from and coalesce(e.valid_to, new.day)
  ) then
    raise exception 'the child was not in that Section on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'attendance_needs_place';
  end if;
  return new;
end;
$$;
revoke execute on function public.attendance_guard() from public, anon, authenticated;
create trigger attendance_guard
  before insert or update on public.attendance
  for each row execute function public.attendance_guard();

create or replace function public.assessments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ses record;
begin
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.teaching_group_id is distinct from old.teaching_group_id
       or new.session_id is distinct from old.session_id
       or new.school_id is distinct from old.school_id then
      raise exception 'a test keeps its teaching group (test %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
  else
    select g.session_id into new.session_id
    from public.teaching_groups g where g.id = new.teaching_group_id and g.school_id = new.school_id;
    if not found then
      return new;
    end if;
  end if;

  if new.component is not null and not exists (
    select 1 from public.vocab v
    where v.domain = 'assessment_component' and v.code = new.component
      and (v.school_id is null or v.school_id = new.school_id)
  ) then
    raise exception 'not a part of assessment Rahat or this school knows (%)', new.component
      using errcode = 'check_violation', hint = 'test_component_unknown';
  end if;

  if new.conducted_on is not null then
    select ses.starts_on, ses.ends_on into v_ses
    from public.academic_sessions ses where ses.id = new.session_id and ses.school_id = new.school_id;
    if found and (new.conducted_on < v_ses.starts_on or new.conducted_on > v_ses.ends_on) then
      raise exception 'a test is held inside its group''s session (test %)', new.id
        using errcode = 'check_violation', hint = 'test_outside_session';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.max_marks < old.max_marks and exists (
      select 1 from public.marks mk where mk.assessment_id = new.id and mk.obtained_marks > new.max_marks
    ) then
      raise exception 'a mark already given is above that maximum (test %)', new.id
        using errcode = 'check_violation', hint = 'test_max_below_mark';
    end if;
    if new.conducted_on is distinct from old.conducted_on and new.conducted_on is not null and exists (
      select 1 from public.marks mk
      where mk.assessment_id = new.id
        and not exists (
          select 1 from public.subject_enrollments se
          where se.student_id = mk.student_id and se.teaching_group_id = new.teaching_group_id
            and se.status = 'active'
            and new.conducted_on between se.valid_from and coalesce(se.valid_to, new.conducted_on)
        )
    ) then
      raise exception 'a child with a mark was not in the group on that day (test %)', new.id
        using errcode = 'check_violation', hint = 'test_date_strands_marks';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.assessments_guard() from public, anon, authenticated;
create trigger assessments_guard
  before insert or update on public.assessments
  for each row execute function public.assessments_guard();

create or replace function public.marks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_test record;
  v_div text;
begin
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.assessment_id is distinct from old.assessment_id
    or new.student_id is distinct from old.student_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a mark keeps its test and its child (mark %)', old.id
      using errcode = 'check_violation', hint = 'record_moves';
  end if;

  select a.teaching_group_id, a.max_marks, a.conducted_on into v_test
  from public.assessments a where a.id = new.assessment_id and a.school_id = new.school_id;
  if not found then
    return new;
  end if;
  if new.obtained_marks is not null and new.obtained_marks > v_test.max_marks then
    raise exception 'a mark cannot be above the test''s maximum (mark %)', new.id
      using errcode = 'check_violation', hint = 'mark_over_max';
  end if;

  -- The child is in the test's teaching group (on the day it was held, when
  -- it has one) (#87). A mark already given keeps its child; only a new one
  -- is checked.
  if tg_op = 'INSERT' and not exists (
    select 1 from public.subject_enrollments se
    where se.student_id = new.student_id and se.teaching_group_id = v_test.teaching_group_id
      and se.status = 'active'
      and (v_test.conducted_on is null
           or v_test.conducted_on between se.valid_from and coalesce(se.valid_to, v_test.conducted_on))
  ) then
    raise exception 'the child is not in that test''s teaching group (child %)', new.student_id
      using errcode = 'check_violation', hint = 'mark_needs_membership';
  end if;

  -- The split of the Section the child sat the test from, never the caller's.
  select sec.division into v_div
  from public.enrollments e
  join public.teaching_group_sections gs
    on gs.section_id = e.section_id and gs.teaching_group_id = v_test.teaching_group_id
  join public.sections sec on sec.id = e.section_id
  where e.student_id = new.student_id
  order by (v_test.conducted_on is not null
            and v_test.conducted_on between e.valid_from and coalesce(e.valid_to, v_test.conducted_on)) desc,
           e.valid_from desc
  limit 1;
  new.division := coalesce(v_div, new.division);
  return new;
end;
$$;
revoke execute on function public.marks_guard() from public, anon, authenticated;
create trigger marks_guard
  before insert or update on public.marks
  for each row execute function public.marks_guard();

-- ─── §12 admit, place, move, end a place, withdraw ───────────────────────────
-- Each runs as the signed-in person (security invoker), so the table rules
-- decide who may: staff who see every child, or a teacher in the child's half,
-- until #64. Screens decide the narrower rule of part 10's "Who does what".
-- Each writes a ledger line with ids and dates, never a name, except
-- student.created, which carries the name as the manual add always has.

create or replace function public.admit_student(
  p_student_id uuid,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_student record;
  v_section record;
  v_class uuid := p_class_level_id;
  v_admission uuid;
  v_place uuid;
  v_actor uuid;
begin
  select s.id, s.school_id into v_student from public.students s where s.id = p_student_id;
  if not found then
    raise exception 'no such child' using errcode = 'no_data_found', hint = 'record_moves';
  end if;
  if p_admitted_on is null then
    raise exception 'an admission needs its date' using errcode = 'check_violation', hint = 'admission_is_dated';
  end if;
  if exists (
    select 1 from public.student_admissions a where a.student_id = p_student_id and a.left_on is null
  ) then
    raise exception 'this child is already admitted (child %)', p_student_id
      using errcode = 'check_violation', hint = 'already_admitted';
  end if;

  if p_section_id is not null then
    select sec.id, sec.class_level_id, ses.starts_on into v_section
    from public.sections sec
    join public.academic_sessions ses on ses.id = sec.session_id
    where sec.id = p_section_id and sec.school_id = v_student.school_id;
    if not found then
      raise exception 'no such Section in this school' using errcode = 'check_violation', hint = 'class_unknown';
    end if;
    if v_class is not null and v_class <> v_section.class_level_id then
      raise exception 'that Section is in another Class' using errcode = 'check_violation', hint = 'class_unknown';
    end if;
    v_class := v_section.class_level_id;
  end if;
  if v_class is null or not exists (
    select 1 from public.class_levels cl where cl.id = v_class and cl.school_id = v_student.school_id
  ) then
    raise exception 'a child is admitted into a Class of this school' using errcode = 'check_violation', hint = 'class_unknown';
  end if;

  insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id)
  values (v_student.school_id, p_student_id, p_admitted_on, v_class)
  returning id into v_admission;

  if p_section_id is not null then
    -- A child admitted before the session starts takes the seat on its first day.
    insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from, roll_no)
    values (v_student.school_id, p_student_id, v_admission, p_section_id,
            (select sec.session_id from public.sections sec where sec.id = p_section_id),
            greatest(p_admitted_on, v_section.starts_on), nullif(btrim(p_roll_no), ''))
    returning id into v_place;
  end if;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_student.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_student.school_id, v_actor, 'student', p_student_id, 'student.admitted',
          jsonb_build_object('admission_id', v_admission, 'admitted_on', p_admitted_on,
                             'class_level_id', v_class, 'enrollment_id', v_place));

  return jsonb_build_object('student_id', p_student_id, 'admission_id', v_admission, 'enrollment_id', v_place);
end;
$$;
comment on function public.admit_student(uuid, uuid, date, uuid, text) is
  'Admits a child already on the school''s list (a child who comes back keeps their admission number): a new admission into a Class, and a place in a Section when one is given. Runs as the caller. Step 5a.';
revoke execute on function public.admit_student(uuid, uuid, date, uuid, text) from public, anon;
grant execute on function public.admit_student(uuid, uuid, date, uuid, text) to authenticated;

create or replace function public.admit_and_place_student(
  p_school_id uuid,
  p_full_name text,
  p_date_of_birth date,
  p_father_name text,
  p_mother_name text,
  p_admission_no text,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_class uuid := p_class_level_id;
  v_division text;
  v_student uuid;
  v_actor uuid;
begin
  if p_full_name is null or btrim(p_full_name) = '' then
    raise exception 'a new child needs a name' using errcode = 'check_violation', hint = 'record_moves';
  end if;
  if p_section_id is not null then
    select sec.class_level_id into v_class
    from public.sections sec where sec.id = p_section_id and sec.school_id = p_school_id;
    if v_class is null or (p_class_level_id is not null and p_class_level_id <> v_class) then
      raise exception 'that Section is not in this school, or is in another Class'
        using errcode = 'check_violation', hint = 'class_unknown';
    end if;
  end if;
  select cl.division into v_division
  from public.class_levels cl where cl.id = v_class and cl.school_id = p_school_id;
  if v_division is null then
    raise exception 'a child is admitted into a Class of this school' using errcode = 'check_violation', hint = 'class_unknown';
  end if;

  begin
    insert into public.students
      (school_id, division, full_name, date_of_birth, father_name, mother_name, admission_no, source, entered_via)
    values
      (p_school_id, v_division, btrim(p_full_name), p_date_of_birth,
       nullif(btrim(p_father_name), ''), nullif(btrim(p_mother_name), ''),
       nullif(btrim(p_admission_no), ''), 'manual', 'admit_and_place_student')
    returning id into v_student;
  exception when unique_violation then
    raise exception 'that admission number already belongs to another child in this school'
      using errcode = 'unique_violation', hint = 'admission_no_taken';
  end;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = p_school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_actor, 'student', v_student, 'student.created',
          jsonb_build_object('full_name', btrim(p_full_name), 'division', v_division, 'source', 'manual'));

  return public.admit_student(v_student, v_class, p_admitted_on, p_section_id, p_roll_no);
end;
$$;
comment on function public.admit_and_place_student(uuid, text, date, text, text, text, uuid, date, uuid, text) is
  'Adds a new child, admits them into a Class and, when a Section is given, places them in it: one transaction, so a child is never left half made (#146). An admission number another child holds is refused (#86). Runs as the caller. Step 5a.';
revoke execute on function public.admit_and_place_student(uuid, text, date, text, text, text, uuid, date, uuid, text) from public, anon;
grant execute on function public.admit_and_place_student(uuid, text, date, text, text, text, uuid, date, uuid, text) to authenticated;

create or replace function public.place_student(
  p_student_id uuid,
  p_section_id uuid,
  p_from date,
  p_roll_no text default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_adm record;
  v_section record;
  v_place uuid;
  v_actor uuid;
begin
  select a.id, a.school_id, a.class_level_id into v_adm
  from public.student_admissions a
  where a.student_id = p_student_id and a.left_on is null;
  if not found then
    raise exception 'admit the child before placing them (child %)', p_student_id
      using errcode = 'check_violation', hint = 'not_admitted';
  end if;
  select sec.session_id, sec.class_level_id into v_section
  from public.sections sec where sec.id = p_section_id and sec.school_id = v_adm.school_id;
  if not found then
    raise exception 'no such Section in this school' using errcode = 'check_violation', hint = 'class_unknown';
  end if;

  insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from, roll_no)
  values (v_adm.school_id, p_student_id, v_adm.id, p_section_id, v_section.session_id, p_from,
          nullif(btrim(p_roll_no), ''))
  returning id into v_place;

  -- A child a form added by itself has no Class yet: their first place says it.
  if v_adm.class_level_id is null then
    update public.student_admissions set class_level_id = v_section.class_level_id where id = v_adm.id;
  end if;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_adm.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_adm.school_id, v_actor, 'enrollment', v_place, 'enrollment.placed',
          jsonb_build_object('student_id', p_student_id, 'section_id', p_section_id, 'valid_from', p_from));
  return v_place;
end;
$$;
comment on function public.place_student(uuid, uuid, date, text) is
  'Places an admitted child in a Section from a date ("Place in a Section", #77). Runs as the caller. Step 5a.';
revoke execute on function public.place_student(uuid, uuid, date, text) from public, anon;
grant execute on function public.place_student(uuid, uuid, date, text) to authenticated;

create or replace function public.move_student(
  p_enrollment_id uuid,
  p_to_section_id uuid,
  p_on date,
  p_roll_no text default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_place record;
  v_to_session uuid;
  v_new uuid;
  v_actor uuid;
begin
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  if not found or v_place.valid_to is not null then
    raise exception 'only a current place can be moved' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;
  select sec.session_id into v_to_session
  from public.sections sec where sec.id = p_to_section_id and sec.school_id = v_place.school_id;
  if v_to_session is null or v_to_session <> v_place.session_id or p_to_section_id = v_place.section_id then
    raise exception 'a move is to another Section of the same session' using errcode = 'check_violation', hint = 'move_same_session';
  end if;
  if p_on is null or p_on <= v_place.valid_from then
    raise exception 'a move starts after the place it ends began' using errcode = 'check_violation', hint = 'move_date';
  end if;

  update public.enrollments set valid_to = p_on - 1, status = 'section_changed' where id = p_enrollment_id;
  insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from, roll_no)
  values (v_place.school_id, v_place.student_id, v_place.admission_id, p_to_section_id, v_to_session, p_on,
          nullif(btrim(p_roll_no), ''))
  returning id into v_new;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_place.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_place.school_id, v_actor, 'enrollment', v_new, 'enrollment.moved',
          jsonb_build_object('student_id', v_place.student_id, 'from_enrollment_id', p_enrollment_id,
                             'to_section_id', p_to_section_id, 'on', p_on));
  return v_new;
end;
$$;
comment on function public.move_student(uuid, uuid, date, text) is
  'Moves a child to another Section of the same session from a date: the old place ends the day before, marked section_changed, and a new place begins. Runs as the caller. Step 5a.';
revoke execute on function public.move_student(uuid, uuid, date, text) from public, anon;
grant execute on function public.move_student(uuid, uuid, date, text) to authenticated;

create or replace function public.end_enrollment(
  p_enrollment_id uuid,
  p_on date,
  p_status text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_place record;
  v_actor uuid;
begin
  if p_status is null or p_status not in ('promoted', 'repeated', 'completed', 'withdrawn') then
    raise exception 'a place ends as promoted, repeated, completed or withdrawn' using errcode = 'check_violation', hint = 'place_status';
  end if;
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  if not found or v_place.valid_to is not null then
    raise exception 'only a current place can be ended' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;
  if p_on is null or p_on < v_place.valid_from then
    raise exception 'a place ends on or after its first day' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;

  update public.enrollments set valid_to = p_on, status = p_status where id = p_enrollment_id;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_place.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_place.school_id, v_actor, 'enrollment', p_enrollment_id, 'enrollment.ended',
          jsonb_build_object('student_id', v_place.student_id, 'on', p_on, 'status', p_status));
end;
$$;
comment on function public.end_enrollment(uuid, date, text) is
  'Ends a child''s place on its last day: promoted, repeated or completed at the end of a session, or withdrawn when the child is taken out of the Section but stays at the school (#78). Runs as the caller. Step 5a.';
revoke execute on function public.end_enrollment(uuid, date, text) from public, anon;
grant execute on function public.end_enrollment(uuid, date, text) to authenticated;

create or replace function public.withdraw_student(
  p_student_id uuid,
  p_on date,
  p_reason text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_adm record;
  v_actor uuid;
begin
  select a.id, a.school_id into v_adm
  from public.student_admissions a where a.student_id = p_student_id and a.left_on is null;
  if not found then
    raise exception 'this child is not admitted (child %)', p_student_id
      using errcode = 'check_violation', hint = 'not_admitted';
  end if;
  if p_on is null or p_reason is null or btrim(p_reason) = '' then
    raise exception 'withdrawing a child needs a date and a reason' using errcode = 'check_violation', hint = 'admission_is_dated';
  end if;
  if exists (
    select 1 from public.enrollments e
    where e.admission_id = v_adm.id and e.valid_to is null and e.valid_from > p_on
  ) then
    raise exception 'the child has a place starting after that day' using errcode = 'check_violation', hint = 'place_after_leaving';
  end if;

  update public.enrollments set valid_to = p_on, status = 'withdrawn'
  where admission_id = v_adm.id and valid_to is null;
  update public.student_admissions set left_on = p_on, leaving_reason = btrim(p_reason) where id = v_adm.id;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_adm.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_adm.school_id, v_actor, 'student', p_student_id, 'student.withdrawn',
          jsonb_build_object('admission_id', v_adm.id, 'on', p_on));
end;
$$;
comment on function public.withdraw_student(uuid, date, text) is
  'Withdraws a child from the school: their place ends, marked withdrawn, and their admission ends with the last day and the reason (#78). Nothing is deleted; their parents still see them. Runs as the caller. Step 5a.';
revoke execute on function public.withdraw_student(uuid, date, text) from public, anon;
grant execute on function public.withdraw_student(uuid, date, text) to authenticated;

-- ─── §13 the parent functions, on the new tables ─────────────────────────────
-- Same names, signatures and gates (is_guardian_of(), the confirmation gate).
-- A child is labelled by their open place in the school's current session,
-- so they appear once (#66); a child with no such place is still listed,
-- without a label, so a parent still sees a child whose place has ended (#78).

create or replace function public.parent_children_display()
returns table (student_id uuid, school_id uuid, school_name text, class_label text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.school_id, sch.name, cur.label
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  where g.user_id = (select auth.uid())
    and sg.confirmed_at is not null
    and sg.confirmed_by = g.user_id
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null;
$$;

create or replace function public.parent_pending_confirmations()
returns table (school_id uuid, school_name text, student_id uuid, student_full_name text, class_label text)
language sql stable security definer set search_path = '' as $$
  select sg.school_id, sch.name, s.id, s.full_name, cur.label
  from public.student_guardians sg
  join public.guardians g
    on g.id = sg.guardian_id and g.school_id = sg.school_id
  join public.students s
    on s.id = sg.student_id and s.school_id = sg.school_id
  join public.schools sch on sch.id = s.school_id
  -- A child with no place this session must still be answerable for.
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  where g.user_id = (select auth.uid())
    and not (sg.confirmed_at is not null and sg.confirmed_by = g.user_id)
    and not (sg.denied_at is not null and sg.denied_by = g.user_id)
    and s.archived_at is null;
$$;

-- One row per day now: attendance is marked once a day on the Section. The
-- columns keep their names: class_label is the Section's label (8-B), section
-- its own name, subject is empty (a day's mark has none), grade the Class's
-- level and academic_year the session's name. Never attendance.notes.
create or replace function public.parent_child_attendance(stu uuid)
returns table (day date, status text, class_label text, section text, subject text, grade smallint, academic_year text)
language sql stable security definer set search_path = '' as $$
  with child as (
    select s.id, s.school_id
    from public.students s
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  )
  select a.day, a.status, public.section_label(cl.name, cl.short_name, sec.name), sec.name,
         null::text, cl.standard_level, ses.name
  from child
  join public.attendance a
    on a.student_id = child.id and a.school_id = child.school_id
  -- Every join carries school_id, so a row never borrows another school's names.
  join public.sections sec on sec.id = a.section_id and sec.school_id = a.school_id
  join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
  order by a.day desc;
$$;
comment on function public.parent_child_attendance(uuid) is
  'A parent''s read of ONE OF THEIR OWN children''s attendance: day, status and the Section it was marked in. Gated by is_guardian_of(), so it carries the confirmation gate. Never returns attendance.notes, which is the teacher''s internal note. Re-poured on Sections in step 5a.';

-- ─── §14 the form reader's commit ────────────────────────────────────────────
-- Same transaction and gate as 20260706140000 (ADR 0012), with three changes:
--   * a new child is ADMITTED: into the Class the office chose on the Tasks
--     screen (p_class_level_id; #84), or, on the automatic path, into no Class
--     yet, taking the capturer's one half (p_division) and listed "Not placed
--     in a Section" until someone places them (#77). Rahat never places a
--     child by itself.
--   * the admission number is unique on the child (§3): a number another
--     child holds is the register alarm, as identity_claims already raised.
--   * attaching to a child fills a blank admission number, as it fills the
--     other blanks.
-- The form's open tasks are linked to the child by a trigger on
-- document_links (§15), not by the caller (#110).

drop function public.commit_document_identity(uuid, uuid, text, text, uuid, text, jsonb, text);

create or replace function public.commit_document_identity(
  p_school_id uuid,
  p_document_id uuid,
  p_commit_key text,
  p_mode text,
  p_student_id uuid,
  p_class_level_id uuid,
  p_division text,
  p_fields jsonb,
  p_admission_normalized text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor_staff uuid;
  v_student_id uuid;
  v_division text;
  v_created boolean := false;
  v_claim_count integer := 0;
  v_key text;
  v_val jsonb;
  v_full_name text;
  v_existing record;
  v_doc record;
  v_holder uuid;
  v_flipped integer;
begin
  select st.id into v_actor_staff
    from public.staff st
   where st.user_id = auth.uid() and st.school_id = p_school_id;
  if v_actor_staff is null then
    raise exception 'not_member: the caller holds no staff row in this school';
  end if;

  if p_mode not in ('new', 'attach') then
    raise exception 'invalid_mode: %', p_mode;
  end if;
  if p_fields is null or jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'invalid_fields: expected a jsonb object';
  end if;

  v_full_name := p_fields->'full_name'->>'value';

  -- ── 1) the gate: flip staged → committed, or report the calm no-op ─────────
  update public.documents d
     set extraction_status = 'committed', commit_key = p_commit_key
   where d.id = p_document_id
     and d.school_id = p_school_id
     and d.extraction_status = 'staged';
  get diagnostics v_flipped = row_count;

  if v_flipped = 0 then
    select d.extraction_status, d.commit_key into v_doc
      from public.documents d
     where d.id = p_document_id and d.school_id = p_school_id;
    if v_doc is null then
      raise exception 'not_found: no such document in this school';
    end if;
    if v_doc.extraction_status = 'committed' then
      select dl.entity_id into v_student_id
        from public.document_links dl
       where dl.document_id = p_document_id
         and dl.school_id = p_school_id
         and dl.entity_type = 'student'
       limit 1;
      return jsonb_build_object(
        'outcome', 'already_committed',
        'idempotent', v_doc.commit_key is not distinct from p_commit_key,
        'student_id', v_student_id
      );
    end if;
    return jsonb_build_object('outcome', 'not_staged', 'status', v_doc.extraction_status);
  end if;

  -- ── 2) the student row, and a new child's admission ─────────────────────────
  if p_mode = 'new' then
    if v_full_name is null or btrim(v_full_name) = '' then
      raise exception 'missing_name: a new student needs a name';
    end if;
    if p_class_level_id is not null then
      select cl.division into v_division
        from public.class_levels cl
       where cl.id = p_class_level_id and cl.school_id = p_school_id;
      if v_division is null then
        raise exception 'unknown_class: no such Class in this school';
      end if;
    elsif p_division in ('primary', 'secondary') then
      v_division := p_division;
    else
      raise exception 'missing_class: a new student needs the Class they join';
    end if;
    begin
      insert into public.students
        (school_id, division, full_name, date_of_birth, father_name, mother_name,
         admission_no, source, entered_via, confidence)
      values
        (p_school_id, v_division, btrim(v_full_name),
         (p_fields->'date_of_birth'->>'value')::date,
         p_fields->'father_name'->>'value',
         p_fields->'mother_name'->>'value',
         p_fields->'admission_no'->>'value',
         'document', 'ingestion_commit',
         (p_fields->'full_name'->>'confidence')::numeric)
      returning id into v_student_id;
    exception when unique_violation then
      raise exception 'register_conflict: admission number already belongs to another child in this school';
    end;
    insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id)
    values (p_school_id, v_student_id, (now() at time zone 'Asia/Kolkata')::date, p_class_level_id);
    v_created := true;
  else
    select st.division, st.id into v_existing
      from public.students st
     where st.id = p_student_id and st.school_id = p_school_id;
    if v_existing is null then
      raise exception 'stale_resolution: the attach target no longer exists';
    end if;
    v_student_id := p_student_id;
    v_division := v_existing.division;
    -- Progressive enrichment, null-only: a corroborating document fills gaps
    -- in the golden record but never overwrites a value already on it — the
    -- claims below carry the full story either way.
    begin
      update public.students st
         set date_of_birth = coalesce(st.date_of_birth, (p_fields->'date_of_birth'->>'value')::date),
             father_name = coalesce(st.father_name, p_fields->'father_name'->>'value'),
             mother_name = coalesce(st.mother_name, p_fields->'mother_name'->>'value'),
             admission_no = coalesce(st.admission_no, p_fields->'admission_no'->>'value')
       where st.id = v_student_id and st.school_id = p_school_id;
    exception when unique_violation then
      raise exception 'register_conflict: admission number already belongs to another child in this school';
    end;
  end if;

  -- ── 3) the external-ID registry (the commit-time register alarm) ────────────
  if p_admission_normalized is not null then
    insert into public.identity_claims
      (school_id, student_id, division, claim_type, value, source, entered_via,
       confidence, source_document_id)
    values
      (p_school_id, v_student_id, v_division, 'admission_no', p_admission_normalized,
       'document', 'ingestion_commit',
       (p_fields->'admission_no'->>'confidence')::numeric, p_document_id)
    on conflict (school_id, claim_type, value) do nothing;

    -- Whoever holds the number now must be THIS student. A different holder —
    -- or one invisible under the caller's division-scoped claims RLS — aborts
    -- the whole commit; the engine routes it as the register alarm. Fails
    -- toward asking a human, never toward two children sharing a number.
    select ic.student_id into v_holder
      from public.identity_claims ic
     where ic.school_id = p_school_id
       and ic.claim_type = 'admission_no'
       and ic.value = p_admission_normalized;
    if v_holder is distinct from v_student_id then
      raise exception 'register_conflict: admission number already claimed in this school';
    end if;
  end if;

  -- ── 4) the sticky notes (value claims with provenance + confirm-state) ──────
  for v_key, v_val in select key, value from jsonb_each(p_fields) loop
    if v_val->>'value' is null or btrim(v_val->>'value') = '' then
      continue;
    end if;
    if coalesce(v_val->>'source', 'document') = 'document'
       and (v_val->>'grounded')::boolean is distinct from true then
      raise exception 'ungrounded_commit: field % is not grounded and not human-entered', v_key;
    end if;
    insert into public.student_claims
      (school_id, student_id, division, field, value, status, source, entered_via,
       confidence, source_document_id, source_region, verified_by, verified_at)
    values
      (p_school_id, v_student_id, v_division, v_key, btrim(v_val->>'value'),
       coalesce(v_val->>'status', 'unconfirmed'),
       coalesce(v_val->>'source', 'document'), 'ingestion_commit',
       (v_val->>'confidence')::numeric, p_document_id,
       case when jsonb_typeof(v_val->'source_region') = 'object' then v_val->'source_region' end,
       case when v_val->>'status' = 'confirmed' then v_actor_staff end,
       case when v_val->>'status' = 'confirmed' then now() end);
    v_claim_count := v_claim_count + 1;
  end loop;

  -- ── 5) the provenance edge (first and only writer; unique index is the belt)
  -- Its trigger links the form's open tasks to the child (§15, #110).
  insert into public.document_links
    (school_id, document_id, entity_type, entity_id, field, confidence)
  values
    (p_school_id, p_document_id, 'student', v_student_id, null,
     (p_fields->'admission_no'->>'confidence')::numeric);

  -- ── 6) the ledger, inside the same transaction ──────────────────────────────
  if v_created then
    insert into public.events
      (school_id, actor_id, entity_type, entity_id, action, payload, source_document_id)
    values
      (p_school_id, v_actor_staff, 'student', v_student_id, 'student.created',
       jsonb_build_object('full_name', btrim(v_full_name), 'division', v_division,
                          'class_level_id', p_class_level_id, 'source', 'document'),
       p_document_id);
  end if;
  insert into public.events
    (school_id, actor_id, entity_type, entity_id, action, payload, source_document_id)
  values
    (p_school_id, v_actor_staff, 'document', p_document_id, 'document.committed',
     jsonb_build_object('mode', p_mode, 'student_id', v_student_id,
                        'created', v_created, 'claim_count', v_claim_count,
                        'commit_key', p_commit_key),
     p_document_id);

  return jsonb_build_object(
    'outcome', 'committed',
    'student_id', v_student_id,
    'created', v_created,
    'claim_count', v_claim_count
  );
end;
$$;
comment on function public.commit_document_identity(uuid, uuid, text, text, uuid, uuid, text, jsonb, text) is
  'The form reader''s commit (ADR 0012): one transaction, as the caller. A new child is admitted into the Class the office chose, or on the automatic path into no Class yet with the capturer''s half. Re-poured in step 5a.';
revoke execute on function public.commit_document_identity(uuid, uuid, text, text, uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.commit_document_identity(uuid, uuid, text, text, uuid, uuid, text, jsonb, text) to authenticated;

-- ─── §15 forms, their links and tests: the kinds that need them (#187) ───────

drop policy documents_school_member on public.documents;
revoke delete, truncate, references, trigger on public.documents from anon, authenticated, service_role;
create policy documents_read on public.documents for select to authenticated
  using (public.has_original_kind(school_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (public.has_original_kind(school_id));
-- The form reader and the Tasks screen change a form's status and reading,
-- under the person's own sign-in; the database cannot tell them from a direct
-- request by the same person, so it admits the kinds that use forms, and no
-- one deletes a form (#146).
create policy documents_update on public.documents for update to authenticated
  using (public.has_original_kind(school_id)) with check (public.has_original_kind(school_id));

drop policy document_links_school_member on public.document_links;
revoke update, delete, truncate, references, trigger on public.document_links from anon, authenticated, service_role;
create policy document_links_read on public.document_links for select to authenticated
  using (public.has_original_kind(school_id));
create policy document_links_insert on public.document_links for insert to authenticated
  with check (public.has_original_kind(school_id));

-- A form committed to a child: its open tasks that name no child yet now name
-- this one (#110). Done here because the person committing may be a teacher,
-- whose sign-in cannot update tasks.
create or replace function public.document_links_pin_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.verification_tasks t
  set student_id = new.entity_id
  where t.school_id = new.school_id and t.document_id = new.document_id
    and t.student_id is null and t.status = 'open';
  return null;
end;
$$;
revoke execute on function public.document_links_pin_tasks() from public, anon, authenticated;
create trigger document_links_pin_tasks
  after insert on public.document_links
  for each row when (new.entity_type = 'student')
  execute function public.document_links_pin_tasks();

-- ─── §16 sessions keep their records inside them ─────────────────────────────
-- Step 3's guard, with one more rule at the end: a session's dates cannot be
-- narrowed past its places, attendance or tests.

create or replace function public.academic_sessions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Anyone but the school's admin is refused by the table's policy. Say and
  -- read nothing first: BEFORE triggers run ahead of the policy's check, and a
  -- specific refusal here would tell a stranger about another school's dates
  -- or Sections.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.school_id is distinct from old.school_id then
    raise exception 'a session cannot move to another school (session %)', old.id
      using errcode = 'check_violation', hint = 'session_moves_school';
  end if;
  -- Dates that are missing or run backwards are refused by the table's own
  -- constraints, with their own message; a range cannot even be built from them.
  if new.starts_on is null or new.ends_on is null or new.ends_on <= new.starts_on then
    return new;
  end if;

  -- Serialise changes to one school's sessions, then look for an overlap.
  perform 1 from public.schools where id = new.school_id for no key update;
  if exists (
    select 1 from public.academic_sessions a
    where a.school_id = new.school_id and a.id <> new.id
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
  ) then
    raise exception 'sessions of one school cannot overlap (session %)', new.id
      using errcode = 'check_violation', hint = 'session_overlap';
  end if;

  if tg_op = 'UPDATE' then
    if (new.starts_on <> old.starts_on or new.ends_on <> old.ends_on) and exists (
      select 1 from public.session_terms t
      where t.session_id = new.id and (t.starts_on < new.starts_on or t.ends_on > new.ends_on)
    ) then
      raise exception 'a term would fall outside its session (session %)', new.id
        using errcode = 'check_violation', hint = 'session_would_strand_term';
    end if;
    if new.archived_at is not null and old.archived_at is null and exists (
      select 1 from public.schools s where s.id = new.school_id and s.current_session_id = new.id
    ) then
      raise exception 'the current session cannot be archived (session %)', new.id
        using errcode = 'check_violation', hint = 'current_session_archived';
    end if;
    -- A subject stops being offered only once no session that has yet to end
    -- teaches it (subjects_guard). Moving a session's end date forward must
    -- not walk around that rule from the other side.
    if new.ends_on <> old.ends_on
       and new.ends_on >= (now() at time zone 'Asia/Kolkata')::date
       and old.ends_on < (now() at time zone 'Asia/Kolkata')::date
       and exists (
         select 1
         from public.class_subjects cs
         join public.subjects sj on sj.id = cs.subject_id and sj.school_id = cs.school_id
         where cs.session_id = new.id and cs.school_id = new.school_id
           and sj.archived_at is not null
       )
    then
      raise exception 'a session teaching a subject the school no longer offers cannot be given a later end date (session %)', new.id
        using errcode = 'check_violation', hint = 'session_teaches_withdrawn_subject';
    end if;
    -- Step 5a: places, memberships, attendance and tests stay inside it.
    if (new.starts_on > old.starts_on or new.ends_on < old.ends_on) and (
      exists (
        select 1 from public.enrollments e
        where e.session_id = new.id
          and (e.valid_from < new.starts_on or coalesce(e.valid_to, e.valid_from) > new.ends_on)
      ) or exists (
        select 1 from public.subject_enrollments se
        where se.session_id = new.id
          and (se.valid_from < new.starts_on or coalesce(se.valid_to, se.valid_from) > new.ends_on)
      ) or exists (
        select 1 from public.attendance a
        where a.session_id = new.id and (a.day < new.starts_on or a.day > new.ends_on)
      ) or exists (
        select 1 from public.assessments t
        where t.session_id = new.id
          and (t.conducted_on < new.starts_on or t.conducted_on > new.ends_on)
      )
    ) then
      raise exception 'records of this session would fall outside its dates (session %)', new.id
        using errcode = 'check_violation', hint = 'session_would_strand_records';
    end if;
  end if;
  return new;
end;
$$;

-- ─── §17 a Section's roster ──────────────────────────────────────────────────
-- Today's children of each Section: their open places, with the child's
-- details. Runs as the caller (security_invoker), so it shows exactly what the
-- two tables' rules allow.

create view public.class_roster with (security_invoker = true) as
select
  s.id,
  e.section_id,
  e.session_id,
  e.school_id,
  e.division,
  e.roll_no,
  e.id as enrollment_id,
  e.valid_from,
  s.full_name,
  s.admission_no,
  s.father_name,
  s.mother_name,
  s.date_of_birth,
  s.archived_at,
  s.verified_at,
  s.source,
  s.confidence
from public.enrollments e
join public.students s on s.id = e.student_id and s.school_id = e.school_id
where e.valid_to is null;
comment on view public.class_roster is
  'The children who hold an open place in each Section, with their details. Security invoker. Rebuilt on Sections in step 5a.';

-- ─── §18 access ──────────────────────────────────────────────────────────────
-- Revoke everything first (#46), grant to authenticated only, one policy per
-- command. NOTHING here is deleted through the API except a mark, which a
-- teacher may clear and the ledger keeps (marks_history).

revoke all on public.student_admissions, public.enrollments, public.subject_enrollments,
  public.attendance, public.assessments, public.marks, public.class_roster
  from anon, authenticated, service_role;

grant select, insert, update on public.student_admissions to authenticated;
grant select, insert, update on public.enrollments to authenticated;
grant select, insert, update on public.subject_enrollments to authenticated;
grant select, insert, update on public.attendance to authenticated;
grant select, insert, update on public.assessments to authenticated;
grant select, insert, update, delete on public.marks to authenticated;
grant select on public.class_roster to authenticated;

-- Admissions and subjects: read by the original kinds; changed by staff who
-- see every child, or a teacher in the child's half.
create policy student_admissions_read on public.student_admissions for select to authenticated
  using (public.has_original_kind(school_id));
create policy student_admissions_insert on public.student_admissions for insert to authenticated
  with check (public.has_original_kind(school_id) and public.may_change_child(school_id, student_id));
create policy student_admissions_update on public.student_admissions for update to authenticated
  using (public.has_original_kind(school_id) and public.may_change_child(school_id, student_id))
  with check (public.has_original_kind(school_id) and public.may_change_child(school_id, student_id));

create policy subject_enrollments_read on public.subject_enrollments for select to authenticated
  using (public.has_original_kind(school_id));
create policy subject_enrollments_insert on public.subject_enrollments for insert to authenticated
  with check (public.has_original_kind(school_id) and public.may_change_child(school_id, student_id));
create policy subject_enrollments_update on public.subject_enrollments for update to authenticated
  using (public.has_original_kind(school_id) and public.may_change_child(school_id, student_id))
  with check (public.has_original_kind(school_id) and public.may_change_child(school_id, student_id));

-- Places: every member of staff sees which Section each child is in (the
-- catalogue's pupils.read_names: "every child's name and Section"); changed
-- by staff who see every child, or a teacher in the Section's half.
create policy enrollments_read on public.enrollments for select to authenticated
  using (public.is_school_staff(school_id));
create policy enrollments_insert on public.enrollments for insert to authenticated
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.in_division(school_id, division)));
create policy enrollments_update on public.enrollments for update to authenticated
  using (public.has_original_kind(school_id)
         and (public.sees_every_child(school_id) or public.in_division(school_id, division)))
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.in_division(school_id, division)));

-- Attendance and marks: staff who see every child, or a teacher in the half
-- of the Section they were recorded in (ADR 0008, until #64).
create policy attendance_read on public.attendance for select to authenticated
  using (public.sees_every_child(school_id) or public.in_division(school_id, division));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.in_division(school_id, division)));
create policy attendance_update on public.attendance for update to authenticated
  using (public.has_original_kind(school_id)
         and (public.sees_every_child(school_id) or public.in_division(school_id, division)))
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.in_division(school_id, division)));

create policy marks_read on public.marks for select to authenticated
  using (public.sees_every_child(school_id) or public.in_division(school_id, division));
create policy marks_insert on public.marks for insert to authenticated
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.in_division(school_id, division)));
create policy marks_update on public.marks for update to authenticated
  using (public.has_original_kind(school_id)
         and (public.sees_every_child(school_id) or public.in_division(school_id, division)))
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.in_division(school_id, division)));
create policy marks_delete on public.marks for delete to authenticated
  using (public.has_original_kind(school_id)
         and (public.sees_every_child(school_id) or public.in_division(school_id, division)));

-- Tests: read by the original kinds; added and changed only by a teacher of
-- the test's group, or staff who see every child (#73). Never deleted.
create policy assessments_read on public.assessments for select to authenticated
  using (public.has_original_kind(school_id));
create policy assessments_insert on public.assessments for insert to authenticated
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.teaches_group(teaching_group_id)));
create policy assessments_update on public.assessments for update to authenticated
  using (public.has_original_kind(school_id)
         and (public.sees_every_child(school_id) or public.teaches_group(teaching_group_id)))
  with check (public.has_original_kind(school_id)
              and (public.sees_every_child(school_id) or public.teaches_group(teaching_group_id)));

reset lock_timeout;
