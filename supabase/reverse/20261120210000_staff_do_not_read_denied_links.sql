-- Reverse of migration 20261120210000_staff_do_not_read_denied_links.sql:
-- staff the family rule reaches read a parent's link to a child again after
-- the parent has denied it, as 20261003230000_access_rule_tidy_up.sql made
-- the rule, and the rule's comment goes.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing: no row is changed either way.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other. No application code depends on the narrower rule.

set lock_timeout = '10s';

alter policy student_guardians_select_staff on public.student_guardians
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_hold('pupils.admit'))
    or student_id in (select public.children_in_scope('pupils.family'))
  );

comment on policy student_guardians_select_staff on public.student_guardians is null;
