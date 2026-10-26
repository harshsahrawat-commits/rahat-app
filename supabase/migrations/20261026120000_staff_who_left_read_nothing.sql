-- Staff whose last day has passed read nothing of their old school (#307), and
-- every person can list their own schools, so /app and the farewell page work
-- without reading a school they have left (#312).
--
-- WHY THIS EXISTS. docs/school-architecture.md part 13 says staff who have left
-- "get nothing from the database from the day after their left-on date". Every
-- rule on children's records already keeps to that, but four rules still asked
-- only is_member(), which checks that a staff row exists and not its left_on:
-- a leaver kept reading the school's own row, the staff list (colleagues'
-- names, kinds and post titles) and the school's lists, and could still add a
-- line to the events ledger. The owner chose on 26 October 2026 to fix those
-- rules and leave is_member() as it is (option (a) in #307), because changing
-- is_member() would have reached every policy built on it and taken away the
-- page that tells a leaver their time at the school has ended.
--
-- WHAT IT DOES.
--   §1 The four rules ask is_school_staff() instead, the check the access rule
--      already uses (the same left_on rule as has_role() and is_admin(): a
--      person is staff up to and including their last day, by the date in
--      India). A person still reads their own staff row, which says nothing
--      about anyone else, so the app can tell who they are.
--   §2 my_schools(): the schools the signed-in person has a staff row in, with
--      the school's slug and name, their account kind there, their last day
--      and whether it has passed. It reads only the caller's own rows. The
--      /app entry uses it to send a person to the right school, or to let
--      someone with several choose (#312); the school layout uses it to tell a
--      leaver, by the school's name, that their time there has ended.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. That app reads a leaver's school through
-- the schools rule, which now finds nothing, so until the new code is deployed
-- a leaver is told the page is for a school they don't work at instead of
-- being told they have left. No current member of staff sees any difference.
--
-- LEFT UNTOUCHED, on purpose: is_member() itself and the two rules that pair it
-- with has_role() (student_claims, verification_tasks), which has_role() already
-- closes to leavers; a leaver's open Class teacher and teaching assignments
-- (#323, its own step); parents in the per-child functions (#308, deferred).

set lock_timeout = '10s';

-- ─── §1 the four rules that still admitted a leaver ────────────────────────

alter policy schools_member_read on public.schools
  using (public.is_school_staff(id));

alter policy staff_member_read on public.staff
  using (public.is_school_staff(school_id) or user_id = (select auth.uid()));

alter policy vocab_read on public.vocab
  using (school_id is null or public.is_school_staff(school_id));

alter policy events_member_insert on public.events
  with check (public.is_school_staff(school_id));

-- ─── §2 my_schools(): a person's own schools ──────────────────────────────

create or replace function public.my_schools()
returns table (school_id uuid, slug text, name text, role text, left_on date, has_left boolean)
  language sql stable security definer set search_path = '' as $$
  select sc.id, sc.slug, sc.name, st.role, st.left_on,
         coalesce(st.left_on < (now() at time zone 'Asia/Kolkata')::date, false)
    from public.staff st
    join public.schools sc on sc.id = st.school_id
   where st.user_id = (select auth.uid())
   order by sc.name, sc.id;
$$;
revoke execute on function public.my_schools() from public, anon;
grant execute on function public.my_schools() to authenticated;

reset lock_timeout;
