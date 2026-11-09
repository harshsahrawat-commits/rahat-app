-- Reverse of migration 20261109120000_group_children.sql: the admin can no
-- longer tick the children of a teaching group they made.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. The memberships the admin ticked stay, as
-- 'chosen' memberships of their groups like any a school's files load: they
-- are a child's record, and a group's notices and meetings keep reaching
-- those families. Run it only after the code that calls the function
-- (app/actions/setup-teaching.ts, setGroupChildren) is gone, or the page's
-- Save answers "Couldn't save".
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function if exists public.set_group_children(uuid, uuid[]);
