-- Reverse of migration 20261223025000_several_dated_remarks.sql: one open
-- remark per writer, child and subject again, as migration 20261030130000
-- left it, and parent_child_remarks() without the day each was written.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT DO. It deletes no remark. If a teacher still has two
-- open remarks about one child in one subject, the one-open-remark rule
-- cannot come back over them, so this file stops before changing anything,
-- naming the first such child (hint several_open_remarks). Shared remarks are
-- never counted: the rule was only ever on open ones.
--
-- HOW TO USE IT, only if the change has to come out, in this order:
-- 1. While the newer app is still live, the extra open remarks go. This
--    lists them:
--      select r.school_id, r.student_id, r.writer_staff_id, r.subject_id, count(*)
--        from public.remarks r
--       where r.shared_at is null
--       group by 1, 2, 3, 4
--      having count(*) > 1;
--    For each, the teacher (or the admin with her) deletes or shares the
--    extra ones on the child's remark page, until one open remark per teacher,
--    child and subject is left. This comes first because the older app reads a
--    subject's open remark as one row, so it cannot load the remark page of a
--    child with two, where they would be deleted (review of #1614).
-- 2. Put back the app that knew only one open remark (the one before the pull
--    request that added 20261223025000), which works on either schema. It
--    goes back before this file runs: the newer app reads and sorts
--    parent_child_remarks() by written_at, which this file takes away, so
--    the families' Remarks and the Rahat bar's answer about a child's remarks
--    would fail until it is gone.
-- 3. Copy this file to a new timestamped migration and promote it like any
--    other. If it stops with several_open_remarks, a second open remark was
--    written in the meantime: put the newer app back for the moment and start
--    again from step 1.

set lock_timeout = '10s';

do $$
declare
  v_student uuid;
begin
  select r.student_id into v_student
    from public.remarks r
   where r.shared_at is null
   group by r.school_id, r.student_id, r.writer_staff_id, coalesce(r.subject_id, '00000000-0000-0000-0000-000000000000'::uuid)
  having count(*) > 1
   limit 1;
  if v_student is not null then
    raise exception 'child % has more than one open remark from one teacher in one subject: delete or share the extra ones, then run this again', v_student
      using hint = 'several_open_remarks';
  end if;
end;
$$;

-- ─── §1 one open remark per writer, child and subject ───────────────────────

create unique index remarks_one_open_idx on public.remarks
  (school_id, student_id, writer_staff_id, coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where shared_at is null;

comment on table public.remarks is
  'One remark about one child, a teacher''s word for the family (docs/school-architecture.md, "Remarks are permanent once shared"): open, read by its writer and the child''s Class teacher and changed only by its writer, until the Class teacher shares the parent-teacher meeting''s remarks (share_section_remarks()); then kept as it was, never edited, withdrawn or deleted, and read by whoever sees the child''s details. Parents read it through parent_child_remarks(). Written only through the functions of migration 20261030130000.';

-- ─── §2 a second open remark on the same child and subject is refused ───────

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
  if exists (
    select 1 from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.writer_staff_id = v_staff.id
       and r.subject_id is not distinct from p_subject and r.shared_at is null
  ) then
    raise exception 'you have already written this remark; change it instead'
      using errcode = 'unique_violation', hint = 'remark_exists';
  end if;
  insert into public.remarks (school_id, student_id, writer_staff_id, writer_user_id, writer_name, request_key,
                              subject_id, body)
  values (s, p_student, v_staff.id, (select auth.uid()), v_staff.full_name, p_key, p_subject, btrim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.write_remark(uuid, uuid, uuid, uuid, text) is
  'A remark about one child for the next parent-teacher meeting, by a member of staff whose remarks.write reaches the child: 1 to 2000 characters and an optional subject the writer teaches the child (none for a remark about the child as a whole). One open remark per writer, child and subject. The same key returns the same remark.';

-- ─── §3 parent_child_remarks() without the day each was written ─────────────

drop function public.parent_child_remarks(uuid);

create function public.parent_child_remarks(stu uuid)
returns table (
  remark_id uuid,
  written_by text,
  subject text,
  body text,
  shared_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.writer_name, sub.name, r.body, r.shared_at
  from public.remarks r
  left join public.subjects sub on sub.id = r.subject_id and sub.school_id = r.school_id
  where r.student_id = stu
    and r.shared_at is not null
    and public.is_guardian_of(r.school_id, stu)
  order by r.shared_at desc, sub.name nulls first, r.writer_name, r.id;
$$;
revoke execute on function public.parent_child_remarks(uuid) from public, anon, service_role;
grant execute on function public.parent_child_remarks(uuid) to authenticated;
comment on function public.parent_child_remarks(uuid) is
  'A confirmed parent''s view of the remarks shared about one child after each parent-teacher meeting: never an open one; the writer''s name as it was when shared, and the subject.';
