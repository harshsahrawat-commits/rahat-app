-- Reverse of migration 20261226040000_a_parent_on_the_staff_reads_the_same_children_on_both_sides.sql:
-- the read of a person's own children is gone.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES TO PEOPLE. Nothing by itself, but Messages, on the staff side
-- and the parent side, reads this function: put the app back to a version
-- from before it first, or Messages fails to open.

set lock_timeout = '10s';

drop function public.my_own_children();
