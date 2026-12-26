-- Reverse of migration 20261225050000_feedback_carries_a_picture.sql: a piece
-- of feedback carries words only again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which piece each picture belongs to, so no picture opens any
-- more; the words of every piece stay. The bucket feedback-pictures and the
-- bytes in it stay, private and with no policy, so nobody reaches them, but
-- nothing erases them after their last day either: Storage's own tables
-- refuse a delete made in SQL, so the operator empties and removes the bucket
-- through the Storage API with the secret key the same day (docs/operations.md,
-- "The feedback pictures bucket"), because the pictures can show children's
-- names and their senders were told the last day.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop function public.unrecorded_feedback_pictures(integer);
drop function public.feedback_pictures_erased(uuid[]);
drop function public.claim_old_feedback_pictures(integer);
drop function public.feedback_pictures_to_open(uuid[]);
drop function public.record_feedback_picture(uuid, uuid, text, text, integer);
drop function public.feedback_picture_last_day(timestamptz, integer);
drop table public.feedback_pictures;
drop function public.feedback_picture_stays();

reset lock_timeout;
