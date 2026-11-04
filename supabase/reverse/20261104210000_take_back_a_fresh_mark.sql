-- Reverse of migration 20261104210000_take_back_a_fresh_mark.sql: drops
-- take_back_attendance_mark(), so a fresh mark in the register can no
-- longer be taken back, and Rahat's Undo of a register card answers that it
-- could not put such a mark back.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored. Marks taken back stay taken back; each is
-- in the ledger as attendance.deleted.

set lock_timeout = '10s';

drop function if exists public.take_back_attendance_mark(uuid);

reset lock_timeout;
