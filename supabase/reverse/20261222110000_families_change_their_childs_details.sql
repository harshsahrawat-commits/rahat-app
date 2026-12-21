-- Reverse of 20261222110000_families_change_their_childs_details.sql: drops
-- the family's write functions and child_detail_changes(), puts
-- child_record() and child_family_contacts() back as 20261003200000 left
-- them and child_emergency_card() as 20261214020000 left it, drops the
-- tables student_emergency_contacts and family_detail_changes, and the
-- columns students.aadhaar, guardians.address, guardians.pan,
-- guardians.blood_group and student_health.medicines. What families entered
-- in them is lost.

set lock_timeout = '10s';

drop function public.child_detail_changes(uuid);
drop function public.family_set_emergency_contact(uuid, integer, text, text, text, uuid);
drop function public.family_change_detail(uuid, text, text, uuid, uuid);
drop function public.family_phone(text);
drop function public.family_speaks_for(uuid, uuid);
drop function public.family_may_change(uuid);
drop function public.family_home_address(uuid);
drop function public.family_link_is_theirs(timestamptz, timestamptz, uuid, uuid);

drop function public.child_record(uuid);
drop function public.child_family_contacts(uuid);
drop function public.child_emergency_card(uuid);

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

create or replace function public.child_emergency_card(p_student uuid)
returns table (
  blood_group text,
  conditions text,
  allergies text,
  contact_name text,
  contact_relation text,
  contact_phone text
)
language sql stable security definer set search_path = '' as $$
  select h.blood_group, h.conditions, h.allergies,
         c.full_name, c.relation, c.phone
  from public.students stu
  left join public.student_health h
    on h.student_id = stu.id and h.school_id = stu.school_id
  -- The family's main contact: a parent with a phone before one without,
  -- since the box is for calling; among those, the one marked main, then by
  -- name. A link the parent denied is no contact.
  left join lateral (
    select g.full_name, sg.relation, g.phone
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where sg.student_id = stu.id and sg.school_id = stu.school_id
      and sg.denied_at is null
    order by (g.phone is null), sg.is_primary_contact desc, g.full_name, g.id
    limit 1
  ) c on true
  where stu.id = p_student
    and stu.archived_at is null
    -- Still in the school: no last day recorded, or not yet past it.
    and coalesce(public.child_recorded_last_day(stu.school_id, stu.id) >= (now() at time zone 'Asia/Kolkata')::date, true)
    and public.is_school_staff(stu.school_id);
$$;
revoke execute on function public.child_emergency_card(uuid) from public, anon;
grant execute on function public.child_emergency_card(uuid) to authenticated;
comment on function public.child_emergency_card(uuid) is
  'The "In an emergency" box of one child: blood group, conditions, allergies and the family''s main contact (name, relation, phone), for every current member of staff of the child''s school (Harsh, 14 December 2026); never the health notes, never a parent or another school.';

drop table public.family_detail_changes;
drop table public.student_emergency_contacts;

alter table public.student_health drop column medicines;
-- The table-wide select grant, as before.
revoke select (id, school_id, full_name, phone, email, user_id, source, entered_via, confidence, verified_by, verified_at, created_at, updated_at)
  on public.guardians from authenticated;
grant select on public.guardians to authenticated;
alter table public.guardians drop column blood_group, drop column pan, drop column address_set_at, drop column address;
alter table public.students drop column aadhaar;

reset lock_timeout;
