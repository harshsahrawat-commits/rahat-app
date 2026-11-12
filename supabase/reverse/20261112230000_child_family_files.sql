-- Reverse of migration 20261112230000_child_family_files.sql: staff who may
-- read a child no longer learn, beside a family's upload, the notice's title
-- and what it asked for (#791).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT TAKES AWAY. One function, which keeps no rows; nothing is lost.
--
-- HOW TO USE IT, only if the function has to come out: deploy application
-- code that no longer calls child_family_files() first (the child page's From
-- the family read in lib/documents/signing/family-file-reads.ts); then copy
-- this file to a new timestamped migration and promote it like any other.

set lock_timeout = '5s';

drop function public.child_family_files(uuid);
