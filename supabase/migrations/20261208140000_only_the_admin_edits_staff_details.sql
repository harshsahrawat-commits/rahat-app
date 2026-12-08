-- Only the school's admin changes a colleague's name, email or phone (audit
-- F-031).
--
-- WHY THIS EXISTS. staff_update_privileged (20260922120000) lets the
-- principal and the office update any staff row of their school: the guard,
-- staff_role_write_guard(), stops them changing an account kind or an admin's
-- row, but not a colleague's name, email or phone. No screen offers it, yet
-- Mrs Kapoor, the principal, could change Mr Dev's phone straight in the
-- database. Harsh picked on 5 December 2026 (F-031, option a): "Admin only:
-- Mrs Kapoor tells Mrs Rao and Mrs Rao fixes Mr Dev's phone."
--
-- WHAT IT DOES. staff_update_privileged gives way to staff_update_admin: the
-- admin updates the school's staff rows, under the guard as before. Everyone
-- else, the principal and the office included, reaches only their own row,
-- through staff_update_self (20261003120000): their own name and phone on My
-- details, their email to the address they sign in with, and their own
-- onboarding stamp.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The deployed app changes a staff row
-- only on My details (the person's own row) and on School set-up's staff
-- page (the admin's), and both keep working.
--
-- The reverse is supabase/reverse/20261208140000_only_the_admin_edits_staff_details.sql.

set lock_timeout = '10s';

drop policy staff_update_privileged on public.staff;

create policy staff_update_admin on public.staff for update to authenticated
  using (public.is_admin(school_id))
  with check (public.is_admin(school_id));
comment on policy staff_update_admin on public.staff is
  'The admin changes the school''s staff rows, under staff_role_write_guard(); the principal and the office reach only their own, through staff_update_self (audit F-031).';
