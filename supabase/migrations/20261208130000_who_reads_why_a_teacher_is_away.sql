-- Why a teacher is away is read only by herself, her Leave approver, the
-- principal, the admin and whoever arranges substitutions for her own Classes
-- (audit F-071). This is the first of two steps.
--
-- WHY THIS EXISTS. staff_absences_read (20261115060000) lets everyone who
-- arranges substitutions anywhere in the school read every absence with its
-- reason, since knowing who is free means knowing who is away. So Mr Arun,
-- who arranges substitutions for Classes 9 to 12 only, reads that Mrs Sharma
-- (Class 3) is away because she is unwell. Harsh picked on 5 December 2026
-- (F-071, option a): "Only her approver, principal and the arranger for her
-- Classes: Mr Arun, who substitutes, never sees why Mrs Rao is away." The
-- admin keeps reading every reason: the admin sees everything (21 November
-- 2026), as the coordinator settled for this change on 8 December 2026.
--
-- WHAT IT DOES. A new function, absence_reasons(), answers the reasons of the
-- absences asked for that the signed-in person may read: her own; any of the
-- school's, for its principal or its admin; those of the staff whose leave
-- she approves today (staff_i_approve_leave()); and those of a teacher with a
-- lesson in the absence's days in a Section whose substitutions she arranges
-- today (arranges_for_staff()). Every other reason is left out, and an
-- absence without a reason gives no row. The app reads reasons through it
-- from this change on.
--
-- WHAT COMES NEXT. Every arranger still reads the reason column of
-- staff_absences itself until the next step takes that column away from
-- signed-in people. It cannot come in this change: the app deployed before
-- it reads the column, and a read of it would fail.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new function only; nothing the
-- deployed app reads changes.
--
-- The reverse is supabase/reverse/20261208130000_who_reads_why_a_teacher_is_away.sql.

set lock_timeout = '10s';

create or replace function public.absence_reasons(p_school uuid, p_absences uuid[])
returns table (
  absence_id uuid,
  reason text
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.reason
  from public.staff_absences a
  where a.school_id = p_school
    and a.id = any (p_absences)
    and a.reason is not null
    and (
      a.staff_id in (select public.my_staff_ids())
      or public.is_admin(a.school_id)
      or a.school_id in (select public.schools_i_principal())
      or a.staff_id in (select public.staff_i_approve_leave())
      or public.arranges_for_staff(a.school_id, a.staff_id, a.starts_on, a.ends_on)
    );
$$;
revoke execute on function public.absence_reasons(uuid, uuid[]) from public, anon;
grant execute on function public.absence_reasons(uuid, uuid[]) to authenticated;
comment on function public.absence_reasons(uuid, uuid[]) is
  'Why each of the given absences is: for the person herself, the school''s principal and admin, whoever approves her leave today, and whoever arranges substitutions today for a Section she teaches in the absence''s days (audit F-071). Anyone else, an arranger for other Classes included, gets no row: they see that she is away, never why.';
