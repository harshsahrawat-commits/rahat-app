-- Reverse of 20261221200000_only_the_family_and_medical_room_change_a_childs_details.sql:
-- gives the table-wide update grants on students, guardians and
-- student_guardians back, puts
-- student_health_insert and student_health_update back as 20261003180000 left
-- them, puts back the column comments of 20261003230000, and drops
-- schools_i_record_health().

set lock_timeout = '10s';

revoke update (admission_no, archived_at, source, entered_via, confidence, verified_by, verified_at)
  on public.students from authenticated;
grant update on public.students to authenticated;
comment on column public.students.full_name is null;
comment on column public.students.date_of_birth is
  'Read only through child_record() (the access rule, #64): no signed-in person selects it from this table.';

revoke update (email, user_id, source, entered_via, confidence, verified_by, verified_at)
  on public.guardians from authenticated;
grant update on public.guardians to authenticated;
comment on column public.guardians.phone is null;

revoke update (confirmed_at, confirmed_by, denied_at, denied_by)
  on public.student_guardians from authenticated;
grant update on public.student_guardians to authenticated;
comment on column public.student_guardians.is_primary_contact is null;

drop policy student_health_insert on public.student_health;
create policy student_health_insert on public.student_health
  for insert to authenticated
  with check (student_id in (select public.children_in_scope('health.manage')));
drop policy student_health_update on public.student_health;
create policy student_health_update on public.student_health
  for update to authenticated
  using (student_id in (select public.children_in_scope('health.manage')))
  with check (student_id in (select public.children_in_scope('health.manage')));

drop function public.schools_i_record_health();

reset lock_timeout;
