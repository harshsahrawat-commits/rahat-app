-- Several dated remarks about a child in one subject (Harsh, 5 December 2026,
-- audit F-267, pick b: "Allow several remarks per subject: Mrs Rao can add
-- dated remarks through the term").
--
-- WHY THIS EXISTS. Migration 20261030130000 kept one open remark per writer,
-- child and subject until the Class teacher shared the parent-teacher
-- meeting's remarks: a second one was refused (hint remark_exists) and the
-- teacher changed her first instead. Harsh chose to let a teacher note how a
-- child is doing through the term, each remark with the day she wrote it, and
-- the family to read every one of them with its date once they are shared
-- (the build plan's checks E-4.1 and E-4.2:
-- /mnt/project-files/audit/phase-4/build-plan-second-set.md).
--
-- WHAT IT DOES.
--   §1 Drops remarks_one_open_idx, the rule of one open remark per writer,
--      child and subject.
--   §2 write_remark() writes a further remark on the same child and subject
--      in place of refusing it. Everything else it checks stays: who writes
--      about which child, the subject, the length, and that the same key
--      writes one remark.
--   §3 parent_child_remarks() also gives the day each remark was written
--      (written_at), and lists a meeting's remarks in one subject in the
--      order they were written, so a family reads how things went over time.
--
-- Nothing else changes: an open remark is still changed or deleted by its
-- writer alone, sharing still shares every open remark of the Section, and a
-- shared remark is still kept as it was. The report card already takes the
-- newest remark of the term in each subject (lib/documents/card-records.ts).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. That app reads a Class's remarks a
-- child at a time and, on the remark page, asks for the teacher's open remark
-- in one subject with maybeSingle(), which would fail on a second one; but
-- that app never writes a second one, because it changes the open remark
-- through change_remark() and only offers a new box when there is none. (Only
-- a teacher with two empty boxes open at once in the minutes before the new
-- app is deployed could save two; that child's remark page would then not
-- open for her until it is, and nothing is lost.) The
-- new column of parent_child_remarks() is one more field the deployed app
-- does not read (lib/parent/remarks.ts builds its answer field by field). The
-- function is dropped and created again in this migration's one transaction,
-- because Postgres does not change a function's columns in place; its grants
-- are given again below as 20261030130000 and 20261216190000 left them.

set lock_timeout = '10s';

-- ─── §1 no longer one open remark per writer, child and subject ─────────────

drop index public.remarks_one_open_idx;

comment on table public.remarks is
  'One remark about one child, a teacher''s word for the family (docs/school-architecture.md, "Remarks are permanent once shared"): open, read by its writer and the child''s Class teacher and changed only by its writer, until the Class teacher shares the parent-teacher meeting''s remarks (share_section_remarks()); then kept as it was, never edited, withdrawn or deleted, and read by whoever sees the child''s details. A writer may write several about one child and subject, each dated by written_at (Harsh, 5 December 2026, audit F-267). Parents read them through parent_child_remarks(). Written only through the functions of migration 20261030130000 and their later versions.';

-- ─── §2 a further remark on the same child and subject is written ───────────

create or replace function public.write_remark(
  s uuid, p_key uuid, p_student uuid, p_subject uuid, p_body text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_staff public.staff%rowtype;
begin
  select r.id into v_id from public.remarks r
   where r.school_id = s and r.request_key = p_key and r.writer_user_id = (select auth.uid());
  if v_id is not null then
    return v_id;
  end if;
  perform public.remark_checks(s, p_student, p_subject, p_body);
  select * into v_staff from public.staff st where st.id = public.my_staff_id(s);
  insert into public.remarks (school_id, student_id, writer_staff_id, writer_user_id, writer_name, request_key,
                              subject_id, body)
  values (s, p_student, v_staff.id, (select auth.uid()), v_staff.full_name, p_key, p_subject, btrim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.write_remark(uuid, uuid, uuid, uuid, text) is
  'A remark about one child for the next parent-teacher meeting, by a member of staff whose remarks.write reaches the child: 1 to 2000 characters and an optional subject the writer teaches the child (none for a remark about the child as a whole). A writer may write several about one child and subject, each dated by written_at (audit F-267). The same key returns the same remark.';

-- ─── §3 a family reads each remark with the day it was written ──────────────

drop function public.parent_child_remarks(uuid);

-- A confirmed parent: the remarks shared about their child, newest meeting
-- first; within a meeting the Class teacher's remark about the child as a
-- whole before the subjects, and in each the remarks in the order they were
-- written; each with its writer's name and the day it was written.
create function public.parent_child_remarks(stu uuid)
returns table (
  remark_id uuid,
  written_by text,
  subject text,
  body text,
  written_at timestamptz,
  shared_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.writer_name, sub.name, r.body, r.written_at, r.shared_at
  from public.remarks r
  left join public.subjects sub on sub.id = r.subject_id and sub.school_id = r.school_id
  where r.student_id = stu
    and r.shared_at is not null
    and public.is_guardian_of(r.school_id, stu)
  order by r.shared_at desc, sub.name nulls first, r.written_at, r.writer_name, r.id;
$$;
revoke execute on function public.parent_child_remarks(uuid) from public, anon, service_role;
grant execute on function public.parent_child_remarks(uuid) to authenticated;
comment on function public.parent_child_remarks(uuid) is
  'A confirmed parent''s view of the remarks shared about one child after each parent-teacher meeting: never an open one; the writer''s name as it was when shared, the subject, and the day each was written (audit F-267), the remarks of one subject in the order they were written.';
