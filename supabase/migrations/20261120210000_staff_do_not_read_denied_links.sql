-- Staff the family rule reaches stop reading a parent's link to a child once
-- the parent has denied it ("This isn't my child"). The admin and whoever
-- admits children keep reading it (#310).
--
-- WHY THIS EXISTS. Two rules decide which parent-and-child links staff may
-- read, and they differed on a link a parent denied (denied_at set).
-- guardians_in_scope() and child_family_contacts() leave a denied link out
-- (20261003230000_access_rule_tidy_up.sql, 20261003200000_read_a_child_by_the_rule.sql),
-- but the table's own rule, student_guardians_select_staff, did not look at
-- denied_at: a teacher who holds pupils.family for a child still read, from
-- the table, the parent the real parent said is not theirs. No screen shows
-- it (they read through the functions, or leave denied links out
-- themselves), but anything that read the table directly would: a new
-- screen, a report, Rahat's own tools. Departments are about to widen who
-- reads what (docs/groundwork-plan.md, section 4), so they stand on a rule
-- that is already right.
--
-- WHAT IT DOES. The third branch of the rule, the family rule, now asks
-- denied_at is null. The first two stay as they were, the owner's decision
-- of 20 November 2026: the admin and whoever holds pupils.admit (the office)
-- read every link of their school, denied or not, because the office's
-- "This isn't my child" item in "Waiting for you" is built on that read
-- (lib/waiting/not-their-child.ts) and the child's record is where the
-- office puts the sign-in right. A parent's own read of their links
-- (student_guardians_select_parent) is untouched.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Every direct read of the table by
-- staff other than the office already leaves denied links out
-- (lib/documents/card-records.ts, lib/documents/section-cards.ts), and the
-- rest are the office's own. Nobody sees a difference on any screen.
--
-- Its reverse is supabase/reverse/20261120210000_staff_do_not_read_denied_links.sql.

set lock_timeout = '10s';

alter policy student_guardians_select_staff on public.student_guardians
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_hold('pupils.admit'))
    or (denied_at is null and student_id in (select public.children_in_scope('pupils.family')))
  );

comment on policy student_guardians_select_staff on public.student_guardians is
  'The admin and whoever holds pupils.admit read every link of their school; staff the family rule reaches (pupils.family) read a child''s links except one the parent denied. #64, #310.';
