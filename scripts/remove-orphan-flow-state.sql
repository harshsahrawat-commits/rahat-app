-- Removes sign-in handshakes left behind when their users were deleted (#8).
--
-- Why: auth.flow_state keeps one row per sign-in handshake, and it has no
-- foreign key to auth.users. So when the test-era wipe of 30 September 2026
-- deleted every user (scripts/wipe-school-data.mjs), 23 expired handshakes were
-- left pointing at users that no longer exist. They cannot be used to sign in
-- and hold no school data; the owner decided on 1 October 2026 to remove them.
-- A later wipe leaves the same kind of rows, so this file stays for that.
--
-- What it removes: only handshakes whose user no longer exists (or that name
-- no user), created more than a day ago; a sign-in in progress is minutes old.
-- A real person's handshake is never touched. It runs in one transaction and removes nothing unless exactly the
-- expected number of rows match: pass that number, read beforehand over the
-- read-only connection, as -v expected=N.
--
-- How to run it on hosted: docs/operations.md, "Removing leftover sign-in
-- handshakes". It is a production write: one approval naming the commit.

\set ON_ERROR_STOP on

\if :{?expected}
\else
  -- An error, not a message, so the run ends with a failing exit code.
  do $$ begin raise exception 'Refused: pass the number of leftover rows from the read-only check, as -v expected=N. Nothing was changed.'; end $$;
\endif

begin;

-- psql does not substitute variables inside a DO block, so the expected
-- number travels as a transaction-local setting.
select set_config('rahat.expected', :'expected', true) as expected;

select count(*) as flow_state_rows_before
from auth.flow_state;

do $$
declare
  v_expected int := current_setting('rahat.expected')::int;
  v_removed int;
begin
  delete from auth.flow_state f
  where f.created_at < now() - interval '1 day'
    and (f.user_id is null
         or not exists (select 1 from auth.users u where u.id = f.user_id));
  get diagnostics v_removed = row_count;
  if v_removed <> v_expected then
    raise exception 'Refused: % leftover rows matched but % were expected, so nothing was removed', v_removed, v_expected;
  end if;
  raise notice 'Removed % leftover sign-in handshakes', v_removed;
end
$$;

select count(*) as flow_state_rows_after
from auth.flow_state;

commit;
