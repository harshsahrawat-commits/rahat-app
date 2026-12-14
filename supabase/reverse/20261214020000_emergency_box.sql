-- Reverse of 20261214020000_emergency_box.sql: the read-only function behind
-- the "In an emergency" box on a child's page goes. Nothing is stored in it,
-- so nothing else changes. The child's page asks it for the box, so run this
-- after that code is gone.

set lock_timeout = '10s';

drop function if exists public.child_emergency_card(uuid);
