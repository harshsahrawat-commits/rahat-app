// Real-database integration tests for row-level security — the wall that keeps
// one SCHOOL's data invisible to another, and scopes what each person can see
// and change inside a school (the access rule, #64). The unit suite runs against mocked
// Supabase, which cannot enforce policies; this suite runs the real migrations
// against a real Postgres and proves the policies genuinely isolate tenants.
//
// M1 re-pour: the tenant boundary moved from teacher_id to school_id + roles
// (principal/teacher/office/counselor/parent) + division (primary/secondary);
// since #64 the access rule decides inside a school, and the division is gone
// (20261004120000).
// These cases are written for the POST-re-pour schema and are deliberately
// watched RED against the un-migrated branch first (no schools/staff tables ⇒
// seeding throws) — a suite that never failed proves nothing.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
// with no database. `npm run test:rls` and the dedicated CI job set it.
//
// DESTRUCTIVE: applySchema() drops the auth, storage and public schemas. The
// suite refuses to run unless the database host is localhost or 127.0.0.1, and
// refuses the local Supabase stack's own database — see assertLocalDatabase().

import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Client, type QueryResult, type QueryResultRow } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizeAdmissionNo } from "../lib/admission-no";
import { DEFAULT_KINDS } from "../lib/permissions/catalogue";
import {
  CLASS_WORDS,
  SECTION_WORDS,
  SETTING_KEYS,
  isValidSettingValue,
} from "../lib/settings/registry";
import { SECTION_LABEL_CASES } from "../lib/test-utils/section-label-cases";
import { FIELD_LIMITS } from "../lib/text-input";

const DB_URL = process.env.RLS_TEST_DATABASE_URL;
const rlsDescribe = DB_URL ? describe : describe.skip;

// Supabase-platform objects the project migrations assume already exist — the
// auth schema, auth.users, auth.uid(), the GoTrue roles, and the dashboard-
// created rls_auto_enable() function. Recreated minimally so the real
// migrations replay onto a plain Postgres. auth.uid() reads request.jwt.claims
// exactly as Supabase's does, so RLS behaves identically.
const AUTH_SHIM = `
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role; end if;
end
$$;

-- In real Supabase the service_role bypasses RLS (rolbypassrls); anon and
-- authenticated do not. Mirror that here so the service-role positive path is
-- exercised faithfully — without it, the no-policy RLS wall would (wrongly)
-- block service_role in the shim too.
alter role service_role bypassrls;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text
);

-- Step 4a's auth_end_sessions deletes a person's sessions and refresh
-- tokens; GoTrue keeps refresh_tokens.user_id as text.
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null
);
create table if not exists auth.refresh_tokens (
  id bigint generated always as identity primary key,
  user_id varchar(255)
);

create or replace function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
$$;

-- Stub for the dashboard "Enable automatic RLS" function that migration
-- 20260429120340 revokes EXECUTE on.
create or replace function public.rls_auto_enable() returns void language plpgsql as $$
begin
end
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
`;

// ── Fixed identities (the JWT `sub` values RLS reads as auth.uid()) ───────────
// School 1 has a full staff hierarchy; school 2 is the cross-school "other tenant".
const S1 = "51c00000-0000-0000-0000-000000000001";
const S2 = "51c00000-0000-0000-0000-000000000002";

const P1 = "00000000-1111-1111-1111-000000000001"; // school 1 principal
const TPRI = "00000000-1111-1111-1111-000000000002"; // school 1 teacher — teaches English for 3-A (Class III)
const TSEC = "00000000-1111-1111-1111-000000000003"; // school 1 teacher — teaches English for 7-A (Class VII)
const OFF = "00000000-1111-1111-1111-000000000004"; // school 1 office
const CNS = "00000000-1111-1111-1111-000000000005"; // school 1 counselor
const PAR = "00000000-1111-1111-1111-000000000006"; // school 1 parent (deny-by-default in M1)
const ADM = "00000000-1111-1111-1111-000000000007"; // school 1 admin (step 2 of the school rebuild)
const P2 = "00000000-2222-2222-2222-000000000001"; // school 2 principal

// The parent model (slice 1): a guardian who holds a LOGIN. Neither of these is
// a staff row — the whole design is that a parent never passes is_member(), so
// what they see comes only from the three parent SELECT policies.
const GPAR = "00000000-3333-3333-3333-000000000001"; // guardian of stuPriA (school 1)
const GPAR2 = "00000000-3333-3333-3333-000000000002"; // stuPriB (school 1) AND stuS2 (school 2)
// Slice 2a: the parent who has been INVITED and has not answered yet. Everything
// slice 1 needed for full parent read is in place — a login, a guardian row, a
// link — and the whole point of the confirmation gate is that it buys them
// nothing until they say yes.
const GPAR3 = "00000000-3333-3333-3333-000000000003"; // linked to stuSec (school 1), UNCONFIRMED
// The corrected address in the wrong-link workflow: an account with no guardian
// row of its own, which the school re-points an existing row at.
const GPAR4 = "00000000-3333-3333-3333-000000000004"; // no guardian row until a test relinks one

// Step 5a (20261001120000): children hold dated places in Sections, study in
// teaching groups, and their attendance, tests and marks hang off those. Each
// school has one session, 2026-27 (1 April 2026 to 31 March 2027), which holds
// today; what a teacher reaches is judged against today's date (#64), so every
// assignment below starts on 1 April 2026 and is still open.
//   School 1: Class III (primary) with Sections 3-A and 3-B; Class VII
//   (secondary) with Section 7-A; English taught to the whole Section in both
//   Classes, so Rahat made "English for 3-A", "for 3-B" and "for 7-A".
//   School 2: Class III with Section 3-A, English likewise.
// The step-3 block below adds its own Classes (IV and VIII) to the same
// sessions; these Classes are named apart from them.
type Seeded = {
  // school 1
  sess1: string; // the 2026-27 session, current
  lvl3: string; // Class III (primary)
  lvl7: string; // Class VII (secondary)
  secPriA: string; // Section 3-A: TPRI teaches its English group
  secPriB: string; // Section 3-B: NOBODY teaches it — the "peer" Section TPRI must still see into
  secSec: string; // Section 7-A: TSEC teaches its English group
  subjS1: string; // English
  grpPriA: string; // English for 3-A
  grpPriB: string; // English for 3-B
  grpSec: string; // English for 7-A
  taPri: string; // teaching assignment TPRI -> English for 3-A
  taSec: string; // teaching assignment TSEC -> English for 7-A
  stuPriA: string; // placed in 3-A
  stuPriB: string; // placed in 3-B — another Section of Class III, which TPRI does not teach
  stuSec: string; // placed in 7-A
  admPriA: string; // stuPriA's admission
  admPriB: string;
  admSec: string;
  asmPriA: string; // a test of English for 3-A, held 1 May 2026
  asmPriB: string; // English for 3-B
  asmSec: string; // English for 7-A
  mrkPriA: string;
  mrkPriB: string;
  mrkSec: string;
  // Published tests (#64): a test's marks are its teacher's own until the
  // teacher publishes it; then those within reach see them. The three above
  // stay unpublished.
  asmPubPriA: string; // English for 3-A, "Unit test 2", published
  asmPubSec: string; // English for 7-A, published
  mrkPubPriA: string; // stuPriA's mark in asmPubPriA
  mrkPubSec: string; // stuSec's mark in asmPubSec
  attPriA: string; // 1 May 2026, in 3-A
  attPriB: string;
  attSec: string;
  sePriA: string; // stuPriA's whole-Section membership of English for 3-A
  shPriA: string; // student_health row (counselor/principal only)
  vocabS1: string; // school-override vocab row
  evtS1: string; // events ledger row (append-only)
  docS1: string; // documents (evidence) row
  conS1: string; // consents row (never-deletable)
  enrPriA: string; // place: stuPriA in 3-A (primary)
  enrPriB: string; // place: stuPriB in 3-B (primary)
  enrSec: string; // place: stuSec in 7-A (secondary)
  gdnS1: string; // guardian (school-wide) — linked to GPAR's login
  gdnS1b: string; // a SECOND school-1 guardian, linked to GPAR2's login
  gdnS1c: string; // a THIRD school-1 guardian, linked to GPAR3's login — UNCONFIRMED
  sgPriA: string; // student_guardian link (primary)
  sgPriB: string; // student_guardian link: gdnS1b -> stuPriB
  sgSecPending: string; // student_guardian link: gdnS1c -> stuSec, never confirmed
  icPriA: string; // identity_claim for stuPriA (primary)
  icSec: string; // identity_claim for stuSec (secondary)
  vtS1: string; // verification task (routed doubt, ADR 0012)
  scPriA: string; // student_claim (value-claims store) for stuPriA
  docStagedS1: string; // a 'staged' document — the commit function's input state
  // school 2
  sess2: string;
  lvlS2: string; // Class III
  secS2: string; // Section 3-A
  subjS2: string; // English
  grpS2: string; // English for 3-A
  stuS2: string;
  admS2: string;
  asmS2: string;
  mrkS2: string;
  asmPubS2: string; // English for school 2's 3-A, published
  mrkPubS2: string;
  attS2: string;
  seS2: string;
  vocabS2: string;
  evtS2: string;
  docS2: string;
  conS2: string;
  enrS2: string;
  gdnS2: string;
  sgS2: string;
  icS2: string;
  vtS2: string;
  scS2: string;
};

let client: Client;
let s: Seeded;

// SAFETY GUARD. applySchema() DROPS the auth, storage and public schemas, so
// this suite may only ever see a disposable local Postgres — pointed at the
// hosted project it would destroy production. We check the host pg itself
// resolved (client.host), not a re-parse of the URL: pg honours a `?host=`
// query parameter, so a URL can read "localhost" and still connect elsewhere.
//
// Loopback alone is not enough: the local Supabase stack's Postgres is on
// 127.0.0.1 too ([db].port in supabase/config.toml), and dropping ITS auth and
// storage schemas breaks the stack until it is rebuilt. That port is refused.
const LOCAL_DB_HOSTS = ["localhost", "127.0.0.1"];
const LOCAL_SUPABASE_DB_PORT = 54322;

function assertLocalDatabase(c: Client): void {
  if (!LOCAL_DB_HOSTS.includes(c.host)) {
    throw new Error(
      `REFUSING TO RUN: RLS_TEST_DATABASE_URL points at host "${c.host}". This ` +
        `suite drops the auth, storage and public schemas, so it only runs ` +
        `against a disposable Postgres on localhost or 127.0.0.1.`,
    );
  }
  if (c.port === LOCAL_SUPABASE_DB_PORT) {
    throw new Error(
      `REFUSING TO RUN: RLS_TEST_DATABASE_URL points at port ${c.port}, the local ` +
        `Supabase stack's database. This suite would drop its auth, storage and ` +
        `public schemas. Use a throwaway Postgres on another port instead.`,
    );
  }
}

function one<T extends QueryResultRow>(result: QueryResult<T>): T {
  const row = result.rows[0];
  if (!row) throw new Error("expected a row, got none");
  return row;
}

// Supabase's `storage` schema is platform-owned (storage.objects belongs to
// supabase_storage_admin) and is NOT created by our migrations — so the bucket
// RLS can't ride a `db push`. Shim a faithful-enough storage schema here
// (mirroring AUTH_SHIM) with only what the real policy references — buckets,
// objects(name, bucket_id), and storage.foldername() — then apply the REAL,
// version-controlled policy file verbatim so this suite proves the exact SQL we
// ship to prod isolates schools. `authenticated` gets table grants so the
// POLICY, not a missing grant, is what scopes rows.
const STORAGE_SHIM = `
create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  -- The storage service writes the size and type here once a file is in.
  metadata jsonb,
  created_at timestamptz not null default now()
);

-- Mirrors Supabase's helper: the folder path (every '/'-segment except the final
-- object name). 'schoolid/docid/original.jpg' => {schoolid, docid}.
create or replace function storage.foldername(name text) returns text[]
  language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1];
$$;

alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated;
`;

async function applySchema(): Promise<void> {
  assertLocalDatabase(client);

  // Hermetic: every run starts from an empty database (matches the wiped,
  // clean-slate prod the cutover re-pours onto).
  await client.query("drop schema if exists auth cascade");
  await client.query("drop schema if exists storage cascade");
  await client.query("drop schema if exists public cascade");
  await client.query("create schema public");
  await client.query(AUTH_SHIM);
  // Storage first: since the admission documents (migration 20261005180000)
  // a migration creates a bucket, as it does on hosted.
  await client.query(STORAGE_SHIM);

  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await client.query(readFileSync(join(dir, file), "utf8"));
  }

  // Storage wall: replay the real out-of-band bucket policy verbatim (the
  // same file we apply to prod) onto the shim made above.
  await client.query(
    readFileSync(
      join(process.cwd(), "supabase", "storage", "documents_bucket.sql"),
      "utf8",
    ),
  );
}

// Insert an auth.users row + a staff membership with a given role. The staff
// row is the ONLY membership the new user gets: since F32 retired the
// self-provisioning trigger, an auth.users insert provisions no school and no
// staff row of its own.
async function addStaff(
  userId: string,
  schoolId: string,
  role: string,
  label: string,
): Promise<void> {
  await client.query("insert into auth.users (id, email) values ($1, $2)", [
    userId,
    `${label}@example.test`,
  ]);
  await client.query(
    `insert into staff (id, school_id, user_id, role, full_name, email)
     values (gen_random_uuid(), $1, $2, $3, $4, $5)`,
    [schoolId, userId, role, label, `${label}@example.test`],
  );
}

// A parent's login: an auth.users row and NOTHING else. Deliberately not
// addStaff — a parent is never a staff row (founder ruling 2026-08-01), and the
// absence of that row is what every negative assertion below rests on. The
// guardian link is made separately by stamping user_id onto a guardians row.
async function addParentUser(userId: string, label: string): Promise<void> {
  await client.query("insert into auth.users (id, email) values ($1, $2)", [
    userId,
    `${label}@example.test`,
  ]);
}

/** One row's id from an owner-connection statement that returns `id`. */
async function insId(sql: string, params: unknown[]): Promise<string> {
  return one(await client.query<{ id: string }>(sql, params)).id;
}

// A Class with Sections, in a school's session. The hidden split comes from
// the level (step 3), never from the caller.
async function insClassLevel(
  schoolId: string,
  name: string,
  shortName: string,
  level: number,
): Promise<string> {
  return insId(
    `insert into class_levels (school_id, name, short_name, sort_order, standard_level)
     values ($1, $2, $3, 10 + $4, $4) returning id`,
    [schoolId, name, shortName, level],
  );
}

async function insSection(
  schoolId: string,
  sessionId: string,
  classLevelId: string,
  name: string,
): Promise<string> {
  return insId(
    `insert into sections (school_id, session_id, class_level_id, name, capacity)
     values ($1, $2, $3, $4, 40) returning id`,
    [schoolId, sessionId, classLevelId, name],
  );
}

/** The open whole-section group of one subject in one Section, which Rahat
 * made by itself when the subject was set for the Section's Class (step 4b). */
async function groupOf(sectionId: string, subjectId: string): Promise<string> {
  return insId(
    `select g.id from teaching_groups g
       join teaching_group_sections gs on gs.teaching_group_id = g.id
      where gs.section_id = $1 and g.subject_id = $2
        and g.kind = 'whole_section' and g.closed_on is null`,
    [sectionId, subjectId],
  );
}

/** Admit a child into a Section's Class and place them in it from 1 April
 * 2026, by the function the screens use. Placing them fills in their
 * whole-Section subjects (sync_student_subjects). */
async function admitAndPlace(
  studentId: string,
  sectionId: string,
): Promise<{ admission_id: string; enrollment_id: string }> {
  return one(
    await client.query<{ r: { admission_id: string; enrollment_id: string } }>(
      "select public.admit_student($1, null, '2026-04-01', $2, '1') as r",
      [studentId, sectionId],
    ),
  ).r;
}

// Students are durable and Section-less; a place in a Section is an enrollment.
async function insStudent(schoolId: string, name: string): Promise<string> {
  return one(
    await client.query<{ id: string }>(
      `insert into students (school_id, full_name)
       values ($1, $2) returning id`,
      [schoolId, name],
    ),
  ).id;
}

// A test belongs to a teaching group (#73); this one was held on 1 May 2026.
async function insAssessment(schoolId: string, groupId: string): Promise<string> {
  return insId(
    `insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on)
     values ($1, $2, 'Unit test', 100, '2026-05-01') returning id`,
    [schoolId, groupId],
  );
}

// A mark needs the child's membership of the test's group (#87). Its hidden
// split is the Section's, copied by marks_guard, never the caller's.
async function insMark(
  schoolId: string,
  assessmentId: string,
  studentId: string,
): Promise<string> {
  return insId(
    `insert into marks (school_id, assessment_id, student_id, obtained_marks, status)
     values ($1, $2, $3, 80, 'submitted') returning id`,
    [schoolId, assessmentId, studentId],
  );
}

// Attendance is marked on the Section the child held a place in that day (#87).
async function insAttendance(
  schoolId: string,
  sectionId: string,
  studentId: string,
  day: string,
): Promise<string> {
  return insId(
    `insert into attendance (school_id, section_id, student_id, day, status)
     values ($1, $2, $3, $4, 'present') returning id`,
    [schoolId, sectionId, studentId, day],
  );
}

async function seedAll(): Promise<Seeded> {
  // Construct the school hierarchy by hand. Nothing to switch off first: since
  // the self-provisioning trigger was retired (F32, migration 20260806130000)
  // an auth.users insert provisions nothing, so the hierarchy below is exactly
  // what this function builds and nothing else.
  await client.query(
    `insert into schools (id, slug, name) values ($1, 's1', 'School One'), ($2, 's2', 'School Two')`,
    [S1, S2],
  );

  await addStaff(P1, S1, "principal", "p1");
  await addStaff(TPRI, S1, "teacher", "tpri");
  await addStaff(TSEC, S1, "teacher", "tsec");
  await addStaff(OFF, S1, "office", "off");
  await addStaff(CNS, S1, "counselor", "cns");
  // The admin, a separate account kind (20260922120000). addStaff runs on the
  // owner connection with no signed-in caller, which staff_role_write_guard
  // exempts, exactly as the Rahat team creates a school's first admin.
  await addStaff(ADM, S1, "admin", "adm");

  // ── the shipped role vocabulary NO LONGER CONTAINS 'parent' ────────────────
  // Migration 20260801220000 deletes the global 'parent' role row and installs
  // staff_role_vocab_check, so `addStaff(PAR, ...)` below would now be rejected
  // by the trigger — a parent is never a staff row (founder ruling 2026-08-01).
  // The suite re-adds the row through the OWNER connection (RLS bypassed; the
  // API cannot do this — vocab_admin_write requires school_id is not null) purely
  // so the PAR identity stays representable, and every existing
  // parent-deny-by-default case keeps proving the RLS WALL that sits behind the
  // vocabulary wall. Defense in depth: if the vocab floor were ever widened
  // again, those cases would still catch a parent reading students, marks,
  // attendance, health, guardians or the doubt queue.
  await client.query(
    `insert into vocab (school_id, domain, code, label, sort_order)
     values (null, 'role', 'parent', 'Parent', 5)`,
  );

  await addStaff(PAR, S1, "parent", "par");
  await addStaff(P2, S2, "principal", "p2");

  // The school's structure (steps 3 and 4b), on the owner connection. A
  // school's first session becomes its current one by itself.
  const session = (school: string) =>
    insId(
      `insert into academic_sessions (school_id, name, starts_on, ends_on)
       values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id`,
      [school],
    );
  const english = (school: string) =>
    insId("insert into subjects (school_id, name) values ($1, 'English') returning id", [school]);
  const wholeSection = (school: string, sess: string, level: string, subject: string) =>
    client.query(
      `insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to)
       values ($1, $2, $3, $4, 'whole_section')`,
      [school, sess, level, subject],
    );

  const sess1 = await session(S1);
  const sess2 = await session(S2);
  const lvl3 = await insClassLevel(S1, "Class III", "3", 3);
  const lvl7 = await insClassLevel(S1, "Class VII", "7", 7);
  const lvlS2 = await insClassLevel(S2, "Class III", "3", 3);
  const secPriA = await insSection(S1, sess1, lvl3, "A");
  const secPriB = await insSection(S1, sess1, lvl3, "B");
  const secSec = await insSection(S1, sess1, lvl7, "A");
  const secS2 = await insSection(S2, sess2, lvlS2, "A");
  const subjS1 = await english(S1);
  const subjS2 = await english(S2);
  await wholeSection(S1, sess1, lvl3, subjS1);
  await wholeSection(S1, sess1, lvl7, subjS1);
  await wholeSection(S2, sess2, lvlS2, subjS2);
  const grpPriA = await groupOf(secPriA, subjS1);
  const grpPriB = await groupOf(secPriB, subjS1);
  const grpSec = await groupOf(secSec, subjS1);
  const grpS2 = await groupOf(secS2, subjS2);

  // Who teaches what: TPRI -> English for 3-A, TSEC -> English for 7-A, from
  // the session's first day and still open. That is what each reaches under
  // the access rule (#64). Nobody teaches 3-B: TPRI finds its children and
  // reaches none of their private records.
  const teaches = (uid: string, group: string) =>
    insId(
      `insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from)
       values ($1, (select id from staff where user_id = $2 and school_id = $1), $3, '2026-04-01') returning id`,
      [S1, uid, group],
    );
  const taPri = await teaches(TPRI, grpPriA);
  const taSec = await teaches(TSEC, grpSec);

  const stuPriA = await insStudent(S1, "Pri A");
  const stuPriB = await insStudent(S1, "Pri B");
  const stuSec = await insStudent(S1, "Sec");
  const stuS2 = await insStudent(S2, "S2");

  // Admitted and placed from 1 April 2026; each gets its English membership.
  const placePriA = await admitAndPlace(stuPriA, secPriA);
  const placePriB = await admitAndPlace(stuPriB, secPriB);
  const placeSec = await admitAndPlace(stuSec, secSec);
  const placeS2 = await admitAndPlace(stuS2, secS2);
  const membership = (student: string, group: string) =>
    insId(
      "select id from subject_enrollments where student_id = $1 and teaching_group_id = $2",
      [student, group],
    );
  const sePriA = await membership(stuPriA, grpPriA);
  const seS2 = await membership(stuS2, grpS2);

  const asmPriA = await insAssessment(S1, grpPriA);
  const asmPriB = await insAssessment(S1, grpPriB);
  const asmSec = await insAssessment(S1, grpSec);
  const asmS2 = await insAssessment(S2, grpS2);

  const mrkPriA = await insMark(S1, asmPriA, stuPriA);
  const mrkPriB = await insMark(S1, asmPriB, stuPriB);
  const mrkSec = await insMark(S1, asmSec, stuSec);
  const mrkS2 = await insMark(S2, asmS2, stuS2);

  // A second test in three of the groups, published once its mark is in: a
  // published test's marks never change (marks_published_guard), so the mark
  // comes first. Published on the owner connection, which names no publisher.
  const asmPubPriA = await insAssessment(S1, grpPriA);
  const asmPubSec = await insAssessment(S1, grpSec);
  const asmPubS2 = await insAssessment(S2, grpS2);
  const mrkPubPriA = await insMark(S1, asmPubPriA, stuPriA);
  const mrkPubSec = await insMark(S1, asmPubSec, stuSec);
  const mrkPubS2 = await insMark(S2, asmPubS2, stuS2);
  await client.query("update assessments set published_at = now() where id = any($1::uuid[])", [
    [asmPubPriA, asmPubSec, asmPubS2],
  ]);

  const attPriA = await insAttendance(S1, secPriA, stuPriA, "2026-05-01");
  const attPriB = await insAttendance(S1, secPriB, stuPriB, "2026-05-01");
  const attSec = await insAttendance(S1, secSec, stuSec, "2026-05-01");
  const attS2 = await insAttendance(S2, secS2, stuS2, "2026-05-01");

  const shPriA = one(
    await client.query<{ id: string }>(
      `insert into student_health (school_id, student_id, blood_group, notes)
       values ($1, $2, 'O+', 'none') returning id`,
      [S1, stuPriA],
    ),
  ).id;

  // School-override vocab rows (the global rows are seeded by the
  // migration). Used to prove school-scoped vocab isolates across schools while
  // global vocab is visible to everyone.
  const vocabS1 = one(
    await client.query<{ id: string }>(
      `insert into vocab (school_id, domain, code, label)
       values ($1, 'fee_head', 's1_only', 'S1 only') returning id`,
      [S1],
    ),
  ).id;
  const vocabS2 = one(
    await client.query<{ id: string }>(
      `insert into vocab (school_id, domain, code, label)
       values ($1, 'fee_head', 's2_only', 'S2 only') returning id`,
      [S2],
    ),
  ).id;

  // One pre-existing events row per school (seeded via the owner connection,
  // bypassing RLS) so the cross-school read + append-only tests have a target.
  const evtS1 = one(
    await client.query<{ id: string }>(
      `insert into events (school_id, entity_type, entity_id, action)
       values ($1, 'student', $2, 'student.created') returning id`,
      [S1, stuPriA],
    ),
  ).id;
  const evtS2 = one(
    await client.query<{ id: string }>(
      `insert into events (school_id, entity_type, entity_id, action)
       values ($1, 'student', $2, 'student.created') returning id`,
      [S2, stuS2],
    ),
  ).id;

  // One documents (evidence) row per school for the cross-school + composite-FK
  // tests. content_hash is unique per school, so reuse the same hash across S1/S2.
  const docS1 = one(
    await client.query<{ id: string }>(
      `insert into documents (school_id, storage_path, content_hash)
       values ($1, $2, 'hash-abc') returning id`,
      [S1, `${S1}/doc1/original.pdf`],
    ),
  ).id;
  const docS2 = one(
    await client.query<{ id: string }>(
      `insert into documents (school_id, storage_path, content_hash)
       values ($1, $2, 'hash-abc') returning id`,
      [S2, `${S2}/doc1/original.pdf`],
    ),
  ).id;

  // One consent per school for the role-gate, cross-school, and no-delete tests.
  const conS1 = one(
    await client.query<{ id: string }>(
      `insert into consents (school_id, student_id, purpose)
       values ($1, $2, 'enrollment') returning id`,
      [S1, stuPriA],
    ),
  ).id;
  const conS2 = one(
    await client.query<{ id: string }>(
      `insert into consents (school_id, student_id, purpose)
       values ($1, $2, 'enrollment') returning id`,
      [S2, stuS2],
    ),
  ).id;

  // Golden-record rows: the places made above, one guardian + link, and
  // identity_claims in both schools, for cross-school tests.
  const enrPriA = placePriA.enrollment_id;
  const enrPriB = placePriB.enrollment_id;
  const enrSec = placeSec.enrollment_id;
  const enrS2 = placeS2.enrollment_id;

  const gdn = async (school: string) =>
    one(
      await client.query<{ id: string }>(
        `insert into guardians (school_id, full_name) values ($1, 'Parent') returning id`,
        [school],
      ),
    ).id;
  const gdnS1 = await gdn(S1);
  const gdnS2 = await gdn(S2);

  const sgPriA = one(
    await client.query<{ id: string }>(
      `insert into student_guardians (school_id, student_id, guardian_id, relation)
       values ($1, $2, $3, 'father') returning id`,
      [S1, stuPriA, gdnS1],
    ),
  ).id;
  const sgS2 = one(
    await client.query<{ id: string }>(
      `insert into student_guardians (school_id, student_id, guardian_id, relation)
       values ($1, $2, $3, 'father') returning id`,
      [S2, stuS2, gdnS2],
    ),
  ).id;

  // ── the parent model, slice 1: guardians that carry a real login ────────────
  // These identities are NOT staff rows — that is the whole point. GPAR and
  // GPAR2 exist in auth.users and in guardians, and nowhere else, so they fail
  // is_member() and every staff policy built on it. What they can see comes
  // solely from the three parent SELECT policies (migration 20260805120000).
  //
  // GPAR  — one child (stuPriA) at school 1, via the EXISTING gdnS1 row.
  // GPAR2 — the multi-school case: stuPriB at school 1 (via a NEW guardian row)
  //         and stuS2 at school 2 (via the existing gdnS2). Two guardian rows,
  //         one user_id — which the partial unique index permits and which is
  //         the shape a family with children at two Rahat schools actually has.
  await addParentUser(GPAR, "gpar");
  await addParentUser(GPAR2, "gpar2");
  await addParentUser(GPAR3, "gpar3");
  await addParentUser(GPAR4, "gpar4");

  await client.query("update guardians set user_id = $1 where id = $2", [GPAR, gdnS1]);
  await client.query("update guardians set user_id = $1 where id = $2", [GPAR2, gdnS2]);

  const gdnS1b = one(
    await client.query<{ id: string }>(
      `insert into guardians (school_id, full_name, user_id)
       values ($1, 'Other Parent', $2) returning id`,
      [S1, GPAR2],
    ),
  ).id;
  const sgPriB = one(
    await client.query<{ id: string }>(
      `insert into student_guardians (school_id, student_id, guardian_id, relation)
       values ($1, $2, $3, 'mother') returning id`,
      [S1, stuPriB, gdnS1b],
    ),
  ).id;

  // ── slice 2a: the invited-but-unanswered parent ────────────────────────────
  // GPAR3 holds a login, a guardian row and a link to stuSec — the exact state
  // a parent is in the moment they follow the magic link in an invitation. The
  // confirmation gate's whole claim is that this state reads NOTHING, so the
  // suite needs one identity sitting in it permanently.
  const gdnS1c = one(
    await client.query<{ id: string }>(
      `insert into guardians (school_id, full_name, user_id)
       values ($1, 'Pending Parent', $2) returning id`,
      [S1, GPAR3],
    ),
  ).id;
  const sgSecPending = one(
    await client.query<{ id: string }>(
      `insert into student_guardians (school_id, student_id, guardian_id, relation)
       values ($1, $2, $3, 'father') returning id`,
      [S1, stuSec, gdnS1c],
    ),
  ).id;

  // GPAR and GPAR2 are families who have already answered yes — the state every
  // slice-1 case was written against, and the state the confirmation gate has
  // to leave exactly as it was. Stamped here rather than through
  // parent_confirm_child() because seeding is not the thing under test; the
  // owner connection carries no JWT, which is the authorship trigger's stated
  // seeding exemption. sgSecPending is deliberately left unstamped.
  await client.query(
    `update student_guardians sg
        set confirmed_at = now(), confirmed_by = g.user_id
       from guardians g
      where g.id = sg.guardian_id and g.school_id = sg.school_id
        and g.user_id is not null
        and sg.id = any($1::uuid[])`,
    [[sgPriA, sgPriB, sgS2]],
  );

  const ic = async (school: string, student: string, value: string) =>
    one(
      await client.query<{ id: string }>(
        `insert into identity_claims (school_id, student_id, claim_type, value)
         values ($1, $2, 'admission_no', $3) returning id`,
        [school, student, value],
      ),
    ).id;
  const icPriA = await ic(S1, stuPriA, "ADM-1");
  const icSec = await ic(S1, stuSec, "ADM-2");
  const icS2 = await ic(S2, stuS2, "ADM-1"); // same value, different school: allowed

  // One routed doubt per school (verification_tasks, ADR 0012) for the
  // cross-school, role-gate, and no-delete tests.
  const vt = async (school: string, doc: string, student: string | null) =>
    one(
      await client.query<{ id: string }>(
        `insert into verification_tasks (school_id, document_id, student_id, field, reason)
         values ($1, $2, $3, 'full_name', 'ungrounded_field') returning id`,
        [school, doc, student],
      ),
    ).id;
  const vtS1 = await vt(S1, docS1, stuPriA);
  const vtS2 = await vt(S2, docS2, null);

  // Value-claims (sticky notes) — one per school for isolation/role tests.
  const sc = async (school: string, student: string) =>
    one(
      await client.query<{ id: string }>(
        `insert into student_claims (school_id, student_id, field, value, source)
         values ($1, $2, 'father_name', 'Seed Value', 'document') returning id`,
        [school, student],
      ),
    ).id;
  const scPriA = await sc(S1, stuPriA);
  const scS2 = await sc(S2, stuS2);

  // A document sitting at 'staged' — the state the commit function consumes.
  const docStagedS1 = one(
    await client.query<{ id: string }>(
      `insert into documents (school_id, storage_path, content_hash, doc_type, extraction_status)
       values ($1, $2, 'hash-staged', 'id_card_form', 'staged') returning id`,
      [S1, `${S1}/doc-staged/original.jpg`],
    ),
  ).id;

  return {
    sess1, lvl3, lvl7, secPriA, secPriB, secSec, subjS1, grpPriA, grpPriB, grpSec,
    taPri, taSec, stuPriA, stuPriB, stuSec,
    admPriA: placePriA.admission_id, admPriB: placePriB.admission_id, admSec: placeSec.admission_id,
    asmPriA, asmPriB, asmSec, mrkPriA, mrkPriB, mrkSec,
    asmPubPriA, asmPubSec, mrkPubPriA, mrkPubSec,
    attPriA, attPriB, attSec, sePriA, shPriA, vocabS1, evtS1, docS1, conS1,
    enrPriA, enrPriB, enrSec, gdnS1, gdnS1b, gdnS1c, sgPriA, sgPriB, sgSecPending,
    icPriA, icSec, vtS1, scPriA, docStagedS1,
    sess2, lvlS2, secS2, subjS2, grpS2, stuS2, admS2: placeS2.admission_id,
    asmS2, mrkS2, asmPubS2, mrkPubS2, attS2, seS2, vocabS2, evtS2, docS2, conS2,
    enrS2, gdnS2, sgS2, icS2, vtS2, scS2,
  };
}

// Run `fn` as a signed-in user: drop to the `authenticated` role and set the
// JWT claims RLS reads, exactly as PostgREST does per request. Wrapped in a
// transaction that always rolls back, so no test mutation leaks into the next.
async function asUser<T>(
  userId: string,
  fn: (c: Client) => Promise<T>,
): Promise<T> {
  await client.query("begin");
  try {
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    return await fn(client);
  } finally {
    await client.query("rollback");
  }
}

async function visibleIds(userId: string, table: string): Promise<string[]> {
  const res = await asUser(userId, (c) =>
    c.query<{ id: string }>(`select id from ${table}`),
  );
  return res.rows.map((r) => r.id);
}

type PgError = { message: string; code?: string; hint?: string };

// One transaction that always rolls back, starting on the owner connection.
// `as(uid)` signs a person in inside it and `as(null)` returns to the owner,
// so one case can seed, act as someone, and inspect what that left behind.
async function inTx<T>(
  fn: (as: (uid: string | null) => Promise<void>) => Promise<T>,
): Promise<T> {
  await client.query("begin");
  try {
    return await fn(async (uid) => {
      if (uid === null) {
        await client.query("reset role");
        await client.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: uid, role: "authenticated" }),
        ]);
      }
    });
  } finally {
    await client.query("rollback");
  }
}

/** Inside inTx: run one statement under a savepoint and hand back its error,
 * or null when it succeeded. A refusal then leaves the transaction usable. */
async function attempt(sql: string, params: unknown[] = []): Promise<PgError | null> {
  await client.query("savepoint attempt");
  try {
    await client.query(sql, params);
    await client.query("release savepoint attempt");
    return null;
  } catch (e) {
    await client.query("rollback to savepoint attempt");
    return e as PgError;
  }
}

/** On the owner connection (inside inTx, before signing in): give one person
 * a permission code for the whole school of S1, from the session's start (#64). */
async function giveAbility(uid: string, code: string): Promise<void> {
  await client.query(
    `insert into staff_abilities (school_id, staff_id, code, given, scope, valid_from)
     values ($1, (select id from staff where user_id = $2 and school_id = $1), $3, true, 'school', '2026-04-01')`,
    [S1, uid, code],
  );
}

/** Inside inTx: sign in as the office, given "put children into Sections"
 * for the whole school. Admitting a child and their first place are the
 * office's own (pupils.admit); every other place and every move needs
 * pupils.place (Section allotment, or an ability), so the cases that place
 * and move children act as this person (#64). */
async function asPlacer(as: (uid: string | null) => Promise<void>): Promise<void> {
  await as(null);
  await client.query(
    `insert into staff_abilities (school_id, staff_id, code, given, scope, valid_from)
     select $1, st.id, 'pupils.place', true, 'school', '2026-04-01' from staff st
      where st.user_id = $2 and st.school_id = $1
        and not exists (select 1 from staff_abilities a where a.staff_id = st.id and a.code = 'pupils.place' and a.given)`,
    [S1, OFF],
  );
  await as(OFF);
}

/** Inside inTx: the HINT a refusal carries (the code a screen puts into
 * words), "no error" when the statement succeeded, or "no hint". */
async function hintFrom(sql: string, params: unknown[] = []): Promise<string> {
  const err = await attempt(sql, params);
  return err === null ? "no error" : (err.hint ?? "no hint");
}

rlsDescribe("RLS — school-as-tenant isolation, roles and the access rule", () => {
  beforeAll(async () => {
    client = new Client({ connectionString: DB_URL });
    assertLocalDatabase(client); // before connect(): a remote host is never contacted
    await client.connect();
    await applySchema();
    s = await seedAll();
  }, 30000);

  afterAll(async () => {
    await client?.end();
  });

  // ── Storage wall: the documents bucket ───────────────────────────────────────
  // The private `documents` bucket held the paperwork pipeline's scans. Since
  // the pipeline was parked (#210) it has no policy at all, so nobody signed in
  // reads or writes a file in it. Proves supabase/storage/documents_bucket.sql
  // (replayed verbatim in applySchema).
  describe("storage — cross-school blob isolation", () => {
    const objS1 = `${S1}/11111111-1111-1111-1111-111111111111/original.jpg`;
    const objS2 = `${S2}/22222222-2222-2222-2222-222222222222/original.jpg`;

    beforeAll(async () => {
      // Seed one object per school directly (the connection role bypasses RLS),
      // so the read tests below exercise the POLICY, not the seeding path.
      await client.query(
        `insert into storage.objects (bucket_id, name) values ('documents', $1), ('documents', $2)`,
        [objS1, objS2],
      );
    });

    it("nobody signed in sees a blob, in their own school or another: the bucket is parked (#210)", async () => {
      const seen = async (uid: string) =>
        (
          await asUser(uid, (c) =>
            c.query<{ name: string }>(
              `select name from storage.objects where bucket_id = 'documents'`,
            ),
          )
        ).rows.map((r) => r.name);

      expect(await seen(P1)).toEqual([]);
      expect(await seen(P2)).toEqual([]);
    });

    it("a member cannot write a blob into another school's folder", async () => {
      await expect(
        asUser(P1, (c) =>
          c.query(
            `insert into storage.objects (bucket_id, name) values ('documents', $1)`,
            [`${S2}/33333333-3333-3333-3333-333333333333/original.jpg`],
          ),
        ),
      ).rejects.toThrow();
    });

    it("nobody signed in writes a blob, not even into their own school's folder (#210)", async () => {
      await expect(
        asUser(P1, (c) =>
          c.query(
            `insert into storage.objects (bucket_id, name) values ('documents', $1) returning id`,
            [`${S1}/44444444-4444-4444-4444-444444444444/original.jpg`],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
    });

    it("blobs are immutable — update and delete are denied (no such policy)", async () => {
      const upd = await asUser(P1, (c) =>
        c.query(`update storage.objects set name = name || '.x' where name = $1`, [objS1]),
      );
      expect(upd.rowCount).toBe(0);
      const del = await asUser(P1, (c) =>
        c.query(`delete from storage.objects where name = $1`, [objS1]),
      );
      expect(del.rowCount).toBe(0);
    });
  });

  // ── Cross-school isolation (the renamed cross-tenant wall) ──────────────────
  // Every table that holds a child or a record, the step-5a ones included
  // (class_roster is a view over places, keyed by the child's id).
  for (const table of [
    "students",
    "student_admissions",
    "enrollments",
    "subject_enrollments",
    "assessments",
    "marks",
    "attendance",
    "class_roster",
  ] as const) {
    it(`school 1 principal sees school 1 ${table} but never school 2's, and the reverse`, async () => {
      const s1key = {
        students: s.stuPriA,
        student_admissions: s.admPriA,
        enrollments: s.enrPriA,
        subject_enrollments: s.sePriA,
        // The principal sees a test and its marks once the teacher publishes
        // it (#64); the unpublished ones are the teacher's own.
        assessments: s.asmPubPriA,
        marks: s.mrkPubPriA,
        attendance: s.attPriA,
        class_roster: s.stuPriA,
      }[table];
      const s2key = {
        students: s.stuS2,
        student_admissions: s.admS2,
        enrollments: s.enrS2,
        subject_enrollments: s.seS2,
        assessments: s.asmPubS2,
        marks: s.mrkPubS2,
        attendance: s.attS2,
        class_roster: s.stuS2,
      }[table];
      const ids = await visibleIds(P1, table);
      expect(ids).toContain(s1key);
      expect(ids).not.toContain(s2key);
      const ids2 = await visibleIds(P2, table);
      expect(ids2).toContain(s2key);
      expect(ids2).not.toContain(s1key);
    });
  }

  it("school 2 principal cannot see school 1's students", async () => {
    const ids = await visibleIds(P2, "students");
    expect(ids).toContain(s.stuS2);
    expect(ids).not.toContain(s.stuPriA);
    expect(ids).not.toContain(s.stuSec);
  });

  it("a school 1 user cannot insert a test into school 2 (WITH CHECK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into assessments (school_id, teaching_group_id, name, max_marks)
           values ($1, $2, 'Smuggled', 10)`,
          [S2, s.grpS2],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("school 1 principal cannot update school 2's test, and nobody signed in deletes a child", async () => {
    const upd = await asUser(P1, (c) =>
      c.query("update assessments set name = 'hijacked' where id = $1", [s.asmS2]),
    );
    expect(upd.rowCount).toBe(0);
    // Since step 5a there is no delete grant on students at all (#146).
    await expect(
      asUser(P1, (c) => c.query("delete from students where id = $1", [s.stuS2])),
    ).rejects.toThrow(/permission denied for table students/i);
  });

  // ── Composite-FK tenancy guard, re-keyed to school_id ───────────────────────
  // RLS lets a member write rows stamped with their OWN school_id; the composite
  // FKs additionally block stamping a child onto another school's parent. The
  // child↔Section guard lives on enrollments (see the golden-record section:
  // "cannot place a child in another school's Section").
  it("cannot attach a mark to another school's student", async () => {
    // marks_guard reaches it first for the group's teacher: the child is in
    // none of this school's groups (#87); the student-side composite key is
    // the belt behind it.
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into marks (school_id, assessment_id, student_id, obtained_marks, status)
           values ($1, $2, $3, 50, 'submitted')`,
          [S1, s.asmPriA, s.stuS2],
        ),
      ),
    ).rejects.toMatchObject({ hint: "mark_needs_membership" });
    await inTx(async () => {
      // On the owner connection no guard stands aside or in front: the key refuses.
      const err = await attempt("alter table marks disable trigger marks_guard");
      expect(err).toBeNull();
      const fk = await attempt(
        `insert into marks (school_id, assessment_id, student_id, obtained_marks, status)
         values ($1, $2, $3, 50, 'submitted')`,
        [S1, s.asmPriA, s.stuS2],
      );
      expect(fk?.message).toMatch(/marks_student_id_school_id_fkey/);
    });
  });

  // ── Every member of staff finds every child (ADR 0011) ──────────────────────
  it("a teacher sees the children of a Section she does NOT teach", async () => {
    const ids = await visibleIds(TPRI, "students");
    expect(ids).toContain(s.stuPriA); // the Section she teaches (3-A)
    expect(ids).toContain(s.stuPriB); // another Section of Class III (3-B)
  });

  it("a Class III teacher sees a Class VII child too (school-wide identity reads, ADR 0011)", async () => {
    // Deliberately inverted 2026-07-04: student IDENTITY reads are school-wide
    // (any staff member can look at any register); what stays scoped is marks,
    // attendance, health, and WRITES — pinned by the tests below.
    const ids = await visibleIds(TPRI, "students");
    expect(ids).toContain(s.stuSec);
  });

  it("a teacher sees the marks of the groups she teaches, no other group's; attendance is the whole school's", async () => {
    // Marks follow the teaching group, published or not (#64): TPRI teaches
    // English for 3-A. 3-B's test (nobody teaches it, and it is unpublished)
    // and 7-A's tests are not hers, published or not.
    const marks = await visibleIds(TPRI, "marks");
    expect(marks).toEqual(expect.arrayContaining([s.mrkPriA, s.mrkPubPriA]));
    expect(marks).not.toContain(s.mrkPriB);
    expect(marks).not.toContain(s.mrkSec);
    expect(marks).not.toContain(s.mrkPubSec);
    // Attendance is not private (the owner, 1 October 2026; 20261001150000):
    // any teacher takes any Section's, so every teacher reads every Section's.
    const att = await visibleIds(TPRI, "attendance");
    expect(att).toEqual(expect.arrayContaining([s.attPriA, s.attPriB, s.attSec]));
    expect(att).not.toContain(s.attS2);
  });

  it("a Class VII teacher sees Class III children too (school-wide identity reads, ADR 0011)", async () => {
    const ids = await visibleIds(TSEC, "students");
    expect(ids).toContain(s.stuSec);
    expect(ids).toContain(s.stuPriA);
    expect(ids).toContain(s.stuPriB);
  });

  it("only whoever admits children (the office) corrects a child's record; a teacher, the principal and the admin do not (#64)", async () => {
    for (const child of [s.stuPriB, s.stuSec]) {
      const ok = await asUser(OFF, (c) => c.query("update students set full_name = 'edited' where id = $1", [child]));
      expect(ok.rowCount).toBe(1);
    }
    for (const uid of [TPRI, P1, ADM, CNS]) {
      const blocked = await asUser(uid, (c) =>
        c.query("update students set full_name = 'edited' where id = $1", [s.stuPriB]),
      );
      expect(blocked.rowCount, uid).toBe(0);
    }
  });

  it("a child's date of birth and parents' names are read by no one signed in from the child's row, only through child_record (#64)", async () => {
    for (const uid of [P1, OFF, ADM, TPRI, GPAR]) {
      await expect(
        asUser(uid, (c) => c.query("select date_of_birth from students where id = $1", [s.stuPriA])),
        uid,
      ).rejects.toThrow(/permission denied/i);
      await expect(
        asUser(uid, (c) => c.query("select father_name, mother_name from students where id = $1", [s.stuPriA])),
        uid,
      ).rejects.toThrow(/permission denied/i);
    }
    // The rest of the row stays every member of staff's: finding a child.
    const found = await asUser(TSEC, (c) =>
      c.query<{ full_name: string }>("select full_name, admission_no from students where id = $1", [s.stuPriA]),
    );
    expect(found.rowCount).toBe(1);
  });

  // ── Roles: the principal and the office see every child in the school ───────
  it("the principal sees every child in the school", async () => {
    const ids = await visibleIds(P1, "students");
    expect(ids).toEqual(expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]));
    expect(ids).not.toContain(s.stuS2);
  });

  it("office sees every child and every published mark, and no test's marks before it is published", async () => {
    expect(await visibleIds(OFF, "students")).toEqual(
      expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]),
    );
    const marks = await visibleIds(OFF, "marks");
    expect(marks).toEqual(expect.arrayContaining([s.mrkPubPriA, s.mrkPubSec]));
    expect(marks).not.toContain(s.mrkSec);
    expect(marks).not.toContain(s.mrkPriA);
    expect(marks).not.toContain(s.mrkPubS2);
  });

  // ── student_health (#64): the children in a person's care, or every child
  // for the principal, counsellor and medical kinds; never the office ──────
  it("counselor and principal can read student_health", async () => {
    expect(await visibleIds(CNS, "student_health")).toContain(s.shPriA);
    expect(await visibleIds(P1, "student_health")).toContain(s.shPriA);
  });

  it("a child's subject teacher reads their health; another teacher and the office do not", async () => {
    // stuPriA is in English for 3-A, which TPRI teaches; TSEC teaches 7-A.
    expect(await visibleIds(TPRI, "student_health")).toContain(s.shPriA);
    expect(await visibleIds(TSEC, "student_health")).not.toContain(s.shPriA);
    expect(await visibleIds(OFF, "student_health")).not.toContain(s.shPriA);
  });

  it("a teacher cannot insert into student_health", async () => {
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into student_health (school_id, student_id, blood_group)
           values ($1, $2, 'A+')`,
          [S1, s.stuPriB],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a counselor can insert into student_health", async () => {
    const res = await asUser(CNS, (c) =>
      c.query(
        `insert into student_health (school_id, student_id, blood_group)
         values ($1, $2, 'B+')`,
        [S1, s.stuPriB],
      ),
    );
    expect(res.rowCount).toBe(1);
  });

  // ── Parent: deny-by-default (own-children reads land in parent program
  // Phase 2 with the guardian-link design — until that ships, this test STAYS
  // VALID and green-by-denial; Phase 2 deliberately rewrites it into
  // own-children-only positive + cross-child negative assertions. ADR 0012
  // notes the seam; do not remove early.) ─────────────────────────────────────
  it("a parent sees no students, marks, attendance, or health in M1", async () => {
    expect(await visibleIds(PAR, "students")).toHaveLength(0);
    expect(await visibleIds(PAR, "marks")).toHaveLength(0);
    expect(await visibleIds(PAR, "attendance")).toHaveLength(0);
    expect(await visibleIds(PAR, "student_health")).toHaveLength(0);
  });

  // ── New tenant tables: schools / staff / vocab / teaching assignments ───────
  it("a member sees only their own school row", async () => {
    expect(await visibleIds(P1, "schools")).toEqual([S1]);
    expect(await visibleIds(P2, "schools")).toEqual([S2]);
  });

  it("staff and teaching assignments are visible within a school, not across", async () => {
    const p1Staff = await asUser(P1, (c) =>
      c.query<{ user_id: string }>("select user_id from staff"),
    );
    const ids = p1Staff.rows.map((r) => r.user_id);
    expect(ids).toEqual(expect.arrayContaining([P1, TPRI, OFF, CNS]));
    expect(ids).not.toContain(P2);

    const tas = await asUser(P1, (c) =>
      c.query<{ id: string }>("select id from teaching_assignments"),
    );
    expect(tas.rows.map((r) => r.id)).toEqual(
      expect.arrayContaining([s.taPri, s.taSec]),
    );
    const p2 = await visibleIds(P2, "teaching_assignments");
    expect(p2).not.toContain(s.taPri);
    expect(p2).not.toContain(s.taSec);
  });

  // Step 5a drops the one-subject "classes" and the class_assignments that
  // decided what a teacher reached; nothing may still read or write them.
  it("the old classes and class_assignments tables are gone", async () => {
    for (const sql of ["select 1 from classes", "select 1 from class_assignments"]) {
      await client.query("begin");
      try {
        await expect(client.query(sql), sql).rejects.toThrow(/does not exist/i);
      } finally {
        await client.query("rollback");
      }
    }
  });

  it("global vocab is visible to all; school-override vocab isolates per school", async () => {
    const p1Vocab = await visibleIds(P1, "vocab");
    expect(p1Vocab).toContain(s.vocabS1);
    expect(p1Vocab).not.toContain(s.vocabS2);
    const p2Vocab = await visibleIds(P2, "vocab");
    expect(p2Vocab).toContain(s.vocabS2);
    expect(p2Vocab).not.toContain(s.vocabS1);
    // both see the global (school_id null) role rows seeded by the migration.
    const p1Roles = await asUser(P1, (c) =>
      c.query<{ count: number }>(
        "select count(*)::int as count from vocab where school_id is null and domain = 'role'",
      ),
    );
    const p2Roles = await asUser(P2, (c) =>
      c.query<{ count: number }>(
        "select count(*)::int as count from vocab where school_id is null and domain = 'role'",
      ),
    );
    expect(one(p1Roles).count).toBeGreaterThan(0);
    expect(one(p1Roles).count).toBe(one(p2Roles).count);
  });

  // ── staff.role is vocab-constrained (F1): no out-of-vocabulary membership ────
  // staff.role shipped as plain text, so a principal holding staff_admin_write
  // could mint any membership kind she liked — and every role-gated policy in the
  // schema reads that column. staff_role_vocab_check (20260801220000) validates
  // it against the GLOBAL role vocabulary, which the API cannot write, so
  // widening the role set is a migration rather than a data insert.
  // Since step 4a (20260929120000) a signed-in caller gives a KIND and the role
  // word is derived from it, so an invented role can only arrive on the owner
  // connection (the seed, the Rahat team), where the vocabulary check still
  // refuses it: the derive trigger finds no kind for it and leaves it alone.
  it("a staff row with an out-of-vocabulary role is rejected on INSERT", async () => {
    await client.query("begin");
    try {
      await expect(
        client.query(
          `insert into staff (school_id, role, full_name) values ($1, 'gardener', 'Invented Role')`,
          [S1],
        ),
      ).rejects.toThrow(/not in the global role vocabulary/i);
    } finally {
      await client.query("rollback");
    }
  });

  it("an existing staff row cannot be UPDATED to an out-of-vocabulary role", async () => {
    // The insert leg alone would leave the obvious back door open: create a
    // legitimate 'teacher', then rename the role afterwards.
    await expect(
      (async () => {
        await client.query("begin");
        try {
          await client.query("update staff set kind_id = null, role = 'gardener' where user_id = $1", [TPRI]);
        } finally {
          await client.query("rollback");
        }
      })(),
    ).rejects.toThrow(/not in the global role vocabulary/i);
  });

  // ── The admin account (step 2 of the school rebuild, 20260922120000) ───────
  // The admin is its own account kind: the school's control centre in Rahat
  // (docs/school-architecture.md, part 10), never a power added to another
  // account. It passes every role list has_role() checks, except children's
  // health information; and only an admin gives, changes or removes an account
  // kind, which staff_role_write_guard enforces whatever the policies admit.
  describe("the admin account", () => {
    const GUARD = /only an admin may/i;
    const LAST = /last admin cannot be removed/i;
    // Since step 4a a person's kind of account is their kind_id; the role word
    // follows it. These are S1's built-in kinds.
    const kind = {} as Record<"admin" | "principal" | "teacher" | "office", string>;
    beforeAll(async () => {
      for (const key of ["admin", "principal", "teacher", "office"] as const) {
        kind[key] = one(
          await client.query<{ id: string }>(
            "select id from staff_kinds where school_id = $1 and built_in_key = $2",
            [S1, key],
          ),
        ).id;
      }
    });

    /** Expect one statement, as `userId`, to be refused with `pattern`. Each
     * refusal gets its own transaction: an error aborts the one it is in. */
    async function refused(userId: string, sql: string, params: unknown[], pattern: RegExp) {
      await expect(asUser(userId, (c) => c.query(sql, params))).rejects.toThrow(pattern);
    }

    it("is one of the six role words in the global vocabulary (five built-in kinds, and custom)", async () => {
      const res = await asUser(P1, (c) =>
        c.query<{ code: string }>(
          "select code from vocab where school_id is null and domain = 'role' and code <> 'parent' order by code",
        ),
      );
      expect(res.rows.map((r) => r.code)).toEqual(["admin", "counselor", "custom", "office", "principal", "teacher"]);
    });

    it("passes every role list; is_admin and is_school_staff tell who is who", async () => {
      const adm = one(
        await asUser(ADM, (c) =>
          c.query<Record<string, boolean>>(
            `select has_role($1, array['principal', 'office']) as priv,
                    has_role($1, array['counselor']) as cns,
                    is_admin($1) as admin, is_school_staff($1) as staff,
                    is_admin($2) as admin_s2, has_role($2, array['principal']) as priv_s2`,
            [S1, S2],
          ),
        ),
      );
      expect(adm).toEqual({ priv: true, cns: true, admin: true, staff: true, admin_s2: false, priv_s2: false });

      const who = async (uid: string) =>
        one(
          await asUser(uid, (c) =>
            c.query<{ admin: boolean; staff: boolean }>(
              "select is_admin($1) as admin, is_school_staff($1) as staff",
              [S1],
            ),
          ),
        );
      expect(await who(P1)).toEqual({ admin: false, staff: true });
      expect(await who(TPRI)).toEqual({ admin: false, staff: true });
      expect(await who(OFF)).toEqual({ admin: false, staff: true });
      // The canary: a staff row with a role outside Rahat's five is not staff.
      expect(await who(PAR)).toEqual({ admin: false, staff: false });
      expect(await who(P2)).toEqual({ admin: false, staff: false });
      expect(await who(GPAR)).toEqual({ admin: false, staff: false });
    });

    it("sees the whole school's children, published marks and attendance", async () => {
      expect(await visibleIds(ADM, "students")).toEqual(
        expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]),
      );
      // Every published test; an unpublished one is still its teacher's own.
      const marks = await visibleIds(ADM, "marks");
      expect(marks).toEqual(expect.arrayContaining([s.mrkPubPriA, s.mrkPubSec]));
      expect(marks).not.toContain(s.mrkPriA);
      expect(marks).not.toContain(s.mrkPubS2);
      expect(await visibleIds(ADM, "assessments")).toEqual(expect.arrayContaining([s.asmPubPriA, s.asmPubSec]));
      expect(await visibleIds(ADM, "attendance")).toEqual(expect.arrayContaining([s.attPriA, s.attSec]));
      expect(await visibleIds(ADM, "students")).not.toContain(s.stuS2);
    });

    it("reads every child's health information and records none (the owner, 3 October 2026)", async () => {
      expect(await visibleIds(ADM, "student_health")).toContain(s.shPriA);
      await refused(
        ADM,
        "insert into student_health (school_id, student_id, blood_group) values ($1, $2, 'O+')",
        [S1, s.stuSec],
        /row-level security/i,
      );
      const upd = await asUser(ADM, (c) =>
        c.query("update student_health set notes = 'changed' where id = $1", [s.shPriA]),
      );
      expect(upd.rowCount).toBe(0);
      // The principal and the counsellor keep it, as before.
      expect(await visibleIds(P1, "student_health")).toContain(s.shPriA);
      expect(await visibleIds(CNS, "student_health")).toContain(s.shPriA);
    });

    it("principal and office can no longer add staff or change an account kind", async () => {
      for (const uid of [P1, OFF]) {
        await refused(
          uid,
          "insert into staff (school_id, role, full_name) values ($1, 'teacher', 'New Teacher')",
          [S1],
          GUARD,
        );
        await refused(uid, "update staff set role = 'office' where user_id = $1", [TPRI], GUARD);
      }
      // Self-promotion, the hole this closes: office to principal, and anyone to admin.
      await refused(OFF, "update staff set role = 'principal' where user_id = $1", [OFF], GUARD);
      await refused(P1, "update staff set role = 'admin' where user_id = $1", [P1], GUARD);
      await refused(OFF, "update staff set role = 'admin' where user_id = $1", [OFF], GUARD);
      await refused(
        P1,
        "insert into staff (school_id, role, full_name) values ($1, 'admin', 'Second Admin')",
        [S1],
        GUARD,
      );
    });

    it("principal and office cannot remove staff; the rows are simply out of reach", async () => {
      for (const uid of [P1, OFF]) {
        const res = await asUser(uid, (c) => c.query("delete from staff where user_id = $1", [TPRI]));
        expect(res.rowCount, uid).toBe(0);
      }
      const still = await client.query("select 1 from staff where user_id = $1", [TPRI]);
      expect(still.rowCount).toBe(1);
    });

    // Since 3 October 2026 a person changes their own name and phone (#225),
    // so a teacher reaches their own row; the guard still refuses the role.
    it("a teacher still cannot change their own account kind, or any other staff row", async () => {
      await refused(TPRI, "update staff set role = 'admin' where user_id = $1", [TPRI], GUARD);
      const theirs = await asUser(TPRI, (c) =>
        c.query("update staff set full_name = 'Renamed' where user_id = $1", [TSEC]),
      );
      expect(theirs.rowCount).toBe(0);
    });

    it("principal and office cannot edit an admin's account, or re-point a row at another login", async () => {
      await refused(P1, "update staff set full_name = 'Renamed' where user_id = $1", [ADM], GUARD);
      await refused(OFF, "update staff set email = 'x@example.test' where user_id = $1", [ADM], GUARD);
      await refused(P1, "update staff set user_id = null where user_id = $1", [TPRI], GUARD);
      await refused(P1, "update staff set user_id = $2 where user_id = $1", [TPRI, GPAR4], GUARD);
    });

    it("principal and office still edit a colleague's name and their own onboarding stamp", async () => {
      const renamed = await asUser(P1, (c) =>
        c.query("update staff set full_name = 'Tarun T' where user_id = $1", [TPRI]),
      );
      expect(renamed.rowCount).toBe(1);
      for (const uid of [P1, OFF]) {
        const stamped = await asUser(uid, (c) =>
          c.query("update staff set onboarded_at = now() where user_id = $1", [uid]),
        );
        expect(stamped.rowCount, uid).toBe(1);
      }
    });

    it("an admin adds, changes and removes staff, and can make another admin", async () => {
      await asUser(ADM, async (c) => {
        const added = await c.query<{ id: string; role: string }>(
          "insert into staff (school_id, role, kind_id, full_name) values ($1, 'teacher', $2, 'New Teacher') returning id, role",
          [S1, kind.teacher],
        );
        const id = one(added).id;
        expect(one(added).role).toBe("teacher");
        const asOffice = await c.query<{ role: string }>("update staff set kind_id = $2 where id = $1 returning role", [id, kind.office]);
        expect(one(asOffice).role).toBe("office");
        const asAdmin = await c.query<{ role: string }>("update staff set kind_id = $2 where id = $1 returning role", [id, kind.admin]);
        expect(one(asAdmin).role).toBe("admin");
        expect((await c.query("delete from staff where id = $1", [id])).rowCount).toBe(1);
        expect(
          (await c.query("update staff set kind_id = $2 where user_id = $1", [TPRI, kind.admin])).rowCount,
        ).toBe(1);
        // Writing the role word alone changes nothing: it follows the kind.
        const unchanged = await c.query<{ role: string }>("update staff set role = 'office' where user_id = $1 returning role", [TPRI]);
        expect(one(unchanged).role).toBe("admin");
      });
    });

    it("an admin cannot touch another school's staff", async () => {
      const res = await asUser(ADM, (c) =>
        c.query("update staff set full_name = 'Renamed' where user_id = $1", [P2]),
      );
      expect(res.rowCount).toBe(0);
      await refused(
        ADM,
        "insert into staff (school_id, role, full_name) values ($1, 'teacher', 'Elsewhere')",
        [S2],
        GUARD,
      );
    });

    it("a school's last admin cannot be removed, whichever way it is tried", async () => {
      await refused(ADM, "delete from staff where user_id = $1", [ADM], LAST);
      await refused(ADM, "update staff set kind_id = $2 where user_id = $1", [ADM, kind.principal], LAST);
      await refused(ADM, "update staff set user_id = null where user_id = $1", [ADM], LAST);
      // Moving the row to a school where the caller is not an admin is refused first.
      await refused(ADM, "update staff set school_id = $2 where user_id = $1", [ADM, S2], GUARD);
    });

    it("moving your own row away is a removal too, and a principal cannot move anyone", async () => {
      // ADM is admin of S1 and, for this test only, of S2 as well. Moving the
      // S1 row to S2 passes the permission check but would leave S1 with no
      // admin; the guard runs before the unique (school_id, user_id) check.
      await client.query("begin");
      try {
        await client.query(
          "insert into staff (school_id, user_id, role, full_name) values ($1, $2, 'admin', 'ADM in S2')",
          [S2, ADM],
        );
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: ADM, role: "authenticated" }),
        ]);
        // Since step 4a a row's kind must belong to its school, so a bare move
        // is refused for that reason first; moved with S2's admin kind, it is
        // the removal of S1's last admin, as before.
        await expect(
          client.query("update staff set school_id = $2 where user_id = $1 and school_id = $3", [ADM, S2, S1]),
        ).rejects.toThrow(/belongs to another school/i);
        await client.query("rollback");
        await client.query("begin");
        await client.query(
          "insert into staff (school_id, user_id, role, full_name) values ($1, $2, 'admin', 'ADM in S2')",
          [S2, ADM],
        );
        const s2Admin = one(
          await client.query<{ id: string }>(
            "select id from staff_kinds where school_id = $1 and built_in_key = 'admin'",
            [S2],
          ),
        ).id;
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: ADM, role: "authenticated" }),
        ]);
        await expect(
          client.query(
            "update staff set school_id = $2, kind_id = $4 where user_id = $1 and school_id = $3",
            [ADM, S2, S1, s2Admin],
          ),
        ).rejects.toThrow(LAST);
      } finally {
        await client.query("rollback");
      }
      // A principal of both schools moving a teacher between them is changing
      // that teacher's school, which only an admin may do.
      await client.query("begin");
      try {
        await client.query(
          "insert into staff (school_id, user_id, role, full_name) values ($1, $2, 'principal', 'P1 in S2')",
          [S2, P1],
        );
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: P1, role: "authenticated" }),
        ]);
        await expect(
          client.query("update staff set school_id = $2 where user_id = $1", [TPRI, S2]),
        ).rejects.toThrow(GUARD);
      } finally {
        await client.query("rollback");
      }
    });

    it("with two admins, either may leave; the one who stays is then the last", async () => {
      // The counsellor is the second admin: a teacher's teaching assignments
      // keep their row from being deleted (on delete restrict, step 4b).
      await asUser(ADM, async (c) => {
        await c.query("update staff set kind_id = $2 where user_id = $1", [CNS, kind.admin]);
        expect((await c.query("delete from staff where user_id = $1", [CNS])).rowCount).toBe(1);
      });
      await asUser(ADM, async (c) => {
        await c.query("update staff set kind_id = $2 where user_id = $1", [CNS, kind.admin]);
        expect((await c.query("delete from staff where user_id = $1", [ADM])).rowCount).toBe(1);
      });
      // An admin row with no login does not count: it cannot sign in.
      await expect(
        asUser(ADM, async (c) => {
          await c.query(
            "insert into staff (school_id, role, kind_id, full_name) values ($1, 'admin', $2, 'Login-less Admin')",
            [S1, kind.admin],
          );
          await c.query("delete from staff where user_id = $1", [ADM]);
        }),
      ).rejects.toThrow(LAST);
    });

    it("the Rahat team, with no signed-in caller, can still remove an admin; deleting the account cascades", async () => {
      await client.query("begin");
      try {
        await client.query("delete from auth.users where id = $1", [ADM]);
        const gone = await client.query("select 1 from staff where user_id = $1", [ADM]);
        expect(gone.rowCount).toBe(0);
      } finally {
        await client.query("rollback");
      }
      const back = await client.query("select role from staff where user_id = $1", [ADM]);
      expect(one(back)).toEqual({ role: "admin" });
    });

    it("anon cannot run is_admin or is_school_staff at all", async () => {
      for (const fn of ["is_admin", "is_school_staff"]) {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(`select public.${fn}($1)`, [S1])).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      }
    });
  });

  // ── school structure (step 3) ──────────────────────────────────────────────
  // Academic sessions and their terms, Classes, Sections, subjects, the
  // subjects taught in each Class, and the school's settings (migration
  // 20260922180000; docs/school-architecture.md, parts 5, 6 and 10). Every
  // member of staff reads them; only the admin writes them. Nothing that holds
  // records can be deleted from under them, the hidden primary/secondary split
  // is worked out by the database, and a school's dates stay consistent.
  describe("school structure (step 3)", () => {
    const TABLES = [
      "academic_sessions",
      "session_terms",
      "class_levels",
      "sections",
      "subjects",
      "class_subjects",
      "school_settings",
    ] as const;
    type Table = (typeof TABLES)[number];
    type SchoolKeys = Record<Table, string> & {
      level8: string;
      sectionUnnamed: string;
      subjectFree: string;
    };
    const st = {} as { s1: SchoolKeys; s2: SchoolKeys; s1Next: string };

    async function refused(userId: string, sql: string, params: unknown[], pattern: RegExp) {
      await expect(asUser(userId, (c) => c.query(sql, params))).rejects.toThrow(pattern);
    }

    /** As the owner (no JWT, as the Rahat team would): expect a refusal. */
    async function ownerRefused(sql: string, params: unknown[], pattern: RegExp) {
      await client.query("begin");
      try {
        await expect(client.query(sql, params)).rejects.toThrow(pattern);
      } finally {
        await client.query("rollback");
      }
    }

    const id = async (sql: string, params: unknown[]) =>
      one(await client.query<{ id: string }>(sql, params)).id;

    // Seeded on the owner connection, like the rest of the suite. Each school
    // has its current 2026-27 from seedAll, given Term I here; Class IV (level
    // 4) with Section A, Class VIII (level 8) with one unnamed Section;
    // Mathematics taught to the whole Section in Class IV; and a chosen word
    // for Class. Nobody is placed in these Classes, so they stay free to be
    // removed and reshaped; seedAll's children are in Classes III and VII.
    beforeAll(async () => {
      for (const [key, school] of [["s1", S1], ["s2", S2]] as const) {
        const session = await id(
          "select id from academic_sessions where school_id = $1 and name = '2026-27'",
          [school],
        );
        const current = one(
          await client.query<{ c: string }>("select current_session_id as c from schools where id = $1", [school]),
        );
        expect(current.c).toBe(session);
        const term = await id(
          `insert into session_terms (school_id, session_id, name, starts_on, ends_on)
           values ($1, $2, 'Term I', '2026-04-01', '2026-09-30') returning id`,
          [school, session],
        );
        const level4 = await id(
          `insert into class_levels (school_id, name, short_name, sort_order, standard_level)
           values ($1, 'Class IV', 'IV', 1, 4) returning id`,
          [school],
        );
        const level8 = await id(
          `insert into class_levels (school_id, name, short_name, sort_order, standard_level)
           values ($1, 'Class VIII', 'VIII', 2, 8) returning id`,
          [school],
        );
        const section = await id(
          `insert into sections (school_id, session_id, class_level_id, name, capacity)
           values ($1, $2, $3, 'A', 40) returning id`,
          [school, session, level4],
        );
        const sectionUnnamed = await id(
          `insert into sections (school_id, session_id, class_level_id, name)
           values ($1, $2, $3, null) returning id`,
          [school, session, level8],
        );
        const subject = await id(
          "insert into subjects (school_id, name, short_name) values ($1, 'Mathematics', 'Maths') returning id",
          [school],
        );
        const subjectFree = await id(
          "insert into subjects (school_id, name) values ($1, 'Sanskrit') returning id",
          [school],
        );
        const classSubject = await id(
          `insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to)
           values ($1, $2, $3, $4, 'whole_section') returning id`,
          [school, session, level4, subject],
        );
        const setting = await id(
          `insert into school_settings (school_id, key, value)
           values ($1, 'term_for_class', '"Grade"') returning id`,
          [school],
        );
        st[key] = {
          academic_sessions: session,
          session_terms: term,
          class_levels: level4,
          sections: section,
          subjects: subject,
          class_subjects: classSubject,
          school_settings: setting,
          level8,
          sectionUnnamed,
          subjectFree,
        };
      }
      // A second, non-current session in school 1 that follows the first.
      st.s1Next = await id(
        `insert into academic_sessions (school_id, name, starts_on, ends_on)
         values ($1, '2027-28', '2027-04-01', '2028-03-31') returning id`,
        [S1],
      );
    });

    it("every member of staff reads their own school's set-up, and none of another's", async () => {
      for (const uid of [ADM, P1, TPRI, TSEC, OFF, CNS]) {
        for (const table of TABLES) {
          const seen = await visibleIds(uid, table);
          expect(seen, `${uid} reads ${table}`).toContain(st.s1[table]);
          expect(seen, `${uid} reads another school's ${table}`).not.toContain(st.s2[table]);
        }
      }
      for (const table of TABLES) {
        const seen = await visibleIds(P2, table);
        expect(seen, `school 2's principal reads ${table}`).toContain(st.s2[table]);
        expect(seen, `school 2's principal reads school 1's ${table}`).not.toContain(st.s1[table]);
      }
    });

    it("parents, the 'parent' canary and a caller with no JWT read none of it", async () => {
      for (const uid of [PAR, GPAR, GPAR2, GPAR3, GPAR4]) {
        for (const table of TABLES) {
          expect(await visibleIds(uid, table), `${uid} reads ${table}`).toHaveLength(0);
        }
      }
      for (const table of TABLES) {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          const res = await client.query(`select id from ${table}`);
          expect(res.rowCount, `no JWT reads ${table}`).toBe(0);
        } finally {
          await client.query("rollback");
        }
      }
    });

    it("anon and the service role have no grant on any of it", async () => {
      for (const table of TABLES) {
        await expectDenied("anon", `select id from ${table}`);
        await expectDenied("service_role", `select id from ${table}`);
      }
    });

    // One valid insert per table, for school 1, that only the admin may make.
    const inserts = (): Array<[Table, string, unknown[]]> => [
      [
        "academic_sessions",
        "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2030-31', '2030-04-01', '2031-03-31')",
        [S1],
      ],
      [
        "session_terms",
        "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Term II', '2026-10-01', '2027-03-31')",
        [S1, st.s1.academic_sessions],
      ],
      [
        "class_levels",
        "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class IX', 'IX', 3, 9)",
        [S1],
      ],
      [
        "sections",
        "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'B')",
        [S1, st.s1.academic_sessions, st.s1.class_levels],
      ],
      ["subjects", "insert into subjects (school_id, name) values ($1, 'Hindi')", [S1]],
      [
        "class_subjects",
        "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to, choice_block) values ($1, $2, $3, $4, 'by_choice', 'Second language')",
        [S1, st.s1.academic_sessions, st.s1.class_levels, st.s1.subjectFree],
      ],
      [
        "school_settings",
        "insert into school_settings (school_id, key, value) values ($1, 'pass_mark_percent', '33')",
        [S1],
      ],
    ];

    it("only the admin writes: principal, office, counsellor and teachers are refused", async () => {
      for (const uid of [P1, OFF, CNS, TPRI, TSEC, PAR]) {
        for (const [table, sql, params] of inserts()) {
          await expect(
            asUser(uid, (c) => c.query(sql, params)),
            `${uid} inserts into ${table}`,
          ).rejects.toThrow(/row-level security/i);
        }
        await asUser(uid, async (c) => {
          for (const table of TABLES) {
            const upd = await c.query(`update ${table} set updated_at = now() where id = $1`, [st.s1[table]]);
            expect(upd.rowCount, `${uid} updates ${table}`).toBe(0);
          }
          // Children first, so a refusal is the policy's and not a foreign key's.
          for (const table of [
            "class_subjects",
            "school_settings",
            "session_terms",
            "sections",
            "subjects",
            "class_levels",
            "academic_sessions",
          ] as const) {
            const del = await c.query(`delete from ${table} where id = $1`, [st.s1[table]]);
            expect(del.rowCount, `${uid} deletes ${table}`).toBe(0);
          }
        });
      }
    });

    it("the admin adds, changes and removes every piece of the set-up", async () => {
      await asUser(ADM, async (c) => {
        for (const [table, sql, params] of inserts()) {
          const res = await c.query(`${sql} returning id`, params);
          expect(res.rowCount, `admin inserts into ${table}`).toBe(1);
        }
        for (const table of TABLES) {
          const upd = await c.query(`update ${table} set updated_at = now() where id = $1`, [st.s1[table]]);
          expect(upd.rowCount, `admin updates ${table}`).toBe(1);
        }
        const renamed = await c.query("update class_levels set name = 'Class 4', short_name = '4' where id = $1", [
          st.s1.class_levels,
        ]);
        expect(renamed.rowCount).toBe(1);
        for (const table of ["class_subjects", "school_settings", "session_terms"] as const) {
          const del = await c.query(`delete from ${table} where id = $1`, [st.s1[table]]);
          expect(del.rowCount, `admin deletes ${table}`).toBe(1);
        }
        const section = await c.query("delete from sections where id = $1", [st.s1.sectionUnnamed]);
        expect(section.rowCount).toBe(1);
        const klass = await c.query("delete from class_levels where id = $1", [st.s1.level8]);
        expect(klass.rowCount).toBe(1);
      });
    });

    it("the admin of one school cannot touch another school's set-up", async () => {
      await refused(
        ADM,
        "insert into subjects (school_id, name) values ($1, 'Hindi')",
        [S2],
        /row-level security/i,
      );
      await asUser(ADM, async (c) => {
        for (const table of TABLES) {
          const upd = await c.query(`update ${table} set updated_at = now() where id = $1`, [st.s2[table]]);
          expect(upd.rowCount, `admin updates school 2's ${table}`).toBe(0);
        }
        const del = await c.query("delete from school_settings where id = $1", [st.s2.school_settings]);
        expect(del.rowCount).toBe(0);
      });
    });

    it("a row can only point inside its own school (composite keys)", async () => {
      const FK = /foreign key|violates/i;
      await ownerRefused(
        "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'Z')",
        [S1, st.s2.academic_sessions, st.s1.class_levels],
        FK,
      );
      await ownerRefused(
        "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'Z')",
        [S1, st.s1.academic_sessions, st.s2.class_levels],
        FK,
      );
      await ownerRefused(
        "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
        [S1, st.s1.academic_sessions, st.s1.level8, st.s2.subjects],
        FK,
      );
      await ownerRefused(
        "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Term X', '2026-10-01', '2026-12-31')",
        [S1, st.s2.academic_sessions],
        FK,
      );
      await ownerRefused("update schools set current_session_id = $1 where id = $2", [
        st.s2.academic_sessions,
        S1,
      ], FK);
    });

    it("only the admin chooses the current session, or changes the school's row at all (#131)", async () => {
      // Since 20261001130000 only the admin's update policy admits anyone to
      // the row: principal, office, counsellor and teachers match no row.
      for (const uid of [P1, OFF, CNS, TPRI]) {
        await asUser(uid, async (c) => {
          const res = await c.query("update schools set current_session_id = $1 where id = $2", [st.s1Next, S1]);
          expect(res.rowCount, `${uid} changes the current session`).toBe(0);
        });
      }
      await asUser(P1, async (c) => {
        const res = await c.query("update schools set name = 'School One (renamed)' where id = $1", [S1]);
        expect(res.rowCount).toBe(0);
      });
      await asUser(ADM, async (c) => {
        const renamed = await c.query("update schools set name = 'School One (renamed)' where id = $1", [S1]);
        expect(renamed.rowCount).toBe(1);
        const res = await c.query("update schools set current_session_id = $1 where id = $2", [st.s1Next, S1]);
        expect(res.rowCount).toBe(1);
      });
      const after = one(await client.query<{ current_session_id: string }>(
        "select current_session_id from schools where id = $1",
        [S1],
      ));
      expect(after.current_session_id).toBe(st.s1.academic_sessions);
    });

    it("the current session cannot be archived or deleted, and an archived one cannot become current", async () => {
      await refused(
        ADM,
        "update academic_sessions set archived_at = now() where id = $1",
        [st.s1.academic_sessions],
        /current session cannot be archived/i,
      );
      await refused(
        ADM,
        "delete from academic_sessions where id = $1",
        [st.s1.academic_sessions],
        /violates foreign key constraint "schools_current_session_fkey"/i,
      );
      await expect(
        asUser(ADM, async (c) => {
          await c.query("update academic_sessions set archived_at = now() where id = $1", [st.s1Next]);
          await c.query("update schools set current_session_id = $1 where id = $2", [st.s1Next, S1]);
        }),
      ).rejects.toThrow(/archived session cannot be the current one/i);
    });

    it("a Class or session that has Sections, and a subject in use, cannot be deleted; an empty Section can", async () => {
      const IN_USE = /violates foreign key/i;
      await refused(ADM, "delete from class_levels where id = $1", [st.s1.class_levels], IN_USE);
      await expect(
        asUser(ADM, async (c) => {
          await c.query(
            "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'A')",
            [S1, st.s1Next, st.s1.class_levels],
          );
          await c.query("delete from academic_sessions where id = $1", [st.s1Next]);
        }),
      ).rejects.toThrow(IN_USE);
      await refused(ADM, "delete from subjects where id = $1", [st.s1.subjects], IN_USE);
      await asUser(ADM, async (c) => {
        const empty = await c.query("delete from sections where id = $1", [st.s1.sections]);
        expect(empty.rowCount).toBe(1);
        // With its Section gone, Class IV can go, and the subjects set for it go with it.
        const klass = await c.query("delete from class_levels where id = $1", [st.s1.class_levels]);
        expect(klass.rowCount).toBe(1);
        const left = await c.query("select 1 from class_subjects where id = $1", [st.s1.class_subjects]);
        expect(left.rowCount).toBe(0);
        // A session with no Sections goes, and takes its terms with it.
        const term = await c.query(
          "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Term I', '2027-04-01', '2027-09-30') returning id",
          [S1, st.s1Next],
        );
        const next = await c.query("delete from academic_sessions where id = $1", [st.s1Next]);
        expect(next.rowCount).toBe(1);
        const termLeft = await c.query("select 1 from session_terms where id = $1", [one(term).id]);
        expect(termLeft.rowCount).toBe(0);
      });
    });

    it("one unnamed Section per Class and session, and only when it is the Class's only Section", async () => {
      const add = (name: string | null, level = st.s1.level8) =>
        `insert into sections (school_id, session_id, class_level_id, name)
         values ('${S1}', '${st.s1.academic_sessions}', '${level}', ${name === null ? "null" : `'${name}'`})`;
      await refused(ADM, add(null), [], /duplicate key|unique/i);
      await refused(ADM, add("B"), [], /name the Class's unnamed Section/i);
      await refused(ADM, add(null, st.s1.class_levels), [], /cannot also have an unnamed one/i);
      await refused(ADM, add("a", st.s1.class_levels), [], /duplicate key|unique/i);
      await asUser(ADM, async (c) => {
        await c.query("update sections set name = 'A' where id = $1", [st.s1.sectionUnnamed]);
        const b = await c.query(add("B"));
        expect(b.rowCount).toBe(1);
        // The same unnamed Section is allowed again in another session.
        const other = await c.query(
          "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, null)",
          [S1, st.s1Next, st.s1.level8],
        );
        expect(other.rowCount).toBe(1);
      });
    });

    it("a Section keeps its Class and session, and a term keeps its session", async () => {
      await refused(
        ADM,
        "update sections set class_level_id = $1 where id = $2",
        [st.s1.level8, st.s1.sections],
        /cannot move to another Class/i,
      );
      await refused(
        ADM,
        "update sections set session_id = $1 where id = $2",
        [st.s1Next, st.s1.sections],
        /cannot move to another Class/i,
      );
      await refused(
        ADM,
        "update session_terms set session_id = $1 where id = $2",
        [st.s1Next, st.s1.session_terms],
        /cannot move to another session/i,
      );
    });

    it("sessions do not overlap; terms fall inside their session and do not overlap", async () => {
      await refused(
        ADM,
        "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Overlap', '2027-03-01', '2027-06-30')",
        [S1],
        /sessions of one school cannot overlap/i,
      );
      await refused(
        ADM,
        "update academic_sessions set starts_on = '2027-03-31' where id = $1",
        [st.s1Next],
        /sessions of one school cannot overlap/i,
      );
      await refused(
        ADM,
        "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Term II', '2026-10-01', '2027-04-30')",
        [S1, st.s1.academic_sessions],
        /must fall inside its session/i,
      );
      await refused(
        ADM,
        "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Term II', '2026-09-30', '2027-03-31')",
        [S1, st.s1.academic_sessions],
        /terms of one session cannot overlap/i,
      );
      await refused(
        ADM,
        "update academic_sessions set starts_on = '2026-05-01' where id = $1",
        [st.s1.academic_sessions],
        /term would fall outside/i,
      );
      await refused(
        ADM,
        "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Backwards', '2031-04-01', '2031-03-31')",
        [S1],
        /academic_sessions_dates_check/i,
      );
      // Sessions of two different schools may share dates.
      const s2Seen = await visibleIds(P2, "academic_sessions");
      expect(s2Seen).toEqual([st.s2.academic_sessions]);
      // Back to back is not an overlap.
      await asUser(ADM, async (c) => {
        const res = await c.query(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2025-26', '2025-04-01', '2026-03-31')",
          [S1],
        );
        expect(res.rowCount).toBe(1);
      });
    });

    it("names are trimmed, bounded and unique, and a level stays in range", async () => {
      const CHECK = /violates check constraint|duplicate key|unique/i;
      await refused(ADM, "insert into subjects (school_id, name) values ($1, ' Hindi')", [S1], CHECK);
      await refused(ADM, "insert into subjects (school_id, name) values ($1, 'mathematics')", [S1], CHECK);
      await refused(ADM, "insert into class_levels (school_id, name, short_name, sort_order) values ($1, 'Class iv', 'Q', 5)", [S1], CHECK);
      await refused(ADM, "insert into class_levels (school_id, name, short_name, sort_order) values ($1, 'Class Q', 'iv', 5)", [S1], CHECK);
      await refused(ADM, "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class Q', 'Q', 5, 13)", [S1], CHECK);
      await refused(ADM, "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class Q', 'Q', 5, -4)", [S1], CHECK);
      await refused(ADM, "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, '')", [S1, st.s1.academic_sessions, st.s1.class_levels], CHECK);
      await refused(ADM, "update sections set capacity = 0 where id = $1", [st.s1.sections], CHECK);
      await refused(
        ADM,
        "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to) values ($1, $2, $3, $4, 'by_choice')",
        [S1, st.s1.academic_sessions, st.s1.level8, st.s1.subjectFree],
        CHECK,
      );
      await refused(
        ADM,
        "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to, choice_block) values ($1, $2, $3, $4, 'whole_section', 'Elective')",
        [S1, st.s1.academic_sessions, st.s1.level8, st.s1.subjectFree],
        CHECK,
      );
    });

    it("stores only the settings the registry knows, with the values it allows", async () => {
      const candidates: unknown[] = [
        ...CLASS_WORDS,
        ...SECTION_WORDS,
        "class",
        "Form",
        "",
        33,
        1,
        100,
        0,
        101,
        33.5,
        -1,
        "33",
        true,
        null,
        { from: "21:00", to: "06:00" },
        { from: "23:59", to: "00:00" },
        { from: "21:00", to: "21:00" },
        { from: "24:00", to: "06:00" },
        { from: "9:00", to: "06:00" },
        { from: "21:00" },
        { from: "21:00", to: "06:00", note: "x" },
        { from: 21, to: 6 },
        ["21:00", "06:00"],
        "21:00-06:00",
      ];
      for (const key of [...SETTING_KEYS, "colour"]) {
        for (const value of candidates) {
          const res = one(
            await client.query<{ ok: boolean }>("select school_setting_is_valid($1, $2::jsonb) as ok", [
              key,
              JSON.stringify(value),
            ]),
          );
          expect(res.ok, `${key} = ${JSON.stringify(value)}`).toBe(isValidSettingValue(key, value));
        }
      }
      await refused(
        ADM,
        "insert into school_settings (school_id, key, value) values ($1, 'pass_mark_percent', '101')",
        [S1],
        /school_settings_value_check/i,
      );
      await refused(
        ADM,
        "insert into school_settings (school_id, key, value) values ($1, 'colour', '\"red\"')",
        [S1],
        /school_settings_value_check/i,
      );
      await refused(
        ADM,
        "insert into school_settings (school_id, key, value) values ($1, 'term_for_class', '\"Standard\"')",
        [S1],
        /duplicate key|unique/i,
      );
    });

    it("stamps who changed a setting from the caller, never from the request, and only when it changes", async () => {
      const staffId = async (uid: string) =>
        one(
          await client.query<{ id: string }>("select id from staff where user_id = $1 and school_id = $2", [uid, S1]),
        ).id;
      const adm = await staffId(ADM);
      const p1 = await staffId(P1);
      await asUser(ADM, async (c) => {
        const row = one(
          await c.query<{ updated_by: string }>(
            "insert into school_settings (school_id, key, value, updated_by) values ($1, 'pass_mark_percent', '33', $2) returning updated_by",
            [S1, p1],
          ),
        );
        expect(row.updated_by).toBe(adm);
        // Writing the same value again, or naming someone else, changes nothing.
        const again = one(
          await c.query<{ updated_by: string }>(
            "update school_settings set value = '33', updated_by = $2 where school_id = $1 and key = 'pass_mark_percent' returning updated_by",
            [S1, p1],
          ),
        );
        expect(again.updated_by).toBe(adm);
      });

      // Removing a staff member empties their name from the settings they
      // changed; it must not put the remover's name there instead. The office
      // account is the one removed: a teacher's teaching assignments keep
      // their row (on delete restrict, step 4b).
      const off = await staffId(OFF);
      await client.query("begin");
      try {
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: OFF, role: "authenticated" }),
        ]);
        await client.query("update school_settings set value = '\"Standard\"' where id = $1", [
          st.s1.school_settings,
        ]);
        const stamped = one(
          await client.query<{ updated_by: string }>("select updated_by from school_settings where id = $1", [
            st.s1.school_settings,
          ]),
        );
        expect(stamped.updated_by).toBe(off);
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: ADM, role: "authenticated" }),
        ]);
        await client.query("delete from staff where id = $1", [off]);
        const cleared = one(
          await client.query<{ value: string; updated_by: string | null }>(
            "select value, updated_by from school_settings where id = $1",
            [st.s1.school_settings],
          ),
        );
        expect(cleared).toEqual({ value: "Standard", updated_by: null });
      } finally {
        await client.query("rollback");
      }
    });

    it("tells no one but the admin anything: a stranger's insert is refused by the policy alone", async () => {
      // BEFORE triggers run ahead of an insert's policy check. Each rule steps
      // aside for a caller who is not the admin, so the refusal never carries
      // a rule's wording or hint, which would describe another school's
      // dates or Sections.
      const probes: Array<[string, unknown[]]> = [
        [
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Probe', '2026-06-01', '2026-06-30')",
          [S1],
        ],
        [
          "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Probe', '2030-01-01', '2030-01-31')",
          [S1, st.s1.academic_sessions],
        ],
        [
          "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, null)",
          [S1, st.s1.academic_sessions, st.s1.class_levels],
        ],
        [
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
          [S1, st.s1.academic_sessions, st.s1.level8, st.s1.subjects],
        ],
      ];
      for (const uid of [P2, TPRI, P1, GPAR, PAR]) {
        for (const [sql, params] of probes) {
          const err = await asUser(uid, (c) => c.query(sql, params)).then(
            () => null,
            (e: { message: string; hint?: string }) => e,
          );
          expect(err, `${uid}: ${sql}`).not.toBeNull();
          expect(err!.message, `${uid}: ${sql}`).toMatch(/row-level security/i);
          expect(err!.hint, `${uid}: ${sql}`).toBeUndefined();
        }
      }
    });

    it("every rule's refusal carries its code, for the screens to put into words", async () => {
      const hintOf = (uid: string, sql: string, params: unknown[]) =>
        asUser(uid, (c) => c.query(sql, params)).then(
          () => "no error",
          (e: { hint?: string }) => e.hint ?? "no hint",
        );
      expect(
        await hintOf(
          ADM,
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Overlap', '2026-06-01', '2026-06-30')",
          [S1],
        ),
      ).toBe("session_overlap");
      expect(
        await hintOf(
          ADM,
          "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Late', '2027-03-01', '2027-04-30')",
          [S1, st.s1.academic_sessions],
        ),
      ).toBe("term_outside_session");
      expect(
        await hintOf(
          ADM,
          "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'B')",
          [S1, st.s1.academic_sessions, st.s1.level8],
        ),
      ).toBe("name_unnamed_first");
      // Since 20261001130000 (#131) a principal is not admitted to the school's
      // row at all, so the current-session guard's not_admin is the floor
      // under the policy, no longer the first refusal: the update matches no row.
      expect(
        await hintOf(P1, "update schools set current_session_id = $1 where id = $2", [st.s1Next, S1]),
      ).toBe("no error");
    });

    it("a school's first session becomes its current one; a later one does not take over", async () => {
      const S4 = "51c00000-0000-0000-0000-000000000004";
      const A4 = "00000000-4444-4444-4444-000000000001";
      await client.query("begin");
      try {
        await client.query("insert into schools (id, slug, name) values ($1, 's4', 'School Four')", [S4]);
        await client.query("insert into auth.users (id, email) values ($1, 'a4@example.test')", [A4]);
        await client.query(
          "insert into staff (school_id, user_id, role, full_name) values ($1, $2, 'admin', 'Admin Four')",
          [S4, A4],
        );
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: A4, role: "authenticated" }),
        ]);
        const first = one(
          await client.query<{ id: string }>(
            "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id",
            [S4],
          ),
        ).id;
        const current = async () =>
          one(await client.query<{ c: string | null }>("select current_session_id as c from schools where id = $1", [S4])).c;
        expect(await current()).toBe(first);
        await client.query(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2027-28', '2027-04-01', '2028-03-31')",
          [S4],
        );
        expect(await current()).toBe(first);
      } finally {
        await client.query("rollback");
      }
      // With no signed-in caller (the Rahat team, the seed), the same.
      await client.query("begin");
      try {
        await client.query("insert into schools (id, slug, name) values ($1, 's4', 'School Four')", [S4]);
        const first = one(
          await client.query<{ id: string }>(
            "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id",
            [S4],
          ),
        ).id;
        const row = one(
          await client.query<{ c: string }>("select current_session_id as c from schools where id = $1", [S4]),
        );
        expect(row.c).toBe(first);
      } finally {
        await client.query("rollback");
      }
    });

    it("the database's length limits are the app's (lib/text-input.ts FIELD_LIMITS)", async () => {
      const cases: Array<[keyof typeof FIELD_LIMITS, (v: string) => [string, unknown[]]]> = [
        ["sessionName", (v) => ["insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, $2, '2040-04-01', '2041-03-31')", [S1, v]]],
        ["termName", (v) => ["insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, $3, '2026-10-01', '2026-10-31')", [S1, st.s1.academic_sessions, v]]],
        ["classLevelName", (v) => ["insert into class_levels (school_id, name, short_name, sort_order) values ($1, $2, 'Q', 9)", [S1, v]]],
        ["classShortName", (v) => ["insert into class_levels (school_id, name, short_name, sort_order) values ($1, 'Class Q', $2, 9)", [S1, v]]],
        ["sectionName", (v) => ["insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, $4)", [S1, st.s1.academic_sessions, st.s1.class_levels, v]]],
        ["subjectName", (v) => ["insert into subjects (school_id, name) values ($1, $2)", [S1, v]]],
        ["subjectShortName", (v) => ["insert into subjects (school_id, name, short_name) values ($1, 'Music', $2)", [S1, v]]],
        ["choiceName", (v) => ["insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to, choice_block) values ($1, $2, $3, $4, 'by_choice', $5)", [S1, st.s1.academic_sessions, st.s1.level8, st.s1.subjectFree, v]]],
      ];
      for (const [field, build] of cases) {
        const limit = FIELD_LIMITS[field];
        const [okSql, okParams] = build("x".repeat(limit));
        await asUser(ADM, async (c) => {
          const res = await c.query(okSql, okParams);
          expect(res.rowCount, `${field} at ${limit}`).toBe(1);
        });
        const [badSql, badParams] = build("x".repeat(limit + 1));
        await refused(ADM, badSql, badParams, /violates check constraint/i);
      }
    });

    it("a subject taught in a Class never moves, and a choice keeps one spelling", async () => {
      await refused(
        ADM,
        "update class_subjects set class_level_id = $1 where id = $2",
        [st.s1.level8, st.s1.class_subjects],
        /cannot move to another session, Class or subject/i,
      );
      await asUser(ADM, async (c) => {
        const hindi = one(
          await c.query<{ id: string }>("insert into subjects (school_id, name) values ($1, 'Hindi') returning id", [S1]),
        ).id;
        await c.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to, choice_block) values ($1, $2, $3, $4, 'by_choice', 'Second language')",
          [S1, st.s1.academic_sessions, st.s1.level8, hindi],
        );
        const second = one(
          await c.query<{ choice_block: string }>(
            "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to, choice_block) values ($1, $2, $3, $4, 'by_choice', 'SECOND LANGUAGE') returning choice_block",
            [S1, st.s1.academic_sessions, st.s1.level8, st.s1.subjectFree],
          ),
        );
        expect(second.choice_block).toBe("Second language");
      });
    });

    it("a subject no longer offered is not newly set, and one still taught cannot stop being offered", async () => {
      await expect(
        asUser(ADM, async (c) => {
          await c.query("update subjects set archived_at = now() where id = $1", [st.s1.subjectFree]);
          await c.query(
            "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
            [S1, st.s1.academic_sessions, st.s1.level8, st.s1.subjectFree],
          );
        }),
      ).rejects.toThrow(/no longer offered cannot be newly set/i);

      // Dates relative to today, so this holds whenever the suite runs.
      await client.query("begin");
      try {
        const school = await id("insert into schools (slug, name) values ('s5', 'School Five') returning id", []);
        const open = await id(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Open', current_date - 10, current_date + 100) returning id",
          [school],
        );
        const past = await id(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Past', current_date - 500, current_date - 200) returning id",
          [school],
        );
        const level = await id(
          "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class I', 'I', 1, 1) returning id",
          [school],
        );
        const inOpen = await id("insert into subjects (school_id, name) values ($1, 'Music') returning id", [school]);
        const inPast = await id("insert into subjects (school_id, name) values ($1, 'Latin') returning id", [school]);
        await client.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4), ($1, $5, $3, $6)",
          [school, open, level, inOpen, past, inPast],
        );
        await client.query("savepoint sp");
        await expect(
          client.query("update subjects set archived_at = now() where id = $1", [inOpen]),
        ).rejects.toThrow(/still taught in a current or later session/i);
        await client.query("rollback to savepoint sp");
        const stopped = await client.query("update subjects set archived_at = now() where id = $1", [inPast]);
        expect(stopped.rowCount).toBe(1);
      } finally {
        await client.query("rollback");
      }
    });

    it("a rule never describes another school: a foreign id is answered by the key, not the rule", async () => {
      // The guards run before the policy and before the composite key, so each
      // looks only inside the row's own school. Otherwise the wording of a
      // refusal would tell school 1's admin about school 2's dates, Sections
      // or subjects (the migration's own promise).
      const KEY = /violates foreign key constraint/i;
      const hintOf = (sql: string, params: unknown[]) =>
        asUser(ADM, (c) => c.query(sql, params)).then(
          () => "no error",
          (e: { hint?: string; message: string }) => e.hint ?? (KEY.test(e.message) ? "foreign key" : e.message),
        );
      // School 2's session, whose dates school 1's admin cannot read.
      expect(
        await hintOf(
          "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Probe', '2030-01-01', '2030-01-02')",
          [S1, st.s2.academic_sessions],
        ),
      ).toBe("foreign key");
      // School 2's Class, which already has an unnamed Section.
      expect(
        await hintOf(
          "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'A')",
          [S1, st.s1.academic_sessions, st.s2.level8],
        ),
      ).toBe("foreign key");
      // School 2's subject.
      expect(
        await hintOf(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
          [S1, st.s1.academic_sessions, st.s1.level8, st.s2.subjects],
        ),
      ).toBe("foreign key");
    });

    it("judges a session's last day by the day in India, not the connection's own", async () => {
      // subjects_guard compares against (now() at time zone 'Asia/Kolkata'),
      // as the app does (lib/dates.ts). A session ending on India's today is
      // still running, whatever time zone the connection is set to.
      for (const zone of ["UTC", "Asia/Kolkata", "America/New_York"]) {
        await client.query("begin");
        try {
          await client.query(`set local timezone = '${zone}'`);
          const school = await id(
            `insert into schools (slug, name) values ('s7-${zone.replace(/[^a-z]/gi, "").toLowerCase()}', 'School Seven') returning id`,
            [],
          );
          const session = await id(
            "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Ends today in India', current_date - 300, (now() at time zone 'Asia/Kolkata')::date) returning id",
            [school],
          );
          const level = await id(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class I', 'I', 1, 1) returning id",
            [school],
          );
          const subject = await id("insert into subjects (school_id, name) values ($1, 'Latin') returning id", [school]);
          await client.query(
            "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
            [school, session, level, subject],
          );
          await client.query("savepoint sp");
          await expect(
            client.query("update subjects set archived_at = now() where id = $1", [subject]),
            `in ${zone}`,
          ).rejects.toThrow(/still taught in a current or later session/i);
          await client.query("rollback to savepoint sp");
          // One day earlier, the session has ended and it may be stopped.
          await client.query(
            "update academic_sessions set ends_on = (now() at time zone 'Asia/Kolkata')::date - 1 where id = $1",
            [session],
          );
          const stopped = await client.query("update subjects set archived_at = now() where id = $1", [subject]);
          expect(stopped.rowCount, `in ${zone}`).toBe(1);
        } finally {
          await client.query("rollback");
        }
      }
    });

    it("a session that teaches a withdrawn subject cannot be given a later end date", async () => {
      await client.query("begin");
      try {
        const school = await id("insert into schools (slug, name) values ('s6', 'School Six') returning id", []);
        const past = await id(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, 'Past', current_date - 500, current_date - 200) returning id",
          [school],
        );
        const level = await id(
          "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class I', 'I', 1, 1) returning id",
          [school],
        );
        const subject = await id("insert into subjects (school_id, name) values ($1, 'Latin') returning id", [school]);
        await client.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
          [school, past, level, subject],
        );
        // The session has ended, so the school may stop offering the subject.
        await client.query("update subjects set archived_at = now() where id = $1", [subject]);
        await client.query("savepoint sp");
        await expect(
          client.query("update academic_sessions set ends_on = current_date + 100 where id = $1", [past]),
        ).rejects.toThrow(/no longer offers cannot be given a later end date/i);
        await client.query("rollback to savepoint sp");
        // Dates that stay in the past are still free to change.
        const ok = await client.query("update academic_sessions set ends_on = current_date - 100 where id = $1", [past]);
        expect(ok.rowCount).toBe(1);
      } finally {
        await client.query("rollback");
      }
    });

    it("who changed a setting cannot be rubbed out by the request that changes nothing", async () => {
      const staffId = async (uid: string) =>
        one(
          await client.query<{ id: string }>("select id from staff where user_id = $1 and school_id = $2", [uid, S1]),
        ).id;
      const adm = await staffId(ADM);
      await asUser(ADM, async (c) => {
        await c.query("update school_settings set value = '\"Standard\"' where id = $1", [st.s1.school_settings]);
        const forged = one(
          await c.query<{ updated_by: string | null }>(
            "update school_settings set updated_by = null where id = $1 returning updated_by",
            [st.s1.school_settings],
          ),
        );
        expect(forged.updated_by).toBe(adm);
      });
    });

    it("section_label() writes the same label as lib/school/labels.ts", async () => {
      for (const { klass, section, label } of SECTION_LABEL_CASES) {
        const res = one(
          await asUser(P1, (c) =>
            c.query<{ label: string }>("select section_label($1, $2, $3) as label", [
              klass.name,
              klass.shortName,
              section,
            ]),
          ),
        );
        expect(res.label).toBe(label);
      }
    });

    it("anon cannot run section_label or school_setting_is_valid", async () => {
      for (const sql of [
        "select public.section_label('Class IV', 'IV', 'A')",
        "select public.school_setting_is_valid('pass_mark_percent', '33'::jsonb)",
      ]) {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(sql)).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      }
    });

    it("deleting a whole school still clears all of its set-up, and a departed admin's settings stay", async () => {
      await client.query("begin");
      try {
        const school = await id("insert into schools (slug, name) values ('s3', 'School Three') returning id", []);
        const session = await id(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id",
          [school],
        );
        await client.query("update schools set current_session_id = $1 where id = $2", [session, school]);
        await client.query(
          "insert into session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, 'Term I', '2026-04-01', '2026-09-30')",
          [school, session],
        );
        const level = await id(
          "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class I', 'I', 1, 1) returning id",
          [school],
        );
        await client.query(
          "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'A')",
          [school, session, level],
        );
        const subject = await id("insert into subjects (school_id, name) values ($1, 'English') returning id", [school]);
        await client.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4)",
          [school, session, level, subject],
        );
        await client.query("insert into school_settings (school_id, key, value) values ($1, 'pass_mark_percent', '40')", [
          school,
        ]);
        await client.query("delete from schools where id = $1", [school]);
        for (const table of TABLES) {
          const left = await client.query(`select 1 from ${table} where school_id = $1`, [school]);
          expect(left.rowCount, `${table} after the school is deleted`).toBe(0);
        }
      } finally {
        await client.query("rollback");
      }

      // The admin's account is deleted with no signed-in caller, as GoTrue does
      // it: the settings they changed stay, with no one named as their author.
      await client.query("begin");
      try {
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: ADM, role: "authenticated" }),
        ]);
        await client.query("update school_settings set value = '\"Standard\"' where id = $1", [
          st.s1.school_settings,
        ]);
        await client.query("select set_config('request.jwt.claims', '', true)");
        await client.query("delete from auth.users where id = $1", [ADM]);
        const row = one(
          await client.query<{ value: string; updated_by: string | null }>(
            "select value, updated_by from school_settings where id = $1",
            [st.s1.school_settings],
          ),
        );
        expect(row).toEqual({ value: "Standard", updated_by: null });
      } finally {
        await client.query("rollback");
      }
    });
  });

  // ── staff kinds and designations (step 4a, 20260929120000) ─────────────────
  // The school's own kinds of account, its designations, and the derived role
  // (docs/staff-kinds.md). The default kinds were written into S1 and S2 by the
  // trigger on schools when seedAll inserted them, and every staff row seeded
  // by role was pointed at its kind by the derive trigger. Fixtures that must
  // outlive one test are written on the owner connection: asUser rolls back.
  describe("staff kinds and designations (step 4a)", () => {
    const CUST = "00000000-1111-1111-1111-000000000009"; // school 1, on the Transport kind
    const kinds = {} as Record<"s1Admin" | "s1Teacher" | "s1Support" | "s1Transport" | "s1Retired" | "s2Teacher", string>;
    const desig = {} as { s1: string; s2: string };

    async function refusedWith(userId: string, sql: string, params: unknown[], pattern: RegExp) {
      await expect(asUser(userId, (c) => c.query(sql, params))).rejects.toThrow(pattern);
    }
    /** The HINT a refusal carries, which the screens put into words. */
    async function hintOf(userId: string, sql: string, params: unknown[]): Promise<string | undefined> {
      try {
        await asUser(userId, (c) => c.query(sql, params));
      } catch (e) {
        return (e as { hint?: string }).hint;
      }
      return undefined;
    }
    const kindId = async (school: string, key: string) =>
      one(
        await client.query<{ id: string }>(
          "select id from staff_kinds where school_id = $1 and built_in_key = $2",
          [school, key],
        ),
      ).id;

    beforeAll(async () => {
      kinds.s1Admin = await kindId(S1, "admin");
      kinds.s1Teacher = await kindId(S1, "teacher");
      kinds.s1Support = await kindId(S1, "support");
      kinds.s1Transport = await kindId(S1, "transport");
      kinds.s2Teacher = await kindId(S2, "teacher");
      kinds.s1Retired = one(
        await client.query<{ id: string }>(
          "insert into staff_kinds (school_id, name, codes, status) values ($1, 'Old kind', array['pupils.details'], 'retired') returning id",
          [S1],
        ),
      ).id;
      desig.s1 = one(
        await client.query<{ id: string }>(
          "insert into staff_designations (school_id, name, sort_order) values ($1, 'Senior Teacher', 1) returning id",
          [S1],
        ),
      ).id;
      desig.s2 = one(
        await client.query<{ id: string }>(
          "insert into staff_designations (school_id, name, sort_order) values ($1, 'Junior Teacher', 1) returning id",
          [S2],
        ),
      ).id;
      // A person on a custom kind. The role word given here is overwritten
      // by the derive trigger, on the owner connection as through the API.
      await client.query("insert into auth.users (id, email) values ($1, $2)", [CUST, "cust@example.test"]);
      await client.query(
        `insert into staff (school_id, user_id, role, kind_id, full_name, email, designation_id)
         values ($1, $2, 'principal', $3, 'Transport in-charge', 'cust@example.test', $4)`,
        [S1, CUST, kinds.s1Transport, desig.s1],
      );
    });

    it("every school has the ten default kinds, and the admin kind alone carries the admin role", async () => {
      for (const school of [S1, S2]) {
        const res = await client.query<{ n: string; admins: string }>(
          `select count(*) filter (where built_in_key is not null)::text as n,
                  count(*) filter (where base_role = 'admin')::text as admins
             from staff_kinds where school_id = $1`,
          [school],
        );
        expect(one(res)).toEqual({ n: "10", admins: "1" });
      }
    });

    it("every staff row seeded by role points at the kind its role names, and a custom kind derives 'custom'", async () => {
      const res = await client.query<{ role: string; key: string | null }>(
        `select st.role, k.built_in_key as key from staff st left join staff_kinds k on k.id = st.kind_id
          where st.school_id = $1 and st.role <> 'parent'`,
        [S1],
      );
      expect(res.rows.length).toBeGreaterThan(0);
      for (const row of res.rows) expect(row.key).toBe(row.role === "custom" ? "transport" : row.role);
      const cust = await client.query<{ role: string }>("select role from staff where user_id = $1", [CUST]);
      expect(one(cust).role).toBe("custom");
    });

    it("staff read their own school's kinds and designations, never another school's; parents nothing", async () => {
      for (const uid of [P1, TPRI, OFF, CNS, ADM, CUST]) {
        const seen = await visibleIds(uid, "staff_kinds");
        expect(seen, uid).toContain(kinds.s1Teacher);
        expect(seen, uid).not.toContain(kinds.s2Teacher);
        const d = await visibleIds(uid, "staff_designations");
        expect(d, uid).toContain(desig.s1);
        expect(d, uid).not.toContain(desig.s2);
      }
      expect(await visibleIds(P2, "staff_kinds")).not.toContain(kinds.s1Teacher);
      expect(await visibleIds(PAR, "staff_kinds")).toEqual([]);
      expect(await visibleIds(GPAR, "staff_designations")).toEqual([]);
    });

    it("only the admin writes kinds, designations and proposals", async () => {
      for (const uid of [P1, OFF, CNS, TPRI, CUST]) {
        await refusedWith(uid, "insert into staff_kinds (school_id, name) values ($1, 'Smuggled')", [S1], /row-level security/i);
        await refusedWith(uid, "insert into staff_designations (school_id, name) values ($1, 'Smuggled')", [S1], /row-level security/i);
        await refusedWith(
          uid,
          "insert into staff_kind_proposals (school_id, name, description) values ($1, 'Smuggled', 'x')",
          [S1],
          /row-level security/i,
        );
      }
      const made = await asUser(ADM, (c) =>
        c.query<{ id: string }>(
          "insert into staff_kinds (school_id, name, description, codes) values ($1, 'Bus conductor', 'Rides the bus', array['pupils.details']) returning id",
          [S1],
        ),
      );
      expect(made.rowCount).toBe(1);
      await refusedWith(ADM, "insert into staff_kinds (school_id, name) values ($1, 'Smuggled')", [S2], /row-level security/i);
    });

    it("anon and service_role hold no grant on the three tables", async () => {
      for (const role of ["anon", "service_role"]) {
        for (const table of ["staff_kinds", "staff_designations", "staff_kind_proposals"]) {
          await expectDenied(role, `select * from ${table}`);
        }
      }
    });

    it("a signed-in insert of staff without a kind is refused: kind_required", async () => {
      expect(
        await hintOf(ADM, "insert into staff (school_id, role, full_name) values ($1, 'teacher', 'No kind')", [S1]),
      ).toBe("kind_required");
    });

    it("the role follows the kind, whatever the client wrote", async () => {
      const changed = await asUser(ADM, (c) =>
        c.query<{ role: string }>(
          "update staff set kind_id = $1, role = 'principal' where user_id = $2 returning role",
          [kinds.s1Teacher, CUST],
        ),
      );
      expect(one(changed).role).toBe("teacher");
    });

    it("a kind that cannot sign in refuses a login: kind_no_sign_in", async () => {
      expect(
        await hintOf(
          ADM,
          "insert into staff (school_id, user_id, role, kind_id, full_name) values ($1, $2, 'teacher', $3, 'Guard')",
          [S1, GPAR4, kinds.s1Support],
        ),
      ).toBe("kind_no_sign_in");
      const ok = await asUser(ADM, (c) =>
        c.query("insert into staff (school_id, role, kind_id, full_name) values ($1, 'teacher', $2, 'Guard') returning id", [S1, kinds.s1Support]),
      );
      expect(ok.rowCount).toBe(1);
      expect(await hintOf(ADM, "update staff_kinds set no_sign_in = true where id = $1", [kinds.s1Transport])).toBe(
        "kind_no_sign_in",
      );
    });

    it("a kind belongs to its school: kind_moves_school", async () => {
      expect(
        await hintOf(
          ADM,
          "insert into staff (school_id, role, kind_id, full_name) values ($1, 'teacher', $2, 'Wrong school')",
          [S1, kinds.s2Teacher],
        ),
      ).toBe("kind_moves_school");
    });

    it("a retired kind cannot be given, and its holders keep it: kind_retired", async () => {
      expect(
        await hintOf(
          ADM,
          "insert into staff (school_id, role, kind_id, full_name) values ($1, 'teacher', $2, 'Late')",
          [S1, kinds.s1Retired],
        ),
      ).toBe("kind_retired");
      await client.query("begin");
      try {
        // A holder from before the retirement keeps the kind: an unrelated edit
        // still saves, and nobody is given the kind after it is retired.
        const fresh = one(
          await client.query<{ id: string }>(
            "insert into staff_kinds (school_id, name, codes) values ($1, 'Soon retired', array['pupils.details']) returning id",
            [S1],
          ),
        ).id;
        await client.query("update staff set kind_id = $1 where user_id = $2", [fresh, CUST]);
        await client.query("update staff_kinds set status = 'retired' where id = $1", [fresh]);
        const res = await client.query<{ role: string; kind_id: string }>(
          "update staff set full_name = 'Still here' where user_id = $1 returning role, kind_id",
          [CUST],
        );
        expect(one(res)).toEqual({ role: "custom", kind_id: fresh });
        await expect(
          client.query("update staff set kind_id = $1 where user_id = $2", [fresh, TPRI]),
        ).rejects.toThrow(/has been retired/i);
      } finally {
        await client.query("rollback");
      }
    });

    it("the codes are checked by the database: unknown and admin-only codes are refused", async () => {
      await refusedWith(ADM, "insert into staff_kinds (school_id, name, codes) values ($1, 'Odd', array['fees.everything'])", [S1], /staff_kinds_codes_valid/);
      await refusedWith(ADM, "insert into staff_kinds (school_id, name, codes) values ($1, 'Sneaky', array['staff.manage'])", [S1], /staff_kinds_codes_valid/);
      await refusedWith(ADM, "insert into staff_kinds (school_id, name, codes) values ($1, 'Twice', array['marks.see_published', 'marks.see_published'])", [S1], /staff_kinds_codes_valid/);
      await refusedWith(ADM, "insert into staff_kinds (school_id, name, base_role) values ($1, 'Second admin kind', 'admin')", [S1], /staff_kinds_admin_is_admin/);
      expect(await hintOf(ADM, "update staff_kinds set base_role = 'custom' where id = $1", [kinds.s1Teacher])).toBe(
        "kind_codes_invalid",
      );
    });

    it("changing a kind's bundle makes a new version", async () => {
      const res = await asUser(ADM, (c) =>
        c.query<{ version: number }>(
          "update staff_kinds set codes = array['pupils.details', 'transport.manage', 'documents.capture'] where id = $1 returning version",
          [kinds.s1Transport],
        ),
      );
      expect(one(res).version).toBe(2);
    });

    it("a custom kind reads every child's name and the school's set-up, and nothing else through the database", async () => {
      expect(await visibleIds(CUST, "students")).toContain(s.stuPriA);
      const session = one(
        await client.query<{ id: string }>("select id from academic_sessions where school_id = $1 limit 1", [S1]),
      ).id;
      expect(await visibleIds(CUST, "academic_sessions")).toContain(session);
      expect(await visibleIds(CUST, "marks")).toEqual([]);
      expect(await visibleIds(CUST, "attendance")).toEqual([]);
      expect(await visibleIds(CUST, "student_health")).toEqual([]);
      const upd = await asUser(CUST, (c) => c.query("update students set full_name = 'X' where id = $1", [s.stuPriA]));
      expect(upd.rowCount).toBe(0);
      await refusedWith(
        CUST,
        "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-07-01', 'present')",
        [S1, s.secPriA, s.stuPriA],
        /row-level security/i,
      );
    });

    it("proposals are the admin's alone and are never deleted", async () => {
      const id = one(
        await client.query<{ id: string }>(
          "insert into staff_kind_proposals (school_id, name, description, proposed_codes, reasons) values ($1, 'Bus conductor', 'Rides the bus', array['pupils.details'], '{\"pupils.details\": \"to know the children\"}') returning id",
          [S1],
        ),
      ).id;
      expect(await visibleIds(P1, "staff_kind_proposals")).toEqual([]);
      expect(await visibleIds(ADM, "staff_kind_proposals")).toContain(id);
      await refusedWith(ADM, "delete from staff_kind_proposals where id = $1", [id], /permission denied/i);
      await refusedWith(ADM, "delete from staff_kinds where id = $1", [kinds.s1Transport], /permission denied/i);
    });

    it("auth_account_id and auth_end_sessions are service_role only", async () => {
      await refusedWith(ADM, "select public.auth_account_id('cust@example.test')", [], /permission denied for function auth_account_id/i);
      await refusedWith(ADM, "select public.auth_end_sessions($1)", [CUST], /permission denied for function auth_end_sessions/i);
      await client.query("begin");
      try {
        await client.query("insert into auth.sessions (user_id) values ($1), ($1)", [CUST]);
        await client.query("set local role service_role");
        const found = await client.query<{ id: string | null }>("select public.auth_account_id('CUST@example.test') as id");
        expect(one(found).id).toBe(CUST);
        const ended = await client.query<{ n: number }>("select public.auth_end_sessions($1) as n", [CUST]);
        expect(one(ended).n).toBe(2);
      } finally {
        await client.query("rollback");
      }
    });

    it("the school's lists are the admin's: a principal can no longer write school vocab", async () => {
      await refusedWith(
        P1,
        "insert into vocab (school_id, domain, code, label, sort_order) values ($1, 'responsibility', 'hod', 'Head of department', 1)",
        [S1],
        /row-level security/i,
      );
      const ok = await asUser(ADM, (c) =>
        c.query("insert into vocab (school_id, domain, code, label, sort_order) values ($1, 'responsibility', 'hod', 'Head of department', 1)", [S1]),
      );
      expect(ok.rowCount).toBe(1);
    });

    it("designations: only the admin gives one; another school's is refused; one in use cannot be deleted", async () => {
      await refusedWith(P1, "update staff set designation_id = $1 where user_id = $2", [desig.s1, TPRI], /only an admin/i);
      expect(await hintOf(ADM, "update staff set designation_id = $1 where user_id = $2", [desig.s2, TPRI])).toBe(
        "designation_moves_school",
      );
      const ok = await asUser(ADM, (c) => c.query("update staff set designation_id = $1 where user_id = $2", [desig.s1, TPRI]));
      expect(ok.rowCount).toBe(1);
      // CUST holds desig.s1 (beforeAll), so it cannot be deleted.
      await refusedWith(ADM, "delete from staff_designations where id = $1", [desig.s1], /foreign key/i);
    });

    it("joined and left: a person cannot leave before they joined, and only the admin sets the dates", async () => {
      expect(
        await hintOf(ADM, "update staff set joined_on = '2026-04-01', left_on = '2026-03-01' where user_id = $1", [TPRI]),
      ).toBe("staff_left_before_joined");
      await refusedWith(OFF, "update staff set joined_on = '2026-04-01' where user_id = $1", [TPRI], /only an admin/i);
      const ok = await asUser(ADM, (c) => c.query("update staff set joined_on = '2026-04-01' where user_id = $1", [TPRI]));
      expect(ok.rowCount).toBe(1);
    });
  });

  // ── teaching groups and responsibilities (step 4b, 20260930120000) ─────────
  // Teaching groups, who teaches them, and the responsibilities a person holds
  // (docs/school-architecture.md, parts 6 and 7). The step-3 block above gave
  // each school a session, Class IV with Section A, and Mathematics taught to
  // the whole Section in Class IV; the migration's triggers made "Mathematics
  // for IV-A" from that by themselves. Fixtures that must outlive one test are
  // written on the owner connection: asUser rolls back.
  describe("teaching groups and responsibilities (step 4b)", () => {
    const CUST = "00000000-1111-1111-1111-000000000009"; // school 1, on the Transport kind (4a)
    const TABLES = ["teaching_groups", "teaching_group_sections", "teaching_assignments", "responsibility_assignments"] as const;
    type Table = (typeof TABLES)[number];
    type Fixture = Record<Table, string> & {
      session: string;
      level4: string;
      sectionA: string;
      mathsCs: string;
      mathsGroup: string;
      staff: string;
    };
    const fx = {} as { s1: Fixture; s2: Fixture; s1Next: string; tsec: string; remedial: string; closedGroup: string; remedialAssignment: string };

    async function refusedWith(userId: string, sql: string, params: unknown[], pattern: RegExp) {
      await expect(asUser(userId, (c) => c.query(sql, params))).rejects.toThrow(pattern);
    }
    /** The HINT a refusal carries, which the screens put into words. */
    async function hintOf(userId: string, sql: string, params: unknown[]): Promise<string | undefined> {
      try {
        await asUser(userId, (c) => c.query(sql, params));
      } catch (e) {
        return (e as { hint?: string }).hint;
      }
      return undefined;
    }
    const id = async (sql: string, params: unknown[]) => one(await client.query<{ id: string }>(sql, params)).id;
    /** The open whole-section groups of one Section, by subject. */
    async function openGroupsOf(section: string): Promise<string[]> {
      const res = await client.query<{ name: string }>(
        `select sj.name from teaching_groups g
           join teaching_group_sections gs on gs.teaching_group_id = g.id
           join subjects sj on sj.id = g.subject_id
          where gs.section_id = $1 and g.kind = 'whole_section' and g.closed_on is null
          order by sj.name`,
        [section],
      );
      return res.rows.map((r) => r.name);
    }

    beforeAll(async () => {
      for (const [key, school, user] of [
        ["s1", S1, TPRI],
        ["s2", S2, P2],
      ] as const) {
        const session = await id("select id from academic_sessions where school_id = $1 and name = '2026-27'", [school]);
        const level4 = await id("select id from class_levels where school_id = $1 and standard_level = 4", [school]);
        const sectionA = await id("select id from sections where school_id = $1 and class_level_id = $2 and name = 'A'", [
          school,
          level4,
        ]);
        const mathsCs = await id(
          `select cs.id from class_subjects cs join subjects sj on sj.id = cs.subject_id
            where cs.school_id = $1 and cs.class_level_id = $2 and cs.session_id = $3 and sj.name = 'Mathematics'`,
          [school, level4, session],
        );
        // Made by the trigger when the step-3 block set Mathematics for Class IV.
        const mathsGroup = await id(
          `select g.id from teaching_groups g join teaching_group_sections gs on gs.teaching_group_id = g.id
            where g.class_subject_id = $1 and gs.section_id = $2 and g.kind = 'whole_section' and g.closed_on is null`,
          [mathsCs, sectionA],
        );
        const sectionRow = await id("select id from teaching_group_sections where teaching_group_id = $1", [mathsGroup]);
        const staff = await id("select id from staff where user_id = $1 and school_id = $2", [user, school]);
        const assignment = await id(
          `insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from)
           values ($1, $2, $3, '2026-04-01') returning id`,
          [school, staff, mathsGroup],
        );
        const classTeacher = await id(
          `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
           values ($1, $2, 'class_teacher', $3, '2026-04-01') returning id`,
          [school, staff, sectionA],
        );
        fx[key] = {
          teaching_groups: mathsGroup,
          teaching_group_sections: sectionRow,
          teaching_assignments: assignment,
          responsibility_assignments: classTeacher,
          session,
          level4,
          sectionA,
          mathsCs,
          mathsGroup,
          staff,
        };
      }
      fx.s1Next = await id("select id from academic_sessions where school_id = $1 and name = '2027-28'", [S1]);
      fx.tsec = await id("select id from staff where user_id = $1", [TSEC]);
      // School 1's own responsibility, and a custom group with a teacher, and
      // one that has already closed.
      await client.query(
        "insert into vocab (school_id, domain, code, label, sort_order) values ($1, 'responsibility', 'hod', 'Head of department', 2)",
        [S1],
      );
      fx.remedial = await id(
        `insert into teaching_groups (school_id, session_id, subject_id, kind, name)
         values ($1, $2, (select subject_id from class_subjects where id = $3), 'custom', 'Remedial Mathematics') returning id`,
        [S1, fx.s1.session, fx.s1.mathsCs],
      );
      await client.query(
        "insert into teaching_group_sections (school_id, teaching_group_id, session_id, section_id) values ($1, $2, $3, $4)",
        [S1, fx.remedial, fx.s1.session, fx.s1.sectionA],
      );
      fx.remedialAssignment = await id(
        "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-07-01') returning id",
        [S1, fx.tsec, fx.remedial],
      );
      fx.closedGroup = await id(
        `insert into teaching_groups (school_id, session_id, subject_id, kind, name, closed_on)
         values ($1, $2, (select subject_id from class_subjects where id = $3), 'custom', 'Old batch', '2026-06-30') returning id`,
        [S1, fx.s1.session, fx.s1.mathsCs],
      );
    });

    // The remedial group draws from IV-A, so while TSEC teaches it she reaches
    // its children too (#64). The blocks below rely on TSEC teaching 7-A
    // alone, so her assignment goes again (on the owner connection; the API
    // deletes none).
    afterAll(async () => {
      await client.query("delete from teaching_assignments where id = $1", [fx.remedialAssignment]);
    });

    it("every member of staff reads their own school's groups, assignments and responsibilities, and none of another's", async () => {
      for (const uid of [ADM, P1, TPRI, TSEC, OFF, CNS, CUST]) {
        for (const table of TABLES) {
          const seen = await visibleIds(uid, table);
          expect(seen, `${uid} reads ${table}`).toContain(fx.s1[table]);
          expect(seen, `${uid} reads another school's ${table}`).not.toContain(fx.s2[table]);
        }
      }
      for (const table of TABLES) {
        const seen = await visibleIds(P2, table);
        expect(seen, `school 2's principal reads ${table}`).toContain(fx.s2[table]);
        expect(seen, `school 2's principal reads school 1's ${table}`).not.toContain(fx.s1[table]);
      }
    });

    it("parents read none of it; anon and the service role hold no grant", async () => {
      for (const uid of [PAR, GPAR, GPAR2, GPAR3, GPAR4]) {
        for (const table of TABLES) {
          expect(await visibleIds(uid, table), `${uid} reads ${table}`).toHaveLength(0);
        }
      }
      for (const role of ["anon", "service_role"]) {
        for (const table of TABLES) {
          await expectDenied(role, `select id from ${table}`);
        }
      }
    });

    it("only the admin writes: everyone else is refused, and nobody deletes (no grant)", async () => {
      const inserts: Array<[Table, string, unknown[]]> = [
        [
          "teaching_groups",
          "insert into teaching_groups (school_id, session_id, subject_id, kind, name) values ($1, $2, (select subject_id from class_subjects where id = $3), 'custom', 'Smuggled')",
          [S1, fx.s1.session, fx.s1.mathsCs],
        ],
        [
          "teaching_group_sections",
          "insert into teaching_group_sections (school_id, teaching_group_id, session_id, section_id) values ($1, $2, $3, $4)",
          [S1, fx.closedGroup, fx.s1.session, fx.s1.sectionA],
        ],
        [
          "teaching_assignments",
          "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-04-01')",
          [S1, fx.tsec, fx.s1.mathsGroup],
        ],
        [
          "responsibility_assignments",
          // A responsibility with no Section: 4-A already has its one Class
          // teacher, so a second would be refused for the admin too (#64).
          "insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, 'examination_duty', '2026-04-01')",
          [S1, fx.tsec],
        ],
      ];
      for (const uid of [P1, OFF, CNS, TPRI, TSEC, CUST, PAR]) {
        for (const [table, sql, params] of inserts) {
          await expect(asUser(uid, (c) => c.query(sql, params)), `${uid} inserts into ${table}`).rejects.toThrow(
            /row-level security/i,
          );
        }
        await asUser(uid, async (c) => {
          for (const table of ["teaching_groups", "teaching_assignments", "responsibility_assignments"] as const) {
            const upd = await c.query(`update ${table} set updated_at = now() where id = $1`, [fx.s1[table]]);
            expect(upd.rowCount, `${uid} updates ${table}`).toBe(0);
          }
        });
      }
      await asUser(ADM, async (c) => {
        for (const [table, sql, params] of inserts) {
          const res = await c.query(`${sql} returning id`, params);
          expect(res.rowCount, `admin inserts into ${table}`).toBe(1);
        }
      });
      for (const uid of [ADM, P1]) {
        for (const table of TABLES) {
          await refusedWith(uid, `delete from ${table} where id = $1`, [fx.s1[table]], /permission denied/i);
        }
      }
      // Nor across the wall.
      await refusedWith(
        ADM,
        "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-04-01')",
        [S2, fx.s2.staff, fx.s2.mathsGroup],
        /row-level security/i,
      );
    });

    it("sync made Mathematics for IV-A by itself, once, and running it again changes nothing", async () => {
      expect(await openGroupsOf(fx.s1.sectionA)).toEqual(["Mathematics"]);
      await client.query("select public.sync_section_teaching($1)", [fx.s1.sectionA]);
      await client.query("select public.sync_section_teaching($1)", [fx.s1.sectionA]);
      expect(await openGroupsOf(fx.s1.sectionA)).toEqual(["Mathematics"]);
      const all = await client.query(
        "select count(*)::int as n from teaching_groups where class_subject_id = $1 and kind = 'whole_section'",
        [fx.s1.mathsCs],
      );
      expect(one(all).n).toBe(1);
    });

    it("a new Section of the Class gets its whole-section groups; a subject newly set to the whole Section reaches every Section", async () => {
      await asUser(ADM, async (c) => {
        const b = one(
          await c.query<{ id: string }>(
            "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'B') returning id",
            [S1, fx.s1.session, fx.s1.level4],
          ),
        ).id;
        expect(await openGroupsOf(b)).toEqual(["Mathematics"]);
        await c.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to) values ($1, $2, $3, (select id from subjects where school_id = $1 and name = 'Sanskrit'), 'whole_section')",
          [S1, fx.s1.session, fx.s1.level4],
        );
        expect(await openGroupsOf(fx.s1.sectionA)).toEqual(["Mathematics", "Sanskrit"]);
        expect(await openGroupsOf(b)).toEqual(["Mathematics", "Sanskrit"]);
      });
    });

    it("a subject switched to chosen-by-each-child closes its groups and ends their open assignments; switched back, a new group opens", async () => {
      await asUser(ADM, async (c) => {
        await c.query("update class_subjects set taught_to = 'by_choice', choice_block = 'Elective' where id = $1", [
          fx.s1.mathsCs,
        ]);
        const closed = one(
          await c.query<{ closed_on: string | null }>("select closed_on from teaching_groups where id = $1", [fx.s1.mathsGroup]),
        );
        expect(closed.closed_on).not.toBeNull();
        const ended = one(
          await c.query<{ valid_to: string | null }>("select valid_to from teaching_assignments where id = $1", [
            fx.s1.teaching_assignments,
          ]),
        );
        expect(ended.valid_to).not.toBeNull();
        expect(await openGroupsOf(fx.s1.sectionA)).toEqual([]);
        // The custom group is never touched.
        const remedial = one(
          await c.query<{ closed_on: string | null }>("select closed_on from teaching_groups where id = $1", [fx.remedial]),
        );
        expect(remedial.closed_on).toBeNull();

        await c.query("update class_subjects set taught_to = 'whole_section', choice_block = null where id = $1", [fx.s1.mathsCs]);
        expect(await openGroupsOf(fx.s1.sectionA)).toEqual(["Mathematics"]);
        const groups = await c.query<{ id: string; closed_on: string | null }>(
          "select id, closed_on from teaching_groups where class_subject_id = $1 order by created_at",
          [fx.s1.mathsCs],
        );
        expect(groups.rows.map((g) => g.closed_on !== null)).toEqual([true, false]);
      });
    });

    it("removing a subject from a Class closes a group with no assignments, and is refused while one has any: subject_in_use", async () => {
      // School 2's Mathematics has an assignment on record (beforeAll): refused, even on the owner connection.
      await client.query("begin");
      try {
        await expect(client.query("delete from class_subjects where id = $1", [fx.s2.mathsCs])).rejects.toMatchObject({
          hint: "subject_in_use",
        });
      } finally {
        await client.query("rollback");
      }
      expect(await hintOf(ADM, "delete from class_subjects where id = $1", [fx.s1.mathsCs])).toBe("subject_in_use");
      // Class IV's Sanskrit group has no teacher yet: its row can go, and the group closes rather than vanishing.
      await asUser(ADM, async (c) => {
        const cs = one(
          await c.query<{ id: string }>(
            "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to) values ($1, $2, $3, (select id from subjects where school_id = $1 and name = 'Sanskrit'), 'whole_section') returning id",
            [S1, fx.s1.session, fx.s1.level4],
          ),
        ).id;
        const group = one(await c.query<{ id: string }>("select id from teaching_groups where class_subject_id = $1", [cs])).id;
        await c.query("delete from class_subjects where id = $1", [cs]);
        const left = one(
          await c.query<{ closed_on: string | null; class_subject_id: string | null }>(
            "select closed_on, class_subject_id from teaching_groups where id = $1",
            [group],
          ),
        );
        expect(left.closed_on).not.toBeNull();
        expect(left.class_subject_id).toBeNull();
      });
    });

    it("the groups' rules: group_needs_name, group_moves, group_closed, assignment_moves", async () => {
      expect(
        await hintOf(
          ADM,
          "insert into teaching_groups (school_id, session_id, subject_id, kind) values ($1, $2, (select subject_id from class_subjects where id = $3), 'custom')",
          [S1, fx.s1.session, fx.s1.mathsCs],
        ),
      ).toBe("group_needs_name");
      expect(await hintOf(ADM, "update teaching_groups set session_id = $1 where id = $2", [fx.s1Next, fx.remedial])).toBe(
        "group_moves",
      );
      expect(await hintOf(ADM, "update teaching_groups set kind = 'whole_section', name = null where id = $1", [fx.remedial])).toBe(
        "group_moves",
      );
      expect(
        await hintOf(
          ADM,
          "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-07-01')",
          [S1, fx.tsec, fx.closedGroup],
        ),
      ).toBe("group_closed");
      expect(
        await hintOf(ADM, "update teaching_assignments set staff_id = $1 where id = $2", [fx.tsec, fx.s1.teaching_assignments]),
      ).toBe("assignment_moves");
      expect(
        await hintOf(ADM, "update teaching_assignments set teaching_group_id = $1 where id = $2", [fx.remedial, fx.s1.teaching_assignments]),
      ).toBe("assignment_moves");
      // A whole-section group's name stays empty whatever is written.
      const named = await asUser(ADM, (c) =>
        c.query<{ name: string | null }>("update teaching_groups set name = 'Maths' where id = $1 returning name", [fx.s1.mathsGroup]),
      );
      expect(one(named).name).toBeNull();
      // Dates: an assignment cannot end before it began; one teacher is on a group once at a time.
      await refusedWith(ADM, "update teaching_assignments set valid_to = '2026-03-01' where id = $1", [fx.s1.teaching_assignments], /teaching_assignments_dates_check/);
      await refusedWith(
        ADM,
        "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-05-01')",
        [S1, fx.s1.staff, fx.s1.mathsGroup],
        /teaching_assignments_open_uq/,
      );
    });

    it("closing a group ends its open assignments on that day, and the group can then be given no teacher", async () => {
      await asUser(ADM, async (c) => {
        await c.query("update teaching_groups set closed_on = '2026-09-30' where id = $1", [fx.remedial]);
        const ended = one(
          await c.query<{ valid_to: string }>("select valid_to::text from teaching_assignments where id = $1", [fx.remedialAssignment]),
        );
        expect(ended.valid_to).toBe("2026-09-30");
        await expect(
          c.query(
            "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-10-01')",
            [S1, fx.s1.staff, fx.remedial],
          ),
        ).rejects.toMatchObject({ hint: "group_closed" });
      });
    });

    it("the responsibilities' rules: responsibility_unknown, class_teacher_needs_section, responsibility_moves", async () => {
      expect(
        await hintOf(
          ADM,
          "insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, 'nonsense', '2026-04-01')",
          [S1, fx.tsec],
        ),
      ).toBe("responsibility_unknown");
      expect(
        await hintOf(
          ADM,
          "insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, 'class_teacher', '2026-04-01')",
          [S1, fx.tsec],
        ),
      ).toBe("class_teacher_needs_section");
      // The co-class teacher is retired (#198): Rahat no longer knows the code.
      expect(
        await hintOf(
          ADM,
          "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'co_class_teacher', $3, '2026-04-01')",
          [S1, fx.tsec, fx.s1.sectionA],
        ),
      ).toBe("responsibility_unknown");
      expect(
        await hintOf(ADM, "update responsibility_assignments set staff_id = $1 where id = $2", [fx.tsec, fx.s1.responsibility_assignments]),
      ).toBe("responsibility_moves");
      expect(
        await hintOf(ADM, "update responsibility_assignments set code = 'co_class_teacher' where id = $1", [fx.s1.responsibility_assignments]),
      ).toBe("responsibility_moves");
      expect(
        await hintOf(ADM, "update responsibility_assignments set section_id = null where id = $1", [fx.s1.responsibility_assignments]),
      ).toBe("responsibility_moves");
      // A Section has one Class teacher at a time (the owner, 3 October 2026):
      // a second on overlapping dates is refused, and a handover from the day
      // after the first one ends is accepted.
      expect(
        await hintOf(
          ADM,
          "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'class_teacher', $3, '2026-10-01')",
          [S1, fx.tsec, fx.s1.sectionA],
        ),
      ).toBe("class_teacher_taken");
      await inTx(async (as) => {
        await as(ADM);
        // Ending one: the row stays, dated.
        const ended = await client.query<{ valid_to: string }>(
          "update responsibility_assignments set valid_to = '2026-09-30' where id = $1 returning valid_to::text",
          [fx.s1.responsibility_assignments],
        );
        expect(one(ended).valid_to).toBe("2026-09-30");
        expect(
          await attempt(
            "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'class_teacher', $3, '2026-09-30')",
            [S1, fx.tsec, fx.s1.sectionA],
          ),
        ).toMatchObject({ hint: "class_teacher_taken" });
        expect(
          await attempt(
            "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'class_teacher', $3, '2026-10-01')",
            [S1, fx.tsec, fx.s1.sectionA],
          ),
        ).toBeNull();
      });
    });

    it("a school's own responsibility is accepted once the admin has added it, and only in that school", async () => {
      const ok = await asUser(ADM, (c) =>
        c.query(
          "insert into responsibility_assignments (school_id, staff_id, code, subject_id, valid_from) values ($1, $2, 'hod', (select subject_id from class_subjects where id = $3), '2026-04-01') returning id",
          [S1, fx.tsec, fx.s1.mathsCs],
        ),
      );
      expect(ok.rowCount).toBe(1);
      await client.query("begin");
      try {
        await expect(
          client.query(
            "insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, 'hod', '2026-04-01')",
            [S2, fx.s2.staff],
          ),
        ).rejects.toMatchObject({ hint: "responsibility_unknown" });
      } finally {
        await client.query("rollback");
      }
    });

    it("teaches_group: true for the teacher with a current assignment, false for everyone else and across the wall", async () => {
      const asks = async (uid: string, group: string) =>
        one(await asUser(uid, (c) => c.query<{ t: boolean }>("select public.teaches_group($1) as t", [group]))).t;
      expect(await asks(TPRI, fx.s1.mathsGroup)).toBe(true);
      expect(await asks(TSEC, fx.s1.mathsGroup)).toBe(false);
      expect(await asks(TSEC, fx.remedial)).toBe(true);
      expect(await asks(ADM, fx.s1.mathsGroup)).toBe(false);
      expect(await asks(P2, fx.s1.mathsGroup)).toBe(false);
      expect(await asks(P2, fx.s2.mathsGroup)).toBe(true);
      expect(await asks(TPRI, fx.s2.mathsGroup)).toBe(false);
      // Once the assignment has ended, no longer.
      await client.query("begin");
      try {
        await client.query("update teaching_assignments set valid_to = '2026-09-30' where id = $1", [fx.s1.teaching_assignments]);
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: TPRI, role: "authenticated" })]);
        const after = one(await client.query<{ t: boolean }>("select public.teaches_group($1) as t", [fx.s1.mathsGroup]));
        expect(after.t).toBe(false);
      } finally {
        await client.query("rollback");
      }
    });

    it("an empty Section still goes, and takes its own whole-section groups; one with a teacher or a Class teacher on record stays", async () => {
      await asUser(ADM, async (c) => {
        const b = one(
          await c.query<{ id: string }>(
            "insert into sections (school_id, session_id, class_level_id, name) values ($1, $2, $3, 'B') returning id",
            [S1, fx.s1.session, fx.s1.level4],
          ),
        ).id;
        const made = await c.query<{ id: string }>(
          "select g.id from teaching_groups g join teaching_group_sections gs on gs.teaching_group_id = g.id where gs.section_id = $1",
          [b],
        );
        expect(made.rowCount).toBe(1);
        expect((await c.query("delete from sections where id = $1", [b])).rowCount).toBe(1);
        expect((await c.query("select 1 from teaching_groups where id = $1", [one(made).id])).rowCount).toBe(0);
      });
      await refusedWith(ADM, "delete from sections where id = $1", [fx.s1.sectionA], /violates foreign key/i);
    });
  });

  // ── events ledger: write-only through the API, append-only, DB history ──────
  // Migration 20260801220000 dropped events_member_read and revoked the SELECT
  // grant, so no signed-in member reads the ledger at all — the cross-school
  // read case that used to sit here has no subject left. What a member may
  // still do is APPEND, which is the next case; the read wall itself is pinned
  // in the "events ledger is write-only" block below.
  it("a member can append an event to their own school but not another (WITH CHECK)", async () => {
    const ok = await asUser(P1, (c) =>
      c.query(
        `insert into events (school_id, entity_type, action) values ($1, 'student', 'student.updated')`,
        [S1],
      ),
    );
    expect(ok.rowCount).toBe(1);
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into events (school_id, entity_type, action) values ($1, 'student', 'student.updated')`,
          [S2],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  // The trigger floor must hold for EVERY role — including the owning superuser
  // that runs migrations, which bypasses BOTH grants and RLS. We deliberately do
  // NOT switch roles here: the bare connection is the table owner, so the grant
  // and the no-mutation-policy give it no resistance — only the trigger can stop
  // it. (authenticated/service_role are additionally blocked a layer earlier by
  // the missing update/delete grant.) This proves history can't be rewritten
  // even from a raw, fully-privileged psql session.
  it("an events UPDATE is rejected even for the owning (superuser) connection", async () => {
    await client.query("begin");
    try {
      await expect(
        client.query("update events set action = 'tampered' where id = $1", [s.evtS1]),
      ).rejects.toThrow(/append-only/i);
    } finally {
      await client.query("rollback");
    }
  });

  it("an events DELETE is rejected even for the owning (superuser) connection", async () => {
    await client.query("begin");
    try {
      await expect(
        client.query("delete from events where id = $1", [s.evtS1]),
      ).rejects.toThrow(/append-only/i);
    } finally {
      await client.query("rollback");
    }
  });

  // B6 / red-team #4: a correction can't silently erase the prior value, even
  // if it bypasses the app entirely. A raw UPDATE/DELETE on marks/attendance
  // fires the DB history trigger, which writes the pre-change row to events.
  it("a raw UPDATE on a mark writes its prior value into events", async () => {
    await client.query("begin");
    try {
      // No app, no recordEvent — a bare SQL correction.
      await client.query("update marks set obtained_marks = 5 where id = $1", [s.mrkPriA]);
      const ev = await client.query<{ payload: { obtained_marks: unknown } }>(
        `select payload from events
         where entity_type = 'mark' and entity_id = $1 and action = 'mark.superseded'`,
        [s.mrkPriA],
      );
      expect(ev.rows.length).toBeGreaterThan(0);
      // insMark seeds obtained_marks = 80 — the prior value is preserved.
      expect(Number(one(ev).payload.obtained_marks)).toBe(80);
    } finally {
      await client.query("rollback");
    }
  });

  it("a raw DELETE on an attendance row writes the deleted row into events", async () => {
    await client.query("begin");
    try {
      await client.query("delete from attendance where id = $1", [s.attPriA]);
      const ev = await client.query(
        `select id from events
         where entity_type = 'attendance' and entity_id = $1 and action = 'attendance.deleted'`,
        [s.attPriA],
      );
      expect(ev.rows.length).toBeGreaterThan(0);
    } finally {
      await client.query("rollback");
    }
  });

  // ── the events ledger is WRITE-ONLY through the API (F1 ledger leg, F26) ─────
  // This block used to prove the ledger's read was DIVISION-scoped for
  // mark/attendance (20260720120000). Migration 20260801220000 goes
  // further and removes the read entirely: events_member_read is dropped and the
  // SELECT grant revoked, so no signed-in identity — of any role, in any
  // division, in any school — reads the ledger back through the API.
  //
  // Two reasons, both product rulings rather than plumbing. State, not pace: the
  // ledger's created_at + actor_id on academic events is the one surface that
  // would let an administrator reconstruct a teacher's work timing. And ADR
  // 0012's Phase-2 blocker: a non-staff parent model means no membership kind
  // should inherit a school-wide audit read by default. Nothing in the product
  // reads events (recordEvent in lib/events.ts inserts and never selects), so
  // the read comes off before a UI grows to depend on it.
  //
  // The append-only floor and the history triggers are UNCHANGED — the audit
  // still records every prior value; this governs only who may read it back.
  // service_role and the owner connection still see the whole ledger.
  describe("events ledger is write-only through the API", () => {
    // Seeded via the owner connection (bypasses RLS) so the assertions below
    // exercise the WALL rather than an empty table. Every one of these rows is
    // exactly what an administrator would want to read back: a mark's prior
    // value, an attendance timing, a child's name.
    const seeded: string[] = [];

    beforeAll(async () => {
      const seedEvent = async (
        entityType: string,
        entityId: string,
        action: string,
        payload: Record<string, unknown>,
      ): Promise<string> =>
        one(
          await client.query<{ id: string }>(
            `insert into events (school_id, entity_type, entity_id, action, payload)
             values ($1, $2, $3, $4, $5::jsonb) returning id`,
            [S1, entityType, entityId, action, JSON.stringify(payload)],
          ),
        ).id;

      // A primary and a secondary mark event, and the same for attendance —
      // the academic rows whose read used to be division-scoped.
      seeded.push(
        await seedEvent("mark", s.mrkPriA, "mark.recorded", {
          assessment_id: s.asmPriA,
          student_id: s.stuPriA,
          division: "primary",
        }),
        await seedEvent("mark", s.mrkSec, "mark.recorded", {
          assessment_id: s.asmSec,
          student_id: s.stuSec,
          division: "secondary",
        }),
        await seedEvent("attendance", s.attPriB, "attendance.recorded", {
          section_id: s.secPriB,
          student_id: s.stuPriB,
          day: "2026-05-02",
          division: "primary",
        }),
        await seedEvent("attendance", s.attSec, "attendance.recorded", {
          section_id: s.secSec,
          student_id: s.stuSec,
          day: "2026-05-02",
          division: "secondary",
        }),
        // A trigger-shaped superseded event: to_jsonb(old) carries BOTH the
        // division and the sensitive value — the prior mark itself.
        await seedEvent("mark", s.mrkSec, "mark.superseded", {
          id: s.mrkSec,
          school_id: S1,
          division: "secondary",
          obtained_marks: 80,
          status: "submitted",
        }),
        // A 'mark' event with NO division key (a legacy/malformed shape) — under
        // the old policy this failed closed to a teacher and open to a
        // privileged role. Now it is invisible to both.
        await seedEvent("mark", s.mrkPriA, "mark.recorded", {
          assessment_id: s.asmPriA,
          student_id: s.stuPriA,
        }),
        // A whole-Section "mark everyone present" event: an entity type the
        // old policy left school-wide readable. That widest case is closed too.
        await seedEvent("section", s.secSec, "attendance.bulk_present", {
          section_id: s.secSec,
          day: "2026-05-02",
          count: 3,
        }),
      );
    });

    it("every seeded identity — every role, both schools — reads zero events", async () => {
      // The rows genuinely exist: the wall, not an empty table, is what the
      // assertion below is measuring.
      const total = one(
        await client.query<{ n: number }>(
          "select count(*)::int as n from events where school_id = $1",
          [S1],
        ),
      );
      expect(total.n).toBeGreaterThanOrEqual(seeded.length);

      // With the SELECT grant revoked the read is refused one layer BELOW RLS:
      // Postgres rejects the command outright rather than filtering it to zero
      // rows, which is the stronger floor — a future policy mistake cannot
      // re-open it on its own.
      const identities = [P1, TPRI, TSEC, OFF, CNS, PAR, P2] as const;
      const denied: string[] = [];
      const leaked: string[] = [];
      for (const uid of identities) {
        try {
          const res = await asUser(uid, (c) =>
            c.query<{ id: string }>("select id from events"),
          );
          leaked.push(`${uid} read ${res.rows.length} events row(s)`);
        } catch (err) {
          const message = (err as Error).message;
          if (!/permission denied for table events/i.test(message)) throw err;
          denied.push(uid);
        }
      }
      expect(leaked, "no signed-in identity may read the events ledger").toEqual([]);
      expect(denied).toEqual([...identities]);
    });

    it("the owner connection still reads the ledger — the audit trail is kept, not destroyed", async () => {
      // Revoking the API read must not be mistaken for deleting the history.
      // service_role (bypassrls) and the owner connection — where support and
      // the future provenance surface do their work — still see every row.
      const rows = await client.query<{ id: string }>(
        "select id from events where school_id = $1",
        [S1],
      );
      expect(rows.rows.map((r) => r.id)).toEqual(expect.arrayContaining(seeded));
    });
  });

  // ── the paperwork pipeline is parked (#210) ──────────────────────────────────
  // The owner cut the paperwork pipeline off from Rahat on 2 October 2026, and
  // migration 20261002120000 took away every right on its five tables and its
  // commit. The tables and their rules stay, for when it returns (the hidden
  // split their rows carried went in 20261004120000).
  describe("the paperwork pipeline is parked (#210)", () => {
    const PARKED = ["documents", "document_links", "verification_tasks", "identity_claims", "student_claims"] as const;

    it("nobody signed in reads, adds, changes or removes a row of its tables", async () => {
      for (const uid of [ADM, P1, OFF, CNS, TPRI, TSEC, P2, GPAR]) {
        for (const table of PARKED) {
          const denied = new RegExp(`permission denied for table ${table}`, "i");
          await expect(asUser(uid, (c) => c.query(`select id from ${table} limit 1`)), `${uid} reads ${table}`).rejects.toThrow(denied);
          await expect(asUser(uid, (c) => c.query(`insert into ${table} (school_id) values ($1)`, [S1])), `${uid} adds to ${table}`).rejects.toThrow(denied);
          await expect(asUser(uid, (c) => c.query(`update ${table} set school_id = school_id`)), `${uid} changes ${table}`).rejects.toThrow(denied);
          await expect(asUser(uid, (c) => c.query(`delete from ${table}`)), `${uid} removes from ${table}`).rejects.toThrow(denied);
        }
      }
    });

    it("no role but the owner holds any right on its tables, emptying them included", async () => {
      const can = async (role: string, table: string, right: string) =>
        one(
          await client.query<{ ok: boolean }>("select has_table_privilege($1, $2, $3) as ok", [role, `public.${table}`, right]),
        ).ok;
      for (const table of PARKED) {
        for (const role of ["anon", "authenticated", "service_role"]) {
          for (const right of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) {
            expect(await can(role, table, right), `${role} ${right} ${table}`).toBe(false);
          }
        }
      }
    });

    it("nobody can run its commit", async () => {
      for (const role of ["anon", "authenticated", "service_role"]) {
        const ok = one(
          await client.query<{ ok: boolean }>(
            "select has_function_privilege($1, 'public.commit_document_identity(uuid,uuid,text,text,uuid,uuid,text,jsonb,text)', 'execute') as ok",
            [role],
          ),
        ).ok;
        expect(ok, role).toBe(false);
      }
      await expect(
        asUser(OFF, (c) =>
          c.query("select public.commit_document_identity($1, $2, 'k', 'new', null, null, 'primary', '{}'::jsonb, null)", [S1, s.docS1]),
        ),
      ).rejects.toThrow(/permission denied for function commit_document_identity/i);
    });

  });

  // ── documents + document_links: school-scoped evidence & provenance edges ───
  it("an events row can cite a document in its school (source_document_id FK)", async () => {
    const ok = await asUser(P1, (c) =>
      c.query(
        `insert into events (school_id, entity_type, action, source_document_id)
         values ($1, 'document', 'document.ingested', $2)`,
        [S1, s.docS1],
      ),
    );
    expect(ok.rowCount).toBe(1);
  });

  // ── verification_tasks: the routed-doubt queue (ADR 0012, parent program P1) ─
  it("a raised doubt is never erased — DELETE is revoked for every app role", async () => {
    await expect(
      asUser(P1, (c) => c.query(`delete from verification_tasks where id = $1`, [s.vtS1])),
    ).rejects.toThrow(/permission denied/i);
  });

  // ── student_claims: the value-claims store (sticky notes, ADR 0012) ─────────
  it("the confirm floor: the staff verifier is school-pinned (composite FK)", async () => {
    // Below RLS: even the owner cannot record a verifier from another school.
    const p2StaffId = one(
      await client.query<{ id: string }>(`select id from staff where user_id = $1`, [P2]),
    ).id;
    await client.query("begin");
    try {
      await expect(
        client.query(
          `insert into student_claims (school_id, student_id, field, value, verified_by, verified_at, status)
           values ($1, $2, 'father_name', 'X', $3, now(), 'confirmed')`,
          [S1, s.stuPriA, p2StaffId],
        ),
      ).rejects.toThrow(/foreign key|violates|confirm_floor/i);
    } finally {
      await client.query("rollback");
    }
  });

  it("claim status is vocab-constrained; the guardian verifier must be same-school", async () => {
    await client.query("begin");
    try {
      await expect(
        client.query(
          `insert into student_claims (school_id, student_id, field, value, status)
           values ($1, $2, 'father_name', 'X', 'bogus')`,
          [S1, s.stuPriA],
        ),
      ).rejects.toThrow(/not a valid student_claim_status/i);
    } finally {
      await client.query("rollback");
    }
    await client.query("begin");
    try {
      // The confirm floor refuses ANY guardian verifier in Phase 1 (stricter
      // than the composite FK, which stays as the Phase-2 cross-school belt).
      await expect(
        client.query(
          `insert into student_claims (school_id, student_id, field, value, verified_by_guardian)
           values ($1, $2, 'father_name', 'X', $3)`,
          [S1, s.stuPriA, s.gdnS2],
        ),
      ).rejects.toThrow(/confirm_floor|foreign key|violates/i);
    } finally {
      await client.query("rollback");
    }
  });

  // ── commit_document_identity: the atomic commit under caller RLS ────────────
  const COMMIT_FIELDS = {
    full_name: {
      value: "NEW CHILD",
      confidence: 0.95,
      grounded: true,
      source: "document",
      status: "unconfirmed",
      source_region: { page: 1, box: { x: 0.1, y: 0.1, w: 0.3, h: 0.05 } },
    },
    date_of_birth: {
      value: "2017-03-09",
      confidence: 0.9,
      grounded: true,
      source: "document",
      status: "unconfirmed",
      source_region: null,
    },
    admission_no: {
      value: "ADM-777",
      confidence: 0.95,
      grounded: true,
      source: "document",
      status: "unconfirmed",
      source_region: null,
    },
    father_name: {
      value: "FATHER NAME",
      confidence: 0.9,
      grounded: true,
      source: "document",
      status: "unconfirmed",
      source_region: null,
    },
  };

  // Step 5a's signature: a new child takes the Class the office chose
  // (p_class_level_id, #84), or on the automatic path no Class yet, marked by
  // p_division (only a marker since the split went, 20261004120000), and is
  // admitted either way.
  const COMMIT_SQL = `select public.commit_document_identity(
    $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9
  ) as r`;

  function commitArgs(over: {
    mode?: string;
    studentId?: string | null;
    classLevelId?: string | null;
    division?: string | null;
    fields?: unknown;
    admissionNormalized?: string | null;
    commitKey?: string;
    schoolId?: string;
    documentId?: string;
  } = {}) {
    return [
      over.schoolId ?? S1,
      over.documentId ?? s.docStagedS1,
      over.commitKey ?? s.docStagedS1,
      over.mode ?? "new",
      over.studentId ?? null,
      over.classLevelId ?? null,
      over.division === undefined ? "primary" : over.division,
      JSON.stringify(over.fields ?? COMMIT_FIELDS),
      over.admissionNormalized === undefined ? "ADM-777" : over.admissionNormalized,
    ];
  }

  it("anon cannot even execute the commit function", async () => {
    await client.query("begin");
    try {
      await client.query("set local role anon");
      await expect(client.query(COMMIT_SQL, commitArgs())).rejects.toThrow(/permission denied/i);
    } finally {
      await client.query("rollback");
    }
  });

  it("route_target and status are constrained (CHECK + vocab trigger)", async () => {
    // Owner connection inside a rolled-back txn: constraint checks fire below RLS.
    await client.query("begin");
    try {
      await expect(
        client.query(
          `insert into verification_tasks (school_id, document_id, reason, route_target)
           values ($1, $2, 'no_key', 'whatsapp')`,
          [S1, s.docS1],
        ),
      ).rejects.toThrow(/check|violates/i);
    } finally {
      await client.query("rollback");
    }
    await client.query("begin");
    try {
      await expect(
        client.query(
          `insert into verification_tasks (school_id, document_id, reason, status)
           values ($1, $2, 'no_key', 'bogus')`,
          [S1, s.docS1],
        ),
      ).rejects.toThrow(/not a valid verification_task_status/i);
    } finally {
      await client.query("rollback");
    }
  });

  // ── consents: privileged-role only, cross-school, never-deletable ───────────
  it("principal / office / counselor read consents; a teacher does not", async () => {
    expect(await visibleIds(P1, "consents")).toContain(s.conS1);
    expect(await visibleIds(OFF, "consents")).toContain(s.conS1);
    expect(await visibleIds(CNS, "consents")).toContain(s.conS1);
    expect(await visibleIds(TPRI, "consents")).not.toContain(s.conS1);
  });

  it("a member reads their school's consents, never another school's", async () => {
    expect(await visibleIds(P1, "consents")).not.toContain(s.conS2);
    expect(await visibleIds(P2, "consents")).toContain(s.conS2);
    expect(await visibleIds(P2, "consents")).not.toContain(s.conS1);
  });

  it("a privileged member can record consent for own school, not another (WITH CHECK)", async () => {
    const ok = await asUser(OFF, (c) =>
      c.query(
        `insert into consents (school_id, student_id, purpose) values ($1, $2, 'photography')`,
        [S1, s.stuPriA],
      ),
    );
    expect(ok.rowCount).toBe(1);
    await expect(
      asUser(OFF, (c) =>
        c.query(
          `insert into consents (school_id, student_id, purpose) values ($1, $2, 'photography')`,
          [S2, s.stuS2],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a teacher cannot record consent", async () => {
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into consents (school_id, student_id, purpose) values ($1, $2, 'photography')`,
          [S1, s.stuPriA],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("withdrawal is an UPDATE stamp, allowed for a privileged member", async () => {
    const ok = await asUser(P1, (c) =>
      c.query(
        `update consents set withdrawn_at = now(), withdrawal_reason = 'parent asked' where id = $1`,
        [s.conS1],
      ),
    );
    expect(ok.rowCount).toBe(1);
  });

  it("a consent can never be deleted — the trigger blocks it even for the owner", async () => {
    await client.query("begin");
    try {
      await expect(
        client.query("delete from consents where id = $1", [s.conS1]),
      ).rejects.toThrow(/append-only/i);
    } finally {
      await client.query("rollback");
    }
  });

  // ── golden record: enrollments / guardians / student_guardians / identity_claims ─
  it("a member reads their school's golden-record rows, never another school's", async () => {
    const cases: Array<[string, string, string]> = [
      ["enrollments", s.enrPriA, s.enrS2],
      ["guardians", s.gdnS1, s.gdnS2],
      ["student_guardians", s.sgPriA, s.sgS2],
    ];
    for (const [table, ownKey, otherKey] of cases) {
      const ids = await visibleIds(P1, table);
      expect(ids, `P1 should see ${table} ${ownKey}`).toContain(ownKey);
      expect(ids, `P1 should NOT see ${table} ${otherKey}`).not.toContain(otherKey);
    }
  });

  it("a primary teacher sees every child's place", async () => {
    // Which Section each child is in is read school-wide by every member of
    // staff, like the child's name (step 5a; every member of staff finds any child since #64).
    const enr = await visibleIds(TPRI, "enrollments");
    expect(enr).toEqual(expect.arrayContaining([s.enrPriA, s.enrPriB, s.enrSec]));
    expect(enr).not.toContain(s.enrS2);
  });

  it("a teacher reads the family records of the children she teaches, not other families' (#64)", async () => {
    // TPRI teaches 3-A's English (stuPriA, guarded by gdnS1); TSEC teaches 7-A
    // (stuSec, whose pending link is to gdnS1c).
    const tpri = await visibleIds(TPRI, "guardians");
    expect(tpri).toContain(s.gdnS1);
    expect(tpri).not.toContain(s.gdnS1b);
    const tsec = await visibleIds(TSEC, "guardians");
    expect(tsec).toContain(s.gdnS1c);
    expect(tsec).not.toContain(s.gdnS1);
  });

  // ── guardians: staff-role read, privileged write, never deletable ────────────
  // Narrowed by 20260727120000 from the shipped `for all using (is_member(...))`
  // — under that one policy ANY member could insert, update and DELETE every
  // parent's name, phone and email. Same policy-shape bug ADR 0011 caught on
  // students. The six cases below pin each half of the new shape — including
  // both role arrays element by element, so dropping any one role from the
  // SELECT list or either write list fails a test rather than passing silently.
  it("a teacher can read the school's guardians but cannot insert or update one", async () => {
    // Read stays wide (a teacher needs a parent's phone number)…
    expect(await visibleIds(TPRI, "guardians")).toContain(s.gdnS1);
    // …while the write is privileged-only: the insert trips WITH CHECK…
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into guardians (school_id, full_name, phone)
           values ($1, 'Smuggled Parent', '9000000000')`,
          [S1],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
    // …and the update matches no row through USING.
    const upd = await asUser(TPRI, (c) =>
      c.query("update guardians set phone = '9111111111' where id = $1", [s.gdnS1]),
    );
    expect(upd.rowCount).toBe(0);
  });

  it("those the family rule reaches read a family's record: the principal, office, counsellor and admin every family (#64)", async () => {
    for (const uid of [P1, OFF, CNS, ADM, TPRI] as const) {
      expect(
        await visibleIds(uid, "guardians"),
        `user ${uid} must read the school's guardians`,
      ).toContain(s.gdnS1);
    }
  });

  it("only the office records the family (pupils.admit); the principal and counsellor read it and write nothing (#64)", async () => {
    const ins = await asUser(OFF, (c) =>
      c.query(`insert into guardians (school_id, full_name) values ($1, 'New Parent')`, [S1]),
    );
    expect(ins.rowCount).toBe(1);
    const upd = await asUser(OFF, (c) =>
      c.query("update guardians set phone = '9222222222' where id = $1", [s.gdnS1]),
    );
    expect(upd.rowCount).toBe(1);
    for (const uid of [P1, CNS, ADM, TPRI] as const) {
      await expect(
        asUser(uid, (c) => c.query(`insert into guardians (school_id, full_name) values ($1, 'New Parent')`, [S1])),
        uid,
      ).rejects.toThrow(/row-level security/i);
      const none = await asUser(uid, (c) =>
        c.query("update guardians set phone = '9222222222' where id = $1", [s.gdnS1]),
      );
      expect(none.rowCount, uid).toBe(0);
    }
  });

  it("no role can delete a guardian — no delete policy AND no delete grant", async () => {
    // 20260727120000 removed every DELETE policy but deliberately left the older
    // delete GRANT in place, so a delete matched zero rows. 20260801220000
    // revokes the grant too (F29): the command is now refused a layer below RLS,
    // so the floor no longer depends on nobody ever writing a delete policy.
    for (const uid of [P1, OFF, CNS, TPRI] as const) {
      await expect(
        asUser(uid, (c) =>
          c.query("delete from guardians where id = $1", [s.gdnS1]),
        ),
        `user ${uid} must not delete a guardian`,
      ).rejects.toThrow(/permission denied for table guardians/i);
    }
  });

  it("a member sees none of another school's guardians", async () => {
    const ids = await visibleIds(P2, "guardians");
    expect(ids).toContain(s.gdnS2);
    expect(ids).not.toContain(s.gdnS1);
  });

  it("a parent-role member sees no guardians (the read is staff-only)", async () => {
    // The staff-role check, not bare is_member, is what keeps a non-staff
    // membership kind out of the school's parent contact list.
    expect(await visibleIds(PAR, "guardians")).toHaveLength(0);
  });

  // ── the parent model, slice 1: identity, auth and read access ───────────────
  // The wall that makes a parent a first-class actor without making them a
  // member of the school. Migration 20260805120000 adds guardians.user_id,
  // is_guardian_of(), and exactly three SELECT policies — students,
  // student_guardians, and the parent's own guardians row. Everything else in
  // the schema must stay invisible, and nothing at all must be writable.
  //
  // GPAR guards stuPriA (school 1). GPAR2 guards stuPriB (school 1) AND stuS2
  // (school 2) — the multi-school family. Neither holds a staff row, which is
  // the load-bearing fact: every staff policy gates on is_member(), so a parent
  // fails all of them by construction rather than by a predicate someone
  // remembered to write.
  describe("parent model — a guardian with a login", () => {
    it("a parent reads their own child's students row", async () => {
      expect(await visibleIds(GPAR, "students")).toEqual([s.stuPriA]);
    });

    it("a parent sees NOTHING of a child in the same school they do not guard", async () => {
      // stuPriB is GPAR2's child, in GPAR's own school. The
      // is_guardian_of() predicate is per-STUDENT, not per-school, so school
      // membership buys a parent nothing.
      const ids = await visibleIds(GPAR, "students");
      expect(ids).not.toContain(s.stuPriB);
      expect(ids).not.toContain(s.stuSec);
    });

    it("a parent sees NOTHING of a child in another school", async () => {
      expect(await visibleIds(GPAR, "students")).not.toContain(s.stuS2);
    });

    it("a parent reads their own guardians row and no other guardian's", async () => {
      // The narrowest predicate in the migration: `user_id = auth.uid()`. Not
      // the school's contact list, and not the other parent of the same child.
      const ids = await visibleIds(GPAR, "guardians");
      expect(ids).toEqual([s.gdnS1]);
      expect(ids).not.toContain(s.gdnS1b); // another guardian, same school
      expect(ids).not.toContain(s.gdnS2); // another guardian, another school
    });

    it("a parent reads their own student_guardians link and no other family's", async () => {
      const ids = await visibleIds(GPAR, "student_guardians");
      expect(ids).toEqual([s.sgPriA]);
      expect(ids).not.toContain(s.sgPriB);
      expect(ids).not.toContain(s.sgS2);
    });

    it("a parent FAILS is_member() for their child's school — the negative that carries the design", async () => {
      // If this ever flipped, every staff policy in the schema would open to
      // parents at once: the events ledger, the documents extraction JSON, the
      // whole register. It is the single most load-bearing assertion in the block.
      const res = await asUser(GPAR, (c) =>
        c.query<{ member: boolean; staff_role: boolean }>(
          `select public.is_member($1) as member,
                  public.has_role($1, array['principal','office','counselor','teacher']) as staff_role`,
          [S1],
        ),
      );
      expect(one(res).member).toBe(false);
      expect(one(res).staff_role).toBe(false);
    });

    it("is_guardian_of is self-scoped — it answers about the CALLER, never about anyone else", async () => {
      // The caller is not a parameter (the is_member shape). A parent asking
      // about someone else's child gets false, and so does a staff member: the
      // function can only ever reveal the caller's own parenthood.
      const asParent = await asUser(GPAR, (c) =>
        c.query<{ own: boolean; other: boolean; cross: boolean }>(
          `select public.is_guardian_of($1, $2) as own,
                  public.is_guardian_of($1, $3) as other,
                  public.is_guardian_of($4, $5) as cross`,
          [S1, s.stuPriA, s.stuPriB, S2, s.stuS2],
        ),
      );
      expect(one(asParent).own).toBe(true);
      expect(one(asParent).other).toBe(false);
      expect(one(asParent).cross).toBe(false);

      const asPrincipal = await asUser(P1, (c) =>
        c.query<{ own: boolean }>(`select public.is_guardian_of($1, $2) as own`, [
          S1,
          s.stuPriA,
        ]),
      );
      expect(one(asPrincipal).own).toBe(false);
    });

    it("the scope limit holds: no marks, attendance, documents or verification tasks", async () => {
      // Slice 1 is IDENTITY ONLY. Each of these arrives with the surface that
      // needs it, each with its own reasoning — so a parent reading any of them
      // today would mean a policy was widened without one.
      for (const table of [
        "marks",
        "attendance",
        "enrollments",
        "student_health",
        "assessments",
        // Step 5a's records: a parent reads them only through the parent functions.
        "student_admissions",
        "subject_enrollments",
        "class_roster",
        "teaching_groups",
        "schools",
        "staff",
        // The school's set-up (step 3) is staff-only too.
        "academic_sessions",
        "session_terms",
        "class_levels",
        "sections",
        "subjects",
        "class_subjects",
        "school_settings",
      ] as const) {
        expect(
          await visibleIds(GPAR, table),
          `a parent must read no ${table} in slice 1`,
        ).toHaveLength(0);
      }
    });

    it("the scope limit holds on events too — refused a layer below RLS", async () => {
      // events has no SELECT grant for authenticated at all (20260801220000), so
      // the read is refused outright rather than filtered to zero rows. That is
      // the stronger floor, and it applies to a parent exactly as it does to
      // every staff role.
      await expect(
        asUser(GPAR, (c) => c.query("select id from events")),
      ).rejects.toThrow(/permission denied for table events/i);
    });

    it("a parent holds NO write anywhere — insert, update and delete all refused or empty", async () => {
      // No parent INSERT/UPDATE/DELETE policy exists in this slice; the
      // confirmation flow brings the first parent write, in its own slice.
      // Inserts trip deny-by-default WITH CHECK; updates and deletes match zero
      // rows through USING; where the GRANT was revoked the command is refused
      // outright, which is stronger still.

      // students: cannot rewrite their own child's register entry…
      const stuUpd = await asUser(GPAR, (c) =>
        c.query("update students set full_name = 'Rewritten' where id = $1", [s.stuPriA]),
      );
      expect(stuUpd.rowCount).toBe(0);
      // …nor delete it: since step 5a nobody signed in holds a delete grant
      // on students at all (#146), so the command is refused outright.
      await expect(
        asUser(GPAR, (c) => c.query("delete from students where id = $1", [s.stuPriA])),
      ).rejects.toThrow(/permission denied for table students/i);
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into students (school_id, full_name)
             values ($1, 'Smuggled Child')`,
            [S1],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);

      // guardians: not even their OWN row — a parent reads it, never edits it.
      const gdnUpd = await asUser(GPAR, (c) =>
        c.query("update guardians set phone = '9000000000' where id = $1", [s.gdnS1]),
      );
      expect(gdnUpd.rowCount).toBe(0);
      await expect(
        asUser(GPAR, (c) =>
          c.query(`insert into guardians (school_id, full_name) values ($1, 'Self Added')`, [S1]),
        ),
      ).rejects.toThrow(/row-level security/i);
      // The delete GRANT came off in 20260801220000 — refused, not merely empty.
      await expect(
        asUser(GPAR, (c) => c.query("delete from guardians where id = $1", [s.gdnS1])),
      ).rejects.toThrow(/permission denied for table guardians/i);

      // student_guardians: a parent cannot claim another child as their own.
      // Refused by whichever layer gets there first, and since slice 1f that is
      // the trigger, not the policy: gdnS1 carries a login, and a BEFORE ROW
      // trigger runs ahead of the RLS WITH CHECK. The write is refused either
      // way — what changed is the message, not the outcome — and the RLS wall
      // on this table is still proven directly by the two cases below, where
      // the link is unchanged so the trigger stands aside and the policy is
      // what yields zero rows.
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into student_guardians (school_id, student_id, guardian_id)
             values ($1, $2, $3)`,
            [S1, s.stuPriB, s.gdnS1],
          ),
        ),
      ).rejects.toThrow(
        /row-level security|only staff who admit children may link a child to a guardian carrying a login/i,
      );
      const sgUpd = await asUser(GPAR, (c) =>
        c.query("update student_guardians set relation = 'guardian' where id = $1", [s.sgPriA]),
      );
      expect(sgUpd.rowCount).toBe(0);
      const sgDel = await asUser(GPAR, (c) =>
        c.query("delete from student_guardians where id = $1", [s.sgPriA]),
      );
      expect(sgDel.rowCount).toBe(0);

      // The academic and claim tables a parent must not touch either.
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into marks (school_id, assessment_id, student_id, obtained_marks, status)
             values ($1, $2, $3, 100, 'submitted')`,
            [S1, s.asmPriA, s.stuPriA],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into attendance (school_id, section_id, student_id, day, status)
             values ($1, $2, $3, '2026-05-04', 'present')`,
            [S1, s.secPriA, s.stuPriA],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into student_claims (school_id, student_id, field, value, source)
             values ($1, $2, 'father_name', 'Parent Typed', 'staff')`,
            [S1, s.stuPriA],
          ),
        ),
      ).rejects.toThrow(/permission denied for table student_claims/i);
    });

    it("a parent with children at two schools sees exactly both, and nothing else", async () => {
      const students = await visibleIds(GPAR2, "students");
      expect([...students].sort()).toEqual([s.stuPriB, s.stuS2].sort());

      // Two guardian rows, one login — the shape the partial unique index
      // permits and the multi-child/multi-school ruling requires.
      const guardians = await visibleIds(GPAR2, "guardians");
      expect([...guardians].sort()).toEqual([s.gdnS1b, s.gdnS2].sort());

      const links = await visibleIds(GPAR2, "student_guardians");
      expect([...links].sort()).toEqual([s.sgPriB, s.sgS2].sort());

      // Being a parent in two schools is still not membership in either.
      const membership = await asUser(GPAR2, (c) =>
        c.query<{ s1: boolean; s2: boolean }>(
          `select public.is_member($1) as s1, public.is_member($2) as s2`,
          [S1, S2],
        ),
      );
      expect(one(membership).s1).toBe(false);
      expect(one(membership).s2).toBe(false);
    });

    it("one login holds at most one guardian row per school, but may span schools", async () => {
      // guardians_user_school_key, the partial unique index. The cross-school
      // pair already seeded proves the permitted half; a second row for GPAR2
      // inside school 1 proves the forbidden half.
      await expect(
        asUser(OFF, (c) =>
          c.query(
            `insert into guardians (school_id, full_name, user_id) values ($1, 'Duplicate', $2)`,
            [S1, GPAR2],
          ),
        ),
      ).rejects.toThrow(/duplicate key|guardians_user_school_key/i);

      // Many UNLINKED guardians remain fine — the index is partial, and every
      // guardian is unlinked until the school creates their account.
      const ins = await asUser(OFF, (c) =>
        c.query(`insert into guardians (school_id, full_name) values ($1, 'No Login Yet')`, [S1]),
      );
      expect(ins.rowCount).toBe(1);
    });

    it("the parent policies are ADDITIVE — the staff read surface is the family rule's", async () => {
      // The parent leg added nothing for staff: those the family rule reaches
      // for every child read BOTH school-1 guardian rows (including the one
      // carrying a login), and none of school 2's (#64).
      for (const uid of [P1, OFF, CNS] as const) {
        const ids = await visibleIds(uid, "guardians");
        expect(ids, `user ${uid} must still read gdnS1`).toContain(s.gdnS1);
        expect(ids, `user ${uid} must still read gdnS1b`).toContain(s.gdnS1b);
        expect(ids, `user ${uid} must not read another school's guardian`).not.toContain(s.gdnS2);
      }
      // And staff gained nothing from the parent leg: a principal is not a
      // guardian, so `user_id = auth.uid()` never matches for them.
      const p2 = await visibleIds(P2, "guardians");
      expect(p2).toContain(s.gdnS2);
      expect(p2).not.toContain(s.gdnS1);
      expect(p2).not.toContain(s.gdnS1b);
    });

    // ── slice 1c: unlink — taking a sign-in off a guardian record ─────────────
    // The undo for a link, and what the slice-2 account-creation UI was waiting
    // on. The action (app/actions/guardians.ts, unlinkParentAccount) clears
    // guardians.user_id and nothing else; these cases prove the three claims
    // that only a real database can settle:
    //
    //   1. clearing user_id genuinely removes the parent's read — it is not a
    //      cosmetic flag, it is the value all three parent policies key on;
    //   2. the guardian RECORD survives, so provenance is not deleted with the
    //      access, and the auth user is never touched;
    //   3. the clear stops at the school boundary — school A's removal cannot
    //      reach the same person's row at school B. The rows are separate by
    //      design, which is exactly why it is proven rather than assumed.
    describe("unlink — clearing user_id removes access", () => {
      // Re-stamp the JWT claims mid-transaction, so one transaction can act as
      // the school and then as the parent and see the write the school just
      // made. asUser() rolls back per call, which cannot show a before/after.
      const claimsAs = (uid: string) =>
        client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: uid, role: "authenticated" }),
        ]);

      const idsNow = async (table: string) =>
        (await client.query<{ id: string }>(`select id from ${table}`)).rows.map(
          (r) => r.id,
        );

      it("takes the parent from their child to zero rows, everywhere at once", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");

          await claimsAs(GPAR);
          expect(await idsNow("students")).toEqual([s.stuPriA]);

          // The school's own write, by the office (guardians_update: the family is
          // recorded by whoever admits children, #64).
          await claimsAs(OFF);
          const cleared = await client.query(
            `update guardians set user_id = null
              where id = $1 and school_id = $2 and user_id is not null`,
            [s.gdnS1, S1],
          );
          expect(cleared.rowCount).toBe(1);

          // All three parent policies key on guardians.user_id, so all three
          // close together. A partial close would be the dangerous outcome: a
          // parent who still reads the register entry of a child they no longer
          // guard.
          await claimsAs(GPAR);
          expect(await idsNow("students")).toEqual([]);
          expect(await idsNow("student_guardians")).toEqual([]);
          expect(await idsNow("guardians")).toEqual([]);
          const display = await client.query(
            "select * from public.parent_children_display()",
          );
          expect(display.rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("leaves the guardian record standing — the access goes, the provenance does not", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(OFF);
          await client.query(
            `update guardians set user_id = null where id = $1 and school_id = $2`,
            [s.gdnS1, S1],
          );

          // Still on the school's register, still carrying the family's name.
          const row = await client.query<{ id: string; full_name: string; user_id: string | null }>(
            `select id, full_name, user_id from guardians where id = $1`,
            [s.gdnS1],
          );
          expect(one(row).id).toBe(s.gdnS1);
          expect(one(row).full_name).toBeTruthy();
          expect(one(row).user_id).toBeNull();

          // And the login itself is untouched — unlink is never a user deletion.
          // Read as the owner: `authenticated` holds no grant on auth.users at
          // all, which is itself the point — no session the action runs in
          // could delete that row even if it tried.
          await client.query("reset role");
          const authUser = await client.query<{ id: string }>(
            `select id from auth.users where id = $1`,
            [GPAR],
          );
          expect(authUser.rowCount).toBe(1);
        } finally {
          await client.query("rollback");
        }
      });

      it("is a compare-and-set — a second removal matches nothing", async () => {
        // The zero-rows answer the action turns into "that parent doesn't have
        // a sign-in to remove", rather than reporting a removal twice.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(OFF);
          const first = await client.query(
            `update guardians set user_id = null
              where id = $1 and school_id = $2 and user_id is not null`,
            [s.gdnS1, S1],
          );
          expect(first.rowCount).toBe(1);
          const second = await client.query(
            `update guardians set user_id = null
              where id = $1 and school_id = $2 and user_id is not null`,
            [s.gdnS1, S1],
          );
          expect(second.rowCount).toBe(0);
        } finally {
          await client.query("rollback");
        }
      });

      it("stops at the school boundary — another school's principal matches nothing", async () => {
        // The action refuses this at its ownership pre-check; RLS refuses it a
        // layer below, which is the layer that has to hold if the action is
        // ever bypassed.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(P2);
          const res = await client.query(
            `update guardians set user_id = null where id = $1`,
            [s.gdnS1],
          );
          expect(res.rowCount).toBe(0);

          // And the link is genuinely still there.
          await claimsAs(GPAR);
          expect(await idsNow("students")).toEqual([s.stuPriA]);
        } finally {
          await client.query("rollback");
        }
      });

      it("unlinking at school A leaves the same person's access at school B intact", async () => {
        // GPAR2 is one login holding two guardian rows — gdnS1b in school 1,
        // gdnS2 in school 2 — which is what a family with children at two Rahat
        // schools is. School 1 removing their access must not touch school 2's
        // row: that row belongs to a tenant school 1 has no authority over.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");

          await claimsAs(GPAR2);
          expect((await idsNow("students")).sort()).toEqual(
            [s.stuPriB, s.stuS2].sort(),
          );

          await claimsAs(OFF);
          const cleared = await client.query(
            `update guardians set user_id = null
              where id = $1 and school_id = $2 and user_id is not null`,
            [s.gdnS1b, S1],
          );
          expect(cleared.rowCount).toBe(1);

          // School 1's child is gone; school 2's child is exactly as it was.
          // Seeing stuS2 at all requires is_guardian_of(S2, stuS2), which
          // requires the school-2 guardian row to still carry this login — so
          // this assertion proves the school-2 link survived, not merely that
          // some row is visible.
          await claimsAs(GPAR2);
          expect(await idsNow("students")).toEqual([s.stuS2]);
          expect(await idsNow("guardians")).toEqual([s.gdnS2]);
          expect(await idsNow("student_guardians")).toEqual([s.sgS2]);
        } finally {
          await client.query("rollback");
        }
      });
    });

    // ── slice 1b: parent_children_display(), the child-switcher projection ────
    // schools, Sections and places all gate on staff membership, which a parent
    // fails by design, so the school name and class label are unreachable
    // through the parent's row-level reads. The ruling was a scoped definer
    // projection rather than three more SELECT policies: four columns for the
    // caller's OWN children, and no argument to probe with.
    describe("parent_children_display — the display projection", () => {
      type DisplayRow = {
        student_id: string;
        school_id: string;
        school_name: string;
        class_label: string | null;
      };

      const displayFor = async (userId: string): Promise<DisplayRow[]> => {
        const res = await asUser(userId, (c) =>
          c.query<DisplayRow>("select * from public.parent_children_display()"),
        );
        return [...res.rows].sort((a, b) =>
          a.student_id.localeCompare(b.student_id),
        );
      };

      it("returns exactly the caller's own children, with the display strings", async () => {
        // The label is the child's place in the school's current session: the
        // Section's label, as lib/school/labels.ts writes it.
        expect(await displayFor(GPAR)).toEqual([
          {
            student_id: s.stuPriA,
            school_id: S1,
            school_name: "School One",
            class_label: "3-A",
          },
        ]);
      });

      it("gives a multi-school parent both children, each with its own school's name", async () => {
        // The row that carries the whole reason this function exists: two
        // children, two schools, and a switcher that must be able to tell them
        // apart. A child with no place this session is in the step-5a block.
        expect(await displayFor(GPAR2)).toEqual(
          [
            {
              student_id: s.stuPriB,
              school_id: S1,
              school_name: "School One",
              class_label: "3-B",
            },
            {
              student_id: s.stuS2,
              school_id: S2,
              school_name: "School Two",
              class_label: "3-A",
            },
          ].sort((a, b) => a.student_id.localeCompare(b.student_id)),
        );
      });

      it("gives a caller who guards nobody zero rows — staff included", async () => {
        // Definer means the function crosses is_member() deliberately; it is
        // self-scoped to auth.uid() that keeps it honest, not the policies. A
        // principal is not a guardian, so the projection is empty for them.
        for (const uid of [P1, OFF, TPRI, PAR, P2] as const) {
          expect(await displayFor(uid), `user ${uid} guards nobody`).toEqual([]);
        }
      });

      it("gives an authenticated connection with no JWT zero rows", async () => {
        // auth.uid() is null, so `g.user_id = null` matches nothing. A definer
        // function that fell open here would hand every child in every school
        // to any connection that forgot its claims.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          const res = await client.query(
            "select * from public.parent_children_display()",
          );
          expect(res.rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("cannot be executed by anon at all", async () => {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(
            client.query("select * from public.parent_children_display()"),
          ).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      });

      it("drops an archived child, exactly as both endpoints do", async () => {
        // The list endpoint, the single-child endpoint and this projection must
        // agree about which children exist.
        await client.query("begin");
        try {
          await client.query(
            "update students set archived_at = now() where id = $1",
            [s.stuPriA],
          );
          await client.query("set local role authenticated");
          await client.query(
            "select set_config('request.jwt.claims', $1, true)",
            [JSON.stringify({ sub: GPAR, role: "authenticated" })],
          );
          const res = await client.query(
            "select * from public.parent_children_display()",
          );
          expect(res.rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("takes no arguments — there is no identifier to probe with", async () => {
        // The is_guardian_of shape, one step stricter: not "the caller is not a
        // parameter" but "there is no parameter". A one-argument overload must
        // not exist for someone to reach for.
        const res = await client.query<{ n: string }>(
          `select count(*)::text as n from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname = 'parent_children_display'`,
        );
        expect(one(res).n).toBe("1");
        const args = await client.query<{ nargs: number }>(
          `select p.pronargs as nargs from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'parent_children_display'`,
        );
        expect(one(args).nargs).toBe(0);
      });
    });

    // ── parents' dashboard: parent_child_attendance(stu) ──────────────────────
    // The first thing a parent reads beyond their child's identity. `attendance`
    // gates on staff roles and stays closed to a parent (the scope-limit test
    // above still asserts zero rows); this definer function is the one door,
    // it opens on is_guardian_of() and nothing else, and it never carries
    // attendance.notes, which is the teacher's note about the child.
    describe("parent_child_attendance — a parent reads their own child's register", () => {
      type AttendanceRow = {
        day: string;
        status: string;
        class_label: string;
        section: string | null;
        subject: string | null;
        grade: number | null;
        academic_year: string;
      };

      const SQL =
        "select day::text, status, class_label, section, subject, grade, academic_year from public.parent_child_attendance($1)";

      const attendanceFor = async (userId: string, studentId: string) =>
        (await asUser(userId, (c) => c.query<AttendanceRow>(SQL, [studentId]))).rows;

      it("returns the caller's own child's rows, with the Section they were marked in", async () => {
        // Since step 5a, one row per day: class_label is the Section's label,
        // section its own name, subject empty (a day's mark has none), grade
        // the Class's level and academic_year the session's name.
        expect(await attendanceFor(GPAR, s.stuPriA)).toEqual([
          {
            day: "2026-05-01",
            status: "present",
            class_label: "3-A",
            section: "A",
            subject: null,
            grade: 3,
            academic_year: "2026-27",
          },
        ]);
      });

      it("says when a teacher set the mark, and nothing for a mark Rahat wrote (20261029120000)", async () => {
        // The fixture's mark of 1 May was written with no one signed in, as
        // the Rahat team or the sample data would, so it has no time. A
        // teacher's mark carries the time attendance_guard gave it, which in
        // one transaction is that transaction's now().
        await inTx(async (as) => {
          await as(TPRI);
          await client.query(
            `insert into attendance (school_id, section_id, student_id, day, status)
             values ($1, $2, $3, (now() at time zone 'Asia/Kolkata')::date, 'absent')`,
            [S1, s.secPriA, s.stuPriA],
          );
          await as(GPAR);
          const rows = await client.query<{ day: string; status: string; at_now: boolean | null }>(
            "select day::text, status, marked_at = now() as at_now from public.parent_child_attendance($1)",
            [s.stuPriA],
          );
          expect(rows.rows).toHaveLength(2);
          expect(rows.rows[0]).toMatchObject({ status: "absent", at_now: true });
          expect(rows.rows[1]).toEqual({ day: "2026-05-01", status: "present", at_now: null });
        });
      });

      it("returns exactly eight columns, and neither the teacher's note nor who marked it", async () => {
        // The note is planted by the owner connection, on the very row the
        // parent is about to read. It must not come back under any name.
        await client.query("begin");
        try {
          await client.query(
            "update attendance set notes = 'STAFF-ONLY-NOTE' where id = $1",
            [s.attPriA],
          );
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: GPAR, role: "authenticated" }),
          ]);
          const res = await client.query(
            "select * from public.parent_child_attendance($1)",
            [s.stuPriA],
          );
          expect(res.fields.map((f) => f.name)).toEqual([
            "day",
            "status",
            "class_label",
            "section",
            "subject",
            "grade",
            "academic_year",
            "marked_at",
          ]);
          expect(res.rows).toHaveLength(1);
          expect(JSON.stringify(res.rows)).not.toContain("STAFF-ONLY-NOTE");
        } finally {
          await client.query("rollback");
        }
      });

      it("gives nothing for another family's child in the same school", async () => {
        // stuPriB has an attendance row of its own; GPAR guards stuPriA only.
        expect(await attendanceFor(GPAR, s.stuPriB)).toEqual([]);
      });

      it("gives nothing for a child in another school", async () => {
        expect(await attendanceFor(GPAR, s.stuS2)).toEqual([]);
      });

      it("gives a two-school parent each of their children, and only through that child's id", async () => {
        const inSchoolOne = await attendanceFor(GPAR2, s.stuPriB);
        const inSchoolTwo = await attendanceFor(GPAR2, s.stuS2);
        expect(inSchoolOne.map((r) => r.day)).toEqual(["2026-05-01"]);
        expect(inSchoolTwo.map((r) => r.day)).toEqual(["2026-05-01"]);
        expect(await attendanceFor(GPAR2, s.stuPriA)).toEqual([]);
      });

      it("gives a linked-but-unconfirmed parent nothing: the session is worth nothing until the yes", async () => {
        // stuSec has an attendance row and GPAR3 has a link to stuSec. What is
        // missing is the parent's confirmation, and is_guardian_of carries it.
        expect(await attendanceFor(GPAR3, s.stuSec)).toEqual([]);
      });

      it("closes again when a parent who said yes then says no", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: GPAR, role: "authenticated" }),
          ]);
          expect((await client.query(SQL, [s.stuPriA])).rows).toHaveLength(1);

          const denied = await client.query<{ ok: boolean }>(
            "select public.parent_deny_links($1) as ok",
            [S1],
          );
          expect(one(denied).ok).toBe(true);

          expect((await client.query(SQL, [s.stuPriA])).rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("drops an archived child, exactly as the children endpoints do", async () => {
        await client.query("begin");
        try {
          await client.query(
            "update students set archived_at = now() where id = $1",
            [s.stuPriA],
          );
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: GPAR, role: "authenticated" }),
          ]);
          expect((await client.query(SQL, [s.stuPriA])).rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("keeps last year's attendance once that place has ended and its session is archived", async () => {
        // A finished year's place ends and its session is archived; the
        // child's record of that year is still theirs.
        await inTx(async (as) => {
          const next = await insId(
            "select id from academic_sessions where school_id = $1 and name = '2027-28'",
            [S1],
          );
          await client.query("select public.end_enrollment($1, '2027-03-31', 'promoted')", [s.enrPriA]);
          await client.query("update schools set current_session_id = $1 where id = $2", [next, S1]);
          await client.query("update academic_sessions set archived_at = now() where id = $1", [s.sess1]);
          await as(GPAR);
          expect((await client.query(SQL, [s.stuPriA])).rows).toHaveLength(1);
        });
      });

      it("gives staff nothing, whatever their role: it answers guardians only", async () => {
        // Definer means it crosses is_member() deliberately; it is the
        // self-scoping to auth.uid() that keeps it honest. A principal reads
        // attendance through the table, under the staff policy, not through this.
        for (const uid of [P1, OFF, TPRI, PAR, P2] as const) {
          expect(await attendanceFor(uid, s.stuPriA), `user ${uid}`).toEqual([]);
        }
      });

      it("gives an authenticated connection with no JWT nothing", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          expect((await client.query(SQL, [s.stuPriA])).rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("cannot be executed by anon at all", async () => {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(SQL, [s.stuPriA])).rejects.toThrow(
            /permission denied/i,
          );
        } finally {
          await client.query("rollback");
        }
      });

      it("leaves the attendance table itself closed to the parent", async () => {
        // The function is the door; the table has not moved. This is the
        // additive promise, stated next to the thing that could have broken it.
        expect(await visibleIds(GPAR, "attendance")).toEqual([]);
      });
    });

    // ── slice 1d: auth_account_exists — the account-existence lookup ──────────
    // The question the invite flow has to ask BEFORE it invites: does this
    // address already have a Rahat sign-in? Getting it wrong links a stranger's
    // account to a child's records off one mistyped character.
    //
    // THE GRANT IS THE WHOLE SAFETY STORY, and it is the opposite of
    // is_guardian_of's. is_guardian_of is self-scoped — the caller is not a
    // parameter, so it can only ever answer about the caller — which is why
    // `authenticated` may hold EXECUTE on it. This one answers about SOMEBODY
    // ELSE, from an address the caller supplies. A signed-in caller holding
    // EXECUTE would have an email-enumeration oracle over every account on the
    // platform: every teacher at every school, and every parent, able to ask
    // whether any address they can think of has an account here. Service role
    // only, reached solely by the admin client in app/actions/guardians.ts
    // after the role gate and the ownership pre-check.
    describe("auth_account_exists — the account-existence lookup", () => {
      const callAs = async (role: string, addr: string) => {
        await client.query("begin");
        try {
          await client.query(`set local role ${role}`);
          return await client.query<{ found: boolean }>(
            "select public.auth_account_exists($1) as found",
            [addr],
          );
        } finally {
          await client.query("rollback");
        }
      };

      it("cannot be executed by authenticated — the enumeration oracle that must not exist", async () => {
        // THE load-bearing negative of this slice. If it ever passes, the
        // function stops being a gate inside one server action and becomes a
        // platform-wide "does this person have a Rahat account?" service.
        await expect(
          callAs("authenticated", "gpar@example.test"),
        ).rejects.toThrow(/permission denied for function auth_account_exists/i);

        // And the refusal is the GRANT, not the answer: an address with no
        // account is refused in exactly the same way, so nothing is learned
        // from the shape of the failure either.
        await expect(
          callAs("authenticated", "nobody@example.test"),
        ).rejects.toThrow(/permission denied for function auth_account_exists/i);
      });

      it("cannot be executed by anon", async () => {
        await expect(callAs("anon", "gpar@example.test")).rejects.toThrow(
          /permission denied for function auth_account_exists/i,
        );
      });

      it("answers true for a seeded auth user and false for an unknown address", async () => {
        // The service role is the only caller that gets an answer at all. No
        // code calls it now: the parent's sign-in (step 9) asks auth_account_id
        // instead, through lib/auth/resolve-account.ts.
        expect(one(await callAs("service_role", "gpar@example.test")).found).toBe(true);
        expect(one(await callAs("service_role", "nobody@example.test")).found).toBe(false);
      });

      it("normalises the address — mixed case and padding still find the account", async () => {
        // lower(btrim(addr)) on the input against lower(u.email) on the stored
        // side. GoTrue lower-cases what it stores and a clerk types free text,
        // so an exact-case comparison would report a real account as missing —
        // and "no account" is what this action reads as permission to invite
        // and link. The normalisation is on the security path, so it is pinned
        // rather than inferred from the one exact-case case above.
        expect(
          one(await callAs("service_role", "  GPar@Example.TEST  ")).found,
        ).toBe(true);
      });
    });

    // ── slice 1e: guardians.user_id is a privileged column ────────────────────
    // guardians_update_privileged (20260727120000) admits principal, office AND
    // counselor, and the table-level UPDATE grant covers the user_id column
    // slice 1 added. So every gate the action builds — the account-existence
    // lookup, the confirm-before-linking gate, the principal|office role list,
    // the events ledger — could be walked around by writing user_id straight
    // through PostgREST with a staff session. Tenancy always held (this is a
    // within-school bypass, not a leak), but the write gate did not, and the
    // write left NO ledger entry behind it.
    //
    // The LINK direction is the higher-stakes half: stamping an arbitrary auth
    // uid onto a guardian row silently hands that account parent-read of a
    // child's register entry. 20260805150000 closes both directions with a
    // trigger — additively, so the cases below pin what it must NOT have
    // narrowed just as hard as what it refuses.
    describe("guardians.user_id is a privileged column (slice 1e)", () => {
      // Re-stamp the JWT claims mid-transaction: a case can seed on the owner
      // connection, then act as a staff member, inside one rolled-back
      // transaction. asUser() opens its own, which cannot do the two together.
      const claimsAs = (uid: string) =>
        client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: uid, role: "authenticated" }),
        ]);

      // The trigger's refusal, matched by text: the message is what an incident
      // responder reads, so it names the column rather than failing anonymously.
      const REFUSED = /only staff who admit children may change guardians\.user_id/i;

      // An UNLINKED school-1 guardian — every seeded guardian already holds a
      // login, and the link direction needs a row with none. Inserted on the
      // owner connection BEFORE the session drops to `authenticated`, so the
      // seeding is not itself under test, and rolled back with the case.
      const withUnlinkedGuardian = async (
        uid: string,
        fn: (guardianId: string) => Promise<void>,
        options: { admits?: boolean } = {},
      ): Promise<void> => {
        await client.query("begin");
        try {
          const row = one(
            await client.query<{ id: string }>(
              `insert into guardians (school_id, full_name)
               values ($1, 'Unlinked Parent') returning id`,
              [S1],
            ),
          );
          if (options.admits) await givesAdmit(uid);
          await client.query("set local role authenticated");
          await claimsAs(uid);
          await fn(row.id);
        } finally {
          await client.query("rollback");
        }
      };

      // Since #64 the family is written only by whoever holds pupils.admit (the
      // office by default). To show the login gate still holds behind the table
      // rules, a counsellor is given that ability for the case: the rules then
      // let them edit the family, and the gate still refuses the login column.
      const givesAdmit = (uid: string) =>
        client.query(
          `insert into staff_abilities (school_id, staff_id, code, given, scope, valid_from)
           values ($1, (select id from staff where user_id = $2 and school_id = $1), 'pupils.admit', true, 'school', '2026-04-01')`,
          [S1, uid],
        );

      it("without 'admit children' nobody stamps a login onto a guardian row — the link half (#239)", async () => {
        // The higher-stakes direction. P2 is school 2's principal: an account
        // with no connection to this family, exactly what a mistyped address or
        // a malicious clerk reaches for. A counsellor who does not admit
        // children is refused by the table rules (zero rows), and the trigger
        // refuses on its own a path that skips them, as a security definer
        // function would: the owner connection, signed in as the counsellor.
        await withUnlinkedGuardian(CNS, async (guardianId) => {
          const res = await client.query(`update guardians set user_id = $1 where id = $2 and school_id = $3`, [P2, guardianId, S1]);
          expect(res.rowCount).toBe(0);
        });
        await client.query("begin");
        try {
          const guardianId = one(
            await client.query<{ id: string }>(`insert into guardians (school_id, full_name) values ($1, 'Unlinked Parent') returning id`, [S1]),
          ).id;
          await claimsAs(CNS);
          const err = await attempt(`update guardians set user_id = $1 where id = $2`, [P2, guardianId]);
          expect(err?.message).toMatch(REFUSED);
        } finally {
          await client.query("rollback");
        }
      });

      it("without 'admit children' nobody clears a login either — the unlink half (#239)", async () => {
        // unlinkParentAccount refuses in application code; this is the same
        // refusal one layer down, where it holds even when the action is
        // bypassed entirely.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(CNS);
          const res = await client.query(`update guardians set user_id = null where id = $1 and school_id = $2`, [s.gdnS1, S1]);
          expect(res.rowCount).toBe(0);
        } finally {
          await client.query("rollback");
        }
        await client.query("begin");
        try {
          await claimsAs(CNS);
          const err = await attempt(`update guardians set user_id = null where id = $1`, [s.gdnS1]);
          expect(err?.message).toMatch(REFUSED);
        } finally {
          await client.query("rollback");
        }
      });

      it("whoever admits children gives and takes away a login, a counsellor given it included (#239); the principal without it does not (#64)", async () => {
        // The write the parent's sign-in makes, through the caller's own RLS
        // session. If the trigger broke this, it would have closed the bypass
        // by closing the feature.
        await withUnlinkedGuardian(P1, async (guardianId) => {
          const none = await client.query(
            `update guardians set user_id = $1 where id = $2 and school_id = $3 and user_id is null`,
            [P2, guardianId, S1],
          );
          expect(none.rowCount).toBe(0);
        });
        for (const uid of [OFF, CNS] as const) {
          await withUnlinkedGuardian(
            uid,
            async (guardianId) => {
              const linked = await client.query(
                `update guardians set user_id = $1
                  where id = $2 and school_id = $3 and user_id is null`,
                [P2, guardianId, S1],
              );
              expect(linked.rowCount, `user ${uid} must link a login`).toBe(1);
            },
            { admits: uid !== OFF },
          );

          await client.query("begin");
          try {
            if (uid !== OFF) await givesAdmit(uid);
            await client.query("set local role authenticated");
            await claimsAs(uid);
            const cleared = await client.query(
              `update guardians set user_id = null
                where id = $1 and school_id = $2 and user_id is not null`,
              [s.gdnS1, S1],
            );
            expect(cleared.rowCount, `user ${uid} must clear a login`).toBe(1);
          } finally {
            await client.query("rollback");
          }
        }
      });

      it("another school's principal still cannot — the tenancy wall, with a trigger in the path", async () => {
        // P2 holds nothing in school 1. What stops them is the table rules,
        // which filter the row out before the trigger ever sees it, so the
        // failure is zero rows matched, not a raised refusal. Re-proven with a
        // trigger in the same path.
        await withUnlinkedGuardian(P2, async (guardianId) => {
          const res = await client.query(
            `update guardians set user_id = $1 where id = $2`,
            [P2, guardianId],
          );
          expect(res.rowCount).toBe(0);
        });

        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(P2);
          const res = await client.query(
            `update guardians set user_id = null where id = $1`,
            [s.gdnS1],
          );
          expect(res.rowCount).toBe(0);

          // And the link is genuinely still there.
          await claimsAs(GPAR);
          const seen = await client.query<{ id: string }>("select id from students");
          expect(seen.rows.map((r) => r.id)).toEqual([s.stuPriA]);
        } finally {
          await client.query("rollback");
        }
      });

      it("an ordinary guardian edit is untouched — whoever records families, a counsellor given it included", async () => {
        // The trigger is additive: it must not have narrowed the policy it sits
        // behind. The subject is gdnS1, a guardian that HOLDS a login — the
        // sharper case, because the row the trigger cares about is still the
        // one being edited.
        const upd = await asUser(OFF, (c) =>
          c.query(
            `update guardians set phone = '9333333333', full_name = 'Edited Parent'
              where id = $1`,
            [s.gdnS1],
          ),
        );
        expect(upd.rowCount).toBe(1);

        // Unchanged means unchanged in VALUE, not absent from the SET list: a
        // no-op write of the same login is an ordinary edit too, so a counselor
        // given the family records, correcting a phone number, is never refused
        // for naming the column.
        await inTx(async (as) => {
          await givesAdmit(CNS);
          await as(CNS);
          const edited = await client.query(
            `update guardians set phone = '9333333333', full_name = 'Edited Parent' where id = $1`,
            [s.gdnS1],
          );
          expect(edited.rowCount).toBe(1);
          const noop = await client.query(
            `update guardians set phone = '9444444444', user_id = user_id where id = $1`,
            [s.gdnS1],
          );
          expect(noop.rowCount).toBe(1);
        });
      });

      it("deleting the login still clears the link — the FK's ON DELETE SET NULL is not blocked", async () => {
        // guardians.user_id is ON DELETE SET NULL by design (20260805120000):
        // removing a login must not take the guardian record — and its
        // provenance — with it. That referential action fires this trigger as
        // an ordinary UPDATE, from a session with no JWT at all, so a trigger
        // that refused every caller without principal or office would silently
        // repeal it and make a parent's auth account undeletable. The exemption
        // is exactly "no signed-in caller", which is unreachable through
        // PostgREST: is_member() needs auth.uid(), so a claimless authenticated
        // session matches zero rows before the trigger is ever consulted.
        await client.query("begin");
        try {
          await client.query("delete from auth.users where id = $1", [GPAR]);
          const row = one(
            await client.query<{ user_id: string | null }>(
              "select user_id from guardians where id = $1",
              [s.gdnS1],
            ),
          );
          expect(row.user_id).toBeNull();
        } finally {
          await client.query("rollback");
        }
      });
    });

    // ── slice 1f: the same hole, reached in two statements ────────────────────
    // 1e gated guardians.user_id on UPDATE and deliberately left INSERT alone,
    // reasoning that a fresh guardian row guards no child until a
    // student_guardians link exists. Reading the link's own policy settles it:
    // student_guardians_school_scope (20260629140000:153) is FOR ALL and admits
    // principal, office, counselor OR anyone in_division. The link is not a
    // second gate — it is an open door, and guardians_insert_privileged
    // (20260727120000:48) admits counselor, so one person walks both statements
    // end to end. The variant that reaches furthest needs no guardian INSERT at
    // all: a TEACHER in the right division links an EXISTING login-carrying
    // guardian to another child, and that account reads a register entry that
    // is not its family's.
    //
    // Two transitions, one invariant: an auth account gains parent-read of a
    // child only through principal or office. A guardian row ACQUIRING a login,
    // and a link being made to a guardian that CARRIES one.
    describe("a login reaches a child only through whoever admits children (slice 1f, #239)", () => {
      // Seed on the OWNER connection, then act as a staff member, inside one
      // rolled-back transaction — 1e needs the same shape for the same reason:
      // every seeded school-1 guardian already carries a login, so the "no
      // login" rows these cases turn on have to be made here, and making them
      // must not itself be under test. asUser() opens its own transaction and
      // cannot do the two together.
      const seededAs = async <T>(
        uid: string,
        seed: () => Promise<T>,
        act: (seeded: T) => Promise<void>,
      ): Promise<void> => {
        await client.query("begin");
        try {
          const seeded = await seed();
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: uid, role: "authenticated" }),
          ]);
          await act(seeded);
        } finally {
          await client.query("rollback");
        }
      };

      // Since #64 the family is written by whoever holds pupils.admit (the
      // office by default). A counsellor or teacher given that ability for a
      // case reaches the family through the table rules, so the login gates
      // below are what refuse them.
      const givesAdmit = (uid: string) =>
        client.query(
          `insert into staff_abilities (school_id, staff_id, code, given, scope, valid_from)
           values ($1, (select id from staff where user_id = $2 and school_id = $1), 'pupils.admit', true, 'school', '2026-04-01')`,
          [S1, uid],
        );

      // A school-1 guardian with NO login: an ordinary parent record, the kind
      // roster and ingestion work creates all day and must keep creating.
      const noLoginGuardian = async (): Promise<string> =>
        one(
          await client.query<{ id: string }>(
            `insert into guardians (school_id, full_name)
             values ($1, 'No Login Parent') returning id`,
            [S1],
          ),
        ).id;

      // Matched by text: the message is what an incident responder reads, so
      // each names the rule that refused rather than failing anonymously.
      const REFUSED_CREATE =
        /only staff who admit children may create a guardian carrying a login/i;
      const REFUSED_LINK =
        /only staff who admit children may link a child to a guardian carrying a login/i;
      const REFUSED_UNLINK =
        /only staff who admit children may unlink a child from a guardian carrying a login/i;

      // The write that would do the damage. gdnS1 carries GPAR's login and today
      // guards stuPriA alone; pointing it at stuPriB hands GPAR a second child,
      // with no ledger entry and none of the 1b–1d gates consulted.
      const linkStuPriBToGdnS1 = (c: Client) =>
        c.query(
          `insert into student_guardians (school_id, student_id, guardian_id, relation)
           values ($1, $2, $3, 'mother')`,
          [S1, s.stuPriB, s.gdnS1],
        );

      it("a counselor cannot create a guardian that already carries a login", async () => {
        // guardians_insert_privileged admits counselor and the 1e trigger fires
        // on UPDATE only, so before this slice the row below was inserted with
        // no questions asked. P2 is school 2's principal — an account with no
        // business in this family, exactly what a mistyped address or a
        // malicious clerk reaches for.
        await expect(
          asUser(CNS, (c) =>
            c.query(
              `insert into guardians (school_id, full_name, user_id)
               values ($1, 'Prewired Parent', $2)`,
              [S1, P2],
            ),
          ),
        ).rejects.toThrow(REFUSED_CREATE);
      });

      it("whoever records families still creates ordinary guardians — the gate did not narrow data entry", async () => {
        // A guardian WITHOUT a login is data entry, not an access grant: the
        // office, and a counsellor given the family records, create one. If
        // this case ever goes red, the gate is too wide.
        const plain = await asUser(OFF, (c) =>
          c.query(
            `insert into guardians (school_id, full_name, phone)
             values ($1, 'Ordinary Parent', '9555555555')`,
            [S1],
          ),
        );
        expect(plain.rowCount).toBe(1);

        // Naming the column is not the same as setting it — 1e's "the rule is
        // about the VALUE, not the SET list" in its INSERT form.
        await seededAs(CNS, () => givesAdmit(CNS), async () => {
          const explicitNull = await client.query(
            `insert into guardians (school_id, full_name, user_id)
             values ($1, 'Ordinary Parent Two', null)`,
            [S1],
          );
          expect(explicitNull.rowCount).toBe(1);
        });
        // A counsellor who does not record families creates nothing (#64).
        await expect(
          asUser(CNS, (c) =>
            c.query(`insert into guardians (school_id, full_name) values ($1, 'Ordinary Parent')`, [S1]),
          ),
        ).rejects.toThrow(/row-level security/i);
      });

      it("a counselor cannot link a child to a guardian that carries a login", async () => {
        // Statement two of the two-statement route. Even with the guardian row
        // already in place, the counselor cannot be the one who points it at a
        // child.
        await expect(asUser(CNS, linkStuPriBToGdnS1)).rejects.toThrow(REFUSED_LINK);
      });

      it("a teacher cannot link a child to a guardian that carries a login", async () => {
        // The variant that reached furthest and needed no guardian INSERT at
        // all: before the access rule, student_guardians_school_scope's
        // in_division leg admitted TPRI for stuPriB, and one INSERT let GPAR
        // read another family's child. Since the tidy-up (#64) only whoever
        // admits children writes links, and the login gate refuses her too.
        await expect(asUser(TPRI, linkStuPriBToGdnS1)).rejects.toThrow(REFUSED_LINK);

        // The outcome, not merely the error: GPAR still sees exactly one child.
        expect(await visibleIds(GPAR, "students")).toEqual([s.stuPriA]);
      });

      it("the office still links children to guardians with no login — roster work is untouched; a teacher no longer does (#64)", async () => {
        // The ordinary case this gate must never touch: recording who a child's
        // parent is. No login on that guardian row means no account gains
        // anything, so nothing here is an access grant.
        await seededAs(OFF, noLoginGuardian, async (guardianId) => {
          const linked = await client.query(
            `insert into student_guardians (school_id, student_id, guardian_id, relation)
             values ($1, $2, $3, 'mother')`,
            [S1, s.stuPriB, guardianId],
          );
          expect(linked.rowCount).toBe(1);
        });
        await seededAs(TPRI, noLoginGuardian, async (guardianId) => {
          await expect(
            client.query(
              `insert into student_guardians (school_id, student_id, guardian_id, relation)
               values ($1, $2, $3, 'mother')`,
              [S1, s.stuPriB, guardianId],
            ),
          ).rejects.toThrow(/row-level security/i);
        });

        // And editing an existing link is untouched too — including a link that
        // points at a guardian who DOES hold a login. Correcting the relation on
        // sgPriB changes nobody's access: the gate is about which child a login
        // reaches, never about the row's other columns.
        const relabelled = await asUser(OFF, (c) =>
          c.query(
            `update student_guardians set relation = 'guardian', is_primary_contact = true
              where id = $1`,
            [s.sgPriB],
          ),
        );
        expect(relabelled.rowCount).toBe(1);
      });

      it("whoever admits children can do both, a counsellor given it included (#239); the principal without it cannot (#64)", async () => {
        // The parent's sign-in, one layer down. If the gate broke this, it
        // would have closed the bypass by closing the feature. Without "admit
        // children" the trigger refuses before the table rules are asked.
        await expect(
          asUser(P1, (c) =>
            c.query(`insert into guardians (school_id, full_name, user_id) values ($1, 'New Parent', $2)`, [S1, P2]),
          ),
        ).rejects.toThrow(REFUSED_CREATE);
        const created = await asUser(OFF, (c) =>
          c.query(`insert into guardians (school_id, full_name, user_id) values ($1, 'New Parent', $2)`, [S1, P2]),
        );
        expect(created.rowCount).toBe(1);
        const linked = await asUser(OFF, linkStuPriBToGdnS1);
        expect(linked.rowCount).toBe(1);
        await inTx(async (as) => {
          await givesAdmit(CNS);
          await as(CNS);
          const made = await client.query(`insert into guardians (school_id, full_name, user_id) values ($1, 'New Parent', $2)`, [S1, P2]);
          expect(made.rowCount).toBe(1);
          const joined = await linkStuPriBToGdnS1(client);
          expect(joined.rowCount).toBe(1);
        });
      });

      it("another school's principal still cannot — the tenancy wall, with the triggers in the path", async () => {
        // What refuses them is the SCHOOL: has_ability is asked about school
        // 1, where P2 holds nothing. And the policies are still the wall
        // underneath; the two no-login cases prove it, because there the
        // triggers allow and RLS is what refuses.
        await expect(
          asUser(P2, (c) =>
            c.query(
              `insert into guardians (school_id, full_name, user_id)
               values ($1, 'Foreign Parent', $2)`,
              [S1, P2],
            ),
          ),
        ).rejects.toThrow(REFUSED_CREATE);

        await expect(
          asUser(P2, (c) =>
            c.query(
              `insert into guardians (school_id, full_name) values ($1, 'Foreign Parent')`,
              [S1],
            ),
          ),
        ).rejects.toThrow(/row-level security/i);

        await expect(asUser(P2, linkStuPriBToGdnS1)).rejects.toThrow(REFUSED_LINK);

        await seededAs(P2, noLoginGuardian, async (guardianId) => {
          await expect(
            client.query(
              `insert into student_guardians (school_id, student_id, guardian_id)
               values ($1, $2, $3)`,
              [S1, s.stuPriB, guardianId],
            ),
          ).rejects.toThrow(/row-level security/i);
        });
      });

      it("repointing a link onto, or off, a login-carrying guardian needs 'admit children' (#239)", async () => {
        // An UPDATE reaches both transitions an INSERT does: repointing a link
        // onto a guardian who signs in hands that account a child; repointing
        // one off takes a child away from an account that had it.
        const noLoginLinkOf = async () => {
          const guardianId = await noLoginGuardian();
          return one(
            await client.query<{ id: string }>(
              `insert into student_guardians (school_id, student_id, guardian_id) values ($1, $2, $3) returning id`,
              [S1, s.stuPriB, guardianId],
            ),
          ).id;
        };
        // Without it, the trigger refuses both, even on a path that skips the
        // table rules (the owner connection, signed in as a teacher).
        await client.query("begin");
        try {
          const linkId = await noLoginLinkOf();
          const otherGuardian = await noLoginGuardian();
          await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: TPRI, role: "authenticated" })]);
          expect((await attempt("update student_guardians set guardian_id = $1 where id = $2", [s.gdnS1, linkId]))?.message).toMatch(REFUSED_LINK);
          expect((await attempt("update student_guardians set guardian_id = $1 where id = $2", [otherGuardian, s.sgPriA]))?.message).toMatch(REFUSED_UNLINK);
        } finally {
          await client.query("rollback");
        }
        // With it, a counsellor may do both.
        await seededAs(
          CNS,
          async () => {
            await givesAdmit(CNS);
            return { linkId: await noLoginLinkOf(), otherGuardian: await noLoginGuardian() };
          },
          async ({ linkId, otherGuardian }) => {
            const onto = await client.query("update student_guardians set guardian_id = $1 where id = $2", [s.gdnS1, linkId]);
            expect(onto.rowCount).toBe(1);
            const off = await client.query("update student_guardians set guardian_id = $1 where id = $2", [otherGuardian, s.sgPriA]);
            expect(off.rowCount).toBe(1);
          },
        );
      });
    });

    // ── slice 2a: the confirmation gate ───────────────────────────────────────
    // An invitation arrives as a magic link, and following one already
    // establishes a session. So "the parent has not confirmed yet" cannot be a
    // screen the app declines to render — the SESSION itself has to be worth
    // nothing until the parent says yes, which means the gate lives in the
    // database or it does not exist.
    //
    // The state is per-link and per-ACCOUNT: a confirmation counts only while
    // the account that made it is still the account on the guardian row
    // (confirmed_by = g.user_id). Re-pointing the guardian row at a corrected
    // address therefore voids stale confirmations and stale denials
    // declaratively — no cleanup job, nothing to forget — and the new account
    // always starts at pending.
    describe("the confirmation gate (slice 2a)", () => {
      // Re-stamp the JWT claims mid-transaction, so one transaction can act as
      // the parent, then as the school, and see the write the other just made.
      // asUser() rolls back per call, which cannot show a before/after.
      const claimsAs = (uid: string) =>
        client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: uid, role: "authenticated" }),
        ]);

      const idsNow = async (table: string) =>
        (await client.query<{ id: string }>(`select id from ${table}`)).rows.map(
          (r) => r.id,
        );

      type PendingRow = {
        school_id: string;
        school_name: string;
        student_id: string;
        student_full_name: string;
        class_label: string | null;
      };

      const pendingNow = async (): Promise<PendingRow[]> =>
        (
          await client.query<PendingRow>(
            "select * from public.parent_pending_confirmations()",
          )
        ).rows;

      const confirmNow = async (school: string, student: string): Promise<boolean> =>
        one(
          await client.query<{ ok: boolean }>(
            "select public.parent_confirm_child($1, $2) as ok",
            [school, student],
          ),
        ).ok;

      const denyNow = async (school: string): Promise<boolean> =>
        one(
          await client.query<{ ok: boolean }>(
            "select public.parent_deny_links($1) as ok",
            [school],
          ),
        ).ok;

      // Matched by text: the message is what an incident responder reads, so
      // each names the rule that refused rather than failing anonymously. None
      // of them names an account id or an email — 1e's message discipline.
      const REFUSED_CONFIRM =
        /a confirmation on this link may only be written by the parent it belongs to/i;
      const REFUSED_DENIAL =
        /a denial on this link may only be written by the parent it belongs to/i;
      const REFUSED_PRESET = /a link cannot be created already confirmed or denied/i;
      // 1f's own message, reused by the DELETE branch this slice adds: cutting a
      // parent off from a child is the same transition an UPDATE reaches, so it
      // reads the same way in the logs.
      const REFUSED_UNLINK =
        /only staff who admit children may unlink a child from a guardian carrying a login/i;

      // ── the gate itself ─────────────────────────────────────────────────────
      it("a linked-but-unconfirmed parent reads ZERO rows everywhere", async () => {
        // The session-is-worthless rule, and the headline of the slice. GPAR3
        // has everything slice 1 required for full parent read; the only thing
        // missing is their own word.
        expect(await visibleIds(GPAR3, "students")).toEqual([]);
        expect(await visibleIds(GPAR3, "guardians")).toEqual([]);
        expect(await visibleIds(GPAR3, "student_guardians")).toEqual([]);

        const display = await asUser(GPAR3, (c) =>
          c.query("select * from public.parent_children_display()"),
        );
        expect(display.rows).toEqual([]);

        // And the predicate the three policies share says no as well, so a
        // future policy built on it inherits the gate rather than re-deriving it.
        const guardianOf = await asUser(GPAR3, (c) =>
          c.query<{ own: boolean }>(
            "select public.is_guardian_of($1, $2) as own",
            [S1, s.stuSec],
          ),
        );
        expect(one(guardianOf).own).toBe(false);
      });

      it("a confirmed parent still reads their child — the gate opened, it did not close", async () => {
        // The positive control for the case above: the gate must be the
        // confirmation, not a policy that now refuses everyone.
        expect(await visibleIds(GPAR, "students")).toEqual([s.stuPriA]);
        expect(await visibleIds(GPAR, "guardians")).toEqual([s.gdnS1]);
        expect(await visibleIds(GPAR, "student_guardians")).toEqual([s.sgPriA]);
      });

      // ── the narrow pre-confirmation path ────────────────────────────────────
      it("the pending path returns exactly the caller's pending children, with school and class", async () => {
        const rows = await asUser(GPAR3, (c) =>
          c.query<PendingRow>("select * from public.parent_pending_confirmations()"),
        );
        expect(rows.rows).toEqual([
          {
            school_id: S1,
            school_name: "School One",
            student_id: s.stuSec,
            student_full_name: "Sec",
            class_label: "7-A",
          },
        ]);
      });

      it("the pending shape carries no date of birth, admission number, parent name or contact field", async () => {
        // The return shape IS the ruling: a misdirected invitation shows a
        // school, a child's name and a class, and nothing an identity thief
        // could use. Asserted on the function's declared columns rather than on
        // one row, so a later widening cannot slip past on empty data.
        const res = await client.query<{ names: string[] }>(
          `select p.proargnames as names from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname = 'parent_pending_confirmations'`,
        );
        expect(one(res).names).toEqual([
          "school_id",
          "school_name",
          "student_id",
          "student_full_name",
          "class_label",
        ]);
      });

      it("the pending path is empty for a confirmed parent and for a caller who guards nobody", async () => {
        expect(
          (await asUser(GPAR, (c) => c.query("select * from public.parent_pending_confirmations()")))
            .rows,
        ).toEqual([]);

        for (const uid of [P1, OFF, TPRI, PAR, P2] as const) {
          const res = await asUser(uid, (c) =>
            c.query("select * from public.parent_pending_confirmations()"),
          );
          expect(res.rows, `user ${uid} guards nobody`).toEqual([]);
        }
      });

      it("the pending path cannot be executed by anon, and gives a claimless session zero rows", async () => {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(
            client.query("select * from public.parent_pending_confirmations()"),
          ).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }

        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          const res = await client.query(
            "select * from public.parent_pending_confirmations()",
          );
          expect(res.rows).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("the pending path takes no arguments — there is nothing to probe with", async () => {
        const res = await client.query<{ n: string; nargs: number }>(
          `select count(*)::text as n, min(p.pronargs) as nargs from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname = 'parent_pending_confirmations'`,
        );
        expect(one(res).n).toBe("1");
        expect(one(res).nargs).toBe(0);
      });

      it("neither write function can be executed by anon", async () => {
        // A function's EXECUTE is granted to PUBLIC by default, so the revoke
        // is doing real work here rather than restating a default. anon is the
        // pre-sign-in role every unauthenticated PostgREST request arrives as;
        // reaching either write from it would mean a confirmation with no
        // account behind it at all.
        for (const sql of [
          "select public.parent_confirm_child(null, null)",
          "select public.parent_deny_links(null)",
        ]) {
          await client.query("begin");
          try {
            await client.query("set local role anon");
            await expect(client.query(sql), sql).rejects.toThrow(
              /permission denied for function/i,
            );
          } finally {
            await client.query("rollback");
          }
        }
      });

      it("neither read helper can be executed by anon either", async () => {
        // Both answer only about the caller, so anon reaching them would learn
        // nothing but false — the pin is against a future migration quietly
        // re-granting PUBLIC, not against a live leak.
        for (const sql of [
          "select public.is_guardian_of(null, null)",
          "select public.guardian_has_confirmed_link(null, null)",
        ]) {
          await client.query("begin");
          try {
            await client.query("set local role anon");
            await expect(client.query(sql), sql).rejects.toThrow(
              /permission denied for function/i,
            );
          } finally {
            await client.query("rollback");
          }
        }
      });

      // ── confirming ──────────────────────────────────────────────────────────
      it("confirming flips exactly that link, and opens the reads for that child only", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await idsNow("students")).toEqual([]);

          expect(await confirmNow(S1, s.stuSec)).toBe(true);

          expect(await idsNow("students")).toEqual([s.stuSec]);
          expect(await idsNow("student_guardians")).toEqual([s.sgSecPending]);
          expect(await idsNow("guardians")).toEqual([s.gdnS1c]);
          expect(await pendingNow()).toEqual([]);
          const display = await client.query(
            "select * from public.parent_children_display()",
          );
          expect(display.rows).toHaveLength(1);

          // Nothing else opened: the other school-1 children are still invisible.
          expect(await idsNow("students")).not.toContain(s.stuPriA);

          // And a second confirmation has nothing pending to act on.
          expect(await confirmNow(S1, s.stuSec)).toBe(false);
        } finally {
          await client.query("rollback");
        }
      });

      it("a confirmation lands one ledger row carrying ids only — no name, no email, no account id", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await confirmNow(S1, s.stuSec)).toBe(true);

          await client.query("reset role");
          const evt = one(
            await client.query<{
              action: string;
              payload: Record<string, unknown>;
              actor_id: string | null;
              entity_id: string;
            }>(
              `select action, payload, actor_id, entity_id from public.events
                where action = 'parent.link_confirmed'`,
            ),
          );
          expect(evt.entity_id).toBe(s.sgSecPending);
          expect(evt.payload).toEqual({
            school_id: S1,
            student_id: s.stuSec,
            guardian_id: s.gdnS1c,
          });
          // A parent is never a staff row, so the ledger's actor stays null —
          // the audit envelope records the act, not a staff member who did it.
          expect(evt.actor_id).toBeNull();
        } finally {
          await client.query("rollback");
        }
      });

      it("confirm is self-scoped — no account confirms another family's link", async () => {
        // GPAR holds a guardian row at school 1 and no link to stuSec, so the
        // function finds nothing pending of theirs to flip.
        const other = await asUser(GPAR, (c) =>
          c.query<{ ok: boolean }>(
            "select public.parent_confirm_child($1, $2) as ok",
            [S1, s.stuSec],
          ),
        );
        expect(one(other).ok).toBe(false);

        // A caller with no guardian row at that school at all gets the same
        // answer, and the same answer for a child that does not exist — the
        // refusal never distinguishes the two.
        const foreign = await asUser(GPAR3, (c) =>
          c.query<{ ok: boolean; bogus: boolean }>(
            `select public.parent_confirm_child($1, $2) as ok,
                    public.parent_confirm_child($3, $4) as bogus`,
            [S2, s.stuS2, S1, "00000000-0000-0000-0000-0000000000ff"],
          ),
        );
        expect(one(foreign).ok).toBe(false);
        expect(one(foreign).bogus).toBe(false);

        // A parent forging the write directly holds no UPDATE policy on the
        // link table at all, so RLS answers a layer ABOVE the trigger: zero
        // rows, no raise. The trigger's own refusal is the staff case below.
        const forged = await asUser(GPAR, (c) =>
          c.query(
            `update student_guardians set confirmed_at = now(), confirmed_by = $1
              where id = $2`,
            [GPAR3, s.sgSecPending],
          ),
        );
        expect(forged.rowCount).toBe(0);
        expect(await visibleIds(GPAR3, "students")).toEqual([]);
      });

      // ── forging: the trigger is the boundary, not the functions ─────────────
      // Since #64 only whoever records families (pupils.admit, the office by
      // default) writes a link; every other role is given that ability for the
      // case, so the table rules admit the write and what refuses is the
      // trigger, never a filtered row.
      const forgeAs = async (uid: string, sql: string, params: unknown[]) =>
        inTx(async (as) => {
          if (uid !== OFF) await giveAbility(uid, "pupils.admit");
          await as(uid);
          return attempt(sql, params);
        });

      it("no staff role may stamp a confirmation onto a link", async () => {
        // The confirm/deny functions are SECURITY DEFINER and bypass RLS, and
        // staff can hold a write policy on this table — so authorship has to
        // be enforced BELOW both.
        const targets: Array<[string, string]> = [
          [CNS, s.sgSecPending],
          [P1, s.sgSecPending],
          [OFF, s.sgSecPending],
          [TSEC, s.sgSecPending],
          [TPRI, s.sgPriA],
        ];
        for (const [uid, link] of targets) {
          const err = await forgeAs(
            uid,
            `update student_guardians set confirmed_at = now(), confirmed_by = $1 where id = $2`,
            [GPAR3, link],
          );
          expect(err?.message, `user ${uid} must not forge a confirmation`).toMatch(REFUSED_CONFIRM);
        }
      });

      it("no staff role may stamp a denial onto a link either — the symmetric half", async () => {
        const targets: Array<[string, string]> = [
          [CNS, s.sgSecPending],
          [P1, s.sgSecPending],
          [OFF, s.sgSecPending],
          [TSEC, s.sgSecPending],
          [TPRI, s.sgPriA],
        ];
        for (const [uid, link] of targets) {
          const err = await forgeAs(
            uid,
            `update student_guardians set denied_at = now(), denied_by = $1 where id = $2`,
            [GPAR3, link],
          );
          expect(err?.message, `user ${uid} must not forge a denial`).toMatch(REFUSED_DENIAL);
        }
      });

      it("a link cannot be created already confirmed or already denied", async () => {
        // A school inserting a pre-confirmed link would be forging the parent's
        // word at the moment the invitation is created — the one place where
        // nobody would ever look for it.
        for (const uid of [P1, OFF] as const) {
          await expect(
            asUser(uid, (c) =>
              c.query(
                `insert into student_guardians
                   (school_id, student_id, guardian_id, relation, confirmed_at, confirmed_by)
                 values ($1, $2, $3, 'mother', now(), $4)`,
                [S1, s.stuPriB, s.gdnS1, GPAR],
              ),
            ),
            `user ${uid} must not create a pre-confirmed link`,
          ).rejects.toThrow(REFUSED_PRESET);

          await expect(
            asUser(uid, (c) =>
              c.query(
                `insert into student_guardians
                   (school_id, student_id, guardian_id, relation, denied_at, denied_by)
                 values ($1, $2, $3, 'mother', now(), $4)`,
                [S1, s.stuPriB, s.gdnS1, GPAR],
              ),
            ),
            `user ${uid} must not create a pre-denied link`,
          ).rejects.toThrow(REFUSED_PRESET);
        }
      });

      it("the office may CLEAR a confirmation, and clearing genuinely closes the read; the principal no longer writes links (#64)", async () => {
        // The school-side half of the wrong-link correction: the only write
        // staff hold on these four columns is back to null.
        const principal = await asUser(P1, (c) =>
          c.query(`update student_guardians set confirmed_at = null, confirmed_by = null where id = $1`, [s.sgPriA]),
        );
        expect(principal.rowCount).toBe(0);
        for (const uid of [OFF] as const) {
          await client.query("begin");
          try {
            await client.query("set local role authenticated");
            await claimsAs(uid);
            const cleared = await client.query(
              `update student_guardians set confirmed_at = null, confirmed_by = null
                where id = $1`,
              [s.sgPriA],
            );
            expect(cleared.rowCount, `user ${uid} must clear a confirmation`).toBe(1);

            await claimsAs(GPAR);
            expect(await idsNow("students")).toEqual([]);
            expect(await idsNow("student_guardians")).toEqual([]);
            expect(await idsNow("guardians")).toEqual([]);
          } finally {
            await client.query("rollback");
          }
        }
      });

      it("clearing a confirmation needs 'admit children' (#239): a counsellor or teacher given it may; without it the trigger refuses", async () => {
        for (const uid of [CNS, TPRI] as const) {
          const err = await forgeAs(uid, `update student_guardians set confirmed_at = null, confirmed_by = null where id = $1`, [s.sgPriA]);
          expect(err, `user ${uid}, given admit children, clears a confirmation`).toBeNull();
        }
        // The owner connection signed in as the counsellor skips the table
        // rules, as a security definer function would; the trigger still refuses.
        await client.query("begin");
        try {
          await claimsAs(CNS);
          const err = await attempt(`update student_guardians set confirmed_at = null, confirmed_by = null where id = $1`, [s.sgPriA]);
          expect(err?.message).toMatch(REFUSED_CONFIRM);
        } finally {
          await client.query("rollback");
        }
      });

      it("an ordinary link edit is untouched — the gate did not narrow roster work", async () => {
        // The additive test every gate in this family carries: the office
        // correcting the relation on a link still works, confirmation columns
        // unnamed and unchanged.
        const relabelled = await asUser(OFF, (c) =>
          c.query(
            `update student_guardians set relation = 'guardian', is_primary_contact = true
              where id = $1`,
            [s.sgSecPending],
          ),
        );
        expect(relabelled.rowCount).toBe(1);
      });

      // ── denying ─────────────────────────────────────────────────────────────
      it("a denial kills every link at that school, and nothing at another", async () => {
        // "No" at any stage kills the invitation, not one child of it — the
        // founder's ruling. GPAR2 is the multi-school family, so the same call
        // also proves the denial stops at the school boundary.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR2);
          expect((await idsNow("students")).sort()).toEqual(
            [s.stuPriB, s.stuS2].sort(),
          );

          expect(await denyNow(S1)).toBe(true);

          expect(await idsNow("students")).toEqual([s.stuS2]);
          expect(await idsNow("student_guardians")).toEqual([s.sgS2]);
          expect(await idsNow("guardians")).toEqual([s.gdnS2]);
        } finally {
          await client.query("rollback");
        }
      });

      it("after a denial the pending list is empty, every read is zero rows, and confirm refuses", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await pendingNow()).toHaveLength(1);

          expect(await denyNow(S1)).toBe(true);

          expect(await pendingNow()).toEqual([]);
          expect(await idsNow("students")).toEqual([]);
          expect(await idsNow("student_guardians")).toEqual([]);
          expect(await idsNow("guardians")).toEqual([]);
          expect(await confirmNow(S1, s.stuSec)).toBe(false);

          // Quiet-idempotent: a second denial has nothing left to stamp, and
          // says so without ever revealing whether links existed.
          expect(await denyNow(S1)).toBe(false);
        } finally {
          await client.query("rollback");
        }
      });

      it("a denial after a confirmation still closes the read", async () => {
        // A parent who said yes and then said no. The connection is suspended
        // either way — a denial that left an earlier confirmation standing
        // would leave the family's records open to an address they told the
        // school was wrong.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR);
          expect(await idsNow("students")).toEqual([s.stuPriA]);

          expect(await denyNow(S1)).toBe(true);

          expect(await idsNow("students")).toEqual([]);
          expect(await idsNow("student_guardians")).toEqual([]);
          expect(await idsNow("guardians")).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("a denial refuses quietly for a caller with no guardian row at that school", async () => {
        const res = await asUser(GPAR3, (c) =>
          c.query<{ ok: boolean }>("select public.parent_deny_links($1) as ok", [S2]),
        );
        expect(one(res).ok).toBe(false);
      });

      it("a denial lands one ledger row of ids and a count, and never touches the login", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await denyNow(S1)).toBe(true);

          await client.query("reset role");
          const evt = one(
            await client.query<{
              payload: Record<string, unknown>;
              entity_id: string;
              actor_id: string | null;
            }>(
              `select payload, entity_id, actor_id from public.events
                where action = 'parent.links_denied'`,
            ),
          );
          expect(evt.entity_id).toBe(s.gdnS1c);
          expect(evt.payload).toEqual({
            school_id: S1,
            guardian_id: s.gdnS1c,
            denied_count: 1,
          });
          expect(evt.actor_id).toBeNull();

          // Severing the login itself stays the school's act, through the
          // privileged path the 1e trigger governs — a parent saying no must
          // not be able to delete their own sign-in as a side effect.
          const guardian = one(
            await client.query<{ user_id: string | null }>(
              "select user_id from public.guardians where id = $1",
              [s.gdnS1c],
            ),
          );
          expect(guardian.user_id).toBe(GPAR3);
        } finally {
          await client.query("rollback");
        }
      });

      // ── staleness by authorship: the wrong-link correction ──────────────────
      it("re-linking to a corrected account voids a stale CONFIRMATION — B starts at pending", async () => {
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await confirmNow(S1, s.stuSec)).toBe(true);
          expect(await idsNow("students")).toEqual([s.stuSec]);

          // The school corrects the address: the privileged relink path, the
          // same one the parent's sign-in uses, by the office (#64, #239).
          await claimsAs(OFF);
          const relinked = await client.query(
            `update guardians set user_id = $1 where id = $2 and school_id = $3`,
            [GPAR4, s.gdnS1c, S1],
          );
          expect(relinked.rowCount).toBe(1);

          // The corrected account inherits a PENDING link, never a confirmed
          // one — nobody is signed in on somebody else's yes.
          await claimsAs(GPAR4);
          expect(await idsNow("students")).toEqual([]);
          expect((await pendingNow()).map((r) => r.student_id)).toEqual([s.stuSec]);
          expect(await confirmNow(S1, s.stuSec)).toBe(true);
          expect(await idsNow("students")).toEqual([s.stuSec]);

          // And the wrong address is left with nothing at all.
          await claimsAs(GPAR3);
          expect(await idsNow("students")).toEqual([]);
          expect(await idsNow("student_guardians")).toEqual([]);
          expect(await idsNow("guardians")).toEqual([]);
          expect(await pendingNow()).toEqual([]);
        } finally {
          await client.query("rollback");
        }
      });

      it("re-linking voids a stale DENIAL too — B is pending, not denied", async () => {
        // The wrong-address case the workflow actually starts from: the person
        // who received the invitation says no, the school fixes the address,
        // and the real parent must not inherit the stranger's refusal.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await denyNow(S1)).toBe(true);

          await claimsAs(OFF);
          await client.query(
            `update guardians set user_id = $1 where id = $2 and school_id = $3`,
            [GPAR4, s.gdnS1c, S1],
          );

          await claimsAs(GPAR4);
          expect((await pendingNow()).map((r) => r.student_id)).toEqual([s.stuSec]);
          expect(await confirmNow(S1, s.stuSec)).toBe(true);
          expect(await idsNow("students")).toEqual([s.stuSec]);
        } finally {
          await client.query("rollback");
        }
      });

      // ── the school's own view ───────────────────────────────────────────────
      it("staff read the four new columns through their existing surface — a denial is visible to the school", async () => {
        // How the school sees a refusal before the 2c screen ships: no new
        // policy, no new grant, just the columns arriving on a read they
        // already hold.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(GPAR3);
          expect(await denyNow(S1)).toBe(true);

          for (const uid of [P1, TSEC] as const) {
            await claimsAs(uid);
            const row = one(
              await client.query<{
                confirmed_at: string | null;
                denied_at: string | null;
                denied_by: string | null;
              }>(
                `select confirmed_at, denied_at, denied_by from student_guardians
                  where id = $1`,
                [s.sgSecPending],
              ),
            );
            expect(row.denied_at, `user ${uid} must see the denial`).not.toBeNull();
            expect(row.denied_by).toBe(GPAR3);
            expect(row.confirmed_at).toBeNull();
          }
        } finally {
          await client.query("rollback");
        }
      });

      // ── F31: deleting the link that connects a parent to their child ────────
      // 1f gated INSERT and UPDATE on this table and left DELETE alone, saying
      // so in a comment: a delete can only take access away, never hand it out.
      // True, and not harmless — student_guardians_school_scope is FOR ALL
      // against a live delete grant, so an in-division teacher could cut a
      // parent off from their own child in one statement, with nothing in the
      // ledger to show it. Denial-class harm rather than disclosure, which is
      // why it is closed here rather than in 1f, and closed the same way: the
      // question is about the guardian the link points at, never the link's own
      // columns.
      describe("deleting a login-carrying link (F31)", () => {
        const noLoginLink = async (): Promise<string> => {
          const guardianId = one(
            await client.query<{ id: string }>(
              `insert into guardians (school_id, full_name)
               values ($1, 'No Login Parent') returning id`,
              [S1],
            ),
          ).id;
          return one(
            await client.query<{ id: string }>(
              `insert into student_guardians (school_id, student_id, guardian_id)
               values ($1, $2, $3) returning id`,
              [S1, s.stuPriB, guardianId],
            ),
          ).id;
        };

        it("whoever records families still deletes an ordinary no-login link", async () => {
          // Roster work, untouched: a guardian with no login means no account
          // loses anything, so this is data entry rather than an access change.
          // Since #64 that is the office's (pupils.admit).
          await client.query("begin");
          try {
            const linkId = await noLoginLink();
            await client.query("set local role authenticated");
            await claimsAs(OFF);
            const del = await client.query(
              "delete from student_guardians where id = $1",
              [linkId],
            );
            expect(del.rowCount).toBe(1);
          } finally {
            await client.query("rollback");
          }
        });

        it("deleting a link to a guardian carrying a login needs 'admit children' (#239): given it, a teacher may", async () => {
          const err = await inTx(async (as) => {
            await giveAbility(TSEC, "pupils.admit");
            await as(TSEC);
            return attempt("delete from student_guardians where id = $1", [s.sgSecPending]);
          });
          expect(err).toBeNull();
        });

        it("without it the trigger refuses, even on a path that skips the table rules, and the link stays", async () => {
          await client.query("begin");
          try {
            await claimsAs(CNS);
            const err = await attempt("delete from student_guardians where id = $1", [s.sgPriA]);
            expect(err?.message).toMatch(REFUSED_UNLINK);
            expect((await client.query("select id from student_guardians where id = $1", [s.sgPriA])).rowCount).toBe(1);
          } finally {
            await client.query("rollback");
          }
        });

        it("the office still can — correcting a wrong link is its act; the principal no longer writes links (#64)", async () => {
          const principal = await asUser(P1, (c) =>
            c.query("delete from student_guardians where id = $1", [s.sgSecPending]),
          );
          expect(principal.rowCount).toBe(0);
          for (const uid of [OFF] as const) {
            const del = await asUser(uid, (c) =>
              c.query("delete from student_guardians where id = $1", [s.sgSecPending]),
            );
            expect(del.rowCount, `user ${uid} must delete a login-carrying link`).toBe(1);
          }
        });

        it("another school's principal still cannot — zero rows, not a raise", async () => {
          // P2 holds nothing in school 1; what stops them is the table rules,
          // a layer above the trigger.
          const del = await asUser(P2, (c) =>
            c.query("delete from student_guardians where id = $1", [s.sgSecPending]),
          );
          expect(del.rowCount).toBe(0);
        });
      });
    });
  });

  // ── identity_claims: append-only provenance (F28) ────────────────────────────
  // The external-ID registry shipped under one FOR ALL policy against a full
  // select/insert/update/delete grant, so an in-division teacher could DELETE the
  // admission-number claim that proves which child a number belongs to — and the
  // register-conflict alarm in commit_document_identity would then hand that
  // number to someone else. 20260801220000 splits the policy into SELECT +
  // INSERT with the predicate copied verbatim, and revokes the update and delete
  // grants. The cases below pin both halves: what stays possible, and what stops.
  it("no role can delete an identity claim — provenance is append-only", async () => {
    // A privileged principal and an IN-DIVISION teacher: the two who could
    // delete a claim before. Revoking the grant refuses the command outright,
    // which is a stronger floor than matching zero rows through RLS.
    for (const uid of [P1, TPRI] as const) {
      await expect(
        asUser(uid, (c) =>
          c.query("delete from identity_claims where id = $1", [s.icPriA]),
        ),
        `user ${uid} must not delete an identity claim`,
      ).rejects.toThrow(/permission denied for table identity_claims/i);
    }
  });

  it("no role can update an identity claim — a claim is superseded, never rewritten", async () => {
    for (const uid of [P1, TPRI] as const) {
      await expect(
        asUser(uid, (c) =>
          c.query("update identity_claims set value = 'ADM-REWRITTEN' where id = $1", [
            s.icPriA,
          ]),
        ),
        `user ${uid} must not update an identity claim`,
      ).rejects.toThrow(/permission denied for table identity_claims/i);
    }
  });

  it("cannot place a child in another school's Section (the table rules, and the composite FK beneath them)", async () => {
    // Own school_id, school 2's Section and session ⇒ no parent row. Even for
    // someone who puts children into Sections, the table rules refuse a
    // Section outside their school (#64); on the owner connection, where no
    // rule applies, the composite key refuses it, and the guard says nothing.
    const insert = `insert into enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from)
       values ($1, $2, $3, $4, $5, '2026-06-01')`;
    await inTx(async (as) => {
      await giveAbility(OFF, "pupils.place");
      await as(OFF);
      expect((await attempt(insert, [S1, s.stuPriA, s.admPriA, s.secS2, s.sess2]))?.message).toMatch(/row-level security/i);
      await as(null);
      const err = await attempt(insert, [S1, s.stuPriA, s.admPriA, s.secS2, s.sess2]);
      expect(err?.message).toMatch(/enrollments_section_id_session_id_school_id_fkey/);
      expect(err?.hint).toBeUndefined();
    });
  });

  it("cannot link a student to another school's guardian (composite FK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into student_guardians (school_id, student_id, guardian_id)
           values ($1, $2, $3)`,
          [S1, s.stuPriA, s.gdnS2],
        ),
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it("the office places a newly admitted child in a Section of its school, never another school's; a teacher does not (WITH CHECK, #64)", async () => {
    // A child admitted into Class III and not yet placed, made on the owner
    // connection; then the office places them.
    await inTx(async (as) => {
      const child = await insStudent(S1, "Waiting Child");
      const admission = await insId(
        `insert into student_admissions (school_id, student_id, admitted_on, class_level_id)
         values ($1, $2, '2026-06-01', $3) returning id`,
        [S1, child, s.lvl3],
      );
      const place = (section: string, session: string, school = S1) =>
        attempt(
          `insert into enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from)
           values ($1, $2, $3, $4, $5, '2026-06-01')`,
          [school, child, admission, section, session],
        );
      await as(TPRI);
      expect((await place(s.secPriB, s.sess1))?.message).toMatch(/row-level security/i);
      await as(OFF);
      expect((await place(s.secS2, s.sess2, S2))?.message).toMatch(/row-level security/i);
      expect(await place(s.secPriB, s.sess1)).toBeNull();
    });
  });

  // ── class_roster view: today's children of each Section (security invoker) ──
  it("class_roster shows every Section's children to every member of staff, and only in their own school", async () => {
    // A child's name and Section are read school-wide by staff (step 5a), so
    // a Class III teacher sees Class VII's roster too; marks, a child's details
    // and writes follow the access rule (#64).
    for (const uid of [TPRI, TSEC, OFF]) {
      const rows = await asUser(uid, (c) =>
        c.query<{ id: string; section_id: string }>("select id, section_id from class_roster"),
      );
      const bySection = Object.fromEntries(rows.rows.map((r) => [r.id, r.section_id]));
      expect(bySection[s.stuPriA], uid).toBe(s.secPriA);
      expect(bySection[s.stuPriB], uid).toBe(s.secPriB);
      expect(bySection[s.stuSec], uid).toBe(s.secSec);
      expect(bySection[s.stuS2], uid).toBeUndefined();
    }
    // Cross-school: school 2's principal sees only school 2's roster.
    const p2 = await asUser(P2, (c) =>
      c.query<{ id: string }>("select id from class_roster"),
    );
    expect(p2.rows.map((r) => r.id)).toContain(s.stuS2);
    expect(p2.rows.map((r) => r.id)).not.toContain(s.stuPriA);
    // A parent reads no roster, their own child's included.
    expect(await visibleIds(GPAR, "class_roster")).toEqual([]);
  });

  // ── THE golden-record headline: a student survives a section move ───────────
  it("a student keeps her marks when she moves to another Section", async () => {
    await inTx(async (as) => {
      // stuPriA holds a place in 3-A (enrPriA) and has a mark (mrkPriA).
      // Someone who puts children into Sections (#64) moves her to 3-B from 1
      // June: the 3-A place ends the day before and a new one begins; the
      // durable students.id is unchanged.
      await giveAbility(OFF, "pupils.place");
      await as(OFF);
      await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrPriA, s.secPriB]);
      await as(P1);
      // Her mark (keyed on student_id, not Section) is untouched: the
      // published one, which the principal sees (#64).
      const mark = await client.query("select id from marks where id = $1", [s.mrkPubPriA]);
      expect(mark.rows).toHaveLength(1);
      // She now appears in 3-B's roster, and no longer in 3-A's.
      const roster = await client.query<{ section_id: string }>(
        "select section_id from class_roster where id = $1",
        [s.stuPriA],
      );
      expect(roster.rows.map((r) => r.section_id)).toEqual([s.secPriB]);
    });
  });

  // ── status is vocab-backed (B5): CHECK replaced by a vocab trigger ──────────
  it("a status value not in vocab is rejected by the trigger", async () => {
    await client.query("begin");
    try {
      await expect(
        client.query("update marks set status = 'bogus' where id = $1", [s.mrkPriA]),
      ).rejects.toThrow(/not a valid marks_status/i);
    } finally {
      await client.query("rollback");
    }
  });

  it("a seeded global status value is accepted", async () => {
    await client.query("begin");
    try {
      const res = await client.query(
        "update attendance set status = 'medical_leave' where id = $1",
        [s.attPriA],
      );
      expect(res.rowCount).toBe(1);
    } finally {
      await client.query("rollback");
    }
  });

  it("a school's own status words are refused: a status is one of Rahat's (#88)", async () => {
    // Until step 5a a school's vocab row extended its statuses; the app knew
    // only Rahat's four marks, so it could store a mark the screens would
    // drop. The admin may still add school rows, but no status takes them.
    await inTx(async (as) => {
      await as(ADM);
      await client.query(
        "insert into vocab (school_id, domain, code, label) values ($1, 'attendance_status', 'half_day', 'Half day')",
        [S1],
      );
      // Today's mark, taken by a teacher: since step 5b only a teacher records
      // attendance, and only for the last seven days (20261001150000).
      await as(null);
      const todays = await insId(
        `insert into attendance (school_id, section_id, student_id, day, status)
         values ($1, $2, $3, (now() at time zone 'Asia/Kolkata')::date, 'present') returning id`,
        [S1, s.secPriA, s.stuPriA],
      );
      await as(TPRI);
      const err = await attempt("update attendance set status = 'half_day' where id = $1", [todays]);
      expect(err?.code).toBe("23514");
      expect(err?.message).toMatch(/not a valid attendance_status/i);
      // Rahat's own four still go in.
      const global = await client.query<{ code: string }>(
        "select code from vocab where school_id is null and domain = 'attendance_status' order by code",
      );
      expect(global.rows.map((r) => r.code)).toEqual(["absent", "approved_leave", "medical_leave", "present"]);
      for (const { code } of global.rows) {
        expect(await attempt("update attendance set status = $2 where id = $1", [todays, code]), code).toBeNull();
      }
      // And a mark is given, or absent.
      expect(await attempt("update marks set status = 'absent', obtained_marks = null where id = $1", [s.mrkPriA])).toBeNull();
      expect((await attempt("update marks set status = 'late' where id = $1", [s.mrkPriA]))?.message).toMatch(
        /not a valid marks_status/i,
      );
    });
  });

  // ── Positive controls + no-JWT floor ────────────────────────────────────────
  it("a group's teacher can add a test to it; the principal cannot (#64)", async () => {
    const res = await asUser(TSEC, (c) =>
      c.query(
        `insert into assessments (school_id, teaching_group_id, name, max_marks)
         values ($1, $2, 'New test', 20)`,
        [S1, s.grpSec],
      ),
    );
    expect(res.rowCount).toBe(1);
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into assessments (school_id, teaching_group_id, name, max_marks)
           values ($1, $2, 'New test', 20)`,
          [S1, s.grpSec],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("an authenticated connection with no JWT sees no rows", async () => {
    await client.query("begin");
    try {
      await client.query("set local role authenticated");
      const res = await client.query("select id from students");
      expect(res.rows).toHaveLength(0);
    } finally {
      await client.query("rollback");
    }
  });

  // ── No self-provisioning: an auth-user insert provisions NOTHING (F32) ──────
  // Rahat is invite-only. Accounts are created by the school or by Rahat, and
  // every one of them is born through a controlled path that does its own
  // explicit provisioning (a parent's sign-in when the office accepts their
  // child's application, lib/admissions/parent-sign-in.ts; staff added by the
  // admin; a school and its admin by the Rahat team). The testing-era trigger
  // on_auth_user_created did the opposite — it gave EVERY new auth user a
  // 'My school' tenant and a principal staff row, including every parent
  // invited by inviteUserByEmail. Migration 20260806130000 retired it. This is
  // the rule: an auth.users row on its own grants no tenant and no membership.
  it("a new auth user is provisioned NOTHING — no school, no staff row", async () => {
    const NEWUSER = "00000000-9999-9999-9999-000000000001";
    await client.query("begin");
    try {
      const schoolsBefore = one(
        await client.query<{ n: string }>("select count(*)::text as n from schools"),
      ).n;

      await client.query("insert into auth.users (id, email) values ($1, $2)", [
        NEWUSER,
        "fresh@example.test",
      ]);

      // No membership of any school, in any role.
      const staffRows = await client.query<{ role: string; school_id: string }>(
        "select role, school_id from staff where user_id = $1",
        [NEWUSER],
      );
      expect(staffRows.rows).toEqual([]);

      // And no tenant conjured for them — the school count is untouched.
      const schoolsAfter = one(
        await client.query<{ n: string }>("select count(*)::text as n from schools"),
      ).n;
      expect(schoolsAfter).toBe(schoolsBefore);

      // Named explicitly so a re-introduced trigger is unmistakable in the
      // failure output rather than showing up only as a count that moved.
      const ghosts = await client.query<{ name: string; slug: string }>(
        "select name, slug from schools where name = 'My school'",
      );
      expect(ghosts.rows).toEqual([]);
    } finally {
      await client.query("rollback");
    }
  });

  // The trigger and its function must be GONE, not merely disabled — a disabled
  // trigger is one `alter table ... enable` away from provisioning again.
  it("the self-provisioning trigger and its function no longer exist", async () => {
    const trig = await client.query<{ tgname: string }>(
      "select tgname from pg_trigger where tgname = 'on_auth_user_created'",
    );
    expect(trig.rows).toEqual([]);

    const fn = await client.query<{ proname: string }>(
      `select p.proname from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'handle_new_user'`,
    );
    expect(fn.rows).toEqual([]);
  });

  // ── records on Sections (step 5a, 20261001120000) ───────────────────────────
  // A child is admitted to the school, holds a dated place in one Section each
  // session, and studies subjects in teaching groups; attendance is marked on
  // the Section, a test belongs to a group, and a mark needs the child's
  // membership of it (docs/school-architecture.md, parts 4, 6, 8 and 9). The
  // cases below are part 13's "Step 5" requirements, each named by its issue.
  // Fixtures that outlive one case are made on the owner connection in
  // beforeAll; every case runs in a transaction that rolls back.
  describe("records on Sections (step 5a)", () => {
    const CUSTK = "00000000-1111-1111-1111-00000000000a"; // school 1, on a kind the school added (role 'custom')
    const TEND = "00000000-1111-1111-1111-00000000000b"; // school 1 teacher whose only assignment ended on 30 June 2026
    const TCT = "00000000-1111-1111-1111-00000000000c"; // school 1 teacher who is only Class teacher of 7-A
    const objS1 = `${S1}/66666666-6666-6666-6666-666666666666/original.jpg`;
    const fx = {} as { custStaff: string; dlS1: string; next: string; sanskrit: string };

    /** Inside inTx: the ids the current role reads from a table. */
    const idsNow = async (table: string) =>
      (await client.query<{ id: string }>(`select id from ${table}`)).rows.map((r) => r.id);
    /** Inside inTx: one row of one statement. */
    const rowOf = async <T extends QueryResultRow>(sql: string, params: unknown[] = []) =>
      one(await client.query<T>(sql, params));
    const staffIdOf = (uid: string) =>
      insId("select id from staff where user_id = $1 and school_id = $2", [uid, S1]);

    beforeAll(async () => {
      // A kind of account the school added itself: its people derive the role
      // word 'custom' (step 4a), whatever role the row is written with.
      const kind = await insId(
        `insert into staff_kinds (school_id, name, description, codes)
         values ($1, 'Hostel warden', 'Looks after the boarders', '{}'::text[]) returning id`,
        [S1],
      );
      await client.query("insert into auth.users (id, email) values ($1, 'custk@example.test')", [CUSTK]);
      fx.custStaff = await insId(
        `insert into staff (school_id, user_id, role, kind_id, full_name, email)
         values ($1, $2, 'teacher', $3, 'Hostel Warden', 'custk@example.test') returning id`,
        [S1, CUSTK, kind],
      );
      await addStaff(TEND, S1, "teacher", "tend");
      await addStaff(TCT, S1, "teacher", "tct");
      await client.query(
        `insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from, valid_to)
         values ($1, $2, $3, '2026-04-01', '2026-06-30')`,
        [S1, await staffIdOf(TEND), s.grpPriA],
      );
      await client.query(
        `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
         values ($1, $2, 'class_teacher', $3, '2026-04-01')`,
        [S1, await staffIdOf(TCT), s.secSec],
      );
      // A form's link to a child, and a scan in the documents bucket.
      fx.dlS1 = await insId(
        `insert into document_links (school_id, document_id, entity_type, entity_id)
         values ($1, $2, 'student', $3) returning id`,
        [S1, s.docS1, s.stuPriA],
      );
      await client.query("insert into storage.objects (bucket_id, name) values ('documents', $1)", [objS1]);
      fx.next = await insId("select id from academic_sessions where school_id = $1 and name = '2027-28'", [S1]);
      fx.sanskrit = await insId("select id from subjects where school_id = $1 and name = 'Sanskrit'", [S1]);
    });

    // ── the wall between schools ──────────────────────────────────────────────
    // Reads across the wall are the per-table loop at the top of the suite.
    it("nobody writes into another school's admissions, places, subjects, attendance, tests or marks; the refusal says nothing", async () => {
      // School 1's principal, against school 2's rows. Each rule first steps
      // aside for a caller with no original kind in the row's school, so the
      // policy refuses, without a rule's wording or hint about school 2.
      const inserts: Array<[string, string, unknown[]]> = [
        [
          "student_admissions",
          "insert into student_admissions (school_id, student_id, admitted_on, class_level_id) values ($1, $2, '2026-06-01', $3)",
          [S2, s.stuS2, s.lvlS2],
        ],
        [
          "enrollments",
          "insert into enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from) values ($1, $2, $3, $4, $5, '2026-06-01')",
          [S2, s.stuS2, s.admS2, s.secS2, s.sess2],
        ],
        [
          "subject_enrollments",
          "insert into subject_enrollments (school_id, student_id, session_id, subject_id, source, status, valid_from) values ($1, $2, $3, $4, 'chosen', 'exempt', '2026-06-01')",
          [S2, s.stuS2, s.sess2, s.subjS2],
        ],
        [
          "attendance",
          "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-05-02', 'present')",
          [S2, s.secS2, s.stuS2],
        ],
        [
          "marks",
          "insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 5)",
          [S2, s.asmS2, s.stuS2],
        ],
      ];
      for (const [table, sql, params] of inserts) {
        const err = await asUser(P1, (c) => c.query(sql, params)).then(
          () => null,
          (e: PgError) => e,
        );
        expect(err?.message, table).toMatch(/row-level security/i);
        expect(err?.hint, table).toBeUndefined();
      }
      const updates: Array<[string, string, string]> = [
        ["student_admissions", "update student_admissions set left_on = '2026-06-30', leaving_reason = 'x' where id = $1", s.admS2],
        ["enrollments", "update enrollments set roll_no = '9' where id = $1", s.enrS2],
        ["subject_enrollments", "update subject_enrollments set updated_at = now() where id = $1", s.seS2],
        ["attendance", "update attendance set status = 'absent' where id = $1", s.attS2],
        ["assessments", "update assessments set max_marks = 1 where id = $1", s.asmS2],
        ["marks", "update marks set obtained_marks = 1 where id = $1", s.mrkS2],
      ];
      await asUser(P1, async (c) => {
        for (const [table, sql, id] of updates) {
          expect((await c.query(sql, [id])).rowCount, table).toBe(0);
        }
        expect((await c.query("delete from marks where id = $1", [s.mrkS2])).rowCount).toBe(0);
      });
      // And the functions, which run as the caller, cannot reach across either.
      const moved = await asUser(P1, (c) =>
        c.query("select public.end_enrollment($1, '2026-06-30', 'withdrawn')", [s.enrS2]),
      ).then(
        () => null,
        (e: PgError) => e,
      );
      expect(moved?.hint).toBe("place_is_dated");
      const withdrawn = await asUser(P1, (c) =>
        c.query("select public.withdraw_student($1, '2026-06-30', 'Smuggled')", [s.stuS2]),
      ).then(
        () => null,
        (e: PgError) => e,
      );
      expect(withdrawn?.hint).toBe("not_admitted");
      const still = await client.query<{ valid_to: string | null }>("select valid_to from enrollments where id = $1", [s.enrS2]);
      expect(one(still).valid_to).toBeNull();
    });

    // ── who reaches what (#187) ───────────────────────────────────────────────
    describe("the school's own kinds reach only names and Sections (#187)", () => {
      it("a school-added kind derives 'custom': staff, holding only what it ticks (none here)", async () => {
        const row = one(await client.query<{ role: string }>("select role from staff where user_id = $1", [CUSTK]));
        expect(row.role).toBe("custom");
        const who = one(
          await asUser(CUSTK, (c) =>
            c.query<{ staff: boolean; codes: string[]; child: string[] }>(
              "select is_school_staff($1) as staff, my_codes($1) as codes, codes_for_child($1, $2) as child",
              [S1, s.stuPriA],
            ),
          ),
        );
        expect(who).toEqual({ staff: true, codes: [], child: [] });
      });

      it("reads every child's name and Section, and nothing else of their records", async () => {
        expect(await visibleIds(CUSTK, "students")).toEqual(
          expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]),
        );
        expect(await visibleIds(CUSTK, "enrollments")).toEqual(
          expect.arrayContaining([s.enrPriA, s.enrPriB, s.enrSec]),
        );
        expect(await visibleIds(CUSTK, "class_roster")).toEqual(
          expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]),
        );
        for (const table of [
          "student_admissions",
          "subject_enrollments",
          "attendance",
          "marks",
          "assessments",
        ]) {
          expect(await visibleIds(CUSTK, table), table).toEqual([]);
        }
        const objects = await asUser(CUSTK, (c) =>
          c.query("select name from storage.objects where bucket_id = 'documents'"),
        );
        expect(objects.rows).toEqual([]);
      });

      it("cannot add or change any of them; the refusal is the policy's, with no rule's wording", async () => {
        const inserts: Array<[string, string, unknown[]]> = [
          ["students", "insert into students (school_id, full_name) values ($1, 'Smuggled')", [S1]],
          [
            "student_admissions",
            "insert into student_admissions (school_id, student_id, admitted_on, class_level_id) values ($1, $2, '2026-06-01', $3)",
            [S1, s.stuPriA, s.lvl3],
          ],
          [
            "enrollments",
            "insert into enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from) values ($1, $2, $3, $4, $5, '2026-06-01')",
            [S1, s.stuPriA, s.admPriA, s.secPriB, s.sess1],
          ],
          [
            "subject_enrollments",
            "insert into subject_enrollments (school_id, student_id, session_id, subject_id, source, status, valid_from) values ($1, $2, $3, $4, 'chosen', 'exempt', '2026-06-01')",
            [S1, s.stuPriA, s.sess1, s.subjS1],
          ],
          [
            "attendance",
            "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-05-02', 'present')",
            [S1, s.secPriA, s.stuPriA],
          ],
          [
            "assessments",
            "insert into assessments (school_id, teaching_group_id, name, max_marks) values ($1, $2, 'Warden test', 10)",
            [S1, s.grpPriA],
          ],
          [
            "marks",
            "insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 5)",
            [S1, s.asmPriB, s.stuPriA],
          ],
          [
            "storage.objects",
            "insert into storage.objects (bucket_id, name) values ('documents', $1)",
            [`${S1}/77777777-7777-7777-7777-777777777777/original.jpg`],
          ],
        ];
        for (const [table, sql, params] of inserts) {
          const err = await asUser(CUSTK, (c) => c.query(sql, params)).then(
            () => null,
            (e: PgError) => e,
          );
          expect(err?.message, table).toMatch(/row-level security/i);
          expect(err?.hint, table).toBeUndefined();
        }
        const updates: Array<[string, string]> = [
          ["students", "update students set full_name = full_name where id = $1"],
          ["student_admissions", "update student_admissions set class_level_id = class_level_id where id = $1"],
          ["enrollments", "update enrollments set roll_no = '9' where id = $1"],
          ["subject_enrollments", "update subject_enrollments set updated_at = now() where id = $1"],
          ["attendance", "update attendance set status = 'absent' where id = $1"],
          ["assessments", "update assessments set name = 'Renamed' where id = $1"],
          ["marks", "update marks set obtained_marks = 1 where id = $1"],
        ];
        const ids: Record<string, string> = {
          students: s.stuPriA,
          student_admissions: s.admPriA,
          enrollments: s.enrPriA,
          subject_enrollments: s.sePriA,
          attendance: s.attPriA,
          assessments: s.asmPriA,
          marks: s.mrkPriA,
        };
        await asUser(CUSTK, async (c) => {
          for (const [table, sql] of updates) {
            const res = await c.query(sql, [ids[table]]);
            expect(res.rowCount, table).toBe(0);
          }
        });
      });

      it("a teaching assignment from the admin still reaches no marks, attendance or tests", async () => {
        // Since #64 the kind's ticks decide: a teaching group's tests and marks
        // are for those who teach it AND hold "enter marks", and attendance for
        // those who hold its ticks. This kind holds none.
        await inTx(async (as) => {
          await as(ADM);
          await client.query(
            "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-04-01')",
            [S1, fx.custStaff, s.grpPriA],
          );
          await as(CUSTK);
          // Teaching the group is not entering its marks: that is the tick (#64).
          const asks = await rowOf<{ teaches: boolean; marks: boolean }>(
            "select teaches_group($1) as teaches, $1 in (select groups_i_mark()) as marks",
            [s.grpPriA],
          );
          expect(asks).toEqual({ teaches: true, marks: false });
          for (const table of ["marks", "attendance", "assessments", "student_admissions"]) {
            expect(await idsNow(table), table).toEqual([]);
          }
          // Who is in the group they teach, they do see.
          expect(await idsNow("subject_enrollments")).toEqual(expect.arrayContaining([s.sePriA]));
          const test = await attempt(
            "insert into assessments (school_id, teaching_group_id, name, max_marks) values ($1, $2, 'Warden test', 10)",
            [S1, s.grpPriA],
          );
          expect(test?.message).toMatch(/row-level security/i);
          const att = await attempt(
            "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-05-02', 'present')",
            [S1, s.secPriA, s.stuPriA],
          );
          expect(att?.message).toMatch(/row-level security/i);
          const upd = await client.query("update assessments set name = 'Renamed' where id = $1", [s.asmPriA]);
          expect(upd.rowCount).toBe(0);
        });
      });

    });

    // ── nothing a child holds is deleted (#146) ───────────────────────────────
    describe("a child is never deleted, and neither is a form (#146)", () => {
      it("nobody signed in deletes a child: no delete grant, for the principal and the admin too", async () => {
        for (const uid of [P1, ADM, OFF, CNS, TPRI]) {
          await expect(
            asUser(uid, (c) => c.query("delete from students where id = $1", [s.stuPriB])),
            uid,
          ).rejects.toThrow(/permission denied for table students/i);
        }
      });

      it("a child's places, admissions, subjects, marks, attendance, parent links, notices, remarks, notes on record, issued documents and the application that admitted them refuse the delete; nothing else holds it", async () => {
        const fks = await client.query<{ tbl: string; action: string }>(
          `select conrelid::regclass::text as tbl, confdeltype::text as action
             from pg_constraint
            where confrelid = 'public.students'::regclass and contype = 'f'
            order by 1`,
        );
        const restrict = fks.rows.filter((r) => r.action === "r").map((r) => r.tbl);
        expect(restrict).toEqual([
          "admission_applications",
          "attendance",
          "enrollments",
          "issued_documents",
          "marks",
          "notice_recipients",
          "notices",
          "record_notes",
          "remarks",
          "student_admissions",
          "student_guardians",
          "subject_enrollments",
        ]);
        // A working document made for the child stays its author's, forgetting the child (20261103120000),
        // and so does a request to issue one (20261103140000).
        expect(fks.rows.filter((r) => r.action === "n").map((r) => r.tbl)).toEqual(["document_issue_requests", "workspace_documents"]);
        // The rest go with a child only the Rahat team removes.
        expect(fks.rows.filter((r) => r.action !== "r" && r.action !== "n").every((r) => r.action === "c")).toBe(true);

        await inTx(async () => {
          // Even the owner connection is refused for a child with records…
          // (stuPriB: stuPriA's consent would refuse first, by its own floor)
          const withRecords = await attempt("delete from students where id = $1", [s.stuPriB]);
          expect(withRecords?.message).toMatch(/violates foreign key constraint/i);
          // …or with nothing but a parent link…
          const linked = await insStudent(S1, "Linked Only");
          const guardian = await insId("insert into guardians (school_id, full_name) values ($1, 'G') returning id", [S1]);
          await client.query(
            "insert into student_guardians (school_id, student_id, guardian_id) values ($1, $2, $3)",
            [S1, linked, guardian],
          );
          const link = await attempt("delete from students where id = $1", [linked]);
          expect(link?.message).toMatch(/student_guardians_student_id_school_id_fkey/);
          // …while a child the Rahat team added by mistake, with nothing yet, goes.
          const bare = await insStudent(S1, "Added By Mistake");
          expect((await client.query("delete from students where id = $1", [bare])).rowCount).toBe(1);
        });
      });

      it("a form is never deleted, and a form's links are add-only", async () => {
        for (const uid of [P1, ADM, OFF, TPRI]) {
          await expect(
            asUser(uid, (c) => c.query("delete from documents where id = $1", [s.docS1])),
            uid,
          ).rejects.toThrow(/permission denied for table documents/i);
          await expect(
            asUser(uid, (c) => c.query("update document_links set confidence = 1 where id = $1", [fx.dlS1])),
            uid,
          ).rejects.toThrow(/permission denied for table document_links/i);
          await expect(
            asUser(uid, (c) => c.query("delete from document_links where id = $1", [fx.dlS1])),
            uid,
          ).rejects.toThrow(/permission denied for table document_links/i);
        }
      });
    });

    // ── tests (#73) ───────────────────────────────────────────────────────────
    describe("tests belong to a teaching group and are never deleted (#73)", () => {
      it("nobody deletes a test, and the owner connection cannot take its marks with it", async () => {
        for (const uid of [P1, ADM, OFF, TPRI]) {
          await expect(
            asUser(uid, (c) => c.query("delete from assessments where id = $1", [s.asmPriA])),
            uid,
          ).rejects.toThrow(/permission denied for table assessments/i);
        }
        await inTx(async () => {
          const err = await attempt("delete from assessments where id = $1", [s.asmPriA]);
          expect(err?.message).toMatch(/marks_assessment_id_school_id_fkey/);
        });
      });

      it("only a teacher of the test's group adds or changes its tests; the principal, office, counsellor and admin do not (#64)", async () => {
        const add = (uid: string, group: string) =>
          asUser(uid, (c) =>
            c.query(
              "insert into assessments (school_id, teaching_group_id, name, max_marks) values ($1, $2, 'Spelling', 20)",
              [S1, group],
            ),
          ).then(
            () => "added",
            (e: PgError) => e.message,
          );
        expect(await add(TPRI, s.grpPriA)).toBe("added");
        // Another Section's group of the same Class is not hers.
        expect(await add(TPRI, s.grpPriB)).toMatch(/row-level security/i);
        expect(await add(TSEC, s.grpPriA)).toMatch(/row-level security/i);
        expect(await add(TEND, s.grpPriA)).toMatch(/row-level security/i);
        for (const uid of [P1, OFF, CNS, ADM]) {
          expect(await add(uid, s.grpPriB), uid).toMatch(/row-level security/i);
        }
        const rename = async (uid: string, test: string) =>
          (await asUser(uid, (c) => c.query("update assessments set name = 'Renamed' where id = $1", [test]))).rowCount;
        expect(await rename(TPRI, s.asmPriA)).toBe(1);
        expect(await rename(TPRI, s.asmPriB)).toBe(0);
        expect(await rename(TSEC, s.asmPriA)).toBe(0);
        for (const uid of [P1, OFF, CNS, ADM]) {
          expect(await rename(uid, s.asmSec), uid).toBe(0);
        }
        // A teacher sees her own groups' tests, published or not, and no
        // other group's (#64).
        const tpri = await visibleIds(TPRI, "assessments");
        expect(tpri).toEqual(expect.arrayContaining([s.asmPriA, s.asmPubPriA]));
        expect(tpri).not.toContain(s.asmSec);
        expect(tpri).not.toContain(s.asmPubSec);
      });

      it("a test keeps its teaching group, a known part of assessment, its session and its marks", async () => {
        await inTx(async (as) => {
          await as(TPRI);
          expect(await hintFrom("update assessments set teaching_group_id = $1 where id = $2", [s.grpPriB, s.asmPriA])).toBe(
            "record_moves",
          );
          expect(await hintFrom("update assessments set teaching_group_id = $1 where id = $2", [s.grpSec, s.asmPriA])).toBe(
            "record_moves",
          );
          expect(
            await hintFrom(
              "insert into assessments (school_id, teaching_group_id, name, max_marks, component) values ($1, $2, 'Viva', 10, 'viva')",
              [S1, s.grpPriA],
            ),
          ).toBe("test_component_unknown");
          expect(
            await hintFrom(
              "insert into assessments (school_id, teaching_group_id, name, max_marks, component) values ($1, $2, 'Practical', 10, 'practical')",
              [S1, s.grpPriA],
            ),
          ).toBe("no error");
          expect(
            await hintFrom(
              "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, 'Late', 10, '2027-04-02')",
              [S1, s.grpPriA],
            ),
          ).toBe("test_outside_session");
          // mrkPriA is 80 out of 100.
          expect(await hintFrom("update assessments set max_marks = 50 where id = $1", [s.asmPriA])).toBe("test_max_below_mark");
          // Moved to 3-B from 1 June (by the principal), stuPriA was not in
          // English for 3-A on 15 June.
          await asPlacer(as);
          await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrPriA, s.secPriB]);
          await as(TPRI);
          expect(await hintFrom("update assessments set conducted_on = '2026-06-15' where id = $1", [s.asmPriA])).toBe(
            "test_date_strands_marks",
          );
          // The session is the group's, whatever the caller sends.
          const made = await rowOf<{ session_id: string }>(
            "insert into assessments (school_id, teaching_group_id, session_id, name, max_marks) values ($1, $2, $3, 'Quiz', 5) returning session_id",
            [S1, s.grpPriA, fx.next],
          );
          expect(made.session_id).toBe(s.sess1);
        });
      });
    });

    // ── the record's child must be in the Section or group (#87) ──────────────
    describe("attendance needs a place, and a mark needs a membership (#87)", () => {
      it("attendance is taken only for a child placed in that Section that day", async () => {
        // On the owner connection: the place check binds everyone, and these
        // past days are older than the seven a teacher can change (step 5b),
        // which "attendance: any teacher, the last seven days" proves.
        await inTx(async () => {
          const mark = (section: string, student: string, day: string) =>
            hintFrom(
              "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, $4, 'present')",
              [S1, section, student, day],
            );
          expect(await mark(s.secPriB, s.stuPriA, "2026-05-02")).toBe("attendance_needs_place");
          expect(await mark(s.secPriA, s.stuPriA, "2026-03-30")).toBe("attendance_needs_place");
          expect(await mark(s.secPriA, s.stuPriA, "2026-05-02")).toBe("no error");
          await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrPriA, s.secPriB]);
          expect(await mark(s.secPriA, s.stuPriA, "2026-06-02")).toBe("attendance_needs_place");
          expect(await mark(s.secPriB, s.stuPriA, "2026-06-02")).toBe("no error");
          expect(await mark(s.secPriA, s.stuPriA, "2026-05-30")).toBe("no error");
          // One mark per child per day, whichever Section it is written for.
          const twice = await attempt(
            "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-06-02', 'absent')",
            [S1, s.secPriB, s.stuPriA],
          );
          expect(twice?.code).toBe("23505");
          // The session is the Section's, never the caller's.
          const row = await rowOf<{ session_id: string }>(
            `insert into attendance (school_id, section_id, session_id, student_id, day, status)
             values ($1, $2, $3, $4, '2026-05-03', 'present') returning session_id`,
            [S1, s.secSec, fx.next, s.stuSec],
          );
          expect(row).toEqual({ session_id: s.sess1 });
        });
      });

      it("a mark is given only to a child in the test's group, never above its maximum", async () => {
        await inTx(async (as) => {
          // Marks are entered by the test's group's teacher (#64).
          await as(TPRI);
          const give = (test: string, student: string) =>
            hintFrom("insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 10)", [
              S1,
              test,
              student,
            ]);
          // A child of another Class, and another Section of the same Class.
          expect(await give(s.asmPriA, s.stuSec)).toBe("mark_needs_membership");
          expect(await give(s.asmPriA, s.stuPriB)).toBe("mark_needs_membership");
          expect(await hintFrom("update marks set obtained_marks = 101 where id = $1", [s.mrkPriA])).toBe("mark_over_max");
          // The group's own teacher gives a mark to a child in the group.
          await as(TSEC);
          const test = await rowOf<{ id: string }>(
            "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, 'Essay', 20, '2026-07-01') returning id",
            [S1, s.grpSec],
          );
          expect(
            await hintFrom("insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 15)", [
              S1,
              test.id,
              s.stuSec,
            ]),
          ).toBe("no error");
          expect(
            await hintFrom("update marks set student_id = $1 where assessment_id = $2", [s.stuPriA, test.id]),
          ).toBe("record_moves");
        });
      });
    });

    // ── admission numbers (#86) ────────────────────────────────────────────────
    describe("admission numbers (#86)", () => {
      it("two children of one school never share one, compared trimmed and in capitals; blanks are allowed; another school may reuse it", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("update students set admission_no = 'DEV-1' where id = $1", [s.stuPriA]);
          for (const clash of [" dev-1 ", "DEV-1", "dev-1"]) {
            const err = await attempt("update students set admission_no = $1 where id = $2", [clash, s.stuPriB]);
            expect(err?.code, clash).toBe("23505");
            expect(err?.message, clash).toMatch(/students_admission_no_uq/);
          }
          for (const [blank, child] of [["", s.stuPriB], ["   ", s.stuSec], [null, s.stuPriB]] as const) {
            expect(
              await attempt("update students set admission_no = $1 where id = $2", [blank, child]),
              JSON.stringify(blank),
            ).toBeNull();
          }
          await as(P2);
          expect(await attempt("update students set admission_no = 'dev-1' where id = $1", [s.stuS2])).toBeNull();
          // Adding a child with a number another child holds says which rule refused.
          await as(OFF);
          expect(
            await hintFrom(
              "select public.admit_and_place_student($1, 'Second Dev', null, null, null, ' dev-1', $2, '2026-06-01', null, null)",
              [S1, s.lvl3],
            ),
          ).toBe("admission_no_taken");
        });
      });

      it("normalize_admission_no() compares numbers exactly as the form reader's normalizeAdmissionNo does", async () => {
        const inputs = [
          " dev-1 ",
          "DEV-1",
          "adm\t 12\n3",
          "a  b   c",
          "Adm/2026/045",
          "045",
          "",
          "   ",
          "\u00a0dev-1\u00a0", // no-break spaces, as a pasted or scanned number carries
          "dev\u2003-\u20031", // em spaces
          null,
        ];
        for (const input of inputs) {
          const res = one(
            await asUser(P1, (c) =>
              c.query<{ n: string | null }>("select public.normalize_admission_no($1) as n", [input]),
            ),
          );
          expect(res.n, JSON.stringify(input)).toBe(normalizeAdmissionNo(input));
        }
      });
    });

    // ── history (#98) ──────────────────────────────────────────────────────────
    it("correcting a child's details keeps the old values in the ledger (#98)", async () => {
      await inTx(async (as) => {
        await asPlacer(as);
        await client.query("update students set full_name = 'Pri A Corrected' where id = $1", [s.stuPriA]);
        // Writing the same values again is not history.
        await client.query("update students set full_name = full_name where id = $1", [s.stuPriA]);
        await as(null);
        const events = await client.query<{ actor_id: string | null; payload: { full_name: string } }>(
          `select actor_id, payload from events
            where entity_type = 'student' and entity_id = $1 and action = 'student.superseded'`,
          [s.stuPriA],
        );
        expect(events.rows).toHaveLength(1);
        expect(events.rows[0]!.payload.full_name).toBe("Pri A");
        expect(events.rows[0]!.actor_id).toBe(await staffIdOf(OFF));
      });
    });

    // ── parents see each child once (#66) ─────────────────────────────────────
    describe("a parent sees each child once, by the place in the current session (#66)", () => {
      type Shown = { student_id: string; class_label: string | null };
      const shownTo = async (table: "parent_children_display" | "parent_pending_confirmations") =>
        (await client.query<Shown>(`select student_id, class_label from public.${table}()`)).rows;

      it("after a move the child is listed once, under the new Section", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrPriA, s.secPriB]);
          await as(GPAR);
          expect(await shownTo("parent_children_display")).toEqual([{ student_id: s.stuPriA, class_label: "3-B" }]);
        });
        // The invited parent's list does the same: 7-B opens and Sec moves there.
        await inTx(async (as) => {
          const sevenB = await insSection(S1, s.sess1, s.lvl7, "B");
          await asPlacer(as);
          await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrSec, sevenB]);
          await as(GPAR3);
          expect(await shownTo("parent_pending_confirmations")).toEqual([{ student_id: s.stuSec, class_label: "7-B" }]);
        });
      });

      it("a child whose place ended, who was withdrawn, or whose place is in another session is still listed, without a label", async () => {
        const unlabelled = [{ student_id: s.stuPriA, class_label: null }];
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("select public.end_enrollment($1, '2026-06-30', 'withdrawn')", [s.enrPriA]);
          await as(GPAR);
          expect(await shownTo("parent_children_display")).toEqual(unlabelled);
        });
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("select public.withdraw_student($1, '2026-06-30', 'Moved to Pune')", [s.stuPriA]);
          await as(GPAR);
          expect(await shownTo("parent_children_display")).toEqual(unlabelled);
        });
        await inTx(async (as) => {
          await client.query("update schools set current_session_id = $1 where id = $2", [fx.next, S1]);
          await as(GPAR);
          expect(await shownTo("parent_children_display")).toEqual(unlabelled);
        });
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("select public.end_enrollment($1, '2026-06-30', 'completed')", [s.enrSec]);
          await as(GPAR3);
          expect(await shownTo("parent_pending_confirmations")).toEqual([{ student_id: s.stuSec, class_label: null }]);
        });
      });

      it("parent_child_attendance gives one row per day, by the Section it was marked in, and never the note", async () => {
        await inTx(async (as) => {
          await client.query(
            "insert into attendance (school_id, section_id, student_id, day, status, notes) values ($1, $2, $3, '2026-05-02', 'absent', 'STAFF-ONLY-NOTE')",
            [S1, s.secPriA, s.stuPriA],
          );
          await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrPriA, s.secPriB]);
          await client.query(
            "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-06-02', 'medical_leave')",
            [S1, s.secPriB, s.stuPriA],
          );
          await as(GPAR);
          const rows = await client.query(
            "select day::text, status, class_label, section, subject, grade, academic_year from public.parent_child_attendance($1)",
            [s.stuPriA],
          );
          expect(rows.rows).toEqual([
            { day: "2026-06-02", status: "medical_leave", class_label: "3-B", section: "B", subject: null, grade: 3, academic_year: "2026-27" },
            { day: "2026-05-02", status: "absent", class_label: "3-A", section: "A", subject: null, grade: 3, academic_year: "2026-27" },
            { day: "2026-05-01", status: "present", class_label: "3-A", section: "A", subject: null, grade: 3, academic_year: "2026-27" },
          ]);
          expect(JSON.stringify(rows.rows)).not.toContain("STAFF-ONLY-NOTE");
        });
      });
    });

    // ── admit, place, move, end a place, withdraw ─────────────────────────────
    describe("admitting, placing, moving and withdrawing a child", () => {
      it("admit_and_place_student: the office adds, admits and places a child in one step", async () => {
        await inTx(async (as) => {
          await as(OFF);
          const r = (
            await rowOf<{ r: { student_id: string; admission_id: string; enrollment_id: string } }>(
              "select public.admit_and_place_student($1, '  New Child ', '2018-01-01', 'Father', '', 'NEW-1', null, '2026-06-01', $2, ' 5 ') as r",
              [S1, s.secSec],
            )
          ).r;
          // Read back on the owner connection: a child's parents' names are
          // read only through child_record by anyone signed in (#64).
          await as(null);
          const child = await rowOf<Record<string, unknown>>(
            "select full_name, admission_no, mother_name, source from students where id = $1",
            [r.student_id],
          );
          expect(child).toEqual({
            full_name: "New Child",
            admission_no: "NEW-1",
            mother_name: null,
            source: "manual",
          });
          const admission = await rowOf<Record<string, unknown>>(
            "select class_level_id, admitted_on::text, left_on from student_admissions where id = $1",
            [r.admission_id],
          );
          expect(admission).toEqual({ class_level_id: s.lvl7, admitted_on: "2026-06-01", left_on: null });
          const place = await rowOf<Record<string, unknown>>(
            "select section_id, session_id, valid_from::text, valid_to, roll_no, status from enrollments where id = $1",
            [r.enrollment_id],
          );
          expect(place).toEqual({
            section_id: s.secSec,
            session_id: s.sess1,
            valid_from: "2026-06-01",
            valid_to: null,
            roll_no: "5",
            status: "active",
          });
          const subjects = await client.query(
            "select teaching_group_id, source, status, valid_from::text, valid_to from subject_enrollments where student_id = $1",
            [r.student_id],
          );
          expect(subjects.rows).toEqual([
            { teaching_group_id: s.grpSec, source: "section_default", status: "active", valid_from: "2026-06-01", valid_to: null },
          ]);
          await as(null);
          const events = await client.query<{ action: string; actor_id: string }>(
            "select action, actor_id from events where entity_id = $1 order by action",
            [r.student_id],
          );
          const off = await staffIdOf(OFF);
          expect(events.rows).toEqual([
            { action: "student.admitted", actor_id: off },
            { action: "student.created", actor_id: off },
          ]);
        });
      });

      it("admit_and_place_student: admitting is the office's; a teacher and the principal add no child (#64)", async () => {
        await inTx(async (as) => {
          const add = (section: string, level: string) =>
            attempt(
              "select public.admit_and_place_student($1, 'Teacher Added', null, null, null, null, $2, '2026-06-01', $3, null)",
              [S1, level, section],
            );
          for (const uid of [TPRI, P1]) {
            await as(uid);
            expect((await add(s.secPriB, s.lvl3))?.message, uid).toMatch(/row-level security/i);
          }
          await as(OFF);
          // A Section of another Class than the one named is refused by name.
          expect((await add(s.secSec, s.lvl3))?.hint).toBe("class_unknown");
          expect(await add(s.secPriB, s.lvl3)).toBeNull();
        });
      });

      it("admit_and_place_student is refused to a school-added kind and to another school", async () => {
        await inTx(async (as) => {
          await as(CUSTK);
          const custom = await attempt(
            "select public.admit_and_place_student($1, 'Warden Added', null, null, null, null, $2, '2026-06-01', $3, null)",
            [S1, s.lvl3, s.secPriB],
          );
          expect(custom?.message).toMatch(/row-level security/i);
          await as(P2);
          const foreign = await attempt(
            "select public.admit_and_place_student($1, 'Foreign Added', null, null, null, null, $2, '2026-06-01', $3, null)",
            [S1, s.lvl3, s.secPriB],
          );
          // School 1's Classes are invisible to school 2: "no such Class".
          expect(foreign?.hint).toBe("class_unknown");
          await as(null);
          const made = await client.query("select 1 from students where full_name in ('Warden Added', 'Foreign Added')");
          expect(made.rowCount).toBe(0);
        });
      });

      // Step 1 of the admissions plan (docs/admissions.md): the office admits a
      // child with the family's contacts in one step (20261005120000).
      it("admit_child_with_family: the office admits a child and records the family in one step", async () => {
        await inTx(async (as) => {
          await as(OFF);
          const family = [
            { relation: "father", full_name: " Ravi Kumar ", phone: "9800000011", email: "ravi@example.com", is_primary_contact: true },
            { relation: "mother", full_name: "Sunita Kumar", phone: "", email: "" },
          ];
          const r = (
            await rowOf<{ r: { student_id: string; enrollment_id: string; guardian_ids: string[] } }>(
              "select public.admit_child_with_family($1, 'Family Child', '2018-02-02', 'Ravi Kumar', 'Sunita Kumar', 'FAM-1', null, '2026-06-01', $2, '7', $3::jsonb) as r",
              [S1, s.secSec, JSON.stringify(family)],
            )
          ).r;
          expect(r.enrollment_id).toBeTruthy();
          expect(r.guardian_ids).toHaveLength(2);
          await as(null);
          const people = await client.query<Record<string, unknown>>(
            `select g.full_name, g.phone, g.email, g.source, g.user_id, sg.relation, sg.is_primary_contact,
                    sg.confirmed_at, sg.denied_at
               from student_guardians sg join guardians g on g.id = sg.guardian_id
              where sg.student_id = $1 order by sg.relation`,
            [r.student_id],
          );
          expect(people.rows).toEqual([
            { full_name: "Ravi Kumar", phone: "9800000011", email: "ravi@example.com", source: "manual", user_id: null,
              relation: "father", is_primary_contact: true, confirmed_at: null, denied_at: null },
            { full_name: "Sunita Kumar", phone: null, email: null, source: "manual", user_id: null,
              relation: "mother", is_primary_contact: false, confirmed_at: null, denied_at: null },
          ]);
          const events = await client.query<{ action: string; payload: Record<string, unknown> }>(
            "select action, payload from events where entity_id = $1 order by action",
            [r.student_id],
          );
          expect(events.rows.map((e) => e.action)).toEqual(["student.admitted", "student.created", "student.family_recorded"]);
          // Ids only: no name, phone or email in the ledger.
          expect(events.rows[2]!.payload).toEqual({ guardian_ids: r.guardian_ids, linked_guardian_ids: [] });
        });
      });

      it("admit_child_with_family: a family that doesn't fit saves nothing at all", async () => {
        await inTx(async (as) => {
          await as(OFF);
          const admit = (family: unknown) =>
            hintFrom(
              "select public.admit_child_with_family($1, 'Half Saved', null, null, null, null, $2, '2026-06-01', null, null, $3::jsonb)",
              [S1, s.lvl3, JSON.stringify(family)],
            );
          const ravi = { relation: "father", full_name: "Ravi" };
          expect(await admit([{ ...ravi, is_primary_contact: true }, { relation: "mother", full_name: "Sunita", is_primary_contact: true }])).toBe("family_invalid");
          expect(await admit([ravi, { ...ravi }])).toBe("family_invalid");
          expect(await admit([{ ...ravi, phone: "98000-00011" }])).toBe("family_invalid");
          expect(await admit([{ ...ravi, email: "not an email" }])).toBe("family_invalid");
          expect(await admit([{ relation: "uncle", full_name: "Mohan" }])).toBe("family_invalid");
          expect(await admit([{ relation: "guardian", full_name: "  " }])).toBe("family_invalid");
          expect(await admit([ravi, ravi, ravi, ravi])).toBe("family_invalid");
          expect(await admit({ relation: "father" })).toBe("family_invalid");
          await as(null);
          const made = await client.query("select 1 from students where full_name = 'Half Saved'");
          expect(made.rowCount).toBe(0);
          // A guardian alone, with a phone, is a family that fits.
          await as(OFF);
          expect(await admit([{ relation: "guardian", full_name: "Aunt Meera", phone: "9800000012" }])).toBe("no error");
        });
      });

      // Step 9b (20261006120000): a brother's or sister's parent the school
      // already has is linked, as accepting does, not recorded a second time.
      it("admit_child_with_family links a parent the school already has, as it stands, and refuses any other guardian", async () => {
        await inTx(async (as) => {
          await as(null);
          const known = await insId(
            "insert into guardians (school_id, full_name, email, user_id) values ($1, 'Neha Sharma', 'neha@example.test', $2) returning id",
            [S1, GPAR4],
          );
          const elsewhere = await insId("insert into guardians (school_id, full_name) values ($1, 'Other School Parent') returning id", [S2]);
          await as(OFF);
          const family = [
            { relation: "mother", full_name: "Neha Sharma", phone: "9800000021", email: "neha.s@example.test", is_primary_contact: true, guardian_id: known },
            { relation: "father", full_name: "Rohit Sharma" },
          ];
          const r = (
            await rowOf<{
              r: { student_id: string; guardian_ids: string[]; linked_guardian_ids: string[]; family: { relation: string; guardian_id: string }[] };
            }>(
              "select public.admit_child_with_family($1, 'Younger Sharma', '2019-03-03', 'Rohit Sharma', 'Neha Sharma', 'FAM-9', $2, '2026-06-01', null, null, $3::jsonb) as r",
              [S1, s.lvl3, JSON.stringify(family)],
            )
          ).r;
          expect(r.linked_guardian_ids).toEqual([known]);
          expect(r.guardian_ids).toHaveLength(1);
          expect(r.family).toEqual([
            { relation: "mother", guardian_id: known },
            { relation: "father", guardian_id: r.guardian_ids[0] },
          ]);
          await as(null);
          // The known record is linked as it stands (its email unchanged), once, unconfirmed.
          expect((await rowOf<{ n: number }>("select count(*)::int as n from guardians where full_name = 'Neha Sharma'")).n).toBe(1);
          expect((await rowOf<{ email: string }>("select email from guardians where id = $1", [known])).email).toBe("neha@example.test");
          expect(
            (
              await rowOf<{ n: number }>(
                "select count(*)::int as n from student_guardians where guardian_id = $1 and student_id = $2 and relation = 'mother' and confirmed_at is null",
                [known, r.student_id],
              )
            ).n,
          ).toBe(1);
          const ledger = await rowOf<{ payload: Record<string, unknown> }>(
            "select payload from events where entity_id = $1 and action = 'student.family_recorded'",
            [r.student_id],
          );
          expect(ledger.payload).toEqual({ guardian_ids: r.guardian_ids, linked_guardian_ids: [known] });
          // Another school's guardian, a malformed id, or one guardian named twice: nothing is saved.
          await as(OFF);
          const admit = (people: unknown) =>
            hintFrom(
              "select public.admit_child_with_family($1, 'Not Linked', null, null, null, null, $2, '2026-06-01', null, null, $3::jsonb)",
              [S1, s.lvl3, JSON.stringify(people)],
            );
          expect(await admit([{ relation: "mother", full_name: "X", guardian_id: elsewhere }])).toBe("family_invalid");
          expect(await admit([{ relation: "mother", full_name: "X", guardian_id: "not-an-id" }])).toBe("family_invalid");
          expect(
            await admit([
              { relation: "mother", full_name: "X", guardian_id: known },
              { relation: "father", full_name: "Y", guardian_id: known },
            ]),
          ).toBe("family_invalid");
          await as(null);
          expect((await client.query("select 1 from students where full_name = 'Not Linked'")).rowCount).toBe(0);
        });
      });

      it("admit_child_with_family is the office's: a teacher, the admin and a school-added kind admit no one", async () => {
        await inTx(async (as) => {
          for (const uid of [TPRI, ADM, CUSTK]) {
            await as(uid);
            const tried = await attempt(
              "select public.admit_child_with_family($1, 'Not Theirs', null, null, null, null, $2, '2026-06-01', null, null, '[]'::jsonb)",
              [S1, s.lvl3],
            );
            expect(tried?.message, uid).toMatch(/row-level security/i);
          }
          await as(null);
          const made = await client.query("select 1 from students where full_name = 'Not Theirs'");
          expect(made.rowCount).toBe(0);
        });
      });

      it("possible_same_child: the office finds a child by admission number, or by name and date of birth; no one else hears anything", async () => {
        await inTx(async (as) => {
          await as(OFF);
          const r = (
            await rowOf<{ r: { student_id: string } }>(
              "select public.admit_child_with_family($1, 'Asha  Verma', '2017-07-07', null, null, 'dup-42', null, '2026-06-01', $2, null, '[]'::jsonb) as r",
              [S1, s.secSec],
            )
          ).r;
          const look = (name: string, dob: string | null, adm: string | null) =>
            client.query<Record<string, unknown>>("select * from public.possible_same_child($1, $2, $3, $4)", [S1, name, dob, adm]);
          const byNumber = await look("Someone Else", null, " DUP-42 ");
          expect(byNumber.rows).toHaveLength(1);
          expect(byNumber.rows[0]).toMatchObject({ student_id: r.student_id, admission_no: "dup-42", same_number: true, left_on: null });
          expect(byNumber.rows[0]!.place).toBe("7-A");
          // Never the date of birth.
          expect(Object.keys(byNumber.rows[0]!).sort()).toEqual(["admission_no", "full_name", "left_on", "place", "same_number", "student_id"]);
          const byNameAndBirth = await look(" asha verma ", "2017-07-07", "NEW-77");
          expect(byNameAndBirth.rows.map((x) => [x.student_id, x.same_number])).toEqual([[r.student_id, false]]);
          // The same name on another day, or another name on the same day, is a different child.
          expect((await look("Asha Verma", "2017-07-08", null)).rowCount).toBe(0);
          expect((await look("Asha Varma", "2017-07-07", null)).rowCount).toBe(0);
          for (const uid of [TPRI, ADM, CUSTK, P2]) {
            await as(uid);
            expect((await look("Someone Else", null, "DUP-42")).rowCount, uid).toBe(0);
          }
        });
      });

      // Step 2 of the admissions plan (docs/admissions.md): the settings and
      // each Class's state (20261005140000).
      it("admissions settings: the office and the admin set them up; a teacher, a school-added kind and another school neither see nor change them", async () => {
        await inTx(async (as) => {
          await as(OFF);
          expect(
            await attempt(
              "insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)",
              [S1, s.sess1],
            ),
          ).toBeNull();
          await as(ADM);
          expect(
            await attempt(
              "insert into admission_class_settings (school_id, session_id, class_level_id, waiting_list_only) values ($1, $2, $3, true)",
              [S1, s.sess1, s.lvl7],
            ),
          ).toBeNull();
          expect(
            await attempt(
              `insert into admission_age_rules (school_id, session_id, class_level_id, reference_date, min_months, max_months)
               values ($1, $2, $3, '2026-03-31', 60, 72)`,
              [S1, s.sess1, s.lvl3],
            ),
          ).toBeNull();
          for (const uid of [TPRI, CUSTK, P2]) {
            await as(uid);
            for (const table of ["admission_session_settings", "admission_class_settings", "admission_age_rules"]) {
              const seen = await client.query(`select 1 from ${table} where school_id = $1`, [S1]);
              expect(seen.rowCount, `${uid} reads ${table}`).toBe(0);
            }
            const tried = await attempt(
              "insert into admission_class_settings (school_id, session_id, class_level_id) values ($1, $2, $3)",
              [S1, s.sess1, s.lvl3],
            );
            expect(tried?.message, uid).toMatch(/row-level security/i);
          }
          await as(null);
          const who = await rowOf<{ updated_by: string }>(
            "select updated_by from admission_session_settings where session_id = $1",
            [s.sess1],
          );
          expect(who.updated_by).toBe(await staffIdOf(OFF));
          await as(OFF);
          // A setting stays with its session and Class.
          expect(
            await hintFrom("update admission_class_settings set class_level_id = $1 where session_id = $2", [s.lvl3, s.sess1]),
          ).toBe("admission_setting_moves");
          // An age rule's oldest age is above its youngest; an age rule can be removed.
          const sameAge = await attempt(
            `insert into admission_age_rules (school_id, session_id, class_level_id, reference_date, min_months, max_months)
             values ($1, $2, $3, '2026-03-31', 60, 60)`,
            [S1, s.sess1, s.lvl7],
          );
          expect(sameAge?.code).toBe("23514");
          expect(await attempt("delete from admission_age_rules where class_level_id = $1", [s.lvl3])).toBeNull();
          // Streams are named, each once trimmed.
          const blankStream = await attempt(
            "update admission_class_settings set streams = $1 where class_level_id = $2",
            [["Science", " "], s.lvl7],
          );
          expect(blankStream?.code).toBe("23514");
        });
      });

      it("admission_seats works out each Class's state from the settings and the seats, for the office and the admin only", async () => {
        await inTx(async (as) => {
          type Row = { class_name: string; state: string; free: number | null; capacity: number | null; placed: number; new_children: number; transfer_only: boolean };
          const states = async (session: string) =>
            Object.fromEntries(
              (await client.query<Row>("select * from public.admission_seats($1, $2)", [S1, session])).rows.map((r) => [r.class_name, r]),
            );
          await as(OFF);
          // Nothing set: the session takes no applications.
          let now = await states(s.sess1);
          expect(now["Class III"]!.state).toBe("closed");
          expect(now["Class VII"]!.state).toBe("closed");
          await client.query(
            "insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)",
            [S1, s.sess1],
          );
          now = await states(s.sess1);
          // Seats recorded on every Section: open while seats are left.
          expect(now["Class III"]).toMatchObject({ state: "open", capacity: 80 });
          expect(now["Class III"]!.free).toBe(80 - now["Class III"]!.placed);
          const set = (level: string, column: string, value: unknown) =>
            client.query(
              `insert into admission_class_settings (school_id, session_id, class_level_id, ${column}) values ($1, $2, $3, $4)
               on conflict (session_id, class_level_id) do update set ${column} = excluded.${column}`,
              [S1, s.sess1, level, value],
            );
          await set(s.lvl7, "waiting_list_only", true);
          await set(s.lvl3, "offered", false);
          now = await states(s.sess1);
          expect(now["Class VII"]!.state).toBe("waiting_list");
          expect(now["Class III"]!.state).toBe("not_offered");
          await set(s.lvl3, "offered", true);
          // New seats offered count the children whose first place is in this session.
          await set(s.lvl3, "seats_offered", 0);
          expect((await states(s.sess1))["Class III"]).toMatchObject({ state: "full", free: 0 });
          await set(s.lvl3, "seats_offered", 999);
          now = await states(s.sess1);
          expect(now["Class III"]).toMatchObject({ state: "open", free: 999 - now["Class III"]!.new_children });
          // A new child counts against the new seats once, also when moved between Class III's
          // Sections; a child who has left frees the seat.
          const fresh = now["Class III"]!.new_children;
          const newcomer = await rowOf<{ id: string }>(
            "insert into students (school_id, full_name) values ($1, 'New This Year') returning id",
            [S1],
          );
          await client.query("select public.admit_student($1, $2, '2026-06-01')", [newcomer.id, s.lvl3]);
          const firstPlace = await rowOf<{ id: string }>("select public.place_student($1, $2, '2026-06-01') as id", [
            newcomer.id,
            s.secPriA,
          ]);
          expect((await states(s.sess1))["Class III"]!.new_children).toBe(fresh + 1);
          await as(null);
          await client.query("select public.move_student($1, $2, '2026-06-15')", [firstPlace.id, s.secPriB]);
          await as(OFF);
          expect((await states(s.sess1))["Class III"]!.new_children).toBe(fresh + 1);
          await client.query("select public.withdraw_student($1, '2026-06-30', 'Moved to Pune')", [newcomer.id]);
          expect((await states(s.sess1))["Class III"]!.new_children).toBe(fresh);
          await set(s.lvl3, "seats_offered", null);
          // Every seat taken: full.
          await as(null);
          await client.query(
            `update sections sec set capacity = greatest(1, (select count(*) from enrollments e where e.section_id = sec.id and e.valid_to is null))
              where sec.class_level_id = $1 and sec.session_id = $2`,
            [s.lvl3, s.sess1],
          );
          // A Class with no Sections waits for seats; Class X is transfer only unless the school says otherwise.
          await insClassLevel(S1, "Class IX", "IX", 9);
          await insClassLevel(S1, "Class X", "X", 10);
          await as(OFF);
          now = await states(s.sess1);
          expect(now["Class III"]!.state).toBe("full");
          expect(now["Class IX"]).toMatchObject({ state: "needs_seats", transfer_only: false });
          expect(now["Class X"]).toMatchObject({ state: "needs_seats", transfer_only: true });
          // Next session: on the waiting list until seats are set (the owner, 5 October 2026).
          await as(null);
          const later = fx.next;
          await client.query(
            "insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)",
            [S1, later],
          );
          await as(OFF);
          expect((await states(later))["Class III"]!.state).toBe("needs_seats");
          await client.query(
            "insert into admission_class_settings (school_id, session_id, class_level_id, seats_offered) values ($1, $2, $3, 30)",
            [S1, later, s.lvl3],
          );
          expect((await states(later))["Class III"]).toMatchObject({ state: "open", free: 30 });
          // No one else hears anything.
          for (const uid of [TPRI, CUSTK, P2]) {
            await as(uid);
            expect((await client.query("select * from public.admission_seats($1, $2)", [S1, s.sess1])).rowCount, uid).toBe(0);
          }
          await as(ADM);
          expect((await client.query("select * from public.admission_seats($1, $2)", [S1, s.sess1])).rowCount).toBeGreaterThan(0);
        });
      });

      // The public admission form (docs/admissions.md, step 3).
      const childApplication = (over: Record<string, unknown> = {}) => ({
        session_id: s.sess1,
        class_level_id: s.lvl3,
        first_name: "Aarav",
        last_name: "Sharma",
        date_of_birth: "2019-01-01",
        gender: "boy",
        address: "12 Park Street",
        locality: null,
        pincode: "110034",
        first_time_in_school: true,
        previous_school: null,
        previous_board: null,
        previous_class: null,
        previous_result: null,
        tc_status: null,
        latest_record: null,
        apaar_id: null,
        apaar_declined: false,
        pen: null,
        pen_declined: true,
        aadhaar: null,
        aadhaar_declined: false,
        class_x_board: null,
        class_x_roll_no: null,
        class_x_marks: null,
        stream: null,
        transfer_reason: null,
        declared: true,
        people: [
          { relation: "father", guardian_relation: null, full_name: "Rohit Sharma", phone: "9876543210", email: null, is_primary: true, for_sign_in: false },
          { relation: "mother", guardian_relation: null, full_name: "Neha Sharma", phone: null, email: "neha@example.test", is_primary: false, for_sign_in: true },
        ],
        ...over,
      });
      type Sent = { reference: string; duplicate: boolean; kind: string; reason: string | null; class_name: string; age_outside_rule: boolean };
      const asServer = () => client.query("set local role service_role");
      const submit = async (app: Record<string, unknown>, slug = "s1") =>
        one(await client.query<{ r: Sent }>("select public.submit_admission_application($1, $2) as r", [slug, JSON.stringify(app)])).r;

      it("the public admission form: only Rahat's server runs its functions, and the page shows each offered Class's form, never a seat count", async () => {
        await inTx(async (as) => {
          for (const fn of ["select public.admission_public_page('s1')", `select public.submit_admission_application('s1', '{}')`]) {
            await client.query("savepoint role");
            await client.query("set local role anon");
            const anon = await attempt(fn);
            expect(anon?.message, fn).toMatch(/permission denied/i);
            await client.query("rollback to savepoint role");
            await as(OFF);
            const office = await attempt(fn);
            expect(office?.message, fn).toMatch(/permission denied/i);
            await as(null);
          }
          type Page = { school: { name: string; slug: string }; settings: unknown[]; sessions: { id: string; taking: boolean; classes: { id: string; form: string; reason: string | null }[] }[] };
          const page = async (slug = "s1") => {
            await asServer();
            const r = one(await client.query<{ p: Page | null }>("select public.admission_public_page($1) as p", [slug])).p;
            await as(null);
            return r;
          };
          // Nothing set: this session and the next take waiting-list names.
          let p = (await page())!;
          expect(p.school).toEqual({ name: "School One", slug: "s1" });
          expect(p.sessions.map((x) => x.id)).toEqual(expect.arrayContaining([s.sess1, fx.next]));
          expect(p.sessions.every((x) => !x.taking)).toBe(true);
          expect(p.sessions.find((x) => x.id === s.sess1)!.classes.find((c) => c.id === s.lvl3)).toMatchObject({ form: "waiting_list", reason: "closed" });
          expect(JSON.stringify(p)).not.toMatch(/capacity|placed|free|seats/);
          // This session takes applications: only it is offered, and a Class with seats opens the form.
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await client.query("insert into admission_class_settings (school_id, session_id, class_level_id, offered) values ($1, $2, $3, false)", [S1, s.sess1, s.lvl7]);
          p = (await page())!;
          expect(p.sessions.map((x) => x.id)).toEqual([s.sess1]);
          expect(p.sessions[0]!.classes.find((c) => c.id === s.lvl3)).toMatchObject({ form: "application", reason: null });
          // A Class not offered is not shown.
          expect(p.sessions[0]!.classes.some((c) => c.id === s.lvl7)).toBe(false);
          expect(await page("no-such-school")).toBeNull();
          // 'apply' is Rahat's own page name now.
          expect((await attempt("insert into schools (slug, name) values ('apply', 'Apply School')"))?.code).toBe("23514");
        });
      });

      it("submit_admission_application saves an application with its people and a ledger entry, decides the form from the Class's state, and refuses what doesn't fit", async () => {
        await inTx(async (as) => {
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await client.query(
            "insert into admission_age_rules (school_id, session_id, class_level_id, reference_date, min_months, max_months) values ($1, $2, $3, '2026-03-31', 60, 72)",
            [S1, s.sess1, s.lvl3],
          );
          await asServer();
          const first = await submit(childApplication());
          expect(first).toMatchObject({ duplicate: false, kind: "application", reason: null, class_name: "Class III", age_outside_rule: true });
          expect(first.reference).toMatch(/^ADM-[0-9A-F]{4}-[0-9A-F]{4}$/);
          // The same form again within the hour: the same reference, nothing new.
          expect(await submit(childApplication())).toMatchObject({ reference: first.reference, duplicate: true });
          await as(null);
          const saved = await rowOf<Record<string, unknown>>(
            "select id, status, age_months, age_outside_rule, pen_declined, source from admission_applications where reference = $1",
            [first.reference],
          );
          expect(saved).toMatchObject({ status: "submitted", age_months: 86, age_outside_rule: true, pen_declined: true, source: "qr_form" });
          expect((await client.query("select 1 from admission_applications where school_id = $1", [S1])).rowCount).toBe(1);
          const people = await client.query<{ relation: string; is_primary: boolean; for_sign_in: boolean }>(
            "select relation, is_primary, for_sign_in from admission_application_people where application_id = $1 order by relation",
            [saved.id],
          );
          expect(people.rows).toEqual([
            { relation: "father", is_primary: true, for_sign_in: false },
            { relation: "mother", is_primary: false, for_sign_in: true },
          ]);
          // The ledger holds ids only, and no member of staff.
          const ledger = await rowOf<{ actor_id: string | null; payload: Record<string, unknown> }>(
            "select actor_id, payload from events where entity_id = $1 and action = 'admission_application.submitted'",
            [saved.id],
          );
          expect(ledger.actor_id).toBeNull();
          expect(Object.keys(ledger.payload).sort()).toEqual(["class_level_id", "kind", "session_id"]);
          // A Class on the waiting list: the same form becomes a waiting-list entry.
          await client.query("insert into admission_class_settings (school_id, session_id, class_level_id, waiting_list_only) values ($1, $2, $3, true)", [S1, s.sess1, s.lvl3]);
          await asServer();
          const waiting = await submit(childApplication({ first_name: "Diya" }));
          expect(waiting).toMatchObject({ kind: "waiting_list", reason: "full", duplicate: false });
          await as(null);
          expect(
            (await rowOf<{ status: string }>("select status from admission_applications where reference = $1", [waiting.reference])).status,
          ).toBe("waiting_list");
          // What doesn't fit is refused.
          await client.query("update admission_class_settings set offered = false where class_level_id = $1", [s.lvl3]);
          await asServer();
          expect(await hintFrom("select public.submit_admission_application('s1', $1)", [JSON.stringify(childApplication({ first_name: "Kabir" }))])).toBe(
            "application_class_unavailable",
          );
          expect(await hintFrom("select public.submit_admission_application('nowhere', $1)", [JSON.stringify(childApplication())])).toBe(
            "application_school_unknown",
          );
          await as(null);
          await client.query("update admission_class_settings set offered = true, waiting_list_only = false, transfer_only = true where class_level_id = $1", [s.lvl3]);
          await asServer();
          const app = (over: Record<string, unknown>) => [JSON.stringify(childApplication({ first_name: "Ira", ...over }))];
          expect(await hintFrom("select public.submit_admission_application('s1', $1)", app({}))).toBe("application_invalid");
          expect(
            await hintFrom("select public.submit_admission_application('s1', $1)", app({ transfer_reason: "Transferred from Pune", date_of_birth: "2030-01-01" })),
          ).toBe("application_invalid");
          const twoMain = childApplication().people.map((p) => ({ ...p, is_primary: true }));
          expect(await hintFrom("select public.submit_admission_application('s1', $1)", app({ transfer_reason: "Transferred from Pune", people: twoMain }))).toBe(
            "application_invalid",
          );
          const noEmail = [{ ...childApplication().people[0]!, for_sign_in: true }];
          expect((await attempt("select public.submit_admission_application('s1', $1)", app({ transfer_reason: "Transferred from Pune", people: noEmail })))?.code).toBe(
            "23514",
          );
          // With the transfer given, it goes; the reason is kept only where the Class asks for it.
          const transferred = await submit(childApplication({ first_name: "Ira", transfer_reason: "Transferred from Pune" }));
          await as(null);
          expect(
            (await rowOf<{ transfer_reason: string }>("select transfer_reason from admission_applications where reference = $1", [transferred.reference]))
              .transfer_reason,
          ).toBe("Transferred from Pune");
          // The office and the admin read applications; a teacher, a school-added kind and another school read none; nobody writes them directly.
          for (const uid of [OFF, ADM]) {
            await as(uid);
            expect((await client.query("select 1 from admission_applications where school_id = $1", [S1])).rowCount, uid).toBe(3);
            expect((await client.query("select 1 from admission_application_people where school_id = $1", [S1])).rowCount, uid).toBe(6);
          }
          for (const uid of [TPRI, CUSTK, P2]) {
            await as(uid);
            expect((await client.query("select 1 from admission_applications where school_id = $1", [S1])).rowCount, uid).toBe(0);
            expect((await client.query("select 1 from admission_application_people where school_id = $1", [S1])).rowCount, uid).toBe(0);
          }
          await as(OFF);
          expect((await attempt("update admission_applications set status = 'accepted' where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from admission_applications where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          // Applications hold their Class: it cannot be removed, so none is lost.
          await as(null);
          const lvl9 = await insClassLevel(S1, "Class IX", "IX", 9);
          await asServer();
          expect(await submit(childApplication({ first_name: "Vihaan", class_level_id: lvl9 }))).toMatchObject({ kind: "waiting_list", reason: "not_yet" });
          await as(null);
          const held = await attempt("delete from class_levels where id = $1", [lvl9]);
          expect(held?.code).toBe("23503");
          expect(held?.message).toMatch(/admission_applications/);
        });
      });

      it("admission documents: a private bucket with limits; the server records only files that arrived in the application's folder and fit; the office and the admin read them; nobody writes them", async () => {
        await inTx(async (as) => {
          const bucket = await rowOf<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(
            "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'admission-documents'",
          );
          expect(bucket).toEqual({ public: false, file_size_limit: "10485760", allowed_mime_types: ["image/jpeg", "image/png", "application/pdf"] });
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await asServer();
          const sent = await submit(childApplication());
          const other = await submit(childApplication({ first_name: "Other" }));
          type Target = { school_id: string; application_id: string } | null;
          const target = async (ref: string) =>
            one(await client.query<{ t: Target }>("select public.admission_upload_target('s1', $1) as t", [ref])).t;
          const ids = (await target(sent.reference))!;
          expect(ids.school_id).toBe(S1);
          expect(await target("ADM-0000-0000")).toBeNull();
          const otherIds = (await target(other.reference))!;
          await as(null);
          const folder = `${ids.school_id}/${ids.application_id}/`;
          const file = (name: string, type: string | null, size: number | null, bucketId = "admission-documents") =>
            client.query("insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)", [
              bucketId,
              name,
              type === null ? null : JSON.stringify({ mimetype: type, size }),
            ]);
          await file(`${folder}photo-1.jpg`, "image/jpeg", 2000);
          await file(`${folder}photo-1.png`, "image/png", 2000); // the same page again, another type: the first stays
          await file(`${folder}birth_certificate-1.pdf`, "application/pdf", 5000);
          await file(`${folder}report_card-4.jpg`, "image/jpeg", 1000); // beyond a report card's three pages
          await file(`${folder}report_card-1.jpg`, "application/pdf", 1000); // the type doesn't match the name
          await file(`${folder}report_card-2.jpg`, "image/jpeg", 10485761); // over 10 MB
          await file(`${folder}transfer_certificate-1.pdf`, null, null); // not finished arriving
          await file(`${folder}notes.txt`, "text/plain", 10); // not a name Rahat gives
          await file(`${otherIds.school_id}/${otherIds.application_id}/photo-1.jpg`, "image/jpeg", 2000); // another application's
          await asServer();
          type Got = { kind: string; n: number }[];
          const record = async (ref: string) =>
            one(await client.query<{ r: Got }>("select public.record_application_documents('s1', $1) as r", [ref])).r;
          expect(await record(sent.reference)).toEqual([
            { kind: "birth_certificate", n: 1 },
            { kind: "photo", n: 1 },
          ]);
          // Again: nothing new, nothing doubled.
          expect(await record(sent.reference)).toHaveLength(2);
          expect(await hintFrom("select public.record_application_documents('s1', 'ADM-0000-0000')")).toBe("application_unknown");
          await as(null);
          const saved = await client.query<{ storage_path: string; content_type: string; size_bytes: number }>(
            "select storage_path, content_type, size_bytes from admission_application_documents where application_id = $1 order by storage_path",
            [ids.application_id],
          );
          expect(saved.rows).toEqual([
            { storage_path: `${folder}birth_certificate-1.pdf`, content_type: "application/pdf", size_bytes: 5000 },
            { storage_path: `${folder}photo-1.jpg`, content_type: "image/jpeg", size_bytes: 2000 },
          ]);
          // Who reads them, and that nobody writes them.
          for (const uid of [OFF, ADM]) {
            await as(uid);
            expect((await client.query("select 1 from admission_application_documents where school_id = $1", [S1])).rowCount, uid).toBe(2);
          }
          for (const uid of [TPRI, CUSTK, P2]) {
            await as(uid);
            expect((await client.query("select 1 from admission_application_documents where school_id = $1", [S1])).rowCount, uid).toBe(0);
          }
          await as(OFF);
          expect((await attempt("delete from admission_application_documents where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("update admission_application_documents set size_bytes = 1 where school_id = $1", [S1]))?.message).toMatch(
            /permission denied/i,
          );
          // Old applications get no upload link, and after a day nothing more is recorded.
          await as(null);
          await client.query("update admission_applications set submitted_at = now() - interval '3 hours' where id = $1", [ids.application_id]);
          await asServer();
          expect(await target(sent.reference)).toBeNull();
          expect(await record(sent.reference)).toHaveLength(2);
          await as(null);
          await client.query("update admission_applications set submitted_at = now() - interval '2 days' where id = $1", [ids.application_id]);
          await asServer();
          expect(await hintFrom("select public.record_application_documents('s1', $1)", [sent.reference])).toBe("application_unknown");
        });
      });

      // Step 10 (20261006140000): the school's welcome guide and its book lists.
      it("the welcome guide: the admin writes it, stamped by the database; the school's staff read it; parents and another school don't", async () => {
        await inTx(async (as) => {
          await as(ADM);
          await client.query(
            "insert into school_welcome_guides (school_id, timings, uniform) values ($1, 'Classes I to XII: 7:45 am to 2 pm.', 'Shah Uniforms, Main Market.')",
            [S1],
          );
          // Who saved it is the database's word, even when the writer names someone else.
          await client.query("update school_welcome_guides set first_day = 'Come by 7:30.', updated_by = null where school_id = $1", [S1]);
          await as(null);
          const stamped = await rowOf<{ updated_by: string; admin: string }>(
            "select g.updated_by, (select st.id from staff st where st.user_id = $2 and st.school_id = $1) as admin from school_welcome_guides g where g.school_id = $1",
            [S1, ADM],
          );
          expect(stamped.updated_by).toBe(stamped.admin);
          for (const uid of [P1, TPRI, OFF, CNS, ADM]) {
            await as(uid);
            expect((await client.query("select timings from school_welcome_guides where school_id = $1", [S1])).rowCount, uid).toBe(1);
          }
          for (const uid of [GPAR, P2]) {
            await as(uid);
            expect((await client.query("select timings from school_welcome_guides where school_id = $1", [S1])).rowCount, uid).toBe(0);
          }
          // Only the admin writes it: other staff change nothing, and can't start one.
          for (const uid of [P1, OFF]) {
            await as(uid);
            expect((await client.query("update school_welcome_guides set timings = 'x' where school_id = $1", [S1])).rowCount, uid).toBe(0);
            expect((await attempt("insert into school_welcome_guides (school_id) values ($1)", [S2]))?.message, uid).toMatch(/row-level security/i);
          }
          await as(ADM);
          expect((await attempt("update school_welcome_guides set timings = repeat('x', 2001) where school_id = $1", [S1]))?.code).toBe("23514");
          expect((await attempt("delete from school_welcome_guides where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
        });
      });

      it("book lists: a private bucket with limits; the admin records only an upload's pages that arrived in its Class's folder and fit; the school's staff read them; nobody writes them directly", async () => {
        await inTx(async (as) => {
          const bucket = await rowOf<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(
            "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'school-guides'",
          );
          expect(bucket).toEqual({ public: false, file_size_limit: "10485760", allowed_mime_types: ["image/jpeg", "image/png", "application/pdf"] });
          const list = "b0000000-0000-4000-8000-000000000001";
          const other = "b0000000-0000-4000-8000-000000000002";
          const never = "b0000000-0000-4000-8000-000000000003";
          const folder = `${S1}/book-lists/${s.lvl3}/`;
          const file = (name: string, type: string | null, size: number | null) =>
            client.query("insert into storage.objects (bucket_id, name, metadata) values ('school-guides', $1, $2)", [
              name,
              type === null ? null : JSON.stringify({ mimetype: type, size }),
            ]);
          await as(null);
          await file(`${folder}${list}-1.pdf`, "application/pdf", 50000);
          await file(`${folder}${list}-2.jpg`, "image/jpeg", 2000);
          await file(`${folder}${list}-2.png`, "image/png", 2000); // the same page again, another type: one stays
          await file(`${folder}${list}-4.jpg`, "image/jpeg", 2000); // beyond three pages
          await file(`${folder}${list}-3.jpg`, "application/pdf", 1000); // the type doesn't match the name
          await file(`${folder}${list}-3.pdf`, "application/pdf", 10485761); // over 10 MB
          await file(`${folder}${other}-1.pdf`, "application/pdf", 1000); // another upload's page
          await file(`${S1}/book-lists/${s.lvl7}/${list}-1.pdf`, "application/pdf", 1000); // another Class's folder
          const record = async (school: string, klass: string, id: string) =>
            one(await client.query<{ n: number }>("select public.record_book_list($1, $2, $3) as n", [school, klass, id])).n;
          await as(ADM);
          expect(await record(S1, s.lvl3, list)).toBe(2);
          // Again: nothing new, nothing doubled, and the ledger has one line for it.
          expect(await record(S1, s.lvl3, list)).toBe(2);
          await as(null);
          expect((await rowOf<{ n: number }>("select count(*)::int as n from events where action = 'book_list.uploaded' and payload->>'list_id' = $1", [list])).n).toBe(1);
          expect(
            (await client.query<{ n: number }>("select n from class_book_lists where list_id = $1 order by n", [list])).rows.map((r) => r.n),
          ).toEqual([1, 2]);
          // Only the school's admin; only this school's Classes; an upload with no page arrived is refused.
          for (const uid of [OFF, P1, P2]) {
            await as(uid);
            expect(await hintFrom("select public.record_book_list($1, $2, $3)", [S1, s.lvl3, other]), uid).toBe("book_list_not_allowed");
          }
          await as(ADM);
          expect(await hintFrom("select public.record_book_list($1, $2, $3)", [S1, s.lvlS2, list])).toBe("class_unknown");
          expect(await hintFrom("select public.record_book_list($1, $2, $3)", [S1, s.lvl3, never])).toBe("book_list_empty");
          // Who reads them, and that nobody writes them directly.
          for (const uid of [P1, TPRI, OFF, ADM]) {
            await as(uid);
            expect((await client.query("select 1 from class_book_lists where school_id = $1", [S1])).rowCount, uid).toBe(2);
          }
          for (const uid of [GPAR, P2]) {
            await as(uid);
            expect((await client.query("select 1 from class_book_lists where school_id = $1", [S1])).rowCount, uid).toBe(0);
          }
          await as(ADM);
          expect(
            (
              await attempt(
                "insert into class_book_lists (school_id, class_level_id, list_id, n, storage_path, content_type, size_bytes) values ($1, $2, $3, 1, 'x', 'application/pdf', 1)",
                [S1, s.lvl3, never],
              )
            )?.message,
          ).toMatch(/permission denied/i);
          expect((await attempt("update class_book_lists set size_bytes = 1 where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from class_book_lists where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
        });
      });

      // Step 13 (20261006180000): the entry-level scheme, set up by the office or the admin, then published and locked.
      it("entry-level scheme: Rahat's checked list for everyone signed in; a scheme saved part by part and published only by the admin or whoever admits children; checked, ordered, then locked", async () => {
        await inTx(async (as) => {
          // Rahat's checked list: read by anyone signed in, written by nobody.
          for (const uid of [TPRI, GPAR, P2]) {
            await as(uid);
            expect((await client.query("select code from entry_criterion_kinds order by sort_order")).rows.map((r) => r.code), uid).toEqual([
              "distance", "sibling", "alumni", "staff_child", "girl_child", "birth_order", "single_parent", "own_community",
            ]);
          }
          await as(ADM);
          expect((await attempt("insert into entry_criterion_kinds (code, label, hint, answer, sort_order) values ('interview', 'Interview', 'No', 'yes', 99)"))?.message).toMatch(/permission denied/i);

          // A Nursery to set up: entry level is Nursery, KG and Class I.
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 90, -2) returning id",
            [S1],
          );
          const save = (part: string, value: unknown, school = S1, session = s.sess1) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [school, session, part, JSON.stringify(value)]);
          const saveHint = (part: string, value: unknown, school = S1, session = s.sess1) =>
            hintFrom("select public.save_entry_scheme($1, $2, $3, $4::jsonb)", [school, session, part, JSON.stringify(value)]);
          const criteria = [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 80, localities: ["Pitampura", "Shalimar Bagh"] }, { label: "2 to 5 km", points: 70, localities: ["Rohini"] }] },
            { kind: "sibling", points: 10 },
            { kind: "birth_order", choices: { first: 10, second: 5 } },
          ];
          const steps = [
            { step: "forms_open", starts_on: "2026-12-04" },
            { step: "forms_close", starts_on: "2026-12-27" },
            { step: "first_list", starts_on: "2027-01-23" },
            { step: "first_queries", starts_on: "2027-01-24", ends_on: "2027-02-03" },
            { step: "closing", starts_on: "2027-03-19" },
          ];

          // Only the admin or whoever admits children: not a teacher, a parent, or another school's principal.
          for (const uid of [TPRI, GPAR, P2]) {
            await as(uid);
            expect(await saveHint("classes", [{ class_level_id: nursery, seats: 40 }]), uid).toBe("entry_scheme_not_allowed");
          }
          // The office saves each part whole; the admin may too. Another school's session is not this school's.
          await as(OFF);
          expect(await saveHint("classes", [], S1, s.sess2)).toBe("entry_scheme_session_unknown");
          expect(await saveHint("classes", [{ class_level_id: s.lvl3, seats: 40 }])).toBe("entry_class_not_entry_level");
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 40 }])).id as string;
          await save("criteria", criteria);
          await as(ADM);
          await save("steps", steps);
          expect(
            (await client.query("select step, starts_on::text, ends_on::text from entry_scheme_steps where scheme_id = $1 order by starts_on", [scheme])).rows,
          ).toEqual([
            { step: "forms_open", starts_on: "2026-12-04", ends_on: null },
            { step: "forms_close", starts_on: "2026-12-27", ends_on: null },
            { step: "first_list", starts_on: "2027-01-23", ends_on: null },
            { step: "first_queries", starts_on: "2027-01-24", ends_on: "2027-02-03" },
            { step: "closing", starts_on: "2027-03-19", ends_on: null },
          ]);

          // The criteria's rules.
          await as(OFF);
          expect(await saveHint("criteria", [{ kind: "interview", points: 10 }])).toBe("entry_criterion_unknown");
          expect(await saveHint("criteria", [{ kind: "sibling", points: 10 }, { kind: "sibling", points: 5 }])).toBe("entry_criterion_twice");
          expect(await saveHint("criteria", [{ kind: "own_community", points: 40 }])).toBe("entry_community");
          expect(await saveHint("criteria", [{ kind: "sibling" }])).toBe("entry_points");
          expect(await saveHint("criteria", [{ kind: "birth_order", choices: { first: 10 } }])).toBe("entry_points");
          expect(await saveHint("criteria", [{ kind: "distance", bands: [] }])).toBe("entry_bands");
          expect(
            await saveHint("criteria", [{ kind: "distance", bands: [{ label: "Near", points: 80, localities: ["Rohini"] }, { label: "Far", points: 10, localities: ["rohini"] }] }]),
          ).toBe("entry_locality_twice");
          expect(await saveHint("steps", [{ step: "interview_day", starts_on: "2026-12-10" }])).toBe("entry_step_unknown");
          expect(await saveHint("steps", [{ step: "first_queries", starts_on: "2027-02-03", ends_on: "2027-01-24" }])).toBe("entry_step_unknown");
          // A refused save changes nothing: the good criteria are still there.
          expect(
            (await client.query("select c.kind, o.label, o.points from entry_criteria c join entry_criterion_options o on o.criterion_id = c.id where c.scheme_id = $1 order by c.sort_order, o.sort_order", [scheme])).rows,
          ).toEqual([
            { kind: "distance", label: "Up to 2 km", points: 80 },
            { kind: "distance", label: "2 to 5 km", points: 70 },
            { kind: "sibling", label: "Yes", points: 10 },
            { kind: "birth_order", label: "First child", points: 10 },
            { kind: "birth_order", label: "Second child", points: 5 },
          ]);
          expect((await client.query("select name from entry_localities where scheme_id = $1 order by name", [scheme])).rows.map((r) => r.name)).toEqual([
            "Pitampura", "Rohini", "Shalimar Bagh",
          ]);
          // Nobody writes the tables directly.
          expect((await attempt("insert into entry_scheme_classes (scheme_id, school_id, class_level_id, seats) values ($1, $2, $3, 5)", [scheme, S1, nursery]))?.message).toMatch(/permission denied/i);
          expect((await attempt("update entry_schemes set status = 'published', published_at = now() where id = $1", [scheme]))?.message).toMatch(/permission denied/i);

          // Who reads a scheme: the office and the admin; not a teacher, a parent or another school.
          for (const [uid, n] of [[OFF, 1], [ADM, 1], [TPRI, 0], [GPAR, 0], [P2, 0]] as const) {
            await as(uid);
            for (const table of ["entry_schemes", "entry_scheme_classes", "entry_criteria", "entry_criterion_options", "entry_localities", "entry_scheme_steps"]) {
              expect((await client.query(`select 1 from ${table} where school_id = $1 limit 1`, [S1])).rowCount, `${uid} ${table}`).toBe(n);
            }
          }

          // Publishing: complete, in order, from the version read, by the same people.
          await as(OFF);
          const seen = async () => (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          const publishHint = async (when: string) => hintFrom("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, when]);
          expect(await publishHint("2026-01-01T00:00:00Z")).toBe("entry_scheme_changed");
          await save("steps", steps.filter((x) => x.step !== "closing"));
          expect(await publishHint(await seen())).toBe("entry_scheme_incomplete");
          await save("steps", [...steps, { step: "second_list", starts_on: "2027-01-30" }]);
          expect(await publishHint(await seen())).toBe("entry_steps_order");
          await save("steps", steps);
          await as(TPRI);
          expect(await hintFrom("select public.publish_entry_scheme($1, now())", [scheme])).toBe("entry_scheme_not_allowed");
          await as(OFF);
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, await seen()]);
          expect(await rowOf<{ status: string; by: boolean }>("select status, published_by is not null as by from entry_schemes where id = $1", [scheme])).toEqual({ status: "published", by: true });

          // Locked: nothing changes, and it isn't published twice.
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 30 }])).toBe("entry_scheme_published");
          expect(await publishHint(await seen())).toBe("entry_scheme_published");
          await as(null);
          expect(
            (await client.query("select action, payload from events where entity_type = 'entry_scheme' and entity_id = $1 order by created_at, id", [scheme])).rows.map((r) => [r.action, r.payload.part ?? null]),
          ).toEqual([
            ["entry_scheme.saved", "classes"],
            ["entry_scheme.saved", "criteria"],
            ["entry_scheme.saved", "steps"],
            ["entry_scheme.saved", "steps"],
            ["entry_scheme.saved", "steps"],
            ["entry_scheme.saved", "steps"],
            ["entry_scheme.published", null],
          ]);
        });
      });

      // Step 13b (20261006200000): set-aside seats, saved with the seats; a scheme filled by lottery alone needs no criteria.
      it("entry-level set-aside seats: groups saved with a Class's seats, within its open seats; read like the scheme; a lottery-only scheme publishes without criteria", async () => {
        await inTx(async (as) => {
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 90, -2) returning id",
            [S1],
          );
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, s.sess1, part, JSON.stringify(value)]);
          const saveHint = (part: string, value: unknown) =>
            hintFrom("select public.save_entry_scheme($1, $2, $3, $4::jsonb)", [S1, s.sess1, part, JSON.stringify(value)]);
          // Modern School, Vasant Vihar, Nursery 2026-27: 150 seats; 30 discretionary, 22 siblings, 22 alumni, 5 staff; the rest general.
          const modern = [
            { kind: "management", seats: 30, fill: "discretion" },
            { kind: "sibling", seats: 22, fill: "lottery" },
            { kind: "alumni", seats: 22, fill: "lottery" },
            { kind: "staff_child", seats: 5, fill: "lottery" },
          ];

          await as(OFF);
          // As the app deployed before this step sends it: no groups, the general seats by points.
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 40 }])).id as string;
          expect(await rowOf<{ general_fill: string }>("select general_fill from entry_scheme_classes where scheme_id = $1", [scheme])).toEqual({ general_fill: "points" });
          await save("classes", [{ class_level_id: nursery, seats: 150, general_fill: "lottery", groups: modern }]);
          expect(
            (await client.query("select kind, seats, fill from entry_seat_groups where scheme_id = $1 order by seats desc, kind", [scheme])).rows,
          ).toEqual([
            { kind: "management", seats: 30, fill: "discretion" },
            { kind: "alumni", seats: 22, fill: "lottery" },
            { kind: "sibling", seats: 22, fill: "lottery" },
            { kind: "staff_child", seats: 5, fill: "lottery" },
          ]);

          // Within the open seats (a quarter of 40 goes to the Directorate's lottery, so 30 are open); each group once; the management quota at the school's discretion only.
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 40, groups: [{ kind: "sibling", seats: 31, fill: "lottery" }] }])).toBe("entry_groups_exceed");
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 40, groups: [{ kind: "management", seats: 5, fill: "points" }] }])).toBe("entry_group");
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 40, groups: [{ kind: "sibling", seats: 5, fill: "discretion" }] }])).toBe("entry_group");
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 40, groups: [{ kind: "girl_child", seats: 5, fill: "lottery" }] }])).toBe("entry_group");
          expect(
            await saveHint("classes", [{ class_level_id: nursery, seats: 40, groups: [{ kind: "sibling", seats: 2, fill: "lottery" }, { kind: "sibling", seats: 3, fill: "points" }] }]),
          ).toBe("entry_group");
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 40, general_fill: "interview" }])).toBe("entry_group");
          // A refused save changes nothing.
          expect((await rowOf<{ n: number }>("select count(*)::int as n from entry_seat_groups where scheme_id = $1", [scheme])).n).toBe(4);
          expect((await attempt("insert into entry_seat_groups (scheme_id, school_id, class_level_id, kind, seats, fill) values ($1, $2, $3, 'sibling', 1, 'lottery')", [scheme, S1, nursery]))?.message).toMatch(/permission denied/i);

          // Read like the rest of the scheme.
          for (const [uid, n] of [[OFF, 4], [ADM, 4], [TPRI, 0], [GPAR, 0], [P2, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from entry_seat_groups where scheme_id = $1", [scheme])).rowCount, uid).toBe(n);
          }

          // Every seat by lottery: the scheme publishes with no criteria.
          await as(OFF);
          await save("steps", [
            { step: "forms_open", starts_on: "2026-12-04" },
            { step: "forms_close", starts_on: "2026-12-27" },
            { step: "first_list", starts_on: "2027-01-23" },
            { step: "closing", starts_on: "2027-03-19" },
          ]);
          const seen = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seen]);
          expect((await rowOf<{ status: string }>("select status from entry_schemes where id = $1", [scheme])).status).toBe("published");
          // Locked: its seats and groups can't change.
          expect(await saveHint("classes", [{ class_level_id: nursery, seats: 150, groups: [] }])).toBe("entry_scheme_published");
        });
      });

      // Step 14 (20261006220000): the entry-level form, with its claims and group.
      it("entry-level form: a published scheme's Classes take forms only in its window, with claims checked against the scheme; the office and the admin read the claims; nobody writes them", async () => {
        await inTx(async (as) => {
          // Today in India, and days around it, so the window is open now.
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          // This session takes ordinary applications; the next one only through its scheme.
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          const scheme = one(
            await save("classes", [
              {
                class_level_id: nursery,
                seats: 40,
                general_fill: "points",
                groups: [
                  { kind: "sibling", seats: 4, fill: "lottery" },
                  { kind: "alumni", seats: 3, fill: "lottery" },
                  { kind: "management", seats: 5, fill: "discretion" },
                ],
              },
            ]),
          ).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "sibling", points: 10 },
            { kind: "girl_child", points: 5 },
            { kind: "birth_order", choices: { first: 10, second: 5 } },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seen = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seen]);
          await as(null);
          const pitampura = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const nearBand = await insId("select option_id as id from entry_localities where id = $1", [pitampura]);

          // The page: the next session is offered for its entry Classes only, with the scheme as parents see it.
          type EntryPage = {
            sessions: {
              id: string;
              entry_only: boolean;
              entry: { stage: string; criteria: { kind: string }[]; localities: { id: string; name: string }[] } | null;
              classes: { id: string; name: string; entry: { seats: number; lottery: number; general: { seats: number }; groups: { kind: string }[] } | null }[];
            }[];
          };
          const page = async () => {
            await asServer();
            const p = one(await client.query<{ p: EntryPage }>("select public.admission_public_page('s1') as p")).p;
            await as(null);
            return p;
          };
          let p = await page();
          const next = p.sessions.find((x) => x.id === fx.next)!;
          expect(next.entry_only).toBe(true);
          expect(next.entry!.stage).toBe("open");
          expect(next.entry!.criteria.map((c) => c.kind)).toEqual(["distance", "sibling", "girl_child", "birth_order"]);
          expect(next.entry!.localities.map((l) => l.name)).toEqual(["Pitampura", "Rohini"]);
          expect(next.classes.map((c) => c.name)).toEqual(["Nursery"]);
          // 40 seats: 10 to the Directorate's lottery, 4 + 3 + 5 set aside, 18 general; the management quota is not on the form.
          expect(next.classes[0]!.entry).toMatchObject({ seats: 40, lottery: 10, general: { seats: 18 } });
          expect(next.classes[0]!.entry!.groups.map((g) => g.kind)).toEqual(["sibling", "alumni"]);
          expect(p.sessions.find((x) => x.id === s.sess1)!.entry_only).toBe(false);

          const entryApp = (over: Record<string, unknown> = {}, entry: unknown = undefined) =>
            childApplication({
              session_id: fx.next,
              class_level_id: nursery,
              first_name: "Mira",
              date_of_birth: "2023-01-10",
              gender: "girl",
              entry: entry !== undefined ? entry : {
                group: "sibling",
                claims: [
                  { kind: "distance", locality_id: pitampura },
                  { kind: "sibling", details: { name: "Anika Sharma", section: "4-B" } },
                  { kind: "birth_order", choice: "second" },
                ],
              },
              ...over,
            });

          // Sent: the claims with the scheme's own options; the girl child from the gender; the locality from the list.
          await asServer();
          const sent = await submit(entryApp());
          expect(sent).toMatchObject({ kind: "application", duplicate: false, first_list: day(20) });
          await as(null);
          const app = await rowOf<{ id: string; entry_scheme_id: string; entry_group: string; locality: string; status: string }>(
            "select id, entry_scheme_id, entry_group, locality, status from admission_applications where reference = $1",
            [sent.reference],
          );
          expect(app).toMatchObject({ entry_scheme_id: scheme, entry_group: "sibling", locality: "Pitampura", status: "submitted" });
          const claims = await client.query<{ kind: string; points: number | null; option_id: string | null; locality_id: string | null; details: unknown }>(
            `select c.kind, o.points, c.option_id, c.locality_id, c.details
               from admission_application_claims c left join entry_criterion_options o on o.id = c.option_id
              where c.application_id = $1 order by c.kind`,
            [app.id],
          );
          expect(claims.rows).toEqual([
            { kind: "birth_order", points: 5, option_id: expect.any(String), locality_id: null, details: {} },
            { kind: "distance", points: 70, option_id: nearBand, locality_id: pitampura, details: {} },
            { kind: "girl_child", points: 5, option_id: expect.any(String), locality_id: null, details: {} },
            { kind: "sibling", points: 10, option_id: expect.any(String), locality_id: null, details: { name: "Anika Sharma", section: "4-B" } },
          ]);
          // The ledger: ids, the scheme and the group, no claim.
          const ledger = await rowOf<{ payload: Record<string, unknown> }>(
            "select payload from events where entity_id = $1 and action = 'admission_application.submitted'",
            [app.id],
          );
          expect(ledger.payload).toEqual({ kind: "application", session_id: fx.next, class_level_id: nursery, entry_scheme_id: scheme, entry_group: "sibling" });

          // A typed locality waits for the office; a group with no claim points earns none; general is always open.
          await asServer();
          const typed = await submit(
            entryApp({ first_name: "Kabir", gender: "boy" }, { group: "alumni", claims: [{ kind: "distance", locality_typed: "Model Town" }, { kind: "alumni", details: { parent: "mother", year: "1998" } }] }),
          );
          await as(null);
          const typedClaims = await client.query<{ kind: string; option_id: string | null; locality_typed: string | null }>(
            "select c.kind, c.option_id, c.locality_typed from admission_application_claims c join admission_applications a on a.id = c.application_id where a.reference = $1 order by c.kind",
            [typed.reference],
          );
          expect(typedClaims.rows).toEqual([
            { kind: "alumni", option_id: null, locality_typed: null },
            { kind: "distance", option_id: null, locality_typed: "Model Town" },
          ]);
          expect((await rowOf<{ locality: string }>("select locality from admission_applications where reference = $1", [typed.reference])).locality).toBe("Model Town");

          // What doesn't fit the scheme is refused, and nothing is kept.
          await asServer();
          const refused = async (over: Record<string, unknown>, entry: unknown) =>
            hintFrom("select public.submit_admission_application('s1', $1)", [JSON.stringify(entryApp({ first_name: `Ira${Math.random()}`.slice(0, 20), ...over }, entry))]);
          expect(await refused({}, { group: "general", claims: [{ kind: "girl_child" }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "single_parent" }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "interview" }] })).toBe("application_invalid");
          expect(await refused({}, { group: "management", claims: [] })).toBe("application_invalid");
          expect(await refused({}, { group: "staff_child", claims: [] })).toBe("application_invalid");
          expect(await refused({}, { group: "sibling", claims: [] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "birth_order", choice: "third" }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "distance", locality_id: s.sess1 }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "distance" }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "sibling" }, { kind: "sibling" }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "sibling", details: { name: 7 } }] })).toBe("application_invalid");
          expect(await refused({}, { group: "general", claims: [{ kind: "sibling", details: ["a"] }] })).toBe("application_invalid");
          expect(await refused({}, null)).toBe("application_invalid");
          // An ordinary Class takes no entry part: the page was out of date.
          expect(await refused({ session_id: s.sess1, class_level_id: s.lvl3 }, { group: "general", claims: [] })).toBe("application_class_unavailable");
          await as(null);
          expect((await rowOf<{ n: number }>("select count(*)::int as n from admission_applications where entry_scheme_id = $1", [scheme])).n).toBe(2);

          // Proofs arrive with the documents.
          await asServer();
          const ids = one(await client.query<{ t: { school_id: string; application_id: string } }>("select public.admission_upload_target('s1', $1) as t", [sent.reference])).t;
          await as(null);
          await client.query("insert into storage.objects (bucket_id, name, metadata) values ('admission-documents', $1, $2)", [
            `${ids.school_id}/${ids.application_id}/address_proof-1.pdf`,
            JSON.stringify({ mimetype: "application/pdf", size: 4000 }),
          ]);
          await client.query("insert into storage.objects (bucket_id, name, metadata) values ('admission-documents', $1, $2)", [
            `${ids.school_id}/${ids.application_id}/address_proof-3.pdf`,
            JSON.stringify({ mimetype: "application/pdf", size: 4000 }),
          ]);
          await asServer();
          expect(one(await client.query<{ r: unknown }>("select public.record_application_documents('s1', $1) as r", [sent.reference])).r).toEqual([
            { kind: "address_proof", n: 1 },
          ]);

          // Who reads the claims, and that nobody writes them.
          for (const [uid, n] of [[OFF, 6], [ADM, 6], [TPRI, 0], [CUSTK, 0], [GPAR, 0], [P2, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from admission_application_claims where school_id = $1", [S1])).rowCount, uid).toBe(n);
          }
          await as(OFF);
          expect((await attempt("update admission_application_claims set option_id = null where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from admission_application_claims where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect(
            (await attempt("insert into admission_application_claims (school_id, application_id, scheme_id, kind) values ($1, $2, $3, 'sibling')", [S1, app.id, scheme]))?.message,
          ).toMatch(/permission denied/i);
          for (const fn of ["select public.entry_level_offers($1)"]) {
            expect((await attempt(fn, [S1]))?.message).toMatch(/permission denied/i);
          }

          // Before forms open, and after the last day: the dates only, and no form.
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_open'", [scheme, day(1)]);
          p = await page();
          expect(p.sessions.find((x) => x.id === fx.next)!.entry!.stage).toBe("before");
          await asServer();
          expect(await refused({}, { group: "general", claims: [] })).toBe("application_entry_closed");
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_open'", [scheme, day(-5)]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-1)]);
          p = await page();
          expect(p.sessions.find((x) => x.id === fx.next)!.entry!.stage).toBe("after");
          await asServer();
          expect(await refused({}, { group: "general", claims: [] })).toBe("application_entry_closed");
          // After closing day the Class follows the admissions settings again: a session not taking applications isn't offered.
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'closing'", [scheme, day(-1)]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'first_list'", [scheme, day(-2)]);
          p = await page();
          expect(p.sessions.map((x) => x.id)).toEqual([s.sess1]);
          expect(p.sessions[0]!.classes.find((c) => c.id === nursery)).toMatchObject({ entry: null });
        });
      });

      // Step 15 (20261006240000): checking the claims, by Rahat's records and by the office.
      it("entry-level claims: Rahat's records settle what they can and leave the rest; only whoever admits children decides a claim, from the status read; nobody writes claims directly", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          const scheme = one(
            await save("classes", [{ class_level_id: nursery, seats: 40, groups: [{ kind: "staff_child", seats: 2, fill: "lottery" }] }]),
          ).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "sibling", points: 10 },
            { kind: "girl_child", points: 5 },
            { kind: "alumni", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seen = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seen]);

          // Rahat's records: "Pri A" in 3-A, whose parent has the mobile 9811111111; the office's email is on the staff.
          await as(null);
          const pitampura = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const near = await insId("select option_id as id from entry_localities where id = $1", [pitampura]);
          const far = await insId("select option_id as id from entry_localities where scheme_id = $1 and name = 'Rohini'", [scheme]);
          const guardian = await insId("insert into guardians (school_id, full_name, phone) values ($1, 'Sunita A', '9811111111') returning id", [S1]);
          await client.query("insert into student_guardians (school_id, student_id, guardian_id, relation) values ($1, $2, $3, 'mother')", [S1, s.stuPriA, guardian]);
          const officeEmail = (await rowOf<{ email: string }>("select email from staff where user_id = $1 and school_id = $2", [OFF, S1])).email;

          const apply = (over: Record<string, unknown>, entry: unknown) =>
            childApplication({ session_id: fx.next, class_level_id: nursery, date_of_birth: "2023-01-10", entry, ...over });
          await asServer();
          // Mira: a girl, a sister in 3-A in the same family, Pitampura with no proof uploaded.
          const mira = await submit(
            apply(
              {
                first_name: "Mira",
                gender: "girl",
                people: [{ relation: "mother", guardian_relation: null, full_name: "Sunita A", phone: "9811111111", email: "sunita@example.test", is_primary: true, for_sign_in: true }],
              },
              { group: "general", claims: [{ kind: "distance", locality_id: pitampura }, { kind: "sibling", details: { name: "Pri", section: "3-A" } }] },
            ),
          );
          // Kabir: a boy, "a sister in 3-A" from another family, a typed locality with its proof, a father on the staff, an alumni claim with its proof.
          const kabir = await submit(
            apply(
              {
                first_name: "Kabir",
                gender: "boy",
                people: [{ relation: "father", guardian_relation: null, full_name: "Raj Mehra", phone: "9822222222", email: officeEmail, is_primary: true, for_sign_in: true }],
              },
              {
                group: "staff_child",
                claims: [
                  { kind: "distance", locality_typed: "Model Town" },
                  { kind: "sibling", details: { name: "Pri", section: "3 A" } },
                  { kind: "staff_child", details: { parent: "father" } },
                  { kind: "alumni", details: { parent: "father", year: "1999" } },
                ],
              },
            ),
          );
          const ids = async (ref: string) =>
            one(await client.query<{ t: { school_id: string; application_id: string } }>("select public.admission_upload_target('s1', $1) as t", [ref])).t;
          const k = await ids(kabir.reference);
          await as(null);
          for (const name of ["address_proof-1.jpg", "alumni_proof-1.pdf"]) {
            await client.query("insert into storage.objects (bucket_id, name, metadata) values ('admission-documents', $1, $2)", [
              `${k.school_id}/${k.application_id}/${name}`,
              JSON.stringify(name.endsWith("pdf") ? { mimetype: "application/pdf", size: 900 } : { mimetype: "image/jpeg", size: 900 }),
            ]);
          }
          await asServer();
          await client.query("select public.record_application_documents('s1', $1)", [kabir.reference]);
          await as(null);
          const appOf = async (ref: string) => (await rowOf<{ id: string }>("select id from admission_applications where reference = $1", [ref])).id;
          const miraId = await appOf(mira.reference);
          const kabirId = await appOf(kabir.reference);
          type Row = { kind: string; status: string; reason: string | null; by_rahat: boolean; finding: string | null; found: string | null };
          const claimsOf = async (app: string) =>
            (await client.query<Row>("select kind, status, reason, by_rahat, finding, found from admission_application_claims where application_id = $1 order by kind", [app])).rows;
          const claimId = async (app: string, kind: string) =>
            (await rowOf<{ id: string }>("select id from admission_application_claims where application_id = $1 and kind = $2", [app, kind])).id;

          // Only whoever admits children runs the checks: not the admin, a teacher, a parent or another school.
          for (const uid of [ADM, TPRI, GPAR, P2]) {
            await as(uid);
            expect(await hintFrom("select public.check_entry_claims($1)", [scheme]), uid).toBe("entry_claims_not_allowed");
          }

          // Today: Mira's address proof may still be uploading (a day's grace), so distance is left.
          await as(OFF);
          let counts = one(await client.query<{ r: { accepted: number; refused: number; left: number } }>("select public.check_entry_claims($1) as r", [scheme])).r;
          expect(counts).toEqual({ accepted: 3, refused: 0, left: 4 });
          await as(null);
          expect(await claimsOf(miraId)).toEqual([
            { kind: "distance", status: "unchecked", reason: null, by_rahat: false, finding: null, found: null },
            { kind: "girl_child", status: "accepted", reason: null, by_rahat: true, finding: "girl", found: null },
            { kind: "sibling", status: "accepted", reason: null, by_rahat: true, finding: "sibling_found", found: "Pri A, 3-A" },
          ]);
          expect(await claimsOf(kabirId)).toEqual([
            { kind: "alumni", status: "unchecked", reason: null, by_rahat: false, finding: null, found: null },
            { kind: "distance", status: "unchecked", reason: null, by_rahat: false, finding: null, found: null },
            { kind: "sibling", status: "unchecked", reason: null, by_rahat: false, finding: "sibling_other_family", found: "Pri A, 3-A" },
            { kind: "staff_child", status: "accepted", reason: null, by_rahat: true, finding: "staff_found", found: expect.any(String) },
          ]);

          // A day on, Mira's address proof never came: refused, no proof. Decisions already made stay.
          await client.query("update admission_applications set submitted_at = now() - interval '2 days' where id = any($1)", [[miraId, kabirId]]);
          await as(OFF);
          counts = one(await client.query<{ r: { accepted: number; refused: number; left: number } }>("select public.check_entry_claims($1) as r", [scheme])).r;
          expect(counts).toEqual({ accepted: 0, refused: 1, left: 3 });
          await as(null);
          expect((await claimsOf(miraId)).find((c) => c.kind === "distance")).toMatchObject({ status: "refused", reason: "no_proof", by_rahat: true });

          // The office decides the rest: only from the status it read, a refusal with its reason, a typed locality with a distance band.
          const decide = (claim: string, seenStatus: string, status: string, reason: string | null = null, note: string | null = null, band: string | null = null) =>
            hintFrom("select public.decide_entry_claim($1, $2, $3, $4, $5, $6)", [claim, seenStatus, status, reason, note, band]);
          const typedClaim = await claimId(kabirId, "distance");
          const alumniClaim = await claimId(kabirId, "alumni");
          const siblingClaim = await claimId(kabirId, "sibling");
          for (const uid of [ADM, TPRI, GPAR, P2]) {
            await as(uid);
            expect(await decide(alumniClaim, "unchecked", "accepted"), uid).toMatch(/entry_claims_not_allowed|entry_claim_unknown/);
          }
          await as(OFF);
          expect(await decide(typedClaim, "unchecked", "accepted")).toBe("entry_claim_invalid");
          expect(await decide(typedClaim, "unchecked", "accepted", null, null, await claimId(miraId, "sibling"))).toBe("entry_claim_invalid");
          const siblingOption = (await rowOf<{ option_id: string }>("select option_id from admission_application_claims where id = $1", [siblingClaim])).option_id;
          expect(await decide(typedClaim, "unchecked", "accepted", null, null, siblingOption)).toBe("entry_claim_invalid");
          expect(await decide(alumniClaim, "unchecked", "accepted", null, null, near)).toBe("entry_claim_invalid");
          expect(await decide(siblingClaim, "unchecked", "refused")).toBe("entry_claim_invalid");
          expect(await decide(siblingClaim, "unchecked", "refused", "looks fake")).toBe("entry_claim_invalid");
          expect(await decide(siblingClaim, "accepted", "refused", "not_found")).toBe("entry_claim_moved");
          expect(await decide(typedClaim, "unchecked", "accepted", null, "Model Town is 3 km away", far)).toBe("no error");
          expect(await decide(siblingClaim, "unchecked", "refused", "not_found", "Pri A's parents are not this family")).toBe("no error");
          expect(await decide(alumniClaim, "unchecked", "accepted")).toBe("no error");
          // A decision can be put back to check, and Rahat's own decisions overruled.
          expect(await decide(alumniClaim, "accepted", "unchecked", null, "a note")).toBe("entry_claim_invalid");
          expect(await decide(alumniClaim, "accepted", "unchecked")).toBe("no error");
          expect(await decide(await claimId(miraId, "distance"), "refused", "accepted")).toBe("no error");
          await as(null);
          const decided = await rowOf<{ status: string; placed: number; note: string; by_rahat: boolean; by: boolean }>(
            "select c.status, o.points as placed, c.note, c.by_rahat, c.decided_by is not null as by from admission_application_claims c join entry_criterion_options o on o.id = c.placed_option_id where c.id = $1",
            [typedClaim],
          );
          expect(decided).toEqual({ status: "accepted", placed: 50, note: "Model Town is 3 km away", by_rahat: false, by: true });
          expect((await rowOf<{ status: string; decided_at: string | null }>("select status, decided_at from admission_application_claims where id = $1", [alumniClaim]))).toEqual({ status: "unchecked", decided_at: null });
          // The ledger: the run with its counts, and each decision with its reason, never the note.
          const runs = (await client.query<{ payload: Record<string, number> }>("select payload from events where entity_id = $1 and action = 'entry_claims.checked' order by created_at, id", [scheme])).rows;
          expect(runs.map((r) => r.payload)).toEqual([
            { accepted: 3, refused: 0, left: 4 },
            { accepted: 0, refused: 1, left: 3 },
          ]);
          const refusedEvent = await rowOf<{ payload: Record<string, unknown> }>(
            "select payload from events where entity_id = $1 and action = 'entry_claim.decided'",
            [siblingClaim],
          );
          expect(refusedEvent.payload).toEqual({ application_id: kabirId, from: "unchecked", to: "refused", reason: "not_found" });

          // Read as before; written by nobody directly.
          for (const [uid, n] of [[OFF, 7], [ADM, 7], [TPRI, 0], [GPAR, 0], [P2, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from admission_application_claims where scheme_id = $1", [scheme])).rowCount, uid).toBe(n);
          }
          await as(OFF);
          expect((await attempt("update admission_application_claims set status = 'accepted' where scheme_id = $1", [scheme]))?.message).toMatch(/permission denied/i);
        });
      });

      // Step 16 (20261007120000): the entry-level lists.
      it("entry-level lists: built from the checked points and groups (empty group seats pass to the general seats, a refused group claim goes general, twins together, ties and lotteries to the draw); published only after forms close, with no draw left and still current; only whoever admits children builds, publishes or confirms twins; nobody writes lists directly", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          const kg = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Prep KG', 'PKG', 1, -1) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          // Nursery: 12 seats, 3 to the Directorate, 9 open: siblings 2 by lottery, alumni 2 by points,
          // a management quota of 1, and 4 general seats by points. KG: 4 seats, 1 to the Directorate, 3 general.
          const scheme = one(
            await save("classes", [
              {
                class_level_id: nursery,
                seats: 12,
                general_fill: "points",
                groups: [
                  { kind: "sibling", seats: 2, fill: "lottery" },
                  { kind: "alumni", seats: 2, fill: "points" },
                  { kind: "management", seats: 1, fill: "discretion" },
                ],
              },
              { class_level_id: kg, seats: 4, general_fill: "points" },
            ]),
          ).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "sibling", points: 10 },
            { kind: "alumni", points: 5 },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seenScheme = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seenScheme]);

          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const far = await insId("select id from entry_localities where scheme_id = $1 and name = 'Rohini'", [scheme]);
          // Each family its own mother; twins share one.
          const family = (n: number) => [
            { relation: "mother", guardian_relation: null, full_name: `Mother ${n}`, phone: `98300000${String(n).padStart(2, "0")}`, email: `mother${n}@example.test`, is_primary: true, for_sign_in: true },
          ];
          type Child = { first: string; gender: string; dob?: string; fam: number; klass?: string; group?: string; locality: string; extra?: unknown[] };
          const children: Child[] = [
            // Nursery, the sibling seats (by lottery): Sia and Sid are twins.
            { first: "Sia", gender: "girl", dob: "2023-01-05", fam: 1, group: "sibling", locality: near, extra: [{ kind: "sibling", details: { name: "Pri", section: "3-A" } }] },
            { first: "Sid", gender: "boy", dob: "2023-01-05", fam: 1, group: "sibling", locality: near, extra: [{ kind: "sibling", details: { name: "Pri", section: "3-A" } }] },
            { first: "Sam", gender: "boy", fam: 2, group: "sibling", locality: near, extra: [{ kind: "sibling", details: { name: "Ravi", section: "3-A" } }] },
            { first: "Sol", gender: "boy", fam: 3, group: "sibling", locality: far, extra: [{ kind: "sibling", details: { name: "Om", section: "3-A" } }] },
            // The alumni seats (by points): Ali qualifies; Ana's alumni claim will be refused.
            { first: "Ali", gender: "boy", fam: 4, group: "alumni", locality: far, extra: [{ kind: "alumni", details: { parent: "mother", year: "2001" } }] },
            { first: "Ana", gender: "girl", fam: 5, group: "alumni", locality: far, extra: [{ kind: "alumni", details: { parent: "mother", year: "2003" } }] },
            // The general seats: Tara and Tarun are twins.
            { first: "Gita", gender: "girl", fam: 6, locality: near },
            { first: "Tara", gender: "girl", dob: "2023-02-02", fam: 7, locality: near },
            { first: "Tarun", gender: "boy", dob: "2023-02-02", fam: 7, locality: near },
            { first: "Bina", gender: "boy", fam: 8, locality: near },
            { first: "Chen", gender: "boy", fam: 9, locality: near },
            { first: "Farah", gender: "boy", fam: 10, locality: near },
            { first: "Dev", gender: "boy", fam: 11, locality: far },
            { first: "Eli", gender: "boy", fam: 12, locality: far },
            // KG's general seats: Lila and Lal are twins.
            { first: "Kiran", gender: "girl", fam: 13, klass: kg, locality: near },
            { first: "Kavi", gender: "boy", fam: 14, klass: kg, locality: near },
            { first: "Lila", gender: "girl", dob: "2022-03-03", fam: 15, klass: kg, locality: far },
            { first: "Lal", gender: "boy", dob: "2022-03-03", fam: 15, klass: kg, locality: far },
            { first: "Mohan", gender: "boy", fam: 16, klass: kg, locality: far },
          ];
          await asServer();
          for (const c of children) {
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: c.klass ?? nursery,
                first_name: c.first,
                last_name: null,
                gender: c.gender,
                date_of_birth: c.dob ?? "2023-01-10",
                people: family(c.fam),
                entry: { group: c.group ?? "general", claims: [{ kind: "distance", locality_id: c.locality }, ...(c.extra ?? [])] },
              }),
            );
          }
          await as(null);
          const app = new Map(
            (await client.query<{ id: string; first_name: string }>("select id, first_name from admission_applications where entry_scheme_id = $1", [scheme])).rows.map((r) => [
              r.first_name,
              r.id,
            ]),
          );
          const id = (first: string) => app.get(first)!;
          const settle = (status: "accepted" | "refused", where: string, params: unknown[]) =>
            client.query(
              `update admission_application_claims set status = '${status}', reason = ${status === "refused" ? "'no_proof'" : "null"}, by_rahat = true, decided_at = now() where ${where}`,
              params,
            );

          // Nobody but whoever admits children builds; and not while a claim is unchecked.
          const build = (klass: string) => hintFrom("select public.build_entry_list($1, $2)", [scheme, klass]);
          for (const uid of [ADM, TPRI, GPAR, P2]) {
            await as(uid);
            expect(await build(nursery), uid).toBe("entry_lists_not_allowed");
          }
          await as(OFF);
          expect(await build(nursery)).toBe("entry_list_unchecked");
          expect(await build(s.lvl3)).toBe("entry_list_class_unknown");
          await as(null);
          await settle("accepted", "scheme_id = $1 and status = 'unchecked' and not (application_id = $2 and kind = 'alumni')", [scheme, id("Ana")]);
          await settle("refused", "application_id = $1 and kind = 'alumni'", [id("Ana")]);

          type Entry = { first_name: string; seat_group: string; applied_group: string; points: number; outcome: string; place: number | null; twin: boolean };
          const listOf = async (klass: string) =>
            (
              await client.query<Entry>(
                `select a.first_name, e.seat_group, e.applied_group, e.points, e.outcome, e.place, e.twin_set is not null as twin
                 from entry_list_entries e join entry_lists l on l.id = e.list_id join admission_applications a on a.id = e.application_id
                 where l.scheme_id = $1 and l.class_level_id = $2
                 order by e.seat_group, e.outcome, e.place nulls first, a.first_name`,
                [scheme, klass],
              )
            ).rows;
          const row = (first_name: string, seat_group: string, points: number, outcome: string, place: number | null, applied_group = seat_group, twin = false) => ({
            first_name,
            seat_group,
            applied_group,
            points,
            outcome,
            place,
            twin,
          });

          // Before any twins: the sibling lottery has 4 children for 2 seats (the draw); Ali alone in the alumni
          // seats leaves 1, which passes to the general seats (4 + 1 = 5); Ana's alumni claim was refused, so
          // she is in the general seats. General: 75 Gita and Tara offered; 70 Bina, Chen, Farah and Tarun tie
          // across the last 3 seats (the draw); Ana at 55 waits second (the draw leaves one first); 50 Dev and
          // Eli tie on the waiting list (the draw shares places 3 and 4).
          await as(OFF);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);
          await as(null);
          expect(await listOf(nursery)).toEqual([
            row("Ali", "alumni", 55, "offered", 1),
            row("Bina", "general", 70, "draw", null),
            row("Chen", "general", 70, "draw", null),
            row("Farah", "general", 70, "draw", null),
            row("Tarun", "general", 70, "draw", null),
            row("Dev", "general", 50, "draw", 3),
            row("Eli", "general", 50, "draw", 3),
            row("Gita", "general", 75, "offered", 1),
            row("Tara", "general", 75, "offered", 2),
            row("Ana", "general", 55, "waiting", 2, "alumni"),
            row("Sam", "sibling", 80, "draw", null),
            row("Sia", "sibling", 85, "draw", null),
            row("Sid", "sibling", 80, "draw", null),
            row("Sol", "sibling", 60, "draw", null),
          ]);
          // Every applicant's points, criterion by criterion, in the scheme's order.
          expect(
            (await rowOf<{ breakdown: unknown }>("select e.breakdown from entry_list_entries e where e.application_id = $1", [id("Ana")])).breakdown,
          ).toEqual([
            { kind: "distance", status: "accepted", points: 50 },
            { kind: "alumni", status: "refused", points: 0 },
            { kind: "girl_child", status: "accepted", points: 5 },
          ]);
          expect(
            (await rowOf<{ payload: unknown }>("select payload from events where action = 'entry_list.built' order by id desc limit 1", [])).payload,
          ).toEqual({ offered: 3, waiting: 1, draw: 10, class_level_id: nursery, round: "first" });

          // Twins: the office confirms them; Rahat refuses what can't be twins.
          const confirm = (ids: string[]) => hintFrom("select public.confirm_entry_twins($1::uuid[])", [ids]);
          await as(ADM);
          expect(await confirm([id("Tara"), id("Tarun")])).toBe("entry_lists_not_allowed");
          await as(OFF);
          expect(await confirm([id("Tara")])).toBe("entry_twins_invalid");
          expect(await confirm([id("Tara"), id("Tara")])).toBe("entry_twins_invalid");
          expect(await confirm([id("Gita"), id("Tara")])).toBe("entry_twins_invalid"); // another birthday and family
          expect(await confirm([id("Tara"), id("Lila")])).toBe("entry_twins_invalid"); // another Class
          expect(await confirm([id("Tara"), id("Tarun")])).toBe("no error");
          expect(await confirm([id("Tarun"), id("Tara")])).toBe("entry_twins_invalid"); // already twins
          expect(await confirm([id("Sia"), id("Sid")])).toBe("no error");

          // Twins in different seats can't be placed: Sid's sibling claim refused would put him in the general seats.
          await as(null);
          await settle("refused", "application_id = $1 and kind = 'sibling'", [id("Sid")]);
          await as(OFF);
          expect(await build(nursery)).toBe("entry_list_twins_apart");
          await as(null);
          await settle("accepted", "application_id = $1 and kind = 'sibling'", [id("Sid")]);

          // With the twins: Tara and Tarun go together at Tara's 75 (offered 2, three children); 70 Bina, Chen
          // and Farah now tie across the last 2 seats; Ana waits second; Dev and Eli share places 3 and 4.
          await as(OFF);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);
          await as(null);
          expect((await listOf(nursery)).filter((e) => e.seat_group === "general")).toEqual([
            row("Bina", "general", 70, "draw", null),
            row("Chen", "general", 70, "draw", null),
            row("Farah", "general", 70, "draw", null),
            row("Dev", "general", 50, "draw", 3),
            row("Eli", "general", 50, "draw", 3),
            row("Gita", "general", 75, "offered", 1),
            row("Tara", "general", 75, "offered", 2, "general", true),
            row("Tarun", "general", 70, "offered", 2, "general", true),
            row("Ana", "general", 55, "waiting", 2, "alumni"),
          ]);

          // Publishing: only after the last day for forms, and never while the list needs a draw.
          const listId = async (klass: string) =>
            (await rowOf<{ id: string }>("select id from entry_lists where scheme_id = $1 and class_level_id = $2", [scheme, klass])).id;
          const builtAt = async (klass: string) =>
            (await rowOf<{ built_at: string }>("select built_at::text from entry_lists where scheme_id = $1 and class_level_id = $2", [scheme, klass])).built_at;
          const publish = async (klass: string, seen?: string) =>
            hintFrom("select public.publish_entry_list($1, $2::timestamptz)", [await listId(klass), seen ?? (await builtAt(klass))]);
          await as(OFF);
          expect(await publish(nursery)).toBe("entry_list_forms_open");
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-1)]);
          await as(OFF);
          expect(await publish(nursery)).toBe("entry_list_draw_pending");

          // KG: the twins Lila (55) and Lal (50) take the last seat together, one over; Mohan waits first.
          expect(await confirm([id("Lila"), id("Lal")])).toBe("no error");
          await client.query("select public.build_entry_list($1, $2)", [scheme, kg]);
          await as(null);
          expect(await listOf(kg)).toEqual([
            row("Kiran", "general", 75, "offered", 1),
            row("Kavi", "general", 70, "offered", 2),
            row("Lal", "general", 50, "offered", 3, "general", true),
            row("Lila", "general", 55, "offered", 3, "general", true),
            row("Mohan", "general", 50, "waiting", 1),
          ]);
          const kgList = await listId(kg);
          const kgBuilt = await builtAt(kg);
          for (const uid of [ADM, TPRI, GPAR, P2]) {
            await as(uid);
            expect(await hintFrom("select public.publish_entry_list($1, $2::timestamptz)", [kgList, kgBuilt]), uid).toBe("entry_lists_not_allowed");
          }
          await as(OFF);
          expect(await publish(kg, "2026-01-01T00:00:00Z")).toBe("entry_list_changed");
          // A claim decided after building makes the list out of date: build it again.
          await as(null);
          await settle("refused", "application_id = $1 and kind = 'distance'", [id("Mohan")]);
          await as(OFF);
          expect(await publish(kg)).toBe("entry_list_stale");
          await client.query("select public.build_entry_list($1, $2)", [scheme, kg]);
          expect(await publish(kg)).toBe("no error");
          await as(null);
          expect(await rowOf<{ status: string; by: boolean }>("select status, published_by is not null as by from entry_lists where id = $1", [await listId(kg)])).toEqual({
            status: "published",
            by: true,
          });
          expect((await listOf(kg)).find((e) => e.first_name === "Mohan")).toEqual(row("Mohan", "general", 0, "waiting", 1));

          // A published list is fixed: not built again, its twins not changed. This scheme sets no later
          // list, so none is left to build (step 21b).
          await as(OFF);
          expect(await build(kg)).toBe("entry_list_none_left");
          expect(await publish(kg)).toBe("entry_list_published");
          const kgTwins = (await rowOf<{ twin_set: string }>("select twin_set from entry_twins where application_id = $1", [id("Lila")])).twin_set;
          expect(await hintFrom("select public.separate_entry_twins($1)", [kgTwins])).toBe("entry_list_published");
          // A draft's twins can be separated.
          const nurseryTwins = (await rowOf<{ twin_set: string }>("select twin_set from entry_twins where application_id = $1", [id("Tara")])).twin_set;
          await as(ADM);
          expect(await hintFrom("select public.separate_entry_twins($1)", [nurseryTwins])).toBe("entry_lists_not_allowed");
          await as(OFF);
          expect(await hintFrom("select public.separate_entry_twins($1)", [nurseryTwins])).toBe("no error");
          await as(null);
          expect((await client.query("select 1 from entry_twins where twin_set = $1", [nurseryTwins])).rowCount).toBe(0);
          expect(
            (await client.query<{ action: string }>("select action from events where entity_type in ('entry_list', 'entry_twins') and school_id = $1 order by id", [S1])).rows.map(
              (r) => r.action,
            ),
          ).toEqual([
            "entry_list.built",
            "entry_twins.confirmed",
            "entry_twins.confirmed",
            "entry_list.built",
            "entry_twins.confirmed",
            "entry_list.built",
            "entry_list.built",
            "entry_list.published",
            "entry_twins.separated",
          ]);

          // Read by the admin and whoever admits children; written by nobody directly; the reckoning is Rahat's own.
          for (const [uid, n] of [[OFF, 19], [ADM, 19], [TPRI, 0], [GPAR, 0], [P2, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from entry_list_entries e join entry_lists l on l.id = e.list_id where l.scheme_id = $1", [scheme])).rowCount, uid).toBe(n);
            expect((await client.query("select 1 from entry_lists where scheme_id = $1", [scheme])).rowCount, uid).toBe(n === 0 ? 0 : 2);
            expect((await client.query("select 1 from entry_twins where scheme_id = $1", [scheme])).rowCount, uid).toBe(n === 0 ? 0 : 4);
          }
          await as(OFF);
          expect((await attempt("update entry_lists set status = 'published', published_at = now() where scheme_id = $1", [scheme]))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from entry_list_entries where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("insert into entry_twins (application_id, school_id, scheme_id, class_level_id, twin_set) values ($1, $2, $3, $4, gen_random_uuid())", [id("Gita"), S1, scheme, nursery]))?.message).toMatch(/permission denied/i);
          expect((await attempt("select * from public.entry_list_compute($1, $2)", [scheme, nursery]))?.message).toMatch(/permission denied/i);
        });
      });

      // Step 19 (20261007140000): the draw of lots, held with paper slips.
      it("entry-level draws: whoever admits children schedules every draw a list needs and records the order drawn (once held, again only with a reason); the list follows the newest result while it has a slip for every child, twins on one; a child joining a tie needs a new draw; nobody writes draws directly", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          // 12 seats, 3 to the Directorate: siblings 2 by lottery, alumni 2 by points, a management quota of 1, 4 general by points.
          const scheme = one(
            await save("classes", [
              {
                class_level_id: nursery,
                seats: 12,
                general_fill: "points",
                groups: [
                  { kind: "sibling", seats: 2, fill: "lottery" },
                  { kind: "alumni", seats: 2, fill: "points" },
                  { kind: "management", seats: 1, fill: "discretion" },
                ],
              },
            ]),
          ).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "sibling", points: 10 },
            { kind: "alumni", points: 5 },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seenScheme = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seenScheme]);

          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const far = await insId("select id from entry_localities where scheme_id = $1 and name = 'Rohini'", [scheme]);
          const family = (n: number) => [
            { relation: "mother", guardian_relation: null, full_name: `Mother ${n}`, phone: `98300000${String(n).padStart(2, "0")}`, email: `mother${n}@example.test`, is_primary: true, for_sign_in: true },
          ];
          type Child = { first: string; gender: string; dob?: string; fam: number; group?: string; locality: string; extra?: unknown[] };
          const sib = (name: string) => [{ kind: "sibling", details: { name, section: "3-A" } }];
          const children: Child[] = [
            // The sibling seats (2, by lottery): twins Sia and Sid, Sam, Sol.
            { first: "Sia", gender: "girl", dob: "2023-01-05", fam: 1, group: "sibling", locality: near, extra: sib("Pri") },
            { first: "Sid", gender: "boy", dob: "2023-01-05", fam: 1, group: "sibling", locality: near, extra: sib("Pri") },
            { first: "Sam", gender: "boy", fam: 2, group: "sibling", locality: near, extra: sib("Ravi") },
            { first: "Sol", gender: "boy", fam: 3, group: "sibling", locality: far, extra: sib("Om") },
            // The alumni seats: Ali; Ana's claim is refused, so she is in the general seats.
            { first: "Ali", gender: "boy", fam: 4, group: "alumni", locality: far, extra: [{ kind: "alumni", details: { parent: "mother", year: "2001" } }] },
            { first: "Ana", gender: "girl", fam: 5, group: "alumni", locality: far, extra: [{ kind: "alumni", details: { parent: "mother", year: "2003" } }] },
            // The general seats (4, plus 1 the alumni seats leave): twins Tara and Tarun at 75; a tie at 70 across
            // the last 2 seats; Ana at 55; a tie at 50 on the waiting list.
            { first: "Gita", gender: "girl", fam: 6, locality: near },
            { first: "Tara", gender: "girl", dob: "2023-02-02", fam: 7, locality: near },
            { first: "Tarun", gender: "boy", dob: "2023-02-02", fam: 7, locality: near },
            { first: "Bina", gender: "boy", fam: 8, locality: near },
            { first: "Chen", gender: "boy", fam: 9, locality: near },
            { first: "Farah", gender: "boy", fam: 10, locality: near },
            { first: "Dev", gender: "boy", fam: 11, locality: far },
            // Eli shares Dev's mother and birthday, so the two could be confirmed as twins, until they are drawn.
            { first: "Eli", gender: "boy", fam: 11, locality: far },
          ];
          await asServer();
          for (const c of children) {
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: nursery,
                first_name: c.first,
                last_name: null,
                gender: c.gender,
                date_of_birth: c.dob ?? "2023-01-10",
                people: family(c.fam),
                entry: { group: c.group ?? "general", claims: [{ kind: "distance", locality_id: c.locality }, ...(c.extra ?? [])] },
              }),
            );
          }
          await as(null);
          const app = new Map(
            (await client.query<{ id: string; first_name: string }>("select id, first_name from admission_applications where entry_scheme_id = $1", [scheme])).rows.map((r) => [
              r.first_name,
              r.id,
            ]),
          );
          const id = (first: string) => app.get(first)!;
          const settle = (status: "accepted" | "refused", where: string, params: unknown[]) =>
            client.query(
              `update admission_application_claims set status = '${status}', reason = ${status === "refused" ? "'no_proof'" : "null"}, by_rahat = true, decided_at = now() where ${where}`,
              params,
            );
          await settle("accepted", "scheme_id = $1 and status = 'unchecked' and not (application_id = $2 and kind = 'alumni')", [scheme, id("Ana")]);
          await settle("refused", "application_id = $1 and kind = 'alumni'", [id("Ana")]);
          await as(OFF);
          await client.query("select public.confirm_entry_twins($1::uuid[])", [[id("Tara"), id("Tarun")]]);
          await client.query("select public.confirm_entry_twins($1::uuid[])", [[id("Sia"), id("Sid")]]);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);

          type Entry = { first_name: string; seat_group: string; outcome: string; place: number | null };
          const placesOf = async (group: string) =>
            (
              await client.query<Entry>(
                `select a.first_name, e.seat_group, e.outcome, e.place
                 from entry_list_entries e join entry_lists l on l.id = e.list_id join admission_applications a on a.id = e.application_id
                 where l.scheme_id = $1 and l.class_level_id = $2 and e.seat_group = $3
                 order by e.outcome, e.place nulls first, a.first_name`,
                [scheme, nursery, group],
              )
            ).rows.map((e) => `${e.first_name}:${e.outcome}${e.place === null ? "" : ` ${e.place}`}`);
          expect(await placesOf("sibling")).toEqual(["Sam:draw", "Sia:draw", "Sid:draw", "Sol:draw"]);
          expect(await placesOf("general")).toEqual([
            "Bina:draw",
            "Chen:draw",
            "Farah:draw",
            "Dev:draw 3",
            "Eli:draw 3",
            "Gita:offered 1",
            "Tara:offered 2",
            "Tarun:offered 2",
            "Ana:waiting 2",
          ]);

          // Scheduling: only whoever admits children, for a time to come, at a place; every draw the list needs.
          const later = new Date(Date.now() + 3 * 86_400_000).toISOString();
          const schedule = (at: string, place: string) => hintFrom("select public.schedule_entry_draws($1, $2, $3::timestamptz, $4)", [scheme, nursery, at, place]);
          for (const uid of [ADM, TPRI, GPAR, P2]) {
            await as(uid);
            expect(await schedule(later, "School hall"), uid).toBe("entry_draws_not_allowed");
          }
          await as(OFF);
          expect(await schedule(new Date(Date.now() - 60_000).toISOString(), "School hall")).toBe("entry_draw_when");
          expect(await schedule(later, "  ")).toBe("entry_draw_place");
          const scheduled = one(
            await client.query<{ ids: string[] }>("select public.schedule_entry_draws($1, $2, $3::timestamptz, 'School hall') as ids", [scheme, nursery, later]),
          ).ids;
          expect(scheduled).toHaveLength(3);
          const draws = async () =>
            (
              await client.query<{ id: string; seat_group: string; kind: string; points: number | null; place: string }>(
                "select id, seat_group, kind, points, place from entry_draws where scheme_id = $1 order by seat_group, kind, points",
                [scheme],
              )
            ).rows;
          expect((await draws()).map((d) => `${d.seat_group} ${d.kind} ${d.points ?? ""}`.trim())).toEqual(["general tie 50", "general tie 70", "sibling lottery"]);
          // Moving it keeps the same draws, and asks for a new notice.
          await client.query("select public.note_entry_draw_notice($1, 3, 0)", [scheduled[0]]);
          const moved = one(
            await client.query<{ ids: string[] }>("select public.schedule_entry_draws($1, $2, $3::timestamptz, 'Assembly ground') as ids", [scheme, nursery, later]),
          ).ids;
          expect([...moved].sort()).toEqual([...scheduled].sort());
          expect((await draws()).every((d) => d.place === "Assembly ground")).toBe(true);
          expect((await rowOf<{ noticed: boolean }>("select noticed_at is not null as noticed from entry_draws where id = $1", [scheduled[0]])).noticed).toBe(false);
          const drawOf = async (kind: string, points: number | null) => (await draws()).find((d) => d.kind === kind && d.points === points)!.id;
          const tie70 = await drawOf("tie", 70);
          const tie50 = await drawOf("tie", 50);
          const lottery = await drawOf("lottery", null);

          // Who a draw is for, now: the admin and whoever admits children see it; nobody else.
          const members = async (draw: string) =>
            (await client.query<{ first_name: string }>(
              "select a.first_name from public.entry_draw_members($1) m join admission_applications a on a.id = m.application_id order by 1",
              [draw],
            )).rows.map((r) => r.first_name);
          expect(await members(tie70)).toEqual(["Bina", "Chen", "Farah"]);
          await as(ADM);
          expect(await members(lottery)).toEqual(["Sam", "Sia", "Sid", "Sol"]);
          for (const uid of [TPRI, GPAR, P2]) {
            await as(uid);
            expect(await hintFrom("select * from public.entry_draw_members($1)", [tie70]), uid).toBe("entry_draw_unknown");
          }

          // Recording: once held, with where the video is, each slip once; again only with a reason.
          const record = (draw: string, order: string[], video = "Office cupboard, DVD 2027-01", present: string | null = "Mother 8, Mother 10, Ms Rao", reason: string | null = null) =>
            hintFrom("select public.record_entry_draw($1, $2::uuid[], now(), $3, $4, $5)", [draw, order.map(id), video, present, reason]);
          await as(OFF);
          expect(await record(tie70, ["Farah", "Bina", "Chen"])).toBe("entry_draw_early");
          await as(null);
          await client.query("update entry_draws set held_at = now() - interval '1 hour' where scheme_id = $1", [scheme]);
          for (const uid of [ADM, TPRI, GPAR, P2]) {
            await as(uid);
            expect(await record(tie70, ["Farah", "Bina", "Chen"]), uid).toBe("entry_draws_not_allowed");
          }
          await as(OFF);
          expect(await record(tie70, ["Farah", "Bina"])).toBe("entry_draw_order");
          expect(await record(tie70, ["Farah", "Bina", "Chen", "Gita"])).toBe("entry_draw_order");
          expect(await record(tie70, ["Farah", "Bina", "Bina"])).toBe("entry_draw_order");
          expect(await record(tie70, ["Farah", "Bina", "Chen"], " ")).toBe("entry_draw_video");
          expect(await record(tie70, ["Farah", "Bina", "Chen"], "DVD 1", null, "a reason too soon")).toBe("entry_draw_reason");
          expect(await record(tie70, ["Farah", "Bina", "Chen"])).toBe("no error");
          // The draft list follows the order at once: Farah and Bina take the last 2 seats, Chen waits first.
          expect((await placesOf("general")).filter((p) => /Bina|Chen|Farah|Ana/.test(p))).toEqual(["Farah:offered 3", "Bina:offered 4", "Chen:waiting 1", "Ana:waiting 2"]);
          expect(await record(tie50, ["Eli", "Dev"])).toBe("no error");
          // The twins are one slip, named by either: Sol, then the twins (one over at the last seat), then Sam.
          expect(await record(lottery, ["Sol", "Sia", "Sid", "Sam"])).toBe("entry_draw_order");
          expect(await record(lottery, ["Sol", "Sid", "Sam"])).toBe("no error");
          expect(await placesOf("sibling")).toEqual(["Sol:offered 1", "Sia:offered 2", "Sid:offered 2", "Sam:waiting 1"]);
          expect(await placesOf("general")).toEqual([
            "Gita:offered 1",
            "Tara:offered 2",
            "Tarun:offered 2",
            "Farah:offered 3",
            "Bina:offered 4",
            "Chen:waiting 1",
            "Ana:waiting 2",
            "Eli:waiting 3",
            "Dev:waiting 4",
          ]);

          // A mistake is put right by recording again, with a reason; both stay, the newer counts.
          expect(await record(tie70, ["Chen", "Farah", "Bina"])).toBe("entry_draw_reason");
          expect(await record(tie70, ["Chen", "Farah", "Bina"], "Office cupboard, DVD 2027-01", null, "The order was typed in wrong; the video shows Chen first.")).toBe("no error");
          expect((await placesOf("general")).filter((p) => /Bina|Chen|Farah/.test(p))).toEqual(["Chen:offered 3", "Farah:offered 4", "Bina:waiting 1"]);
          expect((await rowOf<{ n: string }>("select count(*)::text as n from entry_draw_results where draw_id = $1", [tie70])).n).toBe("2");

          // Twins drawn on one slip stay together.
          const sibTwins = (await rowOf<{ twin_set: string }>("select twin_set from entry_twins where application_id = $1", [id("Sia")])).twin_set;
          expect(await hintFrom("select public.separate_entry_twins($1)", [sibTwins])).toBe("entry_twins_drawn");
          expect(await hintFrom("select public.confirm_entry_twins($1::uuid[])", [[id("Dev"), id("Eli")]])).toBe("entry_twins_drawn");

          // A child who leaves a drawn lottery leaves the others' order: without Sol, the twins come first.
          await as(null);
          await client.query("update admission_applications set status = 'withdrawn' where id = $1", [id("Sol")]);
          await as(OFF);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);
          expect(await placesOf("sibling")).toEqual(["Sia:offered 1", "Sid:offered 1", "Sam:waiting 1"]);
          // A child who joins a tie means a new draw: Ana's girl-child claim refused puts her at 50 with Dev and Eli.
          await as(null);
          await settle("refused", "application_id = $1 and kind = 'girl_child'", [id("Ana")]);
          await as(OFF);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);
          expect((await placesOf("general")).filter((p) => /Ana|Dev|Eli/.test(p))).toEqual(["Ana:draw 2", "Dev:draw 2", "Eli:draw 2"]);
          const again = one(
            await client.query<{ ids: string[] }>("select public.schedule_entry_draws($1, $2, $3::timestamptz, 'School hall') as ids", [scheme, nursery, later]),
          ).ids;
          expect(again).toHaveLength(1);
          expect(again[0]).not.toBe(tie50);
          expect(await members(again[0]!)).toEqual(["Ana", "Dev", "Eli"]);
          // Ana's claim accepted again, the old draw's order stands, and the list can be published.
          await as(null);
          await settle("accepted", "application_id = $1 and kind = 'girl_child'", [id("Ana")]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-1)]);
          await as(OFF);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);
          const list = await rowOf<{ id: string; built_at: string }>("select id, built_at::text from entry_lists where scheme_id = $1 and class_level_id = $2", [scheme, nursery]);
          expect(await hintFrom("select public.publish_entry_list($1, $2::timestamptz)", [list.id, list.built_at])).toBe("no error");
          // A published list is fixed: no more draws for it.
          expect(await record(tie70, ["Bina", "Chen", "Farah"], "DVD 1", null, "too late")).toBe("entry_list_published");
          expect(await schedule(later, "School hall")).toBe("entry_list_published");

          // The ledger: each scheduling, the notice and each result, ids and counts only.
          await as(null);
          expect(
            (await client.query<{ action: string }>("select action from events where action like 'entry_draw%' and school_id = $1 order by id", [S1])).rows.map((r) => r.action),
          ).toEqual([
            "entry_draws.scheduled",
            "entry_draw.noticed",
            "entry_draws.scheduled",
            "entry_draw.recorded",
            "entry_draw.recorded",
            "entry_draw.recorded",
            "entry_draw.recorded",
            "entry_draws.scheduled",
          ]);

          // Read by the admin and whoever admits children; written by nobody directly; the members' reckoning is Rahat's own.
          for (const [uid, n] of [[OFF, 4], [ADM, 4], [TPRI, 0], [GPAR, 0], [P2, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from entry_draws where scheme_id = $1", [scheme])).rowCount, uid).toBe(n);
            expect((await client.query("select 1 from entry_draw_results r join entry_draws d on d.id = r.draw_id where d.scheme_id = $1", [scheme])).rowCount, uid).toBe(n);
            expect((await client.query("select 1 from entry_draw_slips where school_id = $1", [S1])).rowCount, uid).toBe(n === 0 ? 0 : 12);
          }
          await as(OFF);
          expect((await attempt("update entry_draws set place = 'Elsewhere' where scheme_id = $1", [scheme]))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from entry_draw_results where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("update entry_draw_slips set position = 1 where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("select * from public.entry_block_members($1, $2, 'general', 'tie', 70)", [scheme, nursery]))?.message).toMatch(/permission denied/i);
        });
      });

      it("entry-level public lists: only Rahat's server reads them, each from its own day (the children who applied, their points, the first list once published), never before, and only the school's own; the families' email goes once, from the list's day, by whoever admits children", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          // 8 seats, 2 to the Directorate, 6 general by points.
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 8, general_fill: "points", groups: [] }])).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "applicants_uploaded", starts_on: day(12) },
            { step: "points_uploaded", starts_on: day(14) },
            { step: "first_list", starts_on: day(20) },
            { step: "first_queries", starts_on: day(21), ends_on: day(25) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seenScheme = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seenScheme]);

          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const far = await insId("select id from entry_localities where scheme_id = $1 and name = 'Rohini'", [scheme]);
          await asServer();
          for (const [first, gender, locality, n] of [
            ["Gita", "girl", near, 1],
            ["Bina", "boy", near, 2],
            ["Dev", "boy", far, 3],
            ["Omar", "boy", far, 4],
          ] as const) {
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: nursery,
                first_name: first,
                last_name: "Rao",
                gender,
                date_of_birth: "2023-01-10",
                people: [{ relation: "mother", guardian_relation: null, full_name: `Mother ${n}`, phone: `98400000${n}0`, email: `m${n}@example.test`, is_primary: true, for_sign_in: true }],
                entry: { group: "general", claims: [{ kind: "distance", locality_id: locality }] },
              }),
            );
          }
          await as(null);
          const app = new Map(
            (await client.query<{ id: string; first_name: string; reference: string }>("select id, first_name, reference from admission_applications where entry_scheme_id = $1", [scheme])).rows.map(
              (r) => [r.first_name, r],
            ),
          );
          // Omar's family withdraws: he is on no public list.
          await client.query("update admission_applications set status = 'withdrawn' where id = $1", [app.get("Omar")!.id]);
          // Every claim settled but Dev's distance, still being checked.
          await client.query(
            "update admission_application_claims set status = 'accepted', by_rahat = true, decided_at = now() where scheme_id = $1 and not (application_id = $2 and kind = 'distance')",
            [scheme, app.get("Dev")!.id],
          );

          type Child = { reference: string; first_name: string; applied_group: string; points?: number; breakdown?: { kind: string; points: number; checking?: boolean }[]; outcome?: string; place?: number };
          type Klass = { id: string; name: string; stage: string; list_due: boolean; published_at: string | null; children: Child[] };
          type Lists = { school: { name: string; slug: string }; today: string; schemes: { session: string; criteria: string[]; classes: Klass[]; draws: { class: string; kind: string; points: number | null; place: string }[] }[] };
          const lists = async (slug = "s1") => {
            await asServer();
            const r = one(await client.query<{ p: Lists | null }>("select public.entry_public_lists($1) as p", [slug])).p;
            await as(null);
            return r;
          };
          const nurseryOf = async () => (await lists())!.schemes.flatMap((s) => s.classes).find((c) => c.id === nursery)!;
          const setStep = (step: string, on: string) => client.query("update entry_scheme_steps set starts_on = $3 where scheme_id = $1 and step = $2", [scheme, step, on]);

          // Only Rahat's server runs it: not a visitor, not even the school's office.
          for (const who of ["anon", OFF] as const) {
            await client.query("savepoint role");
            if (who === "anon") await client.query("set local role anon");
            else await as(who);
            expect((await attempt("select public.entry_public_lists('s1')"))?.message, who).toMatch(/permission denied/i);
            await client.query("rollback to savepoint role");
          }
          await as(null);

          // Before any day: the scheme and its Class, and no child at all.
          let k = await nurseryOf();
          expect(k).toMatchObject({ name: "Nursery", stage: "none", list_due: false, published_at: null, children: [] });
          expect(JSON.stringify(await lists())).not.toMatch(/Gita|Bina|Dev|Omar/);
          expect((await lists())!.schemes[0]!.criteria).toEqual(["distance", "girl_child"]);

          // The day the applicants go up: names, references and the seats applied for, and no points yet.
          await setStep("forms_close", day(-3));
          await setStep("applicants_uploaded", day(0));
          k = await nurseryOf();
          expect(k.stage).toBe("applicants");
          expect(k.children.map((c) => c.first_name)).toEqual(["Bina", "Dev", "Gita"]);
          expect(k.children[0]).toEqual({ reference: app.get("Bina")!.reference, first_name: "Bina", last_name: "Rao", applied_group: "general" });

          // The day the points go up: each claim's points as they stand, a claim being checked says so.
          await setStep("points_uploaded", day(0));
          k = await nurseryOf();
          expect(k.stage).toBe("points");
          const of = (first: string) => k.children.find((c) => c.first_name === first)!;
          expect(of("Gita")).toMatchObject({ points: 75, breakdown: [{ kind: "distance", points: 70, checking: false }, { kind: "girl_child", points: 5, checking: false }] });
          expect(of("Dev")).toMatchObject({ points: 0, breakdown: [{ kind: "distance", points: 0, checking: true }] });

          // Published before its day: the first list is not up, and the families' email waits.
          await client.query("update admission_application_claims set status = 'accepted', by_rahat = true, decided_at = now() where application_id = $1", [app.get("Dev")!.id]);
          await as(OFF);
          const list = one(await client.query<{ id: string }>("select public.build_entry_list($1, $2) as id", [scheme, nursery])).id;
          const built = (await rowOf<{ built_at: string }>("select built_at::text from entry_lists where id = $1", [list])).built_at;
          await client.query("select public.publish_entry_list($1, $2::timestamptz)", [list, built]);
          expect(await hintFrom("select public.start_entry_list_notice($1)", [list])).toBe("entry_list_not_public");
          await as(null);
          k = await nurseryOf();
          expect(k).toMatchObject({ stage: "points", list_due: false, published_at: null });
          expect(k.children.every((c) => c.outcome === undefined)).toBe(true);

          // Its day: the first list, with each place and each criterion's points (no claim's status).
          await setStep("first_list", day(0));
          k = await nurseryOf();
          expect(k.stage).toBe("list");
          expect(k.published_at).not.toBeNull();
          expect(k.children.map((c) => `${c.first_name}:${c.outcome} ${c.place}:${c.points}`).sort()).toEqual(["Bina:offered 2:70", "Dev:offered 3:50", "Gita:offered 1:75"]);
          expect(of("Gita")).toBeDefined();
          expect(k.children.find((c) => c.first_name === "Gita")!.breakdown).toEqual([{ kind: "distance", points: 70 }, { kind: "girl_child", points: 5 }]);
          expect(JSON.stringify(k)).not.toMatch(/"status"|Omar/);

          // A first list due but not published says so, over the points.
          await as(null);
          await client.query("update entry_lists set status = 'draft', published_at = null where id = $1", [list]);
          expect(await nurseryOf()).toMatchObject({ stage: "points", list_due: true });
          await client.query("update entry_lists set status = 'published', published_at = now() where id = $1", [list]);

          // The families' email: once, by whoever admits children; not the admin, a teacher or another school.
          for (const uid of [ADM, TPRI, P2]) {
            await as(uid);
            expect(await hintFrom("select public.start_entry_list_notice($1)", [list]), uid).toBe("entry_lists_not_allowed");
            expect(await hintFrom("select public.note_entry_list_notice($1, 1, 0)", [list]), uid).toBe("entry_lists_not_allowed");
          }
          await as(OFF);
          expect(await hintFrom("select public.note_entry_list_notice($1, 1, 0)", [list])).toBe("entry_list_notice_unstarted");
          expect(one(await client.query<{ s: boolean }>("select public.start_entry_list_notice($1) as s", [list])).s).toBe(true);
          expect(one(await client.query<{ s: boolean }>("select public.start_entry_list_notice($1) as s", [list])).s).toBe(false);
          await client.query("select public.note_entry_list_notice($1, 3, 0)", [list]);
          expect(await rowOf("select notice_sent, notice_failed, noticed_at is not null as noticed from entry_lists where id = $1", [list])).toEqual({ notice_sent: 3, notice_failed: 0, noticed: true });
          expect(one(await client.query<{ s: boolean }>("select public.start_entry_list_notice($1) as s", [list])).s).toBe(false);
          await as(null);
          expect((await client.query("select action, payload from events where entity_type = 'entry_list' and entity_id = $1 and action = 'entry_list.noticed'", [list])).rows).toEqual([
            { action: "entry_list.noticed", payload: { sent: 3, failed: 0 } },
          ]);
          // Nobody writes the notice columns directly.
          await as(OFF);
          expect((await attempt("update entry_lists set notice_sent = 99 where id = $1", [list]))?.message).toMatch(/permission denied/i);

          // A draw shows until it is held, and not after its day; never with names.
          await as(null);
          const draw = await insId(
            "insert into entry_draws (school_id, scheme_id, class_level_id, seat_group, kind, points, held_at, place) values ($1, $2, $3, 'general', 'tie', 70, now() + interval '3 days', 'the school hall') returning id",
            [S1, scheme, nursery],
          );
          expect((await lists())!.schemes[0]!.draws).toEqual([
            { class: "Nursery", seat_group: "general", kind: "tie", points: 70, held_at: expect.any(String), place: "the school hall", method: "physical" },
          ]);
          await client.query("insert into entry_draw_results (draw_id, school_id, held_at, video) values ($1, $2, now(), 'DVD 1')", [draw, S1]);
          expect((await lists())!.schemes[0]!.draws).toEqual([]);
          await client.query("insert into entry_draws (school_id, scheme_id, class_level_id, seat_group, kind, held_at, place) values ($1, $2, $3, 'general', 'lottery', now() - interval '2 days', 'the hall')", [S1, scheme, nursery]);
          expect((await lists())!.schemes[0]!.draws).toEqual([]);

          // Another school's page has none of this; an unknown address has no page; past closing, the scheme is gone.
          expect(JSON.stringify(await lists("s2"))).not.toMatch(/Gita|Nursery/);
          expect(await lists("no-such-school")).toBeNull();
          await setStep("closing", day(-1));
          expect((await lists())!.schemes).toEqual([]);
        });
      });

      it("an application's own page: only Rahat's server opens it, with the reference and the private code's hash; the codes are no one's to read; questions only for the entry Classes, in a window, three waiting at most; the office answers once", async () => {
        await inTx(async (as) => {
          const { createHash } = await import("node:crypto");
          const hash = (reference: string, code: string) => createHash("sha256").update(`${reference}:${code}`).digest("hex");
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 8, general_fill: "points", groups: [] }])).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }] },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "first_queries", starts_on: day(21), ends_on: day(25) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seen = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seen]);
          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);

          // An entry-level application (Gita) and an ordinary one (Aarav, Class III: the waiting list, as nothing is set).
          await asServer();
          const gita = (
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: nursery,
                first_name: "Gita",
                last_name: "Rao",
                gender: "girl",
                date_of_birth: "2023-01-10",
                entry: { group: "general", claims: [{ kind: "distance", locality_id: near }] },
              }),
            )
          ).reference;
          const aarav = (await submit(childApplication())).reference;
          const setCode = async (reference: string, code: string, replace = false, slug = "s1") => {
            await asServer();
            const r = one(await client.query<{ r: Record<string, unknown> | null }>("select public.set_admission_code($1, $2, $3, $4) as r", [slug, reference, hash(reference, code), replace])).r;
            await as(null);
            return r;
          };
          type View = { application: { reference: string; status: string; note: string | null }; entry: null | { claims: { kind: string; status: string; points: number; reason: string | null }[]; list: unknown; query_round: string | null; questions: { question: string; answer: string | null }[] } };
          const view = async (reference: string, code: string, slug = "s1") => {
            await asServer();
            const r = one(await client.query<{ v: View | null }>("select public.admission_status($1, $2, $3) as v", [slug, reference, hash(reference, code)])).v;
            await as(null);
            return r;
          };

          // Only Rahat's server runs the family's functions; the office answers, and nobody reads the codes.
          for (const who of ["anon", OFF] as const) {
            for (const fn of [
              "select public.set_admission_code('s1', 'ADM-0000-0000', repeat('a', 64), false)",
              "select public.admission_status('s1', 'ADM-0000-0000', repeat('a', 64))",
              "select public.ask_admission_question('s1', 'ADM-0000-0000', repeat('a', 64), 'q')",
            ]) {
              await client.query("savepoint role");
              if (who === "anon") await client.query("set local role anon");
              else await as(who);
              expect((await attempt(fn))?.message, `${who} ${fn}`).toMatch(/permission denied/i);
              await client.query("rollback to savepoint role");
            }
          }
          for (const uid of [OFF, ADM, P1]) {
            await as(uid);
            expect((await attempt("select * from admission_access"))?.message, uid).toMatch(/permission denied/i);
          }
          await client.query("savepoint role");
          await client.query("set local role service_role");
          expect((await attempt("select * from admission_access"))?.message).toMatch(/permission denied/i);
          await client.query("rollback to savepoint role");
          await as(null);

          // The code: once when the form is sent; anew on request, but not twice in ten minutes.
          expect(await setCode(gita, "AAAA2222")).toMatchObject({ set: true, child: "Gita Rao", class_name: "Nursery", family: { name: "Neha Sharma", email: "neha@example.test" } });
          expect(await setCode(gita, "BBBB3333")).toEqual({ set: false });
          expect(await setCode(gita, "CCCC4444", true)).toEqual({ set: false, wait: true });
          expect(await setCode("ADM-0000-0000", "AAAA2222", true)).toBeNull();
          expect(await setCode(gita, "AAAA2222", true, "s2")).toBeNull();
          expect((await rowOf<{ n: number }>("select count(*)::int as n from admission_access where code_hash = $1", [hash(gita, "AAAA2222")])).n).toBe(1);
          await setCode(aarav, "DDDD5555");

          // Opens with the reference and the right code only, and only at its own school.
          expect(await view(gita, "BBBB3333")).toBeNull();
          expect(await view(gita, "AAAA2222", "s2")).toBeNull();
          let v = (await view(gita, "AAAA2222"))!;
          expect(v.application).toMatchObject({ reference: gita, status: "submitted", note: null });
          expect(v.entry!.claims).toEqual([{ kind: "distance", status: "unchecked", reason: null, points: 0 }, { kind: "girl_child", status: "unchecked", reason: null, points: 0 }]);
          expect(v.entry!.list).toBeNull();
          expect(v.entry!.query_round).toBeNull();
          // An ordinary application: its status, and no points or questions.
          const plain = (await view(aarav, "DDDD5555"))!;
          expect(plain.application.status).toBe("waiting_list");
          expect(plain.entry).toBeNull();

          // A refused claim shows its reason, never the office's own note; an accepted one its points.
          await client.query(
            "update admission_application_claims set status = 'refused', reason = 'address_mismatch', note = 'Bill is in the uncle''s name', decided_at = now() where kind = 'distance' and application_id = (select id from admission_applications where reference = $1)",
            [gita],
          );
          await client.query(
            "update admission_application_claims set status = 'accepted', decided_at = now() where kind = 'girl_child' and application_id = (select id from admission_applications where reference = $1)",
            [gita],
          );
          v = (await view(gita, "AAAA2222"))!;
          expect(v.entry!.claims).toEqual([{ kind: "distance", status: "refused", reason: "address_mismatch", points: 0 }, { kind: "girl_child", status: "accepted", reason: null, points: 5 }]);
          expect(JSON.stringify(v)).not.toContain("uncle");

          // Questions: not before the window, not for an ordinary application, at most three waiting.
          const ask = (reference: string, code: string, q: string) =>
            client.query("savepoint ask").then(async () => {
              await asServer();
              const h = await hintFrom("select public.ask_admission_question('s1', $1, $2, $3)", [reference, hash(reference, code), q]);
              await client.query("rollback to savepoint ask");
              await asServer();
              const ok = h === "no error" ? one(await client.query<{ id: string }>("select public.ask_admission_question('s1', $1, $2, $3) as id", [reference, hash(reference, code), q])).id : null;
              await as(null);
              return { hint: h, id: ok };
            });
          expect((await ask(gita, "AAAA2222", "Why?")).hint).toBe("admission_questions_closed");
          await client.query("update entry_scheme_steps set starts_on = $2, ends_on = $3 where scheme_id = $1 and step = 'first_queries'", [scheme, day(0), day(3)]);
          expect((await ask(gita, "BBBB3333", "Why?")).hint).toBe("admission_status_unknown");
          expect((await ask(aarav, "DDDD5555", "Why?")).hint).toBe("admission_questions_entry_only");
          expect((await ask(gita, "AAAA2222", "   ")).hint).toBe("admission_question_invalid");
          const first = await ask(gita, "AAAA2222", "  Why is our distance refused?  ");
          expect(first.hint).toBe("no error");
          await ask(gita, "AAAA2222", "Second question");
          await ask(gita, "AAAA2222", "Third question");
          expect((await ask(gita, "AAAA2222", "Fourth question")).hint).toBe("admission_questions_too_many");
          v = (await view(gita, "AAAA2222"))!;
          expect(v.entry!.query_round).toBe("first");
          expect(v.entry!.questions.map((q) => q.question)).toEqual(["Why is our distance refused?", "Second question", "Third question"]);

          // The register: read by the admin and whoever admits children, not a teacher or another school; written only through the functions.
          for (const [uid, n] of [[OFF, 3], [ADM, 3], [TPRI, 0], [P2, 0], [GPAR, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from admission_questions where school_id = $1", [S1])).rowCount, uid).toBe(n);
          }
          await as(OFF);
          expect((await attempt("update admission_questions set answer = 'x' where school_id = $1", [S1]))?.message).toMatch(/permission denied/i);
          expect((await attempt("insert into admission_questions (school_id, application_id, round, question) select school_id, application_id, round, 'x' from admission_questions limit 1"))?.message).toMatch(/permission denied/i);

          // The office answers, once; not the admin, a teacher or another school.
          for (const uid of [ADM, TPRI, P2]) {
            await as(uid);
            expect(await hintFrom("select public.answer_admission_question($1, 'An answer')", [first.id]), uid).toBe("admission_questions_not_allowed");
          }
          await as(OFF);
          expect(await hintFrom("select public.answer_admission_question($1, '   ')", [first.id])).toBe("admission_answer_invalid");
          await client.query("select public.answer_admission_question($1, $2)", [first.id, "  The bill is not in a parent's name.  "]);
          expect(await hintFrom("select public.answer_admission_question($1, 'Again')", [first.id])).toBe("admission_question_answered");
          // Whether the answer's email went: recorded by the office, for an answered question only.
          const second = (await rowOf<{ id: string }>("select id from admission_questions where question = 'Second question'")).id;
          expect(await hintFrom("select public.note_admission_answer_email($1, true)", [second])).toBe("admission_question_unanswered");
          await client.query("select public.note_admission_answer_email($1, false)", [first.id]);
          expect((await rowOf<{ answer_emailed: boolean }>("select answer_emailed from admission_questions where id = $1", [first.id])).answer_emailed).toBe(false);
          await as(ADM);
          expect(await hintFrom("select public.note_admission_answer_email($1, true)", [first.id])).toBe("admission_questions_not_allowed");
          await as(null);
          v = (await view(gita, "AAAA2222"))!;
          expect(v.entry!.questions[0]).toMatchObject({ question: "Why is our distance refused?", answer: "The bill is not in a parent's name." });
          expect(
            (await client.query("select action from events where entity_type = 'admission_question' and school_id = $1 order by id", [S1])).rows.map((r) => r.action),
          ).toEqual(["admission_question.asked", "admission_question.asked", "admission_question.asked", "admission_question.answered"]);

          // The first list shows once it is up, as on the public lists.
          await client.query("update admission_application_claims set status = 'accepted', reason = null, note = null, decided_at = now() where application_id = (select id from admission_applications where reference = $1)", [gita]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-3)]);
          await as(OFF);
          const list = one(await client.query<{ id: string }>("select public.build_entry_list($1, $2) as id", [scheme, nursery])).id;
          const built = (await rowOf<{ built_at: string }>("select built_at::text from entry_lists where id = $1", [list])).built_at;
          await client.query("select public.publish_entry_list($1, $2::timestamptz)", [list, built]);
          await as(null);
          expect((await view(gita, "AAAA2222"))!.entry!.list).toBeNull();
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'first_list'", [scheme, day(0)]);
          expect((await view(gita, "AAAA2222"))!.entry!.list).toEqual({ round: "first", seat_group: "general", outcome: "offered", place: 1, points: 75 });

          // A declined application shows the school's note, as its email did.
          await as(OFF);
          const aaravId = (await rowOf<{ id: string }>("select id from admission_applications where reference = $1", [aarav])).id;
          await client.query("select public.decide_admission_application($1, 'waiting_list', 'declined', 'No seats this session')", [aaravId]);
          await as(null);
          expect((await view(aarav, "DDDD5555"))!.application).toMatchObject({ status: "declined", note: "No seats this session" });
        });
      });

      it("admitting from the first list: an entry Class's child is admitted only with an open offer on a list that is up and the originals of the paper claims seen; an offer ends turned down, lapsed after its deadline, or with an original that didn't match (the claim refused, the child staying), twins together; only whoever admits children", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          // 7 seats, 2 to the Directorate, 5 general by points.
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 7, general_fill: "points", groups: [] }])).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "second_list", starts_on: day(30) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seenScheme = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seenScheme]);
          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const far = await insId("select id from entry_localities where scheme_id = $1 and name = 'Rohini'", [scheme]);
          await asServer();
          // Offered: Gita (75), twins Tara (75) and Tarun (70), Chen and Farah (70); waiting: Dev (50).
          for (const [first, gender, locality, n, dob] of [
            ["Gita", "girl", near, 1, "2023-01-10"],
            ["Tara", "girl", near, 2, "2023-02-02"],
            ["Tarun", "boy", near, 2, "2023-02-02"],
            ["Chen", "boy", near, 3, "2023-01-10"],
            ["Farah", "boy", near, 4, "2023-01-10"],
            ["Dev", "boy", far, 5, "2023-01-10"],
          ] as const) {
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: nursery,
                first_name: first,
                last_name: "Rao",
                gender,
                date_of_birth: dob,
                people: [{ relation: "mother", guardian_relation: null, full_name: `Mother ${n}`, phone: `98500000${n}0`, email: `rao${n}@example.test`, is_primary: true, for_sign_in: true }],
                entry: { group: "general", claims: [{ kind: "distance", locality_id: locality }] },
              }),
            );
          }
          await as(null);
          const id = new Map(
            (await client.query<{ id: string; first_name: string }>("select id, first_name from admission_applications where entry_scheme_id = $1", [scheme])).rows.map((r) => [r.first_name, r.id]),
          );
          const app = (first: string) => id.get(first)!;
          await client.query("update admission_application_claims set status = 'accepted', by_rahat = true, decided_at = now() where scheme_id = $1", [scheme]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-3)]);
          await as(OFF);
          await client.query("select public.confirm_entry_twins($1::uuid[])", [[app("Tara"), app("Tarun")]]);
          const list = one(await client.query<{ id: string }>("select public.build_entry_list($1, $2) as id", [scheme, nursery])).id;
          const built = (await rowOf<{ built_at: string }>("select built_at::text from entry_lists where id = $1", [list])).built_at;
          await client.query("select public.publish_entry_list($1, $2::timestamptz)", [list, built]);

          let number = 900;
          const accept = (first: string) =>
            hintFrom("select public.accept_admission_application($1, 'submitted', $2, '2023-01-10', $3, $4, $5, null, null, '[]') as r", [
              app(first),
              `${first} Rao`,
              `ADM-${(number += 1)}`,
              nursery,
              day(0),
            ]);
          const seen = (first: string, kinds: string[]) => client.query("select public.record_entry_originals($1, $2::text[]) as n", [app(first), kinds]);

          // Published before its day: not up, so no admitting and no originals yet.
          expect(await accept("Gita")).toBe("entry_admit_not_offered");
          expect(await hintFrom("select public.record_entry_originals($1, array['distance'])", [app("Gita")])).toBe("entry_offer_closed");

          // Its day: offered children only, once the originals of their paper claims are seen.
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'first_list'", [scheme, day(0)]);
          await as(OFF);
          expect(await accept("Dev")).toBe("entry_admit_not_offered");
          expect(await accept("Gita")).toBe("entry_admit_originals");
          expect(one(await seen("Gita", ["distance"])).n).toBe(1);
          expect(await accept("Gita")).toBe("entry_admit_originals"); // the birth certificate for the girl-child claim too
          expect(one(await seen("Gita", ["girl_child"])).n).toBe(1);
          expect(await accept("Gita")).toBe("no error");
          await as(null);
          expect((await rowOf<{ status: string }>("select status from admission_applications where id = $1", [app("Gita")])).status).toBe("accepted");
          // An admitted child's offer is closed.
          await as(OFF);
          expect(await hintFrom("select public.end_entry_offer($1, 'turned_down')", [app("Gita")])).toBe("entry_offer_closed");

          // Only whoever admits children ends an offer or sees originals; never directly.
          for (const uid of [ADM, TPRI, P2]) {
            await as(uid);
            expect(await hintFrom("select public.end_entry_offer($1, 'turned_down')", [app("Chen")]), uid).toBe("entry_offers_not_allowed");
            expect(await hintFrom("select public.record_entry_originals($1, array['distance'])", [app("Chen")]), uid).toBe("entry_offers_not_allowed");
          }
          await as(OFF);
          expect((await attempt("select * from public.entry_offer_state($1)", [app("Chen")]))?.message).toMatch(/permission denied/i);
          expect(await hintFrom("select public.end_entry_offer($1, 'nonsense')", [app("Chen")])).toBe("entry_offer_invalid");
          expect(await hintFrom("select public.end_entry_offer($1, 'original_mismatch')", [app("Chen")])).toBe("entry_offer_invalid");

          // Turned down: the application is withdrawn, with its history.
          await client.query("select public.end_entry_offer($1, 'turned_down', null, 'Going to another school')", [app("Chen")]);
          await as(null);
          expect(await rowOf("select status from admission_applications where id = $1", [app("Chen")])).toEqual({ status: "withdrawn" });
          expect(await rowOf("select to_status, note from admission_application_steps where application_id = $1 order by created_at desc limit 1", [app("Chen")])).toEqual({
            to_status: "withdrawn",
            note: "Going to another school",
          });

          // Lapsed: only after the family's last day (the day before the second list).
          await as(OFF);
          expect(await hintFrom("select public.end_entry_offer($1, 'lapsed')", [app("Farah")])).toBe("entry_offer_not_lapsed");
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'first_list'", [scheme, day(-3)]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'second_list'", [scheme, day(0)]);
          await as(OFF);
          await client.query("select public.end_entry_offer($1, 'lapsed')", [app("Farah")]);

          // An original that doesn't match: only a paper claim that earned points; the twins lose the offer together,
          // the claim is refused, and both stay (not withdrawn) for the next list.
          expect(await hintFrom("select public.end_entry_offer($1, 'original_mismatch', 'sibling')", [app("Tara")])).toBe("entry_offer_claim");
          const members = one(await client.query<{ m: string[] }>("select public.end_entry_offer($1, 'original_mismatch', 'distance', 'Bill in another name') as m", [app("Tara")])).m;
          expect([...members].sort()).toEqual([app("Tara"), app("Tarun")].sort());
          expect(await accept("Tarun")).toBe("entry_admit_not_offered");
          await as(null);
          expect(
            (await client.query("select a.first_name, a.status, e.reason, e.claim_kind from entry_offer_ends e join admission_applications a on a.id = e.application_id where e.list_id = $1 order by a.first_name", [list])).rows,
          ).toEqual([
            { first_name: "Chen", status: "withdrawn", reason: "turned_down", claim_kind: null },
            { first_name: "Farah", status: "withdrawn", reason: "lapsed", claim_kind: null },
            { first_name: "Tara", status: "submitted", reason: "original_mismatch", claim_kind: "distance" },
            { first_name: "Tarun", status: "submitted", reason: "original_mismatch", claim_kind: "distance" },
          ]);
          expect(await rowOf("select status, reason, note from admission_application_claims where application_id = $1 and kind = 'distance'", [app("Tara")])).toEqual({
            status: "refused",
            reason: "original_mismatch",
            note: "Bill in another name",
          });

          // The family's own page says how the offer ended.
          const { createHash } = await import("node:crypto");
          const ref = (await rowOf<{ reference: string }>("select reference from admission_applications where id = $1", [app("Tara")])).reference;
          const hash = createHash("sha256").update(`${ref}:AAAA2222`).digest("hex");
          await asServer();
          await client.query("select public.set_admission_code('s1', $1, $2, false)", [ref, hash]);
          const view = one(await client.query<{ v: { entry: { offer: Record<string, unknown> } } }>("select public.admission_status('s1', $1, $2) as v", [ref, hash])).v;
          await as(null);
          expect(view.entry.offer).toMatchObject({ outcome: "offered", ended: "original_mismatch", claim_kind: "distance", open: false, deadline: day(-1) });
          expect(view.entry.offer).not.toHaveProperty("list_id");

          // Read by the admin and whoever admits children; written by nobody directly.
          for (const [uid, n] of [[OFF, 4], [ADM, 4], [TPRI, 0], [P2, 0], [GPAR, 0]] as const) {
            await as(uid);
            expect((await client.query("select 1 from entry_offer_ends where list_id = $1", [list])).rowCount, uid).toBe(n);
          }
          await as(OFF);
          expect((await attempt("delete from entry_offer_ends where list_id = $1", [list]))?.message).toMatch(/permission denied/i);
          expect((await attempt("update admission_application_claims set original_seen_at = now() where scheme_id = $1", [scheme]))?.message).toMatch(/permission denied/i);
          await as(null);
          expect(
            (await client.query("select action from events where school_id = $1 and action in ('entry_offer.ended', 'entry_originals.seen') order by id", [S1])).rows.map((r) => r.action),
          ).toEqual(["entry_originals.seen", "entry_originals.seen", "entry_offer.ended", "entry_offer.ended", "entry_offer.ended"]);
        });
      });

      it("second and later lists: on their days, each fills only the seats children did not keep, from the children still waiting by the points as they stand (a corrected child first in line), once every earlier offer is settled; none after the last or after closing", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          // 7 seats, 2 to the Directorate, 5 general by points.
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 7, general_fill: "points", groups: [] }])).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "second_list", starts_on: day(30) },
            { step: "later_list", starts_on: day(40) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seenScheme = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seenScheme]);
          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          const far = await insId("select id from entry_localities where scheme_id = $1 and name = 'Rohini'", [scheme]);
          await asServer();
          // Offered on the first list: Asha and Bela (75), Chetan and Dinesh (70), Ekta (55).
          // Waiting: Firoz (50), Gauri (5: her distance not proved yet), Harsh (0).
          for (const [first, gender, locality, n] of [
            ["Asha", "girl", near, 1],
            ["Bela", "girl", near, 2],
            ["Chetan", "boy", near, 3],
            ["Dinesh", "boy", near, 4],
            ["Ekta", "girl", far, 5],
            ["Firoz", "boy", far, 6],
            ["Gauri", "girl", near, 7],
            ["Harsh", "boy", far, 8],
          ] as const) {
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: nursery,
                first_name: first,
                last_name: "Lal",
                gender,
                date_of_birth: "2023-01-10",
                people: [{ relation: "mother", guardian_relation: null, full_name: `Mother ${n}`, phone: `98600000${n}0`, email: `lal${n}@example.test`, is_primary: true, for_sign_in: true }],
                entry: { group: "general", claims: [{ kind: "distance", locality_id: locality }] },
              }),
            );
          }
          await as(null);
          const id = new Map(
            (await client.query<{ id: string; first_name: string }>("select id, first_name from admission_applications where entry_scheme_id = $1", [scheme])).rows.map((r) => [r.first_name, r.id]),
          );
          const app = (first: string) => id.get(first)!;
          await client.query("update admission_application_claims set status = 'accepted', by_rahat = true, decided_at = now() where scheme_id = $1", [scheme]);
          await client.query(
            "update admission_application_claims set status = 'refused', reason = 'no_proof' where kind = 'distance' and application_id = any($1::uuid[])",
            [[app("Gauri"), app("Harsh")]],
          );
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-12)]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'first_list'", [scheme, day(-10)]);

          await as(OFF);
          const build = async () => one(await client.query<{ id: string }>("select public.build_entry_list($1, $2) as id", [scheme, nursery])).id;
          const builtAt = async (list: string) => (await rowOf<{ built_at: string }>("select built_at::text from entry_lists where id = $1", [list])).built_at;
          const publish = async (list: string, seen?: string) => hintFrom("select public.publish_entry_list($1, $2::timestamptz)", [list, seen ?? (await builtAt(list))]);
          const places = async (list: string) =>
            (
              await client.query(
                "select a.first_name, e.outcome, e.place, e.points from entry_list_entries e join admission_applications a on a.id = e.application_id where e.list_id = $1 order by e.outcome = 'waiting', e.place, a.first_name",
                [list],
              )
            ).rows;
          let number = 950;
          const accept = (first: string) =>
            hintFrom("select public.accept_admission_application($1, 'submitted', $2, '2023-01-10', $3, $4, $5, null, null, '[]') as r", [
              app(first),
              `${first} Lal`,
              `ADM-${(number += 1)}`,
              nursery,
              day(0),
            ]);
          const seen = (first: string, kinds: string[]) => client.query("select public.record_entry_originals($1, $2::text[])", [app(first), kinds]);
          const end = (first: string, reason: string, claim: string | null = null) => hintFrom("select public.end_entry_offer($1, $2, $3)", [app(first), reason, claim]);

          const first = await build();
          expect(await publish(first)).toBe("no error");
          expect(await places(first)).toEqual([
            { first_name: "Asha", outcome: "offered", place: 1, points: 75 },
            { first_name: "Bela", outcome: "offered", place: 2, points: 75 },
            { first_name: "Chetan", outcome: "offered", place: 3, points: 70 },
            { first_name: "Dinesh", outcome: "offered", place: 4, points: 70 },
            { first_name: "Ekta", outcome: "offered", place: 5, points: 55 },
            { first_name: "Firoz", outcome: "waiting", place: 1, points: 50 },
            { first_name: "Gauri", outcome: "waiting", place: 2, points: 5 },
            { first_name: "Harsh", outcome: "waiting", place: 3, points: 0 },
          ]);

          // On the first list: Asha admitted, Bela turned it down, Ekta's original didn't match; Chetan and Dinesh still open.
          await seen("Asha", ["distance", "girl_child"]);
          expect(await accept("Asha")).toBe("no error");
          expect(await end("Bela", "turned_down")).toBe("no error");
          expect(await end("Ekta", "original_mismatch", "distance")).toBe("no error");
          // A question finds Gauri's distance proved after all: it counts from the next list (the owner, 8 October 2026).
          await as(null);
          await client.query("update admission_application_claims set status = 'accepted', reason = null where application_id = $1 and kind = 'distance'", [app("Gauri")]);

          // No list after the scheme's closing day.
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'closing'", [scheme, day(-1)]);
          await as(OFF);
          expect(await hintFrom("select public.build_entry_list($1, $2)", [scheme, nursery])).toBe("entry_lists_closed");
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'closing'", [scheme, day(60)]);

          // The next list is the second. Asha, Chetan and Dinesh keep their seats: 2 left. Gauri, put right, is first in line;
          // nobody offered loses a seat. Ekta waits by her corrected points.
          await as(OFF);
          const second = await build();
          expect(second).not.toBe(first);
          expect(await rowOf("select round, status from entry_lists where id = $1", [second])).toEqual({ round: "second", status: "draft" });
          expect(await places(second)).toEqual([
            { first_name: "Gauri", outcome: "offered", place: 1, points: 75 },
            { first_name: "Firoz", outcome: "offered", place: 2, points: 50 },
            { first_name: "Ekta", outcome: "waiting", place: 1, points: 5 },
            { first_name: "Harsh", outcome: "waiting", place: 2, points: 0 },
          ]);
          // The first list stays as it went up.
          expect((await places(first)).length).toBe(8);
          // A draw may still be scheduled for the next list (this one needs none).
          expect(await hintFrom("select public.schedule_entry_draws($1, $2, now() + interval '3 days', 'The hall')", [scheme, nursery])).toBe("entry_draw_none");

          // Not published while an offer on the first list is open; Chetan's family has until the day before the second list.
          expect(await publish(second)).toBe("entry_list_offers_open");
          expect(await end("Chetan", "lapsed")).toBe("entry_offer_not_lapsed");
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'second_list'", [scheme, day(0)]);
          await as(OFF);
          // Dinesh's family came before the office marked the seat lapsed: still open, so admitted.
          await seen("Dinesh", ["distance"]);
          expect(await accept("Dinesh")).toBe("no error");
          expect(await end("Chetan", "lapsed")).toBe("no error");
          // Chetan's seat came free since the draft: built again, it offers Ekta the third seat.
          expect(await publish(second)).toBe("entry_list_stale");
          expect(await build()).toBe(second);
          expect(await places(second)).toEqual([
            { first_name: "Gauri", outcome: "offered", place: 1, points: 75 },
            { first_name: "Firoz", outcome: "offered", place: 2, points: 50 },
            { first_name: "Ekta", outcome: "offered", place: 3, points: 5 },
            { first_name: "Harsh", outcome: "waiting", place: 1, points: 0 },
          ]);
          expect(await publish(second)).toBe("no error");

          // Up on its day: Gauri's offer is open until the day before the later list.
          expect(await accept("Harsh")).toBe("entry_admit_not_offered");
          await as(null);
          expect(one(await client.query("select public.entry_offer_state($1) as s", [app("Gauri")])).s).toMatchObject({
            round: "second",
            up: true,
            outcome: "offered",
            deadline: day(39),
            open: true,
          });
          // Everyone sees the second list from its day; the family's own page shows the latest list.
          const { createHash } = await import("node:crypto");
          const ref = (await rowOf<{ reference: string }>("select reference from admission_applications where id = $1", [app("Harsh")])).reference;
          const hash = createHash("sha256").update(`${ref}:BBBB3333`).digest("hex");
          await asServer();
          const lists = one(await client.query<{ v: { schemes: { second_list_on: string; classes: { later: { round: string; children: unknown[] }[] }[] }[] } }>("select public.entry_public_lists('s1') as v")).v;
          const ours = lists.schemes.find((s) => s.second_list_on === day(0))!;
          expect(ours.classes[0]!.later.map((l) => [l.round, l.children.length])).toEqual([["second", 4]]);
          await client.query("select public.set_admission_code('s1', $1, $2, false)", [ref, hash]);
          const view = one(await client.query<{ v: { entry: { list: Record<string, unknown>; offer: Record<string, unknown> } } }>("select public.admission_status('s1', $1, $2) as v", [ref, hash])).v;
          expect(view.entry.list).toMatchObject({ round: "second", outcome: "waiting", place: 1 });
          expect(view.entry.offer).toMatchObject({ round: "second", outcome: "waiting", open: false });

          // The later list: the second list's offers settled first.
          await as(null);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'second_list'", [scheme, day(-5)]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'later_list'", [scheme, day(0)]);
          await as(OFF);
          await seen("Gauri", ["distance", "girl_child"]);
          expect(await accept("Gauri")).toBe("no error");
          expect(await end("Firoz", "turned_down")).toBe("no error");
          expect(await end("Ekta", "lapsed")).toBe("no error");
          const later = await build();
          expect(await rowOf("select round from entry_lists where id = $1", [later])).toEqual({ round: "later" });
          // Asha, Dinesh and Gauri keep 3 of the 5 seats: Harsh, the only child still waiting, is offered one.
          expect(await places(later)).toEqual([{ first_name: "Harsh", outcome: "offered", place: 1, points: 0 }]);
          expect(await publish(later)).toBe("no error");
          await as(null);
          // The last list: the family has until the closing day.
          expect(one(await client.query("select public.entry_offer_state($1) as s", [app("Harsh")])).s).toMatchObject({ round: "later", deadline: day(60), open: true });

          // Every dated list is published: nothing more to build or draw.
          await as(OFF);
          expect(await hintFrom("select public.build_entry_list($1, $2)", [scheme, nursery])).toBe("entry_list_none_left");
          expect(await hintFrom("select public.schedule_entry_draws($1, $2, now() + interval '3 days', 'The hall')", [scheme, nursery])).toBe("entry_list_published");

          // Only whoever admits children builds the lists; the rounds' helpers are Rahat's own.
          for (const uid of [ADM, TPRI, P2]) {
            await as(uid);
            expect(await hintFrom("select public.build_entry_list($1, $2)", [scheme, nursery]), uid).toBe("entry_lists_not_allowed");
          }
          await as(OFF);
          expect((await attempt("select public.entry_list_next_round($1, $2)", [scheme, nursery]))?.message).toMatch(/permission denied/i);
          expect((await attempt("select public.entry_list_round_day($1, 'second')", [scheme]))?.message).toMatch(/permission denied/i);
          await as(null);
          expect(
            (await client.query("select payload->>'round' as round from events where school_id = $1 and action = 'entry_list.published' order by id", [S1])).rows.map((r) => r.round),
          ).toEqual(["first", "second", "later"]);
        });
      });

      it("a draw held on screen: scheduled on screen, drawn from its day with the parents' number of six to twelve digits, in the order of SHA-256 of \"<number>:<reference>\" (twins by the smaller reference, one place), saved at once with its number; drawn again only with a reason; never recorded from slips; only whoever admits children", async () => {
        await inTx(async (as) => {
          const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
          await as(null);
          const nursery = await insId(
            "insert into class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Nursery', 'N', 0, -2) returning id",
            [S1],
          );
          await as(OFF);
          const save = (part: string, value: unknown) =>
            client.query("select public.save_entry_scheme($1, $2, $3, $4::jsonb) as id", [S1, fx.next, part, JSON.stringify(value)]);
          // 7 seats, 2 to the Directorate, 5 general by points.
          const scheme = one(await save("classes", [{ class_level_id: nursery, seats: 7, general_fill: "points", groups: [] }])).id as string;
          await save("criteria", [
            { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
            { kind: "girl_child", points: 5 },
          ]);
          await save("steps", [
            { step: "forms_open", starts_on: day(-1) },
            { step: "forms_close", starts_on: day(10) },
            { step: "first_list", starts_on: day(20) },
            { step: "closing", starts_on: day(60) },
          ]);
          const seenScheme = (await rowOf<{ updated_at: string }>("select updated_at::text from entry_schemes where id = $1", [scheme])).updated_at;
          await client.query("select public.publish_entry_scheme($1, $2::timestamptz)", [scheme, seenScheme]);
          await as(null);
          const near = await insId("select id from entry_localities where scheme_id = $1 and name = 'Pitampura'", [scheme]);
          await asServer();
          // Asha, Bela and Charu (75) take 3 seats; Jai, Kiran and the twins Tara and Tarun tie at 70 for the last 2.
          for (const [first, gender, n, dob] of [
            ["Asha", "girl", 1, "2023-01-10"],
            ["Bela", "girl", 2, "2023-01-10"],
            ["Charu", "girl", 3, "2023-01-10"],
            ["Jai", "boy", 4, "2023-01-10"],
            ["Kiran", "boy", 5, "2023-01-10"],
            ["Tara", "boy", 6, "2023-02-02"],
            ["Tarun", "boy", 6, "2023-02-02"],
          ] as const) {
            await submit(
              childApplication({
                session_id: fx.next,
                class_level_id: nursery,
                first_name: first,
                last_name: "Das",
                gender,
                date_of_birth: dob,
                people: [{ relation: "mother", guardian_relation: null, full_name: `Mother ${n}`, phone: `98700000${n}0`, email: `das${n}@example.test`, is_primary: true, for_sign_in: true }],
                entry: { group: "general", claims: [{ kind: "distance", locality_id: near }] },
              }),
            );
          }
          await as(null);
          const rows = (await client.query<{ id: string; first_name: string; reference: string }>("select id, first_name, reference from admission_applications where entry_scheme_id = $1", [scheme])).rows;
          const app = (first: string) => rows.find((r) => r.first_name === first)!.id;
          const ref = (first: string) => rows.find((r) => r.first_name === first)!.reference;
          await client.query("update admission_application_claims set status = 'accepted', by_rahat = true, decided_at = now() where scheme_id = $1", [scheme]);
          await client.query("update entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, day(-3)]);
          await as(OFF);
          await client.query("select public.confirm_entry_twins($1::uuid[])", [[app("Tara"), app("Tarun")]]);
          await client.query("select public.build_entry_list($1, $2)", [scheme, nursery]);

          // Scheduled on screen, through the new five-argument scheduling; the four-argument one stays for slips.
          const later = new Date(Date.now() + 3 * 86_400_000).toISOString();
          expect(await hintFrom("select public.schedule_entry_draws($1, $2, $3::timestamptz, 'The hall', 'by magic')", [scheme, nursery, later])).toBe("entry_draw_method");
          for (const uid of [ADM, TPRI, P2]) {
            await as(uid);
            expect(await hintFrom("select public.schedule_entry_draws($1, $2, $3::timestamptz, 'The hall', 'on_screen')", [scheme, nursery, later]), uid).toBe("entry_draws_not_allowed");
          }
          await as(OFF);
          const draw = one(await client.query<{ ids: string[] }>("select public.schedule_entry_draws($1, $2, $3::timestamptz, 'The hall', 'on_screen') as ids", [scheme, nursery, later])).ids[0]!;
          expect(await rowOf("select method, kind, points from entry_draws where id = $1", [draw])).toEqual({ method: "on_screen", kind: "tie", points: 70 });
          // Never typed in from slips.
          expect(await hintFrom("select public.record_entry_draw($1, $2::uuid[], now(), 'DVD 1')", [draw, [app("Jai"), app("Kiran"), app("Tara")]])).toBe("entry_draw_method");

          const screen = (number: string, video = "DVD 1", present: string | null = null, reason: string | null = null) =>
            hintFrom("select public.draw_entry_on_screen($1, $2, $3, $4, $5)", [draw, number, video, present, reason]);
          // From its day only.
          expect(await screen("470291")).toBe("entry_draw_early");
          await as(null);
          await client.query("update entry_draws set held_at = now() where id = $1", [draw]);
          for (const uid of [ADM, TPRI, P2]) {
            await as(uid);
            expect(await screen("470291"), uid).toBe("entry_draws_not_allowed");
          }
          await as(OFF);
          expect(await screen("12345")).toBe("entry_draw_number");
          expect(await screen("1234567890123")).toBe("entry_draw_number");
          expect(await screen("47029a")).toBe("entry_draw_number");
          expect(await screen("470291", "  ")).toBe("entry_draw_video");
          expect(await screen("470291", "DVD 1", null, "a reason with nothing to redo")).toBe("entry_draw_reason");

          // The order anyone can repeat: each slip by its reference (twins by the smaller), SHA-256 of "<number>:<reference>", smallest first.
          const { createHash } = await import("node:crypto");
          const twinsKey = [ref("Tara"), ref("Tarun")].sort()[0]!;
          const expected = (number: string) =>
            [
              { slip: "Jai", key: ref("Jai") },
              { slip: "Kiran", key: ref("Kiran") },
              { slip: "twins", key: twinsKey },
            ]
              .map((s) => ({ ...s, digest: createHash("sha256").update(`${number}:${s.key}`).digest("hex") }))
              .sort((a, b) => (a.digest < b.digest ? -1 : a.digest > b.digest ? 1 : a.key < b.key ? -1 : 1))
              .map((s) => s.slip);
          const orderOf = async (result: string) => {
            const slips = (
              await client.query<{ first_name: string; position: number }>(
                "select a.first_name, s.position from entry_draw_slips s join admission_applications a on a.id = s.application_id where s.result_id = $1 order by s.position, a.first_name",
                [result],
              )
            ).rows;
            return [...new Set(slips.map((s) => s.position))].map((p) => {
              const at = slips.filter((s) => s.position === p).map((s) => s.first_name);
              return at.length > 1 ? "twins" : at[0]!;
            });
          };
          const first = one(await client.query<{ id: string }>("select public.draw_entry_on_screen($1, '470291', ' DVD 1 ', 'Mrs Das, Mr Roy') as id", [draw])).id;
          expect(await orderOf(first)).toEqual(expected("470291"));
          expect(await rowOf("select seed, video, present, reason from entry_draw_results where id = $1", [first])).toEqual({
            seed: "470291",
            video: "DVD 1",
            present: "Mrs Das, Mr Roy",
            reason: null,
          });
          // The twins share one place.
          expect(
            one(await client.query<{ n: number }>("select count(distinct position)::int as n from entry_draw_slips where result_id = $1 and application_id = any($2::uuid[])", [first, [app("Tara"), app("Tarun")]])).n,
          ).toBe(1);
          // The draft list follows the order drawn: the slips take the two seats left in that order. A single child takes
          // one seat; the twins take two, or the last one plus one over when only one is left (docs/admissions.md, step 16,
          // "Filling a group"). The drawn order depends on the references, which differ each run, so the expectation walks it.
          const offeredExpected = (number: string) => {
            let seats = 2;
            const out: string[] = [];
            for (const slip of expected(number)) {
              if (seats <= 0) break;
              out.push(slip);
              seats -= slip === "twins" ? 2 : 1;
            }
            return out.sort();
          };
          const offered = (await client.query<{ first_name: string }>(
            "select a.first_name from entry_list_entries e join entry_lists l on l.id = e.list_id join admission_applications a on a.id = e.application_id where l.scheme_id = $1 and l.status = 'draft' and e.outcome = 'offered' and a.first_name in ('Jai', 'Kiran', 'Tara', 'Tarun')",
            [scheme],
          )).rows.map((r) => (r.first_name === "Tara" || r.first_name === "Tarun" ? "twins" : r.first_name));
          expect([...new Set(offered)].sort()).toEqual(offeredExpected("470291"));

          // Drawn again only with a reason; both stay, the newer counts.
          expect(await screen("903417")).toBe("entry_draw_reason");
          const second = one(await client.query<{ id: string }>("select public.draw_entry_on_screen($1, '903417', 'DVD 1', null, 'The number was misread') as id", [draw])).id;
          expect(await orderOf(second)).toEqual(expected("903417"));
          expect(one(await client.query<{ n: number }>("select count(*)::int as n from entry_draw_results where draw_id = $1", [draw])).n).toBe(2);

          // Everyone can check it on the school's public page: both results, newest first, with their numbers and slips.
          await asServer();
          const lists = one(
            await client.query<{ v: { schemes: { held: { kind: string; results: { seed: string; reason: string | null; order: { position: number; children: { reference: string }[] }[] }[] }[] }[] } }>(
              "select public.entry_public_lists('s1') as v",
            ),
          ).v;
          const held = lists.schemes.flatMap((s) => s.held);
          expect(held).toHaveLength(1);
          expect(held[0]!.results.map((r) => [r.seed, r.reason])).toEqual([
            ["903417", "The number was misread"],
            ["470291", null],
          ]);
          expect(held[0]!.results[0]!.order.map((o) => o.children.length)).toEqual(expected("903417").map((s) => (s === "twins" ? 2 : 1)));

          // Written by nobody directly.
          await as(OFF);
          expect((await attempt("update entry_draw_results set seed = '111111' where id = $1", [second]))?.message).toMatch(/permission denied/i);
          await as(null);
          expect(
            (await client.query("select payload->>'on_screen' as s from events where school_id = $1 and action = 'entry_draw.recorded' order by id", [S1])).rows.map((r) => r.s),
          ).toEqual(["true", "true"]);
        });
      });

      // Step 11 (20261006160000): the welcome guide, for a parent.
      it("parent_welcome_guides: a parent reads the guide of their own confirmed children only, with the Class teacher today and the newest book list of the child's Class", async () => {
        await inTx(async (as) => {
          type Guide = {
            student_id: string;
            school_id: string;
            school_name: string;
            class_label: string | null;
            class_name: string | null;
            class_teacher: string | null;
            timings: string | null;
            uniform: string | null;
            guide_updated_at: string | null;
            book_list: { n: number; path: string; type: string }[] | null;
          };
          const guides = async (uid: string) => {
            await as(uid);
            const rows = (await client.query<Guide>("select * from public.parent_welcome_guides()")).rows;
            return [...rows].sort((a, b) => a.student_id.localeCompare(b.student_id));
          };
          await as(null);
          await client.query("insert into school_welcome_guides (school_id, timings, uniform) values ($1, '7:45 am to 2 pm.', 'Shah Uniforms.')", [S1]);
          const lastYear = "c0000000-0000-4000-8000-000000000001";
          const thisYear = "c0000000-0000-4000-8000-000000000002";
          const classVII = "c0000000-0000-4000-8000-000000000003";
          const path = (klass: string, list: string, n: number) => `${S1}/book-lists/${klass}/${list}-${n}.pdf`;
          const page = (klass: string, list: string, n: number, at: string) =>
            client.query(
              "insert into class_book_lists (school_id, class_level_id, list_id, n, storage_path, content_type, size_bytes, uploaded_at) values ($1, $2, $3, $4, $5, 'application/pdf', 100, $6)",
              [S1, klass, list, n, path(klass, list, n), at],
            );
          await page(s.lvl3, lastYear, 1, "2025-04-01T04:00:00Z");
          await page(s.lvl3, thisYear, 1, "2026-04-01T04:00:00Z");
          await page(s.lvl3, thisYear, 2, "2026-04-01T04:00:00Z");
          await page(s.lvl7, classVII, 1, "2026-05-01T04:00:00Z");
          // TPRI is 3-A's Class teacher from the session's first day.
          await client.query("delete from responsibility_assignments where code = 'class_teacher' and section_id = $1", [s.secPriA]);
          const tpri = await insId("select id from staff where user_id = $1", [TPRI]);
          const ct = await insId(
            "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'class_teacher', $3, '2026-04-01') returning id",
            [S1, tpri, s.secPriA],
          );
          const tpriName = (await rowOf<{ full_name: string }>("select full_name from staff where id = $1", [tpri])).full_name;
          const newest = [
            { n: 1, path: path(s.lvl3, thisYear, 1), type: "application/pdf" },
            { n: 2, path: path(s.lvl3, thisYear, 2), type: "application/pdf" },
          ];

          // The parent of 3-A: the guide, the Class teacher, this year's list only.
          const gpar = await guides(GPAR);
          expect(gpar).toHaveLength(1);
          expect(gpar[0]).toMatchObject({
            student_id: s.stuPriA,
            school_id: S1,
            school_name: "School One",
            class_label: "3-A",
            class_name: "Class III",
            class_teacher: tpriName,
            timings: "7:45 am to 2 pm.",
            uniform: "Shah Uniforms.",
          });
          expect(gpar[0]!.book_list).toEqual(newest);

          // Two schools: 3-B has no Class teacher and the same Class's list; School Two has no guide and no list.
          const gpar2 = await guides(GPAR2);
          expect(gpar2.map((g) => [g.student_id, g.class_label, g.class_teacher, g.guide_updated_at === null, g.book_list === null])).toEqual(
            [
              [s.stuPriB, "3-B", null, false, false],
              [s.stuS2, "3-A", null, true, true],
            ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
          );
          expect(gpar2.find((g) => g.student_id === s.stuPriB)!.book_list).toEqual(newest);

          // Nothing before a yes, and nothing for anyone who guards nobody: staff, the admin, another school.
          for (const uid of [GPAR3, P1, TPRI, OFF, CNS, ADM, PAR, P2]) {
            expect(await guides(uid), uid).toEqual([]);
          }

          // A responsibility that has ended names nobody.
          await as(null);
          await client.query("update responsibility_assignments set valid_to = '2026-05-31' where id = $1", [ct]);
          expect((await guides(GPAR))[0]!.class_teacher).toBeNull();

          // A child with no place this session still gets the book list of the Class they were admitted to.
          await as(null);
          await client.query("update enrollments set valid_to = '2026-09-30', status = 'section_changed' where student_id = $1 and valid_to is null", [s.stuPriA]);
          await client.query("update student_admissions set class_level_id = $2 where student_id = $1", [s.stuPriA, s.lvl7]);
          const unplaced = (await guides(GPAR))[0]!;
          expect([unplaced.class_label, unplaced.class_name, unplaced.class_teacher]).toEqual([null, "Class VII", null]);
          expect(unplaced.book_list).toEqual([{ n: 1, path: path(s.lvl7, classVII, 1), type: "application/pdf" }]);

          // A no takes it all away again.
          await as(null);
          await client.query("update student_guardians set denied_at = now(), denied_by = $1 where student_id = $2", [GPAR, s.stuPriA]);
          expect(await guides(GPAR)).toEqual([]);
        });
      });

      // The memory plan, Q2 (20261101160000): what changed in a child's class, for the parent.
      it("parent_child_changes: a confirmed parent hears that their child moved Section, with its Class teacher, and of a new Class teacher; nobody else hears anything", async () => {
        await inTx(async (as) => {
          const READ = "select kind, on_day::text, section_label, from_label, class_teacher from parent_child_changes($1) order by kind";
          const today = (await rowOf<{ d: string }>("select ((now() at time zone 'Asia/Kolkata')::date)::text as d")).d;
          const before = async (days: number) => (await rowOf<{ d: string }>("select ($1::date - $2::int)::text as d", [today, days])).d;
          const staffOf = (uid: string) => insId("select id from staff where user_id = $1 and school_id = $2", [uid, S1]);
          const nameOf = async (id: string) => (await rowOf<{ n: string }>("select full_name as n from staff where id = $1", [id])).n;

          // TPRI is 3-B's Class teacher since the session's first day: old news, and nothing has moved.
          await as(null);
          await client.query("delete from responsibility_assignments where code = 'class_teacher' and section_id in ($1, $2)", [s.secPriA, s.secPriB]);
          const tpri = await staffOf(TPRI);
          const tsec = await staffOf(TSEC);
          const [tpriName, tsecName] = [await nameOf(tpri), await nameOf(tsec)];
          const ct = await insId(
            "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'class_teacher', $3, '2026-04-01') returning id",
            [S1, tpri, s.secPriB],
          );
          await as(GPAR);
          expect((await client.query(READ, [s.stuPriA])).rows).toEqual([]);

          // stuPriA moves from 3-A to 3-B two days ago: one move, naming 3-B's Class teacher, and no
          // "new Class teacher" for a responsibility older than the child's place there.
          const movedOn = await before(2);
          await asPlacer(as);
          await rowOf("select public.move_student($1, $2, $3, '4') as id", [s.enrPriA, s.secPriB, movedOn]);
          await as(GPAR);
          expect((await client.query(READ, [s.stuPriA])).rows).toEqual([
            { kind: "moved", on_day: movedOn, section_label: "3-B", from_label: "3-A", class_teacher: tpriName },
          ]);

          // 3-B's Class teacher changes today: the family hears of the new one, and the move now names them.
          await as(null);
          await client.query("update responsibility_assignments set valid_to = $2 where id = $1", [ct, await before(1)]);
          await client.query(
            "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'class_teacher', $3, $4)",
            [S1, tsec, s.secPriB, today],
          );
          await as(GPAR);
          expect((await client.query(READ, [s.stuPriA])).rows).toEqual([
            { kind: "class_teacher", on_day: today, section_label: "3-B", from_label: null, class_teacher: tsecName },
            { kind: "moved", on_day: movedOn, section_label: "3-B", from_label: "3-A", class_teacher: tsecName },
          ]);
          const arrived = (await client.query<{ late: boolean }>("select arrived_at >= (on_day::timestamp at time zone 'Asia/Kolkata') as late from parent_child_changes($1)", [s.stuPriA])).rows;
          expect(arrived.every((r) => r.late)).toBe(true);

          // 3-B's other family hears of the new Class teacher for their own child; nobody else hears of stuPriA's.
          await as(GPAR2);
          expect((await client.query(READ, [s.stuPriB])).rows.map((r) => r.kind)).toEqual(["class_teacher"]);
          for (const uid of [GPAR2, GPAR3, TPRI, TSEC, ADM, OFF, P2]) {
            await as(uid);
            expect((await client.query(READ, [s.stuPriA])).rowCount, uid).toBe(0);
          }

          // A no takes it away again.
          await as(null);
          await client.query("update student_guardians set denied_at = now(), denied_by = $1 where student_id = $2", [GPAR, s.stuPriA]);
          await as(GPAR);
          expect((await client.query(READ, [s.stuPriA])).rowCount).toBe(0);
        });
      });

      it("parent_child_changes is for signed-in people only", async () => {
        const can = async (role: string) =>
          one(await client.query<{ ok: boolean }>("select has_function_privilege($1, 'public.parent_child_changes(uuid)', 'execute') as ok", [role])).ok;
        expect(await can("authenticated")).toBe(true);
        expect(await can("anon")).toBe(false);
      });

      it("decisions on an application: only a holder of admit children moves it, one step at a time, from where it was read; every step kept; a test result for IX and XI only", async () => {
        await inTx(async (as) => {
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await asServer();
          const sent = await submit(childApplication());
          await as(null);
          const appId = (await rowOf<{ id: string }>("select id from admission_applications where reference = $1", [sent.reference])).id;
          const decide = "select public.decide_admission_application($1, $2, $3, $4) as s";
          // The admin sees applications but doesn't decide; nor does a teacher, or another school.
          for (const uid of [ADM, TPRI, CUSTK, P2]) {
            await as(uid);
            expect(await hintFrom(decide, [appId, "submitted", "under_review", null]), uid).toBe("application_decide_not_allowed");
          }
          await as(OFF);
          expect(one(await client.query<{ s: string }>(decide, [appId, "submitted", "under_review", null])).s).toBe("under_review");
          // Read before that change: refused, so two people can't decide at once.
          expect(await hintFrom(decide, [appId, "submitted", "waiting_list", null])).toBe("application_moved");
          // Only along the steps: a seat is offered from the waiting list, not from review.
          expect(await hintFrom(decide, [appId, "under_review", "offered", null])).toBe("application_step_invalid");
          expect(await hintFrom(decide, [appId, "under_review", "accepted", null])).toBe("application_step_invalid");
          await client.query(decide, [appId, "under_review", "declined", "  The Class is full for this year.  "]);
          await client.query(decide, [appId, "declined", "under_review", null]);
          expect(await hintFrom(decide, [S1, "submitted", "under_review", null])).toBe("application_unknown");
          // Every step kept, with who decided and the note.
          const officeStaff = await staffIdOf(OFF);
          const steps = await client.query<{ from_status: string; to_status: string; note: string | null; by_staff_id: string }>(
            "select from_status, to_status, note, by_staff_id from admission_application_steps where application_id = $1 and action = 'status' order by created_at, id",
            [appId],
          );
          expect(steps.rows.map((r) => `${r.from_status}>${r.to_status}`).sort()).toEqual(
            ["declined>under_review", "submitted>under_review", "under_review>declined"].sort(),
          );
          expect(steps.rows.find((r) => r.to_status === "declined")!.note).toBe("The Class is full for this year.");
          expect(steps.rows.every((r) => r.by_staff_id === officeStaff)).toBe(true);
          expect((await rowOf<{ status: string }>("select status from admission_applications where id = $1", [appId])).status).toBe("under_review");
          // Nobody writes the history or the status directly.
          expect((await attempt("update admission_application_steps set note = 'x' where application_id = $1", [appId]))?.message).toMatch(/permission denied/i);
          expect((await attempt("update admission_applications set status = 'accepted' where id = $1", [appId]))?.message).toMatch(/permission denied/i);
          // The ledger: ids and the step, no note.
          await as(null);
          const ledger = await client.query<{ actor_id: string; payload: Record<string, unknown> }>(
            "select actor_id, payload from events where entity_id = $1 and action = 'admission_application.status_changed'",
            [appId],
          );
          expect(ledger.rowCount).toBe(3);
          expect(ledger.rows.every((e) => e.actor_id === officeStaff && Object.keys(e.payload).sort().join() === "from,to")).toBe(true);
          // A test result: Class III has no admission test; Class XI has.
          await as(OFF);
          expect(await hintFrom("select public.record_application_test_result($1, '62/100')", [appId])).toBe("application_no_test");
          await as(null);
          const lvl11 = await insClassLevel(S1, "Class XI", "XI", 11);
          await asServer();
          const xi = await submit(childApplication({ first_name: "Zara", class_level_id: lvl11, stream: "Science" }));
          await as(null);
          const xiId = (await rowOf<{ id: string }>("select id from admission_applications where reference = $1", [xi.reference])).id;
          await as(ADM);
          expect(await hintFrom("select public.record_application_test_result($1, '62/100')", [xiId])).toBe("application_decide_not_allowed");
          await as(OFF);
          await client.query("select public.record_application_test_result($1, '  62/100 ')", [xiId]);
          expect((await rowOf<{ test_result: string }>("select test_result from admission_applications where id = $1", [xiId])).test_result).toBe("62/100");
          await client.query("select public.record_application_test_result($1, '')", [xiId]);
          expect((await rowOf<{ test_result: string | null }>("select test_result from admission_applications where id = $1", [xiId])).test_result).toBeNull();
          // The admin reads the whole history; a teacher, a school-added kind and another school read none.
          await as(ADM);
          expect((await client.query("select 1 from admission_application_steps where school_id = $1", [S1])).rowCount).toBe(5);
          for (const uid of [TPRI, CUSTK, P2]) {
            await as(uid);
            expect((await client.query("select 1 from admission_application_steps where school_id = $1", [S1])).rowCount, uid).toBe(0);
          }
        });
      });

      it("accepting an application: only a holder of admit children, from where it was read; the child admitted and placed, the family recorded or linked to a parent already at the school, the application accepted with the child", async () => {
        await inTx(async (as) => {
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await asServer();
          const sent = await submit(childApplication({ first_name: "Kiara" }));
          await as(null);
          const appId = (await rowOf<{ id: string }>("select id from admission_applications where reference = $1", [sent.reference])).id;
          const people = (await client.query<{ id: string; relation: string }>("select id, relation from admission_application_people where application_id = $1", [appId])).rows;
          const mother = people.find((p) => p.relation === "mother")!.id;
          const father = people.find((p) => p.relation === "father")!.id;
          // A parent already at the school (an older brother's mother), a parent at another school, and a child with a number.
          const brother = await insStudent(S1, "Kabir Sharma");
          await client.query("update students set admission_no = 'DUP-1' where id = $1", [brother]);
          const known = await insId("insert into guardians (school_id, full_name, email) values ($1, 'Neha Sharma', 'neha@example.test') returning id", [S1]);
          await client.query("insert into student_guardians (school_id, student_id, guardian_id, relation) values ($1, $2, $3, 'mother')", [S1, brother, known]);
          const elsewhere = await insId("insert into guardians (school_id, full_name) values ($1, 'Someone Else') returning id", [S2]);
          const laterSection = await insSection(S1, fx.next, s.lvl3, "N");
          const accept = "select public.accept_admission_application($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as r";
          const args = (over: { from?: string; number?: string; section?: string | null; links?: unknown } = {}) => [
            appId,
            over.from ?? "submitted",
            "Kiara Sharma",
            "2019-01-01",
            over.number ?? "ADM-777",
            s.lvl3,
            "2026-04-01",
            over.section === undefined ? s.secPriB : over.section,
            "41",
            JSON.stringify(over.links ?? [{ person_id: mother, guardian_id: known }]),
          ];
          // The admin sees applications but doesn't accept; nor does a teacher, a school-added kind or another school.
          for (const uid of [ADM, TPRI, CUSTK, P2]) {
            await as(uid);
            expect(await hintFrom(accept, args()), uid).toBe("application_decide_not_allowed");
          }
          await as(OFF);
          // Read before a change; a Section of another session; links that are not this application's or not this school's.
          expect(await hintFrom(accept, args({ from: "under_review" }))).toBe("application_moved");
          expect(await hintFrom(accept, args({ section: laterSection }))).toBe("application_session");
          expect(await hintFrom(accept, args({ links: [{ person_id: mother, guardian_id: elsewhere }] }))).toBe("family_invalid");
          expect(await hintFrom(accept, args({ links: [{ person_id: brother, guardian_id: known }] }))).toBe("family_invalid");
          expect(await hintFrom(accept, args({ links: [{ person_id: "not-an-id", guardian_id: known }] }))).toBe("family_invalid");
          expect(
            await hintFrom(accept, args({ links: [{ person_id: mother, guardian_id: known }, { person_id: father, guardian_id: known }] })),
          ).toBe("family_invalid");
          // The engine's own refusals stand, and a refused accept keeps nothing.
          expect(await hintFrom(accept, args({ number: "DUP-1" }))).toBe("admission_no_taken");
          expect((await rowOf<{ status: string }>("select status from admission_applications where id = $1", [appId])).status).toBe("submitted");
          // Accepted: the child admitted and placed, the father recorded, the mother linked.
          const r = one(
            await client.query<{ r: { student_id: string; enrollment_id: string; guardian_ids: string[]; linked_guardian_ids: string[] } }>(accept, args()),
          ).r;
          expect(r.linked_guardian_ids).toEqual([known]);
          expect(r.guardian_ids).toHaveLength(1);
          await as(null);
          expect(
            await rowOf("select full_name, date_of_birth::text as dob, father_name, mother_name, admission_no from students where id = $1", [r.student_id]),
          ).toEqual({ full_name: "Kiara Sharma", dob: "2019-01-01", father_name: "Rohit Sharma", mother_name: "Neha Sharma", admission_no: "ADM-777" });
          expect(await rowOf("select section_id, roll_no from enrollments where student_id = $1 and valid_to is null", [r.student_id])).toEqual({
            section_id: s.secPriB,
            roll_no: "41",
          });
          expect(
            (
              await client.query(
                "select guardian_id, relation, is_primary_contact, confirmed_at from student_guardians where student_id = $1 order by relation",
                [r.student_id],
              )
            ).rows,
          ).toEqual([
            { guardian_id: r.guardian_ids[0], relation: "father", is_primary_contact: true, confirmed_at: null },
            { guardian_id: known, relation: "mother", is_primary_contact: false, confirmed_at: null },
          ]);
          expect(await rowOf("select full_name, phone, source from guardians where id = $1", [r.guardian_ids[0]])).toEqual({
            full_name: "Rohit Sharma",
            phone: "9876543210",
            source: "application",
          });
          // Each person on the application remembers the family record it became (step 9).
          expect(
            (await client.query("select relation, guardian_id from admission_application_people where application_id = $1 order by relation", [appId])).rows,
          ).toEqual([
            { relation: "father", guardian_id: r.guardian_ids[0] },
            { relation: "mother", guardian_id: known },
          ]);
          // The application accepted with the child; the step kept; the ledger holds ids, never names.
          expect(await rowOf("select status, student_id from admission_applications where id = $1", [appId])).toEqual({ status: "accepted", student_id: r.student_id });
          const officeStaff = await staffIdOf(OFF);
          expect(await rowOf("select from_status, to_status, by_staff_id from admission_application_steps where application_id = $1", [appId])).toEqual({
            from_status: "submitted",
            to_status: "accepted",
            by_staff_id: officeStaff,
          });
          expect(
            (await rowOf<{ payload: unknown }>("select payload from events where entity_id = $1 and action = 'admission_application.status_changed'", [appId])).payload,
          ).toEqual({ from: "submitted", to: "accepted", student_id: r.student_id });
          expect(
            (await rowOf<{ payload: unknown }>("select payload from events where entity_id = $1 and action = 'student.family_recorded'", [r.student_id])).payload,
          ).toEqual({ guardian_ids: r.guardian_ids, linked_guardian_ids: [known] });
          // An accepted application keeps its child: no second accept, no decision after it, no row without the child.
          expect((await attempt("update admission_applications set student_id = null where id = $1", [appId]))?.code).toBe("23514");
          await as(OFF);
          expect(await hintFrom(accept, args())).toBe("application_moved");
          expect(await hintFrom(accept, args({ from: "accepted" }))).toBe("application_step_invalid");
          expect(await hintFrom("select public.decide_admission_application($1, 'accepted', 'under_review', null)", [appId])).toBe("application_step_invalid");
          expect((await attempt("update admission_applications set student_id = null where id = $1", [appId]))?.message).toMatch(/permission denied/i);
        });
      });

      it("accepting links a parent who already signs in for whoever admits children, a counsellor given it included (#239)", async () => {
        await inTx(async (as) => {
          await client.query("insert into admission_session_settings (school_id, session_id, taking_applications) values ($1, $2, true)", [S1, s.sess1]);
          await giveAbility(CNS, "pupils.admit");
          await asServer();
          const sentTara = await submit(childApplication({ first_name: "Tara" }));
          await as(null);
          const tara = (await rowOf<{ id: string }>("select id from admission_applications where reference = $1", [sentTara.reference])).id;
          const taraMother = (
            await rowOf<{ id: string }>("select id from admission_application_people where application_id = $1 and relation = 'mother'", [tara])
          ).id;
          const signsIn = await insId(
            "insert into guardians (school_id, full_name, email, user_id) values ($1, 'Neha Sharma', 'neha@example.test', $2) returning id",
            [S1, GPAR4],
          );
          await as(CNS);
          const r = one(
            await client.query<{ r: { student_id: string } }>(
              "select public.accept_admission_application($1, 'submitted', 'Tara Sharma', '2019-01-01', 'ADM-901', $2, '2026-04-01', null, null, $3) as r",
              [tara, s.lvl3, JSON.stringify([{ person_id: taraMother, guardian_id: signsIn }])],
            ),
          ).r;
          await as(null);
          expect((await rowOf<{ n: number }>("select count(*)::int as n from student_guardians where guardian_id = $1 and student_id = $2", [signsIn, r.student_id])).n).toBe(1);
          expect((await rowOf<{ guardian_id: string }>("select guardian_id from admission_application_people where id = $1", [taraMother])).guardian_id).toBe(signsIn);
        });
      });

      it("a school admin's sign-in is never a parent's: not on a new guardian, nor put on one, whoever writes it", async () => {
        await inTx(async (as) => {
          await as(null);
          expect(await hintFrom("insert into guardians (school_id, full_name, user_id) values ($1, 'Admin Parent', $2)", [S1, ADM])).toBe("parent_is_admin");
          const plain = await insId("insert into guardians (school_id, full_name) values ($1, 'Plain Parent') returning id", [S1]);
          expect(await hintFrom("update guardians set user_id = $1 where id = $2", [ADM, plain])).toBe("parent_is_admin");
          await as(OFF);
          expect(await hintFrom("update guardians set user_id = $1 where id = $2", [ADM, plain])).toBe("parent_is_admin");
          // Any other sign-in is still given by whoever admits children.
          expect(await hintFrom("update guardians set user_id = $1 where id = $2", [GPAR4, plain])).toBe("no error");
        });
      });

      it("correcting a sign-in from the child's record (step 9a): the office moves it to the right account and clears the old one's no, so the parent shows on the record again and is asked again", async () => {
        await inTx(async (as) => {
          const STRANGER = "00000000-3333-3333-3333-0000000000f9";
          await as(null);
          await client.query("insert into auth.users (id, email) values ($1, 'stranger@example.test')", [STRANGER]);
          const child = await insId("insert into students (school_id, full_name) values ($1, 'Asha Child') returning id", [S1]);
          const mother = await insId(
            "insert into guardians (school_id, full_name, email, user_id) values ($1, 'Asha Mother', 'asha@exmaple.test', $2) returning id",
            [S1, STRANGER],
          );
          await client.query(
            "insert into student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact) values ($1, $2, $3, 'mother', true)",
            [S1, child, mother],
          );
          // The mistyped address's owner said the child isn't theirs: the mother drops off the record's family list.
          await client.query("update student_guardians set denied_at = now(), denied_by = $1 where guardian_id = $2", [STRANGER, mother]);
          const contacts = async () =>
            (await client.query<{ guardian_id: string }>("select guardian_id from public.child_family_contacts($1)", [child])).rows.map((r) => r.guardian_id);
          await as(OFF);
          expect(await contacts()).toEqual([]);

          // The office corrects the email: the sign-in moves to the right account
          // (compare-and-set against the one read), then the old one's answers go.
          const moved = await client.query("update guardians set user_id = $1, email = 'asha@example.test' where id = $2 and user_id = $3", [
            GPAR4,
            mother,
            STRANGER,
          ]);
          expect(moved.rowCount).toBe(1);
          const cleared = await client.query(
            "update student_guardians set denied_at = null, denied_by = null where guardian_id = $1 and denied_by is not null and denied_by <> $2",
            [mother, GPAR4],
          );
          expect(cleared.rowCount).toBe(1);
          expect(await contacts()).toEqual([mother]);

          // The right parent is asked about the child, and sees nothing of the child until they confirm.
          await as(GPAR4);
          const pending = await client.query<{ student_id: string }>("select student_id from public.parent_pending_confirmations()");
          expect(pending.rows.map((r) => r.student_id)).toContain(child);
          expect((await client.query("select id from students where id = $1", [child])).rowCount).toBe(0);
        });
      });


      it("admit_student admits into a Class only; place_student places later, and fills in a missing Class", async () => {
        await inTx(async (as) => {
          await as(OFF);
          const child = await rowOf<{ id: string }>(
            "insert into students (school_id, full_name) values ($1, 'Later Placed') returning id",
            [S1],
          );
          const admitted = (
            await rowOf<{ r: { admission_id: string; enrollment_id: string | null } }>(
              "select public.admit_student($1, $2, '2026-06-01') as r",
              [child.id, s.lvl3],
            )
          ).r;
          expect(admitted.enrollment_id).toBeNull();
          const place = await rowOf<{ id: string }>("select public.place_student($1, $2, '2026-06-02', '7') as id", [
            child.id,
            s.secPriB,
          ]);
          const row = await rowOf<Record<string, unknown>>(
            "select section_id, valid_from::text, roll_no from enrollments where id = $1",
            [place.id],
          );
          expect(row).toEqual({ section_id: s.secPriB, valid_from: "2026-06-02", roll_no: "7" });
          // A child a form added by itself has no Class yet: the first place says it.
          await as(null);
          const formChild = await insStudent(S1, "From A Form");
          const admission = await insId(
            "insert into student_admissions (school_id, student_id, admitted_on) values ($1, $2, '2026-06-01') returning id",
            [S1, formChild],
          );
          await as(OFF);
          await client.query("select public.place_student($1, $2, '2026-06-01')", [formChild, s.secSec]);
          const cls = await rowOf<{ class_level_id: string }>("select class_level_id from student_admissions where id = $1", [
            admission,
          ]);
          expect(cls.class_level_id).toBe(s.lvl7);
          // A child who is not admitted cannot be placed.
          const loose = await rowOf<{ id: string }>(
            "insert into students (school_id, full_name) values ($1, 'Not Admitted') returning id",
            [S1],
          );
          expect(await hintFrom("select public.place_student($1, $2, '2026-06-01')", [loose.id, s.secPriA])).toBe("not_admitted");
        });
      });

      it("move_student ends the old place the day before as section_changed, and the whole-Section subjects follow", async () => {
        await inTx(async (as) => {
          // A Section of Class III in next year's session, for the refusal below.
          const nextYear = await insSection(S1, fx.next, s.lvl3, "A");
          await asPlacer(as);
          const moved = await rowOf<{ id: string }>("select public.move_student($1, $2, '2026-06-01', '4') as id", [
            s.enrPriA,
            s.secPriB,
          ]);
          const places = await client.query(
            "select id, section_id, valid_from::text, valid_to::text, status from enrollments where student_id = $1 order by valid_from",
            [s.stuPriA],
          );
          expect(places.rows).toEqual([
            { id: s.enrPriA, section_id: s.secPriA, valid_from: "2026-04-01", valid_to: "2026-05-31", status: "section_changed" },
            { id: moved.id, section_id: s.secPriB, valid_from: "2026-06-01", valid_to: null, status: "active" },
          ]);
          const subjects = await client.query(
            "select teaching_group_id, valid_from::text, valid_to::text from subject_enrollments where student_id = $1 order by valid_from",
            [s.stuPriA],
          );
          expect(subjects.rows).toEqual([
            { teaching_group_id: s.grpPriA, valid_from: "2026-04-01", valid_to: "2026-05-31" },
            { teaching_group_id: s.grpPriB, valid_from: "2026-06-01", valid_to: null },
          ]);
          const sameSection = await hintFrom("select public.move_student($1, $2, '2026-07-01')", [moved.id, s.secPriB]);
          expect(sameSection).toBe("move_same_session");
          expect(await hintFrom("select public.move_student($1, $2, '2026-07-01')", [moved.id, nextYear])).toBe(
            "move_same_session",
          );
          expect(await hintFrom("select public.move_student($1, $2, '2026-06-01')", [moved.id, s.secPriA])).toBe("move_date");
          expect(await hintFrom("select public.move_student($1, $2, '2026-07-01')", [s.enrPriA, s.secPriB])).toBe(
            "place_is_dated",
          );
        });
      });

      it("end_enrollment ends a place as promoted, repeated, completed or withdrawn, and only once", async () => {
        for (const status of ["promoted", "repeated", "completed", "withdrawn"]) {
          await inTx(async (as) => {
            await asPlacer(as);
            await client.query("select public.end_enrollment($1, '2026-06-30', $2)", [s.enrPriA, status]);
            const place = await rowOf<{ valid_to: string; status: string }>(
              "select valid_to::text, status from enrollments where id = $1",
              [s.enrPriA],
            );
            expect(place).toEqual({ valid_to: "2026-06-30", status });
            // Leaving a Section is not leaving the school (#78).
            const admission = await rowOf<{ left_on: string | null }>("select left_on from student_admissions where id = $1", [
              s.admPriA,
            ]);
            expect(admission.left_on).toBeNull();
            expect(await hintFrom("select public.end_enrollment($1, '2026-07-31', 'completed')", [s.enrPriA])).toBe(
              "place_is_dated",
            );
          });
        }
        await inTx(async (as) => {
          await asPlacer(as);
          for (const status of ["active", "section_changed", "expelled"]) {
            expect(await hintFrom("select public.end_enrollment($1, '2026-06-30', $2)", [s.enrPriA, status]), status).toBe(
              "place_status",
            );
          }
          expect(await hintFrom("select public.end_enrollment($1, '2026-03-31', 'completed')", [s.enrPriA])).toBe(
            "place_is_dated",
          );
        });
      });

      it("withdraw_student ends the place and the admission, with the day and the reason", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("select public.withdraw_student($1, '2026-06-30', '  Moved to Pune  ')", [s.stuPriB]);
          const place = await rowOf<{ valid_to: string; status: string }>(
            "select valid_to::text, status from enrollments where id = $1",
            [s.enrPriB],
          );
          expect(place).toEqual({ valid_to: "2026-06-30", status: "withdrawn" });
          const admission = await rowOf<{ left_on: string; leaving_reason: string }>(
            "select left_on::text, leaving_reason from student_admissions where id = $1",
            [s.admPriB],
          );
          expect(admission).toEqual({ left_on: "2026-06-30", leaving_reason: "Moved to Pune" });
          expect(await hintFrom("select public.withdraw_student($1, '2026-07-01', 'Again')", [s.stuPriB])).toBe("not_admitted");
          expect(await hintFrom("select public.withdraw_student($1, '2026-07-01', '  ')", [s.stuPriA])).toBe(
            "admission_is_dated",
          );
          expect(await hintFrom("select public.admit_student($1, $2, '2026-07-01')", [s.stuPriA, s.lvl3])).toBe(
            "already_admitted",
          );
          // A parent still sees a withdrawn child (#78).
          await as(GPAR2);
          expect(await idsNow("students")).toEqual(expect.arrayContaining([s.stuPriB]));
        });
      });

      it("a child who comes back is admitted again and keeps their admission number", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("update students set admission_no = 'RET-1' where id = $1", [s.stuPriB]);
          await client.query("select public.withdraw_student($1, '2026-06-30', 'Moved away')", [s.stuPriB]);
          // Not on a day the first admission still covers.
          expect(await hintFrom("select public.admit_student($1, $2, '2026-06-15')", [s.stuPriB, s.lvl3])).toBe(
            "admission_overlaps",
          );
          const back = (
            await rowOf<{ r: { admission_id: string; enrollment_id: string } }>(
              "select public.admit_student($1, null, '2026-08-01', $2, '9') as r",
              [s.stuPriB, s.secPriA],
            )
          ).r;
          const admissions = await client.query(
            "select id, admitted_on::text, left_on::text, class_level_id from student_admissions where student_id = $1 order by admitted_on",
            [s.stuPriB],
          );
          expect(admissions.rows).toEqual([
            { id: s.admPriB, admitted_on: "2026-04-01", left_on: "2026-06-30", class_level_id: s.lvl3 },
            { id: back.admission_id, admitted_on: "2026-08-01", left_on: null, class_level_id: s.lvl3 },
          ]);
          const place = await rowOf<{ section_id: string; valid_from: string; admission_id: string }>(
            "select section_id, valid_from::text, admission_id from enrollments where id = $1",
            [back.enrollment_id],
          );
          expect(place).toEqual({ section_id: s.secPriA, valid_from: "2026-08-01", admission_id: back.admission_id });
          const child = await rowOf<{ admission_no: string }>("select admission_no from students where id = $1", [s.stuPriB]);
          expect(child.admission_no).toBe("RET-1");
        });
      });
    });

    // ── the dated rules ───────────────────────────────────────────────────────
    describe("places, memberships and sessions keep their dates", () => {
      it("one open place per session; places never overlap and sit inside their session and admission", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          const place = (child: string, section: string, from: string) =>
            hintFrom("select public.place_student($1, $2, $3)", [child, section, from]);
          expect(await place(s.stuPriA, s.secPriB, "2026-06-01")).toBe("already_placed");
          await client.query("select public.end_enrollment($1, '2026-06-30', 'withdrawn')", [s.enrPriB]);
          expect(await place(s.stuPriB, s.secPriA, "2026-06-15")).toBe("place_overlaps");
          expect(await place(s.stuPriB, s.secPriA, "2027-04-05")).toBe("place_outside_session");
          expect(await place(s.stuPriB, s.secPriA, "2026-07-01")).toBe("no error");
          const late = await rowOf<{ r: { student_id: string } }>(
            "select public.admit_and_place_student($1, 'Late Joiner', null, null, null, null, $2, '2026-08-01', null, null) as r",
            [S1, s.lvl3],
          );
          expect(await place(late.r.student_id, s.secPriA, "2026-07-01")).toBe("place_before_admission");
        });
      });

      it("next session's place can be made in advance, while this session's place is still open", async () => {
        await inTx(async (as) => {
          // A school sets up a later session and places a child in it early,
          // while this session's place is still open (it lasts to 31 March).
          // (An earlier block already gave school 1 a 2027-28.)
          await as(null);
          const next = await rowOf<{ id: string }>(
            "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2031-32', '2031-04-01', '2032-03-31') returning id",
            [S1],
          );
          const nextSec = await rowOf<{ id: string }>(
            "insert into sections (school_id, session_id, class_level_id, name, capacity) values ($1, $2, $3, 'A', 40) returning id",
            [S1, next.id, s.lvl7],
          );
          await asPlacer(as);
          expect(await hintFrom("select public.place_student($1, $2, '2031-04-01')", [s.stuPriA, nextSec.id])).toBe(
            "no error",
          );
          // This session's 3-A place is then marked promoted, its last day ahead,
          // and the later session made current.
          expect(await hintFrom("select public.end_enrollment($1, '2027-03-31', 'promoted')", [s.enrPriA])).toBe(
            "no error",
          );
          await as(ADM);
          expect(await hintFrom("update schools set current_session_id = $1 where id = $2", [next.id, S1])).toBe(
            "no error",
          );
          await as(null);
          const places = await client.query<{ section_id: string; valid_to: string | null; status: string }>(
            "select section_id, valid_to::text, status from enrollments where student_id = $1 order by valid_from",
            [s.stuPriA],
          );
          expect(places.rows).toEqual([
            { section_id: s.secPriA, valid_to: "2027-03-31", status: "promoted" },
            { section_id: nextSec.id, valid_to: null, status: "active" },
          ]);
        });
      });

      it("a place's dates and Section are fixed once recorded; its roll number may be corrected", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          expect(await hintFrom("update enrollments set valid_from = '2026-04-02' where id = $1", [s.enrPriA])).toBe(
            "place_is_dated",
          );
          expect(await hintFrom("update enrollments set section_id = $1 where id = $2", [s.secPriB, s.enrPriA])).toBe(
            "record_moves",
          );
          expect(await hintFrom("update enrollments set roll_no = '12' where id = $1", [s.enrPriA])).toBe("no error");
          expect(
            await hintFrom("update enrollments set valid_to = '2026-06-30', status = 'completed' where id = $1", [s.enrPriA]),
          ).toBe("no error");
          expect(await hintFrom("update enrollments set valid_to = '2026-07-31' where id = $1", [s.enrPriA])).toBe(
            "place_is_dated",
          );
        });
      });

      it("ending a place cannot leave attendance outside it: place_would_strand_attendance", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          // attPriA is on 1 May.
          expect(await hintFrom("select public.end_enrollment($1, '2026-04-30', 'withdrawn')", [s.enrPriA])).toBe(
            "place_would_strand_attendance",
          );
          expect(await hintFrom("select public.end_enrollment($1, '2026-05-01', 'withdrawn')", [s.enrPriA])).toBe("no error");
        });
      });

      it("whole-Section memberships are Rahat's: nobody signed in writes one (membership_section_default)", async () => {
        // Even the office, which records subject choices (#64), writes none.
        for (const uid of [OFF]) {
          await inTx(async (as) => {
            await as(uid);
            expect(
              await hintFrom(
                `insert into subject_enrollments (school_id, student_id, session_id, subject_id, teaching_group_id, source, valid_from)
                 values ($1, $2, $3, $4, $5, 'section_default', '2026-04-01')`,
                [S1, s.stuPriA, s.sess1, s.subjS1, s.grpPriA],
              ),
              uid,
            ).toBe("membership_section_default");
            expect(
              await hintFrom("update subject_enrollments set valid_to = '2026-06-30' where id = $1", [s.sePriA]),
              uid,
            ).toBe("membership_section_default");
          });
        }
      });

      it("an exemption ends the whole-Section membership, and is refused while marks follow its start", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          const exempt = (from: string) =>
            hintFrom(
              `insert into subject_enrollments (school_id, student_id, session_id, subject_id, source, status, valid_from)
               values ($1, $2, $3, $4, 'chosen', 'exempt', $5)`,
              [S1, s.stuPriA, s.sess1, s.subjS1, from],
            );
          // mrkPriA is for a test held on 1 May.
          expect(await exempt("2026-04-15")).toBe("exemption_would_strand_marks");
          expect(await exempt("2026-06-01")).toBe("no error");
          const ended = await rowOf<{ valid_to: string }>("select valid_to::text from subject_enrollments where id = $1", [
            s.sePriA,
          ]);
          expect(ended.valid_to).toBe("2026-05-31");
          const open = await client.query(
            "select 1 from subject_enrollments where student_id = $1 and teaching_group_id is not null and valid_to is null",
            [s.stuPriA],
          );
          expect(open.rowCount).toBe(0);
          // So a later English test of 3-A takes no mark from them.
          await as(TPRI);
          const test = await rowOf<{ id: string }>(
            "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, 'June test', 20, '2026-06-15') returning id",
            [S1, s.grpPriA],
          );
          expect(
            await hintFrom("insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 5)", [
              S1,
              test.id,
              s.stuPriA,
            ]),
          ).toBe("mark_needs_membership");
          // And the exemption stands alone: no second account of the subject.
          // (The office again: the English teacher is not the child's Class
          // teacher, so for them the table rules refuse it before any check.)
          await as(OFF);
          expect(await exempt("2026-07-01")).toBe("membership_conflict");
          await as(TPRI);
          expect((await attempt(
            `insert into subject_enrollments (school_id, student_id, session_id, subject_id, source, status, valid_from)
             values ($1, $2, $3, $4, 'chosen', 'exempt', '2026-07-01')`,
            [S1, s.stuPriA, s.sess1, s.subjS1],
          ))?.message).toMatch(/row-level security/i);
        });
      });

      it("an exemption that ends gives the whole-Section subject back from the next day", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          const lines = async () =>
            (
              await client.query(
                `select source, status, valid_from::text as f, valid_to::text as t from subject_enrollments
                  where student_id = $1 and subject_id = $2 order by valid_from, source desc`,
                [s.stuPriA, s.subjS1],
              )
            ).rows;
          const exempt = (from: string) =>
            rowOf<{ id: string }>(
              `insert into subject_enrollments (school_id, student_id, session_id, subject_id, source, status, valid_from)
               values ($1, $2, $3, $4, 'chosen', 'exempt', $5) returning id`,
              [S1, s.stuPriA, s.sess1, s.subjS1, from],
            );
          const end = (id: string, to: string) =>
            hintFrom("update subject_enrollments set valid_to = $2 where id = $1", [id, to]);
          // Exempt from English for June: back in 3-A's English group on 1 July.
          expect(await end((await exempt("2026-06-01")).id, "2026-06-30")).toBe("no error");
          // Exempt again from September to the session's last day: nothing comes back.
          expect(await end((await exempt("2026-09-01")).id, "2027-03-31")).toBe("no error");
          expect(await lines()).toEqual([
            { source: "section_default", status: "active", f: "2026-04-01", t: "2026-05-31" },
            { source: "chosen", status: "exempt", f: "2026-06-01", t: "2026-06-30" },
            { source: "section_default", status: "active", f: "2026-07-01", t: "2026-08-31" },
            { source: "chosen", status: "exempt", f: "2026-09-01", t: "2027-03-31" },
          ]);
        });
      });

      it("closing a teaching group ends its memberships on that day", async () => {
        await inTx(async (as) => {
          await as(ADM);
          await client.query("update teaching_groups set closed_on = '2026-09-30' where id = $1", [s.grpPriB]);
          const membership = await rowOf<{ valid_to: string }>(
            "select valid_to::text from subject_enrollments where student_id = $1 and teaching_group_id = $2",
            [s.stuPriB, s.grpPriB],
          );
          expect(membership.valid_to).toBe("2026-09-30");
        });
      });

      it("a subject newly taught to the whole Section reaches the children already placed", async () => {
        await inTx(async (as) => {
          await as(ADM);
          await client.query(
            "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to) values ($1, $2, $3, $4, 'whole_section')",
            [S1, s.sess1, s.lvl3, fx.sanskrit],
          );
          const sanskritA = await groupOf(s.secPriA, fx.sanskrit);
          const sanskritB = await groupOf(s.secPriB, fx.sanskrit);
          const memberships = await client.query<{ student_id: string; teaching_group_id: string; source: string; valid_to: null }>(
            "select student_id, teaching_group_id, source, valid_to from subject_enrollments where subject_id = $1 order by student_id = $2 desc",
            [fx.sanskrit, s.stuPriA],
          );
          expect(memberships.rows).toEqual([
            { student_id: s.stuPriA, teaching_group_id: sanskritA, source: "section_default", valid_to: null },
            { student_id: s.stuPriB, teaching_group_id: sanskritB, source: "section_default", valid_to: null },
          ]);
        });
      });

      it("a session cannot be narrowed past its records: session_would_strand_records", async () => {
        await inTx(async (as) => {
          await client.query(
            "insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, '2026-12-15', 'present')",
            [S1, s.secPriA, s.stuPriA],
          );
          await as(ADM);
          expect(await hintFrom("update academic_sessions set ends_on = '2026-11-30' where id = $1", [s.sess1])).toBe(
            "session_would_strand_records",
          );
          expect(await hintFrom("update academic_sessions set ends_on = '2026-12-20' where id = $1", [s.sess1])).toBe(
            "no error",
          );
        });
      });
    });

    // ── the hidden split, re-poured (part 14) ─────────────────────────────────
    // Since #64 a teacher reaches what she teaches and looks after today; the
    // hidden split decides nothing (its columns go in the next tidy-up).
    describe("what a teacher reaches comes from today's teaching and Class-teacher duties", () => {
      const taught = async (uid: string) =>
        (await asUser(uid, (c) => c.query<{ g: string }>("select groups_i_teach() as g"))).rows.map((r) => r.g);
      /** Inside inTx: the groups the signed-in person teaches today. */
      const taughtNow = async () => (await client.query<{ g: string }>("select groups_i_teach() as g")).rows.map((r) => r.g);

      it("a teacher reaches the groups she teaches today, and no others", async () => {
        expect(await taught(TPRI)).toContain(s.grpPriA);
        expect(await taught(TPRI)).not.toContain(s.grpSec);
        expect(await taught(TSEC)).toEqual(expect.arrayContaining([s.grpSec]));
        expect(await taught(TSEC)).not.toContain(s.grpPriA);
        // School 2's principal teaches a group of their own school (step 4b), none of school 1's.
        for (const g of [s.grpPriA, s.grpPriB, s.grpSec]) expect(await taught(P2)).not.toContain(g);
      });

      it("an assignment that has ended reaches nothing, and one not yet begun neither", async () => {
        expect(await taught(TEND)).toEqual([]);
        expect(await visibleIds(TEND, "marks")).toEqual([]);
        // Attendance is not private since step 5b: every teacher reads it.
        expect(await visibleIds(TEND, "attendance")).toEqual(expect.arrayContaining([s.attPriA, s.attSec]));
        expect(await visibleIds(TEND, "attendance")).not.toContain(s.attS2);
        const upd = await asUser(TEND, (c) => c.query("update students set full_name = 'X' where id = $1", [s.stuPriA]));
        expect(upd.rowCount).toBe(0);
        const teaches = one(await asUser(TEND, (c) => c.query<{ t: boolean }>("select teaches_group($1) as t", [s.grpPriA])));
        expect(teaches.t).toBe(false);
        await inTx(async (as) => {
          const tend = await staffIdOf(TEND);
          await client.query(
            "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2030-04-01')",
            [S1, tend, s.grpPriB],
          );
          await as(TEND);
          expect(await taughtNow()).toEqual([]);
          await as(null);
          await client.query(
            "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-09-01')",
            [S1, tend, s.grpPriA],
          );
          await as(TEND);
          expect(await taughtNow()).toEqual([s.grpPriA]);
          // Marks follow the group she now teaches (#64).
          const marks = await idsNow("marks");
          expect(marks).toEqual(expect.arrayContaining([s.mrkPriA, s.mrkPubPriA]));
          expect(marks).not.toContain(s.mrkPriB);
        });
      });

      it("a Class teacher responsibility alone reaches her Section's children", async () => {
        expect(await taught(TCT)).toEqual([]);
        const child = one(
          await asUser(TCT, (c) => c.query<{ c: string[] }>("select codes_for_child($1, $2) as c", [S1, s.stuSec])),
        ).c;
        expect(child).toEqual(expect.arrayContaining(["pupils.details", "pupils.family", "health.manage"]));
        // As Class teacher of 7-A she sees its children's PUBLISHED marks in
        // every subject, and no test before its teacher publishes it (#64).
        const marks = await visibleIds(TCT, "marks");
        expect(marks).toContain(s.mrkPubSec);
        expect(marks).not.toContain(s.mrkSec);
        expect(marks).not.toContain(s.mrkPriA);
        expect(marks).not.toContain(s.mrkPubPriA);
        // Attendance is not private since step 5b: every teacher reads it.
        expect(await visibleIds(TCT, "attendance")).toEqual(expect.arrayContaining([s.attPriA, s.attSec]));
      });

      it("a closed group confers nothing", async () => {
        // TEND teaches English for 3-B from April; the admin then closes the
        // group at the end of September, which ends her assignment with it.
        await inTx(async (as) => {
          await client.query(
            "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-04-01')",
            [S1, await staffIdOf(TEND), s.grpPriB],
          );
          await as(TEND);
          expect(await taughtNow()).toEqual([s.grpPriB]);
          await as(ADM);
          await client.query("update teaching_groups set closed_on = '2026-09-30' where id = $1", [s.grpPriB]);
          await as(TEND);
          expect(await taughtNow()).toEqual([]);
          expect(await idsNow("marks")).toEqual([]);
        });
      });

      it("a group that closes on a later day still counts until that day", async () => {
        await inTx(async (as) => {
          await client.query(
            "insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values ($1, $2, $3, '2026-04-01')",
            [S1, await staffIdOf(TEND), s.grpPriB],
          );
          await as(ADM);
          await client.query("update teaching_groups set closed_on = '2099-12-31' where id = $1", [s.grpPriB]);
          await as(null);
          // Its memberships end with the session, never after it.
          const ends = await client.query<{ valid_to: string }>(
            "select valid_to::text from subject_enrollments where teaching_group_id = $1",
            [s.grpPriB],
          );
          expect(ends.rows.map((r) => r.valid_to)).toEqual(ends.rows.map(() => "2027-03-31"));
          expect(ends.rows.length).toBeGreaterThan(0);
          await as(TEND);
          expect(await taughtNow()).toEqual([s.grpPriB]);
        });
      });

      it("a child moved to another Section keeps the marks recorded in the old one; that group's teacher still reads them", async () => {
        await inTx(async (as) => {
          await asPlacer(as);
          await client.query("select public.move_student($1, $2, '2026-06-01')", [s.enrPriA, s.secSec]);
          // TPRI still reads the 3-A mark, and changes no child record.
          await as(TPRI);
          expect(await idsNow("marks")).toContain(s.mrkPriA);
          expect((await client.query("update students set full_name = 'X' where id = $1", [s.stuPriA])).rowCount).toBe(0);
        });
      });
    });

    // ── the form reader's commit (#84, #110) ──────────────────────────────────
    // ── a whole school ────────────────────────────────────────────────────────
    describe("deleting a whole school", () => {
      /** A school with a session, Class III with Section A, English for the
       * whole Section, a child admitted and placed, a test, and a parent link,
       * written directly so that nothing reaches the ledger. */
      async function schoolWithRecords(slug: string): Promise<{ school: string; child: string; section: string }> {
        const school = await insId("insert into schools (slug, name) values ($1, 'School Gone') returning id", [slug]);
        const sess = await insId(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id",
          [school],
        );
        const level = await insClassLevel(school, "Class III", "3", 3);
        const section = await insSection(school, sess, level, "A");
        const subject = await insId("insert into subjects (school_id, name) values ($1, 'English') returning id", [school]);
        await client.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to) values ($1, $2, $3, $4, 'whole_section')",
          [school, sess, level, subject],
        );
        const child = await insStudent(school, "Gone Child");
        const admission = await insId(
          "insert into student_admissions (school_id, student_id, admitted_on, class_level_id) values ($1, $2, '2026-04-01', $3) returning id",
          [school, child, level],
        );
        await client.query(
          "insert into enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from) values ($1, $2, $3, $4, $5, '2026-04-01')",
          [school, child, admission, section, sess],
        );
        await insAssessment(school, await groupOf(section, subject));
        const guardian = await insId("insert into guardians (school_id, full_name) values ($1, 'Gone Parent') returning id", [school]);
        await client.query(
          "insert into student_guardians (school_id, student_id, guardian_id) values ($1, $2, $3)",
          [school, child, guardian],
        );
        return { school, child, section };
      }

      it("still takes its children, places, subjects, tests and parent links with it (owner connection)", async () => {
        await inTx(async () => {
          const { school } = await schoolWithRecords("s9");
          const tables = [
            "students",
            "student_admissions",
            "enrollments",
            "subject_enrollments",
            "assessments",
            "teaching_groups",
            "sections",
            "student_guardians",
          ];
          for (const table of tables) {
            const before = await client.query(`select 1 from ${table} where school_id = $1`, [school]);
            expect(before.rowCount, `${table} before`).toBeGreaterThan(0);
          }
          expect((await client.query("delete from schools where id = $1", [school])).rowCount).toBe(1);
          for (const table of tables) {
            const left = await client.query(`select 1 from ${table} where school_id = $1`, [school]);
            expect(left.rowCount, `${table} after the school is deleted`).toBe(0);
          }
        });
      });

      it("is refused once the ledger holds the school's history: the wipe truncates instead (docs/operations.md)", async () => {
        await inTx(async () => {
          const { school, child, section } = await schoolWithRecords("s10");
          await insAttendance(school, section, child, "2026-05-01");
          await client.query("update attendance set status = 'absent' where student_id = $1", [child]);
          const err = await attempt("delete from schools where id = $1", [school]);
          expect(err?.message).toMatch(/events is append-only/i);
        });
      });
    });
  });

  // ── functions: nothing full-power is open to everyone ───────────────────────
  // Postgres grants EXECUTE on every new function to PUBLIC. For a `security
  // definer` function that default is a hole: it runs with its OWNER's rights,
  // so one migration that forgets `revoke execute ... from public, anon` hands
  // every caller, the unauthenticated `anon` included, a function that reads or
  // writes past RLS. Nothing breaks when that happens, so nothing would notice.
  // It would also undo the read-only production connection, whose role may
  // switch its transaction to read-write and is safe only because it can
  // execute none of these (#10, #25). AGENTS.md states the convention; this is
  // what enforces it.
  describe("small rules before the first school (20261001130000)", () => {
    /** Inside a rolled-back transaction: the HINT a statement is refused with. */
    async function hintAs(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
      await client.query("begin");
      try {
        if (uid !== null) {
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: uid, role: "authenticated" }),
          ]);
        }
        await client.query(sql, params);
        return "no error";
      } catch (e) {
        return (e as { hint?: string }).hint ?? (e as { code?: string }).code ?? "no hint";
      } finally {
        await client.query("rollback");
      }
    }

    it("a teaching group draws from Sections of one Class only (#188)", async () => {
      // A group of the admin's own, from 3-A (Class III), cannot also take 7-A
      // (Class VII); 3-B, of the same Class, is fine.
      await client.query("begin");
      try {
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: ADM, role: "authenticated" }),
        ]);
        const group = one(
          await client.query<{ id: string }>(
            `insert into teaching_groups (school_id, session_id, subject_id, kind, name)
             values ($1, $2, $3, 'custom', 'Remedial English') returning id`,
            [S1, s.sess1, s.subjS1],
          ),
        ).id;
        const link = (section: string) =>
          client.query(
            `insert into teaching_group_sections (school_id, teaching_group_id, session_id, section_id)
             values ($1, $2, $3, $4)`,
            [S1, group, s.sess1, section],
          );
        await link(s.secPriA);
        await link(s.secPriB);
        await client.query("savepoint mixed");
        const err = await link(s.secSec).then(
          () => null,
          (e: { hint?: string }) => e,
        );
        expect(err?.hint).toBe("group_one_class");
        await client.query("rollback to savepoint mixed");
        // Both at once, in one statement, are refused the same way.
        const other = one(
          await client.query<{ id: string }>(
            `insert into teaching_groups (school_id, session_id, subject_id, kind, name)
             values ($1, $2, $3, 'custom', 'Mixed') returning id`,
            [S1, s.sess1, s.subjS1],
          ),
        ).id;
        const both = await client
          .query(
            `insert into teaching_group_sections (school_id, teaching_group_id, session_id, section_id)
             values ($1, $2, $3, $4), ($1, $2, $3, $5)`,
            [S1, other, s.sess1, s.secPriA, s.secSec],
          )
          .then(
            () => null,
            (e: { hint?: string }) => e,
          );
        expect(both?.hint).toBe("group_one_class");
      } finally {
        await client.query("rollback");
      }
    });

    it("a school's web address is fixed once it exists, except to the Rahat team (#131)", async () => {
      expect(await hintAs(ADM, "update schools set slug = 's1-renamed' where id = $1", [S1])).toBe("school_address_fixed");
      // The principal is not admitted to the row at all.
      expect(await hintAs(P1, "update schools set slug = 's1-renamed' where id = $1", [S1])).toBe("no error");
      expect(one(await client.query<{ slug: string }>("select slug from schools where id = $1", [S1])).slug).toBe("s1");
      expect(await hintAs(null, "update schools set slug = 's1-renamed' where id = $1", [S1])).toBe("no error");
    });

    it("a school's web address is never one of Rahat's own page names (#32)", async () => {
      for (const slug of ["parent", "app", "sign-in", "api", "Mixed-Case", "two--hyphens", "-edge", "with space"]) {
        expect(await hintAs(null, "insert into schools (slug, name) values ($1, 'Reserved')", [slug]), slug).toBe("23514");
      }
      expect(await hintAs(null, "insert into schools (slug, name) values ('nextgen-school', 'Fine')")).toBe("no error");
    });
  });

  // ── attendance, step 5b (20261001150000) ─────────────────────────────────────
  // The owner's decisions of 1 October 2026: attendance is not private, so any
  // teacher takes any Section's attendance (the teacher who has 8-B in the
  // first period, when its Class teacher is away) and Rahat records who marked
  // it; the principal, office, counsellor and admin do not mark it; and only
  // today and the six days before can be changed.
  describe("attendance: any teacher, the last seven days, who marked it (20261001150000)", () => {
    const CUSTA = "00000000-1111-1111-1111-00000000000d"; // school 1, on a kind the school added
    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    /** A mark for a child in a Section, `offset` days from today in India. */
    const markSql = (offset: number) =>
      `insert into attendance (school_id, section_id, student_id, day, status)
       values ($1, $2, $3, ${TODAY} + ${offset}, 'present') returning id`;
    const staffIdOf = (uid: string) => insId("select id from staff where user_id = $1", [uid]);
    const rowOf = async <T extends QueryResultRow>(sql: string, params: unknown[] = []) =>
      one(await client.query<T>(sql, params));

    beforeAll(async () => {
      const kind = await insId(
        `insert into staff_kinds (school_id, name, description, codes)
         values ($1, 'Bus attendant', 'Rides the morning bus', array['attendance.see']) returning id`,
        [S1],
      );
      await client.query("insert into auth.users (id, email) values ($1, 'custa@example.test')", [CUSTA]);
      await client.query(
        `insert into staff (school_id, user_id, role, kind_id, full_name, email)
         values ($1, $2, 'teacher', $3, 'Bus Attendant', 'custa@example.test')`,
        [S1, CUSTA, kind],
      );
    });

    it("any teacher marks any Section of her school, and is recorded as the marker", async () => {
      const tsec = await staffIdOf(TSEC);
      await inTx(async (as) => {
        // TSEC teaches only 7-A (secondary) and marks 3-A (primary).
        await as(TSEC);
        const row = await rowOf<{ marked_by: string; marked: boolean }>(
          `insert into attendance (school_id, section_id, student_id, day, status)
           values ($1, $2, $3, ${TODAY}, 'present') returning marked_by, marked_at is not null as marked`,
          [S1, s.secPriA, s.stuPriA],
        );
        expect(row).toEqual({ marked_by: tsec, marked: true });
        await as(TPRI);
        expect(await attempt(markSql(0), [S1, s.secSec, s.stuSec])).toBeNull();
      });
    });

    it("the principal, the office, the counsellor, the admin and a school's own kind neither record nor change it", async () => {
      for (const uid of [P1, OFF, CNS, ADM, CUSTA]) {
        await inTx(async (as) => {
          const todays = await insId(markSql(0), [S1, s.secPriB, s.stuPriB]);
          await as(uid);
          expect((await attempt(markSql(0), [S1, s.secPriA, s.stuPriA]))?.code, uid).toBe("42501");
          const changed = await client.query("update attendance set status = 'absent' where id = $1", [todays]);
          expect(changed.rowCount, uid).toBe(0);
        });
      }
    });

    it("a teacher writes no other school's attendance", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect((await attempt(markSql(0), [S2, s.secS2, s.stuS2]))?.code).toBe("42501");
        const changed = await client.query("update attendance set status = 'absent' where id = $1", [s.attS2]);
        expect(changed.rowCount).toBe(0);
      });
    });

    it("only today and the six days before can be changed, and never a day still to come", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(await hintFrom(markSql(-7), [S1, s.secPriA, s.stuPriA])).toBe("attendance_locked");
        expect(await hintFrom(markSql(1), [S1, s.secPriA, s.stuPriA])).toBe("attendance_future");
        expect(await hintFrom(markSql(-6), [S1, s.secPriA, s.stuPriA])).toBe("no error");
        // The fixture's mark of 1 May 2026, its status and its note alike.
        expect(await hintFrom("update attendance set status = 'absent' where id = $1", [s.attPriA])).toBe(
          "attendance_locked",
        );
        expect(await hintFrom("update attendance set notes = 'late' where id = $1", [s.attPriA])).toBe(
          "attendance_locked",
        );
        // The Rahat team, with no sign-in, can still correct any day.
        await as(null);
        expect(await hintFrom("update attendance set status = 'absent' where id = $1", [s.attPriA])).toBe("no error");
      });
    });

    it("Rahat records who marked it, never the request: a note keeps the marker, a new mark replaces it, the ledger keeps the earlier one", async () => {
      const tpri = await staffIdOf(TPRI);
      const tsec = await staffIdOf(TSEC);
      const p1 = await staffIdOf(P1);
      await inTx(async (as) => {
        await as(TPRI);
        const made = await rowOf<{ id: string; marked_by: string }>(
          `insert into attendance (school_id, section_id, student_id, day, status, marked_by)
           values ($1, $2, $3, ${TODAY}, 'present', $4) returning id, marked_by`,
          [S1, s.secPriA, s.stuPriA, p1],
        );
        expect(made.marked_by).toBe(tpri);
        const markerNow = async () =>
          (await rowOf<{ marked_by: string }>("select marked_by from attendance where id = $1", [made.id])).marked_by;
        await as(TSEC);
        await client.query("update attendance set notes = 'Came at 10' where id = $1", [made.id]);
        expect(await markerNow()).toBe(tpri);
        await client.query("update attendance set marked_by = $2 where id = $1", [made.id, p1]);
        expect(await markerNow()).toBe(tpri);
        await client.query("update attendance set status = 'absent' where id = $1", [made.id]);
        expect(await markerNow()).toBe(tsec);
        await as(null);
        const earlier = await client.query<{ marker: string }>(
          `select payload->>'marked_by' as marker from events
            where entity_type = 'attendance' and entity_id = $1 and action = 'attendance.superseded'`,
          [made.id],
        );
        expect(earlier.rows.map((r) => r.marker)).toContain(tpri);
      });
    });

    it("every kind that ticks seeing attendance reads every Section's in its own school, and no other school's", async () => {
      // The school's own Bus attendant kind ticks it too (#64): ticks are in force.
      for (const uid of [P1, OFF, CNS, ADM, TPRI, TSEC, CUSTA]) {
        const ids = await visibleIds(uid, "attendance");
        expect(ids, uid).toEqual(expect.arrayContaining([s.attPriA, s.attPriB, s.attSec]));
        expect(ids, uid).not.toContain(s.attS2);
      }
      expect(await visibleIds(P2, "attendance")).toEqual([s.attS2]);
    });

    it("Rahat's own housekeeping still reaches every day, and marks nobody", async () => {
      await inTx(async () => {
        // A change made with no one signed in (Rahat's own, as the owner
        // connection is here) reaches a mark however old, and names no marker.
        expect(await hintFrom("update attendance set status = 'absent' where id = $1", [s.attPriA])).toBe("no error");
        expect(await rowOf("select status, marked_by from attendance where id = $1", [s.attPriA])).toEqual({
          status: "absent",
          marked_by: null,
        });
      });
    });

    // Rahat's Undo of a register card puts back "no mark" where a child had
    // none: the one way the signed-in roles remove a mark (20261104210000).
    describe("taking back a fresh mark, for Rahat's Undo (20261104210000)", () => {
      const takeBack = (mark: string) => rowOf<{ said: { outcome: string } }>("select public.take_back_attendance_mark($1) as said", [mark]);
      /** A mark made today where none existed. */
      const freshMark = (status = "absent") =>
        rowOf<{ id: string }>(
          `insert into attendance (school_id, section_id, student_id, day, status)
           values ($1, $2, $3, ${TODAY}, '${status}') returning id`,
          [S1, s.secPriA, s.stuPriA],
        );
      const stillThere = async (id: string) => (await client.query("select 1 from attendance where id = $1", [id])).rowCount === 1;

      it("takes back the person's own fresh mark, and the ledger keeps it with who took it back", async () => {
        const tpri = await staffIdOf(TPRI);
        await inTx(async (as) => {
          await as(TPRI);
          const mark = await freshMark();
          expect((await takeBack(mark.id)).said).toEqual({
            outcome: "taken_back",
            section_id: s.secPriA,
            student_id: s.stuPriA,
            day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          });
          expect(await stillThere(mark.id)).toBe(false);
          await as(null);
          expect(
            await rowOf(
              `select actor_id, payload->>'status' as status from events
                where entity_type = 'attendance' and entity_id = $1 and action = 'attendance.deleted'`,
              [mark.id],
            ),
          ).toEqual({ actor_id: tpri, status: "absent" });
        });
      });

      it("leaves a mark as it is when it was made by someone else, set again, given a note, or replaced an earlier one", async () => {
        await inTx(async (as) => {
          await as(TPRI);
          const mark = await freshMark();
          // Made by someone else: TSEC takes every Section's register too.
          await as(TSEC);
          expect((await takeBack(mark.id)).said).toEqual({ outcome: "changed_since" });
          expect(await stillThere(mark.id)).toBe(true);
        });
        for (const since of ["update attendance set notes = 'Came at 10' where id = $1", "update attendance set status = 'present' where id = $1"]) {
          await inTx(async (as) => {
            // Given a note, or set again (here by the maker herself): the
            // ledger holds the earlier version, so it is not as she made it.
            await as(TPRI);
            const mark = await freshMark();
            await client.query(since, [mark.id]);
            expect((await takeBack(mark.id)).said, since).toEqual({ outcome: "changed_since" });
            expect(await stillThere(mark.id), since).toBe(true);
          });
        }
        await inTx(async (as) => {
          // A mark that replaced an earlier one is put back by marking again,
          // never removed: the earlier version is in the ledger. A note
          // added and taken away again leaves the same trace.
          await as(TPRI);
          const mark = await freshMark("present");
          await client.query("update attendance set status = 'absent' where id = $1", [mark.id]);
          expect((await takeBack(mark.id)).said).toEqual({ outcome: "changed_since" });
          expect(await stillThere(mark.id)).toBe(true);
          // A mark that is not there.
          expect((await takeBack("00000000-0000-0000-0000-0000000000ab")).said).toEqual({ outcome: "gone" });
        });
      });

      it("refuses anyone who does not take the register, another school's mark, and no sign-in", async () => {
        for (const uid of [P1, OFF, CNS, ADM, CUSTA]) {
          await inTx(async (as) => {
            await as(TPRI);
            const mark = await freshMark();
            await as(uid);
            expect((await attempt("select public.take_back_attendance_mark($1)", [mark.id]))?.hint, uid).toBe(
              "attendance_not_yours",
            );
            await as(TPRI);
            expect(await stillThere(mark.id), uid).toBe(true);
          });
        }
        await inTx(async (as) => {
          await as(TPRI);
          expect(await hintFrom("select public.take_back_attendance_mark($1)", [s.attS2])).toBe("attendance_not_yours");
          await as(null);
          expect(await hintFrom("select public.take_back_attendance_mark($1)", [s.attPriA])).toBe("attendance_sign_in");
        });
        expect(
          await rowOf(
            `select has_function_privilege('anon', 'public.take_back_attendance_mark(uuid)', 'execute') as anon,
                    has_function_privilege('authenticated', 'public.take_back_attendance_mark(uuid)', 'execute') as signed_in`,
          ),
        ).toEqual({ anon: false, signed_in: true });
      });

      it("takes back only in the half hour after the mark, and only on a day the register can change", async () => {
        const tpri = await staffIdOf(TPRI);
        await inTx(async (as) => {
          await as(TPRI);
          const mark = await freshMark();
          // Forty minutes ago, written past the guard as the Rahat team would.
          await as(null);
          await client.query("set local session_replication_role = replica");
          await client.query("update attendance set marked_at = now() - interval '40 minutes' where id = $1", [mark.id]);
          const old = await insId(
            `insert into attendance (school_id, section_id, session_id, student_id, day, status, marked_by, marked_at)
             select $1, $2, sec.session_id, $3, ${TODAY} - 7, 'absent', $4, now() from sections sec where sec.id = $2 returning id`,
            [S1, s.secPriA, s.stuPriA, tpri],
          );
          await client.query("set local session_replication_role = origin");
          await as(TPRI);
          expect(await hintFrom("select public.take_back_attendance_mark($1)", [mark.id])).toBe("attendance_take_back_closed");
          expect(await hintFrom("select public.take_back_attendance_mark($1)", [old])).toBe("attendance_locked");
          expect(await stillThere(mark.id)).toBe(true);
          expect(await stillThere(old)).toBe(true);
        });
      });
    });
  });

  // ── Staff presets, the in-charge's Classes, abilities and own details (#225)
  // Migration 20261003120000: every school starts with its kinds' preset post
  // titles and responsibilities; an in-charge leads the whole school or some
  // Classes; the admin gives or takes an ability from one person; a person
  // changes their own name, phone and (to their sign-in) email.
  describe("staff presets, in-charge Classes, abilities and own details (#225)", () => {
    async function hintOf(userId: string, sql: string, params: unknown[]): Promise<string | undefined> {
      try {
        await asUser(userId, (c) => c.query(sql, params));
      } catch (e) {
        return (e as { hint?: string }).hint;
      }
      return undefined;
    }
    const staffOf = async (uid: string, school = S1) =>
      insId("select id from staff where user_id = $1 and school_id = $2", [uid, school]);
    const presetId = async (school: string, key: string) =>
      insId("select id from staff_designations where school_id = $1 and built_in_key = $2", [school, key]);
    const presetVocab = async (school: string, code: string) =>
      insId("select id from vocab where school_id = $1 and domain = 'responsibility' and code = $2", [school, code]);

    it("every school starts with 42 preset post titles and 10 preset responsibilities, each tied to its own school's kind", async () => {
      for (const school of [S1, S2]) {
        const titles = await client.query<{ n: string; tied: string; keys: string }>(
          `select count(*) as n,
                  count(*) filter (where k.school_id = d.school_id) as tied,
                  count(distinct d.built_in_key) as keys
             from staff_designations d left join staff_kinds k on k.id = d.kind_id
            where d.school_id = $1 and d.built_in_key is not null`,
          [school],
        );
        expect(one(titles)).toEqual({ n: "42", tied: "42", keys: "42" });
        const teacher = await client.query<{ name: string; usual_level_from: number | null; usual_level_to: number | null }>(
          `select d.name, d.usual_level_from, d.usual_level_to from staff_designations d
             join staff_kinds k on k.id = d.kind_id
            where d.school_id = $1 and k.built_in_key = 'teacher' order by d.sort_order`,
          [school],
        );
        expect(teacher.rows).toEqual([
          { name: "PGT", usual_level_from: 11, usual_level_to: 12 },
          { name: "TGT", usual_level_from: 6, usual_level_to: 10 },
          { name: "PRT", usual_level_from: 1, usual_level_to: 5 },
          { name: "NTT", usual_level_from: -3, usual_level_to: 0 },
          { name: "PET", usual_level_from: null, usual_level_to: null },
        ]);
        const resp = await client.query<{ code: string; scope: string }>(
          `select code, meta->>'scope' as scope from vocab
            where school_id = $1 and domain = 'responsibility' and meta ? 'built_in_key' order by sort_order`,
          [school],
        );
        // Nine since #225, and Section allotment (the start-of-year reshuffle,
        // a teacher's responsibility; the owner, 3 October 2026) since #64.
        expect(resp.rows.length).toBe(10);
        expect(resp.rows.find((r) => r.code === "in_charge")?.scope).toBe("classes");
        expect(resp.rows.find((r) => r.code === "section_allotment")?.scope).toBe("classes");
      }
      // Class teacher stays Rahat's one global code, never a school's copy.
      const ct = await client.query("select 1 from vocab where code = 'class_teacher' and school_id is not null");
      expect(ct.rowCount).toBe(0);
    });

    it("seeding again changes nothing, a hand-typed title with a preset's name becomes the preset, and a stopped one stays stopped", async () => {
      await client.query("begin");
      try {
        await client.query("delete from staff_designations where school_id = $1 and built_in_key = 'tgt'", [S1]);
        const typed = await insId("insert into staff_designations (school_id, name) values ($1, 'tgt') returning id", [S1]);
        await client.query("update staff_designations set archived_at = now() where school_id = $1 and built_in_key = 'prt'", [S1]);
        await client.query("select public.seed_default_staff_designations($1)", [S1]);
        await client.query("select public.seed_default_staff_designations($1)", [S1]);
        const row = one(
          await client.query<{ built_in_key: string; kind: string; usual_level_from: number }>(
            `select d.built_in_key, k.built_in_key as kind, d.usual_level_from from staff_designations d
               join staff_kinds k on k.id = d.kind_id where d.id = $1`,
            [typed],
          ),
        );
        expect(row).toEqual({ built_in_key: "tgt", kind: "teacher", usual_level_from: 6 });
        const counts = one(
          await client.query<{ n: string; prt_live: string }>(
            `select count(*) filter (where built_in_key is not null) as n,
                    count(*) filter (where built_in_key = 'prt' and archived_at is null) as prt_live
               from staff_designations where school_id = $1`,
            [S1],
          ),
        );
        expect(counts).toEqual({ n: "42", prt_live: "0" });
      } finally {
        await client.query("rollback");
      }
    });

    it("the admin renames and stops using a preset title but never changes its key; nobody else writes titles", async () => {
      const tgt = await presetId(S1, "tgt");
      const renamed = await asUser(ADM, (c) =>
        c.query("update staff_designations set name = 'Trained Graduate Teacher', archived_at = now() where id = $1", [tgt]),
      );
      expect(renamed.rowCount).toBe(1);
      expect(await hintOf(ADM, "update staff_designations set built_in_key = 'pgt2' where id = $1", [tgt])).toBe(
        "designation_key_fixed",
      );
      for (const uid of [P1, OFF, TPRI]) {
        const r = await asUser(uid, (c) => c.query("update staff_designations set name = 'X' where id = $1", [tgt]));
        expect(r.rowCount, uid).toBe(0);
      }
      await expect(
        asUser(ADM, (c) =>
          c.query("update staff_designations set usual_level_from = 9, usual_level_to = 3 where id = $1", [tgt]),
        ),
      ).rejects.toThrow(/staff_designations_usual_levels_check/);
    });

    it("a preset responsibility is renamed or stopped, never recoded or deleted; a stopped one is not given again", async () => {
      const exam = await presetVocab(S1, "examination_duty");
      const r = await asUser(ADM, (c) => c.query("update vocab set label = 'Exam duty' where id = $1", [exam]));
      expect(r.rowCount).toBe(1);
      expect(await hintOf(ADM, "update vocab set code = 'exam' where id = $1", [exam])).toBe("responsibility_key_fixed");
      expect(await hintOf(ADM, "update vocab set meta = '{}'::jsonb where id = $1", [exam])).toBe("responsibility_key_fixed");
      expect(await hintOf(ADM, "delete from vocab where id = $1", [exam])).toBe("responsibility_preset_kept");
      const tpri = await staffOf(TPRI);
      await inTx(async (as) => {
        await as(ADM);
        await client.query("update vocab set archived_at = now() where id = $1", [exam]);
        expect(
          (await attempt(
            "insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, 'examination_duty', '2026-04-01')",
            [S1, tpri],
          ))?.hint,
        ).toBe("responsibility_retired");
      });
    });

    it("an in-charge leads the whole school or a set of this school's Classes, fixed once given", async () => {
      const p1 = await staffOf(P1);
      await inTx(async (as) => {
        await as(ADM);
        const ins = (ids: string[] | null, one_level: string | null = null) =>
          attempt(
            `insert into responsibility_assignments (school_id, staff_id, code, class_level_ids, class_level_id, valid_from)
             values ($1, $2, 'in_charge', $3, $4, '2026-04-01')`,
            [S1, p1, ids, one_level],
          );
        expect(await ins(null)).toBeNull();
        expect((await ins([s.lvlS2]))?.hint).toBe("responsibility_class_unknown");
        expect((await ins([s.lvl3, s.lvl3]))?.hint).toBe("responsibility_class_unknown");
        expect((await ins([]))?.hint).toBe("responsibility_class_unknown");
      });
      await inTx(async (as) => {
        await as(ADM);
        const made = one(
          await client.query<{ id: string; class_level_ids: string[] }>(
            `insert into responsibility_assignments (school_id, staff_id, code, class_level_id, valid_from)
             values ($1, $2, 'in_charge', $3, '2026-04-01') returning id, class_level_ids`,
            [S1, p1, s.lvl3],
          ),
        );
        expect(made.class_level_ids).toEqual([s.lvl3]);
        expect(
          (await attempt("update responsibility_assignments set class_level_ids = $2 where id = $1", [made.id, [s.lvl3, s.lvl7]]))?.hint,
        ).toBe("responsibility_moves");
      });
    });

    it("the admin gives an ability to one person or takes one away, for the school, some Classes or a Section, and is recorded as its author", async () => {
      const tpri = await staffOf(TPRI);
      const adm = await staffOf(ADM);
      await inTx(async (as) => {
        await as(ADM);
        const add = (code: string, given: boolean, scope: string, ids: string[] | null, section: string | null, staff = tpri) =>
          attempt(
            `insert into staff_abilities (school_id, staff_id, code, given, scope, class_level_ids, section_id, valid_from, created_by)
             values ($1, $2, $3, $4, $5, $6, $7, '2026-04-01', $8)`,
            [S1, staff, code, given, scope, ids, section, tpri],
          );
        expect(await add("health.manage", true, "school", null, null)).toBeNull();
        expect(await add("pupils.details", false, "section", null, s.secPriA)).toBeNull();
        expect(await add("marks.see_published", true, "classes", [s.lvl3, s.lvl7], null)).toBeNull();
        const authors = await client.query<{ created_by: string }>(
          "select distinct created_by from staff_abilities where staff_id = $1",
          [tpri],
        );
        expect(authors.rows).toEqual([{ created_by: adm }]);
        expect((await add("health.manage", true, "school", null, s.secPriA))?.message).toMatch(/staff_abilities_scope_shape/);
        expect((await add("health.manage", true, "classes", [], null))?.message).toMatch(/staff_abilities_scope_shape/);
        expect((await add("setup.manage", true, "school", null, null))?.message).toMatch(/staff_abilities/);
        expect((await add("fly.planes", true, "school", null, null))?.message).toMatch(/staff_abilities_code_known/);
        expect((await add("health.manage", true, "classes", [s.lvlS2], null))?.hint).toBe("ability_class_unknown");
        expect((await add("health.manage", true, "section", null, s.secS2))?.message).toMatch(/foreign key/i);
        expect((await add("health.manage", true, "school", null, null, adm))?.hint).toBe("ability_not_for_admin");
      });
      for (const uid of [P1, OFF, TPRI]) {
        await expect(
          asUser(uid, (c) =>
            c.query(
              "insert into staff_abilities (school_id, staff_id, code, given, valid_from) values ($1, $2, 'health.manage', true, '2026-04-01')",
              [S1, tpri],
            ),
          ),
          uid,
        ).rejects.toThrow(/row-level security/i);
      }
      await expect(
        asUser(P2, (c) =>
          c.query(
            "insert into staff_abilities (school_id, staff_id, code, given, valid_from) values ($1, $2, 'health.manage', true, '2026-04-01')",
            [S1, tpri],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
    });

    it("a person reads their own abilities and the admin reads all; nobody else, and no other school", async () => {
      const tpri = await staffOf(TPRI);
      const tsec = await staffOf(TSEC);
      await client.query("begin");
      try {
        const a = await insId(
          "insert into staff_abilities (school_id, staff_id, code, given, valid_from) values ($1, $2, 'health.manage', true, '2026-04-01') returning id",
          [S1, tpri],
        );
        const b = await insId(
          "insert into staff_abilities (school_id, staff_id, code, given, valid_from) values ($1, $2, 'marks.see_published', false, '2026-04-01') returning id",
          [S1, tsec],
        );
        const seen = async (uid: string) => {
          await client.query("savepoint look");
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: uid, role: "authenticated" }),
          ]);
          const r = await client.query<{ id: string }>("select id from staff_abilities order by id");
          await client.query("rollback to savepoint look");
          return r.rows.map((x) => x.id);
        };
        expect(await seen(TPRI)).toEqual([a]);
        expect(await seen(TSEC)).toEqual([b]);
        expect((await seen(ADM)).sort()).toEqual([a, b].sort());
        for (const uid of [P1, OFF, CNS, P2, GPAR, PAR]) expect(await seen(uid), uid).toEqual([]);
      } finally {
        await client.query("rollback");
      }
      for (const role of ["anon", "service_role"]) await expectDenied(role, "select * from staff_abilities");
    });

    it("an ability ends once and otherwise never changes, and is never deleted", async () => {
      const tpri = await staffOf(TPRI);
      await inTx(async (as) => {
        const id = await insId(
          "insert into staff_abilities (school_id, staff_id, code, given, valid_from) values ($1, $2, 'health.manage', true, '2026-04-01') returning id",
          [S1, tpri],
        );
        await as(ADM);
        expect(await attempt("update staff_abilities set note = 'Medical room' where id = $1", [id])).toBeNull();
        expect(await attempt("update staff_abilities set valid_to = '2026-09-30' where id = $1", [id])).toBeNull();
        expect((await attempt("update staff_abilities set valid_to = '2026-10-31' where id = $1", [id]))?.hint).toBe(
          "ability_is_dated",
        );
        expect((await attempt("update staff_abilities set code = 'marks.see_published' where id = $1", [id]))?.hint).toBe("ability_moves");
        expect((await attempt("delete from staff_abilities where id = $1", [id]))?.message).toMatch(/permission denied/i);
      });
    });

    it("a person who never signs in holds no abilities", async () => {
      await inTx(async (as) => {
        const support = await insId("select id from staff_kinds where school_id = $1 and built_in_key = 'support'", [S1]);
        const guard = await insId(
          "insert into staff (school_id, kind_id, role, full_name) values ($1, $2, 'custom', 'Night watchman') returning id",
          [S1, support],
        );
        await as(ADM);
        expect(
          (await attempt(
            "insert into staff_abilities (school_id, staff_id, code, given, valid_from) values ($1, $2, 'health.manage', true, '2026-04-01')",
            [S1, guard],
          ))?.hint,
        ).toBe("ability_no_sign_in");
      });
    });

    it("a person changes their own name and phone, and their email only to the address they sign in with", async () => {
      const tsec = await staffOf(TSEC);
      await inTx(async (as) => {
        await as(TPRI);
        const mine = await client.query(
          "update staff set full_name = 'Tara Teacher', phone = '919876543210' where user_id = $1 and school_id = $2",
          [TPRI, S1],
        );
        expect(mine.rowCount).toBe(1);
        expect(
          (await attempt("update staff set email = 'someone@else.test' where user_id = $1 and school_id = $2", [TPRI, S1]))?.hint,
        ).toBe("staff_email_not_sign_in");
        expect(
          await attempt("update staff set email = 'tpri@example.test' where user_id = $1 and school_id = $2", [TPRI, S1]),
        ).toBeNull();
        expect((await attempt("update staff set phone = 'call me' where user_id = $1 and school_id = $2", [TPRI, S1]))?.message).toMatch(
          /staff_phone_check/,
        );
        expect(
          (await attempt("update staff set kind_id = kind_id, left_on = '2026-05-01' where user_id = $1 and school_id = $2", [TPRI, S1]))
            ?.message,
        ).toMatch(/only an admin/i);
        const theirs = await client.query("update staff set full_name = 'Renamed' where id = $1", [tsec]);
        expect(theirs.rowCount).toBe(0);
      });
    });

    it("staff who have left hold nothing: my_staff_id stops the day after their last day", async () => {
      const tsec = await staffOf(TSEC);
      const tpri = await staffOf(TPRI);
      await inTx(async (as) => {
        await client.query(
          "update staff set left_on = ((now() at time zone 'Asia/Kolkata')::date - 1) where id = $1",
          [tsec],
        );
        await as(TSEC);
        expect(one(await client.query<{ id: string | null }>("select public.my_staff_id($1) as id", [S1])).id).toBeNull();
        await as(TPRI);
        expect(one(await client.query<{ id: string | null }>("select public.my_staff_id($1) as id", [S1])).id).toBe(tpri);
      });
    });

    it("school_exists says whether a school address exists, and nothing else", async () => {
      const answer = await asUser(TPRI, (c) =>
        c.query<{ other: boolean; nowhere: boolean }>("select public.school_exists('s2') as other, public.school_exists('no-such-school') as nowhere"),
      );
      expect(one(answer)).toEqual({ other: true, nowhere: false });
      await expectDenied("anon", "select public.school_exists('s2')");
    });
  });

  // ── The access rule in force (#64, #186) ───────────────────────────────────
  // Migration 20261003180000: a kind's ticks, a person's abilities and their
  // responsibilities decide who sees and changes children's attendance,
  // tests, marks and health; the hidden split no longer decides marks
  // (docs/school-architecture.md part 13; docs/staff-kinds.md).
  describe("the access rule in force (#64)", () => {
    const VP = "00000000-6464-6464-6464-000000000001"; // Principal kind, in charge of Class III only
    const MED = "00000000-6464-6464-6464-000000000002"; // Medical kind (a nurse)
    const ACC = "00000000-6464-6464-6464-000000000003"; // Accounts kind
    const HOD = "00000000-6464-6464-6464-000000000004"; // Teacher, head of the English department, teaches nothing
    const EXM = "00000000-6464-6464-6464-000000000005"; // Teacher, examination in-charge, teaches nothing
    const CT3 = "00000000-6464-6464-6464-000000000006"; // Teacher, Class teacher of 3-A, teaches nothing
    const LEFT = "00000000-6464-6464-6464-000000000007"; // Teacher of English for 3-A whose last day was yesterday
    const ALLOT = "00000000-6464-6464-6464-000000000008"; // Teacher holding Section allotment for Class VII
    const fx = {} as { maths: string; mathsPriA: string; asmMaths: string; mrkMaths: string };

    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    const staffOf = (uid: string) => insId("select id from staff where user_id = $1 and school_id = $2", [uid, S1]);
    const kindOf = (key: string) =>
      insId("select id from staff_kinds where school_id = $1 and built_in_key = $2", [S1, key]);
    /** Inside inTx: the ids the current role reads from a table. */
    const idsNow = async (table: string) =>
      (await client.query<{ id: string }>(`select id from ${table}`)).rows.map((r) => r.id);
    const rowOf = async <T extends QueryResultRow>(sql: string, params: unknown[] = []) =>
      one(await client.query<T>(sql, params));
    const codesOf = async (uid: string) =>
      one(await asUser(uid, (c) => c.query<{ c: string[] }>("select my_codes($1) as c", [S1]))).c;

    async function onKind(uid: string, key: string, label: string): Promise<string> {
      await client.query("insert into auth.users (id, email) values ($1, $2)", [uid, `${label}@example.test`]);
      return insId(
        `insert into staff (school_id, user_id, role, kind_id, full_name, email)
         values ($1, $2, 'custom', $3, $4, $5) returning id`,
        [S1, uid, await kindOf(key), label, `${label}@example.test`],
      );
    }
    async function responsibility(uid: string, code: string, extra: Record<string, unknown>): Promise<void> {
      await client.query(
        `insert into responsibility_assignments (school_id, staff_id, code, section_id, subject_id, class_level_ids, valid_from)
         values ($1, $2, $3, $4, $5, $6, '2026-04-01')`,
        [S1, await staffOf(uid), code, extra.section ?? null, extra.subject ?? null, extra.classes ?? null],
      );
    }

    beforeAll(async () => {
      await onKind(VP, "principal", "vp");
      await onKind(MED, "medical", "med");
      await onKind(ACC, "accounts", "acc");
      await addStaff(HOD, S1, "teacher", "hod");
      await addStaff(EXM, S1, "teacher", "exm");
      await addStaff(CT3, S1, "teacher", "ct3");
      await addStaff(LEFT, S1, "teacher", "left");
      await addStaff(ALLOT, S1, "teacher", "allot");
      await responsibility(VP, "in_charge", { classes: [s.lvl3] });
      await responsibility(HOD, "head_of_department", { subject: s.subjS1 });
      await responsibility(EXM, "examination_in_charge", {});
      await responsibility(CT3, "class_teacher", { section: s.secPriA });
      await responsibility(ALLOT, "section_allotment", { classes: [s.lvl7] });
      await client.query(
        `insert into teaching_assignments (school_id, staff_id, teaching_group_id, valid_from)
         values ($1, $2, $3, '2026-04-01')`,
        [S1, await staffOf(LEFT), s.grpPriA],
      );
      await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1`, [LEFT]);
      // Drawing for the whole of Class III, with a published test in 3-A: a
      // second subject for the head of English to be kept out of.
      fx.maths = await insId("insert into subjects (school_id, name) values ($1, 'Drawing') returning id", [S1]);
      await client.query(
        `insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to)
         values ($1, $2, $3, $4, 'whole_section')`,
        [S1, s.sess1, s.lvl3, fx.maths],
      );
      fx.mathsPriA = await groupOf(s.secPriA, fx.maths);
      fx.asmMaths = await insAssessment(S1, fx.mathsPriA);
      fx.mrkMaths = await insMark(S1, fx.asmMaths, s.stuPriA);
      await client.query("update assessments set published_at = now() where id = $1", [fx.asmMaths]);
    });

    it("Rahat's ten kinds hold the new ticks and reach in every school, as the catalogue says", async () => {
      for (const school of [S1, S2]) {
        const rows = await client.query<{ built_in_key: string; codes: string[]; reach: string }>(
          "select built_in_key, codes, reach from staff_kinds where school_id = $1 and built_in_key is not null",
          [school],
        );
        expect(rows.rows).toHaveLength(DEFAULT_KINDS.length);
        for (const k of DEFAULT_KINDS) {
          const row = rows.rows.find((r) => r.built_in_key === k.key);
          expect([...(row?.codes ?? [])].sort(), k.key).toEqual([...k.codes].sort());
          expect(row?.reach, k.key).toBe(k.reach);
        }
      }
      // The codes it replaced are no longer accepted since the tidy-up.
      expect(one(await client.query<{ ok: boolean }>("select permission_code_is_known('health.read') as ok")).ok).toBe(false);
      // And the older checks the rebuilt rules replaced are gone.
      const gone = await client.query(
        `select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and proname in ('in_division', 'may_change_child', 'sees_every_child', 'has_original_kind', 'is_teacher_in')`,
      );
      expect(gone.rows).toEqual([]);
    });

    it("the hidden primary/secondary split is gone (20261004120000)", async () => {
      // No table or view in public carries it.
      const columns = await client.query(
        "select table_name from information_schema.columns where table_schema = 'public' and column_name = 'division'",
      );
      expect(columns.rows).toEqual([]);
      // Nor do the functions that worked it out and carried it.
      const fns = await client.query(
        `select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and proname in ('derive_division', 'class_levels_set_division', 'class_levels_division_follows',
                            'sections_division_follows_records', 'schools_current_session_divisions',
                            'student_division_follows')`,
      );
      expect(fns.rows).toEqual([]);
      // class_roster still lists every open place of the school, for a member
      // of staff who reaches none of the children's details.
      const open = (
        await client.query<{ id: string }>("select id from enrollments where school_id = $1 and valid_to is null", [S1])
      ).rows.map((r) => r.id);
      expect(open.length).toBeGreaterThan(0);
      const roster = await asUser(ACC, (c) =>
        c.query<{ enrollment_id: string }>("select enrollment_id from class_roster"),
      );
      expect(roster.rows.map((r) => r.enrollment_id).sort()).toEqual([...open].sort());
    });

    it("what each person holds anywhere in the school", async () => {
      expect(await codesOf(ADM)).toEqual(["setup.manage", "staff.manage"]);
      expect(await codesOf(ACC)).toEqual(["fees.manage"]);
      expect(await codesOf(MED)).toEqual(["health.manage"]);
      // Every Teacher tick (she is also a Class teacher since the step-4b block,
      // which brings the published marks of her Section).
      expect(await codesOf(TPRI)).toEqual(expect.arrayContaining([...DEFAULT_KINDS.find((k) => k.key === "teacher")!.codes]));
      // A responsibility brings what it needs: the head of department sees
      // published marks; Section allotment puts children into Sections.
      expect(await codesOf(HOD)).toContain("marks.see_published");
      expect(await codesOf(ALLOT)).toContain("pupils.place");
      expect(await codesOf(TPRI)).not.toContain("pupils.place");
      expect(await codesOf(LEFT)).toEqual([]);
      expect(await codesOf(P2)).toEqual([]);
    });

    it("a test's marks are its teacher's own until published; then the principal, office, counsellor and admin see them, and nobody changes them", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const test = await rowOf<{ id: string; published_at: string | null }>(
          "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, 'Spelling', 20, '2026-05-10') returning id, published_at",
          [S1, s.grpPriA],
        );
        expect(test.published_at).toBeNull();
        const mark = await rowOf<{ id: string }>(
          "insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 15) returning id",
          [S1, test.id, s.stuPriA],
        );
        for (const uid of [P1, OFF, CNS, ADM, CT3, VP, EXM, HOD]) {
          await as(uid);
          expect(await idsNow("assessments"), uid).not.toContain(test.id);
          expect(await idsNow("marks"), uid).not.toContain(mark.id);
        }
        // Only the group's teacher publishes it.
        for (const uid of [P1, ADM, TSEC]) {
          await as(uid);
          const tried = await client.query("update assessments set published_at = now() where id = $1", [test.id]);
          expect(tried.rowCount, uid).toBe(0);
        }
        await as(TPRI);
        const published = await rowOf<{ published_by: string; on: boolean }>(
          "update assessments set published_at = '2000-01-01' where id = $1 returning published_by, published_at > now() - interval '1 minute' as on",
          [test.id],
        );
        expect(published).toEqual({ published_by: await staffOf(TPRI), on: true });
        for (const uid of [P1, OFF, CNS, ADM, CT3, VP, EXM, HOD]) {
          await as(uid);
          expect(await idsNow("assessments"), uid).toContain(test.id);
          expect(await idsNow("marks"), uid).toContain(mark.id);
        }
        // Published, it is frozen: unpublish to correct it.
        await as(TPRI);
        expect(await hintFrom("update marks set obtained_marks = 16 where id = $1", [mark.id])).toBe("mark_published");
        expect(await hintFrom("delete from marks where id = $1", [mark.id])).toBe("mark_published");
        expect(
          await hintFrom("insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 1)", [
            S1,
            test.id,
            s.stuPriA,
          ]),
        ).toBe("mark_published");
        expect(await hintFrom("update assessments set max_marks = 25 where id = $1", [test.id])).toBe("test_published");
        await client.query("update assessments set published_at = null where id = $1", [test.id]);
        expect(await hintFrom("update marks set obtained_marks = 16 where id = $1", [mark.id])).toBe("no error");
        await as(P1);
        expect(await idsNow("marks")).not.toContain(mark.id);
        // Nobody else changes a mark, published or not.
        for (const uid of [P1, OFF, CNS, ADM, CT3, VP, EXM]) {
          await as(uid);
          const tried = await client.query("update marks set obtained_marks = 1 where id = $1", [s.mrkPriA]);
          expect(tried.rowCount, uid).toBe(0);
        }
      });
    });

    it("a test starts unpublished, is shared with parents only once published, and unpublishing withdraws the share", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(
          await hintFrom(
            "insert into assessments (school_id, teaching_group_id, name, max_marks, published_at) values ($1, $2, 'Early', 10, now())",
            [S1, s.grpPriA],
          ),
        ).toBe("test_starts_unpublished");
        const test = await rowOf<{ id: string }>(
          "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, 'Shared', 20, '2026-05-11') returning id",
          [S1, s.grpPriA],
        );
        await client.query("insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, 18)", [
          S1,
          test.id,
          s.stuPriA,
        ]);
        expect(await hintFrom("update assessments set shared_with_parents_at = now() where id = $1", [test.id])).toBe(
          "share_needs_publish",
        );
        const parentSees = async () =>
          (
            await client.query<{ test_id: string; obtained_marks: string }>(
              "select test_id, obtained_marks::text from parent_child_marks($1)",
              [s.stuPriA],
            )
          ).rows;
        await client.query("update assessments set published_at = now() where id = $1", [test.id]);
        await as(GPAR);
        expect((await parentSees()).map((r) => r.test_id)).not.toContain(test.id);
        await as(TPRI);
        const shared = await rowOf<{ shared_by: string }>(
          "update assessments set shared_with_parents_at = now() where id = $1 returning shared_by",
          [test.id],
        );
        expect(shared.shared_by).toBe(await staffOf(TPRI));
        await as(GPAR);
        expect(await parentSees()).toContainEqual({ test_id: test.id, obtained_marks: "18.00" });
        // Another family's parent, and the staff, read nothing through it.
        for (const uid of [GPAR2, GPAR3, P1]) {
          await as(uid);
          expect(await parentSees(), uid).toEqual([]);
        }
        await as(TPRI);
        const withdrawn = await rowOf<{ shared: string | null }>(
          "update assessments set published_at = null where id = $1 returning shared_with_parents_at as shared",
          [test.id],
        );
        expect(withdrawn.shared).toBeNull();
        await as(GPAR);
        expect((await parentSees()).map((r) => r.test_id)).not.toContain(test.id);
      });
    });

    it("a Class teacher sees her Section's children's published marks in every subject, and changes none", async () => {
      const marks = await visibleIds(CT3, "marks");
      expect(marks).toEqual(expect.arrayContaining([s.mrkPubPriA, fx.mrkMaths]));
      expect(marks).not.toContain(s.mrkPriA);
      expect(marks).not.toContain(s.mrkPubSec);
      const tried = await asUser(CT3, (c) => c.query("update marks set obtained_marks = 1 where id = $1", [s.mrkPriA]));
      expect(tried.rowCount).toBe(0);
    });

    it("an in-charge of Class III sees what the principal sees, for Class III only", async () => {
      const marks = await visibleIds(VP, "marks");
      expect(marks).toEqual(expect.arrayContaining([s.mrkPubPriA, fx.mrkMaths]));
      expect(marks).not.toContain(s.mrkPubSec);
      expect(await visibleIds(VP, "student_health")).toContain(s.shPriA);
      const att = await visibleIds(VP, "attendance");
      expect(att).toEqual(expect.arrayContaining([s.attPriA, s.attPriB]));
      expect(att).not.toContain(s.attSec);
      await expect(
        asUser(VP, (c) =>
          c.query("insert into student_health (school_id, student_id, blood_group) values ($1, $2, 'A+')", [S1, s.stuSec]),
        ),
      ).rejects.toThrow(/row-level security/i);
      // The principal, in charge of nothing, sees every Class.
      expect(await visibleIds(P1, "marks")).toEqual(expect.arrayContaining([s.mrkPubPriA, s.mrkPubSec, fx.mrkMaths]));
    });

    it("the head of a subject sees its published marks in every Section, the examination in-charge sees every published mark", async () => {
      const hod = await visibleIds(HOD, "marks");
      expect(hod).toEqual(expect.arrayContaining([s.mrkPubPriA, s.mrkPubSec]));
      expect(hod).not.toContain(fx.mrkMaths);
      expect(hod).not.toContain(s.mrkPriA);
      const exm = await visibleIds(EXM, "marks");
      expect(exm).toEqual(expect.arrayContaining([s.mrkPubPriA, s.mrkPubSec, fx.mrkMaths]));
      expect(exm).not.toContain(s.mrkSec);
      expect(exm).not.toContain(s.mrkPubS2);
    });

    it("health: the child's teacher, the principal, counsellor and nurse see and record it; the admin sees it; the office and the accountant do not; nobody deletes it", async () => {
      for (const uid of [TPRI, P1, CNS, MED]) {
        await inTx(async (as) => {
          await as(uid);
          expect(await idsNow("student_health"), uid).toContain(s.shPriA);
          const upd = await client.query("update student_health set notes = 'checked' where id = $1", [s.shPriA]);
          expect(upd.rowCount, uid).toBe(1);
        });
      }
      for (const uid of [TSEC, OFF, ACC, EXM]) {
        expect(await visibleIds(uid, "student_health"), uid).toEqual([]);
      }
      expect(await visibleIds(ADM, "student_health")).toContain(s.shPriA);
      for (const uid of [P1, ADM, MED]) {
        await expect(
          asUser(uid, (c) => c.query("delete from student_health where id = $1", [s.shPriA])),
          uid,
        ).rejects.toThrow(/permission denied for table student_health/i);
      }
    });

    it("attendance: any teacher takes any Section's; the principal, office, counsellor and admin see it and take none; the nurse and accountant see none", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(
          await attempt(
            `insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, ${TODAY}, 'present')`,
            [S1, s.secSec, s.stuSec],
          ),
        ).toBeNull();
      });
      for (const uid of [P1, OFF, CNS, ADM]) {
        expect(await visibleIds(uid, "attendance"), uid).toEqual(expect.arrayContaining([s.attPriA, s.attSec]));
        await expect(
          asUser(uid, (c) =>
            c.query(
              `insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, ${TODAY}, 'present')`,
              [S1, s.secSec, s.stuSec],
            ),
          ),
          uid,
        ).rejects.toThrow(/row-level security/i);
      }
      for (const uid of [MED, ACC]) {
        expect(await visibleIds(uid, "attendance"), uid).toEqual([]);
      }
    });

    it("an ability given reaches where it is given, from its day; one taken away wins over the kind's tick", async () => {
      await inTx(async (as) => {
        const give = (uid: string, code: string, given: boolean, scope: string, where: unknown[], from: string, to: string | null = null) =>
          staffOf(uid).then((who) =>
            client.query(
              `insert into staff_abilities (school_id, staff_id, code, given, scope, class_level_ids, section_id, valid_from, valid_to)
               values ($1, $2, $3, $4, $5, $6, $7, ${from}, ${to ?? "null"})`,
              [S1, who, code, given, scope, ...where],
            ),
          );
        await as(ADM);
        // Health for 3-A to the teacher of 7-A; not yet for one that starts tomorrow.
        await give(TSEC, "health.manage", true, "section", [null, s.secPriA], TODAY);
        await give(OFF, "health.manage", true, "school", [null, null], `${TODAY} + 1`);
        // Health of 3-A taken from its own teacher; an older take-away that has
        // ended does nothing.
        await give(TPRI, "health.manage", false, "section", [null, s.secPriA], TODAY);
        await give(CNS, "health.manage", false, "school", [null, null], "'2026-04-01'", `${TODAY} - 1`);
        // The office no longer sees Class VII's attendance.
        await give(OFF, "attendance.see", false, "classes", [[s.lvl7], null], TODAY);
        // The accountant takes Class III's register.
        await give(ACC, "attendance.mark", true, "classes", [[s.lvl3], null], TODAY);

        await as(TSEC);
        expect(await idsNow("student_health")).toContain(s.shPriA);
        expect(
          await attempt("insert into student_health (school_id, student_id, blood_group) values ($1, $2, 'A+')", [S1, s.stuPriB]),
        ).toMatchObject({ message: expect.stringMatching(/row-level security/i) });
        await as(OFF);
        expect(await idsNow("student_health")).toEqual([]);
        const att = await idsNow("attendance");
        expect(att).toContain(s.attPriA);
        expect(att).not.toContain(s.attSec);
        await as(TPRI);
        expect(await idsNow("student_health")).not.toContain(s.shPriA);
        expect((await rowOf<{ c: string[] }>("select codes_for_child($1, $2) as c", [S1, s.stuPriA])).c).not.toContain(
          "health.manage",
        );
        await as(CNS);
        expect(await idsNow("student_health")).toContain(s.shPriA);
        // Given a register, the accountant is held to the same seven days and
        // recorded as its marker.
        await as(ACC);
        expect(
          await hintFrom(
            `insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, ${TODAY} + 1, 'present')`,
            [S1, s.secPriA, s.stuPriA],
          ),
        ).toBe("attendance_future");
        const marked = await rowOf<{ marked_by: string }>(
          `insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, ${TODAY}, 'present') returning marked_by`,
          [S1, s.secPriA, s.stuPriA],
        );
        expect(marked.marked_by).toBe(await staffOf(ACC));
        expect(
          await attempt(
            `insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, ${TODAY}, 'present')`,
            [S1, s.secSec, s.stuSec],
          ),
        ).toMatchObject({ message: expect.stringMatching(/row-level security/i) });
      });
    });

    it("a member of staff whose last day has passed gets nothing: no school, staff list or lists, no ledger line; only their own staff row (#307)", async () => {
      for (const table of ["marks", "assessments", "attendance", "student_health"]) {
        expect(await visibleIds(LEFT, table), table).toEqual([]);
      }
      // is_member() still answers true on purpose (the owner's option (a),
      // 26 October 2026); no rule that matters asks it alone any more.
      const who = one(
        await asUser(LEFT, (c) =>
          c.query<{ staff: boolean; member: boolean; teaches: boolean }>(
            "select is_school_staff($1) as staff, is_member($1) as member, teaches_group($2) as teaches",
            [S1, s.grpPriA],
          ),
        ),
      );
      expect(who).toEqual({ staff: false, member: true, teaches: false });
      expect(await visibleIds(LEFT, "schools")).toEqual([]);
      expect(await visibleIds(LEFT, "staff")).toEqual([await staffOf(LEFT)]);
      const lists = one(
        await asUser(LEFT, (c) =>
          c.query<{ school: number; rahat: number }>(
            "select count(*) filter (where school_id = $1)::int as school, count(*) filter (where school_id is null)::int as rahat from vocab",
            [S1],
          ),
        ),
      );
      expect(lists.school).toBe(0);
      expect(lists.rahat).toBeGreaterThan(0);
      await expect(
        asUser(LEFT, (c) =>
          c.query(
            `insert into attendance (school_id, section_id, student_id, day, status) values ($1, $2, $3, ${TODAY}, 'present')`,
            [S1, s.secPriA, s.stuPriA],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
      await expect(
        asUser(LEFT, (c) =>
          c.query("insert into events (school_id, entity_type, action) values ($1, 'student', 'student.updated')", [S1]),
        ),
      ).rejects.toThrow(/row-level security/i);
      // What the app still needs to say goodbye: their own school, by name, and
      // that their last day has passed.
      const mine = await asUser(LEFT, (c) =>
        c.query<{ school_id: string; slug: string; name: string; role: string; has_left: boolean; left_yesterday: boolean }>(
          `select school_id, slug, name, role, has_left, left_on = ${TODAY} - 1 as left_yesterday from my_schools()`,
        ),
      );
      expect(mine.rows).toEqual([
        { school_id: S1, slug: "s1", name: "School One", role: "teacher", has_left: true, left_yesterday: true },
      ]);
    });

    it("on their last day a member of staff still reads the school, its staff and its lists; my_schools lists every school a person works at (#312)", async () => {
      await inTx(async (as) => {
        await client.query(`update staff set left_on = ${TODAY} where user_id = $1`, [LEFT]);
        await as(LEFT);
        expect(await idsNow("schools")).toEqual([S1]);
        expect((await idsNow("staff")).length).toBeGreaterThan(1);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from vocab where school_id = $1", [S1])).n).toBeGreaterThan(0);
        expect(
          await attempt("insert into events (school_id, entity_type, action) values ($1, 'student', 'student.updated')", [S1]),
        ).toBeNull();
        expect(one(await client.query<{ has_left: boolean }>("select has_left from my_schools()")).has_left).toBe(false);

        // One person on the staff of two schools sees both, each with their
        // own account kind there, and nobody else's.
        await as(null);
        await client.query(
          "insert into staff (school_id, user_id, role, full_name, email) values ($1, $2, 'office', 'tpri', 'tpri@example.test')",
          [S2, TPRI],
        );
        await as(TPRI);
        const both = await client.query<{ school_id: string; role: string; has_left: boolean }>(
          "select school_id, role, has_left from my_schools()",
        );
        expect(both.rows).toEqual([
          { school_id: S1, role: "teacher", has_left: false },
          { school_id: S2, role: "office", has_left: false },
        ]);
      });
      // Nobody signed in may ask at all.
      await client.query("begin");
      try {
        await client.query("set local role anon");
        await expect(client.query("select * from public.my_schools()")).rejects.toThrow(/permission denied/i);
      } finally {
        await client.query("rollback");
      }
    });

    it("a child's details and family are read through the rule: each part only to whoever it reaches, no row for a stranger", async () => {
      await inTx(async (as) => {
        await client.query(
          "update students set date_of_birth = '2018-01-02', father_name = 'Dad A', mother_name = 'Mum A' where id = $1",
          [s.stuPriA],
        );
        const record = async (uid: string, child: string) => {
          await as(uid);
          return (
            await client.query<{ sees_details: boolean; date_of_birth: string | null; sees_family: boolean; father_name: string | null }>(
              "select sees_details, date_of_birth::text, sees_family, father_name from child_record($1)",
              [child],
            )
          ).rows;
        };
        const all = [{ sees_details: true, date_of_birth: "2018-01-02", sees_family: true, father_name: "Dad A" }];
        const none = [{ sees_details: false, date_of_birth: null, sees_family: false, father_name: null }];
        // The teacher of her group, the office, the principal, the admin, and the child's own parent.
        for (const uid of [TPRI, OFF, P1, ADM, GPAR]) expect(await record(uid, s.stuPriA), uid).toEqual(all);
        // Staff the rule does not reach find the child, and nothing more.
        for (const uid of [TSEC, MED, ACC]) expect(await record(uid, s.stuPriA), uid).toEqual(none);
        // Another family, another school, someone who has left: no row at all.
        for (const uid of [GPAR2, P2, LEFT]) expect(await record(uid, s.stuPriA), uid).toEqual([]);

        const contacts = async (uid: string) => {
          await as(uid);
          return (await client.query<{ guardian_id: string }>("select guardian_id from child_family_contacts($1)", [s.stuPriA])).rows.map(
            (r) => r.guardian_id,
          );
        };
        for (const uid of [TPRI, OFF, ADM]) expect(await contacts(uid), uid).toEqual([s.gdnS1]);
        for (const uid of [TSEC, MED, ACC, GPAR, P2]) expect(await contacts(uid), uid).toEqual([]);
      });
    });

    it("the tidy-up: placing and moving children, subject choices, admissions and post titles follow the rule", async () => {
      await inTx(async (as) => {
        const sevenB = await insSection(S1, s.sess1, s.lvl7, "B");
        const threeC = await insSection(S1, s.sess1, s.lvl3, "C");
        const enrollmentOf = async (child: string) =>
          insId("select id from enrollments where student_id = $1 and valid_to is null", [child]);
        const move = (enrollment: string, section: string) =>
          attempt("select public.move_student($1, $2, '2026-06-01')", [enrollment, section]);
        const stuSecPlace = await enrollmentOf(s.stuSec);
        const stuPriAPlace = await enrollmentOf(s.stuPriA);
        // The office admits and places a new child, but moves nobody.
        await as(OFF);
        expect((await move(stuSecPlace, sevenB))?.message).toMatch(/row-level security/i);
        // Section allotment for Class VII moves Class VII's children, not Class III's.
        await as(ALLOT);
        expect((await move(stuPriAPlace, threeC))?.message).toMatch(/row-level security/i);
        expect(await move(stuSecPlace, sevenB)).toBeNull();
        // A teacher with no allotment moves no one.
        await as(TPRI);
        expect((await move(stuPriAPlace, threeC))?.message).toMatch(/row-level security/i);

        // Subject choices: the child's Class teacher records them; another
        // teacher does not.
        const exempt = () =>
          attempt(
            `insert into subject_enrollments (school_id, student_id, session_id, subject_id, source, status, valid_from)
             values ($1, $2, $3, $4, 'chosen', 'exempt', '2026-06-01')`,
            [S1, s.stuPriA, s.sess1, fx.maths],
          );
        await as(TSEC);
        expect((await exempt())?.message).toMatch(/row-level security/i);
        await as(CT3);
        expect(await exempt()).toBeNull();
      });

      // Admission records: the admin, whoever admits or places children, and
      // those the details rule reaches; not the nurse or the accountant.
      expect(await visibleIds(TPRI, "student_admissions")).toEqual(expect.arrayContaining([s.admPriA]));
      expect(await visibleIds(TPRI, "student_admissions")).not.toContain(s.admSec);
      for (const uid of [ADM, OFF, ALLOT, P1]) {
        expect(await visibleIds(uid, "student_admissions"), uid).toEqual(expect.arrayContaining([s.admPriA, s.admSec]));
      }
      for (const uid of [MED, ACC]) expect(await visibleIds(uid, "student_admissions"), uid).toEqual([]);

      // A post title belongs to its kind: a TGT title on the office clerk is refused.
      await inTx(async (as) => {
        const tgt = await insId("select id from staff_designations where school_id = $1 and built_in_key = 'tgt'", [S1]);
        await as(ADM);
        expect(
          await hintFrom("update staff set designation_id = $1 where user_id = $2 and school_id = $3", [tgt, OFF, S1]),
        ).toBe("designation_kind_mismatch");
        expect(
          await hintFrom("update staff set designation_id = $1 where user_id = $2 and school_id = $3", [tgt, TPRI, S1]),
        ).toBe("no error");
      });
    });

    it("a school's own responsibility coded co_class_teacher reaches nothing a Class teacher reaches (#198)", async () => {
      await inTx(async (as) => {
        // The code is free since the tidy-up: a school may add its own.
        await client.query(
          "insert into vocab (school_id, domain, code, label) values ($1, 'responsibility', 'co_class_teacher', 'Co-class teacher')",
          [S1],
        );
        await client.query(
          `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
           values ($1, (select id from staff where user_id = $2 and school_id = $1), 'co_class_teacher', $3, '2026-04-01')`,
          [S1, TSEC, s.secPriA],
        );
        await as(TSEC);
        for (const code of ["pupils.details", "pupils.family", "health.manage", "marks.see_published"]) {
          const kids = (await client.query<{ id: string }>("select public.children_in_scope($1) as id", [code])).rows.map((r) => r.id);
          expect(kids, code).not.toContain(s.stuPriA);
          const sections = (await client.query<{ id: string }>("select public.sections_in_scope($1) as id", [code])).rows.map((r) => r.id);
          expect(sections, code).not.toContain(s.secPriA);
        }
      });
    });

    it("Section allotment puts children into its Classes' Sections; the codes reaching a child or a Section are the person's own", async () => {
      const sections = (
        await asUser(ALLOT, (c) => c.query<{ id: string }>("select sections_in_scope('pupils.place') as id"))
      ).rows.map((r) => r.id);
      expect(sections).toEqual([s.secSec]);
      const forChild = async (uid: string, child: string) =>
        one(await asUser(uid, (c) => c.query<{ c: string[] }>("select codes_for_child($1, $2) as c", [S1, child]))).c;
      expect(await forChild(TPRI, s.stuPriA)).toEqual([
        "pupils.details", "pupils.family", "attendance.mark", "attendance.see", "health.manage", "remarks.write",
      ]);
      expect(await forChild(TPRI, s.stuSec)).toEqual(["attendance.mark", "attendance.see"]);
      expect(await forChild(OFF, s.stuSec)).toEqual([
        "pupils.details", "pupils.family", "pupils.admit", "attendance.see", "marks.see_published",
      ]);
      expect(await forChild(ADM, s.stuSec)).toEqual([]);
      expect(await forChild(P1, s.stuS2)).toEqual([]);
      const forSection = async (uid: string, section: string) =>
        one(await asUser(uid, (c) => c.query<{ c: string[] }>("select codes_for_section($1, $2) as c", [S1, section]))).c;
      expect(await forSection(ALLOT, s.secSec)).toContain("pupils.place");
      expect(await forSection(ALLOT, s.secPriA)).not.toContain("pupils.place");
    });
  });

  // 20261027120000: each person's own row (person_state, with when they last
  // looked) and the items they cleared (cleared_items), for the home page's
  // "New" tags and Clear (the owner, 27 October 2026). Each person reaches only
  // their own rows, and only at a school where they are current staff or a
  // parent with a confirmed link.
  describe("each person's own row and cleared items (20261027120000)", () => {
    const rows = async (table: "person_state" | "cleared_items") =>
      (await client.query<{ user_id: string; school_id: string }>(`select user_id, school_id from ${table} order by user_id, school_id`)).rows;

    it("note_visit keeps one row per person per school and moves the start of the New tags only after an hour away", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        // The first visit: nothing has ended yet, so everything counts as new.
        expect(one(await client.query<{ n: string | null }>("select note_visit($1) as n", [S1])).n).toBeNull();
        expect(await rows("person_state")).toEqual([{ user_id: TPRI, school_id: S1 }]);

        // Back after two hours: the New tags start where that visit ended.
        await as(null);
        await client.query(
          "update person_state set last_seen_at = now() - interval '2 hours' where user_id = $1 and school_id = $2",
          [TPRI, S1],
        );
        const ended = one(
          await client.query<{ at: string }>("select last_seen_at::text as at from person_state where user_id = $1", [TPRI]),
        ).at;
        await as(TPRI);
        const start = one(await client.query<{ n: string }>("select note_visit($1)::text as n", [S1])).n;
        expect(start).toBe(ended);

        // Within the hour the start stays where it is, however often they look.
        await as(null);
        await client.query(
          "update person_state set last_seen_at = now() - interval '30 minutes' where user_id = $1 and school_id = $2",
          [TPRI, S1],
        );
        await as(TPRI);
        expect(one(await client.query<{ n: string }>("select note_visit($1)::text as n", [S1])).n).toBe(start);
        expect(one(await client.query<{ n: string }>("select note_visit($1)::text as n", [S1])).n).toBe(start);

        // Seen less than a minute ago: nothing is written again.
        await as(null);
        await client.query(
          "update person_state set last_seen_at = now() - interval '30 seconds' where user_id = $1 and school_id = $2",
          [TPRI, S1],
        );
        await as(TPRI);
        expect(one(await client.query<{ n: string }>("select note_visit($1)::text as n", [S1])).n).toBe(start);
        const seen = one(
          await client.query<{ unchanged: boolean }>(
            "select last_seen_at = now() - interval '30 seconds' as unchanged from person_state where user_id = $1",
            [TPRI],
          ),
        );
        expect(seen.unchanged).toBe(true);
      });
    });

    it("a person reads only their own row and cleared items, never a colleague's, the principal included", async () => {
      await inTx(async (as) => {
        for (const uid of [TPRI, TSEC, GPAR]) {
          await as(uid);
          await client.query("select note_visit($1)", [S1]);
          await client.query("insert into cleared_items (school_id, item_key) values ($1, 'new-child:one')", [S1]);
        }
        await as(P2);
        await client.query("select note_visit($1)", [S2]);
        for (const uid of [TPRI, TSEC, GPAR, P2]) {
          await as(uid);
          const school = uid === P2 ? S2 : S1;
          expect(await rows("person_state"), uid).toEqual([{ user_id: uid, school_id: school }]);
          expect(await rows("cleared_items"), uid).toEqual(uid === P2 ? [] : [{ user_id: uid, school_id: S1 }]);
        }
        // The principal and the admin of the school see nobody's.
        for (const uid of [P1, ADM]) {
          await as(uid);
          expect(await rows("person_state"), uid).toEqual([]);
          expect(await rows("cleared_items"), uid).toEqual([]);
        }
      });
    });

    it("nobody writes a row for someone else, or at a school they do not belong to", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        for (const sql of [
          "insert into person_state (user_id, school_id) values ($2, $1)",
          "insert into cleared_items (user_id, school_id, item_key) values ($2, $1, 'new-child:one')",
        ]) {
          expect(await attempt(sql, [S1, TSEC]), sql).toMatchObject({ message: expect.stringMatching(/row-level security/i) });
        }
        // Their own row, but at the other school.
        expect(await attempt("select note_visit($1)", [S2])).toMatchObject({ message: expect.stringMatching(/row-level security/i) });
        expect(
          await attempt("insert into cleared_items (school_id, item_key) values ($1, 'new-child:one')", [S2]),
        ).toMatchObject({ message: expect.stringMatching(/row-level security/i) });

        // A colleague's row cannot be moved, even to the person themselves.
        await as(TSEC);
        await client.query("select note_visit($1)", [S1]);
        await as(TPRI);
        const moved = await client.query("update person_state set user_id = $1 where user_id = $2", [TPRI, TSEC]);
        expect(moved.rowCount).toBe(0);
      });
    });

    it("a member of staff whose last day has passed, a parent who has not confirmed, and a stranger keep no row", async () => {
      await inTx(async (as) => {
        await as(null);
        await client.query(
          `update staff set left_on = (now() at time zone 'Asia/Kolkata')::date - 1 where user_id = $1 and school_id = $2`,
          [TSEC, S1],
        );
        for (const uid of [TSEC, GPAR3, GPAR4]) {
          await as(uid);
          expect(await attempt("select note_visit($1)", [S1]), uid).toMatchObject({
            message: expect.stringMatching(/row-level security/i),
          });
          expect(
            await attempt("insert into cleared_items (school_id, item_key) values ($1, 'new-child:one')", [S1]),
            uid,
          ).toMatchObject({ message: expect.stringMatching(/row-level security/i) });
          expect(one(await client.query<{ b: boolean }>("select belongs_to_school($1) as b", [S1])).b, uid).toBe(false);
        }
        // On their last day a member of staff still belongs.
        await as(null);
        await client.query(
          `update staff set left_on = (now() at time zone 'Asia/Kolkata')::date where user_id = $1 and school_id = $2`,
          [TSEC, S1],
        );
        await as(TSEC);
        expect(await attempt("select note_visit($1)", [S1])).toBeNull();
        // A parent with children at two schools belongs to both.
        await as(GPAR2);
        expect(await attempt("select note_visit($1)", [S1])).toBeNull();
        expect(await attempt("select note_visit($1)", [S2])).toBeNull();
      });
    });

    it("a cleared item stays cleared: it cannot be changed or taken back, and its key has no spaces", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        await client.query("insert into cleared_items (school_id, item_key) values ($1, 'new-child:one')", [S1]);
        expect(
          await attempt("insert into cleared_items (school_id, item_key) values ($1, 'new-child:one')", [S1]),
        ).toMatchObject({ code: "23505" });
        for (const key of ["", "new child", "x".repeat(201)]) {
          expect(
            await attempt("insert into cleared_items (school_id, item_key) values ($1, $2)", [S1, key]),
            JSON.stringify(key),
          ).toMatchObject({ code: "23514" });
        }
        for (const sql of [
          "update cleared_items set item_key = 'new-child:two'",
          "delete from cleared_items",
          "delete from person_state",
        ]) {
          expect(await attempt(sql), sql).toMatchObject({ message: expect.stringMatching(/permission denied/i) });
        }
      });
    });

    it("nobody signed in reaches the rows or the functions", async () => {
      for (const sql of [
        "select * from person_state",
        "select * from cleared_items",
        `select note_visit('${S1}')`,
        `select belongs_to_school('${S1}')`,
      ]) {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(sql), sql).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      }
    });
  });

  // 20261029180000: notices. Who may write to whom (the tick "Send notices to
  // parents" and its reach; the staff along the 19 October 2026 lines), who
  // a notice reaches (today's members, fixed at sending), who reads it, and
  // what changes afterwards (Done, a reply, withdrawing, JEV's level).
  describe("notices (20261029180000)", () => {
    const NCT = "00000000-7070-7070-7070-000000000001"; // Teacher, Class teacher of 3-B, teaches nothing
    const NIC = "00000000-7070-7070-7070-000000000002"; // Principal kind, in charge of Class VII only
    const NHD = "00000000-7070-7070-7070-000000000003"; // Teacher, subject coordinator of English, teaches nothing
    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    const staffOf = (uid: string, school = S1) =>
      insId("select id from staff where user_id = $1 and school_id = $2", [uid, school]);

    type Sent = { notice_id: string; recipient_count: number; no_sign_in_count: number };
    type Options = {
      key?: string;
      title?: string;
      body?: string;
      due?: string | null;
      lead?: number | null;
      urgent?: boolean;
      asks?: boolean;
    };
    const SEND = "select * from send_notice($1, $2, $3, $4::uuid[], $5, $6, $7::date, $8, $9, $10)";
    const sendParams = (audience: string, targets: string[], o: Options = {}) => [
      S1,
      o.key ?? randomUUID(),
      audience,
      targets,
      o.title ?? "School closed tomorrow",
      o.body ?? "Because of the rain warning, the school stays closed tomorrow.",
      o.due ?? null,
      o.lead ?? null,
      o.urgent ?? false,
      o.asks ?? false,
    ];
    /** Inside inTx, signed in: send a notice. */
    const send = async (audience: string, targets: string[], o: Options = {}) =>
      one(await client.query<Sent>(SEND, sendParams(audience, targets, o)));
    /** Inside inTx, signed in: the hint a send is refused with. */
    const sendHint = (audience: string, targets: string[], o: Options = {}) =>
      hintFrom(SEND, sendParams(audience, targets, o));
    /** Inside inTx, signed in: the audiences offered, as "audience" or "audience:target". */
    const offered = async () =>
      (
        await client.query<{ a: string; t: string | null }>(
          "select audience as a, target_id as t from notice_audiences($1)",
          [S1],
        )
      ).rows.map((r) => (r.t ? `${r.a}:${r.t}` : r.a));
    /** On the owner connection: who a notice reached. */
    const reached = async (notice: string) =>
      (
        await client.query<{ student_id: string | null; staff_id: string | null; on_rahat: boolean }>(
          "select student_id, staff_id, on_rahat from notice_recipients where notice_id = $1",
          [notice],
        )
      ).rows;
    /** On the owner connection inside inTx: the three people above. */
    async function people(): Promise<void> {
      await addStaff(NCT, S1, "teacher", "nct");
      await addStaff(NIC, S1, "principal", "nic");
      await addStaff(NHD, S1, "teacher", "nhd");
      const responsibility = async (uid: string, code: string, section: string | null, subject: string | null, classes: string[] | null) =>
        client.query(
          `insert into responsibility_assignments (school_id, staff_id, code, section_id, subject_id, class_level_ids, valid_from)
           values ($1, $2, $3, $4, $5, $6, '2026-04-01')`,
          [S1, await staffOf(uid), code, section, subject, classes],
        );
      await responsibility(NCT, "class_teacher", s.secPriB, null, null);
      await responsibility(NIC, "in_charge", null, null, [s.lvl7]);
      await responsibility(NHD, "subject_coordinator", null, s.subjS1, null);
    }
    /** On the owner connection: a notice written directly, for the dates a
     * case needs, reaching one child. */
    async function rawNotice(student: string, sentDaysAgo: number, extra: { asks?: boolean; due?: string } = {}): Promise<string> {
      const id = await insId(
        `insert into notices (school_id, sender_user_id, sender_name, request_key, audience, student_id, audience_label,
                              title, asks_reply, due_on, level, sent_at, sent_on, recipient_count)
         values ($1, $2, 'tpri', gen_random_uuid(), 'child', $3, 'Their parents', 'Can they stay?', $4, $5::date, 'waiting',
                 now() - make_interval(days => $6), ${TODAY} - $6, 1)
         returning id`,
        [S1, TPRI, student, extra.asks ?? true, extra.due ?? null, sentDaysAgo],
      );
      await client.query(
        "insert into notice_recipients (notice_id, school_id, student_id, on_rahat) values ($1, $2, $3, true)",
        [id, S1, student],
      );
      return id;
    }

    it("offers each person the audiences their work gives them; a Section they only teach a group in is not one (#326)", async () => {
      await inTx(async (as) => {
        await people();
        const parentsOnly = (a: string[]) => a.filter((x) => !x.startsWith("staff"));
        const staffOnly = (a: string[]) => a.filter((x) => x.startsWith("staff"));

        // The Principal kind: every parent and every member of staff.
        await as(P1);
        expect(await offered()).toEqual(
          expect.arrayContaining([
            "school",
            `classes:${s.lvl3}`,
            `classes:${s.lvl7}`,
            `section:${s.secPriA}`,
            `section:${s.secPriB}`,
            `section:${s.secSec}`,
            `group:${s.grpPriA}`,
            `group:${s.grpSec}`,
            "staff",
            `staff_classes:${s.lvl3}`,
            `staff_classes:${s.lvl7}`,
            `staff_subject:${s.subjS1}`,
          ]),
        );
        // The office: every parent, and no staff.
        await as(OFF);
        const office = await offered();
        expect(office).toEqual(expect.arrayContaining(["school", `classes:${s.lvl3}`, `section:${s.secSec}`, `group:${s.grpPriB}`]));
        expect(staffOnly(office)).toEqual([]);
        // A subject teacher: the parents of the group they teach, not its
        // Section. (Elsewhere they are Class teacher of IV-A, step 4b's case.)
        await as(TPRI);
        const teacher = await offered();
        expect(teacher).toContain(`group:${s.grpPriA}`);
        for (const no of ["school", `section:${s.secPriA}`, `classes:${s.lvl3}`, `group:${s.grpPriB}`]) {
          expect(teacher, no).not.toContain(no);
        }
        expect(staffOnly(teacher)).toEqual([]);
        // A Class teacher: their Section and its whole-Section groups; of a
        // Class's only Section, still the Section and not the Class.
        await as(null);
        const lvl11 = await insClassLevel(S1, "Class XI", "11", 11);
        const sec11 = await insSection(S1, s.sess1, lvl11, "A");
        await client.query(
          `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
           values ($1, $2, 'class_teacher', $3, '2026-04-01')`,
          [S1, await staffOf(NCT), sec11],
        );
        await as(NCT);
        const classTeacher = await offered();
        expect(classTeacher).toEqual(expect.arrayContaining([`section:${s.secPriB}`, `group:${s.grpPriB}`]));
        expect(classTeacher.filter((a) => a.startsWith("section:") || a.startsWith("classes:") || a === "school").sort()).toEqual(
          [`section:${s.secPriB}`, `section:${sec11}`].sort(),
        );
        expect(staffOnly(classTeacher)).toEqual([]);
        // An in-charge of Class VII: its parents and its teachers, nothing else.
        await as(NIC);
        const inCharge = await offered();
        expect(inCharge).toEqual(
          expect.arrayContaining([`classes:${s.lvl7}`, `section:${s.secSec}`, `group:${s.grpSec}`, `staff_classes:${s.lvl7}`]),
        );
        for (const no of ["school", "staff", `classes:${s.lvl3}`, `section:${s.secPriA}`, `staff_classes:${s.lvl3}`]) {
          expect(inCharge, no).not.toContain(no);
        }
        // A subject coordinator: their subject's teachers.
        await as(NHD);
        expect(await offered()).toEqual([`staff_subject:${s.subjS1}`]);
        // The admin: all staff, and no parents.
        await as(ADM);
        const admin = await offered();
        expect(admin).toEqual(expect.arrayContaining(["staff", `staff_classes:${s.lvl3}`, `staff_subject:${s.subjS1}`]));
        expect(parentsOnly(admin)).toEqual([]);
        // No tick and no lead: nothing. Another school's principal and a parent: nothing.
        for (const uid of [CNS, P2, GPAR]) {
          await as(uid);
          expect(await offered(), uid).toEqual([]);
        }
      });
    });

    it("reaches the children placed today, once, with the sender's own level, and records it in the ledger", async () => {
      await inTx(async (as) => {
        await as(P1);
        const key = randomUUID();
        const sent = await send("school", [], { key });
        // A second press of the same Send finds the same notice.
        expect((await send("school", [], { key })).notice_id).toBe(sent.notice_id);

        await as(null);
        const rows = await reached(sent.notice_id);
        expect(rows.length).toBe(sent.recipient_count);
        const children = rows.map((r) => r.student_id);
        expect(children).toEqual(expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]));
        expect(children).not.toContain(s.stuS2);
        // Riya's parent has not said yes to the invitation: on record, not on Rahat.
        expect(rows.find((r) => r.student_id === s.stuSec)?.on_rahat).toBe(false);
        expect(rows.find((r) => r.student_id === s.stuPriA)?.on_rahat).toBe(true);
        expect(sent.no_sign_in_count).toBe(rows.filter((r) => !r.on_rahat).length);
        const notice = one(
          await client.query(
            "select audience_label, sender_name, level, level_by, sent_on = " + TODAY + " as today from notices where id = $1",
            [sent.notice_id],
          ),
        );
        expect(notice).toEqual({ audience_label: "Parents of the whole school", sender_name: "p1", level: "information", level_by: "sender", today: true });
        expect((await client.query("select 1 from notices where request_key = $1", [key])).rowCount).toBe(1);
        expect(
          (await client.query("select 1 from events where entity_id = $1 and action = 'notice.sent'", [sent.notice_id])).rowCount,
        ).toBe(1);

        // The sender's own choices decide until JEV is switched on.
        await as(P1);
        const urgent = await send("school", [], { urgent: true });
        const dated = await send("school", [], { due: "2099-01-10", lead: 6 });
        await as(null);
        const level = async (id: string) => one(await client.query<{ level: string }>("select level from notices where id = $1", [id])).level;
        expect(await level(urgent.notice_id)).toBe("urgent");
        expect(await level(dated.notice_id)).toBe("waiting");
      });
    });

    it("a group, one child, some Classes and the staff each reach exactly their members today, the sender never", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const group = await send("group", [s.grpPriA]);
        const child = await send("child", [s.stuPriA], { asks: true, title: "Can Pri A stay for the extra class?" });
        await as(OFF);
        const classes = await send("classes", [s.lvl3]);
        await as(P1);
        const lower = await send("staff_classes", [s.lvl3]);
        const english = await send("staff_subject", [s.subjS1]);
        const all = await send("staff", []);

        await as(null);
        const kids = async (id: string) => (await reached(id)).map((r) => r.student_id);
        const staff = async (id: string) => (await reached(id)).map((r) => r.staff_id);
        expect(await kids(group.notice_id)).toContain(s.stuPriA);
        expect(await kids(group.notice_id)).not.toContain(s.stuPriB);
        expect(await kids(child.notice_id)).toEqual([s.stuPriA]);
        expect(await kids(classes.notice_id)).toEqual(expect.arrayContaining([s.stuPriA, s.stuPriB]));
        expect(await kids(classes.notice_id)).not.toContain(s.stuSec);
        expect(await staff(lower.notice_id)).toContain(await staffOf(TPRI));
        expect(await staff(lower.notice_id)).not.toContain(await staffOf(TSEC));
        expect(await staff(english.notice_id)).toEqual(expect.arrayContaining([await staffOf(TPRI), await staffOf(TSEC)]));
        const everyone = await staff(all.notice_id);
        for (const uid of [TPRI, TSEC, OFF, CNS, ADM]) expect(everyone, uid).toContain(await staffOf(uid));
        expect(everyone).not.toContain(await staffOf(P1));
        expect(everyone).not.toContain(await staffOf(P2, S2));

        const labels = (
          await client.query<{ id: string; audience_label: string; level: string }>(
            "select id, audience_label, level from notices where id = any($1::uuid[])",
            [[group.notice_id, child.notice_id, classes.notice_id, lower.notice_id, english.notice_id, all.notice_id]],
          )
        ).rows;
        const label = (id: string) => labels.find((r) => r.id === id)?.audience_label;
        expect(label(child.notice_id)).toBe("Pri A's parents");
        expect(label(classes.notice_id)).toBe("Parents of Class III");
        expect(label(lower.notice_id)).toBe("Teachers of Class III");
        expect(label(english.notice_id)).toBe("English teachers");
        expect(label(all.notice_id)).toBe("All staff");
        // A notice that asks for a reply waits for the family.
        expect(labels.find((r) => r.id === child.notice_id)?.level).toBe("waiting");

        // Someone past their last day is not reached.
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TSEC, S1]);
        await as(P1);
        const after = await send("staff", []);
        await as(null);
        expect(await staff(after.notice_id)).not.toContain(await staffOf(TSEC));
      });
    });

    it("refuses an audience out of reach, a malformed notice and an empty audience, each with its hint", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        for (const [audience, targets] of [
          ["section", [s.secPriA]],
          ["school", []],
          ["classes", [s.lvl3]],
          ["child", [s.stuPriB]],
          ["group", [s.grpPriB]],
          ["staff", []],
          ["staff_classes", [s.lvl3]],
        ] as const) {
          expect(await sendHint(audience, [...targets]), audience).toBe("notice_out_of_reach");
        }
        await as(CNS);
        expect(await sendHint("school", [])).toBe("notice_out_of_reach");
        for (const uid of [P2, GPAR]) {
          await as(uid);
          expect(await sendHint("school", []), uid).toBe("notice_not_staff");
        }

        await as(P1);
        expect(await sendHint("school", [], { title: "   " })).toBe("notice_title");
        expect(await sendHint("school", [], { title: "x".repeat(121) })).toBe("notice_title");
        expect(await sendHint("school", [], { body: "x".repeat(5001) })).toBe("notice_body");
        expect(await sendHint("school", [], { due: "2026-04-01" })).toBe("notice_due");
        expect(await sendHint("school", [], { lead: 3 })).toBe("notice_lead_days");
        expect(await sendHint("school", [], { due: "2099-01-10", lead: 61 })).toBe("notice_lead_days");
        expect(await sendHint("school", [], { asks: true })).toBe("notice_reply_only_child");
        expect(await sendHint("everyone", [])).toBe("notice_audience_unknown");
        expect(await sendHint("section", [s.secPriA, s.secPriB])).toBe("notice_out_of_reach");
        expect(await sendHint("classes", [s.lvlS2])).toBe("notice_out_of_reach");
        const key = randomUUID();
        await send("school", [], { key });
        await as(OFF);
        expect(await sendHint("school", [], { key })).toBe("notice_key_taken");

        // A Class with a Section and no children yet: nobody to reach.
        await as(null);
        const empty = await insClassLevel(S1, "Class IX", "9", 9);
        await insSection(S1, s.sess1, empty, "A");
        await as(P1);
        expect(await sendHint("classes", [empty])).toBe("notice_no_recipients");
      });
    });

    it("says before Send how many an audience reaches, finds a child within reach, and lists the sender's notices with their counts", async () => {
      await inTx(async (as) => {
        type Reach = { recipient_count: number; no_sign_in_count: number };
        const REACH = "select * from notice_reach($1, $2, $3::uuid[])";
        const reach = async (audience: string, targets: string[]) => one(await client.query<Reach>(REACH, [S1, audience, targets]));
        const find = async (q: string) =>
          (
            await client.query<{ student_id: string; place: string | null }>(
              "select student_id, place from notice_children($1, $2)",
              [S1, q],
            )
          ).rows;
        type Row = { notice_id: string; recipient_count: number; done_count: number; reply_count: number };
        const list = async () =>
          (await client.query<Row>("select notice_id, recipient_count, done_count, reply_count from sent_notices($1)", [S1])).rows;

        // The count before Send is what Send then reaches; the sender is not
        // counted among the staff, and nothing is sent by asking.
        await as(P1);
        const before = await reach("school", []);
        const staffBefore = await reach("staff", []);
        const sent = await send("school", []);
        const staff = await send("staff", []);
        expect(before).toEqual({ recipient_count: sent.recipient_count, no_sign_in_count: sent.no_sign_in_count });
        expect(staffBefore).toEqual({ recipient_count: staff.recipient_count, no_sign_in_count: 0 });
        expect((await list()).length).toBe(2);
        // Out of reach and not staff: the same refusals as Send.
        await as(TPRI);
        expect((await reach("group", [s.grpPriA])).recipient_count).toBeGreaterThan(0);
        expect(await hintFrom(REACH, [S1, "school", []])).toBe("notice_out_of_reach");
        expect(await hintFrom(REACH, [S1, "everyone", []])).toBe("notice_audience_unknown");
        await as(GPAR);
        expect(await hintFrom(REACH, [S1, "school", []])).toBe("notice_not_staff");

        // Finding one child: by name, only within reach, two letters at least,
        // and the search words taken literally.
        await as(TPRI);
        const pri = await find("pri");
        expect(pri.map((r) => r.student_id)).toContain(s.stuPriA);
        expect(pri.map((r) => r.student_id)).not.toContain(s.stuPriB);
        expect(pri.find((r) => r.student_id === s.stuPriA)?.place).toBeTruthy();
        expect(await find("p")).toEqual([]);
        await as(P1);
        expect((await find("Pri ")).map((r) => r.student_id)).toEqual(expect.arrayContaining([s.stuPriA, s.stuPriB]));
        expect(await find("S2")).toEqual([]);
        expect(await find("%%")).toEqual([]);
        expect(await find("Pr_")).toEqual([]);
        for (const uid of [CNS, GPAR, P2]) {
          await as(uid);
          expect(await find("Pri"), uid).toEqual([]);
        }

        // The sender's list: their own notices, with done and replies counted.
        await as(TPRI);
        const ask = await send("child", [s.stuPriA], { asks: true, title: "Can Pri A stay for the extra class?" });
        await as(TSEC);
        expect(one(await client.query<{ n: number }>("select mark_notice_done($1) as n", [staff.notice_id])).n).toBe(1);
        await as(GPAR);
        await client.query("select reply_to_notice($1, $2, 'Yes, she can stay.')", [ask.notice_id, s.stuPriA]);
        await as(P1);
        const mine = await list();
        expect(mine.map((r) => r.notice_id)).not.toContain(ask.notice_id);
        expect(mine.find((r) => r.notice_id === staff.notice_id)).toMatchObject({ recipient_count: staff.recipient_count, done_count: 1, reply_count: 0 });
        expect(mine.find((r) => r.notice_id === sent.notice_id)).toMatchObject({ done_count: 0, reply_count: 0 });
        await as(TPRI);
        expect(await list()).toEqual([{ notice_id: ask.notice_id, recipient_count: 1, done_count: 1, reply_count: 1 }]);
        for (const uid of [ADM, OFF, GPAR, P2]) {
          await as(uid);
          expect(await list(), uid).toEqual([]);
        }
      });
    });

    // 20261103230000: the principal reads every notice too (Harsh, 3
    // November 2026), for a Section's "Notices to families" in Classes; an
    // in-charge of only some Classes does not.
    it("the sender, the principal and the admin read a notice and who it reached; nobody else reads them directly, and nobody writes them", async () => {
      await inTx(async (as) => {
        await people();
        await as(P1);
        const mine = await send("school", []);
        await as(TPRI);
        const theirs = await send("child", [s.stuPriA]);
        const ids = async (table: string, column: string) =>
          (await client.query<{ id: string }>(`select ${column} as id from ${table}`)).rows.map((r) => r.id);

        for (const uid of [P1, ADM]) {
          await as(uid);
          expect(await ids("notices", "id"), uid).toEqual(expect.arrayContaining([mine.notice_id, theirs.notice_id]));
          const reached = await ids("notice_recipients", "notice_id");
          expect(reached.filter((id) => id === mine.notice_id).length, uid).toBe(mine.recipient_count);
          expect(reached.filter((id) => id === theirs.notice_id).length, uid).toBe(1);
        }
        await as(TPRI);
        expect(await ids("notices", "id")).toEqual([theirs.notice_id]);
        expect(await ids("notice_recipients", "notice_id")).toEqual([theirs.notice_id]);
        // The Principal kind in charge of Class VII only, a teacher, the
        // counsellor, the office, a parent and another school's principal.
        for (const uid of [NIC, TSEC, CNS, OFF, GPAR, P2]) {
          await as(uid);
          expect(await ids("notices", "id"), uid).toEqual([]);
          expect(await ids("notice_recipients", "notice_id"), uid).toEqual([]);
        }
        for (const sql of [
          "insert into notices (school_id, sender_name, request_key, audience, audience_label, title, level, recipient_count) values ($1, 'x', gen_random_uuid(), 'school', 'x', 'x', 'urgent', 1)",
          "update notices set title = 'Changed'",
          "delete from notices",
          "update notice_recipients set done_at = now()",
          "delete from notice_recipients",
        ]) {
          await as(P1);
          const params = sql.includes("$1") ? [S1] : [];
          expect(await attempt(sql, params), sql).toMatchObject({ message: expect.stringMatching(/permission denied/i) });
        }
        // Past their last day, the principal reads nothing, theirs or anyone's.
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [P1, S1]);
        await as(P1);
        expect(await ids("notices", "id")).toEqual([]);
        expect(await ids("notice_recipients", "notice_id")).toEqual([]);
      });
    });

    it("schools_i_principal: the Principal kind leading the whole school, not an in-charge of some Classes, a teacher or the admin's account", async () => {
      await inTx(async (as) => {
        await people();
        const mine = async (uid: string) => {
          await as(uid);
          return (await client.query<{ s: string }>("select schools_i_principal() as s")).rows.map((r) => r.s);
        };
        expect(await mine(P1)).toEqual([S1]);
        expect(await mine(P2)).toEqual([S2]);
        for (const uid of [NIC, ADM, TPRI, OFF, CNS, GPAR]) expect(await mine(uid), uid).toEqual([]);
        // In charge of the whole school (no Classes named) is still the whole school.
        const VP = "00000000-7070-7070-7070-000000000004";
        await as(null);
        await addStaff(VP, S1, "principal", "vp");
        await client.query(
          `insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, 'in_charge', '2026-04-01')`,
          [S1, await staffOf(VP)],
        );
        expect(await mine(VP)).toEqual([S1]);
      });
    });

    it("staff_notices: what reached a member of staff, and every notice to the whole school's parents", async () => {
      await inTx(async (as) => {
        await as(P1);
        const lower = await send("staff_classes", [s.lvl3]);
        const school = await send("school", []);
        const rows = async (uid: string) => {
          await as(uid);
          return (
            await client.query<{ notice_id: string; for_me: boolean; sent_by_me: boolean }>(
              "select notice_id, for_me, sent_by_me from staff_notices($1)",
              [S1],
            )
          ).rows;
        };
        const tpri = await rows(TPRI);
        expect(tpri.find((r) => r.notice_id === lower.notice_id)?.for_me).toBe(true);
        expect(tpri.find((r) => r.notice_id === school.notice_id)?.for_me).toBe(false);
        const tsec = await rows(TSEC);
        expect(tsec.map((r) => r.notice_id)).toContain(school.notice_id);
        expect(tsec.map((r) => r.notice_id)).not.toContain(lower.notice_id);
        expect((await rows(P1)).find((r) => r.notice_id === school.notice_id)?.sent_by_me).toBe(true);
        for (const uid of [GPAR, P2]) expect(await rows(uid), uid).toEqual([]);
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
        expect(await rows(TPRI)).toEqual([]);
      });
    });

    it("parent_notices: a parent reads what reached their confirmed children, and nothing else", async () => {
      await inTx(async (as) => {
        await as(P1);
        const school = await send("school", []);
        await as(TPRI);
        const child = await send("child", [s.stuPriA], { asks: true });
        const rows = async (uid: string) => {
          await as(uid);
          return (
            await client.query<{ notice_id: string; student_id: string; asks_reply: boolean; replies_close_on: string | null }>(
              "select notice_id, student_id, asks_reply, replies_close_on::text from parent_notices()",
            )
          ).rows;
        };
        const gpar = await rows(GPAR);
        expect(gpar.map((r) => [r.notice_id, r.student_id])).toEqual(
          expect.arrayContaining([
            [school.notice_id, s.stuPriA],
            [child.notice_id, s.stuPriA],
          ]),
        );
        expect(gpar.every((r) => r.student_id === s.stuPriA)).toBe(true);
        expect(gpar.find((r) => r.notice_id === child.notice_id)?.replies_close_on).not.toBeNull();
        const gpar2 = await rows(GPAR2);
        expect(gpar2.map((r) => r.notice_id)).toContain(school.notice_id);
        expect(gpar2.map((r) => r.notice_id)).not.toContain(child.notice_id);
        // Not yet said yes to the invitation, or staff: nothing.
        for (const uid of [GPAR3, TPRI, P1]) expect(await rows(uid), uid).toEqual([]);
      });
    });

    it("Done, a reply and withdrawing: the first press and the first reply count for the family; a withdrawn notice takes neither", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const ask = await send("child", [s.stuPriA], { asks: true });
        const plain = await send("child", [s.stuPriA]);
        await as(P1);
        const all = await send("staff", []);
        const done = (notice: string, student: string | null = null) =>
          client.query<{ n: number }>("select mark_notice_done($1, $2) as n", [notice, student]).then((r) => one(r).n);
        const REPLY = "select reply_to_notice($1, $2, $3)";

        await as(GPAR);
        expect(await done(plain.notice_id)).toBe(1);
        expect(await done(plain.notice_id)).toBe(0);
        await as(GPAR2);
        expect(await done(ask.notice_id)).toBe(0);
        await as(TSEC);
        expect(await done(all.notice_id)).toBe(1);
        expect(await done(all.notice_id)).toBe(0);
        expect(await done(plain.notice_id)).toBe(0);

        await as(GPAR);
        expect(await hintFrom(REPLY, [plain.notice_id, s.stuPriA, "Yes"])).toBe("notice_asks_no_reply");
        expect(await hintFrom(REPLY, [ask.notice_id, s.stuPriA, "  "])).toBe("notice_reply_length");
        expect(await hintFrom(REPLY, [ask.notice_id, s.stuPriA, "Yes, he can stay."])).toBe("no error");
        expect(await hintFrom(REPLY, [ask.notice_id, s.stuPriA, "Actually no."])).toBe("notice_already_replied");
        await as(GPAR2);
        expect(await hintFrom(REPLY, [ask.notice_id, s.stuPriA, "No"])).toBe("notice_not_yours");
        await as(null);
        const answered = one(
          await client.query("select reply_text, done_at is not null as done from notice_recipients where notice_id = $1", [ask.notice_id]),
        );
        expect(answered).toEqual({ reply_text: "Yes, he can stay.", done: true });

        // Replies close seven days after sending, or on a later deadline.
        const old = await rawNotice(s.stuPriA, 8);
        const dated = await rawNotice(s.stuPriA, 8, { due: "2099-01-10" });
        await as(GPAR);
        expect(await hintFrom(REPLY, [old, s.stuPriA, "Yes"])).toBe("notice_reply_closed");
        expect(await hintFrom(REPLY, [dated, s.stuPriA, "Yes"])).toBe("no error");

        // Only the sender withdraws, once; then nothing is done or answered,
        // and parents see the title without the text.
        await as(null);
        const another = await rawNotice(s.stuPriA, 0);
        await as(TSEC);
        expect(await hintFrom("select withdraw_notice($1)", [another])).toBe("notice_not_yours");
        await as(TPRI);
        expect(await hintFrom("select withdraw_notice($1)", [another])).toBe("no error");
        expect(await hintFrom("select withdraw_notice($1)", [another])).toBe("notice_withdrawn");
        await as(GPAR);
        expect(await done(another)).toBe(0);
        expect(await hintFrom(REPLY, [another, s.stuPriA, "Yes"])).toBe("notice_withdrawn");
        const seen = one(
          await client.query<{ title: string; body: string | null; withdrawn: boolean }>(
            "select title, body, withdrawn_at is not null as withdrawn from parent_notices() where notice_id = $1",
            [another],
          ),
        );
        expect(seen).toEqual({ title: "Can they stay?", body: null, withdrawn: true });
        await as(null);
        expect(
          (await client.query("select 1 from events where entity_id = $1 and action = 'notice.withdrawn'", [another])).rowCount,
        ).toBe(1);
      });
    });

    it("JEV's level: only Rahat's server records it, once, within ten minutes of sending", async () => {
      await inTx(async (as) => {
        await as(P1);
        const sent = await send("school", []);
        await as(TPRI);
        const asks = await send("child", [s.stuPriA], { asks: true });
        const SET = "select set_notice_level($1, $2, 0.9, 'jev-1.14.0', false)";
        await as(P1);
        expect(await attempt(SET, [sent.notice_id, "urgent"])).toMatchObject({ message: expect.stringMatching(/permission denied/i) });

        await as(null);
        const old = await rawNotice(s.stuPriA, 0, { asks: false });
        await client.query("set local role service_role");
        expect(await hintFrom(SET, [sent.notice_id, "urgent"])).toBe("no error");
        expect(await hintFrom(SET, [sent.notice_id, "information"])).toBe("notice_level_settled");
        // A notice asking for a reply never goes to information only.
        expect(await attempt(SET, [asks.notice_id, "information"])).toMatchObject({ code: "23514" });
        await as(null);
        expect(
          one(await client.query("select level, level_by, level_model from notices where id = $1", [sent.notice_id])),
        ).toEqual({ level: "urgent", level_by: "jev", level_model: "jev-1.14.0" });
        await client.query("alter table notices disable trigger notices_guard");
        await client.query("update notices set sent_at = now() - interval '11 minutes' where id = $1", [old]);
        await client.query("alter table notices enable trigger notices_guard");
        await client.query("set local role service_role");
        expect(await hintFrom(SET, [old, "urgent"])).toBe("notice_level_settled");
      });
    });

    it("a notice and who it reached stay as they were sent, even on the owner connection", async () => {
      await inTx(async (as) => {
        await as(P1);
        const sent = await send("school", []);
        await as(null);
        expect(await hintFrom("update notices set title = 'Changed' where id = $1", [sent.notice_id])).toBe("notice_as_sent");
        expect(await hintFrom("update notices set section_id = $2 where id = $1", [sent.notice_id, s.secPriA])).toBe("notice_as_sent");
        expect(await hintFrom("update notices set level = 'urgent', level_by = 'sender' where id = $1", [sent.notice_id])).toBe(
          "notice_level_settled",
        );
        await client.query("update notices set withdrawn_at = now() where id = $1", [sent.notice_id]);
        expect(await hintFrom("update notices set withdrawn_at = null where id = $1", [sent.notice_id])).toBe("notice_withdrawn");
        expect(await hintFrom("update notice_recipients set student_id = $2 where notice_id = $1", [sent.notice_id, s.stuS2])).toBe(
          "notice_as_sent",
        );
        await client.query("update notice_recipients set done_at = now(), done_by = $2 where notice_id = $1", [sent.notice_id, GPAR]);
        expect(await hintFrom("update notice_recipients set done_at = null, done_by = null where notice_id = $1", [sent.notice_id])).toBe(
          "notice_as_sent",
        );
      });
    });

    it("each person hides What's happening in school for themselves alone", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        await client.query("select note_visit($1)", [S1]);
        await client.query("update person_state set hides_school_news = true where school_id = $1", [S1]);
        expect(one(await client.query("select hides_school_news from person_state")).hides_school_news).toBe(true);
        await as(TSEC);
        await client.query("select note_visit($1)", [S1]);
        expect((await client.query("update person_state set hides_school_news = true where user_id = $1", [TPRI])).rowCount).toBe(0);
        expect(one(await client.query("select hides_school_news from person_state")).hides_school_news).toBe(false);
      });
    });

    it("a notice loaded from the school's history is its sender's own by their staff record: read, Sent, sent_by_me and Withdraw (20261031130000, #443)", async () => {
      await inTx(async (as) => {
        // As the school loader writes one: the sender's staff record and name, no account.
        const loaded = async (sender: string, audience: "school" | "child") => {
          const id = await insId(
            `insert into notices (school_id, sender_staff_id, sender_name, request_key, audience, student_id, audience_label,
                                  title, level, sent_at, sent_on, recipient_count)
             values ($1, $2, 'loaded', gen_random_uuid(), $3, $4, 'Loaded', 'PTM on Saturday', 'information',
                     now() - interval '3 days', ${TODAY} - 3, 1)
             returning id`,
            [S1, await staffOf(sender), audience, audience === "child" ? s.stuPriA : null],
          );
          await client.query("insert into notice_recipients (notice_id, school_id, student_id, on_rahat) values ($1, $2, $3, true)", [
            id,
            S1,
            s.stuPriA,
          ]);
          return id;
        };
        const byP1 = await loaded(P1, "school");
        const byTpri = await loaded(TPRI, "child");
        const ids = async (sql: string, params: unknown[] = []) =>
          (await client.query<{ id: string }>(sql, params)).rows.map((r) => r.id);
        const read = () => ids("select id from notices");
        const reached = () => ids("select distinct notice_id as id from notice_recipients");
        const iSent = () => ids("select notices_i_sent() as id");
        const sentList = () => ids("select notice_id as id from sent_notices($1)", [S1]);
        const sentByMe = async (notice: string) =>
          (
            await client.query<{ sent_by_me: boolean | null }>("select sent_by_me from staff_notices($1) where notice_id = $2", [
              S1,
              notice,
            ])
          ).rows[0]?.sent_by_me;

        await as(P1);
        for (const list of [await iSent(), await sentList()]) {
          expect(list).toContain(byP1);
          expect(list).not.toContain(byTpri);
        }
        // The principal reads every notice (20261103230000), and sent only their own.
        for (const list of [await read(), await reached()]) expect(list).toEqual(expect.arrayContaining([byP1, byTpri]));
        expect(await sentByMe(byP1)).toBe(true);
        await as(TPRI);
        expect(await read()).toEqual([byTpri]);
        expect(await sentList()).toEqual([byTpri]);
        expect(await sentByMe(byP1)).toBe(false);
        await as(ADM);
        expect(await read()).toEqual(expect.arrayContaining([byP1, byTpri]));
        for (const uid of [TSEC, CNS, OFF, GPAR, P2]) {
          await as(uid);
          expect(await read(), uid).toEqual([]);
          expect(await reached(), uid).toEqual([]);
          expect(await iSent(), uid).toEqual([]);
          expect(await sentList(), uid).toEqual([]);
        }
        await as(TSEC);
        expect(await sentByMe(byP1)).toBe(false);

        // Only the member of staff it names withdraws it.
        for (const uid of [TSEC, P1, ADM]) {
          await as(uid);
          expect(await hintFrom("select withdraw_notice($1)", [byTpri]), uid).toBe("notice_not_yours");
        }
        await as(TPRI);
        expect(await hintFrom("select withdraw_notice($1)", [byTpri])).toBe("no error");
        await as(null);
        expect(
          one(await client.query("select actor_id from events where entity_id = $1 and action = 'notice.withdrawn'", [byTpri])).actor_id,
        ).toBe(await staffOf(TPRI));

        // Past their last day, the sender reads nothing of theirs and withdraws nothing.
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [P1, S1]);
        await as(P1);
        expect(await read()).toEqual([]);
        expect(await reached()).toEqual([]);
        expect(await iSent()).toEqual([]);
        expect(await sentList()).toEqual([]);
        expect(await hintFrom("select withdraw_notice($1)", [byP1])).toBe("notice_not_yours");
      });
    });

    it("nobody signed in reaches notices or their functions", async () => {
      const someone = "00000000-0000-0000-0000-000000000000";
      for (const sql of [
        "select * from notices",
        "select * from notice_recipients",
        `select * from notice_audiences('${S1}')`,
        `select * from send_notice('${S1}', gen_random_uuid(), 'school', '{}', 'x', '', null, null, false, false)`,
        `select * from staff_notices('${S1}')`,
        `select * from sent_notices('${S1}')`,
        `select * from notice_reach('${S1}', 'school', '{}')`,
        `select * from notice_children('${S1}', 'Pri')`,
        "select * from parent_notices()",
        `select mark_notice_done('${someone}')`,
        `select reply_to_notice('${someone}', '${someone}', 'x')`,
        `select withdraw_notice('${someone}')`,
        `select set_notice_level('${someone}', 'urgent', 0.9, 'x', false)`,
        "select * from notices_i_sent()",
      ]) {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(sql), sql).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      }
    });
  });

  describe("marks and tests: the release history, Publish needs every mark, the class average (20261030120000)", () => {
    const TEST_DAY = "2026-05-12";
    const staffOf = (uid: string) => insId("select id from staff where user_id = $1 and school_id = $2", [uid, S1]);
    const rowOf = async <T extends QueryResultRow>(sql: string, params: unknown[] = []) =>
      one(await client.query<T>(sql, params));
    /** Inside inTx: the children of English for 3-A on the test's day, on the owner connection's terms. */
    const childrenOfGroup = async () =>
      (
        await client.query<{ student_id: string }>(
          `select student_id from subject_enrollments
            where teaching_group_id = $1 and status = 'active'
              and $2::date between valid_from and coalesce(valid_to, $2::date)
            order by student_id`,
          [s.grpPriA, TEST_DAY],
        )
      ).rows.map((r) => r.student_id);
    /** Inside inTx, on the owner connection: four more children in 3-A, so English for 3-A has five or more. */
    async function fillThreeA(): Promise<string[]> {
      const added: string[] = [];
      for (const n of [11, 12, 13, 14]) {
        const id = await insStudent(S1, `Mark child ${n}`);
        await client.query("select public.admit_student($1, null, '2026-04-01', $2, $3)", [id, s.secPriA, String(n)]);
        added.push(id);
      }
      return added;
    }
    /** Inside inTx, as the group's teacher: a new test of English for 3-A. */
    const newTest = (name: string) =>
      rowOf<{ id: string }>(
        "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, $3, 20, $4) returning id",
        [S1, s.grpPriA, name, TEST_DAY],
      );
    const giveMark = (test: string, child: string, value: number | "absent") =>
      client.query(
        value === "absent"
          ? "insert into marks (school_id, assessment_id, student_id, status) values ($1, $2, $3, 'absent')"
          : "insert into marks (school_id, assessment_id, student_id, obtained_marks) values ($1, $2, $3, $4)",
        value === "absent" ? [S1, test, child] : [S1, test, child, value],
      );
    const steps = async (test: string) =>
      (
        await client.query<{ step: string; by_staff: string | null }>(
          "select step, by_staff from assessment_releases where assessment_id = $1 order by seq",
          [test],
        )
      ).rows;

    it("every Publish, Unpublish, Share and Un-share is written by the database, with who; read by whoever reads the test; written by nobody", async () => {
      // A fixture published on the owner connection names nobody.
      expect(await asUser(TPRI, async () => steps(s.asmPubPriA))).toEqual([{ step: "published", by_staff: null }]);
      await inTx(async (as) => {
        await as(TPRI);
        const test = await newTest("Release history");
        for (const child of await childrenOfGroup()) await giveMark(test.id, child, 15);
        await client.query("update assessments set published_at = now() where id = $1", [test.id]);
        await client.query("update assessments set shared_with_parents_at = now() where id = $1", [test.id]);
        await client.query("update assessments set published_at = null where id = $1", [test.id]);
        await client.query("update assessments set published_at = now() where id = $1", [test.id]);
        await client.query("update assessments set shared_with_parents_at = now() where id = $1", [test.id]);
        await client.query("update assessments set shared_with_parents_at = null where id = $1", [test.id]);
        const me = await staffOf(TPRI);
        expect(await steps(test.id)).toEqual(
          ["published", "shared", "unshared", "unpublished", "published", "shared", "unshared"].map((step) => ({
            step,
            by_staff: me,
          })),
        );
        // Nobody writes the history, its own teacher included.
        for (const sql of [
          "insert into assessment_releases (school_id, assessment_id, step) values ($1, $2, 'published')",
          "update assessment_releases set step = 'unpublished' where assessment_id = $2 and $1::uuid is not null",
          "delete from assessment_releases where assessment_id = $2 and $1::uuid is not null",
        ]) {
          const err = await attempt(sql, [S1, test.id]);
          expect(err?.code, sql).toBe("42501");
        }
        // Published, the principal and the admin read it; another school does not.
        for (const uid of [P1, ADM]) {
          await as(uid);
          expect((await steps(test.id)).length, uid).toBe(7);
        }
        await as(P2);
        expect(await steps(test.id)).toEqual([]);
        // Unpublished, only its teacher does.
        await as(TPRI);
        await client.query("update assessments set published_at = null where id = $1", [test.id]);
        expect((await steps(test.id)).map((r) => r.step).slice(-1)).toEqual(["unpublished"]);
        for (const uid of [P1, ADM, TSEC]) {
          await as(uid);
          expect(await steps(test.id), uid).toEqual([]);
        }
      });
    });

    it("Publish needs every child of the group on the test's day to have a mark or absent; Rahat's own writes are not held to it", async () => {
      await inTx(async (as) => {
        await as(null);
        await fillThreeA();
        const children = await childrenOfGroup();
        expect(children.length).toBeGreaterThanOrEqual(5);
        await as(TPRI);
        const test = await newTest("Every mark");
        const publish = "update assessments set published_at = now() where id = $1";
        expect(await hintFrom(publish, [test.id])).toBe("publish_needs_every_mark");
        const [first, ...rest] = children;
        for (const child of rest) await giveMark(test.id, child, 12);
        // A mark row with neither a number nor absent is still a gap.
        await client.query("insert into marks (school_id, assessment_id, student_id) values ($1, $2, $3)", [S1, test.id, first]);
        expect(await hintFrom(publish, [test.id])).toBe("publish_needs_every_mark");
        await client.query("update marks set status = 'absent' where assessment_id = $1 and student_id = $2", [test.id, first]);
        expect(await hintFrom(publish, [test.id])).toBe("no error");
        // Rahat's own write of a past test with gaps goes through.
        const loaded = await newTest("Loaded");
        await as(null);
        expect(await hintFrom(publish, [loaded.id])).toBe("no error");
      });
    });

    it("the day a test's marks are due is never before the test, and is frozen once the test is published", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const test = await newTest("Due by");
        expect(await hintFrom("update assessments set marks_due_on = '2026-05-11' where id = $1", [test.id])).toBe("no hint");
        expect((await attempt("update assessments set marks_due_on = '2026-05-11' where id = $1", [test.id]))?.code).toBe("23514");
        expect(await hintFrom("update assessments set marks_due_on = '2026-05-19' where id = $1", [test.id])).toBe("no error");
        for (const child of await childrenOfGroup()) await giveMark(test.id, child, 9);
        await client.query("update assessments set published_at = now() where id = $1", [test.id]);
        expect(await hintFrom("update assessments set marks_due_on = '2026-05-20' where id = $1", [test.id])).toBe("test_published");
        await client.query("update assessments set published_at = null where id = $1", [test.id]);
        expect(await hintFrom("update assessments set marks_due_on = '2026-05-20' where id = $1", [test.id])).toBe("no error");
      });
    });

    it("a mark's last change is stamped by the database, never by the request, and a note alone leaves it", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const test = await newTest("Changed");
        const mark = await rowOf<{ id: string; stamped: boolean }>(
          "insert into marks (school_id, assessment_id, student_id, obtained_marks, mark_changed_at) values ($1, $2, $3, 10, '2000-01-01') returning id, mark_changed_at = now() as stamped",
          [S1, test.id, s.stuPriA],
        );
        expect(mark.stamped).toBe(true);
        // Set it back an hour on the owner connection, past every trigger.
        await as(null);
        await client.query("set local session_replication_role = replica");
        await client.query("update marks set mark_changed_at = now() - interval '1 hour' where id = $1", [mark.id]);
        await client.query("set local session_replication_role = origin");
        await as(TPRI);
        const stampedNow = async () =>
          (await rowOf<{ now: boolean }>("select mark_changed_at = now() as now from marks where id = $1", [mark.id])).now;
        await client.query("update marks set notes = 'Copied the diagram well' where id = $1", [mark.id]);
        expect(await stampedNow()).toBe(false);
        await client.query("update marks set mark_changed_at = '2000-01-01' where id = $1", [mark.id]);
        expect(await stampedNow()).toBe(false);
        await client.query("update marks set obtained_marks = 11 where id = $1", [mark.id]);
        expect(await stampedNow()).toBe(true);
      });
    });

    it("test_average gives the whole group's class average to staff who read the test, empty below five marks, absent not counted; nothing to anyone else", async () => {
      await inTx(async (as) => {
        await as(null);
        await fillThreeA();
        const children = await childrenOfGroup();
        await as(TPRI);
        const test = await newTest("Average");
        const [first, ...rest] = children;
        await giveMark(test.id, first, "absent");
        for (const [i, child] of rest.entries()) await giveMark(test.id, child, 10 + i);
        const average = async (uid: string) => {
          await as(uid);
          return rowOf<{ marks_entered: number; class_average: string | null }>(
            "select marks_entered, class_average::text from test_average($1)",
            [test.id],
          );
        };
        const entered = rest.length;
        const expected = (rest.reduce((sum, _c, i) => sum + 10 + i, 0) / entered).toFixed(1);
        expect(await average(TPRI)).toEqual({ marks_entered: entered, class_average: entered >= 5 ? expected : null });
        // Unpublished, nobody else gets anything.
        for (const uid of [P1, TSEC, P2, GPAR]) {
          expect(await average(uid), uid).toEqual({ marks_entered: 0, class_average: null });
        }
        await as(TPRI);
        await client.query("update assessments set published_at = now() where id = $1", [test.id]);
        // Published: the principal, the admin and the office see it; another school and a parent do not.
        for (const uid of [P1, ADM, OFF]) {
          expect((await average(uid)).marks_entered, uid).toBe(entered);
        }
        for (const uid of [P2, GPAR, TSEC]) {
          expect(await average(uid), uid).toEqual({ marks_entered: 0, class_average: null });
        }
      });
    });

    it("parent_child_results: a parent's shared results with the class average, when they first saw each, and when a correction to their own child's mark reached them", async () => {
      await inTx(async (as) => {
        await as(null);
        const added = await fillThreeA();
        const children = await childrenOfGroup();
        expect(children).toContain(s.stuPriA);
        await as(TPRI);
        const test = await newTest("Parents' results");
        await client.query("update assessments set component = 'practical' where id = $1", [test.id]);
        // Four marks and one absent: below five marks, so no average yet.
        const others = children.filter((c) => c !== s.stuPriA);
        await giveMark(test.id, s.stuPriA, 14);
        await giveMark(test.id, added[0]!, "absent");
        for (const child of others.filter((c) => c !== added[0])) await giveMark(test.id, child, 16);
        await client.query("update assessments set published_at = now() where id = $1", [test.id]);
        type Result = { test_id: string; obtained_marks: string | null; class_average: string | null; first: boolean; corrected: boolean };
        const results = async (uid: string, child = s.stuPriA) => {
          await as(uid);
          return (
            await client.query<Result>(
              `select test_id, obtained_marks::text, class_average::text,
                      first_shared_at is not null as first, corrected_at is not null as corrected
                 from parent_child_results($1)`,
              [child],
            )
          ).rows.filter((r) => r.test_id === test.id);
        };
        // Published but not shared: the parent sees nothing.
        expect(await results(GPAR)).toEqual([]);
        await as(TPRI);
        await client.query("update assessments set shared_with_parents_at = now() where id = $1", [test.id]);
        const marked = others.length; // every child but the absent one
        expect(await results(GPAR)).toEqual([
          { test_id: test.id, obtained_marks: "14.00", class_average: marked >= 5 ? expect.any(String) : null, first: true, corrected: false },
        ]);
        // The test's session and term, for the chart's every-session switch (the test has no term),
        // and its part of assessment in Rahat's words, then in the school's own once it has them.
        const placed = async () => {
          await as(GPAR);
          return (
            await client.query<{ component: string; session_name: string; term_name: string | null }>(
              "select component, session_name, term_name from parent_child_results($1) where test_id = $2",
              [s.stuPriA, test.id],
            )
          ).rows;
        };
        await as(null);
        const session = await client.query<{ name: string }>(
          "select ses.name from assessments a join academic_sessions ses on ses.id = a.session_id where a.id = $1",
          [test.id],
        );
        expect(await placed()).toEqual([{ component: "Practical", session_name: session.rows[0]!.name, term_name: null }]);
        await as(null);
        await client.query("insert into vocab (school_id, domain, code, label) values ($1, 'assessment_component', 'practical', 'Lab work')", [S1]);
        expect((await placed())[0]!.component).toBe("Lab work");
        // Another family and the staff read nothing through it.
        for (const uid of [GPAR2, GPAR3, P1, TPRI]) {
          expect(await results(uid), uid).toEqual([]);
        }
        // The marks were given two hours ago and parents first saw them an
        // hour ago (one transaction has one now(), so set the clock back on
        // the owner connection, past every trigger).
        await as(null);
        await client.query(
          "update assessment_releases set at = now() - interval '1 hour' where assessment_id = $1 and step = 'shared'",
          [test.id],
        );
        await client.query("set local session_replication_role = replica");
        await client.query("update marks set mark_changed_at = now() - interval '2 hours' where assessment_id = $1", [test.id]);
        await client.query("set local session_replication_role = origin");
        // A correction to another child's mark: shared again, and nothing says this child's changed.
        await as(TPRI);
        await client.query("update assessments set published_at = null where id = $1", [test.id]);
        expect(await results(GPAR)).toEqual([]);
        await as(TPRI);
        await client.query("update marks set status = 'submitted', obtained_marks = 20 where assessment_id = $1 and student_id = $2", [
          test.id,
          added[0],
        ]);
        await client.query("update assessments set published_at = now(), shared_with_parents_at = now() where id = $1", [test.id]);
        const again = await results(GPAR);
        expect(again).toHaveLength(1);
        expect(again[0]).toMatchObject({ obtained_marks: "14.00", first: true, corrected: false });
        // Now five or more marks are in, so the class average shows.
        expect(again[0]!.class_average).not.toBeNull();
        // A correction to this child's own mark: the parent is told when it reached them.
        await as(TPRI);
        await client.query("update assessments set published_at = null where id = $1", [test.id]);
        await client.query("update marks set obtained_marks = 15 where assessment_id = $1 and student_id = $2", [test.id, s.stuPriA]);
        await client.query("update assessments set published_at = now(), shared_with_parents_at = now() where id = $1", [test.id]);
        expect(await results(GPAR)).toEqual([
          { test_id: test.id, obtained_marks: "15.00", class_average: expect.any(String), first: true, corrected: true },
        ]);
      });
    });
  });

  describe("remarks (20261030130000, 20261030150000)", () => {
    const RCT = "00000000-7171-7171-7171-000000000001"; // Teacher, Class teacher of 3-B, teaches nothing
    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    const WRITE = "select write_remark($1, $2, $3, $4, $5) as id";
    const writeParams = (student: string, o: { key?: string; subject?: string | null; body?: string } = {}) => [
      S1,
      o.key ?? randomUUID(),
      student,
      o.subject ?? null,
      o.body ?? "Led the group's science model this week and explained it clearly.",
    ];
    /** Inside inTx, signed in: write a remark and hand back its id. */
    const write = async (student: string, o: Parameters<typeof writeParams>[1] = {}) =>
      one(await client.query<{ id: string }>(WRITE, writeParams(student, o))).id;
    const writeHint = (student: string, o: Parameters<typeof writeParams>[1] = {}) => hintFrom(WRITE, writeParams(student, o));
    /** Inside inTx, signed in: share a Section's open remarks and hand back how many. */
    const shareSection = async (section: string) =>
      one(await client.query<{ n: number }>("select share_section_remarks($1) as n", [section])).n;
    /** Inside inTx, signed in: the remark ids the table rule lets the person read. */
    const readable = async () => (await client.query<{ id: string }>("select id from remarks order by id")).rows.map((r) => r.id);
    /** On the owner connection inside inTx: RCT joins as a Teacher and becomes Class teacher of 3-B. */
    async function classTeacher(): Promise<void> {
      await addStaff(RCT, S1, "teacher", "rct");
      await makeClassTeacher(RCT, s.secPriB);
    }
    /** On the owner connection inside inTx: a member of staff becomes Class
     * teacher of a Section, in place of any Class teacher an earlier block
     * gave it. */
    async function makeClassTeacher(uid: string, section: string): Promise<void> {
      await client.query("delete from responsibility_assignments where code = 'class_teacher' and section_id = $1", [section]);
      await client.query(
        `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
         values ($1, (select id from staff where user_id = $2 and school_id = $1), 'class_teacher', $3, '2026-04-01')`,
        [S1, uid, section],
      );
    }

    it("the Principal, Teacher and Counsellor kinds hold the tick in every school (20261030150000), and no other kind", async () => {
      const held = await client.query<{ k: string }>(
        "select distinct built_in_key as k from staff_kinds where 'remarks.write' = any(codes) order by 1",
      );
      expect(held.rows.map((r) => r.k)).toEqual(["counselor", "principal", "teacher"]);
    });

    it("the tick reaches the children a teacher teaches or looks after, and every child for the principal and counsellor; the office and the admin write none", async () => {
      await inTx(async (as) => {
        await classTeacher();
        const cases: [string, string, string][] = [
          [TPRI, s.stuPriA, "no error"],
          [TPRI, s.stuPriB, "remark_out_of_reach"],
          [TPRI, s.stuSec, "remark_out_of_reach"],
          [RCT, s.stuPriB, "no error"],
          [RCT, s.stuPriA, "remark_out_of_reach"],
          [TSEC, s.stuSec, "no error"],
          [P1, s.stuSec, "no error"],
          [CNS, s.stuPriB, "no error"],
          [OFF, s.stuPriA, "remark_out_of_reach"],
          [ADM, s.stuPriA, "remark_out_of_reach"],
          [P2, s.stuPriA, "remark_not_staff"],
          [GPAR, s.stuPriA, "remark_not_staff"],
          // A child of another school is never one to write about.
          [P1, s.stuS2, "remark_out_of_reach"],
        ];
        for (const [uid, student, hint] of cases) {
          await as(uid);
          expect(await writeHint(student), `${uid} ${student}`).toBe(hint);
        }
        const codes = async (uid: string, student: string) => {
          await as(uid);
          return one(await client.query<{ c: string[] }>("select codes_for_child($1, $2) as c", [S1, student])).c;
        };
        expect(await codes(TPRI, s.stuPriA)).toContain("remarks.write");
        expect(await codes(TPRI, s.stuPriB)).not.toContain("remarks.write");
        expect(await codes(OFF, s.stuPriA)).not.toContain("remarks.write");
        await as(RCT);
        expect(one(await client.query<{ c: string[] }>("select codes_for_section($1, $2) as c", [S1, s.secPriB])).c).toContain(
          "remarks.write",
        );
        // An admin can give the tick to another kind's person; the office then writes.
        await as(null);
        await giveAbility(OFF, "remarks.write");
        await as(OFF);
        expect(await writeHint(s.stuPriA)).toBe("no error");
      });
    });

    it("checks the words and the subject; one open remark per writer, child and subject; the same key writes one remark", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(await writeHint(s.stuPriA, { body: "   " })).toBe("remark_body");
        expect(await writeHint(s.stuPriA, { body: "x".repeat(2001) })).toBe("remark_body");
        await as(P1);
        // The principal teaches the child no subject.
        expect(await writeHint(s.stuPriA, { subject: s.subjS1 })).toBe("remark_subject");
        await as(TPRI);
        const key = randomUUID();
        const first = await write(s.stuPriA, { key, subject: s.subjS1, body: `  ${"Kind to a new classmate. ".repeat(80).trim()}  ` });
        expect(await write(s.stuPriA, { key, body: "Something else" })).toBe(first);
        const row = one(
          await client.query<{ n: number; writer_name: string; shared_at: Date | null }>(
            "select char_length(body) as n, writer_name, shared_at from remarks where id = $1",
            [first],
          ),
        );
        expect(row).toEqual({ n: 1999, writer_name: "tpri", shared_at: null });
        // A second remark on the same child and subject is refused; one about
        // the child as a whole is a different remark.
        expect(await writeHint(s.stuPriA, { subject: s.subjS1 })).toBe("remark_exists");
        expect(await writeHint(s.stuPriA)).toBe("no error");
        expect(await writeHint(s.stuPriA)).toBe("remark_exists");
      });
    });

    it("an open remark is read by its writer and the child's Class teacher; once shared, by whoever sees the child's details and the admin; nobody writes the table directly", async () => {
      await inTx(async (as) => {
        await classTeacher();
        await as(TPRI);
        const mine = await write(s.stuPriA, { subject: s.subjS1 });
        expect(await readable()).toEqual([mine]);
        await as(CNS);
        const about3b = await write(s.stuPriB);
        expect(await readable()).toEqual([about3b]);
        // 3-B's Class teacher reads the counsellor's open remark about her child, not 3-A's.
        await as(RCT);
        expect(await readable()).toEqual([about3b]);
        for (const uid of [P1, OFF, ADM, TSEC, GPAR, P2]) {
          await as(uid);
          expect(await readable(), uid).toEqual([]);
        }
        await as(RCT);
        expect(await shareSection(s.secPriB)).toBe(1);
        for (const uid of [P1, CNS, OFF, ADM, RCT]) {
          await as(uid);
          expect(await readable(), uid).toContain(about3b);
        }
        // Another Section's teacher, a parent and another school read nothing of it.
        for (const uid of [TSEC, GPAR, P2]) {
          await as(uid);
          expect(await readable(), uid).toEqual([]);
        }
        for (const sql of [
          "insert into remarks (school_id, student_id, writer_name, request_key, body) values ($1, $2, 'x', gen_random_uuid(), 'x')",
          "update remarks set body = 'Changed'",
          "delete from remarks",
        ]) {
          await as(TPRI);
          const params = sql.includes("$1") ? [S1, s.stuPriA] : [];
          expect(await attempt(sql, params), sql).toMatchObject({ message: expect.stringMatching(/permission denied/i) });
        }
        // Past their last day, the writer reads nothing of theirs.
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await as(TPRI);
        expect(await readable()).toEqual([]);
      });
    });

    it("the writer changes or deletes an open remark; the Class teacher shares her Section's after the meeting; a shared remark is kept as it was, even on the owner connection", async () => {
      await inTx(async (as) => {
        await makeClassTeacher(TPRI, s.secPriA);
        await as(TPRI);
        const gone = await write(s.stuPriA);
        const kept = await write(s.stuPriA, { subject: s.subjS1 });
        await as(CNS);
        const elsewhere = await write(s.stuPriB);
        await as(P1);
        expect(await hintFrom("select change_remark($1, 'Mine now')", [kept])).toBe("remark_not_yours");
        expect(await hintFrom("select delete_remark($1)", [gone])).toBe("remark_not_yours");
        await as(TPRI);
        expect(await hintFrom("select delete_remark($1)", [gone])).toBe("no error");
        expect(await hintFrom("select change_remark($1, '')", [kept])).toBe("remark_body");
        expect(await hintFrom("select change_remark($1, 'Read the whole story aloud.')", [kept])).toBe("no error");
        // Only the Section's Class teacher shares; the principal and another Section's teacher do not.
        for (const uid of [P1, TSEC, CNS]) {
          await as(uid);
          expect(await hintFrom("select share_section_remarks($1)", [s.secPriA]), uid).toBe("remark_not_class_teacher");
        }
        await as(TPRI);
        expect(await hintFrom("select share_section_remarks($1)", [randomUUID()])).toBe("remark_not_class_teacher");
        expect(await shareSection(s.secPriA)).toBe(1);
        expect(await shareSection(s.secPriA)).toBe(0);
        expect(await hintFrom("select change_remark($1, 'Changed')", [kept])).toBe("remark_shared");
        expect(await hintFrom("select delete_remark($1)", [kept])).toBe("remark_shared");
        // The next meeting starts empty: a new remark on the same subject is welcome.
        const next = await write(s.stuPriA, { subject: s.subjS1 });
        await as(null);
        expect(await hintFrom("update remarks set body = 'Changed' where id = $1", [kept])).toBe("remark_shared");
        expect(await hintFrom("update remarks set shared_at = null where id = $1", [kept])).toBe("remark_shared");
        expect(await hintFrom("update remarks set student_id = $2 where id = $1", [kept, s.stuPriB])).toBe("remark_shared");
        expect(await hintFrom("delete from remarks where id = $1", [kept])).toBe("remark_shared");
        // An open remark keeps its child, subject and writer too.
        expect(await hintFrom("update remarks set student_id = $2 where id = $1", [next, s.stuPriB])).toBe("remark_not_yours");
        expect(await hintFrom("update remarks set subject_id = null where id = $1", [next])).toBe("remark_not_yours");
        expect(await hintFrom("update remarks set writer_user_id = $2 where id = $1", [next, P1])).toBe("remark_not_yours");
        expect(await hintFrom("update remarks set writer_staff_id = null where id = $1", [next])).toBe("no error");
        const row = one(
          await client.query<{ body: string; by: string; open_elsewhere: boolean; n: number }>(
            `select r.body, r.shared_by as by,
                    (select shared_at is null from remarks where id = $2) as open_elsewhere,
                    (select count(*)::int from events e where e.entity_id = $3 and e.action = 'remarks.shared') as n
               from remarks r where r.id = $1`,
            [kept, elsewhere, s.secPriA],
          ),
        );
        expect(row).toEqual({ body: "Read the whole story aloud.", by: TPRI, open_elsewhere: true, n: 1 });
      });
    });

    it("parent_child_remarks: a confirmed parent reads what was shared about their child, never an open remark", async () => {
      await inTx(async (as) => {
        await makeClassTeacher(TPRI, s.secPriA);
        await as(TPRI);
        const english = await write(s.stuPriA, { subject: s.subjS1, body: "Read the whole story aloud." });
        await as(CNS);
        const whole = await write(s.stuPriA, { body: "Settled well into the new Section." });
        await as(TPRI);
        await shareSection(s.secPriA);
        const open = await write(s.stuPriA, { subject: s.subjS1 });
        const rows = async (uid: string, student: string) => {
          await as(uid);
          return (
            await client.query<{ remark_id: string; written_by: string; subject: string | null; body: string }>(
              "select remark_id, written_by, subject, body from parent_child_remarks($1)",
              [student],
            )
          ).rows;
        };
        const gpar = await rows(GPAR, s.stuPriA);
        // The remark about the child as a whole comes before the subjects.
        expect(gpar.map((r) => r.remark_id)).toEqual([whole, english]);
        expect(gpar.map((r) => r.remark_id)).not.toContain(open);
        expect(gpar[1]).toMatchObject({ written_by: "tpri", subject: "English", body: "Read the whole story aloud." });
        // Another family, a parent who has not said yes, and staff read nothing through it.
        for (const [uid, student] of [[GPAR2, s.stuPriA], [GPAR3, s.stuSec], [TPRI, s.stuPriA], [P1, s.stuPriA]] as const) {
          expect(await rows(uid, student), uid).toEqual([]);
        }
      });
    });

    it("the writer's panel: the child's published results in the subjects the writer teaches them, in every subject for staff who see published results, and the brothers and sisters by name and Class", async () => {
      await inTx(async (as) => {
        await classTeacher();
        await client.query("update assessments set published_at = now() where id = $1", [s.asmPriB]);
        // 3-A also studies General Knowledge, which TPRI does not teach, and
        // has a published General Knowledge test.
        const gk = await insId("insert into subjects (school_id, name) values ($1, 'General Knowledge') returning id", [S1]);
        await client.query(
          `insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to)
           values ($1, $2, $3, $4, 'whole_section')`,
          [S1, s.sess1, s.lvl3, gk],
        );
        const asmGk = await insAssessment(S1, await groupOf(s.secPriA, gk));
        await insMark(S1, asmGk, s.stuPriA);
        await client.query("update assessments set published_at = now() where id = $1", [asmGk]);
        await client.query(
          `insert into student_guardians (school_id, student_id, guardian_id, relation)
           select school_id, $2, guardian_id, 'father' from student_guardians where student_id = $1 limit 1`,
          [s.stuPriA, s.stuPriB],
        );
        const sibling = one(await client.query<{ n: string }>("select full_name as n from students where id = $1", [s.stuPriB])).n;
        const results = async (uid: string, student: string) => {
          await as(uid);
          return (await client.query<{ test_id: string }>("select test_id from remark_child_results($1)", [student])).rows.map(
            (r) => r.test_id,
          );
        };
        // 3-B's Class teacher teaches no subject; her panel shows 3-B's
        // published English test, as the marks table does for her Section.
        expect(await results(RCT, s.stuPriB)).toEqual([s.asmPriB]);
        // 3-A's English teacher sees the child's published English results
        // and never the General Knowledge test beside them.
        const tpri = await results(TPRI, s.stuPriA);
        expect(tpri).toContain(s.asmPubPriA);
        expect(tpri).not.toContain(asmGk);
        expect(tpri).not.toContain(s.asmPriA);
        // The principal and the counsellor already see every published result.
        for (const uid of [P1, CNS]) {
          expect(await results(uid, s.stuPriA), uid).toEqual(expect.arrayContaining([s.asmPubPriA, asmGk]));
        }
        for (const [uid, student] of [[TSEC, s.stuPriA], [TPRI, s.stuPriB], [GPAR, s.stuPriA], [OFF, s.stuPriA]] as const) {
          expect(await results(uid, student), `${uid} ${student}`).toEqual([]);
        }
        // Given the tick for the whole school, 7-A's English teacher may write
        // about a 3-A child she does not teach; her panel shows none of the
        // child's results.
        await as(null);
        await giveAbility(TSEC, "remarks.write");
        await as(TSEC);
        expect(await writeHint(s.stuPriA)).toBe("no error");
        expect(await results(TSEC, s.stuPriA)).toEqual([]);
        const siblings = async (uid: string, student: string) => {
          await as(uid);
          return (await client.query<{ full_name: string; class_label: string | null }>("select * from remark_child_siblings($1)", [student]))
            .rows;
        };
        const seen = await siblings(TPRI, s.stuPriA);
        expect(seen.map((r) => r.full_name)).toEqual([sibling]);
        expect(seen[0].class_label).not.toBeNull();
        for (const [uid, student] of [[RCT, s.stuPriA], [P2, s.stuPriA], [GPAR, s.stuPriA]] as const) {
          expect(await siblings(uid, student), `${uid} ${student}`).toEqual([]);
        }
      });
    });

    it("nobody signed in reaches remarks or their functions", async () => {
      const someone = "00000000-0000-0000-0000-000000000000";
      for (const sql of [
        "select * from remarks",
        `select write_remark('${S1}', gen_random_uuid(), '${someone}', null, 'x')`,
        `select change_remark('${someone}', 'x')`,
        `select delete_remark('${someone}')`,
        `select share_section_remarks('${someone}')`,
        `select * from parent_child_remarks('${someone}')`,
        `select * from remark_child_results('${someone}')`,
        `select * from remark_child_siblings('${someone}')`,
      ]) {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(sql), sql).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      }
    });
    it("the screens' functions are for signed-in people only; the guard and checks are no one's to call", async () => {
      const can = async (role: string, fn: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).ok;
      for (const fn of [
        "write_remark(uuid,uuid,uuid,uuid,text)",
        "change_remark(uuid,text)",
        "delete_remark(uuid)",
        "share_section_remarks(uuid)",
        "parent_child_remarks(uuid)",
        "remark_child_results(uuid)",
        "remark_child_siblings(uuid)",
      ]) {
        expect(await can("authenticated", fn), fn).toBe(true);
        expect(await can("anon", fn), fn).toBe(false);
        expect(await can("service_role", fn), fn).toBe(false);
      }
      for (const fn of ["remarks_guard()", "remark_checks(uuid,uuid,uuid,text)", "remark_open_for_writer(uuid)"]) {
        for (const role of ["authenticated", "service_role", "anon"]) expect(await can(role, fn), `${role} ${fn}`).toBe(false);
      }
    });
  });

  describe("memory (20261031120000)", () => {
    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    const REMEMBER = "select remember($1, $2, $3, $4, $5, null, $6, $7) as id";
    /** Inside inTx, signed in: a diary entry's id, or the hint that refused it. */
    const remember = async (
      side: string,
      o: { kind?: string; body?: string; due?: string | null; student?: string | null; key?: string; school?: string } = {},
    ) =>
      one(
        await client.query<{ id: string }>(REMEMBER, [
          o.school ?? S1,
          o.key ?? randomUUID(),
          side,
          o.kind ?? "note",
          o.body ?? "Mother asks for calls after 6 pm.",
          o.due ?? null,
          o.student ?? null,
        ]),
      ).id;
    const rememberHint = (side: string, o: Parameters<typeof remember>[1] = {}) =>
      hintFrom(REMEMBER, [o.school ?? S1, o.key ?? randomUUID(), side, o.kind ?? "note", o.body ?? "x", o.due ?? null, o.student ?? null]);
    const NOTE = "select note_for_record($1, $2, $3, null, $4, $5) as id";
    /** Inside inTx, signed in: a note on record's id. */
    const noteForRecord = async (o: { student?: string | null; application?: string | null; body?: string; key?: string } = {}) =>
      one(
        await client.query<{ id: string }>(NOTE, [
          S1,
          o.key ?? randomUUID(),
          o.body ?? "Must sit in front: weak eyesight, parents told.",
          o.student === undefined ? s.stuPriA : o.student,
          o.application ?? null,
        ]),
      ).id;
    const noteHint = (o: { student?: string | null; application?: string | null } = {}) =>
      hintFrom(NOTE, [S1, randomUUID(), "Sits in front.", o.student === undefined ? s.stuPriA : o.student, o.application ?? null]);
    const ids = async (sql: string, params: unknown[] = []) =>
      (await client.query<{ id: string }>(sql, params)).rows.map((r) => r.id);
    /** On the owner connection inside inTx: one admission application at school 1. */
    const application = () =>
      insId(
        `insert into admission_applications (school_id, session_id, class_level_id, reference, kind, status, first_name,
                                             date_of_birth, gender, address, pincode, first_time_in_school, declared)
         values ($1, $2, $3, 'ADM-0000-0A01', 'application', 'submitted', 'Asha', '2020-06-01', 'girl', '1 Main Road',
                 '110001', true, true) returning id`,
        [S1, s.sess1, s.lvl3],
      );

    it("children_i_may_read: staff by the details rule, a parent by the links they confirmed (#308)", async () => {
      await inTx(async (as) => {
        const read = async (uid: string) => {
          await as(uid);
          return (await client.query<{ id: string }>("select children_i_may_read() as id")).rows.map((r) => r.id);
        };
        expect(await read(TPRI)).toContain(s.stuPriA);
        expect(await read(TPRI)).not.toContain(s.stuPriB);
        expect(await read(P1)).toEqual(expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]));
        expect(await read(P1)).not.toContain(s.stuS2);
        expect((await read(GPAR)).sort()).toEqual([s.stuPriA]);
        expect((await read(GPAR2)).sort()).toEqual([s.stuPriB, s.stuS2].sort());
        // A link never confirmed reads nothing.
        expect(await read(GPAR3)).toEqual([]);
      });
    });

    it("a diary is written on the side the person belongs to, about what they reach; the same key writes one entry", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(await rememberHint("staff", { student: s.stuPriA })).toBe("no error");
        expect(await rememberHint("staff", { student: s.stuPriB })).toBe("memory_out_of_reach");
        expect(await rememberHint("staff", { student: s.stuS2 })).toBe("memory_out_of_reach");
        expect(await rememberHint("parent")).toBe("memory_not_member");
        expect(await rememberHint("staff", { body: "   " })).toBe("memory_body");
        expect(await rememberHint("staff", { body: "x".repeat(2001) })).toBe("memory_body");
        expect(await rememberHint("staff", { kind: "wish" })).toBe("memory_kind");
        expect(await rememberHint("staff", { kind: "commitment" })).toBe("memory_dates");
        expect(await rememberHint("staff", { kind: "note", due: "2026-11-07" })).toBe("memory_dates");
        expect(await rememberHint("staff", { kind: "commitment", due: "2026-11-07" })).toBe("no error");
        expect(await rememberHint("staff", { kind: "preference" })).toBe("no error");
        const key = randomUUID();
        const first = await remember("staff", { key, body: "  Send the PTM slips.  " });
        expect(await remember("staff", { key, body: "Something else" })).toBe(first);
        await as(null);
        expect(one(await client.query("select body, about_on = " + TODAY + " as today, side, chain_id = id as first from personal_memory where id = $1", [first])))
          .toEqual({ body: "Send the PTM slips.", today: true, side: "staff", first: true });
        await as(GPAR);
        expect(await rememberHint("parent", { student: s.stuPriA })).toBe("no error");
        expect(await rememberHint("parent", { student: s.stuPriB })).toBe("memory_out_of_reach");
        expect(await rememberHint("parent", { kind: "commitment", due: "2026-11-07" })).toBe("memory_kind");
        expect(await rememberHint("staff")).toBe("memory_not_member");
        await as(GPAR3);
        expect(await rememberHint("parent")).toBe("memory_not_member");
        await as(P2);
        expect(await rememberHint("staff")).toBe("memory_not_member");
        expect(await rememberHint("staff", { school: S2 })).toBe("no error");
      });
    });

    it("nobody reads a diary but its owner, the principal and the admin included; a leaver reads nothing from the day after", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const mine = await remember("staff", { student: s.stuPriA });
        expect(await ids("select id from personal_memory")).toEqual([mine]);
        expect((await client.query("select entry_id from my_memory_list($1, 'staff')", [S1])).rows).toHaveLength(1);
        expect((await client.query("select entry_id from memory_about($1, $2)", [S1, s.stuPriA])).rows).toHaveLength(1);
        await as(GPAR);
        const theirs = await remember("parent", { student: s.stuPriA });
        expect(await ids("select id from personal_memory")).toEqual([theirs]);
        for (const uid of [P1, ADM, OFF, CNS, TSEC, P2, GPAR2]) {
          await as(uid);
          expect(await ids("select id from personal_memory"), uid).toEqual([]);
          expect((await client.query("select * from my_memory_list($1, 'staff')", [S1])).rows, uid).toEqual([]);
          expect((await client.query("select entry_id from memory_about($1, $2)", [S1, s.stuPriA])).rows, uid).toEqual([]);
        }
        // The teacher's last day was yesterday: the diary is hidden and closed to her.
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await as(TPRI);
        expect(await ids("select id from personal_memory")).toEqual([]);
        expect((await client.query("select * from my_memory_list($1, 'staff')", [S1])).rows).toEqual([]);
        expect(await rememberHint("staff")).toBe("memory_not_member");
        expect(await hintFrom("select forget_memory($1)", [mine])).toBe("memory_not_yours");
        // Her last day today: still hers.
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await as(TPRI);
        expect(await ids("select id from personal_memory")).toEqual([mine]);
      });
    });

    it("a correction keeps the old version, replaced; close, done and forget act on the current version, for its owner only", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const first = await remember("staff", { kind: "commitment", due: "2026-11-07", body: "Send the PTM slips." });
        const key = randomUUID();
        const CORRECT = "select correct_memory($1, $2, $3, null, $4) as id";
        const second = one(await client.query<{ id: string }>(CORRECT, [first, key, "Send the PTM slips to 3-A.", "2026-11-08"])).id;
        expect(one(await client.query<{ id: string }>(CORRECT, [first, key, "Again", null])).id).toBe(second);
        expect(await hintFrom(CORRECT, [first, randomUUID(), "Again", null])).toBe("memory_replaced");
        const list = await client.query<{ entry_id: string; corrected: boolean; due_on: string }>(
          "select entry_id, corrected, due_on::text from my_memory_list($1, 'staff')",
          [S1],
        );
        expect(list.rows).toEqual([{ entry_id: second, corrected: true, due_on: "2026-11-08" }]);
        expect((await client.query("select entry_id from my_memory_list($1, 'staff', true)", [S1])).rows).toHaveLength(2);
        expect(await hintFrom("select close_memory($1, $2)", [second, "2020-01-01"])).toBe("memory_dates");
        expect(await hintFrom(`select close_memory($1, ${TODAY})`, [second])).toBe("no error");
        expect(await hintFrom("select memory_done($1, true)", [second])).toBe("no error");
        const note = await remember("staff");
        expect(await hintFrom("select memory_done($1, true)", [note])).toBe("memory_kind");
        // Nobody else touches it.
        await as(P1);
        for (const sql of [
          "select correct_memory($1, gen_random_uuid(), 'x')",
          "select close_memory($1, null)",
          "select memory_done($1, false)",
          "select forget_memory($1)",
          "select memory_copy_made($1, 'failed')",
        ]) {
          expect(await hintFrom(sql, [second]), sql).toBe("memory_not_yours");
        }
        await as(TPRI);
        expect(await hintFrom("select memory_copy_made($1, 'sent')", [second])).toBe("memory_copy");
        expect(await hintFrom("select memory_copy_made($1, 'sent', 'doc-2', array['m-1'])", [second])).toBe("no error");
        await as(null);
        await client.query("update personal_memory set copy_state = 'sent', copy_document_id = 'doc-1' where id = $1", [first]);
        await as(TPRI);
        const gone = (await client.query<{ d: string }>("select forget_memory($1) as d", [second])).rows.map((r) => r.d).sort();
        expect(gone).toEqual(["doc-1", "doc-2"]);
        await as(null);
        expect((await client.query("select 1 from personal_memory where chain_id = $1", [first])).rowCount).toBe(0);
        expect((await client.query("select 1 from personal_memory where id = $1", [note])).rowCount).toBe(1);
      });
    });

    it("the guard keeps who, what about and the words; a replaced version changes for nobody", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const first = await remember("staff", { student: s.stuPriA });
        await client.query("select correct_memory($1, gen_random_uuid(), 'Corrected.')", [first]);
        const current = one(await client.query<{ id: string }>("select id from personal_memory where replaced_at is null")).id;
        await as(null);
        expect(await hintFrom("update personal_memory set body = 'Changed' where id = $1", [current])).toBe("memory_fixed");
        expect(await hintFrom("update personal_memory set student_id = $2 where id = $1", [current, s.stuPriB])).toBe("memory_fixed");
        expect(await hintFrom("update personal_memory set owner_user_id = $2 where id = $1", [current, P1])).toBe("memory_fixed");
        expect(await hintFrom("update personal_memory set until_on = about_on where id = $1", [first])).toBe("memory_replaced");
        expect(await hintFrom("update personal_memory set replaced_at = null where id = $1", [first])).toBe("memory_replaced");
        expect(await hintFrom("update personal_memory set copy_state = 'failed' where id = $1", [first])).toBe("no error");
        expect(await hintFrom("update personal_memory set until_on = about_on where id = $1", [current])).toBe("no error");
        // Signed in, nobody writes the table directly.
        await as(TPRI);
        for (const sql of [
          "insert into personal_memory (school_id, owner_user_id, side, chain_id, kind, body, about_on, request_key) values ($1, $2, 'staff', gen_random_uuid(), 'note', 'x', current_date, gen_random_uuid())",
          "update personal_memory set body = 'x'",
          "delete from personal_memory",
        ]) {
          expect((await attempt(sql, sql.startsWith("insert") ? [S1, TPRI] : []))?.message, sql).toMatch(/permission denied/i);
        }
      });
    });

    it("a child the writer no longer reaches is masked in their diary and hidden from the child's page", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const entry = await remember("staff", { student: s.stuPriA });
        await as(null);
        await client.query(`update teaching_assignments set valid_to = ${TODAY} - 1 where id = $1`, [s.taPri]);
        await as(TPRI);
        const row = one(
          await client.query("select entry_id, student_id, child_name, child_masked from my_memory_list($1, 'staff')", [S1]),
        );
        expect(row).toEqual({ entry_id: entry, student_id: null, child_name: null, child_masked: true });
        expect((await client.query("select * from memory_about($1, $2)", [S1, s.stuPriA])).rows).toEqual([]);
      });
    });

    it("the shared file on a child: written by staff who reach the child, read by colleagues and the admin, never by parents", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const note = await noteForRecord();
        expect(await noteHint({ student: s.stuPriB })).toBe("memory_out_of_reach");
        expect(await noteHint({ student: null })).toBe("memory_about");
        for (const uid of [ADM, GPAR, P2]) {
          await as(uid);
          expect(await noteHint(), uid).toBe("memory_not_member");
        }
        for (const uid of [TPRI, P1, CNS, ADM]) {
          await as(uid);
          expect(await ids("select id from record_notes"), uid).toEqual([note]);
          const about = await client.query<{ entry_id: string; on_record: boolean }>(
            "select entry_id, on_record from memory_about($1, $2)",
            [S1, s.stuPriA],
          );
          expect(about.rows, uid).toEqual([{ entry_id: note, on_record: true }]);
        }
        for (const uid of [TSEC, GPAR, GPAR2, P2]) {
          await as(uid);
          expect(await ids("select id from record_notes"), uid).toEqual([]);
          expect(
            (await client.query("select entry_id from memory_about($1, $2) where on_record", [S1, s.stuPriA])).rows,
            uid,
          ).toEqual([]);
        }
        // Corrected and closed by its writer only.
        await as(P1);
        expect(await hintFrom("select correct_record_note($1, gen_random_uuid(), 'x')", [note])).toBe("memory_not_yours");
        expect(await hintFrom("select close_record_note($1, null)", [note])).toBe("memory_not_yours");
        await as(TPRI);
        const second = one(
          await client.query<{ id: string }>("select correct_record_note($1, gen_random_uuid(), 'Sits in the front row.') as id", [note]),
        ).id;
        expect(await hintFrom("select close_record_note($1, null)", [note])).toBe("memory_replaced");
        expect(await hintFrom(`select close_record_note($1, ${TODAY})`, [second])).toBe("no error");
        expect(await hintFrom("select memory_copy_made($1, 'sent', 'doc-r', '{}')", [second])).toBe("no error");
        // Removed only by the admin, every version, with a line in the ledger.
        for (const uid of [TPRI, P1]) {
          await as(uid);
          expect(await hintFrom("select remove_record_note($1)", [second]), uid).toBe("memory_not_admin");
        }
        await as(ADM);
        expect((await client.query<{ d: string }>("select remove_record_note($1) as d", [second])).rows.map((r) => r.d)).toEqual(["doc-r"]);
        await as(null);
        expect((await client.query("select 1 from record_notes where chain_id = $1", [note])).rowCount).toBe(0);
        const logged = one(
          await client.query("select entity_id, payload ? 'chain_id' as has_chain from events where action = 'record_note.removed'"),
        );
        expect(logged).toEqual({ entity_id: s.stuPriA, has_chain: true });
        // A child with a note on record, and nothing else, is never deleted.
        const kid = await insStudent(S1, "Noted Only");
        await as(P1);
        await noteForRecord({ student: kid });
        await as(null);
        expect((await attempt("delete from students where id = $1", [kid]))?.message).toMatch(/record_notes/);
      });
    });

    it("the guard keeps a note on record as written; signed in, nobody writes the table directly", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const note = await noteForRecord();
        await as(null);
        expect(await hintFrom("update record_notes set body = 'Changed' where id = $1", [note])).toBe("memory_fixed");
        expect(await hintFrom("update record_notes set writer_user_id = $2 where id = $1", [note, P1])).toBe("memory_fixed");
        expect(await hintFrom("update record_notes set writer_staff_id = null where id = $1", [note])).toBe("no error");
        await as(TPRI);
        for (const sql of ["update record_notes set body = 'x'", "delete from record_notes"]) {
          expect((await attempt(sql))?.message, sql).toMatch(/permission denied/i);
        }
      });
    });

    it("an application's notes: for staff who handle admissions and the admin", async () => {
      await inTx(async (as) => {
        const app = await application();
        await as(OFF);
        const note = await noteForRecord({ student: null, application: app, body: "Father called about the transfer certificate." });
        const mine = await remember("staff", { body: "Call back on Monday." });
        expect(await hintFrom("select remember($1, gen_random_uuid(), 'staff', 'note', 'x', null, null, null, null, $2)", [S1, app]))
          .toBe("no error");
        expect(mine).toBeTruthy();
        expect((await client.query("select entry_id from application_notes($1, $2) where on_record", [S1, app])).rows).toEqual([
          { entry_id: note },
        ]);
        await as(ADM);
        expect(await ids("select id from record_notes")).toEqual([note]);
        await as(TPRI);
        expect(await noteHint({ student: null, application: app })).toBe("memory_out_of_reach");
        expect(await hintFrom("select remember($1, gen_random_uuid(), 'staff', 'note', 'x', null, null, null, null, $2)", [S1, app]))
          .toBe("memory_out_of_reach");
        expect(await ids("select id from record_notes")).toEqual([]);
        expect((await client.query("select * from application_notes($1, $2)", [S1, app])).rows).toEqual([]);
      });
    });

    it("place_as_of and child_timeline: a child's place on a day and story by date, for those who may read the child", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        await noteForRecord();
        for (const uid of [P1, TPRI, GPAR]) {
          await as(uid);
          const place = await client.query<{ section_id: string }>(`select section_id from place_as_of($1, $2, ${TODAY})`, [
            S1,
            s.stuPriA,
          ]);
          expect(place.rows, uid).toEqual([{ section_id: s.secPriA }]);
        }
        await as(P1);
        expect((await client.query("select * from place_as_of($1, $2, '2020-01-01')", [S1, s.stuPriA])).rows).toEqual([]);
        const story = (await client.query<{ what: string }>("select what from child_timeline($1, $2)", [S1, s.stuPriA])).rows.map(
          (r) => r.what,
        );
        expect(story).toEqual(expect.arrayContaining(["admitted", "placed", "note_on_record"]));
        for (const uid of [TSEC, GPAR, P2, ADM]) {
          await as(uid);
          expect((await client.query("select * from child_timeline($1, $2)", [S1, s.stuPriA])).rows, uid).toEqual([]);
        }
        for (const uid of [TSEC, GPAR2, P2]) {
          await as(uid);
          expect((await client.query(`select * from place_as_of($1, $2, ${TODAY})`, [S1, s.stuPriA])).rows, uid).toEqual([]);
        }
      });
    });

    describe("Rahat picks up promises from saved notes (20261101210000)", () => {
      const PROMISE = "select rahat_promise($1, $2, $3, $4::date, 'jev-1.14.0') as id";
      const day = async (offset: number) => one(await client.query<{ d: string }>(`select (${TODAY} + ${offset})::text as d`)).d;
      /** Inside inTx, signed in: what rahat_promise answered (the promise's id or null), or the hint that refused it. */
      const pickUp = async (table: string, version: string, body: string, due: string) => {
        await client.query("savepoint pick_up");
        try {
          const id = one(await client.query<{ id: string | null }>(PROMISE, [table, version, body, due])).id;
          await client.query("release savepoint pick_up");
          return id;
        } catch (e) {
          await client.query("rollback to savepoint pick_up");
          return (e as PgError).hint ?? "no hint";
        }
      };

      it("adds the promise once per note, in the note's own words, due from today to a year ahead, as its writer", async () => {
        await inTx(async (as) => {
          const friday = await day(3);
          await as(TPRI);
          const note = await remember("staff", { student: s.stuPriA, body: "Riya was absent on Monday. I will call her mother on Friday." });
          expect(await hintFrom(PROMISE, ["personal_memory", note, "I will call her father.", friday])).toBe("memory_body");
          expect(await hintFrom(PROMISE, ["personal_memory", note, "   ", friday])).toBe("memory_body");
          expect(await hintFrom(PROMISE, ["personal_memory", note, "I will call her mother on Friday.", await day(-1)])).toBe("memory_dates");
          expect(await hintFrom(PROMISE, ["personal_memory", note, "I will call her mother on Friday.", await day(367)])).toBe("memory_dates");
          expect(await hintFrom(PROMISE, ["diary", note, "I will call her mother on Friday.", friday])).toBe("memory_not_yours");
          // Nobody else picks a promise up from it, the principal included.
          for (const uid of [P1, ADM, TSEC]) {
            await as(uid);
            expect(await hintFrom(PROMISE, ["personal_memory", note, "I will call her mother on Friday.", friday]), uid).toBe("memory_not_yours");
          }
          await as(TPRI);
          const promise = await pickUp("personal_memory", note, " I will call her mother on Friday. ", friday);
          expect(promise).toMatch(/^[0-9a-f-]{36}$/);
          // Once per note: again, or after the note is corrected, adds nothing.
          expect(await pickUp("personal_memory", note, "I will call her mother on Friday.", friday)).toBeNull();
          const corrected = one(
            await client.query<{ id: string }>("select correct_memory($1, gen_random_uuid(), 'I will call her mother on Friday at 4.') as id", [note]),
          ).id;
          expect(await pickUp("personal_memory", corrected, "I will call her mother on Friday at 4.", friday)).toBeNull();
          const list = await client.query<{ kind: string; body: string; due_on: string; student_id: string }>(
            "select kind, body, due_on::text, student_id from my_memory_list($1, 'staff') where kind = 'commitment'",
            [S1],
          );
          expect(list.rows).toEqual([{ kind: "commitment", body: "I will call her mother on Friday.", due_on: friday, student_id: s.stuPriA }]);
          expect(one(await client.query("select source, about_on = " + TODAY + " as today from personal_memory where id = $1", [promise]))).toEqual({
            source: "rahat",
            today: true,
          });
          // The reads are nobody's to read or write directly, the writer's included.
          expect((await attempt("select * from rahat_promise_reads"))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from rahat_promise_reads"))?.message).toMatch(/permission denied/i);
          await as(null);
          expect(
            (await client.query("select from_table, from_chain = $2 as same_note, promise_chain = $3 as same_promise, outcome, model from rahat_promise_reads where owner_user_id = $1", [TPRI, note, promise])).rows,
          ).toEqual([{ from_table: "personal_memory", same_note: true, same_promise: true, outcome: "promise", model: "jev-1.14.0" }]);
        });
      });

      it("reads only a current, still-true staff note: a preference, a promise, a closed or corrected note adds nothing", async () => {
        await inTx(async (as) => {
          const today = await day(0);
          await as(TPRI);
          const preference = await remember("staff", { kind: "preference", body: "Calls after 6 pm today." });
          expect(await pickUp("personal_memory", preference, "Calls after 6 pm today.", today)).toBeNull();
          const own = await remember("staff", { kind: "commitment", due: today, body: "Send the slips today." });
          expect(await pickUp("personal_memory", own, "Send the slips today.", today)).toBeNull();
          const closed = await remember("staff", { body: "I'll send the slips today." });
          await client.query(`select close_memory($1, ${TODAY})`, [closed]);
          expect(await pickUp("personal_memory", closed, "I'll send the slips today.", today)).toBeNull();
          const old = await remember("staff", { body: "I'll send the slips today." });
          await client.query("select correct_memory($1, gen_random_uuid(), 'Sent the slips.')", [old]);
          expect(await pickUp("personal_memory", old, "I'll send the slips today.", today)).toBeNull();
          await as(GPAR);
          const parents = await remember("parent", { student: s.stuPriA, body: "I'll sign the slip today." });
          expect(await hintFrom(PROMISE, ["personal_memory", parents, "I'll sign the slip today.", today])).toBe("memory_not_member");
          // A leaver picks nothing up from the day after their last.
          await as(TPRI);
          const note = await remember("staff", { body: "I'll send the slips today." });
          await as(null);
          await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
          await as(TPRI);
          expect(await hintFrom(PROMISE, ["personal_memory", note, "I'll send the slips today.", today])).toBe("memory_not_member");
        });
      });

      it("picks up a promise from a note on record for its writer alone, about the same child", async () => {
        await inTx(async (as) => {
          const friday = await day(3);
          await as(TPRI);
          const onRecord = await noteForRecord({ body: "Weak eyesight. I'll tell the counsellor by Friday." });
          await as(P1);
          expect(await hintFrom(PROMISE, ["record_notes", onRecord, "I'll tell the counsellor by Friday.", friday])).toBe("memory_not_yours");
          await as(TPRI);
          const promise = await pickUp("record_notes", onRecord, "I'll tell the counsellor by Friday.", friday);
          expect(promise).toMatch(/^[0-9a-f-]{36}$/);
          expect(await pickUp("record_notes", onRecord, "I'll tell the counsellor by Friday.", friday)).toBeNull();
          expect(one(await client.query("select kind, source, student_id, side from personal_memory where id = $1", [promise]))).toEqual({
            kind: "commitment",
            source: "rahat",
            student_id: s.stuPriA,
            side: "staff",
          });
          // The writer's own diary only: the principal, who reads the note on record, sees no promise.
          await as(P1);
          expect(await ids("select id from personal_memory")).toEqual([]);
        });
      });

      it("\"Not a promise\" takes Rahat's promise off for good, and its note is never picked up again; a promise of the person's own stays theirs to delete", async () => {
        await inTx(async (as) => {
          const friday = await day(3);
          await as(TPRI);
          const note = await remember("staff", { body: "I'll send the PTM slips by Friday." });
          const promise = (await pickUp("personal_memory", note, "I'll send the PTM slips by Friday.", friday)) as string;
          const changed = one(
            await client.query<{ id: string }>("select correct_memory($1, gen_random_uuid(), 'I''ll send the PTM slips by Friday noon.') as id", [promise]),
          ).id;
          await as(null);
          await client.query("update personal_memory set copy_state = 'sent', copy_document_id = 'doc-p1' where id = $1", [promise]);
          await client.query("update personal_memory set copy_state = 'sent', copy_document_id = 'doc-p2' where id = $1", [changed]);
          await as(P1);
          expect(await hintFrom("select not_a_promise($1)", [changed])).toBe("memory_not_yours");
          await as(TPRI);
          expect(await hintFrom("select not_a_promise($1)", [promise])).toBe("memory_replaced");
          const own = await remember("staff", { kind: "commitment", due: friday, body: "Send the slips." });
          expect(await hintFrom("select not_a_promise($1)", [own])).toBe("memory_kind");
          expect(await hintFrom("select not_a_promise($1)", [note])).toBe("memory_kind");
          const gone = (await client.query<{ d: string }>("select not_a_promise($1) as d", [changed])).rows.map((r) => r.d).sort();
          expect(gone).toEqual(["doc-p1", "doc-p2"]);
          expect(await ids("select id from personal_memory where chain_id = $1", [promise])).toEqual([]);
          const again = one(await client.query<{ id: string }>("select correct_memory($1, gen_random_uuid(), 'I''ll send the PTM slips by Friday, all of them.') as id", [note])).id;
          expect(await pickUp("personal_memory", again, "I'll send the PTM slips by Friday, all of them.", friday)).toBeNull();
          await as(null);
          expect(
            one(await client.query("select outcome, decided_at is not null as decided from rahat_promise_reads where owner_user_id = $1", [TPRI])),
          ).toEqual({ outcome: "not_a_promise", decided: true });
        });
      });
    });

    it("nobody signed in reaches memory or its functions", async () => {
      const someone = "00000000-0000-0000-0000-000000000000";
      for (const sql of [
        "select * from personal_memory",
        "select * from record_notes",
        "select children_i_may_read()",
        `select remember('${S1}', gen_random_uuid(), 'staff', 'note', 'x')`,
        `select correct_memory('${someone}', gen_random_uuid(), 'x')`,
        `select close_memory('${someone}', null)`,
        `select memory_done('${someone}', true)`,
        `select forget_memory('${someone}')`,
        "select * from rahat_promise_reads",
        `select rahat_promise('personal_memory', '${someone}', 'x', current_date, 'jev')`,
        `select not_a_promise('${someone}')`,
        `select note_for_record('${S1}', gen_random_uuid(), 'x', null, '${someone}')`,
        `select correct_record_note('${someone}', gen_random_uuid(), 'x')`,
        `select close_record_note('${someone}', null)`,
        `select remove_record_note('${someone}')`,
        `select memory_copy_made('${someone}', 'failed')`,
        `select * from my_memory_list('${S1}', 'staff')`,
        `select * from memory_about('${S1}', '${someone}')`,
        `select * from application_notes('${S1}', '${someone}')`,
        `select * from place_as_of('${S1}', '${someone}', current_date)`,
        `select * from child_timeline('${S1}', '${someone}')`,
      ]) {
        await client.query("begin");
        try {
          await client.query("set local role anon");
          await expect(client.query(sql), sql).rejects.toThrow(/permission denied/i);
        } finally {
          await client.query("rollback");
        }
      }
    });

    it("the screens' functions are for signed-in people only; the guard and checks are no one's to call", async () => {
      const can = async (role: string, fn: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).ok;
      for (const fn of [
        "children_i_may_read()",
        "memory_side_open(uuid,text)",
        "remember(uuid,uuid,text,text,text,date,date,uuid,uuid,uuid,uuid,text)",
        "correct_memory(uuid,uuid,text,date,date)",
        "close_memory(uuid,date)",
        "memory_done(uuid,boolean)",
        "forget_memory(uuid)",
        "rahat_promise(text,uuid,text,date,text)",
        "not_a_promise(uuid)",
        "note_for_record(uuid,uuid,text,date,uuid,uuid,text)",
        "correct_record_note(uuid,uuid,text,date)",
        "close_record_note(uuid,date)",
        "remove_record_note(uuid)",
        "memory_copy_made(uuid,text,text,text[])",
        "my_memory_list(uuid,text,boolean)",
        "memory_about(uuid,uuid)",
        "application_notes(uuid,uuid)",
        "place_as_of(uuid,uuid,date)",
        "child_timeline(uuid,uuid)",
      ]) {
        expect(await can("authenticated", fn), fn).toBe(true);
        expect(await can("anon", fn), fn).toBe(false);
        expect(await can("service_role", fn), fn).toBe(false);
      }
      for (const fn of [
        "memory_rows_guard()",
        "memory_text_checks(text,date)",
        "memory_about_checks(uuid,text,uuid,uuid,uuid,uuid)",
        "memory_current_for_owner(uuid)",
        "record_note_checks(uuid,uuid,uuid)",
        "record_note_current_for_writer(uuid)",
      ]) {
        for (const role of ["authenticated", "service_role", "anon"]) expect(await can(role, fn), `${role} ${fn}`).toBe(false);
      }
    });
  });

  describe("Rahat's clock and memory's upkeep (20261031200000)", () => {
    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    const deniedFor = async (uid: string, sql: string, params: unknown[] = []) =>
      expect(asUser(uid, (c) => c.query(sql, params))).rejects.toThrow(/permission denied/i);
    /** Inside inTx, on the owner connection: run as service_role, then back to the owner. */
    const asClock = async <T>(fn: () => Promise<T>): Promise<T> => {
      await client.query("set local role service_role");
      try {
        return await fn();
      } finally {
        await client.query("reset role");
      }
    };
    /** Inside inTx, signed in as TPRI: one staff-side diary entry. */
    const diaryEntry = async (body: string) =>
      one(
        await client.query<{ id: string }>("select remember($1, $2, 'staff', 'note', $3, null) as id", [S1, randomUUID(), body]),
      ).id;
    /** On the owner connection: move a version's noting back, past the guard, so the clock may pick it up. */
    const notedAgo = async (table: string, id: string, minutes: number) => {
      await client.query("set local session_replication_role = replica");
      await client.query(`update ${table} set noted_at = now() - make_interval(mins => $2) where id = $1`, [id, minutes]);
      await client.query("set local session_replication_role = origin");
    };

    it("clock_runs is the clock's alone: it starts and finishes a run, and nobody signed in reads it", async () => {
      for (const uid of [ADM, P1, TPRI]) await deniedFor(uid, "select id from clock_runs");
      await inTx(async () => {
        await asClock(async () => {
          const run = one(await client.query<{ id: string }>("insert into clock_runs default values returning id")).id;
          await client.query(`update clock_runs set finished_at = now(), outcome = 'ok', summary = '{"sent": 1}' where id = $1`, [run]);
          expect((await attempt("update clock_runs set started_at = now() - interval '1 day' where id = $1", [run]))?.message).toMatch(/permission denied/i);
          expect((await attempt("delete from clock_runs"))?.message).toMatch(/permission denied/i);
        });
        // A run that finished has its outcome, and only the three outcomes.
        expect((await attempt("insert into clock_runs (finished_at) values (now())"))?.code).toBe("23514");
        expect((await attempt("insert into clock_runs (finished_at, outcome) values (now(), 'fine')"))?.code).toBe("23514");
      });
    });

    it("clock_last_run answers a school's admin only", async () => {
      await inTx(async (as) => {
        await client.query("insert into clock_runs (started_at, finished_at, outcome) values (now() - interval '2 hours', now() - interval '2 hours', 'ok')");
        await client.query("insert into clock_runs (started_at, finished_at, outcome) values (now() - interval '1 hour', now() - interval '1 hour', 'failed')");
        await as(ADM);
        const rows = (await client.query<{ ok: boolean; later: boolean }>(
          "select last_ok_at < last_run_at as later, last_ok_at is not null as ok from clock_last_run($1)", [S1],
        )).rows;
        expect(rows).toEqual([{ ok: true, later: true }]);
        expect((await client.query("select * from clock_last_run($1)", [S2])).rows).toEqual([]);
        await as(P1);
        expect((await client.query("select * from clock_last_run($1)", [S1])).rows).toEqual([]);
      });
    });

    it("the unsent copies are the clock's: oldest first, five minutes after noting, and it records what Supermemory answered", async () => {
      await deniedFor(TPRI, "select * from memory_unsent_copies(10)");
      await deniedFor(TPRI, "select memory_copy_recorded('personal_memory', $1, 'failed')", [randomUUID()]);
      await inTx(async (as) => {
        await as(TPRI);
        const older = await diaryEntry("Send the PTM slips by Friday.");
        const old = await diaryEntry("Mother asks for calls after 6 pm.");
        const fresh = await diaryEntry("Written just now.");
        const onRecord = one(
          await client.query<{ id: string }>("select note_for_record($1, $2, 'Must sit in front.', null, $3, null) as id", [S1, randomUUID(), s.stuPriA]),
        ).id;
        await as(null);
        await notedAgo("personal_memory", older, 30);
        await notedAgo("personal_memory", old, 10);
        await notedAgo("record_notes", onRecord, 20);
        await asClock(async () => {
          const unsent = async () =>
            (await client.query<{ rahat_table: string; id: string; body: string }>(
              "select rahat_table, entry ->> 'id' as id, entry ->> 'body' as body from memory_unsent_copies(50)",
            )).rows;
          expect(await unsent()).toEqual([
            { rahat_table: "personal_memory", id: older, body: "Send the PTM slips by Friday." },
            { rahat_table: "record_notes", id: onRecord, body: "Must sit in front." },
            { rahat_table: "personal_memory", id: old, body: "Mother asks for calls after 6 pm." },
          ]);
          expect((await unsent()).map((r) => r.id)).not.toContain(fresh);
          const recorded = async (table: string, id: string, state: string, doc: string | null) =>
            one(await client.query<{ ok: boolean }>("select memory_copy_recorded($1, $2, $3, $4) as ok", [table, id, state, doc])).ok;
          expect(await recorded("personal_memory", older, "sent", older)).toBe(true);
          expect(await recorded("record_notes", onRecord, "failed", null)).toBe(true);
          expect(await recorded("personal_memory", randomUUID(), "sent", "gone")).toBe(false);
          expect((await unsent()).map((r) => r.id)).toEqual([onRecord, old]);
          expect((await attempt("select memory_copy_recorded('personal_memory', $1, 'sent', null)", [old]))?.hint).toBe("memory_copy");
          expect((await attempt("select memory_copy_recorded('events', $1, 'failed', null)", [old]))?.hint).toBe("memory_copy");
        });
        const row = one(await client.query<{ copy_state: string; copy_document_id: string }>(
          "select copy_state, copy_document_id from personal_memory where id = $1", [older],
        ));
        expect(row).toEqual({ copy_state: "sent", copy_document_id: older });
      });
    });

    it("a leaver's diary goes on the seventh day after their last day, not before; their notes on record stay", async () => {
      await deniedFor(ADM, "select * from memory_leavers_due()");
      await deniedFor(ADM, "select memory_remove_leaver($1, $2)", [S1, TPRI]);
      await inTx(async (as) => {
        await as(TPRI);
        await diaryEntry("Ring the transport office about route 4.");
        const onRecord = one(
          await client.query<{ id: string }>("select note_for_record($1, $2, 'Must sit in front.', null, $3, null) as id", [S1, randomUUID(), s.stuPriA]),
        ).id;
        await as(null);
        const leftOn = (days: number) =>
          client.query(`update staff set left_on = ${TODAY} - $3::integer where school_id = $1 and user_id = $2`, [S1, TPRI, days]);
        const due = () =>
          asClock(async () =>
            (await client.query<{ school_id: string; owner_user_id: string; entries: number }>("select * from memory_leavers_due()")).rows,
          );
        await leftOn(6);
        expect(await due()).toEqual([]);
        expect(await asClock(() => hintFrom("select memory_remove_leaver($1, $2)", [S1, TPRI]))).toBe("memory_not_due");
        await leftOn(7);
        expect(await due()).toEqual([{ school_id: S1, owner_user_id: TPRI, entries: 1 }]);
        expect(one(await asClock(() => client.query<{ n: number }>("select memory_remove_leaver($1, $2) as n", [S1, TPRI]))).n).toBe(1);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from personal_memory where owner_user_id = $1 and school_id = $2", [TPRI, S1])).n).toBe(0);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from record_notes where id = $1", [onRecord])).n).toBe(1);
        expect(await due()).toEqual([]);
      });
    });

    it("clock_call is nobody's to call but the schedule's owner", async () => {
      const can = async (role: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, 'public.clock_call()', 'execute') as ok", [role])).ok;
      for (const role of ["anon", "authenticated", "service_role"]) expect(await can(role)).toBe(false);
    });
  });

  describe("school calendar (20261030140000, 20261030160000)", () => {
    const EXM2 = "00000000-7272-7272-7272-000000000001"; // Teacher, made examination in-charge below
    const WEEK = "select save_calendar_week($1, $2, $3) as id";
    const DAYS = "select save_calendar_days($1, $2::jsonb, $3) as ids";
    /** One calendar day as save_calendar_days takes it. */
    const day = (o: Record<string, unknown> = {}) => ({
      kind: "closed",
      name: "Diwali break",
      starts_on: "2026-11-06",
      ends_on: "2026-11-10",
      whole_school: true,
      class_level_ids: [],
      ...o,
    });
    /** Inside inTx: one row of one statement. */
    const rowOf = async <T extends QueryResultRow>(sql: string, params: unknown[] = []) =>
      one(await client.query<T>(sql, params));
    /** Inside inTx, signed in as the admin: start the session's calendar. */
    const startWeek = async (saturdays = "second_fourth_off") =>
      (await rowOf<{ id: string }>(WEEK, [s.sess1, null, saturdays])).id;
    /** Inside inTx, signed in: save days and hand back their ids. */
    const saveDays = async (days: unknown[], file: string | null = null) =>
      (await rowOf<{ ids: string[] }>(DAYS, [s.sess1, JSON.stringify(days), file])).ids;
    const daysHint = (days: unknown, file: string | null = null) => hintFrom(DAYS, [s.sess1, JSON.stringify(days), file]);

    it("only the school's admin starts and changes the calendar, the school's Saturdays first; the principal, a teacher, the office and another school are refused", async () => {
      await inTx(async (as) => {
        for (const uid of [P1, TPRI, OFF, CNS, P2, GPAR]) {
          await as(uid);
          expect(await hintFrom(WEEK, [s.sess1, null, "all"]), uid).toBe("calendar_not_allowed");
          expect(await daysHint([day()]), uid).toBe("calendar_not_allowed");
        }
        await as(ADM);
        expect(await hintFrom(WEEK, [s.sess2, null, "all"])).toBe("calendar_not_allowed");
        expect(await daysHint([day()])).toBe("calendar_not_started");
        expect(await hintFrom(WEEK, [s.sess1, s.lvl3, "none"])).toBe("calendar_not_started");
        expect(await hintFrom(WEEK, [s.sess1, null, "alternate"])).toBe("calendar_saturdays");
        const first = await startWeek("all");
        const second = await startWeek("second_fourth_off");
        expect(await hintFrom(WEEK, [s.sess1, s.lvlS2, "none"])).toBe("calendar_class_unknown");
        const own = (await rowOf<{ id: string }>(WEEK, [s.sess1, s.lvl3, "none"])).id;
        await as(null);
        // The first week is kept, marked removed, beside the one that replaced it.
        const weeks = await client.query<{ id: string; saturdays: string; removed: boolean; class_level_id: string | null }>(
          "select id, saturdays, removed_at is not null as removed, class_level_id from calendar_weeks where session_id = $1 order by created_at, id",
          [s.sess1],
        );
        expect(weeks.rows.find((w) => w.id === first)).toMatchObject({ saturdays: "all", removed: true });
        expect(weeks.rows.find((w) => w.id === second)).toMatchObject({ saturdays: "second_fourth_off", removed: false });
        expect(weeks.rows.find((w) => w.id === own)).toMatchObject({ saturdays: "none", removed: false, class_level_id: s.lvl3 });
        expect((await rowOf<{ n: number }>("select count(*)::int as n from events where action = 'calendar.week_saved' and entity_id = $1", [s.sess1])).n).toBe(3);
        await as(ADM);
        expect(await hintFrom("select remove_calendar_week($1)", [second])).toBe("calendar_week_school");
        expect(await hintFrom("select remove_calendar_week($1)", [first])).toBe("calendar_week_unknown");
        await as(TPRI);
        expect(await hintFrom("select remove_calendar_week($1)", [own])).toBe("calendar_not_allowed");
        await as(ADM);
        expect(await hintFrom("select remove_calendar_week($1)", [own])).toBe("no error");
        await as(null);
        expect((await rowOf<{ removed: boolean }>("select removed_at is not null as removed from calendar_weeks where id = $1", [own])).removed).toBe(true);
      });
    });

    it("every day is checked (its kind, a name, dates inside the session, the whole school or named Classes of this school, an exam week's marks date) and a list saves all or nothing", async () => {
      await inTx(async (as) => {
        await as(ADM);
        await startWeek();
        const cases: [unknown, string][] = [
          [[], "calendar_days_list"],
          [{ kind: "closed" }, "calendar_days_list"],
          [["x"], "calendar_days_list"],
          [[day({ kind: "vacation" })], "calendar_day_kind"],
          [[day({ name: "   " })], "calendar_day_name"],
          [[day({ name: "x".repeat(81) })], "calendar_day_name"],
          [[day({ starts_on: "6 Nov" })], "calendar_day_dates"],
          [[day({ ends_on: "2026-11-05" })], "calendar_day_dates"],
          [[day({ starts_on: "2026-03-31", ends_on: "2026-04-02" })], "calendar_day_dates"],
          [[day({ starts_on: "2027-03-30", ends_on: "2027-04-01" })], "calendar_day_dates"],
          [[day({ whole_school: "yes" })], "calendar_day_classes"],
          [[day({ whole_school: true, class_level_ids: [s.lvl3] })], "calendar_day_classes"],
          [[day({ whole_school: false, class_level_ids: [] })], "calendar_day_classes"],
          [[day({ whole_school: false, class_level_ids: [s.lvlS2] })], "calendar_day_classes"],
          [[day({ whole_school: false, class_level_ids: ["not-a-class"] })], "calendar_day_classes"],
          [[day({ marks_due_on: "2026-11-20" })], "calendar_marks_due"],
          [[day({ kind: "exam", name: "Half-Yearly", marks_due_on: "2026-11-09" })], "calendar_marks_due"],
          [[day({ kind: "exam", name: "Half-Yearly", marks_due_on: "2027-03-01" })], "calendar_marks_due"],
          [[day({ replaces: randomUUID() })], "calendar_day_unknown"],
        ];
        for (const [days, hint] of cases) expect(await daysHint(days), JSON.stringify(days)).toBe(hint);
        expect(await daysHint([day()], randomUUID())).toBe("calendar_file_unknown");
        // One bad day in a list saves none of it.
        expect(await daysHint([day(), day({ name: "Children's Day fair", kind: "event", starts_on: "2026-11-14", ends_on: "2026-11-14" }), day({ kind: "nope" })])).toBe("calendar_day_kind");
        expect((await rowOf<{ n: number }>("select count(*)::int as n from calendar_days where session_id = $1", [s.sess1])).n).toBe(0);
        const ids = await saveDays([
          day(),
          day({ kind: "exam", name: "Half-Yearly examinations", starts_on: "2026-09-14", ends_on: "2026-09-25", whole_school: false, class_level_ids: [s.lvl7, s.lvl3, s.lvl7], marks_due_on: "2026-10-10" }),
          day({ kind: "open", name: "Working Saturday", starts_on: "2026-11-14", ends_on: "2026-11-14" }),
        ]);
        expect(ids).toHaveLength(3);
        const exam = await rowOf<{ kind: string; marks_due_on: string; whole_school: boolean; created_by: string | null }>(
          "select kind, marks_due_on::text, whole_school, created_by from calendar_days where id = $1",
          [ids[1]],
        );
        expect(exam).toMatchObject({ kind: "exam", marks_due_on: "2026-10-10", whole_school: false });
        expect(exam.created_by).not.toBeNull();
        const classes = await client.query<{ class_level_id: string }>("select class_level_id from calendar_day_classes where day_id = $1 order by class_level_id", [ids[1]]);
        expect(classes.rows.map((r) => r.class_level_id).sort()).toEqual([s.lvl3, s.lvl7].sort());
        await as(null);
        expect((await rowOf<{ n: number }>("select (payload->>'days')::int as n from events where action = 'calendar.days_saved' and entity_id = $1", [s.sess1])).n).toBe(3);
      });
    });

    it("a change is a new day naming the one it replaces; a removed day is marked, never erased; no row changes for anyone, the owner included, and nobody signed in writes the tables", async () => {
      await inTx(async (as) => {
        await as(ADM);
        await startWeek();
        const [ptm] = await saveDays([day({ kind: "ptm", name: "PTM", starts_on: "2026-11-21", ends_on: "2026-11-21" })]);
        const [moved] = await saveDays([day({ kind: "ptm", name: "PTM", starts_on: "2026-11-28", ends_on: "2026-11-28", replaces: ptm })]);
        expect(await daysHint([day({ replaces: ptm })])).toBe("calendar_day_unknown");
        expect(await hintFrom("select remove_calendar_day($1)", [ptm])).toBe("calendar_day_unknown");
        await as(TPRI);
        expect(await hintFrom("select remove_calendar_day($1)", [moved])).toBe("calendar_not_allowed");
        await as(ADM);
        expect(await hintFrom("select remove_calendar_day($1)", [moved])).toBe("no error");
        await as(null);
        const rows = await client.query<{ id: string; replaces_id: string | null; removed: boolean }>(
          "select id, replaces_id, removed_at is not null as removed from calendar_days where session_id = $1",
          [s.sess1],
        );
        expect(rows.rows.find((r) => r.id === ptm)).toMatchObject({ removed: true, replaces_id: null });
        expect(rows.rows.find((r) => r.id === moved)).toMatchObject({ removed: true, replaces_id: ptm });
        // The owner connection cannot rewrite or un-remove a day, or change a week.
        expect((await attempt("update calendar_days set name = 'Parents meeting' where id = $1", [ptm]))?.hint).toBe("calendar_row_fixed");
        expect((await attempt("update calendar_days set removed_at = null, removed_by = null where id = $1", [ptm]))?.hint).toBe("calendar_row_fixed");
        expect((await attempt("update calendar_weeks set saturdays = 'all' where session_id = $1", [s.sess1]))?.hint).toBe("calendar_row_fixed");
        for (const uid of [ADM, P1, TPRI]) {
          await as(uid);
          expect((await attempt("update calendar_days set name = 'x' where id = $1", [ptm]))?.message, uid).toMatch(/permission denied/i);
          expect((await attempt("delete from calendar_days where id = $1", [ptm]))?.message, uid).toMatch(/permission denied/i);
          expect(
            (await attempt(
              "insert into calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school) values ($1, $2, 'closed', 'x', '2026-12-25', '2026-12-25', true)",
              [S1, s.sess1],
            ))?.message,
            uid,
          ).toMatch(/permission denied/i);
          expect((await attempt("insert into calendar_weeks (school_id, session_id, saturdays) values ($1, $2, 'all')", [S1, s.sess1]))?.message, uid).toMatch(/permission denied/i);
          expect((await attempt("delete from calendar_day_classes"))?.message, uid).toMatch(/permission denied/i);
        }
      });
    });

    it("the examination in-charge, the principal and the admin set an exam week's marks date, which writes the week again with its Classes; a teacher, the office and another school do not", async () => {
      await inTx(async (as) => {
        await as(null);
        await addStaff(EXM2, S1, "teacher", "exm2");
        await as(ADM);
        await startWeek();
        const [exam, ptm] = await saveDays([
          day({ kind: "exam", name: "Half-Yearly examinations", starts_on: "2026-09-14", ends_on: "2026-09-25", whole_school: false, class_level_ids: [s.lvl3] }),
          day({ kind: "ptm", name: "PTM", starts_on: "2026-11-21", ends_on: "2026-11-21" }),
        ]);
        const SET = "select set_exam_marks_due($1, $2) as id";
        for (const uid of [TPRI, OFF, CNS, EXM2, P2, GPAR]) {
          await as(uid);
          expect(await hintFrom(SET, [exam, "2026-10-10"]), uid).toBe("calendar_not_allowed");
        }
        await as(null);
        await client.query(
          `insert into responsibility_assignments (school_id, staff_id, code, valid_from)
           values ($1, (select id from staff where user_id = $2 and school_id = $1), 'examination_in_charge', '2026-04-01')`,
          [S1, EXM2],
        );
        await as(EXM2);
        expect(await hintFrom(SET, [ptm, "2026-11-30"])).toBe("calendar_not_exam");
        expect(await hintFrom(SET, [exam, "2026-09-24"])).toBe("calendar_marks_due");
        const set = (await rowOf<{ id: string }>(SET, [exam, "2026-10-10"])).id;
        expect(await hintFrom(SET, [exam, "2026-10-12"])).toBe("calendar_day_unknown");
        await as(P1);
        const again = (await rowOf<{ id: string }>(SET, [set, "2026-10-12"])).id;
        await as(ADM);
        const cleared = (await rowOf<{ id: string }>(SET, [again, null])).id;
        await as(null);
        const row = await rowOf<{ marks_due_on: string | null; replaces_id: string; whole_school: boolean; name: string }>(
          "select marks_due_on::text, replaces_id, whole_school, name from calendar_days where id = $1",
          [again],
        );
        expect(row).toMatchObject({ marks_due_on: "2026-10-12", replaces_id: set, whole_school: false, name: "Half-Yearly examinations" });
        expect((await rowOf<{ c: string }>("select class_level_id as c from calendar_day_classes where day_id = $1", [again])).c).toBe(s.lvl3);
        expect((await rowOf<{ d: string | null }>("select marks_due_on::text as d from calendar_days where id = $1", [cleared])).d).toBeNull();
        expect((await rowOf<{ n: number }>("select count(*)::int as n from calendar_days where kind = 'exam' and removed_at is null and session_id = $1", [s.sess1])).n).toBe(1);
      });
    });

    it("the admin records only the planner pages that arrived in the session's folder and fit; days can name that upload", async () => {
      await inTx(async (as) => {
        const upload = "c0000000-0000-4000-8000-000000000001";
        const folder = `${S1}/calendars/${s.sess1}/`;
        const file = (name: string, type: string, size: number) =>
          client.query("insert into storage.objects (bucket_id, name, metadata) values ('school-guides', $1, $2)", [
            name,
            JSON.stringify({ mimetype: type, size }),
          ]);
        await as(null);
        await file(`${folder}${upload}-1.pdf`, "application/pdf", 90000);
        await file(`${folder}${upload}-2.png`, "image/png", 3000);
        await file(`${folder}${upload}-4.png`, "image/png", 3000); // beyond three pages
        await file(`${folder}${upload}-3.pdf`, "application/pdf", 10485761); // over 10 MB
        await file(`${S1}/calendars/${s.sess2}/${upload}-3.jpg`, "image/jpeg", 3000); // another session's folder
        const REC = "select record_calendar_file($1, $2) as n";
        for (const uid of [P1, TPRI, OFF, P2]) {
          await as(uid);
          expect(await hintFrom(REC, [s.sess1, upload]), uid).toBe("calendar_not_allowed");
        }
        await as(ADM);
        expect((await rowOf<{ n: number }>(REC, [s.sess1, upload])).n).toBe(2);
        expect((await rowOf<{ n: number }>(REC, [s.sess1, upload])).n).toBe(2);
        expect(await hintFrom(REC, [s.sess1, randomUUID()])).toBe("calendar_file_empty");
        await startWeek();
        const [read] = await saveDays([day()], upload);
        await as(null);
        expect((await rowOf<{ f: string }>("select source_file_id as f from calendar_days where id = $1", [read])).f).toBe(upload);
        expect((await rowOf<{ n: number }>("select count(*)::int as n from events where action = 'calendar.file_uploaded'")).n).toBe(1);
        expect((await attempt("update calendar_files set size_bytes = 1 where file_id = $1", [upload]))?.hint).toBe("calendar_row_fixed");
      });
    });

    it("the school's staff read the whole calendar; another school's staff and parents read none of its tables; anon reads nothing", async () => {
      await inTx(async (as) => {
        await as(ADM);
        await startWeek();
        const [closed] = await saveDays([day({ whole_school: false, class_level_ids: [s.lvl7] })]);
        await rowOf("select announce_calendar_change($1, 'School is closed for Class VII on Fri, 6 Nov 2026: Diwali break') as id", [closed]);
        expect((await rowOf<{ what: string }>("select what from calendar_announcements where day_id = $1", [closed])).what).toMatch(/Diwali break$/);
        const tables = ["calendar_weeks", "calendar_days", "calendar_day_classes", "calendar_announcements"];
        for (const uid of [ADM, P1, TPRI, OFF, CNS]) {
          await as(uid);
          for (const table of tables) {
            expect((await client.query(`select 1 from ${table}`)).rowCount, `${uid} ${table}`).toBeGreaterThan(0);
          }
        }
        for (const uid of [P2, GPAR, GPAR2, PAR]) {
          await as(uid);
          for (const table of [...tables, "calendar_files"]) {
            expect((await client.query(`select 1 from ${table}`)).rowCount, `${uid} ${table}`).toBe(0);
          }
        }
        await as(null);
        await client.query("set local role anon");
        for (const table of [...tables, "calendar_files"]) {
          expect((await attempt(`select 1 from ${table}`))?.message, table).toMatch(/permission denied/i);
        }
      });
    });

    it("a confirmed parent reads their child's places, the week of the child's Class and the days for the whole school or that Class, and what the admin told families about them; never who added a day or the marks date", async () => {
      await inTx(async (as) => {
        const READ = "select place_from::text, kind, name, starts_on::text, saturdays from parent_child_calendar($1) order by kind, starts_on nulls first";
        // Before the session has a calendar: the place alone.
        await as(GPAR);
        expect((await client.query(READ, [s.stuPriA])).rows).toEqual([
          { place_from: "2026-04-01", kind: "place", name: null, starts_on: null, saturdays: null },
        ]);
        await as(ADM);
        await startWeek("second_fourth_off");
        await rowOf(WEEK, [s.sess1, s.lvl3, "none"]);
        const [diwali, seventh, exam] = await saveDays([
          day(),
          day({ name: "Study leave", starts_on: "2027-02-01", ends_on: "2027-03-31", whole_school: false, class_level_ids: [s.lvl7] }),
          day({ kind: "exam", name: "Half-Yearly examinations", starts_on: "2026-09-14", ends_on: "2026-09-25", whole_school: false, class_level_ids: [s.lvl3], marks_due_on: "2026-10-10" }),
        ]);
        expect(await hintFrom("select announce_calendar_change($1, $2)", [diwali, "   "])).toBe("calendar_announcement");
        await as(P1);
        expect(await hintFrom("select announce_calendar_change($1, $2)", [diwali, "School is closed"])).toBe("calendar_not_allowed");
        await as(ADM);
        await rowOf("select announce_calendar_change($1, $2) as id", [diwali, "School is closed from Fri, 6 Nov 2026 to Tue, 10 Nov 2026: Diwali break"]);
        await rowOf("select announce_calendar_change($1, $2) as id", [seventh, "Class VII is on study leave from 1 Feb 2027"]);
        await as(GPAR);
        const rows = (await client.query(READ, [s.stuPriA])).rows;
        expect(rows).toEqual([
          { place_from: "2026-04-01", kind: "closed", name: "Diwali break", starts_on: "2026-11-06", saturdays: null },
          { place_from: "2026-04-01", kind: "exam", name: "Half-Yearly examinations", starts_on: "2026-09-14", saturdays: null },
          { place_from: "2026-04-01", kind: "place", name: null, starts_on: null, saturdays: null },
          { place_from: "2026-04-01", kind: "week", name: null, starts_on: null, saturdays: "none" },
        ]);
        const columns = (await client.query("select * from parent_child_calendar($1) limit 1", [s.stuPriA])).fields.map((f) => f.name);
        expect(columns).not.toContain("marks_due_on");
        expect(columns).not.toContain("created_by");
        // 20261030160000: each day names itself, whether it is for the whole
        // school and when it was added, so the app can narrow as staff pages
        // do; a place or a week carries none of them.
        expect(
          (
            await client.query(
              "select kind, day_id, whole_school, created_at is not null as dated from parent_child_calendar($1) order by kind, starts_on nulls first",
              [s.stuPriA],
            )
          ).rows,
        ).toEqual([
          { kind: "closed", day_id: diwali, whole_school: true, dated: true },
          { kind: "exam", day_id: exam, whole_school: false, dated: true },
          { kind: "place", day_id: null, whole_school: null, dated: false },
          { kind: "week", day_id: null, whole_school: null, dated: false },
        ]);
        expect((await client.query("select what from parent_child_calendar_news($1)", [s.stuPriA])).rows).toEqual([
          { what: "School is closed from Fri, 6 Nov 2026 to Tue, 10 Nov 2026: Diwali break" },
        ]);
        // Another family's child, an unconfirmed link and staff read nothing through it.
        expect((await client.query(READ, [s.stuSec])).rowCount).toBe(0);
        for (const uid of [GPAR3, TPRI, ADM, P2]) {
          await as(uid);
          expect((await client.query(READ, [s.stuSec])).rowCount, uid).toBe(0);
          expect((await client.query("select 1 from parent_child_calendar_news($1)", [s.stuPriA])).rowCount, uid).toBe(0);
        }
        // A removed day leaves the parent's calendar.
        await as(ADM);
        await client.query("select remove_calendar_day($1)", [exam]);
        await as(GPAR);
        expect((await client.query(READ, [s.stuPriA])).rows.map((r) => r.kind)).toEqual(["closed", "place", "week"]);
      });
    });

    it("the screens' functions are for signed-in people only; the guard and the checks are no one's to call", async () => {
      const can = async (role: string, fn: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).ok;
      for (const fn of [
        "save_calendar_week(uuid,uuid,text)",
        "remove_calendar_week(uuid)",
        "save_calendar_days(uuid,jsonb,uuid)",
        "remove_calendar_day(uuid)",
        "set_exam_marks_due(uuid,date)",
        "record_calendar_file(uuid,uuid)",
        "announce_calendar_change(uuid,text)",
        "parent_child_calendar(uuid)",
        "parent_child_calendar_news(uuid)",
      ]) {
        expect(await can("authenticated", fn), fn).toBe(true);
        expect(await can("anon", fn), fn).toBe(false);
        expect(await can("service_role", fn), fn).toBe(false);
      }
      for (const fn of ["calendar_row_guard()", "calendar_session_for_admin(uuid)", "calendar_started(uuid)"]) {
        for (const role of ["authenticated", "service_role", "anon"]) expect(await can(role, fn), `${role} ${fn}`).toBe(false);
      }
    });
  });

  describe("the Sections whose published results a person sees, in one call (20261030220000, #442)", () => {
    const CALL = "select id from result_sections_i_see($1) as id order by id";
    const sectionsOf = async (school: string) => (await client.query<{ id: string }>(CALL, [school])).rows.map((r) => r.id);
    /** What the Marks page asked for before, for this session only: the Sections of every group the person sees published. */
    const byGroups = async (school: string, session: string) =>
      (
        await client.query<{ id: string }>(
          `select distinct gs.section_id as id from teaching_group_sections gs
            where gs.school_id = $1 and gs.session_id = $2 and gs.teaching_group_id in (select groups_i_see_published())
            order by 1`,
          [school, session],
        )
      ).rows.map((r) => r.id);

    it("gives each person this session's Sections of their groups, in their own school only", async () => {
      await asUser(P1, async () => {
        const mine = await sectionsOf(S1);
        expect(mine).toEqual(expect.arrayContaining([s.secPriA, s.secPriB, s.secSec]));
        expect(mine).toEqual(await byGroups(S1, s.sess1));
        expect(mine).not.toContain(s.secS2);
      });
      // A teacher sees published results only as far as their reach for
      // marks.see_published goes, here none: the same answer as before.
      await asUser(TPRI, async () => expect(await sectionsOf(S1)).toEqual(await byGroups(S1, s.sess1)));
      await asUser(P2, async () => {
        expect(await sectionsOf(S1)).toEqual([]);
        const theirs = await sectionsOf(S2);
        expect(theirs).toContain(s.secS2);
        expect(theirs).toEqual(await byGroups(S2, s.sess2));
      });
      await asUser(GPAR, async () => expect(await sectionsOf(S1)).toEqual([]));
    });

    it("leaves out a Section of a session that does not include today", async () => {
      await inTx(async (as) => {
        const past = await insId(
          "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2025-26', '2025-04-01', '2026-03-31') returning id",
          [S1],
        );
        const pastSec = await insSection(S1, past, s.lvl3, "A");
        await client.query(
          "insert into class_subjects (school_id, session_id, class_level_id, subject_id, taught_to) values ($1, $2, $3, $4, 'whole_section')",
          [S1, past, s.lvl3, s.subjS1],
        );
        const pastGroup = await groupOf(pastSec, s.subjS1);
        await as(P1);
        expect((await client.query<{ id: string }>("select groups_i_see_published() as id")).rows.map((r) => r.id)).toContain(pastGroup);
        const mine = await sectionsOf(S1);
        expect(mine).not.toContain(pastSec);
        expect(mine).toEqual(expect.arrayContaining([s.secPriA, s.secPriB, s.secSec]));
      });
    });

    it("is for signed-in people only", async () => {
      const can = async (role: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, 'public.result_sections_i_see(uuid)', 'execute') as ok", [role])).ok;
      expect(await can("authenticated")).toBe(true);
      expect(await can("anon")).toBe(false);
      expect(await can("service_role")).toBe(false);
    });
  });

  describe("the school loader's record, and loaded records keeping their own moments (20261030210000)", () => {
    const TEST_DAY = "2026-05-12";
    const rowOf = async <T extends QueryResultRow>(sql: string, params: unknown[] = []) =>
      one(await client.query<T>(sql, params));
    /** Inside inTx, on the owner connection: the children of English for 3-A on the test's day. */
    const childrenOfGroup = async () =>
      (
        await client.query<{ student_id: string }>(
          `select student_id from subject_enrollments
            where teaching_group_id = $1 and status = 'active'
              and $2::date between valid_from and coalesce(valid_to, $2::date)
            order by student_id`,
          [s.grpPriA, TEST_DAY],
        )
      ).rows.map((r) => r.student_id);
    const MARK =
      "insert into marks (school_id, assessment_id, student_id, obtained_marks, mark_changed_at) values ($1, $2, $3, $4, $5)";
    const newTest = (name: string) =>
      rowOf<{ id: string }>(
        "insert into assessments (school_id, teaching_group_id, name, max_marks, conducted_on) values ($1, $2, $3, 20, $4) returning id",
        [S1, s.grpPriA, name, TEST_DAY],
      );

    it("no role of the app holds any right on import_records, and a signed-in admin cannot read it", async () => {
      const can = async (role: string, right: string) =>
        one(
          await client.query<{ ok: boolean }>("select has_table_privilege($1, 'public.import_records', $2) as ok", [role, right]),
        ).ok;
      for (const role of ["anon", "authenticated", "service_role"]) {
        for (const right of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) {
          expect(await can(role, right), `${role} ${right}`).toBe(false);
        }
      }
      await inTx(async (as) => {
        const record = "insert into import_records (school_id, source, kind, source_id, rahat_id) values ($1, 'mini-school', 'children', 'ch-01', gen_random_uuid())";
        await client.query(record, [S1]);
        // A package's id is loaded into a school once.
        expect((await attempt(record, [S1]))?.code).toBe("23505");
        for (const uid of [ADM, P1]) {
          await as(uid);
          expect((await attempt("select id from import_records"))?.code, uid).toBe("42501");
        }
      });
    });

    it("with nobody signed in, a mark keeps the moment it is given and a release is dated by rahat.load_moment; signed in, both are the time of the change", async () => {
      await inTx(async (as) => {
        const children = await childrenOfGroup();
        const iso = (at: string) => new Date(at).toISOString();
        // The loader: nobody signed in.
        const loaded = await newTest("Loaded in 2026");
        for (const child of children) await client.query(MARK, [S1, loaded.id, child, 12, "2026-05-13T10:00:00+05:30"]);
        await client.query("select set_config('rahat.load_moment', '2026-05-14T09:00:00+05:30', true)");
        await client.query("update assessments set published_at = '2026-05-14T09:00:00+05:30' where id = $1", [loaded.id]);
        await client.query("select set_config('rahat.load_moment', '2026-05-15T09:00:00+05:30', true)");
        await client.query("update assessments set shared_with_parents_at = '2026-05-15T09:00:00+05:30' where id = $1", [loaded.id]);
        await client.query("select set_config('rahat.load_moment', '', true)");
        const loadedMarks = await client.query<{ at: string }>(
          "select mark_changed_at::text as at from marks where assessment_id = $1",
          [loaded.id],
        );
        expect(loadedMarks.rows.map((r) => iso(r.at))).toEqual(children.map(() => "2026-05-13T04:30:00.000Z"));
        const releases = await client.query<{ step: string; at: string }>(
          "select step, at::text as at from assessment_releases where assessment_id = $1 order by seq",
          [loaded.id],
        );
        expect(releases.rows.map((r) => [r.step, iso(r.at)])).toEqual([
          ["published", "2026-05-14T03:30:00.000Z"],
          ["shared", "2026-05-15T03:30:00.000Z"],
        ]);

        // A teacher: whatever moment is asked for, the marks and the release carry now().
        await as(TPRI);
        const live = await newTest("Given today");
        for (const child of children) await client.query(MARK, [S1, live.id, child, 14, "2020-01-01T00:00:00Z"]);
        await client.query("select set_config('rahat.load_moment', '2020-01-01T00:00:00Z', true)");
        await client.query("update assessments set published_at = now() where id = $1", [live.id]);
        const now = (await rowOf<{ now: string }>("select now()::text as now")).now;
        const liveMarks = await client.query<{ at: string }>(
          "select mark_changed_at::text as at from marks where assessment_id = $1",
          [live.id],
        );
        expect(liveMarks.rows.map((r) => r.at)).toEqual(children.map(() => now));
        expect(
          (await rowOf<{ at: string }>("select at::text as at from assessment_releases where assessment_id = $1", [live.id])).at,
        ).toBe(now);
      });
    });
  });

  // 20261101090000: habits' first migration (docs/habits-plan.md). The record
  // of the screens a member of staff opens, the nightly summaries, the
  // person's arrangement with its history, and the no-names counts. Each
  // person reaches only their own rows while they are current staff; nobody
  // else does, the principal and the admin included; parents have none; and
  // every write goes through the functions, never the tables.
  describe("habits: the visits, summaries and arrangement are the person's own (20261101090000)", () => {
    const VISIT = "select record_visit($1, $2, $3, $4, $5) as ok";
    /** Inside inTx, signed in: record one visit, and answer whether it was recorded. */
    const visit = async (screen: string, kind: string | null = null, id: string | null = null, from: string | null = null, school = S1) =>
      one(await client.query<{ ok: boolean }>(VISIT, [school, screen, kind, id, from])).ok;
    const visitHint = (screen: string, kind: string | null = null, id: string | null = null, from: string | null = null, school = S1) =>
      hintFrom(VISIT, [school, screen, kind, id, from]);
    const visits = async () =>
      (await client.query<{ user_id: string; screen: string }>("select user_id, screen from habit_visits order by id")).rows;
    /** Inside inTx, signed in: the person's arrangement rows in force, as "kind key". */
    const inForce = async () =>
      (
        await client.query<{ row: string }>(
          "select kind || ' ' || key as row from habit_arrangement where ended_at is null order by kind, key",
        )
      ).rows.map((r) => r.row);
    /** On the owner connection inside inTx: what the nightly summary would write for one person. */
    const summary = (uid: string, night: string, keys: string[]) =>
      client.query(
        `insert into habit_summaries (school_id, user_id, summarised_on, school_days, habits)
         values ($1, $2, $3::date, 20, $4::jsonb)`,
        [S1, uid, night, JSON.stringify(keys.map((key) => ({ key, screen: "/sections/[sectionId]/attendance", hour: 8 })))],
      );
    /** On the owner connection inside inTx: a change Rahat made on one person's screens. */
    const change = (uid: string, key: string, habit: string) =>
      insId(
        `insert into habit_arrangement (school_id, user_id, kind, key, value, because)
         values ($1, $2, 'change', $3, jsonb_build_object('slot', 'quick_links', 'habit', $4::text),
                 'Rahat put this here because you open it most mornings.') returning id`,
        [S1, uid, key, habit],
      );
    const REGISTER = "/sections/[sectionId]/attendance";

    it("a member of staff records their own visits, and reads only their own: never a colleague's, the principal's or the admin's", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(await visit(REGISTER, "section", s.secPriA, "/")).toBe(true);
        expect(await visit("/students/[studentId]", "child", s.stuPriA, REGISTER)).toBe(true);
        await as(TSEC);
        expect(await visit("/")).toBe(true);
        await as(ADM);
        const me = one(await client.query<{ id: string }>("select my_staff_id($1) as id", [S1])).id;
        expect(await visit("/admin/staff/[staffId]", "staff", me)).toBe(true);
        await as(P2);
        expect(await visit("/", null, null, null, S2)).toBe(true);

        await as(TPRI);
        expect(await visits()).toEqual([
          { user_id: TPRI, screen: REGISTER },
          { user_id: TPRI, screen: "/students/[studentId]" },
        ]);
        for (const uid of [TSEC, ADM, P2]) {
          await as(uid);
          expect((await visits()).map((v) => v.user_id), uid).toEqual([uid]);
        }
        // The principal of the school reads nobody's.
        await as(P1);
        expect(await visits()).toEqual([]);
      });
    });

    it("parents, a member of staff whose last day has passed, a stranger and anyone at another school record nothing", async () => {
      await inTx(async (as) => {
        await as(null);
        await client.query(
          `update staff set left_on = (now() at time zone 'Asia/Kolkata')::date - 1 where user_id = $1 and school_id = $2`,
          [TSEC, S1],
        );
        for (const uid of [GPAR, GPAR2, TSEC, GPAR4]) {
          await as(uid);
          expect(await visitHint("/"), uid).toBe("habits_not_staff");
          expect(await visitHint("/", null, null, null, S2), uid).toBe("habits_not_staff");
        }
        // School 1's principal at school 2.
        await as(P1);
        expect(await visitHint("/", null, null, null, S2)).toBe("habits_not_staff");
      });
      // Nobody signed in reaches the function.
      await client.query("begin");
      try {
        await client.query("set local role anon");
        await expect(client.query(VISIT, [S1, "/", null, null, null])).rejects.toThrow(/permission denied/i);
      } finally {
        await client.query("rollback");
      }
    });

    it("a visit keeps the screen's pattern, never an address, and is about one record of the school", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        for (const screen of [
          "students",
          "/Students",
          "/students/",
          `/students/${s.stuPriA}`,
          "/students/[studentId]?tab=family",
          "/students/[student id]",
          `/${"a".repeat(160)}`,
        ]) {
          expect(await visitHint(screen), screen).toBe("habits_screen");
        }
        expect(await visitHint("/", null, null, `/students/${s.stuPriA}`)).toBe("habits_screen");
        // A record of another school, a record of another kind, a kind with no record.
        expect(await visitHint("/students/[studentId]", "child", s.stuS2)).toBe("habits_subject");
        expect(await visitHint("/students/[studentId]", "child", s.secPriA)).toBe("habits_subject");
        expect(await visitHint("/students/[studentId]", "child", null)).toBe("habits_subject");
        expect(await visitHint("/students/[studentId]", "pupil", s.stuPriA)).toBe("habits_subject");
        expect(await visits()).toEqual([]);
      });
    });

    it("the same screen about the same record within a minute is one visit", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        expect(await visit(REGISTER, "section", s.secPriA)).toBe(true);
        expect(await visit(REGISTER, "section", s.secPriA)).toBe(false);
        expect(await visit(REGISTER, "section", s.secPriB)).toBe(true);
        await as(null);
        await client.query("update habit_visits set visited_at = now() - interval '2 minutes' where user_id = $1", [TPRI]);
        await as(TPRI);
        expect(await visit(REGISTER, "section", s.secPriA)).toBe(true);
        expect((await visits()).length).toBe(3);
      });
    });

    it("nobody signed in writes the tables directly, and nobody signed in reads the no-names counts", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        await visit("/");
        for (const sql of [
          `insert into habit_visits (school_id, user_id, screen) values ('${S1}', '${TPRI}', '/')`,
          "update habit_visits set screen = '/students'",
          "delete from habit_visits",
          `insert into habit_summaries (school_id, user_id, summarised_on) values ('${S1}', '${TPRI}', '2026-11-01')`,
          "update habit_summaries set school_days = 20",
          "delete from habit_summaries",
          `insert into habit_arrangement (school_id, user_id, kind, key) values ('${S1}', '${TPRI}', 'pin', '/')`,
          "update habit_arrangement set ended_at = now(), ended_by = 'person'",
          "delete from habit_arrangement",
          "select * from habit_counts",
          `insert into habit_counts (school_id, account_kind, month, weekday, hour, screen) values ('${S1}', 'teacher', '2026-11-01', 1, 8, '/')`,
        ]) {
          expect(await attempt(sql), sql).toMatchObject({ message: expect.stringMatching(/permission denied/i) });
        }
      });
      for (const role of ["anon", "service_role"]) {
        for (const sql of ["select * from habit_counts", "select * from habit_visits", "select * from habit_arrangement"]) {
          await client.query("begin");
          try {
            await client.query(`set local role ${role}`);
            await expect(client.query(sql), `${role}: ${sql}`).rejects.toThrow(/permission denied/i);
          } finally {
            await client.query("rollback");
          }
        }
      }
    });

    it("the no-names counts keep to a kind, a month's first day, a weekday and an hour", async () => {
      await inTx(async () => {
        const COUNT =
          "insert into habit_counts (school_id, account_kind, month, weekday, hour, screen, visits) values ($1, $2, $3, $4, $5, $6, $7)";
        expect(await attempt(COUNT, [S1, "office", "2026-11-01", 3, 10, "/admissions", 4])).toBeNull();
        for (const bad of [
          [S1, "", "2026-11-01", 3, 10, "/admissions", 1],
          [S1, "office", "2026-11-02", 3, 10, "/admissions", 1],
          [S1, "office", "2026-11-01", 8, 10, "/admissions", 1],
          [S1, "office", "2026-11-01", 3, 24, "/admissions", 1],
          [S1, "office", "2026-11-01", 3, 10, "/admissions", -1],
        ]) {
          expect(await attempt(COUNT, bad), JSON.stringify(bad)).toMatchObject({ code: "23514" });
        }
      });
    });

    it("Quick links hold four pins; pinning again answers the same pin, and an unpinned page stays in the history", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const PIN = "select pin_page($1, $2, $3, $4) as id";
        const pin = async (screen: string, kind: string | null = null, id: string | null = null) =>
          one(await client.query<{ id: string }>(PIN, [S1, screen, kind, id])).id;
        const register = await pin(REGISTER, "section", s.secPriA);
        expect(await pin(REGISTER, "section", s.secPriA)).toBe(register);
        await pin("/students");
        await pin("/marks");
        await pin("/students/[studentId]", "child", s.stuPriA);
        expect(await hintFrom(PIN, [S1, "/remarks", null, null])).toBe("habits_four_pins");
        expect(await hintFrom(PIN, [S1, "/students/[studentId]", "child", s.stuS2])).toBe("habits_subject");

        // A colleague cannot unpin it; the person can, and the pin is kept, ended.
        await as(TSEC);
        expect(await hintFrom("select unpin_page($1)", [register])).toBe("habits_not_yours");
        await as(TPRI);
        await client.query("select unpin_page($1)", [register]);
        expect(await hintFrom("select unpin_page($1)", [register])).toBe("habits_not_yours");
        expect(await pin("/remarks")).not.toBe(register);
        expect(
          one(await client.query<{ n: number }>("select count(*)::int as n from habit_arrangement where kind = 'pin'")).n,
        ).toBe(5);
        expect((await inForce()).filter((r) => r.startsWith("pin "))).toEqual([
          "pin /marks",
          "pin /remarks",
          "pin /students",
          `pin /students/[studentId]|child:${s.stuPriA}`,
        ]);
      });
    });

    it("a remembered choice is kept in place, reset in one step, and nobody else's", async () => {
      await inTx(async (as) => {
        await as(OFF);
        const CHOOSE = "select remember_choice($1, $2, $3::jsonb)";
        await client.query(CHOOSE, [S1, "admissions.filters", JSON.stringify({ status: "submitted" })]);
        await client.query(CHOOSE, [S1, "admissions.filters", JSON.stringify({ status: "accepted" })]);
        expect(
          (await client.query<{ value: unknown }>("select value from habit_arrangement where kind = 'choice' and ended_at is null")).rows,
        ).toEqual([{ value: { value: { status: "accepted" } } }]);
        expect(await hintFrom(CHOOSE, [S1, "admissions filters", "1"])).toBe("habits_key");
        await as(TPRI);
        expect(await inForce()).toEqual([]);
        await as(OFF);
        await client.query(CHOOSE, [S1, "admissions.filters", null]);
        expect(await inForce()).toEqual([]);
      });
    });

    it("an item taken out of Recent returns once the person opens it again", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        await visit("/students/[studentId]", "child", s.stuPriA);
        await client.query("select remove_from_recent($1, 'child', $2)", [S1, s.stuPriA]);
        await client.query("select remove_from_recent($1, 'child', $2)", [S1, s.stuPriA]);
        expect(await inForce()).toEqual([`recent_removed child:${s.stuPriA}`]);
        expect(await hintFrom("select remove_from_recent($1, 'child', $2)", [S1, s.stuS2])).toBe("habits_subject");
        await as(null);
        await client.query("update habit_visits set visited_at = now() - interval '2 minutes' where user_id = $1", [TPRI]);
        await as(TPRI);
        expect(await visit("/students/[studentId]", "child", s.stuPriA)).toBe(true);
        expect(await inForce()).toEqual([]);
        // Taken out and opened again within the minute: back in Recent, and
        // still one visit.
        await client.query("select remove_from_recent($1, 'child', $2)", [S1, s.stuPriA]);
        expect(await visit("/students/[studentId]", "child", s.stuPriA)).toBe(false);
        expect(await inForce()).toEqual([]);
        expect((await visits()).length).toBe(2);
      });
    });

    it("Put it back ends a change, keeps it in the history, and keeps it away for four weeks; only the person can", async () => {
      await inTx(async (as) => {
        await as(null);
        const id = await change(TPRI, "quick_links:/marks", "h1");
        await as(TSEC);
        expect(await hintFrom("select put_it_back($1)", [id])).toBe("habits_not_yours");
        await as(P1);
        expect(await hintFrom("select put_it_back($1)", [id])).toBe("habits_not_yours");
        await as(TPRI);
        expect(await inForce()).toEqual(["change quick_links:/marks"]);
        await client.query("select put_it_back($1)", [id]);
        expect(await inForce()).toEqual(["dismissed quick_links:/marks"]);
        const kept = one(await client.query<{ ended_by: string }>("select ended_by from habit_arrangement where id = $1", [id]));
        expect(kept.ended_by).toBe("person");
        // Put back twice: one dismissal in force, its four weeks from the second.
        await as(null);
        const again = await change(TPRI, "quick_links:/marks", "h1");
        await as(TPRI);
        await client.query("select put_it_back($1)", [again]);
        expect(await inForce()).toEqual(["dismissed quick_links:/marks"]);
      });
    });

    it("Forget this removes one habit from every kept summary and ends the change resting on it, leaving the rest", async () => {
      await inTx(async (as) => {
        await as(null);
        await summary(TPRI, "2026-10-30", ["h1", "h2"]);
        await summary(TPRI, "2026-10-31", ["h1", "h2"]);
        await summary(TSEC, "2026-10-31", ["h1"]);
        await change(TPRI, "quick_links:/marks", "h1");
        await change(TPRI, "quick_links:/remarks", "h2");
        await as(TPRI);
        await client.query("select forget_habit($1, 'h1')", [S1]);
        const keys = (await client.query<{ keys: string[] }>(
          "select array(select e ->> 'key' from jsonb_array_elements(habits) e) as keys from habit_summaries order by summarised_on",
        )).rows.map((r) => r.keys);
        expect(keys).toEqual([["h2"], ["h2"]]);
        expect(await inForce()).toEqual(["change quick_links:/remarks", "forgotten h1"]);
        // A colleague's summary keeps their own h1.
        await as(TSEC);
        expect(
          one(await client.query<{ n: number }>("select jsonb_array_length(habits) as n from habit_summaries")).n,
        ).toBe(1);
      });
    });

    it("Stop changing my screens puts everything back and keeps what was noticed", async () => {
      await inTx(async (as) => {
        await as(null);
        await summary(TPRI, "2026-10-31", ["h1"]);
        await change(TPRI, "quick_links:/marks", "h1");
        await as(TPRI);
        await visit("/");
        await client.query("select pin_page($1, '/students')", [S1]);
        await client.query("select stop_changing_my_screens($1)", [S1]);
        await client.query("select stop_changing_my_screens($1)", [S1]);
        expect(await inForce()).toEqual(["exit stop_changing", "pin /students"]);
        expect((await visits()).length).toBe(1);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from habit_summaries")).n).toBe(1);
        // Visits are still recorded.
        expect(await visit("/students")).toBe(true);
        await client.query("select start_arranging_again($1)", [S1]);
        expect(await inForce()).toEqual(["pin /students"]);
      });
    });

    it("Forget everything removes the record, keeps the pins and the switch, and records nothing more until started again", async () => {
      await inTx(async (as) => {
        await as(null);
        await summary(TPRI, "2026-10-31", ["h1"]);
        await summary(TSEC, "2026-10-31", ["h1"]);
        await change(TPRI, "quick_links:/marks", "h1");
        await as(TSEC);
        await visit("/");
        await as(TPRI);
        await visit("/");
        await client.query("select pin_page($1, '/students')", [S1]);
        await client.query("select remember_choice($1, 'marks.picker', '\"x\"'::jsonb)", [S1]);
        await client.query("select forget_everything($1)", [S1]);
        expect(await inForce()).toEqual(["exit forget_everything", "exit stop_changing", "pin /students"]);
        expect(await visits()).toEqual([]);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from habit_summaries")).n).toBe(0);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from habit_arrangement")).n).toBe(3);
        expect(await visit("/students")).toBe(false);
        expect(await visits()).toEqual([]);
        // A colleague's record is untouched.
        await as(TSEC);
        expect((await visits()).length).toBe(1);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from habit_summaries")).n).toBe(1);
        // Started again, Rahat records from the next visit.
        await as(TPRI);
        await client.query("select start_arranging_again($1)", [S1]);
        expect(await visit("/students")).toBe(true);
        expect(await inForce()).toEqual(["pin /students"]);
      });
    });

    it("from the day after a member of staff's last day their rows are hidden, and a corrected leaving date brings them back", async () => {
      await inTx(async (as) => {
        await as(null);
        await summary(TSEC, "2026-10-31", ["h1"]);
        await as(TSEC);
        await visit("/");
        await client.query("select pin_page($1, '/students')", [S1]);
        await as(null);
        await client.query(
          `update staff set left_on = (now() at time zone 'Asia/Kolkata')::date - 1 where user_id = $1 and school_id = $2`,
          [TSEC, S1],
        );
        await as(TSEC);
        expect(await visits()).toEqual([]);
        expect(await inForce()).toEqual([]);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from habit_summaries")).n).toBe(0);
        expect(await hintFrom("select forget_everything($1)", [S1])).toBe("habits_not_staff");
        // The admin corrects the date: everything is there again, untouched.
        await as(null);
        await client.query("update staff set left_on = null where user_id = $1 and school_id = $2", [TSEC, S1]);
        await as(TSEC);
        expect((await visits()).length).toBe(1);
        expect(await inForce()).toEqual(["pin /students"]);
        expect(one(await client.query<{ n: number }>("select count(*)::int as n from habit_summaries")).n).toBe(1);
      });
    });

    it("the arrangement's own rules: a change says why, an exit is one of two, and an ended row says by whom", async () => {
      await inTx(async () => {
        const ROW =
          "insert into habit_arrangement (school_id, user_id, kind, key, because, ended_at, ended_by) values ($1, $2, $3, $4, $5, $6, $7)";
        for (const bad of [
          ["change", "quick_links:/marks", null, null, null],
          ["pin", "/marks", "because", null, null],
          ["exit", "stop_everything", null, null, null],
          ["pin", "/marks", null, new Date().toISOString(), null],
          ["pin", "/marks", null, null, "person"],
          ["pin", "/marks", null, new Date().toISOString(), "school"],
          ["pin", "has space", null, null, null],
          ["shortcut", "/marks", null, null, null],
        ]) {
          expect(await attempt(ROW, [S1, TPRI, ...bad]), JSON.stringify(bad)).toMatchObject({ code: "23514" });
        }
        expect(await attempt(ROW, [S1, TPRI, "pin", "/marks", null, null, null])).toBeNull();
        expect(await attempt(ROW, [S1, TPRI, "pin", "/marks", null, null, null])).toMatchObject({ code: "23505" });
      });
    });
  });


  describe("documents' core: the Workspace, files, layouts, issuing and the release to families (20261101200000)", () => {
    const sha = (text: string) => createHash("sha256").update(text).digest("hex");
    const BODY = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Annual day on 14 November." }] }] };
    const CREATE = "select create_document($1, 'document', $2, $3::jsonb) as id";
    /** Inside inTx, signed in: a new Rahat document in the person's own Workspace. */
    const newDoc = async (title = "Annual day circular") =>
      one(await client.query<{ id: string }>(CREATE, [S1, title, JSON.stringify(BODY)])).id;
    /** Inside inTx, signed in: what the person may do with a document. */
    const access = async (doc: string) => one(await client.query<{ a: string | null }>("select document_access($1) as a", [doc])).a;
    /** Inside inTx, signed in: the working documents the table rule lets the person read. */
    const docsSeen = async () => (await client.query<{ id: string }>("select id from workspace_documents order by id")).rows.map((r) => r.id);
    /** On the owner connection inside inTx: someone stopped working at the school on 1 May 2026. */
    const leaves = (uid: string) => client.query("update staff set left_on = '2026-05-01' where user_id = $1 and school_id = $2", [uid, S1]);
    /** On the owner connection inside inTx: a file arrived in the bucket, as the storage service writes it. */
    const putObject = (name: string, mimetype: string, size: number) =>
      client.query("insert into storage.objects (bucket_id, name, metadata) values ('workspace-files', $1, $2::jsonb)", [
        name,
        JSON.stringify({ mimetype, size }),
      ]);
    /** On the owner connection inside inTx: Rahat's server records a file it stored itself. */
    async function serverFile(kind: "application/pdf" | "image/png" = "application/pdf"): Promise<string> {
      const id = randomUUID();
      await client.query("select record_server_file($1, $2, $3, $4, 52000, $5, 'made.pdf', null)", [
        S1,
        id,
        `${S1}/issued/${id}.${kind === "application/pdf" ? "pdf" : "png"}`,
        kind,
        sha(id),
      ]);
      return id;
    }
    const START = "select id, number, issued_on::text as issued_on from start_issue($1, $2, $3, $4, $5, $6, $7, $8)";
    type IssueOpts = { kind?: string; student?: string | null; title?: string; replaces?: string | null; code?: string; hash?: string | null };
    const startParams = (o: IssueOpts = {}) => [
      S1,
      o.kind ?? "report_card",
      o.title ?? "Report card, Term 1",
      o.student === undefined ? s.stuPriA : o.student,
      null,
      null,
      o.replaces ?? null,
      o.hash === undefined ? sha(o.code ?? randomUUID()) : o.hash,
    ];
    /** Inside inTx, signed in: Issue, part one. */
    const start = async (o: IssueOpts = {}) =>
      one(await client.query<{ id: string; number: string; issued_on: string }>(START, startParams(o)));
    const startHint = (o: IssueOpts = {}) => hintFrom(START, startParams(o));
    /** On the owner connection inside inTx: Issue, part two, as Rahat's server does it. */
    async function print(issue: string): Promise<void> {
      await client.query("select finish_issue($1, $2)", [issue, await serverFile()]);
    }
    /** On the owner connection inside inTx: the admin sets the number prefix. */
    async function prefix(): Promise<void> {
      await client.query(
        "insert into document_settings (school_id, number_prefix) values ($1, 'NGPS') on conflict (school_id) do update set number_prefix = 'NGPS'",
        [S1],
      );
    }
    /** On the owner connection inside inTx: a member of staff becomes Class teacher of a Section. */
    async function makeClassTeacher(uid: string, section: string): Promise<void> {
      await client.query("delete from responsibility_assignments where code = 'class_teacher' and section_id = $1", [section]);
      await client.query(
        `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from)
         values ($1, (select id from staff where user_id = $2 and school_id = $1), 'class_teacher', $3, '2026-04-01')`,
        [S1, uid, section],
      );
    }

    it("a document is its owner's and the people it is shared with by name, while they are current staff", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const doc = await newDoc();
        expect(await docsSeen()).toEqual([doc]);
        const v1 = one(
          await client.query<{ version_no: number; fingerprint: string; body: unknown }>(
            "select version_no, fingerprint, body from document_versions where document_id = $1",
            [doc],
          ),
        );
        expect(v1.version_no).toBe(1);
        expect(v1.body).toEqual(BODY);
        // The database sets the fingerprint from the body itself.
        const fp = one(await client.query<{ f: string }>("select encode(sha256(convert_to(body::text, 'UTF8')), 'hex') as f from document_versions where document_id = $1", [doc])).f;
        expect(v1.fingerprint).toBe(fp);
        // Nobody else reads it: not the principal, not the admin, not another school, not a parent.
        for (const uid of [TSEC, P1, ADM, CNS, P2, GPAR]) {
          await as(uid);
          expect(await docsSeen(), uid).toEqual([]);
          expect((await client.query("select 1 from document_versions where document_id = $1", [doc])).rowCount, uid).toBe(0);
          expect(await access(doc), uid).toBeNull();
        }
        // The owner shares, by name, with current staff of the school only.
        await as(TPRI);
        expect(await hintFrom("select share_document($1, $2, 'view')", [doc, TSEC])).toBe("no error");
        expect(await hintFrom("select share_document($1, $2, 'view')", [doc, P2])).toBe("documents_share");
        expect(await hintFrom("select share_document($1, $2, 'view')", [doc, GPAR])).toBe("documents_share");
        expect(await hintFrom("select share_document($1, $2, 'view')", [doc, TPRI])).toBe("documents_share");
        expect(await hintFrom("select share_document($1, $2, 'comment')", [doc, CNS])).toBe("documents_share");
        await as(TSEC);
        expect(await access(doc)).toBe("view");
        expect(await docsSeen()).toEqual([doc]);
        expect((await client.query("select user_id from document_shares where document_id = $1", [doc])).rowCount).toBe(1);
        // Only the owner shares.
        expect(await hintFrom("select share_document($1, $2, 'view')", [doc, CNS])).toBe("documents_no_access");
        // Sharing again changes the access.
        await as(TPRI);
        await client.query("select share_document($1, $2, 'edit')", [doc, TSEC]);
        await as(TSEC);
        expect(await access(doc)).toBe("edit");
        // Someone who leaves reads nothing, the owner included.
        await as(null);
        await leaves(TSEC);
        await as(TSEC);
        expect(await docsSeen()).toEqual([]);
        expect(await access(doc)).toBeNull();
        await as(null);
        await leaves(TPRI);
        await as(TPRI);
        expect(await docsSeen()).toEqual([]);
      });
    });

    it("nobody writes the tables directly: every change goes through the functions", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const doc = await newDoc();
        const writes: [string, unknown[]][] = [
          ["insert into workspace_documents (school_id, owner_id, kind, title) values ($1, $2, 'document', 'x')", [S1, TPRI]],
          ["update workspace_documents set title = 'x' where id = $1", [doc]],
          ["delete from workspace_documents where id = $1", [doc]],
          ["update document_versions set body = '{}' where document_id = $1", [doc]],
          ["insert into document_shares (document_id, school_id, user_id, access) values ($1, $2, $3, 'edit')", [doc, S1, TSEC]],
          ["insert into document_comments (document_id, school_id, body) values ($1, $2, 'x')", [doc, S1]],
          ["insert into files (school_id, storage_path, content_type, size_bytes, sha256, original_name) values ($1, $2, 'text/plain', 1, $3, 'x')", [S1, `${S1}/x`, sha("x")]],
          ["insert into document_settings (school_id, number_prefix) values ($1, 'XX')", [S1]],
          ["insert into document_layouts (school_id, kind, name, body, source) values ($1, 'letter', 'x', '{}', 'blank')", [S1]],
          ["insert into issue_requests (school_id, section_id, kind, title) values ($1, $2, 'report_card', 'x')", [S1, s.secPriA]],
          ["update issued_documents set title = 'x'", []],
        ];
        for (const [sql, params] of writes) {
          expect((await attempt(sql, params))?.code, sql).toBe("42501");
        }
      });
    });

    it("one person edits at a time under a lock, and a save on top of an older version is refused", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const doc = await newDoc();
        await client.query("select share_document($1, $2, 'edit')", [doc, TSEC]);
        await client.query("select share_document($1, $2, 'view')", [doc, CNS]);
        const SAVE = "select save_document($1, $2, $3::jsonb, $4) as n";
        const save = (seen: number, name: string | null = null, body: unknown = BODY) => hintFrom(SAVE, [doc, seen, JSON.stringify(body), name]);
        expect(await save(1)).toBe("documents_not_locked");
        expect(await hintFrom("select lock_document($1)", [doc])).toBe("no error");
        // Someone else's live lock is refused, unless they take over after asking.
        await as(TSEC);
        expect(await hintFrom("select lock_document($1)", [doc])).toBe("documents_locked");
        expect(await hintFrom("select lock_document($1, true)", [doc])).toBe("no error");
        await as(TPRI);
        expect(await save(1)).toBe("documents_not_locked");
        await as(TSEC);
        expect(one(await client.query<{ n: number }>(SAVE, [doc, 1, JSON.stringify(BODY), null])).n).toBe(2);
        // A save against the version before is refused: the screen offers a copy.
        expect(await save(1)).toBe("documents_stale");
        expect(one(await client.query<{ n: number }>(SAVE, [doc, 2, JSON.stringify(BODY), " Sent to the principal "])).n).toBe(3);
        expect(await save(3, null, [1, 2])).toBe("documents_body");
        const versions = await client.query<{ version_no: number; name: string | null }>(
          "select version_no, name from document_versions where document_id = $1 order by version_no",
          [doc],
        );
        expect(versions.rows).toEqual([
          { version_no: 1, name: null },
          { version_no: 2, name: null },
          { version_no: 3, name: "Sent to the principal" },
        ]);
        // A viewer never locks; a lapsed lock is anyone's who may edit.
        await as(CNS);
        expect(await hintFrom("select lock_document($1)", [doc])).toBe("documents_no_access");
        await as(null);
        await client.query("update workspace_documents set locked_until = now() - interval '1 minute' where id = $1", [doc]);
        await as(TPRI);
        expect(await hintFrom("select lock_document($1)", [doc])).toBe("no error");
        // Letting go is the holder's alone.
        await as(TSEC);
        await client.query("select unlock_document($1)", [doc]);
        await as(TPRI);
        expect(one(await client.query<{ b: string }>("select locked_by::text as b from workspace_documents where id = $1", [doc])).b).toBe(TPRI);
        // Unsharing someone takes their lock with them.
        await client.query("select share_document($1, $2, 'edit')", [doc, TSEC]);
        await as(TSEC);
        await client.query("select lock_document($1, true)", [doc]);
        await as(TPRI);
        await client.query("select unshare_document($1, $2)", [doc, TSEC]);
        expect(one(await client.query<{ b: string | null }>("select locked_by::text as b from workspace_documents where id = $1", [doc])).b).toBeNull();
      });
    });

    it("comments sit beside the document; renaming needs edit; delete and restore are the owner's, and the clock empties the Deleted list after 30 days", async () => {
      await inTx(async (as) => {
        await as(TPRI);
        const doc = await newDoc();
        await client.query("select share_document($1, $2, 'view')", [doc, TSEC]);
        await client.query("select share_document($1, $2, 'view')", [doc, CNS]);
        const COMMENT = "select comment_on_document($1, $2, $3::jsonb, $4) as id";
        const ownComment = one(await client.query<{ id: string }>(COMMENT, [doc, "Check the date", '{"block":"p1"}', null])).id;
        await as(TSEC);
        const theirs = one(await client.query<{ id: string }>(COMMENT, [doc, "Is it the 14th?", '{"block":"p1","quote":"14 November"}', null])).id;
        const reply = one(await client.query<{ id: string }>(COMMENT, [doc, "Yes", "{}", theirs])).id;
        expect(await hintFrom(COMMENT, [doc, "A reply to a reply", "{}", reply])).toBe("documents_comment");
        expect(await hintFrom(COMMENT, [doc, "   ", "{}", null])).toBe("documents_comment");
        expect(await hintFrom(COMMENT, [doc, "x".repeat(2001), "{}", null])).toBe("documents_comment");
        expect(await hintFrom(COMMENT, [doc, "Anchored", "[]", null])).toBe("documents_comment");
        expect((await client.query("select id from document_comments where document_id = $1", [doc])).rowCount).toBe(3);
        // A comment's author resolves it; so does anyone who may edit; a viewer does not resolve another's.
        expect(await hintFrom("select resolve_comment($1)", [theirs])).toBe("no error");
        await as(CNS);
        expect(await hintFrom("select resolve_comment($1)", [ownComment])).toBe("documents_no_access");
        expect(await hintFrom("select rename_document($1, 'Mine now')", [doc])).toBe("documents_no_access");
        await as(TPRI);
        expect(await hintFrom("select resolve_comment($1)", [ownComment])).toBe("no error");
        expect(await hintFrom("select rename_document($1, '  ')", [doc])).toBe("documents_title");
        expect(await hintFrom("select rename_document($1, ' Annual day, final ')", [doc])).toBe("no error");
        // Deleting is the owner's; the document stays readable in the Deleted list, and nothing changes it there.
        await as(TSEC);
        expect(await hintFrom("select delete_document($1)", [doc])).toBe("documents_no_access");
        await as(TPRI);
        expect(await hintFrom("select delete_document($1)", [doc])).toBe("no error");
        expect(await hintFrom("select lock_document($1)", [doc])).toBe("documents_deleted");
        expect(await hintFrom(COMMENT, [doc, "Too late", "{}", null])).toBe("documents_deleted");
        await as(TSEC);
        expect(await docsSeen()).toEqual([doc]);
        expect(await hintFrom("select restore_document($1)", [doc])).toBe("documents_no_access");
        await as(TPRI);
        expect(await hintFrom("select restore_document($1)", [doc])).toBe("no error");
        // The clock removes documents deleted more than 30 days ago, except one an issue came from.
        const old = await newDoc("Old");
        const recent = await newDoc("Recent");
        const issuedFrom = await newDoc("Issued from");
        // The principal issues from a document only once it is shared with them.
        await as(null);
        await prefix();
        await as(P1);
        expect(await hintFrom(START, [S1, "circular", "Annual day", null, null, issuedFrom, null, sha(randomUUID())])).toBe("documents_issue");
        await as(TPRI);
        await client.query("select share_document($1, $2, 'view')", [issuedFrom, P1]);
        await as(P1);
        const issue = one(
          await client.query<{ id: string }>(START, [S1, "circular", "Annual day", null, null, issuedFrom, null, sha(randomUUID())]),
        ).id;
        expect(issue).toBeTruthy();
        await as(null);
        await client.query(
          `update workspace_documents set deleted_at = now() - case when id = $2 then interval '29 days' else interval '31 days' end, deleted_by = $4
            where id in ($1, $2, $3)`,
          [old, recent, issuedFrom, TPRI],
        );
        expect(one(await client.query<{ n: number }>("select documents_purge_deleted() as n")).n).toBe(1);
        expect((await client.query("select id from workspace_documents where id = $1", [old])).rowCount).toBe(0);
        expect((await client.query("select id from document_versions where document_id = $1", [old])).rowCount).toBe(0);
        expect((await client.query("select id from workspace_documents where id in ($1, $2)", [recent, issuedFrom])).rowCount).toBe(2);
      });
    });

    it("an upload is recorded from the bucket at the person's own path, once, and read by its uploader and through what refers to it", async () => {
      await inTx(async (as) => {
        const fid = randomUUID();
        const RECORD = "select record_upload($1, $2, $3, $4) as id";
        await as(TPRI);
        expect(await hintFrom(RECORD, [S1, fid, "Plan.pdf", sha("plan")])).toBe("documents_file");
        await as(null);
        await putObject(`${S1}/uploads/${TPRI}/${fid}.pdf`, "application/pdf", 120000);
        const big = randomUUID();
        await putObject(`${S1}/uploads/${TPRI}/${big}.pdf`, "application/pdf", 26214401);
        await as(TSEC);
        // Another person's path is not theirs to record.
        expect(await hintFrom(RECORD, [S1, fid, "Plan.pdf", sha("plan")])).toBe("documents_file");
        await as(P2);
        expect(await hintFrom(RECORD, [S1, fid, "Plan.pdf", sha("plan")])).toBe("documents_not_staff");
        await as(TPRI);
        expect(await hintFrom(RECORD, [S1, big, "Huge.pdf", sha("huge")])).toBe("documents_file");
        expect(one(await client.query<{ id: string }>(RECORD, [S1, fid, " Plan.pdf ", sha("plan")])).id).toBe(fid);
        expect(one(await client.query<{ id: string }>(RECORD, [S1, fid, "Plan.pdf", sha("plan")])).id).toBe(fid);
        const row = one(
          await client.query<{ storage_path: string; content_type: string; size_bytes: string; original_name: string }>(
            "select storage_path, content_type, size_bytes::text, original_name from files where id = $1",
            [fid],
          ),
        );
        expect(row).toEqual({ storage_path: `${S1}/uploads/${TPRI}/${fid}.pdf`, content_type: "application/pdf", size_bytes: "120000", original_name: "Plan.pdf" });
        // Only the uploader's own file goes into their Workspace.
        await as(TSEC);
        expect((await client.query("select id from files where id = $1", [fid])).rowCount).toBe(0);
        expect(await hintFrom("select create_document($1, 'upload', 'Plan', null, $2)", [S1, fid])).toBe("documents_file");
        await as(TPRI);
        const up = one(await client.query<{ id: string }>("select create_document($1, 'upload', 'Plan', null, $2) as id", [S1, fid])).id;
        expect(await hintFrom("select lock_document($1)", [up])).toBe("documents_kind");
        expect((await client.query("select id from document_versions where document_id = $1", [up])).rowCount).toBe(0);
        await client.query("select share_document($1, $2, 'view')", [up, TSEC]);
        await as(TSEC);
        expect((await client.query("select id from files where id = $1", [fid])).rowCount).toBe(1);
        for (const uid of [P1, ADM, P2, GPAR]) {
          await as(uid);
          expect((await client.query("select id from files where id = $1", [fid])).rowCount, uid).toBe(0);
        }
      });
    });

    it("the admin sets the school's look and its layouts; staff read the settings and the active layouts only", async () => {
      await inTx(async (as) => {
        const SETTINGS = "select set_document_settings($1, $2, $3, $4, $5::jsonb)";
        await as(P1);
        expect(await hintFrom(SETTINGS, [S1, "NGPS", "tinos", null, "{}"])).toBe("documents_not_admin");
        await as(ADM);
        expect(await hintFrom(SETTINGS, [S1, "ngps", "tinos", null, "{}"])).toBe("documents_settings");
        expect(await hintFrom(SETTINGS, [S1, "NGPS", null, null, "{}"])).toBe("documents_settings");
        expect(await hintFrom(SETTINGS, [S1, "NGPS", "comic", null, "{}"])).toBe("documents_settings");
        await as(null);
        const pdf = await serverFile("application/pdf");
        const png = await serverFile("image/png");
        await as(ADM);
        expect(await hintFrom(SETTINGS, [S1, "NGPS", "tinos", pdf, "{}"])).toBe("documents_settings");
        expect(await hintFrom(SETTINGS, [S1, "NGPS", "carlito", png, '{"lines":["NextGen Public School"]}'])).toBe("no error");
        for (const [uid, n] of [[TPRI, 1], [OFF, 1], [P2, 0], [GPAR, 0]] as const) {
          await as(uid);
          expect((await client.query("select school_id from document_settings")).rowCount, uid).toBe(n);
        }
        // The school's logo is any staff member's to read; an example card is the admin's.
        await as(TPRI);
        expect((await client.query("select id from files where id = $1", [png])).rowCount).toBe(1);

        const DRAFT = "select save_layout_draft($1, $2, $3, $4::jsonb, $5, $6, $7::jsonb, $8) as id";
        const draft = (o: { kind?: string; name?: string; source?: string; example?: string | null; unplaced?: string; replaces?: string | null } = {}) => [
          S1,
          o.kind ?? "report_card",
          o.name ?? "Holistic Progress Card, Classes 3 to 5",
          JSON.stringify({ type: "layout", content: [] }),
          o.source ?? "cbse_hpc",
          o.example ?? null,
          o.unplaced ?? "[]",
          o.replaces ?? null,
        ];
        await as(P1);
        expect(await hintFrom(DRAFT, draft())).toBe("documents_not_admin");
        await as(ADM);
        expect(await hintFrom(DRAFT, draft({ kind: "payslip" }))).toBe("documents_layout");
        expect(await hintFrom(DRAFT, draft({ name: " " }))).toBe("documents_layout");
        expect(await hintFrom(DRAFT, draft({ source: "example" }))).toBe("documents_layout");
        expect(await hintFrom(DRAFT, draft({ source: "blank", example: pdf }))).toBe("documents_layout");
        const first = one(await client.query<{ id: string }>(DRAFT, draft())).id;
        const fromExample = one(
          await client.query<{ id: string }>(DRAFT, draft({ name: "Our own card", source: "example", example: pdf, unplaced: '["Roll no."]' })),
        ).id;
        await as(TPRI);
        expect((await client.query("select id from document_layouts")).rowCount).toBe(0);
        await as(ADM);
        expect((await client.query("select id from document_layouts")).rowCount).toBe(2);
        // Nothing unplaced may be left at activation.
        expect(await hintFrom("select activate_layout($1)", [fromExample])).toBe("documents_layout");
        await client.query("select change_layout_draft($1, $2::jsonb, '[]'::jsonb)", [fromExample, JSON.stringify({ type: "layout", content: [1] })]);
        expect(await hintFrom("select activate_layout($1)", [fromExample])).toBe("no error");
        expect(await hintFrom("select activate_layout($1)", [first])).toBe("no error");
        expect(await hintFrom("select change_layout_draft($1, '{}'::jsonb)", [first])).toBe("documents_layout");
        // A new version of an active layout is a draft that replaces it; activating it retires the old one.
        const second = one(await client.query<{ id: string }>(DRAFT, draft({ replaces: first }))).id;
        expect(await hintFrom(DRAFT, draft({ kind: "certificate", replaces: first }))).toBe("documents_layout");
        await client.query("select activate_layout($1)", [second]);
        const states = await client.query<{ id: string; status: string }>(
          "select id, status from document_layouts where id in ($1, $2) order by status",
          [first, second],
        );
        expect(states.rows).toEqual([
          { id: second, status: "active" },
          { id: first, status: "retired" },
        ]);
        await as(TPRI);
        expect((await client.query<{ id: string }>("select id from document_layouts order by id")).rows.map((r) => r.id).sort()).toEqual(
          [second, fromExample].sort(),
        );
        // The example card itself is the admin's to read.
        expect((await client.query("select id from files where id = $1", [pdf])).rowCount).toBe(0);
        await as(ADM);
        expect((await client.query("select id from files where id = $1", [pdf])).rowCount).toBe(1);
        for (const uid of [P2, GPAR]) {
          await as(uid);
          expect((await client.query("select id from document_layouts")).rowCount, uid).toBe(0);
        }
        // A school's other documents may also be a form or something else (20261103080000).
        await as(ADM);
        for (const kind of ["certificate", "letter", "circular", "form", "other"]) {
          expect(await hintFrom(DRAFT, draft({ kind, name: `Our ${kind}`, source: "example", example: pdf })), kind).toBe("no error");
        }
        // The prefix is fixed once anything has been issued with it.
        await as(P1);
        await start();
        await as(ADM);
        expect(await hintFrom(SETTINGS, [S1, "NGPS2", "carlito", png, "{}"])).toBe("documents_settings");
        expect(await hintFrom(SETTINGS, [S1, "NGPS", "arimo", png, "{}"])).toBe("no error");
      });
    });

    it("Issue numbers documents without gaps, by whoever may issue, and freezes them", async () => {
      await inTx(async (as) => {
        await as(P1);
        expect(await startHint()).toBe("documents_no_prefix");
        await as(null);
        await prefix();
        // A Teacher, the office and another school's principal do not issue.
        for (const uid of [TPRI, OFF, P2, GPAR]) {
          await as(uid);
          expect(await startHint(), uid).toBe("documents_not_issuer");
        }
        await as(P1);
        expect(await startHint({ student: null })).toBe("documents_kind");
        expect(await startHint({ kind: "circular" })).toBe("documents_kind");
        expect(await startHint({ kind: "payslip" })).toBe("documents_kind");
        expect(await startHint({ title: " " })).toBe("documents_title");
        expect(await startHint({ hash: "not-a-hash" })).toBe("documents_issue");
        expect(await startHint({ student: s.stuS2 })).toBe("documents_not_issuer");
        const today = one(await client.query<{ d: string }>("select ((now() at time zone 'Asia/Kolkata')::date)::text as d")).d;
        const a = await start();
        const b = await start({ student: s.stuSec });
        const c = await start({ kind: "circular", student: null, title: "Annual day" });
        expect([a.number, b.number, c.number]).toEqual(["NGPS/RC/2026-27/0001", "NGPS/RC/2026-27/0002", "NGPS/CR/2026-27/0001"]);
        expect(a.issued_on).toBe(today);
        // The admin issues too.
        await as(ADM);
        expect((await start({ kind: "letter", student: null, title: "Letter to the district" })).number).toBe("NGPS/LT/2026-27/0001");
        await as(null);
        const ledger = await client.query<{ n: number }>(
          "select count(*)::int as n from events where school_id = $1 and action = 'document.issued'",
          [S1],
        );
        expect(one(ledger).n).toBe(4);
        // Who reads them: the child's details rule, the issuer, the admin, and every member of staff for the school's own.
        const readable = async (uid: string) => {
          await as(uid);
          return (await client.query<{ id: string }>("select id from issued_documents")).rows.map((r) => r.id);
        };
        expect((await readable(P1)).length).toBe(4);
        expect((await readable(ADM)).length).toBe(4);
        expect((await readable(TPRI)).sort()).toEqual(expect.arrayContaining([a.id, c.id]));
        expect(await readable(TPRI)).not.toContain(b.id);
        expect(await readable(TSEC)).toContain(b.id);
        expect(await readable(TSEC)).not.toContain(a.id);
        expect(await readable(P2)).toEqual([]);
        expect(await readable(GPAR)).toEqual([]);
        // Frozen: nothing changes and nothing is deleted, even on the owner's connection; the PDF is filed once, and only a PDF.
        await as(null);
        expect((await attempt("update issued_documents set number = 'X' where id = $1", [a.id]))?.hint).toBe("documents_issue");
        expect((await attempt("delete from issued_documents where id = $1", [a.id]))?.hint).toBe("documents_issue");
        const png = await serverFile("image/png");
        expect((await attempt("select finish_issue($1, $2)", [a.id, png]))?.hint).toBe("documents_issue");
        await print(a.id);
        expect((await attempt("select finish_issue($1, $2)", [a.id, await serverFile()]))?.hint).toBe("documents_issue");
        expect((await attempt("update issued_documents set printed_at = now() - interval '1 day' where id = $1", [a.id]))?.hint).toBe(
          "documents_issue",
        );
      });
    });

    it("the verification read is the server's alone, answers only once printed, and says when a correction replaced it; nothing about a child", async () => {
      await inTx(async (as) => {
        await as(null);
        await prefix();
        const verify = async (code: string) => {
          await as(null);
          await client.query("set local role service_role");
          const r = await client.query("select * from verify_document($1)", [code]);
          await client.query("reset role");
          return r;
        };
        await as(P1);
        const a = await start({ code: "first-code-1234" });
        expect((await verify("first-code-1234")).rowCount).toBe(0);
        await print(a.id);
        const valid = await verify("first-code-1234");
        expect(valid.fields.map((f) => f.name)).toEqual(["school_name", "kind", "number", "issued_on", "status", "replaced_by"]);
        expect(one(valid)).toMatchObject({ school_name: "School One", kind: "report_card", number: "NGPS/RC/2026-27/0001", status: "valid", replaced_by: null });
        expect((await verify("wrong-code-1234")).rowCount).toBe(0);
        expect((await verify("short")).rowCount).toBe(0);
        // A correction is a new issue naming the old; the old reads "replaced" once the new one is printed.
        await as(P1);
        expect(await startHint({ replaces: a.id, student: s.stuSec })).toBe("documents_issue");
        // A correction whose printing failed holds nothing: the issuer corrects it again (20261103160000).
        const failed = await start({ replaces: a.id, code: "failed-code-1234" });
        expect(failed.number).toBe("NGPS/RC/2026-27/0002");
        const fix = await start({ replaces: a.id, code: "second-code-1234" });
        expect(fix.number).toBe("NGPS/RC/2026-27/0003");
        expect(one(await verify("first-code-1234")).status).toBe("valid");
        await print(fix.id);
        expect(one(await verify("first-code-1234"))).toMatchObject({ status: "replaced", replaced_by: "NGPS/RC/2026-27/0003" });
        expect(one(await verify("second-code-1234")).status).toBe("valid");
        // Once a printed correction replaced it, no other may, and the failed one can never be printed after it.
        await as(P1);
        expect(await startHint({ replaces: a.id })).toBe("documents_issue");
        await as(null);
        expect((await attempt("select finish_issue($1, $2)", [failed.id, await serverFile()]))?.code).toBe("23505");
        // Only Rahat's server calls it: neither a signed-in person nor anon.
        await as(TPRI);
        expect((await attempt("select * from verify_document('first-code-1234')"))?.code).toBe("42501");
        await as(null);
        await client.query("set local role anon");
        expect((await attempt("select * from verify_document('first-code-1234')"))?.code).toBe("42501");
        await client.query("reset role");
      });
    });

    it("Send to the principal is the Class teacher's", async () => {
      await inTx(async (as) => {
        await as(null);
        await prefix();
        await makeClassTeacher(TPRI, s.secPriA);
        const SEND = "select send_for_issue($1, 'report_card', $2, $3) as id";
        await as(TSEC);
        expect(await hintFrom(SEND, [s.secPriA, "Report cards for 3-A", null])).toBe("documents_not_class_teacher");
        await as(TPRI);
        const req = one(await client.query<{ id: string }>(SEND, [s.secPriA, "Report cards for 3-A", null])).id;
        expect(one(await client.query<{ id: string }>(SEND, [s.secPriA, "Report cards for 3-A, Term 1", "All 32 checked"])).id).toBe(req);
        for (const [uid, n] of [[TPRI, 1], [P1, 1], [ADM, 1], [TSEC, 0], [OFF, 0], [P2, 0], [GPAR, 0]] as const) {
          await as(uid);
          expect((await client.query("select id from issue_requests")).rowCount, uid).toBe(n);
        }
        await as(TSEC);
        expect(await hintFrom("select close_issue_request($1)", [req])).toBe("documents_not_issuer");
        await as(P1);
        expect(await hintFrom("select close_issue_request($1)", [req])).toBe("no error");
        await as(TPRI);
        expect(one(await client.query<{ id: string }>(SEND, [s.secPriA, "Report cards for 3-A, again", null])).id).not.toBe(req);
      });
    });

    it("the admin hands a leaver's documents to a member of current staff", async () => {
      await inTx(async (as) => {
        await as(TSEC);
        const one1 = await newDoc("Science fair");
        const two = await newDoc("Lab rota");
        await client.query("select share_document($1, $2, 'edit')", [two, TPRI]);
        const HAND = "select hand_over_documents($1, $2, $3) as n";
        await as(ADM);
        expect(await hintFrom(HAND, [S1, TSEC, TPRI])).toBe("documents_share");
        await as(null);
        await leaves(TSEC);
        await as(P1);
        expect(await hintFrom(HAND, [S1, TSEC, TPRI])).toBe("documents_not_admin");
        await as(ADM);
        expect(await hintFrom(HAND, [S1, TSEC, P2])).toBe("documents_share");
        expect(one(await client.query<{ n: number }>(HAND, [S1, TSEC, TPRI])).n).toBe(2);
        await as(TPRI);
        expect(await access(one1)).toBe("own");
        expect(await access(two)).toBe("own");
        expect((await client.query("select user_id from document_shares where document_id = $1", [two])).rowCount).toBe(0);
      });
    });

    it("an upload nothing refers to is erased by the clock 30 days after it arrived, its record kept; never an issued PDF, an example card or the logo", async () => {
      await inTx(async (as) => {
        const RECORD = "select record_upload($1, $2, $3, $4) as id";
        const upload = async (uid: string, type: string, ext: string) => {
          const id = randomUUID();
          await as(null);
          await putObject(`${S1}/uploads/${uid}/${id}.${ext}`, type, 1000);
          await as(uid);
          await client.query(RECORD, [S1, id, `file.${ext}`, sha(id)]);
          return id;
        };
        const gone = await upload(TPRI, "application/pdf", "pdf"); // its document leaves the Deleted list
        const kept = await upload(TPRI, "application/pdf", "pdf"); // its document stays
        const fresh = await upload(TPRI, "text/plain", "txt"); // never used, uploaded today
        const stray = await upload(TPRI, "text/plain", "txt"); // never used, uploaded long ago
        const logo = await upload(ADM, "image/png", "png");
        const example = await upload(ADM, "application/pdf", "pdf");
        await as(TPRI);
        const goneDoc = one(await client.query<{ id: string }>("select create_document($1, 'upload', 'Old plan', null, $2) as id", [S1, gone])).id;
        await client.query("select create_document($1, 'upload', 'Plan', null, $2)", [S1, kept]);
        await client.query("select delete_document($1)", [goneDoc]);
        await as(ADM);
        await client.query("select set_document_settings($1, 'NGPS', 'tinos', $2, '{}'::jsonb)", [S1, logo]);
        await client.query("select save_layout_draft($1, 'report_card', 'Our card', '{}'::jsonb, 'example', $2)", [S1, example]);
        await as(null);
        const pdf = await serverFile();
        await as(P1);
        const issue = await start();
        await as(null);
        await client.query("select finish_issue($1, $2)", [issue.id, pdf]);
        await client.query("update files set uploaded_at = now() - interval '40 days' where id <> $1", [fresh]);
        await client.query("update workspace_documents set deleted_at = now() - interval '31 days' where id = $1", [goneDoc]);
        expect(one(await client.query<{ n: number }>("select documents_purge_deleted() as n")).n).toBe(1);
        const claim = async () =>
          (await client.query<{ file_id: string }>("select file_id from documents_claim_unused_uploads()")).rows.map((r) => r.file_id).sort();
        // Only the two unused uploads; asked again before the bytes are confirmed gone, the same two.
        expect(await claim()).toEqual([gone, stray].sort());
        expect(await claim()).toEqual([gone, stray].sort());
        // A claimed upload is read by nobody and goes into nothing again.
        await as(TPRI);
        expect((await client.query("select id from files where id = any($1)", [[gone, stray]])).rowCount).toBe(0);
        expect((await client.query("select id from files where id = $1", [kept])).rowCount).toBe(1);
        expect(await hintFrom("select create_document($1, 'upload', 'Again', null, $2)", [S1, stray])).toBe("documents_file");
        await as(null);
        expect(one(await client.query<{ n: number }>("select documents_uploads_erased($1) as n", [[gone, stray, kept]])).n).toBe(2);
        expect(await claim()).toEqual([]);
        // The record stays, with its fingerprint.
        const rows = await client.query<{ erased: boolean; sha256: string }>(
          "select erased_at is not null as erased, sha256 from files where id = $1",
          [gone],
        );
        expect(one(rows)).toEqual({ erased: true, sha256: sha(gone) });
        // Nothing but an upload is ever claimed, even by hand on the owner's connection.
        expect((await attempt("update files set erasing_since = now() where id = $1", [pdf]))?.code).toBe("23514");
      });
    });

    // The card filled for one child (lib/documents/card-records.ts) reads through
    // the admin's own sign-in, and its unit tests use a stand-in database, so
    // a column the admin may not select passed them and failed every child on
    // the page (#513). Each read below is one of that file's, column for column.
    it("the admin reads every record a report card prints; the date of birth and parents' names through child_record only (#513)", async () => {
      const reads: [string, string][] = [
        ["schools", "select name, current_session_id from schools where id = $1"],
        ["session_terms", "select id, name, starts_on, ends_on, session_id from session_terms where school_id = $1"],
        ["academic_sessions", "select name from academic_sessions where school_id = $1"],
        ["students", "select full_name, admission_no from students where school_id = $1 and id = $2"],
        ["enrollments", "select section_id, roll_no, valid_from, valid_to from enrollments where school_id = $1 and student_id = $2"],
        ["sections", "select s.name, c.name, c.short_name from sections s join class_levels c on c.id = s.class_level_id where s.school_id = $1"],
        [
          "responsibility_assignments",
          "select r.valid_from, r.valid_to, st.full_name from responsibility_assignments r join staff st on st.id = r.staff_id where r.school_id = $1 and r.code = 'class_teacher'",
        ],
        ["staff", "select st.full_name, st.left_on, d.built_in_key from staff st join staff_designations d on d.id = st.designation_id where st.school_id = $1"],
        [
          "student_guardians",
          "select sg.relation, sg.is_primary_contact, sg.denied_at, g.full_name from student_guardians sg join guardians g on g.id = sg.guardian_id where sg.school_id = $1 and sg.student_id = $2",
        ],
        ["attendance", "select day, status from attendance where school_id = $1 and student_id = $2"],
        [
          "subject_enrollments",
          "select se.teaching_group_id, se.valid_from, se.valid_to, se.status, sub.id, sub.name from subject_enrollments se join subjects sub on sub.id = se.subject_id where se.school_id = $1 and se.student_id = $2",
        ],
        ["remarks", "select subject_id, body, written_at from remarks where school_id = $1 and student_id = $2"],
        [
          "assessments",
          "select id, name, conducted_on, max_marks, teaching_group_id, term_id, published_at, archived_at from assessments where school_id = $1",
        ],
        ["marks", "select assessment_id, status, obtained_marks from marks where school_id = $1 and student_id = $2"],
      ];
      await inTx(async (as) => {
        await as(ADM);
        for (const [table, sql] of reads) {
          const params = sql.includes("$2") ? [S1, s.stuPriA] : [S1];
          expect(await attempt(sql, params), table).toBeNull();
        }
        expect(one(await client.query("select full_name from students where school_id = $1 and id = $2", [S1, s.stuPriA]))).toBeTruthy();
        // The row's private columns stay out of reach; the card asks child_record, which shows the admin both.
        expect((await attempt("select date_of_birth, father_name, mother_name from students where id = $1", [s.stuPriA]))?.code).toBe("42501");
        const record = one(
          await client.query<{ sees_details: boolean; sees_family: boolean }>("select sees_details, sees_family from child_record($1)", [s.stuPriA]),
        );
        expect(record).toEqual({ sees_details: true, sees_family: true });
      });
    });

    it("a document started from one of the school's documents in use remembers that version and the child (20261103120000)", async () => {
      await inTx(async (as) => {
        const DRAFT = "select save_layout_draft($1, $2, $3, $4::jsonb, $5, null, '[]'::jsonb, null) as id";
        const layout = async (kind: string, name: string, source = "blank") =>
          one(await client.query<{ id: string }>(DRAFT, [S1, kind, name, JSON.stringify({ type: "layout", content: [] }), source])).id;
        await as(ADM);
        const cert = await layout("certificate", "Bonafide certificate");
        await client.query("select activate_layout($1)", [cert]);
        const draftOnly = await layout("certificate", "Character certificate");
        const card = await layout("report_card", "Holistic Progress Card", "cbse_hpc");
        await client.query("select activate_layout($1)", [card]);

        const FROM = "select create_document_from_layout($1, $2, $3, $4, $5::jsonb) as id";
        const from = (layoutId: string, student: string | null, school = S1) => [school, layoutId, student, "Bonafide certificate, Aarav", JSON.stringify(BODY)];
        // Any member of staff starts one, in their own Workspace, with or without a child.
        await as(TPRI);
        const doc = one(await client.query<{ id: string }>(FROM, from(cert, s.stuPriA))).id;
        const plain = one(await client.query<{ id: string }>(FROM, from(cert, null))).id;
        const rows = await client.query<{ id: string; owner_id: string; kind: string; layout_id: string | null; student_id: string | null }>(
          "select id, owner_id, kind, layout_id, student_id from workspace_documents where id in ($1, $2)",
          [doc, plain],
        );
        expect(Object.fromEntries(rows.rows.map((r) => [r.id, r]))).toEqual({
          [doc]: { id: doc, owner_id: TPRI, kind: "document", layout_id: cert, student_id: s.stuPriA },
          [plain]: { id: plain, owner_id: TPRI, kind: "document", layout_id: cert, student_id: null },
        });
        expect(one(await client.query<{ body: unknown }>("select body from document_versions where document_id = $1", [doc])).body).toEqual(BODY);
        // Never from a draft, a report card, a layout that is not there, or for another school's child.
        expect(await hintFrom(FROM, from(draftOnly, null))).toBe("documents_layout");
        expect(await hintFrom(FROM, from(card, s.stuPriA))).toBe("documents_layout");
        expect(await hintFrom(FROM, from(randomUUID(), null))).toBe("documents_layout");
        expect(await hintFrom(FROM, from(cert, s.stuS2))).toBe("documents_layout");
        // Only the school's current staff: not another school's principal, not a parent, not in another school's name.
        for (const uid of [P2, GPAR]) {
          await as(uid);
          expect(await hintFrom(FROM, from(cert, null)), uid).toBe("documents_not_staff");
        }
        await as(TPRI);
        expect(await hintFrom(FROM, from(cert, null, S2))).toBe("documents_not_staff");
        // The two columns are set by the function alone.
        expect((await attempt("update workspace_documents set student_id = $2 where id = $1", [plain, s.stuSec]))?.code).toBe("42501");
      });
    });

    it("the issuer shows a printed document about a child to the family, once; never a report card, an unprinted one or one about no child (20261103120000)", async () => {
      await inTx(async (as) => {
        await as(null);
        await prefix();
        await as(P1);
        const cert = await start({ kind: "certificate", title: "Bonafide certificate" });
        const letter = await start({ kind: "letter", student: null, title: "Letter to the district" });
        const card = await start();
        const unprinted = await start({ kind: "certificate", title: "Bonafide certificate, again" });
        await as(null);
        await print(cert.id);
        await print(letter.id);
        await print(card.id);
        const RELEASE = "select release_issued_document($1)";
        const parentSees = async (uid: string, student: string) => {
          await as(uid);
          return (await client.query<{ number: string }>("select number from parent_child_documents($1)", [student])).rows.map((r) => r.number);
        };
        expect(await parentSees(GPAR, s.stuPriA)).toEqual([]);
        // A Teacher, the office, another school and the parent do not.
        for (const uid of [TPRI, OFF, P2, GPAR]) {
          await as(uid);
          expect(await hintFrom(RELEASE, [cert.id]), uid).toBe("documents_not_issuer");
        }
        await as(P1);
        expect(await hintFrom(RELEASE, [letter.id])).toBe("documents_not_issuer");
        expect(await hintFrom(RELEASE, [randomUUID()])).toBe("documents_not_issuer");
        expect(await hintFrom(RELEASE, [card.id])).toBe("documents_issue");
        expect(await hintFrom(RELEASE, [unprinted.id])).toBe("documents_issue");
        expect(await hintFrom(RELEASE, [cert.id])).toBe("no error");
        // Once, and for good.
        expect(await hintFrom(RELEASE, [cert.id])).toBe("documents_issue");
        expect(await parentSees(GPAR, s.stuPriA)).toEqual([cert.number]);
        // An unconfirmed link and another child's family see nothing.
        expect(await parentSees(GPAR2, s.stuPriA)).toEqual([]);
        expect(await parentSees(GPAR3, s.stuSec)).toEqual([]);
        // The admin shows them too.
        await as(ADM);
        const other = await start({ kind: "certificate", student: s.stuSec, title: "Bonafide certificate" });
        await as(null);
        await print(other.id);
        await as(ADM);
        expect(await hintFrom(RELEASE, [other.id])).toBe("no error");
        await as(null);
        const ledger = await client.query<{ entity_id: string; payload: { kind: string; number: string } }>(
          "select entity_id, payload from events where school_id = $1 and action = 'document.released' order by created_at, entity_id",
          [S1],
        );
        expect(ledger.rows.map((r) => r.entity_id).sort()).toEqual([cert.id, other.id].sort());
        expect(ledger.rows.find((r) => r.entity_id === cert.id)!.payload).toEqual({ kind: "certificate", number: cert.number });
        expect((await attempt("update issued_documents set family_visible_from = null where id = $1", [cert.id]))?.hint).toBe("documents_issue");
      });
    });

    it("the family sees both copies of a corrected document: the new one naming the copy it corrects, the old one the number that replaced it (20261103160000)", async () => {
      await inTx(async (as) => {
        await as(null);
        await prefix();
        await as(P1);
        const cert = await start({ kind: "certificate", title: "Bonafide certificate" });
        const quiet = await start({ kind: "certificate", title: "Character certificate" });
        await as(null);
        await print(cert.id);
        await print(quiet.id);
        await as(P1);
        expect(await hintFrom("select release_issued_document($1)", [cert.id])).toBe("no error");
        // The first is corrected and shown; the second, never shown, is corrected and shown.
        const fix = await start({ kind: "certificate", title: "Bonafide certificate", replaces: cert.id });
        const fixQuiet = await start({ kind: "certificate", title: "Character certificate", replaces: quiet.id });
        await as(null);
        await print(fix.id);
        await print(fixQuiet.id);
        await as(P1);
        for (const id of [fix.id, fixQuiet.id]) expect(await hintFrom("select release_issued_document($1)", [id])).toBe("no error");
        type Row = { number: string; title: string; kind: string; shown: boolean; replaces: string | null; replaced_by: string | null };
        const seen = async (uid: string, student: string) => {
          await as(uid);
          return (
            await client.query<Row>(
              "select number, title, kind, shown_at is not null as shown, replaces, replaced_by from parent_child_documents($1)",
              [student],
            )
          ).rows;
        };
        const rows = await seen(GPAR, s.stuPriA);
        expect(rows).toHaveLength(3);
        expect(rows).toContainEqual({ number: fix.number, title: "Bonafide certificate", kind: "certificate", shown: true, replaces: cert.number, replaced_by: null });
        expect(rows).toContainEqual({ number: cert.number, title: "Bonafide certificate", kind: "certificate", shown: true, replaces: null, replaced_by: fix.number });
        // The family never saw the copy the second one corrects, so it reads as new to them.
        expect(rows).toContainEqual({ number: fixQuiet.number, title: "Character certificate", kind: "certificate", shown: true, replaces: null, replaced_by: null });
        expect(rows.map((r) => r.number)).not.toContain(quiet.number);
        // The newest first.
        expect(rows[rows.length - 1]!.number).toBe(cert.number);
        // An unconfirmed link, another child's family and staff see nothing through it.
        expect(await seen(GPAR2, s.stuPriA)).toEqual([]);
        expect(await seen(GPAR3, s.stuPriA)).toEqual([]);
        expect(await seen(P1, s.stuPriA)).toEqual([]);
        expect(await seen(TPRI, s.stuPriA)).toEqual([]);
      });
    });

    describe("Send to be issued (20261103140000)", () => {
      const SEND = "select send_document_to_be_issued($1, $2, $3, $4, $5) as id";
      const send = (doc: string, kind = "certificate", student: string | null = s.stuPriA, title = "Bonafide certificate", note: string | null = "For the bank") =>
        [doc, kind, student, title, note] as unknown[];
      /** Inside inTx, signed in: sends and answers the request's id. */
      const sent = async (doc: string, kind = "certificate", student: string | null = s.stuPriA) =>
        one(await client.query<{ id: string }>(SEND, send(doc, kind, student))).id;
      /** Inside inTx, signed in: the requests the person may read, oldest first. */
      const requestsSeen = async () =>
        (await client.query<{ id: string }>("select id from document_issue_requests order by sent_at, id")).rows.map((r) => r.id);
      /** Inside inTx, signed in: the open requests waiting for the person to issue. */
      const waitingFor = async () =>
        (await client.query<{ id: string }>("select id from issue_requests_waiting($1)", [S1])).rows.map((r) => r.id);
      /** On the owner connection inside inTx: how a request stands. */
      const how = async (id: string) =>
        one(
          await client.query<{ outcome: string | null; closed_by: string | null; reply: string | null; issued_document_id: string | null }>(
            "select outcome, closed_by::text as closed_by, reply, issued_document_id::text as issued_document_id from document_issue_requests where id = $1",
            [id],
          ),
        );

      it("whoever may edit sends a document with its kind, child and note; the kind and child keep Issue's rules", async () => {
        await inTx(async (as) => {
          await as(TPRI);
          const doc = await newDoc("Bonafide certificate");
          await client.query("select share_document($1, $2, 'edit')", [doc, TSEC]);
          await client.query("select share_document($1, $2, 'view')", [doc, CNS]);
          // Never a report card; a certificate names a child, a circular none; only this school's child.
          expect(await hintFrom(SEND, send(doc, "report_card"))).toBe("documents_issue_kind");
          expect(await hintFrom(SEND, send(doc, "certificate", null))).toBe("documents_issue_kind");
          expect(await hintFrom(SEND, send(doc, "circular"))).toBe("documents_issue_kind");
          expect(await hintFrom(SEND, send(doc, "nonsense"))).toBe("documents_issue_kind");
          expect(await hintFrom(SEND, send(doc, "certificate", s.stuS2))).toBe("documents_issue_child");
          expect(await hintFrom(SEND, send(doc, "letter", null, "   "))).toBe("documents_title");
          expect(await hintFrom(SEND, send(doc, "letter", null, "x", "n".repeat(1001)))).toBe("documents_issue_note");
          // Not a template; not while a colleague is editing it.
          const template = one(await client.query<{ id: string }>("select create_document($1, 'document', 'Leave letter', $2::jsonb, null, true) as id", [S1, JSON.stringify(BODY)])).id;
          expect(await hintFrom(SEND, send(template, "letter", null))).toBe("documents_kind");
          await as(TSEC);
          await client.query("select lock_document($1)", [doc]);
          await as(TPRI);
          expect(await hintFrom(SEND, send(doc))).toBe("documents_locked");
          await as(TSEC);
          await client.query("select unlock_document($1)", [doc]);
          // A viewer, someone it is not shared with, another school and a parent do not send it.
          await as(CNS);
          expect(await hintFrom(SEND, send(doc))).toBe("documents_no_access");
          for (const uid of [P1, OFF, P2, GPAR]) {
            await as(uid);
            expect(await hintFrom(SEND, send(doc)), uid).toBe("documents_not_found");
          }
          // The owner's own lock ends with the sending.
          await as(TPRI);
          await client.query("select lock_document($1)", [doc]);
          const id = await sent(doc);
          await as(null);
          const row = one(
            await client.query<{ kind: string; student_id: string; title: string; note: string; sent_by: string; locked_by: string | null }>(
              `select r.kind, r.student_id::text as student_id, r.title, r.note, r.sent_by::text as sent_by, d.locked_by::text as locked_by
                 from document_issue_requests r join workspace_documents d on d.id = r.document_id where r.id = $1`,
              [id],
            ),
          );
          expect(row).toEqual({ kind: "certificate", student_id: s.stuPriA, title: "Bonafide certificate", note: "For the bank", sent_by: TPRI, locked_by: null });
          // A document made for a child is sent for that child, never another.
          const FROM = "select create_document_from_layout($1, $2, $3, $4, $5::jsonb) as id";
          await as(ADM);
          const cert = one(
            await client.query<{ id: string }>("select save_layout_draft($1, 'certificate', 'Bonafide', $2::jsonb, 'blank', null, '[]'::jsonb, null) as id", [
              S1,
              JSON.stringify({ type: "layout", content: [] }),
            ]),
          ).id;
          await client.query("select activate_layout($1)", [cert]);
          await as(TPRI);
          const forPriA = one(await client.query<{ id: string }>(FROM, [S1, cert, s.stuPriA, "Bonafide, Pri A", JSON.stringify(BODY)])).id;
          expect(await hintFrom(SEND, send(forPriA, "certificate", s.stuPriB))).toBe("documents_issue_child");
          const second = await sent(forPriA, "certificate", null);
          await as(null);
          expect(one(await client.query<{ s: string }>("select student_id::text as s from document_issue_requests where id = $1", [second])).s).toBe(s.stuPriA);
        });
      });

      it("while it waits nobody changes it, whoever may issue it reads it, and nobody writes the table directly", async () => {
        await inTx(async (as) => {
          await as(TPRI);
          const doc = await newDoc("Bonafide certificate");
          await client.query("select share_document($1, $2, 'edit')", [doc, TSEC]);
          const id = await sent(doc);
          // Waiting: not sent again, not locked, saved or renamed, by the owner or an editor.
          expect(await hintFrom(SEND, send(doc))).toBe("documents_waiting");
          for (const uid of [TPRI, TSEC]) {
            await as(uid);
            expect(await hintFrom("select lock_document($1)", [doc]), uid).toBe("documents_waiting");
            expect(await hintFrom("select save_document($1, 1, $2::jsonb, null)", [doc, JSON.stringify(BODY)]), uid).toBe("documents_waiting");
            expect(await hintFrom("select rename_document($1, 'x')", [doc]), uid).toBe("documents_waiting");
          }
          // Its sender, owner and editors read the request; it waits for none of them.
          for (const uid of [TPRI, TSEC]) {
            await as(uid);
            expect(await requestsSeen(), uid).toEqual([id]);
            expect(await waitingFor(), uid).toEqual([]);
          }
          // The principal and the admin read it, and the document, to issue it.
          for (const uid of [P1, ADM]) {
            await as(uid);
            expect(await requestsSeen(), uid).toEqual([id]);
            expect(await waitingFor(), uid).toEqual([id]);
            expect(await access(doc), uid).toBe("view");
            expect(await docsSeen(), uid).toContain(doc);
          }
          // No one else: the office, a counsellor, another school, a parent.
          for (const uid of [OFF, CNS, P2, GPAR]) {
            await as(uid);
            expect(await requestsSeen(), uid).toEqual([]);
            expect(await waitingFor(), uid).toEqual([]);
            expect(await access(doc), uid).toBeNull();
          }
          await as(P2);
          expect((await client.query("select id from issue_requests_waiting($1)", [S2])).rowCount).toBe(0);
          // Every change goes through the functions.
          await as(TPRI);
          for (const [sql, params] of [
            ["insert into document_issue_requests (school_id, document_id, kind, title) values ($1, $2, 'letter', 'x')", [S1, doc]],
            ["update document_issue_requests set note = 'x' where id = $1", [id]],
            ["delete from document_issue_requests where id = $1", [id]],
          ] as [string, unknown[]][]) {
            expect((await attempt(sql, params))?.code, sql).toBe("42501");
          }
        });
      });

      it("the sender or the owner takes it back, whoever may issue it sends it back with a note, and issuing closes it once the PDF is filed", async () => {
        await inTx(async (as) => {
          const TAKE = "select take_back_issue_request($1)";
          const BACK = "select send_back_issue_request($1, $2)";
          await as(TPRI);
          const doc = await newDoc("Bonafide certificate");
          await client.query("select share_document($1, $2, 'edit')", [doc, TSEC]);
          // Taken back by its sender: an editor who did not send it, a viewer or the principal cannot.
          const first = await sent(doc);
          for (const uid of [TSEC, P1, CNS, P2]) {
            await as(uid);
            expect(await hintFrom(TAKE, [first]), uid).toBe("documents_request_gone");
          }
          await as(TPRI);
          expect(await hintFrom(TAKE, [first])).toBe("no error");
          expect(await hintFrom(TAKE, [first])).toBe("documents_request_gone");
          expect(await hintFrom("select lock_document($1)", [doc])).toBe("no error");
          await client.query("select unlock_document($1)", [doc]);
          // Or by the document's owner, when an editor sent it.
          await as(TSEC);
          const second = await sent(doc, "letter", null);
          await as(TPRI);
          expect(await hintFrom(TAKE, [second])).toBe("no error");
          // Sent back by whoever may issue it, with a note; never by its sender, and never empty.
          const third = await sent(doc);
          expect(await hintFrom(BACK, [third, "Fix it"])).toBe("documents_request_gone");
          for (const uid of [TSEC, OFF, P2]) {
            await as(uid);
            expect(await hintFrom(BACK, [third, "Fix it"]), uid).toBe("documents_request_gone");
          }
          await as(P1);
          expect(await hintFrom(BACK, [third, "   "])).toBe("documents_issue_reply");
          expect(await hintFrom(BACK, [third, "n".repeat(1001)])).toBe("documents_issue_reply");
          expect(await hintFrom(BACK, [third, " Add the date of birth "])).toBe("no error");
          expect(await waitingFor()).toEqual([]);
          // The issuer still reads what they were sent; the owner edits again.
          expect(await access(doc)).toBe("view");
          await as(TPRI);
          expect(await hintFrom("select lock_document($1)", [doc])).toBe("no error");
          await client.query("select unlock_document($1)", [doc]);
          await as(null);
          expect(await how(first)).toEqual({ outcome: "taken_back", closed_by: TPRI, reply: null, issued_document_id: null });
          expect(await how(second)).toEqual({ outcome: "taken_back", closed_by: TPRI, reply: null, issued_document_id: null });
          expect(await how(third)).toEqual({ outcome: "sent_back", closed_by: P1, reply: "Add the date of birth", issued_document_id: null });

          // Issued: the request waits until the PDF is filed, then closes as issued by whoever issued it.
          await prefix();
          await as(TPRI);
          const fourth = await sent(doc);
          await as(ADM);
          const issue = one(
            await client.query<{ id: string }>(START, [S1, "certificate", "Bonafide certificate", s.stuPriA, null, doc, null, sha(randomUUID())]),
          );
          await as(TPRI);
          expect(await hintFrom("select lock_document($1)", [doc])).toBe("documents_waiting");
          await as(null);
          expect((await how(fourth)).outcome).toBeNull();
          await print(issue.id);
          expect(await how(fourth)).toEqual({ outcome: "issued", closed_by: ADM, reply: null, issued_document_id: issue.id });
          await as(TPRI);
          expect(await hintFrom("select lock_document($1)", [doc])).toBe("no error");
          await client.query("select unlock_document($1)", [doc]);

          // Deleting a waiting document takes it back.
          const fifth = await sent(doc);
          await client.query("select delete_document($1)", [doc]);
          await as(null);
          expect(await how(fifth)).toEqual({ outcome: "taken_back", closed_by: TPRI, reply: null, issued_document_id: null });
          // A closed request keeps its shape: an outcome needs its time, a reply only when sent back.
          expect((await attempt("update document_issue_requests set reply = 'x' where id = $1", [fifth]))?.code).toBe("23514");
          expect((await attempt("update document_issue_requests set closed_at = null where id = $1", [fifth]))?.code).toBe("23514");
        });
      });
    });

    describe("a Section's report cards (20261103180000)", () => {
      const WRITE = "select write_report_card_entry($1, $2, $3, $4)";
      const SEND = "select send_report_cards($1, $2, $3::uuid[], $4) as n";
      const BACK = "select send_back_report_card($1, $2)";
      const START_T = "select id, number, issued_on::text as issued_on from start_issue($1, $2, $3, $4, $5, $6, $7, $8, $9)";
      /** Issue, part one, for a report card naming its term. */
      const startT = (term: string | null, o: IssueOpts = {}) => [...startParams(o), term];
      /** On the owner connection inside inTx: two terms of School 1's current session, and one of School 2's. */
      async function cardTerms(): Promise<{ t1: string; t2: string; other: string }> {
        const ensure = (school: string, name: string, from: string, to: string) =>
          client.query(
            `insert into session_terms (school_id, session_id, name, starts_on, ends_on)
             select $1, sch.current_session_id, $2, $3::date, $4::date from schools sch
              where sch.id = $1 and not exists (
                select 1 from session_terms t where t.school_id = $1 and t.session_id = sch.current_session_id
                   and t.starts_on <= $4::date and t.ends_on >= $3::date)`,
            [school, name, from, to],
          );
        await ensure(S1, "Card term A", "2026-04-01", "2026-09-30");
        await ensure(S1, "Card term B", "2026-10-01", "2027-03-31");
        await ensure(S2, "Card term A", "2026-04-01", "2026-09-30");
        const ids = async (school: string) =>
          (
            await client.query<{ id: string }>(
              `select t.id from session_terms t join schools sch on sch.id = t.school_id and sch.current_session_id = t.session_id
                where t.school_id = $1 order by t.starts_on`,
              [school],
            )
          ).rows.map((r) => r.id);
        const [t1, t2] = await ids(S1);
        const [other] = await ids(S2);
        expect([t1, t2, other].every(Boolean)).toBe(true);
        return { t1: t1!, t2: t2!, other: other! };
      }
      /** Inside inTx, signed in: the places typed on cards that the person may read, as field=body. */
      const entriesSeen = async () =>
        (await client.query<{ e: string }>("select field || '=' || body as e from report_card_entries order by field")).rows.map((r) => r.e);
      /** Inside inTx, signed in: the cards on their way that the person may read. */
      const requestsSeen = async () =>
        (await client.query<{ id: string }>("select id from report_card_requests order by sent_at, id")).rows.map((r) => r.id);
      /** On the owner connection inside inTx: how a child's card for a term stands. */
      const how = async (student: string, term: string) =>
        (
          await client.query<{ id: string; status: string; note: string | null; reply: string | null; replied_by: string | null; issued_document_id: string | null }>(
            `select id, status, note, reply, replied_by::text as replied_by, issued_document_id::text as issued_document_id
               from report_card_requests where student_id = $1 and term_id = $2`,
            [student, term],
          )
        ).rows[0] ?? null;

      it("the Class teacher, whoever may issue and the admin type the child's words, the parent's feedback and the result on a card; nobody else", async () => {
        await inTx(async (as) => {
          const { t1, other } = await cardTerms();
          // Not yet a Class teacher: teaching the Section's English is not enough.
          await as(TPRI);
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "I like reading."])).toBe("report_card_not_yours");
          await as(null);
          await makeClassTeacher(TPRI, s.secPriA);
          await as(TPRI);
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "I like reading."])).toBe("no error");
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.parent", "  Thank you.  "])).toBe("no error");
          // Only the three places Rahat keeps no record of, up to 2,000 characters, for a term of this school's current session.
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.class_teacher", "x"])).toBe("report_card_field");
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "nonsense", "x"])).toBe("report_card_field");
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "x".repeat(2001)])).toBe("report_card_body");
          expect(await hintFrom(WRITE, [s.stuPriA, other, "words.child", "x"])).toBe("report_card_term");
          expect(await hintFrom(WRITE, [s.stuPriA, randomUUID(), "words.child", "x"])).toBe("report_card_term");
          // Only the children of her own Section, of her own school.
          expect(await hintFrom(WRITE, [s.stuPriB, t1, "words.child", "x"])).toBe("report_card_not_yours");
          expect(await hintFrom(WRITE, [s.stuS2, t1, "words.child", "x"])).toBe("report_card_not_yours");
          // Typing again replaces; an empty place clears it.
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "I like stories."])).toBe("no error");
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.parent", "   "])).toBe("no error");
          // Whoever may issue for the child, and the admin, type too.
          await as(P1);
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.result", "Promoted to Class IV"])).toBe("no error");
          await as(ADM);
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.result", "Promoted to Class IV."])).toBe("no error");
          // Nobody else: another teacher, the counsellor, the office, another school, a parent.
          for (const uid of [TSEC, CNS, OFF, P2, GPAR]) {
            await as(uid);
            expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "x"]), uid).toBe("report_card_not_yours");
          }
          // Read by those who prepare the card, and by nobody else.
          for (const uid of [TPRI, P1, ADM]) {
            await as(uid);
            expect(await entriesSeen(), uid).toEqual(["words.child=I like stories.", "words.result=Promoted to Class IV."]);
          }
          for (const uid of [TSEC, CNS, OFF, P2, GPAR]) {
            await as(uid);
            expect(await entriesSeen(), uid).toEqual([]);
          }
          await as(null);
          const rows = (
            await client.query<{ field: string; written_by: string }>(
              "select field, written_by::text as written_by from report_card_entries where student_id = $1 and term_id = $2 order by field",
              [s.stuPriA, t1],
            )
          ).rows;
          expect(rows).toEqual([
            { field: "words.child", written_by: TPRI },
            { field: "words.result", written_by: ADM },
          ]);
          // Every change goes through the function.
          await as(TPRI);
          for (const [sql, params] of [
            ["insert into report_card_entries (school_id, student_id, term_id, field, body) values ($1, $2, $3, 'words.parent', 'x')", [S1, s.stuPriA, t1]],
            ["update report_card_entries set body = 'x' where student_id = $1", [s.stuPriA]],
            ["delete from report_card_entries where student_id = $1", [s.stuPriA]],
          ] as [string, unknown[]][]) {
            expect((await attempt(sql, params))?.code, sql).toBe("42501");
          }
          // The table keeps its shape even for its owner.
          await as(null);
          expect((await attempt("update report_card_entries set body = ' x' where student_id = $1", [s.stuPriA]))?.code).toBe("23514");
          expect((await attempt("update report_card_entries set field = 'words.class_teacher' where student_id = $1", [s.stuPriA]))?.code).toBe("23514");
        });
      });

      it("the Class teacher sends her Section's cards; a waiting card is not typed on, and whoever may issue it sends it back with a note", async () => {
        await inTx(async (as) => {
          const { t1, other } = await cardTerms();
          // Only the Class teacher of the Section sends its cards: not a subject teacher, the principal or the admin.
          for (const uid of [TPRI, P1, ADM, P2]) {
            await as(uid);
            expect(await hintFrom(SEND, [s.secPriA, t1, [s.stuPriA], null]), uid).toBe("documents_not_class_teacher");
          }
          await as(null);
          await makeClassTeacher(TPRI, s.secPriA);
          await as(TPRI);
          expect(await hintFrom(SEND, [s.secPriB, t1, [s.stuPriB], null])).toBe("documents_not_class_teacher");
          // Each card is of a child placed in the Section today; a term of the current session; a note up to 1,000 characters.
          expect(await hintFrom(SEND, [s.secPriA, t1, [s.stuPriA, s.stuPriB], null])).toBe("report_card_not_in_section");
          expect(await hintFrom(SEND, [s.secPriA, t1, [], null])).toBe("report_card_not_in_section");
          expect(await hintFrom(SEND, [s.secPriA, other, [s.stuPriA], null])).toBe("report_card_term");
          expect(await hintFrom(SEND, [s.secPriA, t1, [s.stuPriA], "n".repeat(1001)])).toBe("report_card_note");
          // Sent once, however often named; a waiting card is not sent again.
          expect(one(await client.query<{ n: number }>(SEND, [s.secPriA, t1, [s.stuPriA, s.stuPriA], " All checked "])).n).toBe(1);
          expect(one(await client.query<{ n: number }>(SEND, [s.secPriA, t1, [s.stuPriA], null])).n).toBe(0);
          await as(null);
          const waiting = (await how(s.stuPriA, t1))!;
          expect(waiting).toMatchObject({ status: "waiting", note: "All checked", reply: null, issued_document_id: null });
          // While it waits, nobody types on it, so whoever issues it reads what was sent.
          for (const uid of [TPRI, P1, ADM]) {
            await as(uid);
            expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "x"]), uid).toBe("report_card_waiting");
          }
          // Its sender, whoever may issue it and the admin read it; nobody else.
          for (const uid of [TPRI, P1, ADM]) {
            await as(uid);
            expect(await requestsSeen(), uid).toEqual([waiting.id]);
          }
          for (const uid of [TSEC, CNS, OFF, P2, GPAR]) {
            await as(uid);
            expect(await requestsSeen(), uid).toEqual([]);
          }
          // Sent back by whoever may issue it, with a note; never by the Class teacher, another school or the office.
          for (const uid of [TPRI, TSEC, OFF, P2]) {
            await as(uid);
            expect(await hintFrom(BACK, [waiting.id, "Fix it"]), uid).toBe("report_card_gone");
          }
          await as(P1);
          expect(await hintFrom(BACK, [waiting.id, "   "])).toBe("report_card_reply");
          expect(await hintFrom(BACK, [waiting.id, "n".repeat(1001)])).toBe("report_card_reply");
          expect(await hintFrom(BACK, [waiting.id, " Add the child's words "])).toBe("no error");
          expect(await hintFrom(BACK, [waiting.id, "Again"])).toBe("report_card_gone");
          await as(null);
          expect(await how(s.stuPriA, t1)).toMatchObject({ status: "sent_back", reply: "Add the child's words", replied_by: P1 });
          // Sent back, it is typed on again and sent again, the note cleared.
          await as(TPRI);
          expect(await hintFrom(WRITE, [s.stuPriA, t1, "words.child", "I like stories."])).toBe("no error");
          expect(one(await client.query<{ n: number }>(SEND, [s.secPriA, t1, [s.stuPriA], null])).n).toBe(1);
          await as(null);
          expect(await how(s.stuPriA, t1)).toMatchObject({ id: waiting.id, status: "waiting", note: null, reply: null, replied_by: null });
          const events = (
            await client.query<{ action: string }>(
              "select action from events where school_id = $1 and action in ('report_cards.sent', 'report_card.sent_back') order by created_at, action",
              [S1],
            )
          ).rows.map((r) => r.action);
          expect(events.filter((a) => a === "report_cards.sent")).toHaveLength(2);
          expect(events.filter((a) => a === "report_card.sent_back")).toHaveLength(1);
          // Every change goes through the functions, and the table keeps its shape.
          await as(TPRI);
          for (const [sql, params] of [
            ["insert into report_card_requests (school_id, student_id, term_id, section_id, status) values ($1, $2, $3, $4, 'waiting')", [S1, s.stuPriB, t1, s.secPriB]],
            ["update report_card_requests set status = 'sent_back' where id = $1", [waiting.id]],
            ["delete from report_card_requests where id = $1", [waiting.id]],
          ] as [string, unknown[]][]) {
            expect((await attempt(sql, params))?.code, sql).toBe("42501");
          }
          await as(null);
          expect((await attempt("update report_card_requests set status = 'sent_back' where id = $1", [waiting.id]))?.code).toBe("23514");
          expect((await attempt("update report_card_requests set status = 'issued' where id = $1", [waiting.id]))?.code).toBe("23514");
        });
      });

      it("a report card names its term; while one stands for the child and term a new one replaces it, and printing it marks the child's card issued", async () => {
        await inTx(async (as) => {
          const { t1, t2, other } = await cardTerms();
          await prefix();
          await makeClassTeacher(TPRI, s.secPriA);
          await as(TPRI);
          await client.query(SEND, [s.secPriA, t1, [s.stuPriA], null]);
          // Only a report card names a term, and only one of this school's current session.
          await as(P1);
          expect(await hintFrom(START_T, startT(t1, { kind: "certificate" }))).toBe("report_card_term");
          expect(await hintFrom(START_T, startT(other))).toBe("report_card_term");
          // The Class teacher does not issue.
          await as(TPRI);
          expect(await hintFrom(START_T, startT(t1))).toBe("documents_not_issuer");
          await as(P1);
          const first = one(await client.query<{ id: string }>(START_T, startT(t1)));
          // Until it is printed it does not stand, and the child's card still waits.
          const unprinted = one(await client.query<{ id: string }>(START_T, startT(t1)));
          await as(null);
          expect((await how(s.stuPriA, t1))?.status).toBe("waiting");
          await print(first.id);
          expect(await how(s.stuPriA, t1)).toMatchObject({ status: "issued", issued_document_id: first.id });
          expect(one(await client.query<{ t: string }>("select term_id::text as t from issued_documents where id = $1", [first.id])).t).toBe(t1);
          // Printed, it stands: the next card for the child and term replaces it; another term does not.
          await as(P1);
          expect(await hintFrom(START_T, startT(t1))).toBe("documents_card_standing");
          expect(await hintFrom(START_T, startT(t2))).toBe("no error");
          const replacement = one(await client.query<{ id: string }>(START_T, startT(t1, { replaces: first.id })));
          await as(null);
          await print(replacement.id);
          expect(await how(s.stuPriA, t1)).toMatchObject({ status: "issued", issued_document_id: replacement.id });
          // The replacement stands in its turn.
          await as(P1);
          expect(await hintFrom(START_T, startT(t1))).toBe("documents_card_standing");
          expect(await hintFrom(START_T, startT(t1, { replaces: replacement.id }))).toBe("no error");
          // An issued card is not sent again; the eight-argument call issues as before, with no term.
          await as(TPRI);
          expect(one(await client.query<{ n: number }>(SEND, [s.secPriA, t1, [s.stuPriA], null])).n).toBe(0);
          await as(ADM);
          const plain = await start();
          await as(null);
          expect(one(await client.query<{ t: string | null }>("select term_id::text as t from issued_documents where id = $1", [plain.id])).t).toBeNull();
          // The term is frozen with the rest of the issue.
          expect((await attempt("update issued_documents set term_id = $2 where id = $1", [first.id, t2]))?.hint).toBe("documents_issue");
          expect((await attempt("update issued_documents set term_id = $2 where id = $1", [unprinted.id, t2]))?.hint).toBe("documents_issue");
        });
      });

      describe("shown to the families with the remarks (20261103200000)", () => {
        const SHARE = "select shared_remarks, shown_cards from share_with_families($1, $2)";
        const TO_SHOW = "select term_id::text as term_id, term_name, cards from report_cards_to_show($1)";
        /** Inside inTx, signed in: what the person's tap would show, term by term. */
        const toShow = async (section: string) =>
          (await client.query<{ term_id: string; term_name: string; cards: number }>(TO_SHOW, [section])).rows.map((r) => [r.term_id, r.cards]);
        type As = (uid: string | null) => Promise<void>;
        /** Inside inTx: the child's documents a parent's family sees. */
        const parentSees = async (as: As, uid: string, student: string) => {
          await as(uid);
          return (
            await client.query<{ number: string; storage_path: string; replaces: string | null; replaced_by: string | null; term: string | null }>(
              "select number, storage_path, replaces, replaced_by, term from parent_child_documents($1)",
              [student],
            )
          ).rows;
        };
        /** On the owner connection inside inTx: whether the families see an issue. */
        const shown = async (issue: string) =>
          one(await client.query<{ v: boolean }>("select family_visible_from is not null as v from issued_documents where id = $1", [issue])).v;

        it("the Class teacher's tap shares the remarks and shows the term's printed cards, each child's newest, to the confirmed family only", async () => {
          await inTx(async (as) => {
            const { t1, t2, other } = await cardTerms();
            await prefix();
            await makeClassTeacher(TPRI, s.secPriA);
            const termName = one(await client.query<{ name: string }>("select name from session_terms where id = $1", [t1])).name;
            // 3-A's card for stuPriA, issued and then issued again (the first is replaced before the families see it);
            // 3-B's for stuPriB; a Term B card for stuPriA left unprinted.
            await as(P1);
            const first = one(await client.query<{ id: string; number: string }>(START_T, startT(t1)));
            const priB = one(await client.query<{ id: string; number: string }>(START_T, startT(t1, { student: s.stuPriB })));
            const later = one(await client.query<{ id: string; number: string }>(START_T, startT(t2)));
            await as(null);
            await print(first.id);
            await print(priB.id);
            await as(P1);
            const second = one(await client.query<{ id: string; number: string }>(START_T, startT(t1, { replaces: first.id })));
            await as(null);
            await print(second.id);
            const openRemarks = one(
              await client.query<{ n: number }>(
                `select count(*)::int as n from remarks r where r.school_id = $1 and r.shared_at is null
                   and r.student_id in (select e.student_id from enrollments e where e.section_id = $2
                     and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
                     and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date))`,
                [S1, s.secPriA],
              ),
            ).n;

            // Nothing reaches the family before the tap, and printing alone shows nothing.
            expect(await parentSees(as, GPAR, s.stuPriA)).toEqual([]);
            // Her screen counts one card for the term: the newest; anyone else's counts nothing.
            await as(TPRI);
            expect(await toShow(s.secPriA)).toEqual([[t1, 1]]);
            for (const uid of [TSEC, P1, ADM, P2, GPAR]) {
              await as(uid);
              expect(await toShow(s.secPriA), uid).toEqual([]);
            }
            // Only the Section's Class teacher taps, and only for a term of the current session.
            for (const uid of [TSEC, P1, ADM, P2, GPAR]) {
              await as(uid);
              expect(await hintFrom(SHARE, [s.secPriA, t1]), uid).toBe("remark_not_class_teacher");
            }
            await as(TPRI);
            expect(await hintFrom(SHARE, [s.secPriB, t1])).toBe("remark_not_class_teacher");
            expect(await hintFrom(SHARE, [s.secPriA, other])).toBe("report_card_term");
            expect(await hintFrom(SHARE, [s.secPriA, randomUUID()])).toBe("report_card_term");

            // The tap: the remarks and the term's card, both at once.
            await as(TPRI);
            expect(one(await client.query(SHARE, [s.secPriA, t1]))).toEqual({ shared_remarks: openRemarks, shown_cards: 1 });
            expect(await parentSees(as, GPAR, s.stuPriA)).toEqual([
              { number: second.number, storage_path: expect.stringMatching(new RegExp(`^${S1}/issued/`)), replaces: null, replaced_by: null, term: termName },
            ]);
            await as(null);
            expect(await shown(first.id)).toBe(false);
            expect(await shown(priB.id)).toBe(false);
            expect(await shown(later.id)).toBe(false);
            // Another Section's child, an unconfirmed link and another child's family see nothing.
            expect(await parentSees(as, GPAR2, s.stuPriB)).toEqual([]);
            expect(await parentSees(as, GPAR3, s.stuSec)).toEqual([]);
            expect(await parentSees(as, GPAR2, s.stuPriA)).toEqual([]);
            // One ledger line naming the term, and the release recorded once.
            await as(null);
            const ledger = await client.query<{ payload: { count: number; term: string } }>(
              "select payload from events where action = 'report_cards.released' and entity_id = $1",
              [s.secPriA],
            );
            expect(ledger.rows.map((r) => r.payload)).toEqual([{ count: 1, term: t1 }]);
            await as(TPRI);
            expect(one(await client.query(SHARE, [s.secPriA, t1]))).toEqual({ shared_remarks: 0, shown_cards: 0 });
            expect(await toShow(s.secPriA)).toEqual([]);
            await as(null);
            expect((await client.query("select id from events where action = 'report_cards.released' and entity_id = $1", [s.secPriA])).rowCount).toBe(1);
            // Shown once, for good.
            expect((await attempt("update issued_documents set family_visible_from = null where id = $1", [second.id]))?.hint).toBe("documents_issue");
          });
        });

        it("a card printed later for a released term shows at once, so does one replacing a card the family saw; another term waits for its own tap", async () => {
          await inTx(async (as) => {
            const { t1, t2 } = await cardTerms();
            await prefix();
            await makeClassTeacher(TPRI, s.secPriA);
            await as(P1);
            const first = one(await client.query<{ id: string; number: string }>(START_T, startT(t1)));
            await as(null);
            await print(first.id);
            await as(TPRI);
            expect(one(await client.query(SHARE, [s.secPriA, t1])).shown_cards).toBe(1);
            // Issued again after the tap: the family has it at once, beside the one it replaces.
            await as(P1);
            const again = one(await client.query<{ id: string; number: string }>(START_T, startT(t1, { replaces: first.id })));
            await as(null);
            expect(await shown(again.id)).toBe(false);
            await print(again.id);
            expect(await shown(again.id)).toBe(true);
            expect((await parentSees(as, GPAR, s.stuPriA)).map((d) => [d.number, d.replaces, d.replaced_by])).toEqual([
              [again.number, first.number, null],
              [first.number, null, again.number],
            ]);
            // With no release for the Section (as if the child had moved), a card replacing one the family saw still shows.
            await as(null);
            await client.query("delete from report_card_releases where section_id = $1", [s.secPriA]);
            await as(P1);
            const third = one(await client.query<{ id: string }>(START_T, startT(t1, { replaces: again.id })));
            await as(null);
            await print(third.id);
            expect(await shown(third.id)).toBe(true);
            // Another term's card waits for its own tap, which can go without remarks; with no term, no card goes.
            await as(P1);
            const termB = one(await client.query<{ id: string }>(START_T, startT(t2)));
            await as(null);
            await print(termB.id);
            expect(await shown(termB.id)).toBe(false);
            await as(TPRI);
            expect(await toShow(s.secPriA)).toEqual([[t2, 1]]);
            expect(one(await client.query(SHARE, [s.secPriA, null]))).toEqual({ shared_remarks: 0, shown_cards: 0 });
            await as(null);
            expect(await shown(termB.id)).toBe(false);
            await as(TPRI);
            expect(one(await client.query(SHARE, [s.secPriA, t2]))).toEqual({ shared_remarks: 0, shown_cards: 1 });
            await as(null);
            expect(await shown(termB.id)).toBe(true);
          });
        });

        it("the school's staff read which Sections' cards were shown; nobody writes it directly", async () => {
          await inTx(async (as) => {
            const { t1 } = await cardTerms();
            await prefix();
            await makeClassTeacher(TPRI, s.secPriA);
            await as(P1);
            const card = one(await client.query<{ id: string }>(START_T, startT(t1)));
            await as(null);
            await print(card.id);
            await as(TPRI);
            await client.query(SHARE, [s.secPriA, t1]);
            for (const [uid, n] of [[TPRI, 1], [TSEC, 1], [P1, 1], [ADM, 1], [P2, 0], [GPAR, 0]] as const) {
              await as(uid);
              expect((await client.query("select section_id, term_id from report_card_releases")).rowCount, uid).toBe(n);
            }
            for (const uid of [TPRI, P1, ADM]) {
              await as(uid);
              for (const [sql, params] of [
                ["insert into report_card_releases (school_id, section_id, term_id) values ($1, $2, $3)", [S1, s.secPriB, t1]],
                ["update report_card_releases set released_at = now() where section_id = $1", [s.secPriA]],
                ["delete from report_card_releases where section_id = $1", [s.secPriA]],
              ] as const) {
                expect((await attempt(sql, [...params]))?.code, `${uid} ${sql}`).toBe("42501");
              }
            }
          });
        });
      });
    });

    it("the functions are signed-in only, the server's (the verification read among them) are the service role's, and the helpers are no one's", async () => {
      const can = async (role: string, fn: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).ok;
      const signedIn = [
        "document_access(uuid)",
        "issued_document_readable(uuid)",
        "file_readable(uuid)",
        "parent_child_documents(uuid)",
        "record_upload(uuid,uuid,text,text)",
        "create_document(uuid,text,text,jsonb,uuid,boolean)",
        "lock_document(uuid,boolean)",
        "unlock_document(uuid)",
        "save_document(uuid,integer,jsonb,text)",
        "rename_document(uuid,text)",
        "share_document(uuid,uuid,text)",
        "unshare_document(uuid,uuid)",
        "comment_on_document(uuid,text,jsonb,uuid)",
        "resolve_comment(uuid)",
        "delete_document(uuid)",
        "restore_document(uuid)",
        "hand_over_documents(uuid,uuid,uuid)",
        "set_document_settings(uuid,text,text,uuid,jsonb)",
        "save_layout_draft(uuid,text,text,jsonb,text,uuid,jsonb,uuid)",
        "change_layout_draft(uuid,jsonb,jsonb)",
        "activate_layout(uuid)",
        "documents_may_issue(uuid,uuid)",
        "start_issue(uuid,text,text,uuid,uuid,uuid,uuid,text,uuid)",
        "send_for_issue(uuid,text,text,text)",
        "close_issue_request(uuid)",
        "create_document_from_layout(uuid,uuid,uuid,text,jsonb)",
        "release_issued_document(uuid)",
        "send_document_to_be_issued(uuid,text,uuid,text,text)",
        "take_back_issue_request(uuid)",
        "send_back_issue_request(uuid,text)",
        "issue_requests_waiting(uuid)",
        "report_cards_may_prepare(uuid,uuid)",
        "write_report_card_entry(uuid,uuid,text,text)",
        "send_report_cards(uuid,uuid,uuid[],text)",
        "send_back_report_card(uuid,text)",
        "share_with_families(uuid,uuid)",
        "report_cards_to_show(uuid)",
      ];
      const serverOnly = [
        "record_server_file(uuid,uuid,text,text,bigint,text,text,uuid)",
        "documents_purge_deleted(integer)",
        "finish_issue(uuid,uuid)",
        "verify_document(text)",
        "documents_claim_unused_uploads(integer)",
        "documents_uploads_erased(uuid[])",
      ];
      const noOnes = [
        "documents_staff_check(uuid)",
        "documents_kind_code(text)",
        "documents_for_change(uuid,text)",
        "documents_fingerprint(jsonb)",
        "save_document_version_unchecked(uuid,uuid,jsonb,text,uuid)",
        "documents_layout_body_ok(jsonb,jsonb)",
        "documents_file_in_use(uuid)",
        "issued_documents_guard()",
        "report_card_term_ok(uuid,uuid)",
      ];
      for (const fn of signedIn) {
        expect(await can("authenticated", fn), fn).toBe(true);
        expect(await can("anon", fn), fn).toBe(false);
      }
      for (const fn of serverOnly) {
        expect(await can("service_role", fn), fn).toBe(true);
        expect(await can("authenticated", fn), fn).toBe(false);
        expect(await can("anon", fn), fn).toBe(false);
      }
      for (const fn of noOnes) {
        for (const role of ["authenticated", "service_role", "anon"]) expect(await can(role, fn), `${role} ${fn}`).toBe(false);
      }
      const bucket = one(
        await client.query<{ public: boolean; file_size_limit: string }>(
          "select public, file_size_limit::text from storage.buckets where id = 'workspace-files'",
        ),
      );
      expect(bucket).toEqual({ public: false, file_size_limit: "26214400" });
    });
  });

  describe("Rahat's records (20261104120000)", () => {
    const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
    const ids = async (sql: string, params: unknown[] = []) =>
      (await client.query<{ id: string }>(sql, params)).rows.map((r) => r.id).sort();
    /** Inside inTx: run as Rahat's server (the service role), then back to the owner connection. */
    const asRahat = async <T>(fn: () => Promise<T>): Promise<T> => {
      await client.query("reset role");
      await client.query("set local role service_role");
      try {
        return await fn();
      } finally {
        await client.query("reset role");
      }
    };
    type Chat = { chat: string; run: string; asked: string; answer: string };
    /** Inside inTx: one chat as Rahat's server writes it, with the person's question, the run and Rahat's answer. */
    const chatFor = (uid: string, o: { school?: string; side?: string } = {}): Promise<Chat> =>
      asRahat(async () => {
        const school = o.school ?? S1;
        const side = o.side ?? "staff";
        const chat = await insId(
          `insert into rahat_chats (school_id, user_id, side, title, model, started_place)
           values ($1, $2, $3, 'Who was absent in 3-A today?', 'claude-haiku-5-5', '/dev-school/home') returning id`,
          [school, uid, side],
        );
        const run = await insId(
          `insert into rahat_runs (school_id, user_id, side, chat_id, started_by, routed_by, kind, provider, model, effort, request_key)
           values ($1, $2, $3, $4, 'asked', 'router', 'fact', 'anthropic', 'claude-haiku-5-5', 'low', gen_random_uuid()) returning id`,
          [school, uid, side, chat],
        );
        const asked = await insId(
          `insert into rahat_messages (school_id, chat_id, n, author, body, run_id)
           values ($1, $2, 1, 'person', 'Who was absent in 3-A today?', $3) returning id`,
          [school, chat, run],
        );
        const answer = await insId(
          `insert into rahat_messages (school_id, chat_id, n, author, body, run_id, parts)
           values ($1, $2, 2, 'rahat', 'Aarav and Riya.', $3, '[{"type": "link", "href": "/dev-school/attendance"}]') returning id`,
          [school, chat, run],
        );
        return { chat, run, asked, answer };
      });
    /** Inside inTx, as Rahat's server: a waiting card for the person, from a run and in a chat. */
    const cardFor = (uid: string, c: Chat, o: { school?: string; side?: string } = {}) =>
      asRahat(() =>
        insId(
          `insert into rahat_cards (school_id, user_id, side, run_id, chat_id, tool, title, proposal)
           values ($1, $2, $3, $4, $5, 'attendance.mark', 'Mark 2 absent in 3-A', '{"absent": ["Aarav", "Riya"]}') returning id`,
          [o.school ?? S1, uid, o.side ?? "staff", c.run, c.chat],
        ),
      );
    /** Inside inTx, as Rahat's server: a step of a run; a change unless said otherwise. */
    const stepFor = (run: string, n: number, o: { does?: string; card?: string | null; school?: string } = {}) =>
      asRahat(() =>
        (o.does ?? "change") === "change"
          ? insId(
              `insert into rahat_steps (school_id, run_id, n, tool, does, input, summary, card_id, before_state, after_state, undo_with)
               values ($1, $2, $3, 'attendance.mark', 'change', '{"absent": ["Aarav"]}', 'Marked Aarav absent in 3-A', $4,
                       '{"status": "present"}', '{"status": "absent"}', '{"tool": "attendance.mark", "input": {"present": ["Aarav"]}}')
               returning id`,
              [o.school ?? S1, run, n, o.card ?? null],
            )
          : insId(
              `insert into rahat_steps (school_id, run_id, n, tool, does, input, result)
               values ($1, $2, $3, 'attendance.read', $4, '{"section": "3-A"}', '2 absent') returning id`,
              [o.school ?? S1, run, n, o.does],
            ),
      );
    /** Inside inTx, as Rahat's server: a skill and its first version. */
    const skillFor = (o: { scope?: string; owner?: string | null; side?: string; status?: string; proposedBy?: string | null; name?: string } = {}) =>
      asRahat(async () => {
        const scope = o.scope ?? "personal";
        const skill = await insId(
          `insert into rahat_skills (school_id, scope, owner_user_id, side, proposed_by, name, origin, status)
           values ($1, $2, $3, $4, $5, $6, 'asked', $7) returning id`,
          [
            S1,
            scope,
            scope === "personal" ? (o.owner ?? TPRI) : null,
            o.side ?? "staff",
            o.proposedBy ?? null,
            o.name ?? "Friday absences",
            o.status ?? (scope === "personal" ? "active" : "waiting"),
          ],
        );
        await client.query(
          "insert into rahat_skill_versions (school_id, skill_id, n, steps, written_by) values ($1, $2, 1, 'Read the week''s register for 3-A.', $3)",
          [S1, skill, o.owner ?? o.proposedBy ?? null],
        );
        return skill;
      });
    /** Inside inTx, as Rahat's server: a scheduled task for the person. */
    const taskFor = (uid: string, o: { side?: string } = {}) =>
      asRahat(() =>
        insId(
          `insert into rahat_scheduled_tasks (school_id, user_id, side, title, words, weekdays, at_time, next_run_at)
           values ($1, $2, $3, 'Friday absences', 'Tell me who was absent this week in 3-A.', '{5}', '15:00', now() + interval '1 day')
           returning id`,
          [S1, uid, o.side ?? "staff"],
        ),
      );
    const TABLES = [
      "rahat_chats",
      "rahat_messages",
      "rahat_runs",
      "rahat_steps",
      "rahat_cards",
      "rahat_scheduled_tasks",
      "rahat_skills",
      "rahat_skill_versions",
    ] as const;

    it("a person reads only their own records, on their own side, while they belong to the school; nobody else does, the principal and the admin included", async () => {
      await inTx(async (as) => {
        const t = await chatFor(TPRI);
        const tCard = await cardFor(TPRI, t);
        const tStep = await stepFor(t.run, 1, { card: tCard });
        const tRead = await stepFor(t.run, 2, { does: "read" });
        const tTask = await taskFor(TPRI);
        const tSkill = await skillFor();
        const g = await chatFor(GPAR, { side: "parent" });
        const gCard = await cardFor(GPAR, g, { side: "parent" });
        const p2 = await chatFor(P2, { school: S2 });

        await as(TPRI);
        expect(await ids("select id from rahat_chats")).toEqual([t.chat]);
        expect(await ids("select id from rahat_messages")).toEqual([t.asked, t.answer].sort());
        expect(await ids("select id from rahat_runs")).toEqual([t.run]);
        expect(await ids("select id from rahat_steps")).toEqual([tStep, tRead].sort());
        expect(await ids("select id from rahat_cards")).toEqual([tCard]);
        expect(await ids("select id from rahat_scheduled_tasks")).toEqual([tTask]);
        expect(await ids("select id from rahat_skills")).toEqual([tSkill]);
        expect((await client.query("select steps from rahat_skill_versions")).rows).toHaveLength(1);

        await as(GPAR);
        expect(await ids("select id from rahat_chats")).toEqual([g.chat]);
        expect(await ids("select id from rahat_messages")).toEqual([g.asked, g.answer].sort());
        expect(await ids("select id from rahat_cards")).toEqual([gCard]);
        expect(await ids("select id from rahat_runs")).toEqual([g.run]);

        await as(P2);
        expect(await ids("select id from rahat_chats")).toEqual([p2.chat]);

        for (const uid of [P1, ADM, OFF, CNS, TSEC, GPAR2, GPAR3]) {
          await as(uid);
          for (const table of TABLES) {
            expect((await client.query(`select 1 from ${table}`)).rows, `${uid} ${table}`).toEqual([]);
          }
        }

        // A parent side open only to a confirmed parent: GPAR's chats are not read on the staff side.
        await as(null);
        await asRahat(() =>
          client.query(
            "insert into rahat_chats (school_id, user_id, side, title) values ($1, $2, 'staff', 'Not a member of staff')",
            [S1, GPAR],
          ),
        );
        await as(GPAR);
        expect(await ids("select id from rahat_chats")).toEqual([g.chat]);

        // The teacher's last day was yesterday: she reads nothing of hers.
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await as(TPRI);
        for (const table of TABLES) {
          expect((await client.query(`select 1 from ${table}`)).rows, table).toEqual([]);
        }
        // Her last day is today: still hers.
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await as(TPRI);
        expect(await ids("select id from rahat_chats")).toEqual([t.chat]);
      });
    });

    it("only Rahat's server writes the records; a signed-in person changes nothing directly, and only removes a chat of their own", async () => {
      await inTx(async (as) => {
        const t = await chatFor(TPRI);
        const card = await cardFor(TPRI, t);
        const step = await stepFor(t.run, 1, { card });
        const task = await taskFor(TPRI);
        const skill = await skillFor();
        await as(TPRI);
        const writes = [
          ["insert into rahat_chats (school_id, user_id, side, title) values ($1, $2, 'staff', 'Mine')", [S1, TPRI]],
          ["update rahat_chats set title = 'Renamed' where id = $1", [t.chat]],
          ["insert into rahat_messages (school_id, chat_id, n, author, body) values ($1, $2, 3, 'rahat', 'Forged')", [S1, t.chat]],
          ["update rahat_messages set body = 'Changed' where id = $1", [t.answer]],
          ["delete from rahat_messages where id = $1", [t.answer]],
          [
            "insert into rahat_runs (school_id, user_id, side, started_by, routed_by, request_key) values ($1, $2, 'staff', 'asked', 'fixed', gen_random_uuid())",
            [S1, TPRI],
          ],
          ["update rahat_runs set cost_usd = 0 where id = $1", [t.run]],
          ["delete from rahat_runs where id = $1", [t.run]],
          ["update rahat_steps set undo_at = now(), undo_outcome = 'undone' where id = $1", [step]],
          ["delete from rahat_steps where id = $1", [step]],
          ["update rahat_cards set status = 'approved' where id = $1", [card]],
          ["delete from rahat_cards where id = $1", [card]],
          ["update rahat_scheduled_tasks set stopped_at = now() where id = $1", [task]],
          ["delete from rahat_scheduled_tasks where id = $1", [task]],
          ["update rahat_skills set status = 'stopped' where id = $1", [skill]],
          ["insert into rahat_skill_versions (school_id, skill_id, n, steps) values ($1, $2, 2, 'Forged')", [S1, skill]],
          ["update rahat_skill_versions set steps = 'Changed' where skill_id = $1", [skill]],
        ] as const;
        for (const [sql, params] of writes) {
          expect((await attempt(sql, [...params]))?.message, sql).toMatch(/permission denied/i);
        }

        // A colleague's chat: nothing to remove.
        await as(TSEC);
        expect((await client.query("delete from rahat_chats where id = $1", [t.chat])).rowCount).toBe(0);

        // Her own: its messages go with it; the run keeps its numbers and the card stays.
        await as(TPRI);
        expect((await client.query("delete from rahat_chats where id = $1", [t.chat])).rowCount).toBe(1);
        await as(null);
        expect((await client.query("select 1 from rahat_messages where chat_id = $1", [t.chat])).rowCount).toBe(0);
        expect(one(await client.query("select chat_id, model from rahat_runs where id = $1", [t.run]))).toEqual({
          chat_id: null,
          model: "claude-haiku-5-5",
        });
        expect(one(await client.query("select chat_id, status from rahat_cards where id = $1", [card]))).toEqual({
          chat_id: null,
          status: "waiting",
        });
      });
    });

    it("the records keep their shape: one model per chat and run, words within limits, the step ceiling, dates in order", async () => {
      await inTx(async (as) => {
        const t = await chatFor(TPRI);
        await as(null);
        const bad = [
          ["insert into rahat_chats (school_id, user_id, side, title) values ($1, $2, 'teacher', 'x')", [S1, TPRI]],
          ["insert into rahat_chats (school_id, user_id, side, title) values ($1, $2, 'staff', ' padded ')", [S1, TPRI]],
          ["insert into rahat_chats (school_id, user_id, side, title, model) values ($1, $2, 'staff', 'x', 'Claude Sonnet')", [S1, TPRI]],
          [
            "insert into rahat_runs (school_id, user_id, side, started_by, routed_by, model, request_key) values ($1, $2, 'staff', 'asked', 'fixed', 'claude-sonnet-5-5', gen_random_uuid())",
            [S1, TPRI],
          ],
          [
            "insert into rahat_runs (school_id, user_id, side, started_by, routed_by, step_count, request_key) values ($1, $2, 'staff', 'asked', 'fixed', 51, gen_random_uuid())",
            [S1, TPRI],
          ],
          [
            "insert into rahat_runs (school_id, user_id, side, started_by, routed_by, outcome, request_key) values ($1, $2, 'staff', 'asked', 'fixed', 'done', gen_random_uuid())",
            [S1, TPRI],
          ],
          [
            "insert into rahat_runs (school_id, user_id, side, started_by, routed_by, reason, outcome, ended_at, request_key) values ($1, $2, 'staff', 'asked', 'fixed', 'Rahat said no', 'failed', now(), gen_random_uuid())",
            [S1, TPRI],
          ],
          ["insert into rahat_messages (school_id, chat_id, n, author, body) values ($1, $2, 3, 'person', '')", [S1, t.chat]],
          ["insert into rahat_messages (school_id, chat_id, n, author, body) values ($1, $2, 2, 'rahat', 'Again')", [S1, t.chat]],
          ["insert into rahat_messages (school_id, chat_id, n, author, body, parts) values ($1, $2, 3, 'rahat', 'x', '{}')", [S1, t.chat]],
          ["insert into rahat_messages (school_id, chat_id, n, author, body) values ($1, $2, 3, 'rahat', 'Wrong school')", [S2, t.chat]],
          [
            "insert into rahat_steps (school_id, run_id, n, tool, does) values ($1, $2, 51, 'attendance.read', 'read')",
            [S1, t.run],
          ],
          ["insert into rahat_steps (school_id, run_id, n, tool, does) values ($1, $2, 1, 'attendance.mark', 'change')", [S1, t.run]],
          [
            "insert into rahat_steps (school_id, run_id, n, tool, does, before_state) values ($1, $2, 1, 'attendance.read', 'read', '{}')",
            [S1, t.run],
          ],
          [
            "insert into rahat_cards (school_id, user_id, side, tool, title, proposal) values ($1, $2, 'staff', 'attendance.mark', 'x', '[]')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_cards (school_id, user_id, side, tool, title, proposal, status) values ($1, $2, 'staff', 'attendance.mark', 'x', '{}', 'approved')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_scheduled_tasks (school_id, user_id, side, title, words, at_time) values ($1, $2, 'staff', 'x', 'y', '07:30')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_scheduled_tasks (school_id, user_id, side, title, words, weekdays, on_date, at_time) values ($1, $2, 'staff', 'x', 'y', '{1}', '2026-11-10', '07:30')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_scheduled_tasks (school_id, user_id, side, title, words, weekdays, at_time) values ($1, $2, 'staff', 'x', 'y', '{0}', '07:30')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_skills (school_id, scope, owner_user_id, name, origin, status) values ($1, 'school', $2, 'x', 'asked', 'waiting')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_skills (school_id, scope, owner_user_id, name, origin, status) values ($1, 'personal', $2, 'x', 'asked', 'waiting')",
            [S1, TPRI],
          ],
          [
            "insert into rahat_skills (school_id, scope, side, name, origin, status) values ($1, 'school', 'parent', 'x', 'asked', 'waiting')",
            [S1],
          ],
        ] as const;
        for (const [sql, params] of bad) {
          expect(await attempt(sql, [...params]), sql).not.toBeNull();
        }
        // A one-off on a date, and a weekly task, are both fine.
        expect(
          await attempt(
            "insert into rahat_scheduled_tasks (school_id, user_id, side, title, words, on_date, at_time) values ($1, $2, 'staff', 'x', 'y', '2026-11-10', '07:30')",
            [S1, TPRI],
          ),
        ).toBeNull();
      });
    });

    it("a run's counts only grow while it runs, and a finished run stays as it was; its chat may still go", async () => {
      await inTx(async (as) => {
        const t = await chatFor(TPRI);
        await as(null);
        await asRahat(async () => {
          await client.query(
            "update rahat_runs set step_count = 3, input_tokens = 1200, output_tokens = 80, cache_read_tokens = 900, cost_usd = 0.0005, first_text_at = started_at where id = $1",
            [t.run],
          );
          expect(await hintFrom("update rahat_runs set step_count = 2 where id = $1", [t.run])).toBe("rahat_run_counts");
          expect(await hintFrom("update rahat_runs set cost_usd = 0 where id = $1", [t.run])).toBe("rahat_run_counts");
          expect((await attempt("update rahat_runs set model = 'claude-opus-5-5' where id = $1", [t.run]))?.message).toMatch(
            /permission denied/i,
          );
          expect((await attempt("update rahat_runs set user_id = $2 where id = $1", [t.run, TSEC]))?.message).toMatch(
            /permission denied/i,
          );
          await client.query("update rahat_runs set outcome = 'done', ended_at = now() where id = $1", [t.run]);
          expect(await hintFrom("update rahat_runs set step_count = 4 where id = $1", [t.run])).toBe("rahat_run_ended");
          expect(await hintFrom("update rahat_runs set outcome = 'failed' where id = $1", [t.run])).toBe("rahat_run_ended");
          // The chat goes; the finished run keeps its numbers.
          await client.query("delete from rahat_chats where id = $1", [t.chat]);
        });
        expect(one(await client.query("select chat_id, step_count, cost_usd::text as cost from rahat_runs where id = $1", [t.run]))).toEqual({
          chat_id: null,
          step_count: 3,
          cost: "0.000500",
        });
      });
    });

    it("rahat_decide_card: the person's own waiting card, once, before it expires; an edit is kept as the version to carry out", async () => {
      await inTx(async (as) => {
        const t = await chatFor(TPRI);
        const approve = await cardFor(TPRI, t);
        const edit = await cardFor(TPRI, t);
        const decline = await cardFor(TPRI, t);
        const old = await asRahat(() =>
          insId(
            `insert into rahat_cards (school_id, user_id, side, tool, title, proposal, created_at, expires_at)
             values ($1, $2, 'staff', 'attendance.mark', 'Old', '{}', now() - interval '8 days', now() - interval '1 day') returning id`,
            [S1, TPRI],
          ),
        );
        const decide = "select rahat_decide_card($1, $2, $3) as status";
        for (const uid of [TSEC, P1, ADM, GPAR]) {
          await as(uid);
          expect(await hintFrom(decide, [approve, "approve", null]), uid).toBe("rahat_not_yours");
        }
        await as(TPRI);
        expect(one(await client.query<{ status: string }>(decide, [approve, "approve", null])).status).toBe("approved");
        expect(await hintFrom(decide, [approve, "decline", null])).toBe("rahat_card_decided");
        expect(await hintFrom(decide, [edit, "maybe", null])).toBe("rahat_card_decision");
        expect(await hintFrom(decide, [edit, "approve", "null"])).toBe("rahat_card_final");
        expect(await hintFrom(decide, [edit, "approve", "[1]"])).toBe("rahat_card_final");
        expect(one(await client.query<{ status: string }>(decide, [edit, "approve", '{"absent": ["Aarav"]}'])).status).toBe("approved");
        expect(await hintFrom(decide, [decline, "decline", '{"absent": []}'])).toBe("rahat_card_final");
        expect(one(await client.query<{ status: string }>(decide, [decline, "decline", null])).status).toBe("declined");
        expect(await hintFrom(decide, [old, "approve", null])).toBe("rahat_card_expired");
        expect(
          (
            await client.query("select id, status, edited, final from rahat_cards where id = any($1) order by created_at, title", [
              [approve, edit, decline],
            ])
          ).rows.map((r) => [r.id === approve ? "approve" : r.id === edit ? "edit" : "decline", r.status, r.edited, r.final]),
        ).toEqual(
          expect.arrayContaining([
            ["approve", "approved", false, { absent: ["Aarav", "Riya"] }],
            ["edit", "approved", true, { absent: ["Aarav"] }],
            ["decline", "declined", false, null],
          ]),
        );
        // The teacher has left: her waiting card is no longer hers to decide.
        const later = await cardFor(TPRI, t);
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await as(TPRI);
        expect(await hintFrom(decide, [later, "approve", null])).toBe("rahat_not_yours");

        // Rahat's server records the outcome once; a decided card stays decided.
        await as(null);
        await asRahat(async () => {
          await client.query("update rahat_cards set outcome = 'done', done_at = now() where id = $1", [approve]);
          expect(await hintFrom("update rahat_cards set outcome = 'failed', outcome_reason = 'refused' where id = $1", [approve])).toBe(
            "rahat_card_decided",
          );
          expect(await hintFrom("update rahat_cards set status = 'waiting', decided_at = null where id = $1", [decline])).toBe(
            "rahat_card_decided",
          );
          expect(await attempt("update rahat_cards set outcome = 'done', done_at = now() where id = $1", [decline])).not.toBeNull();
          expect((await attempt("update rahat_cards set proposal = '{}' where id = $1", [later]))?.message).toMatch(/permission denied/i);
        });
      });
    });

    it("a step's Undo is recorded once, and only for a change that can be undone; the card it names may still go", async () => {
      await inTx(async (as) => {
        const t = await chatFor(TPRI);
        const card = await cardFor(TPRI, t);
        const change = await stepFor(t.run, 1, { card });
        const read = await stepFor(t.run, 2, { does: "read" });
        await as(null);
        await asRahat(async () => {
          expect(await attempt("update rahat_steps set undo_at = now(), undo_outcome = 'undone' where id = $1", [read])).not.toBeNull();
          await client.query("update rahat_steps set undo_at = now(), undo_outcome = 'undone' where id = $1", [change]);
          expect(await hintFrom("update rahat_steps set undo_outcome = 'changed_since' where id = $1", [change])).toBe("rahat_step_undone");
          expect((await attempt("update rahat_steps set summary = 'Changed' where id = $1", [change]))?.message).toMatch(/permission denied/i);
          await client.query("delete from rahat_cards where id = $1", [card]);
        });
        expect(one(await client.query("select card_id, undo_outcome from rahat_steps where id = $1", [change]))).toEqual({
          card_id: null,
          undo_outcome: "undone",
        });
        const sent = await asRahat(() =>
          insId(
            `insert into rahat_steps (school_id, run_id, n, tool, does, summary, cannot_undo)
             values ($1, $2, 3, 'notices.send', 'change', 'Sent the PTM notice to 3-A', true) returning id`,
            [S1, t.run],
          ),
        );
        await asRahat(async () => {
          expect(await attempt("update rahat_steps set undo_at = now(), undo_outcome = 'undone' where id = $1", [sent])).not.toBeNull();
        });
      });
    });

    it("skills: a person's own for them alone; the school's read by its staff once the admin approves, by the admin before", async () => {
      await inTx(async (as) => {
        const mine = await skillFor();
        const proposed = await skillFor({ scope: "school", proposedBy: TSEC, name: "Weekly attendance summary" });
        await as(TPRI);
        expect(await ids("select id from rahat_skills")).toEqual([mine]);
        await as(TSEC);
        expect(await ids("select id from rahat_skills")).toEqual([proposed]);
        await as(ADM);
        expect(await ids("select id from rahat_skills")).toEqual([proposed]);
        expect((await client.query("select n from rahat_skill_versions")).rows).toEqual([{ n: 1 }]);
        for (const uid of [P1, OFF, GPAR, P2]) {
          await as(uid);
          expect(await ids("select id from rahat_skills"), uid).toEqual([]);
          expect((await client.query("select 1 from rahat_skill_versions")).rows, uid).toEqual([]);
        }
        // Only the admin answers for the school.
        const decideSchool = "select rahat_decide_school_skill($1, $2) as status";
        for (const uid of [TSEC, P1, TPRI]) {
          await as(uid);
          expect(await hintFrom(decideSchool, [proposed, true]), uid).toBe("rahat_not_admin");
        }
        await as(ADM);
        expect(await hintFrom(decideSchool, [mine, true])).toBe("rahat_not_yours");
        expect(one(await client.query<{ status: string }>(decideSchool, [proposed, true])).status).toBe("active");
        expect(await hintFrom(decideSchool, [proposed, false])).toBe("rahat_skill_state");
        for (const uid of [P1, OFF, TPRI]) {
          await as(uid);
          expect(await ids("select id from rahat_skills where scope = 'school'"), uid).toEqual([proposed]);
        }
        await as(GPAR);
        expect(await ids("select id from rahat_skills")).toEqual([]);

        // A declined proposal stays declined.
        const declined = await skillFor({ scope: "school", proposedBy: TSEC, name: "Remarks by Friday" });
        await as(ADM);
        expect(one(await client.query<{ status: string }>(decideSchool, [declined, false])).status).toBe("declined");
        expect(await hintFrom("select rahat_skill_new_version($1, 'Again')", [declined])).toBe("rahat_skill_state");
        await as(TSEC);
        expect(await ids("select id from rahat_skills where id = $1", [declined])).toEqual([declined]);
        await as(OFF);
        expect(await ids("select id from rahat_skills where id = $1", [declined])).toEqual([]);
      });
    });

    it("Edit, Older versions and Stop using it: for the skill's owner, or the admin for the school's; versions are kept as written", async () => {
      await inTx(async (as) => {
        const mine = await skillFor();
        const school = await skillFor({ scope: "school", status: "active", name: "Weekly attendance summary" });
        for (const uid of [TSEC, ADM, P1]) {
          await as(uid);
          expect(await hintFrom("select rahat_skill_new_version($1, 'Mine now')", [mine]), uid).toBe("rahat_not_yours");
        }
        await as(TPRI);
        expect(await hintFrom("select rahat_skill_new_version($1, '   ')", [mine])).toBe("rahat_skill_steps");
        expect(one(await client.query<{ n: number }>("select rahat_skill_new_version($1, ' Read the register, then the diary. ') as n", [mine])).n).toBe(2);
        expect(one(await client.query("select current_version from rahat_skills where id = $1", [mine]))).toEqual({ current_version: 2 });
        // Her own skill's versions; the school's skill, in use, she reads too.
        expect((await client.query("select skill_id = $1 as mine from rahat_skill_versions order by 1", [mine])).rows).toEqual([
          { mine: false },
          { mine: true },
          { mine: true },
        ]);
        expect((await client.query("select n, steps from rahat_skill_versions where skill_id = $1 order by n", [mine])).rows).toEqual([
          { n: 1, steps: "Read the week's register for 3-A." },
          { n: 2, steps: "Read the register, then the diary." },
        ]);
        expect(await hintFrom("select rahat_skill_use_version($1, 3)", [mine])).toBe("rahat_skill_version");
        await client.query("select rahat_skill_use_version($1, 1)", [mine]);
        expect(one(await client.query("select current_version from rahat_skills where id = $1", [mine]))).toEqual({ current_version: 1 });
        expect(await hintFrom("select rahat_skill_new_version($1, 'x')", [school])).toBe("rahat_not_admin");
        await client.query("select rahat_stop_skill($1)", [mine]);
        expect(await hintFrom("select rahat_stop_skill($1)", [mine])).toBe("rahat_skill_state");
        expect(await hintFrom("select rahat_skill_use_version($1, 2)", [mine])).toBe("rahat_skill_state");
        await as(ADM);
        expect(one(await client.query<{ n: number }>("select rahat_skill_new_version($1, 'Read every register.') as n", [school])).n).toBe(2);
        await as(null);
        await asRahat(async () => {
          expect(await hintFrom("update rahat_skills set current_version = 9 where id = $1", [school])).not.toBe("no error");
          expect((await attempt("update rahat_skill_versions set steps = 'Changed' where skill_id = $1", [school]))?.message).toMatch(
            /permission denied/i,
          );
        });
        // A stopped skill's name may be kept again.
        expect(await skillFor()).not.toBe(mine);
      });
    });

    it("rahat_stop_task: the person's own scheduled task, once", async () => {
      await inTx(async (as) => {
        const task = await taskFor(TPRI);
        for (const uid of [TSEC, ADM, P1, GPAR]) {
          await as(uid);
          expect(await hintFrom("select rahat_stop_task($1)", [task]), uid).toBe("rahat_not_yours");
        }
        await as(TPRI);
        await client.query("select rahat_stop_task($1)", [task]);
        expect(one(await client.query("select stopped_at is not null as stopped, next_run_at from rahat_scheduled_tasks where id = $1", [task]))).toEqual({
          stopped: true,
          next_run_at: null,
        });
        expect(await hintFrom("select rahat_stop_task($1)", [task])).toBe("rahat_task_stopped");
      });
    });

    it("rahat_records_upkeep: expiry after 7 days, a leaver's waiting work stopped, words after 30 days, a leaver's records on the seventh day; runs keep their numbers", async () => {
      await inTx(async (as) => {
        const upkeep = () => asRahat(async () => one(await client.query<{ r: Record<string, number> }>("select rahat_records_upkeep() as r")).r);
        const fresh = await chatFor(TSEC);
        const freshCard = await cardFor(TSEC, fresh);
        const freshStep = await stepFor(fresh.run, 1, { card: freshCard });
        const old = await chatFor(TSEC);
        const oldStep = await stepFor(old.run, 1, { does: "read" });
        const expired = await asRahat(() =>
          insId(
            `insert into rahat_cards (school_id, user_id, side, tool, title, proposal, created_at, expires_at)
             values ($1, $2, 'staff', 'attendance.mark', 'Old', '{}', now() - interval '8 days', now() - interval '1 day') returning id`,
            [S1, TSEC],
          ),
        );
        const longDecided = await asRahat(() =>
          insId(
            `insert into rahat_cards (school_id, user_id, side, tool, title, proposal, status, created_at, expires_at, decided_at)
             values ($1, $2, 'staff', 'attendance.mark', 'Older', '{}', 'declined', now() - interval '40 days', now() - interval '33 days', now() - interval '39 days')
             returning id`,
            [S1, TSEC],
          ),
        );
        await as(null);
        await client.query("set local session_replication_role = replica");
        await client.query("update rahat_chats set started_at = now() - interval '40 days', last_message_at = now() - interval '31 days' where id = $1", [old.chat]);
        await client.query("update rahat_steps set done_at = now() - interval '31 days' where id = $1", [oldStep]);
        await client.query("set local session_replication_role = origin");

        // A teacher who left yesterday, and one whose seventh day has come.
        const yesterday = await chatFor(TPRI);
        const yCard = await cardFor(TPRI, yesterday);
        const yTask = await taskFor(TPRI);
        const gone = await chatFor(OFF);
        const goneCard = await cardFor(OFF, gone);
        const goneStep = await stepFor(gone.run, 1, { card: goneCard });
        const goneTask = await taskFor(OFF);
        const goneSkill = await skillFor({ owner: OFF });
        const schoolSkill = await skillFor({ scope: "school", status: "active", name: "Weekly attendance summary" });
        const parent = await chatFor(GPAR, { side: "parent" });
        await as(null);
        await client.query(`update staff set left_on = ${TODAY} - 1 where user_id = $1 and school_id = $2`, [TPRI, S1]);
        await client.query(`update staff set left_on = ${TODAY} - 7 where user_id = $1 and school_id = $2`, [OFF, S1]);

        for (const uid of [TSEC, ADM]) {
          await as(uid);
          expect((await attempt("select rahat_records_upkeep()"))?.message, uid).toMatch(/permission denied/i);
        }
        await as(null);
        const counts = await upkeep();
        expect(counts).toMatchObject({
          cards_expired: 1,
          chats_removed: 1,
          steps_removed: 1,
          cards_removed: 1,
          leaver_chats_removed: 1,
          leaver_steps_removed: 1,
          leaver_cards_removed: 1,
          leaver_tasks_removed: 1,
          leaver_skills_removed: 1,
        });
        // OFF's card is cancelled before it is removed, so it counts as cancelled too.
        expect(counts.cards_cancelled).toBe(2);
        expect(counts.tasks_stopped).toBe(2);

        const exists = async (table: string, id: string) => (await client.query(`select 1 from ${table} where id = $1`, [id])).rowCount === 1;
        expect(one(await client.query("select status from rahat_cards where id = $1", [expired]))).toEqual({ status: "expired" });
        expect(await exists("rahat_cards", longDecided)).toBe(false);
        expect(await exists("rahat_chats", old.chat)).toBe(false);
        expect(await exists("rahat_steps", oldStep)).toBe(false);
        expect(await exists("rahat_chats", fresh.chat)).toBe(true);
        expect(await exists("rahat_steps", freshStep)).toBe(true);
        expect(one(await client.query("select status from rahat_cards where id = $1", [freshCard]))).toEqual({ status: "waiting" });
        // Left yesterday: her waiting card is cancelled and her task stopped, but her records stay until the seventh day.
        expect(one(await client.query("select status from rahat_cards where id = $1", [yCard]))).toEqual({ status: "cancelled" });
        expect(one(await client.query("select stopped_at is not null as stopped from rahat_scheduled_tasks where id = $1", [yTask]))).toEqual({
          stopped: true,
        });
        expect(await exists("rahat_chats", yesterday.chat)).toBe(true);
        // The seventh day: everything of OFF's at the school goes but the runs' numbers; the school's skill stays.
        for (const [table, id] of [
          ["rahat_chats", gone.chat],
          ["rahat_cards", goneCard],
          ["rahat_steps", goneStep],
          ["rahat_scheduled_tasks", goneTask],
          ["rahat_skills", goneSkill],
        ] as const) {
          expect(await exists(table, id), table).toBe(false);
        }
        expect(one(await client.query("select user_id, chat_id, model from rahat_runs where id = $1", [gone.run]))).toEqual({
          user_id: OFF,
          chat_id: null,
          model: "claude-haiku-5-5",
        });
        expect(await exists("rahat_skills", schoolSkill)).toBe(true);
        expect(await exists("rahat_chats", parent.chat)).toBe(true);
        // A second tick finds nothing more to do.
        expect(Object.values(await upkeep()).every((n) => n === 0)).toBe(true);
      });
    });

    it("the functions: a person's taps are for signed-in people, the upkeep for Rahat's server, the guards for nobody", async () => {
      const can = async (role: string, fn: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).ok;
      for (const fn of [
        "rahat_decide_card(uuid,text,jsonb)",
        "rahat_stop_task(uuid)",
        "rahat_skill_new_version(uuid,text)",
        "rahat_skill_use_version(uuid,integer)",
        "rahat_stop_skill(uuid)",
        "rahat_decide_school_skill(uuid,boolean)",
      ]) {
        expect(await can("authenticated", fn), fn).toBe(true);
        expect(await can("anon", fn), fn).toBe(false);
      }
      expect(await can("service_role", "rahat_records_upkeep()")).toBe(true);
      expect(await can("authenticated", "rahat_records_upkeep()")).toBe(false);
      expect(await can("anon", "rahat_records_upkeep()")).toBe(false);
      for (const fn of [
        "rahat_skill_to_change(uuid)",
        "rahat_runs_guard()",
        "rahat_cards_guard()",
        "rahat_steps_guard()",
        "rahat_skills_guard()",
      ]) {
        for (const role of ["authenticated", "service_role", "anon"]) expect(await can(role, fn), `${role} ${fn}`).toBe(false);
      }
      for (const table of TABLES) {
        for (const right of ["insert", "update", "delete", "truncate", "references", "trigger"]) {
          const ok = one(
            await client.query<{ ok: boolean }>("select has_table_privilege('authenticated', $1, $2) as ok", [`public.${table}`, right]),
          ).ok;
          expect(ok, `authenticated ${right} ${table}`).toBe(table === "rahat_chats" && right === "delete");
        }
        expect(
          one(await client.query<{ ok: boolean }>("select has_table_privilege('anon', $1, 'select') as ok", [`public.${table}`])).ok,
          `anon select ${table}`,
        ).toBe(false);
      }
    });
  });

  describe("skills from habits: the skill offers are the person's own (20261105120000)", () => {
    const keys = async () => (await client.query<{ key: string }>("select key from rahat_skill_offers order by key")).rows.map((r) => r.key);
    /** On the owner connection: an open offer of a Friday job, as the nightly summary writes it. */
    const offerFor = (school: string, uid: string, key: string) =>
      client.query(
        `insert into rahat_skill_offers (school_id, user_id, key, tools, weekday, days, out_of, steady_since, seen_on)
         values ($1, $2, $3, '{draft_notice,section_attendance}', 5, 3, 4, '2026-10-30', '2026-11-05')`,
        [school, uid, key],
      );

    it("a member of staff reads only their own offers at the school, while they belong to it; nobody else does, the principal and the admin included", async () => {
      await inTx(async (as) => {
        await offerFor(S1, TPRI, "draft_notice+section_attendance|5");
        await offerFor(S1, TSEC, "mark_register|*");
        await offerFor(S2, P2, "draft_notice|1");
        await as(TPRI);
        expect(await keys()).toEqual(["draft_notice+section_attendance|5"]);
        for (const uid of [P1, ADM, OFF, GPAR, PAR]) {
          await as(uid);
          expect(await keys(), uid).toEqual([]);
        }
        await as(P2);
        expect(await keys()).toEqual(["draft_notice|1"]);
        // After her last day she no longer reads it.
        await as(null);
        await client.query("update staff set left_on = current_date - 1 where user_id = $1 and school_id = $2", [TPRI, S1]);
        await as(TPRI);
        expect(await keys()).toEqual([]);
      });
    });

    it("nobody signed in writes an offer, and Rahat's server has no hand in them: the nightly summary and the card's trigger do", async () => {
      await inTx(async (as) => {
        await offerFor(S1, TPRI, "draft_notice+section_attendance|5");
        await as(TPRI);
        for (const sql of [
          "update rahat_skill_offers set kept_at = now()",
          "delete from rahat_skill_offers",
          `insert into rahat_skill_offers (school_id, user_id, key, tools, days, out_of, steady_since, seen_on)
           values ('${S1}', '${TPRI}', 'draft_notice|*', '{draft_notice}', 12, 20, '2026-10-30', '2026-11-05')`,
        ]) {
          expect((await attempt(sql))?.code, sql).toBe("42501");
        }
        await as(null);
        for (const role of ["authenticated", "service_role", "anon"]) {
          for (const right of ["insert", "update", "delete", "truncate"]) {
            const ok = one(await client.query<{ ok: boolean }>("select has_table_privilege($1, 'public.rahat_skill_offers', $2) as ok", [role, right])).ok;
            expect(ok, `${role} ${right}`).toBe(false);
          }
        }
        expect(one(await client.query<{ ok: boolean }>("select has_table_privilege('service_role', 'public.rahat_skill_offers', 'select') as ok")).ok).toBe(false);
        expect(one(await client.query<{ ok: boolean }>("select has_table_privilege('anon', 'public.rahat_skill_offers', 'select') as ok")).ok).toBe(false);
      });
    });

    it("the functions are for nobody: the habits nightly summary and the triggers call them", async () => {
      const can = async (role: string, fn: string) =>
        one(await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).ok;
      for (const fn of [
        "habits_skill_tools()",
        "habits_routine_signatures(uuid,uuid,date)",
        "habits_routines_found(date[],jsonb)",
        "habits_routines(uuid,uuid,date,date[],boolean,jsonb)",
        "habits_offer_routines(uuid,uuid,date,jsonb)",
        "rahat_skill_offers_answer()",
        "rahat_skill_offers_follow_record()",
        "habits_summarise(uuid,uuid,date)",
      ]) {
        for (const role of ["authenticated", "service_role", "anon"]) expect(await can(role, fn), `${role} ${fn}`).toBe(false);
      }
    });
  });

  describe("function privileges — nothing full-power is open to everyone", () => {
    const OPEN_TO_EVERYONE = `
      select p.oid::regprocedure::text as fn, p.prosecdef as full_power
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and (has_function_privilege('public', p.oid, 'execute')
              or has_function_privilege('anon', p.oid, 'execute'))
       order by 1`;

    // Trigger functions that still carry the PUBLIC default. They are security
    // INVOKER and can only be fired by a trigger (calling one directly errors),
    // so they are harmless, and closing them takes a migration (#46). Listed so
    // the rule below has no silent exceptions: a NEW name here needs a reason.
    //
    // rls_auto_enable() (the dashboard-made function, stubbed by AUTH_SHIM) is
    // deliberately NOT listed: 20260429120340 revokes it, so if it ever appears
    // in the result that revoke has regressed.
    const KNOWN_HARMLESS = ["consents_block_delete()", "events_block_mutation()"];

    async function openToEveryone(): Promise<{ fn: string; full_power: boolean }[]> {
      const r = await client.query<{ fn: string; full_power: boolean }>(OPEN_TO_EVERYONE);
      return r.rows;
    }

    it("no security definer function can be executed by PUBLIC or anon", async () => {
      const offenders = (await openToEveryone()).filter((f) => f.full_power).map((f) => f.fn);
      expect(offenders).toEqual([]);
    });

    it("no other function is open to everyone either, beyond the listed trigger functions", async () => {
      const open = (await openToEveryone()).filter((f) => !f.full_power).map((f) => f.fn);
      expect(open.sort()).toEqual([...KNOWN_HARMLESS].sort());
    });

    // Step 5a's functions: the ones the screens call are granted to signed-in
    // people only (each re-checks through the table rules, or answers about
    // the caller alone); the ones only its triggers call are granted to no one.
    it("step 5a: the callable functions are signed-in only, and the trigger-only ones are no one's", async () => {
      const callable = [
        "normalize_admission_no(text)",
        "admit_student(uuid,uuid,date,uuid,text)",
        "admit_and_place_student(uuid,text,date,text,text,text,uuid,date,uuid,text)",
        "place_student(uuid,uuid,date,text)",
        "move_student(uuid,uuid,date,text)",
        "end_enrollment(uuid,date,text)",
        "withdraw_student(uuid,date,text)",
        "teaches_group(uuid)",
        // The staff presets (#225).
        "my_staff_id(uuid)",
        "school_exists(text)",
        // The access rule in force (#64): each answers for the caller alone.
        "groups_i_teach()",
        "groups_i_mark()",
        "groups_i_see_published()",
        "tests_i_mark()",
        "tests_published()",
        "published_tests_i_see_whole()",
        "schools_i_admin()",
        "sections_in_scope(text)",
        "children_in_scope(text)",
        "has_ability(uuid,text)",
        "my_codes(uuid)",
        "codes_for_child(uuid,uuid)",
        "codes_for_section(uuid,uuid)",
        "parent_child_marks(uuid)",
        // Marks and tests (20261030120000): staff who read the test, and a confirmed parent.
        "test_average(uuid)",
        "parent_child_results(uuid)",
        // A child's details and family, read through the rule (#64).
        "child_record(uuid)",
        "child_family_contacts(uuid)",
        // The tidy-up (#64).
        "schools_i_hold(text)",
        "children_i_class_teach()",
        "child_never_placed(uuid)",
        "guardians_in_scope()",
        // Admitting a child (docs/admissions.md, step 1).
        "admit_child_with_family(uuid,text,date,text,text,text,uuid,date,uuid,text,jsonb)",
        "possible_same_child(uuid,text,date,text)",
        // Admissions settings (docs/admissions.md, step 2).
        "admission_seats(uuid,uuid)",
        "admission_streams_ok(text[])",
        // The office's decisions on an application (docs/admissions.md, step 7).
        "decide_admission_application(uuid,text,text,text)",
        "record_application_test_result(uuid,text)",
        // Accepting an application (docs/admissions.md, step 8).
        "accept_admission_application(uuid,text,text,date,text,uuid,date,uuid,text,jsonb)",
        // The welcome guide's book lists (docs/admissions.md, step 10): the admin checks inside.
        "record_book_list(uuid,uuid,uuid)",
        // The welcome guide for a parent (step 11): self-scoped to the caller's own confirmed children.
        "parent_welcome_guides()",
        // The entry-level scheme (step 13): the admin or whoever admits children, checked inside.
        "save_entry_scheme(uuid,uuid,text,jsonb)",
        "publish_entry_scheme(uuid,timestamp with time zone)",
        // The families' email of a first list (step 17): whoever admits children, checked inside.
        "start_entry_list_notice(uuid)",
        "note_entry_list_notice(uuid,integer,integer)",
        // Answering a family's question (step 18): whoever admits children, checked inside.
        "answer_admission_question(uuid,text)",
        "note_admission_answer_email(uuid,boolean)",
        // Admitting from the first list (step 21a): whoever admits children, checked inside.
        "record_entry_originals(uuid,text[])",
        "end_entry_offer(uuid,text,text,text)",
        // The draw held on screen (step 20): whoever admits children, checked inside.
        "schedule_entry_draws(uuid,uuid,timestamp with time zone,text,text)",
        "draw_entry_on_screen(uuid,text,text,text,text)",
      ];
      // The public admission form (docs/admissions.md, step 3): only Rahat's server.
      const serverOnly = [
        "admission_public_page(text)",
        "submit_admission_application(text,jsonb)",
        // Its documents (step 4).
        "admission_upload_target(text,text)",
        "record_application_documents(text,text)",
        // The public lists (step 17).
        "entry_public_lists(text)",
        // An application's own page (step 18).
        "set_admission_code(text,text,text,boolean)",
        "admission_status(text,text,text)",
        "ask_admission_question(text,text,text,text)",
      ];
      // The paperwork pipeline's commit is parked (#210): no one's either.
      const triggerOnly = [
        "sync_student_subjects(uuid,uuid)",
        "commit_document_identity(uuid,uuid,text,text,uuid,uuid,text,jsonb,text)",
        "seed_default_staff_designations(uuid)",
        "seed_default_responsibilities(uuid)",
        // Called only inside the access rule's own functions (#64).
        "my_staffing()",
        "my_abilities(text)",
        "my_responsibilities()",
        "marks_published_guard()",
        // Admissions settings: the stamp and the states behind admission_seats.
        "admission_settings_stamp()",
        // The welcome guide's stamp (step 10).
        "welcome_guide_stamp()",
        "admission_class_states(uuid,uuid)",
        // The sessions the public form offers, behind its two functions.
        "admission_offered_sessions(uuid)",
        // The query window open today, behind an application's own page (step 18).
        "admission_query_round(uuid)",
        // An application's offer, behind accepting and ending it (step 21a).
        "entry_offer_state(uuid)",
        // The rounds, behind building and publishing the lists (step 21b).
        "entry_list_round_day(uuid,text)",
        "entry_list_next_round(uuid,uuid)",
        // Marks and tests (20261030120000): the release history, the mark's stamp and the Publish rule.
        "assessments_log_release()",
        "marks_note_change()",
        "assessments_publish_complete()",
      ];
      const can = async (role: string, fn: string) =>
        one(
          await client.query<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [
            role,
            `public.${fn}`,
          ]),
        ).ok;
      for (const fn of callable) {
        expect(await can("authenticated", fn), fn).toBe(true);
        expect(await can("anon", fn), fn).toBe(false);
      }
      for (const fn of triggerOnly) {
        for (const role of ["authenticated", "service_role", "anon"]) {
          expect(await can(role, fn), `${role} ${fn}`).toBe(false);
        }
      }
      for (const fn of serverOnly) {
        expect(await can("service_role", fn), fn).toBe(true);
        expect(await can("authenticated", fn), fn).toBe(false);
        expect(await can("anon", fn), fn).toBe(false);
      }
      // The form reader's old signature, which named only a half, is gone.
      const old = await client.query(
        "select 1 from pg_proc where proname = 'commit_document_identity' and pronargs = 8",
      );
      expect(old.rowCount).toBe(0);
    });

    it("the check catches the mistake it exists for (self-test)", async () => {
      // A detector that cannot fail proves nothing. Make the exact mistake, a
      // security definer function with no revoke, and require that it is seen.
      await client.query("begin");
      try {
        await client.query(`
          create function public.forgot_the_revoke() returns int
            language sql security definer set search_path = '' as $$ select 1 $$`);
        const offenders = (await openToEveryone()).filter((f) => f.full_power).map((f) => f.fn);
        expect(offenders).toEqual(["forgot_the_revoke()"]);

        // And that the documented fix is what clears it.
        await client.query("revoke execute on function public.forgot_the_revoke() from public, anon");
        expect((await openToEveryone()).filter((f) => f.full_power)).toEqual([]);
      } finally {
        await client.query("rollback");
      }
    });

    it("a revoke from PUBLIC alone is not enough when anon was granted by name", async () => {
      await client.query("begin");
      try {
        await client.query(`
          create function public.granted_to_anon() returns int
            language sql security definer set search_path = '' as $$ select 1 $$`);
        await client.query("revoke execute on function public.granted_to_anon() from public");
        await client.query("grant execute on function public.granted_to_anon() to anon");
        const offenders = (await openToEveryone()).filter((f) => f.full_power).map((f) => f.fn);
        expect(offenders).toEqual(["granted_to_anon()"]);
      } finally {
        await client.query("rollback");
      }
    });
  });

  // ── waitlist: a public, non-tenant lead table, locked DOWN ──────────────────
  // Unlike every other table the waitlist has no school_id — it captures
  // anonymous marketing-site signups before anyone has an account. The public
  // API roles (anon, authenticated) are granted NOTHING on it, so PostgREST
  // can't read or write it at all — a stronger seal than the tenant tables'
  // grant-then-RLS. The only accessor is the /api/waitlist route's service-role
  // client. This proves lead PII can't be read or spammed via the public API.
  //
  // A failed statement aborts its transaction, so each denied query runs in its
  // own begin/rollback rather than sharing one.
  async function expectDenied(role: string, sql: string): Promise<void> {
    await client.query("begin");
    try {
      await client.query(`set local role ${role}`);
      await expect(client.query(sql)).rejects.toThrow(/permission denied/i);
    } finally {
      await client.query("rollback");
    }
  }

  it("anon and authenticated cannot read or write the waitlist (no public grant)", async () => {
    // Seed one row via the privileged owner connection so the read denial below
    // is proving a missing grant, not just an empty table.
    await client.query(
      `insert into waitlist (contact, contact_kind, name, source)
       values ('lead@example.test', 'email', 'Lead', 'waitlist')`,
    );

    for (const role of ["anon", "authenticated"] as const) {
      await expectDenied(role, "select id from waitlist");
      await expectDenied(
        role,
        `insert into waitlist (contact, contact_kind) values ('blocked@example.test', 'email')`,
      );
    }
  });

  it("the service role can insert into and read the waitlist (the route's accessor)", async () => {
    // The /api/waitlist route writes via the service-role client. This locks in
    // both halves it depends on — the explicit grant AND RLS-bypass — so a
    // dropped/typo'd `grant ... to service_role` would fail the suite.
    await client.query("begin");
    try {
      await client.query("set local role service_role");
      const ins = await client.query<{ id: string }>(
        `insert into waitlist (contact, contact_kind, name, source)
         values ('svc@example.test', 'email', 'Svc', 'waitlist') returning id`,
      );
      expect(ins.rowCount).toBe(1);
      const sel = await client.query("select id from waitlist");
      expect(sel.rows.length).toBeGreaterThan(0);
    } finally {
      await client.query("rollback");
    }
  });
});
