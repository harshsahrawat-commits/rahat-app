-- Reverse of 20261223040000_parents_read_their_schools_quiet_hours.sql: drops
-- family_quiet_hours(). No data changes. A parent's quiet-hours line goes
-- back to Rahat's default hours, as before; the app that calls the function
-- reads a failed call as no line, so deploy the earlier app first.

set lock_timeout = '10s';

drop function if exists public.family_quiet_hours(uuid);

reset lock_timeout;
