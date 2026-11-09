-- A member of staff's Class teacher post, other responsibilities and teaching
-- end on their last day (#323), so "the Class teacher of 8-B" never finds
-- someone who has left.
--
-- WHY THIS EXISTS. Recording a leaving date wrote staff.left_on and nothing
-- else: the person's Class teacher post and teaching stayed open. From the day
-- after, the access rule rightly gives them nothing (#307), and the admin's
-- set-up gaps already count them out, because they read staff.left_on beside
-- the assignments' dates (#409). Every other reader goes by the assignments'
-- dates alone, so the school's own picture stayed wrong: "Who teaches what",
-- the Staff screen's roles and the Section's register page still named them,
-- and requests (docs/communication-plan.md; the build plan's R1, 9 November
-- 2026) will send work to "the Class teacher of 8-B" by those dates.
--
-- WHAT IT DOES.
--   §1 staff_left_ends_assignments(): when a staff row's last day is set, or
--      moved earlier, every responsibility and teaching assignment of theirs
--      that runs past it is brought to that day, or to the assignment's own
--      first day when that is later (one due to start after they leave), as
--      closing a teaching group already does (20261108010000). It runs in the
--      database, so every door that records a last day does it: the Staff
--      page, the Rahat bar's set-up change and an import's catch-up. An end
--      only moves a last day earlier, the rule lib/school/still-running.ts
--      keeps, so shortening never meets the one-Class-teacher-per-Section rule.
--   §2 Staff who already have a last day: the same rule, once.
--
-- LEFT ALONE, on purpose.
--   Moving a last day later, or clearing it, reopens nothing: Rahat cannot
--   tell an assignment the leaving date ended from one the admin ended on the
--   same day, and the admin's set-up gaps show the Sections and subjects left
--   without anyone, so the admin gives back what continues.
--   An assignment written for someone whose last day is already set keeps the
--   dates it is given. School set-up offers only staff with no last day
--   (readTeachableStaff), so only an import's first load writes one, with the
--   dates the school's own files give it.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. That app already reads the
-- assignments' dates, so it shows the end as soon as it is written. The code
-- in the same pull request only says so: the Staff page's line under "Left
-- on", the bar's card, and its Undo, which can no longer bring back what a
-- leaving date ended. Between this migration and that deploy, the old Undo
-- puts the date back and says it is undone while the ends stay; a few minutes
-- on made-up data.
--
-- The reverse is supabase/reverse/20261110120000_leavers_assignments_end.sql.

set lock_timeout = '10s';

-- ─── §1 a last day ends what runs past it ──────────────────────────────────

create or replace function public.staff_left_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.responsibility_assignments ra
  set valid_to = greatest(new.left_on, ra.valid_from)
  where ra.staff_id = new.id and ra.school_id = new.school_id
    and (ra.valid_to is null or ra.valid_to > greatest(new.left_on, ra.valid_from));

  update public.teaching_assignments ta
  set valid_to = greatest(new.left_on, ta.valid_from)
  where ta.staff_id = new.id and ta.school_id = new.school_id
    and (ta.valid_to is null or ta.valid_to > greatest(new.left_on, ta.valid_from));

  return null;
end;
$$;

comment on function public.staff_left_ends_assignments() is
  'A member of staff''s last day ends their responsibilities and teaching: any that run past it are brought to that day (or to their own first day, if later). Runs when a last day is set or moved earlier (#323).';
revoke execute on function public.staff_left_ends_assignments() from public, anon, authenticated;

create trigger staff_left_ends_assignments
  after update of left_on on public.staff
  for each row
  when (new.left_on is not null and (old.left_on is null or new.left_on < old.left_on))
  execute function public.staff_left_ends_assignments();

-- ─── §2 the staff who already have a last day: the same rule, once ─────────

update public.responsibility_assignments ra
set valid_to = greatest(st.left_on, ra.valid_from)
from public.staff st
where st.id = ra.staff_id and st.school_id = ra.school_id
  and st.left_on is not null
  and (ra.valid_to is null or ra.valid_to > greatest(st.left_on, ra.valid_from));

update public.teaching_assignments ta
set valid_to = greatest(st.left_on, ta.valid_from)
from public.staff st
where st.id = ta.staff_id and st.school_id = ta.school_id
  and st.left_on is not null
  and (ta.valid_to is null or ta.valid_to > greatest(st.left_on, ta.valid_from));
