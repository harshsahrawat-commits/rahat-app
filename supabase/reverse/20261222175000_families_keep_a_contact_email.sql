-- Reverse of 20261222175000_families_keep_a_contact_email.sql: puts
-- child_family_contacts() back as 20261222110000 left it, drops
-- family_contact_email(), family_clear_contact_email(), the two code
-- functions, family_own_row(), family_who() and the table family_email_codes, deletes the
-- contact email lines from the history, puts its check and comment back as
-- 20261222130000 left them, lets staff write every column of a new parent's
-- record again (20260629140000), and drops the trigger and the two columns. Every contact email a
-- family set is lost; Rahat then writes to the sign-in email again.

set lock_timeout = '10s';

drop function public.child_family_contacts(uuid);
create function public.child_family_contacts(p_student uuid)
returns table (
  guardian_id uuid,
  full_name text,
  relation text,
  phone text,
  email text,
  is_primary_contact boolean,
  pan text,
  blood_group text,
  holds_sign_in boolean
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, sg.relation, g.phone, g.email, sg.is_primary_contact,
         g.pan, g.blood_group, g.user_id is not null
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
  where sg.student_id = p_student
    and sg.denied_at is null
    and (
      -- The admin and the staff the rule reaches see every link not denied,
      -- the office's mistakes included, so they can put them right.
      sg.school_id in (select public.schools_i_admin())
      or p_student in (select public.children_in_scope('pupils.family'))
      -- The child's own family, for the family's page: never a parent with a
      -- sign-in of their own who has not said the child is theirs, so a link
      -- the office made by mistake shows the family nothing of a stranger.
      or (public.is_guardian_of(sg.school_id, p_student)
          and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id))
    )
  order by sg.is_primary_contact desc, g.full_name;
$$;
revoke execute on function public.child_family_contacts(uuid) from public, anon;
grant execute on function public.child_family_contacts(uuid) to authenticated;
comment on function public.child_family_contacts(uuid) is
  'The parents and guardians recorded for one child (name, relation, phone, email, main contact, PAN, blood group, whether they hold the family''s sign-in), to the admin of the child''s school, to staff the access rule reaches with pupils.family, and to the child''s confirmed parent, who never sees a parent with a sign-in of their own who has not confirmed the child; links the parent denied are left out. #64; 20261222110000.';

drop function public.family_contact_email(uuid, uuid);
drop function public.family_clear_contact_email(uuid, uuid);
drop function public.family_email_code_check(uuid, uuid, uuid, text);
drop function public.family_email_code_make(uuid, uuid, uuid, text, text);
drop function public.family_who(uuid, uuid, uuid);
drop function public.family_own_row(uuid, uuid);
drop table public.family_email_codes;
drop trigger guardians_contact_email_goes on public.guardians;
drop function public.guardians_contact_email_goes();

delete from public.family_detail_changes where field = 'parent_contact_email';
alter table public.family_detail_changes drop constraint family_detail_changes_field_check;
alter table public.family_detail_changes add constraint family_detail_changes_field_check check (field in (
  'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
  'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
  'emergency_contact',
  'blood_group', 'conditions', 'allergies', 'medicines'
));
comment on table public.family_detail_changes is
  'What a child''s family changed in his details, and what the family or the medical room changed in his standing health facts: the old and new value, who (a parent, their own pick; or the nurse, with "medical room" as the relation) and when (audit F-010, 5 December 2026). Append-only; nobody signed in reads or writes it directly: written by family_change_detail(), family_set_emergency_contact() and the student_health trigger, read through child_detail_changes() and family_changes_to_tell_me(); 20261222110000, 20261222130000.';

revoke insert (
  id, school_id, full_name, phone, email, user_id, source, entered_via,
  confidence, verified_by, verified_at, created_at, updated_at
) on public.guardians from authenticated;
grant insert on public.guardians to authenticated;

alter table public.guardians drop column contact_email_set_at, drop column contact_email;

reset lock_timeout;
