-- Reverse of 20261222130000_families_and_the_medical_room_record_health.sql:
-- drops family_changes_to_tell_me(), add_health_note() and the table
-- student_health_notes, family_child_health(), the student_health trigger and
-- family_change_health(); puts child_detail_changes() and the check on
-- family_detail_changes.field back as 20261222110000 left them, which first
-- deletes the health lines. The dated notes and the record of who changed a
-- child's health are lost; the health facts themselves stay.

set lock_timeout = '10s';

drop function public.family_changes_to_tell_me(timestamptz);
drop function public.add_health_note(uuid, text);
drop table public.student_health_notes;
drop function public.family_child_health(uuid);
drop trigger student_health_record_change on public.student_health;
drop function public.student_health_record_change();
drop function public.family_change_health(uuid, text, text, uuid);

create or replace function public.child_detail_changes(p_student uuid)
returns table (
  id uuid,
  field text,
  guardian_id uuid,
  "position" smallint,
  old_value text,
  new_value text,
  changed_by_name text,
  changed_by_relation text,
  changed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with kid as (
    select s.id, s.school_id from public.students s where s.id = p_student
  ),
  who as (
    select
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id) as staff,
      exists (select 1 from public.my_staffing() me join kid on me.school_id = kid.school_id where me.is_admin) as admin,
      exists (select 1 from kid where public.is_guardian_of(kid.school_id, kid.id)) as parent,
      p_student in (select public.children_in_scope('pupils.details')) as details,
      p_student in (select public.children_in_scope('pupils.family')) as family
    -- A staff member's ability, and the admin, count only in the child's
    -- school (my_staffing() above is joined to it; children_in_scope() is
    -- per school already).
  )
  select f.id, f.field, f.guardian_id, f.position, f.old_value, f.new_value,
         f.changed_by_name, f.changed_by_relation, f.changed_at
  from public.family_detail_changes f
  join kid on kid.id = f.student_id and kid.school_id = f.school_id
  cross join who
  where (who.staff or who.parent)
    and case
      -- His name is on every list in the school.
      when f.field = 'full_name' then true
      -- His date of birth, Aadhaar and address, as child_record() shows them.
      when f.field in ('date_of_birth', 'aadhaar', 'address') then who.admin or who.parent or who.details
      -- The rest is the family's record.
      else who.admin or who.parent or who.family
    end
    -- A line about a parent: the admin and pupils.family reach see it while
    -- the parent's link to the child is not denied, as child_family_contacts()
    -- shows them, so a parent who says "not mine" takes his lines with him;
    -- the family only for a parent whose link to the child is its own, so a
    -- link the office made by mistake, or one still waiting for the parent's
    -- yes, shows the family nothing of that parent.
    and (
      f.guardian_id is null
      or ((who.admin or who.family) and exists (
        select 1
        from public.student_guardians sg
        where sg.student_id = p_student and sg.guardian_id = f.guardian_id
          and sg.denied_at is null
      ))
      or exists (
        select 1
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        where sg.student_id = p_student and sg.guardian_id = f.guardian_id
          and public.family_link_is_theirs(sg.denied_at, sg.confirmed_at, sg.confirmed_by, g.user_id)
      )
    )
  order by f.changed_at desc, f.id;
$$;
revoke execute on function public.child_detail_changes(uuid) from public, anon, service_role;
grant execute on function public.child_detail_changes(uuid) to authenticated;
comment on function public.child_detail_changes(uuid) is
  'What a child''s family changed in his details, newest first, each line only to whoever reads that detail (his name: the school''s staff; date of birth and Aadhaar: as child_record() shows them; the rest: the family''s record), and to his confirmed parent (audit F-010, 5 December 2026); 20261222110000.';

delete from public.family_detail_changes
 where field in ('blood_group', 'conditions', 'allergies', 'medicines');
alter table public.family_detail_changes drop constraint family_detail_changes_field_check;
alter table public.family_detail_changes add constraint family_detail_changes_field_check check (field in (
  'full_name', 'father_name', 'mother_name', 'date_of_birth', 'aadhaar',
  'address', 'parent_name', 'parent_phone', 'parent_pan', 'parent_blood_group',
  'emergency_contact'
));
comment on table public.family_detail_changes is
  'What a child''s family changed in his details: the old and new value, who of the family (their own pick) and when (audit F-010, 5 December 2026). Append-only; nobody signed in reads or writes it directly: written by family_change_detail() and family_set_emergency_contact(), read through child_detail_changes(); 20261222110000.';

reset lock_timeout;
