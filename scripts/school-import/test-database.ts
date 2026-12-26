// A throwaway database for the loading tools' integration tests: a database
// of its own on the RLS suite's disposable server (RLS_TEST_DATABASE_URL),
// made fresh for each run, with Supabase's platform pieces shimmed and the
// real migrations replayed onto it, as supabase/rls.integration.test.ts does.
// A database of its own, so the two suites can run side by side.
//
// The shim's auth.users carries the GoTrue columns school:create writes (and
// encrypted_password, which team:password and the seed write), and
// auth.identities and auth.mfa_factors exist, so an account is made here as on
// the local stack.
// pgcrypto sits in the schema `extensions`, where Supabase puts it.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
// The local Supabase stack's own database: never this suite's.
const LOCAL_SUPABASE_DB_PORT = 54322;

const SHIM = `
do $$
declare
  r text;
begin
  -- Roles belong to the whole server, and the database suites set up their
  -- databases side by side: a role another suite is making at that moment,
  -- or one row changed by two at once ("tuple concurrently updated"), is
  -- already done, not a failure.
  -- supabase_auth_admin is the role Supabase's sign-in service runs as; it
  -- runs the check before every sign-in (20261209100000).
  foreach r in array array['anon', 'authenticated', 'service_role', 'supabase_auth_admin'] loop
    begin
      if not exists (select from pg_roles where rolname = r) then execute format('create role %I', r); end if;
    exception when duplicate_object or unique_violation or internal_error then null;
    end;
  end loop;
end
$$;
do $$
begin
  if not (select rolbypassrls from pg_roles where rolname = 'service_role') then alter role service_role bypassrls; end if;
exception when internal_error then null;
end
$$;

create schema if not exists auth;
create table if not exists auth.users (
  instance_id uuid,
  id uuid primary key,
  aud text,
  role text,
  email text,
  email_confirmed_at timestamptz,
  phone text,
  phone_confirmed_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz,
  confirmation_token text,
  recovery_token text,
  email_change_token_new text,
  email_change text,
  encrypted_password varchar(255)
);
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table if not exists auth.identities (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  provider_id text not null,
  identity_data jsonb not null,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
);
-- An authenticator app, as GoTrue keeps one (the Rahat team's second step,
-- #1003): the seed sets one up, team:reset-app and team:end remove them.
create table if not exists auth.mfa_factors (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  friendly_name text,
  factor_type text not null,
  status text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  secret text
);
-- As GoTrue makes it on a real stack: the id has no default, so a test that
-- leaves it out fails here as it would there (#769).
create table if not exists auth.sessions (id uuid primary key, user_id uuid not null, created_at timestamptz not null default now(), not_after timestamptz);
create table if not exists auth.refresh_tokens (id bigint generated always as identity primary key, user_id varchar(255));
create or replace function auth.uid() returns uuid language sql stable as $f$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
$f$;
create or replace function auth.jwt() returns jsonb language sql stable as $f$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb;
$f$;
create or replace function public.rls_auto_enable() returns void language plpgsql as $f$ begin end $f$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
-- As hosted Supabase does: every new function in public is runnable by anyone
-- signed in or out, and by the server's key, until its migration revokes it
-- (#1405, #1416; the same line in supabase/rls.integration.test.ts).
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- And what it leaves on every new table and counter (the same lines there).
alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated, service_role;
alter default privileges in schema public grant update on sequences to anon, authenticated, service_role;
do $f$ begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'alter default privileges in schema public grant maintain on tables to anon, authenticated, service_role';
  end if;
end $f$;

create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;
create table if not exists storage.buckets (
  id text primary key, name text not null, public boolean not null default false,
  file_size_limit bigint, allowed_mime_types text[], created_at timestamptz not null default now()
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text not null, owner uuid, metadata jsonb, created_at timestamptz not null default now()
);
create or replace function storage.foldername(name text) returns text[] language sql immutable as $f$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1];
$f$;
alter table storage.objects enable row level security;
`;

/** The repository's migrations, by file name, in the order of their numbers. */
export function repositoryMigrations(): string[] {
  return readdirSync(join(process.cwd(), "supabase", "migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** One migration of the repository, as the text a database runs. */
export function readMigration(file: string): string {
  return readFileSync(join(process.cwd(), "supabase", "migrations", file), "utf8");
}

/**
 * Make a fresh database called `name` on the disposable server and replay
 * the migrations onto it, in the order of their numbers unless `migrations`
 * gives another (supabase/production-order.integration.test.ts replays the
 * order production received them in, and leaves out the documents bucket where
 * a few made-up migrations stand in for the real ones). Returns its address.
 */
export async function freshDatabase(
  baseUrl: string,
  name: string,
  migrations: Array<{ name: string; sql: string }> = repositoryMigrations().map((file) => ({ name: file, sql: readMigration(file) })),
  documentsBucket = true,
): Promise<string> {
  const base = new URL(baseUrl);
  if (!LOCAL_HOSTS.includes(base.hostname) || Number(base.port) === LOCAL_SUPABASE_DB_PORT) {
    throw new Error(
      "REFUSING TO RUN: RLS_TEST_DATABASE_URL must be a disposable Postgres on localhost, not the local Supabase stack",
    );
  }
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`odd database name ${name}`);
  const admin = new pg.Client({ connectionString: baseUrl });
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
  } finally {
    await admin.end();
  }
  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  try {
    await db.query(SHIM);
    for (const migration of migrations) {
      await db.query(migration.sql).catch((error: Error) => {
        throw new Error(`${migration.name} failed on the database ${name}: ${error.message}`, { cause: error });
      });
    }
    if (documentsBucket) await db.query(readFileSync(join(process.cwd(), "supabase", "storage", "documents_bucket.sql"), "utf8"));
  } finally {
    await db.end();
  }
  return url.toString();
}
