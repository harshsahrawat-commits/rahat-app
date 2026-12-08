-- Reverse of 20261208140000_only_the_admin_edits_staff_details.sql:
-- staff_update_privileged is put back as 20260922120000 made it, so the
-- principal and the office again change a colleague's name, email or phone.
-- Nothing is lost: the migration stored nothing.

set lock_timeout = '10s';

drop policy staff_update_admin on public.staff;

create policy staff_update_privileged on public.staff for update
  using (public.has_role(school_id, array['principal', 'office']))
  with check (public.has_role(school_id, array['principal', 'office']));
