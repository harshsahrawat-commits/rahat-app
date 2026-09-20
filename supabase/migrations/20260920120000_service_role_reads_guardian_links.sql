-- Let the server-only admin client answer "does this account already guard a
-- child anywhere in Rahat?" (session report 2026-09-19, finding C1).
--
-- THE DEFECT. `guardsAnyChild()` in app/actions/guardians.ts reads
-- public.guardians through the service-role client. The hosted project runs in
-- explicit-grants mode and no migration ever granted service_role anything on
-- this table, so the read is refused with 42501 and the action answers "no" to
-- every school. It went unseen because the local stack used to auto-grant
-- everything to service_role; with `auto_expose_new_tables = false` the local
-- stack now refuses it exactly as hosted does. No real parent was affected:
-- production has never sent a parent invite.
--
-- WHY COLUMN-LEVEL. service_role bypasses RLS, so a table-wide SELECT would let
-- that key read every guardian's name and phone across all schools. The check
-- selects `id` and filters on `user_id`, and needs nothing else.

grant select (id, user_id) on public.guardians to service_role;
