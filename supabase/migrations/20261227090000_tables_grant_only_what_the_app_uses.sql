-- Tables grant only what the app uses (#46, items 1 and 2).
--
-- WHY THIS EXISTS. Rahat reaches a table only to read, add, change and delete
-- rows, and row-level security decides which rows. Supabase also gives every
-- new table in public truncate, references, trigger and maintain, and every
-- new counter update, to its three API roles, even with
-- auto_expose_new_tables = false: that setting holds back only the four row
-- rights (Supabase, "Securing your API", Default privileges). Many migrations
-- took the extra rights away from their own tables; others did not.
--
-- WHAT CHANGES. The extra rights go from every table, view and counter there
-- is, and from the defaults, so a new one starts with none and a migration
-- grants what its table needs. No row right changes: each select, insert,
-- update and delete stays exactly as its own migration granted it. The five
-- counters number rows whose id is "generated always", which needs no right on
-- the counter. A function's default right to be run is untouched.
--
-- Safe for the app as deployed: nothing in it uses these rights. The Data API
-- has no request for them, and the functions that empty a sheet run as the
-- owner.
--
-- supabase/rls.integration.test.ts fails when a table or counter gets one of
-- them back. The reverse is
-- supabase/reverse/20261227090000_tables_grant_only_what_the_app_uses.sql.

set lock_timeout = '10s';

revoke truncate, references, trigger on all tables in schema public
  from anon, authenticated, service_role;
revoke all on all sequences in schema public
  from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

-- Maintain (vacuum, analyze, reindex, lock) is a right of its own only from
-- Postgres 17, which hosted runs; an older test database does not know the word.
do $$
begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'revoke maintain on all tables in schema public from anon, authenticated, service_role';
  end if;
end
$$;

reset lock_timeout;
