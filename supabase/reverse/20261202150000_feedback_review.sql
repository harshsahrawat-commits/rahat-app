-- Reverse of migration 20261202150000_feedback_review.sql: takes away the
-- fortnightly review of Feedback and ideas (feedback_reviews,
-- feedback_groups, feedback_group_pieces and their functions). The feedback
-- itself, in feedback_to_rahat, stays.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every review, every group and every answer the Rahat team
-- gave, and the addresses of the GitHub issues the groups became; the
-- issues themselves stay on GitHub. Copy the rows out first if any review
-- was saved.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop function if exists public.team_feedback_place(uuid, uuid);
drop function if exists public.team_feedback_issue(uuid, text);
drop function if exists public.team_feedback_answer(uuid, text, uuid);
drop function if exists public.team_feedback_review(uuid);
drop function if exists public.team_feedback_reviews();
drop function if exists public.feedback_piece_view(uuid);
drop function if exists public.feedback_team_only();
drop function if exists public.feedback_review_save(uuid, jsonb, text, integer, integer);
drop function if exists public.feedback_review_fortnight();
drop function if exists public.feedback_sender(uuid);
drop function if exists public.feedback_review_set_aside(public.feedback_reviews);
drop table if exists public.feedback_group_pieces;
drop table if exists public.feedback_groups;
drop table if exists public.feedback_reviews;
