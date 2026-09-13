-- Add admission_no to students for cross-reference with school portals.
--
-- Many Indian schools (NCS Delhi via Scientific Study, plus other school
-- ERPs) identify students by an "AdmissionNo" — a 6-digit school-wide ID
-- that's stable across years and never blank for active students. Roll
-- numbers can be blank or reassigned; admission numbers don't.
--
-- Nullable because the vast majority of teachers won't bother filling
-- this in unless their school portal forces them to. The AI roster parser
-- can extract it when present in pasted source. See research/07-ncs-delhi-portal.md
-- for the rationale and the surrounding portal data model.
--
-- No unique constraint: a teacher can have the same student appear in
-- multiple classes (e.g. Hindi + English) and that should not be blocked.
-- A school-wide uniqueness constraint would only make sense if Rahat ever
-- expanded to school-admin scope (V1.1+).

alter table public.students
  add column admission_no text;

comment on column public.students.admission_no is
  'Optional school-wide student ID (e.g. NCS Delhi AdmissionNo). Stable across years; cross-references with external school portals. Use roll_no for in-class ordering.';
