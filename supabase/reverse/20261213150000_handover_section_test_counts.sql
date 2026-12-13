-- Reverse of 20261213150000_handover_section_test_counts.sql: the two
-- read-only functions that count a Class teacher part's tests on a leaver's
-- handover go. Nothing is stored in them, so nothing else changes. The
-- handover page asks them for a Class teacher part, so run this after that
-- code is gone.

set lock_timeout = '10s';

drop function if exists public.handover_section_tests(uuid, uuid, uuid);
drop function if exists public.handover_section_tests_on(uuid, uuid, uuid, date, uuid);
