-- Reverse of 20261214050000_attendance_rule_check.sql: the nightly checks'
-- read of each child's attendance rules goes. Nothing else refers to it; the
-- nightly code that calls it must be gone first.

drop function if exists public.child_attendance_rules_to_check(uuid[]);
