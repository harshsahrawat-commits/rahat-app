-- A child's personal details and family, read through the access rule.
--
-- WHY THIS EXISTS. The owner decided on 3 October 2026 (#64) that any member
-- of staff finds any child (name, admission number, Class and Section), and
-- that a child's personal details (date of birth) and family (parents' names,
-- phone numbers and emails) are two abilities, held by the staff who reach the
-- child (a teacher for the children she teaches or looks after; the principal,
-- counsellor and office for every child) and by the admin, who sees every
-- record. Since 20261003180000 the screens show them by that rule, but the
-- database still hands any member of staff a child's whole row and the
-- family's contacts. The tidy-up that follows takes the date of birth and the
-- parents' names out of what a signed-in person may read from `students`
-- directly, and narrows the family's own records; before it can, the screens
-- need another way to read them. This is that way (expand, then contract).
--
-- WHAT IT DOES.
--   child_record(child): the child's date of birth and parents' names, each
--      only to whoever it reaches (the admin of the child's school, the
--      child's confirmed parent, or a member of staff the rule reaches with
--      pupils.details or pupils.family), with whether each was shown. A person
--      who is neither on the school's staff nor the child's parent gets no row.
--   child_family_contacts(child): the parents and guardians recorded for the
--      child (name, relation, phone, email, the main contact), to the admin and
--      to staff the rule reaches with pupils.family. A link the parent said
--      was not theirs is left out.
--
-- Safe for the app deployed before it: it only adds two functions.

set lock_timeout = '5s';

create or replace function public.child_record(p_student uuid)
returns table (
  student_id uuid,
  sees_details boolean,
  date_of_birth date,
  sees_family boolean,
  father_name text,
  mother_name text
)
language sql stable security definer set search_path = '' as $$
  with kid as (
    select s.id, s.school_id, s.date_of_birth, s.father_name, s.mother_name
    from public.students s
    where s.id = p_student
  ),
  who as (
    select
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id) as staff,
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id where me.is_admin) as admin,
      exists (select 1 from kid where public.is_guardian_of(kid.school_id, kid.id)) as parent,
      p_student in (select public.children_in_scope('pupils.details')) as details,
      p_student in (select public.children_in_scope('pupils.family')) as family
  )
  select
    kid.id,
    who.admin or who.parent or who.details,
    case when who.admin or who.parent or who.details then kid.date_of_birth end,
    who.admin or who.parent or who.family,
    case when who.admin or who.parent or who.family then kid.father_name end,
    case when who.admin or who.parent or who.family then kid.mother_name end
  from kid
  cross join who
  where who.staff or who.parent;
$$;
revoke execute on function public.child_record(uuid) from public, anon;
grant execute on function public.child_record(uuid) to authenticated;
comment on function public.child_record(uuid) is
  'One child''s date of birth and parents'' names, each only to whoever the access rule reaches with it (pupils.details, pupils.family), the admin of the child''s school, or the child''s confirmed parent; no row for anyone else. #64.';

create or replace function public.child_family_contacts(p_student uuid)
returns table (
  guardian_id uuid,
  full_name text,
  relation text,
  phone text,
  email text,
  is_primary_contact boolean
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, sg.relation, g.phone, g.email, sg.is_primary_contact
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student
    and sg.denied_at is null
    and (
      sg.school_id in (select public.schools_i_admin())
      or p_student in (select public.children_in_scope('pupils.family'))
    )
  order by sg.is_primary_contact desc, g.full_name;
$$;
revoke execute on function public.child_family_contacts(uuid) from public, anon;
grant execute on function public.child_family_contacts(uuid) to authenticated;
comment on function public.child_family_contacts(uuid) is
  'The parents and guardians recorded for one child (name, relation, phone, email, main contact), to the admin of the child''s school and to staff the access rule reaches with pupils.family; links the parent denied are left out. #64.';
