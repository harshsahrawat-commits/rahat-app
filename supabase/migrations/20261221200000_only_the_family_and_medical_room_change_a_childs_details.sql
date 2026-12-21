-- Only the family changes a child's personal details, and only the family and
-- the medical room record his health (audit F-001 c, F-003, F-025; Harsh, 2
-- and 5 December 2026).
--
-- WHY THIS EXISTS. Harsh decided that a child's personal details (his name,
-- date of birth, his parents' names and phones, his health) are entered and
-- changed only by his family from their own sign-in, that the database must
-- refuse the office and the admin too, and that health is recorded only by
-- the family and the medical room (the nurse, the doctor, or a teacher placed
-- in Medical); the admin sees a child's health and never records it. The
-- 21 December check of every plan against main found the database still
-- letting:
--   * Mrs Gupta (office) and Anita (admin) change Aarav's name, date of birth
--     and his parents' names on his record, and his mother's name and phone
--     on the family's record (students_update and guardians_update of
--     20261003230000 open every column to whoever admits children);
--   * Anita, the principal, the counsellor and Aarav's own teachers write his
--     health information (student_health_insert and student_health_update of
--     20261003180000 open it to whoever holds "health.manage", which every
--     one of them holds to READ it).
-- No screen writes any of these today, so nothing a person does in Rahat
-- stops working; the family's own screen to change them is the parents'
-- round (lane E of the audit's phase 4 page), still to build.
--
-- WHAT IT DOES.
--   §1 students: a signed-in person may update only the columns the school
--      keeps (the admission number, archiving, and the record's provenance);
--      full_name, father_name, mother_name and date_of_birth are refused
--      with "permission denied". Adding a child (insert) is unchanged.
--   §2 guardians: likewise only the sign-in email and account link (which
--      stay with the office, audit F-011) and the record's provenance;
--      full_name and phone are refused.
--   §2b student_guardians: on a child's link to a parent, a signed-in person
--      may update only the family's own answer (confirmed_* / denied_*,
--      lib/admissions/parent-sign-in.ts); which parent the link names, the
--      relation and the main contact (guardian_id, relation,
--      is_primary_contact) are refused, so the office cannot swap Aarav's
--      father or his main contact for a record the family never entered.
--      Adding or removing a link (insert, delete) is unchanged: admission
--      still links a parent, and that route stays with the office until the
--      family's own screen is built.
--   §3 schools_i_record_health(): the schools where the signed-in person
--      works in the medical room today: their kind of account is Rahat's
--      own Medical kind (nurse, doctor), or they hold a place in Medical
--      that carries its access (department_gives(), 20261122070000), they
--      are not the admin (who never records it, even from a place in
--      Medical), and the admin has not taken "health.manage" away from them.
--      "health.manage" given to anyone else lets them see health, not record
--      it; its words on the Staff page say so (lib/permissions/catalogue.ts).
--   §4 student_health_insert / student_health_update: also need the child's
--      school among schools_i_record_health(). Who READS health is
--      unchanged (student_health_read, and the emergency box of
--      20261214020000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The deployed app updates guardians
-- only to link or unlink a parent's account (user_id, email), and
-- student_guardians only to clear a family's answer (confirmed_*, denied_*),
-- which stay granted, and writes nothing else these rules now refuse; every function
-- that writes these rows on someone's behalf (admitting a child, an
-- admission entered in error, loading a school's list) is security definer
-- and unaffected by a column grant.
--
-- Its reverse, supabase/reverse/20261221200000_only_the_family_and_medical_room_change_a_childs_details.sql,
-- gives back the table-wide update grants and the two policies as they were,
-- and drops the function.

set lock_timeout = '10s';

-- ─── §1 a child's record ─────────────────────────────────────────────────────
revoke update on public.students from authenticated;
grant update (admission_no, archived_at, source, entered_via, confidence, verified_by, verified_at)
  on public.students to authenticated;
comment on column public.students.full_name is
  'A child''s name: written when he is admitted, then changed only by his family (audit F-025, 5 December 2026); no signed-in member of staff updates it (20261221200000).';
comment on column public.students.date_of_birth is
  'Read only through child_record() (the access rule, #64): no signed-in person selects it from this table. Changed only by the family (audit F-001, 2 December 2026); no signed-in member of staff updates it (20261221200000).';

-- ─── §2 the family's record ──────────────────────────────────────────────────
revoke update on public.guardians from authenticated;
grant update (email, user_id, source, entered_via, confidence, verified_by, verified_at)
  on public.guardians to authenticated;
comment on column public.guardians.phone is
  'A parent''s phone: changed only by the family (audit F-001, 2 December 2026); no signed-in member of staff updates it (20261221200000).';

-- ─── §2b a child's link to a parent ──────────────────────────────────────────
revoke update on public.student_guardians from authenticated;
grant update (confirmed_at, confirmed_by, denied_at, denied_by)
  on public.student_guardians to authenticated;
comment on column public.student_guardians.is_primary_contact is
  'The child''s main contact: set when the link is made, then changed only by the family (audit F-025, 5 December 2026); no signed-in member of staff updates it (20261221200000).';

-- ─── §3 who works in the medical room ────────────────────────────────────────
create or replace function public.schools_i_record_health() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where (k.built_in_key = 'medical'
         or public.department_gives(me.school_id, me.staff_id, 'health.manage'))
    -- The admin sees health and never records it, a place in Medical
    -- included (audit F-003).
    and not me.is_admin
    -- Taken away on the Staff page still wins, as in has_ability().
    and not exists (
      select 1 from public.my_abilities('health.manage') a
      where a.school_id = me.school_id and not a.given and a.scope = 'school'
    );
$$;
revoke execute on function public.schools_i_record_health() from public, anon, service_role;
grant execute on function public.schools_i_record_health() to authenticated;
comment on function public.schools_i_record_health() is
  'The schools where the signed-in person works in the medical room today: Rahat''s own Medical kind of account, or a place in Medical carrying its access; never where the admin took "health.manage" away. Only they, with the family, record a child''s health (audit F-003, 5 December 2026; 20261221200000).';

-- ─── §4 recording health ─────────────────────────────────────────────────────
drop policy student_health_insert on public.student_health;
create policy student_health_insert on public.student_health
  for insert to authenticated
  with check (
    student_id in (select public.children_in_scope('health.manage'))
    and school_id in (select public.schools_i_record_health())
  );
drop policy student_health_update on public.student_health;
create policy student_health_update on public.student_health
  for update to authenticated
  using (
    student_id in (select public.children_in_scope('health.manage'))
    and school_id in (select public.schools_i_record_health())
  )
  with check (
    student_id in (select public.children_in_scope('health.manage'))
    and school_id in (select public.schools_i_record_health())
  );
comment on policy student_health_update on public.student_health is
  'Only the medical room records a child''s health; the admin, the principal, the counsellor and his teachers read it (audit F-003, 5 December 2026; 20261221200000).';

reset lock_timeout;
