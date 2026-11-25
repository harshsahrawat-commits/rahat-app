-- The school's admin keeps every child's record: details, family, place,
-- health, remarks and notes on record (#1051, part 1).
--
-- WHY THIS EXISTS. The owner decided on 21 November 2026 that the admin can
-- do anything inside their school; the one thing kept from the admin is the
-- case file the Rahat team builds when it sets the school up (decision 18,
-- 20261124010000). Migration 20261124210000 gave the admin "admit children"
-- through a short list of codes the admin holds for the whole school
-- (admin_holds()), and said each later code is one more entry in it. Until
-- now the admin read every child's record but changed little of it: Mrs
-- Kapoor, the admin of a small school, could open Aarav's page and read his
-- health and his notes on record, but had no box to write a note, no "Write
-- a remark" and no story by date, and the database refused her a health
-- entry and a move to another Section.
--
-- WHAT IT DOES. admin_holds() lists the codes of a child's record beside
-- "admit children":
--   - pupils.details: with it come the child's story by date, notes about
--     the child in the admin's own diary, messages to colleagues about the
--     child, and notes on record (the admin read the personal details
--     already, and corrects them with "admit children" since #1025);
--   - pupils.family: reading the child's family and their contacts, which
--     the admin did already as the admin; recording a family comes with
--     "admit children" (#1025);
--   - pupils.place: placing the child in a Section, a move to another
--     included (a first place came with "admit children");
--   - health.manage: recording the child's health information;
--   - remarks.write: remarks about the child (a remark for a subject still
--     needs teaching it: remark_checks() asks for the group, and the admin
--     teaches none).
-- has_ability(), children_in_scope() and sections_in_scope() read the list
-- (20261124210000), so every check of these codes, in the row rules, the
-- guards, the functions and the screens (my_codes(), codes_for_child(),
-- codes_for_section()), lets the admin through for every child of their
-- school.
--
-- And record_note_checks() of 20261031120000, the one check that refused
-- the admin by name ("the admin only reads it"), is re-poured without that
-- refusal: the admin writes a note on record about any child, and about any
-- application, which the admin handles since 20261124210000. Removing a note
-- stays the admin's alone (remove_record_note(), unchanged). The admin's
-- note on a child is then judged for telling the family like anyone's
-- (memory's idea B, 20261111040000, still switched off): send_note_telling()
-- asks record_note_checks() too, so its comment "not the admin" no longer
-- holds, and the admin sends a telling of their own note as any writer does.
--
-- WHAT STAYS. The admin may do this work but is not asked to: "Waiting for
-- you" reads the codes the person holds by their own place in the school
-- (my_own_codes(), 20261124210000), which lists none of the admin's. Nobody
-- else's reach changes, nobody's diary opens to the admin, and the case file
-- stays the Rahat team's. Registers and marks, notices, documents, pay and
-- the rest of the admin's codes follow (#1051, parts 2 and 3), each an entry
-- in the same list, and the Admin kind's description with the last of them.

set lock_timeout = '10s';

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: pupils.admit (#1025), and a child''s record: pupils.details, pupils.family, pupils.place, health.manage and remarks.write (#1051). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- Who may write in the shared file: current staff whose details rule
-- reaches the child, the admin among them for every child of their school,
-- or who handle admissions for an application, the admin among them too.
create or replace function public.record_note_checks(s uuid, p_student uuid, p_application uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_staff_id(s) is null then
    raise exception 'only the school''s staff write in a child''s file'
      using errcode = 'insufficient_privilege', hint = 'memory_not_member';
  end if;
  if num_nonnulls(p_student, p_application) <> 1 then
    raise exception 'a note on record is about one child or one application'
      using errcode = 'check_violation', hint = 'memory_about';
  end if;
  if p_student is not null and not (
       exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
       and p_student in (select public.children_in_scope('pupils.details'))
     ) then
    raise exception 'this child is not one you may write about'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
  if p_application is not null and not (
       exists (select 1 from public.admission_applications a where a.id = p_application and a.school_id = s)
       and s in (select public.schools_i_hold('pupils.admit'))
     ) then
    raise exception 'this application is not one you handle'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
end;
$$;
revoke execute on function public.record_note_checks(uuid, uuid, uuid) from public, anon, authenticated, service_role;
