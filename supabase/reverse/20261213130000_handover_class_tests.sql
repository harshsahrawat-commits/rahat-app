-- Reverse of 20261213130000_handover_class_tests.sql: the two read-only
-- functions that give the admin a class's tests on a leaver's handover go.
-- Nothing is stored in them, so nothing else changes. The handover page asks
-- them for the admin's view of a class part, so run this after that code is
-- gone.

set lock_timeout = '10s';

drop function if exists public.handover_class_tests(uuid, uuid, uuid);
drop function if exists public.handover_class_tests_on(uuid, uuid, uuid, date, uuid);
