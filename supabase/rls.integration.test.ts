// Real-database integration tests for row-level security — the wall that keeps
// one SCHOOL's data invisible to another, and scopes what each ROLE and each
// teacher's DIVISION can see inside a school. The unit suite runs against mocked
// Supabase, which cannot enforce policies; this suite runs the real migrations
// against a real Postgres and proves the policies genuinely isolate tenants.
//
// M1 re-pour: the tenant boundary moved from teacher_id to school_id + roles
// (principal/teacher/office/counselor/parent) + division (primary/secondary).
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

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Client, type QueryResult, type QueryResultRow } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
const TPRI = "00000000-1111-1111-1111-000000000002"; // school 1 teacher — assigned a PRIMARY class
const TSEC = "00000000-1111-1111-1111-000000000003"; // school 1 teacher — assigned a SECONDARY class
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

type Seeded = {
  // school 1
  clsPriA: string; // primary, TPRI is assigned to it
  clsPriB: string; // primary, NOBODY assigned — the "peer" class TPRI must still see into
  clsSec: string; // secondary, TSEC assigned
  stuPriA: string;
  stuPriB: string; // peer primary student — the everything-wide division headline
  stuSec: string;
  asmPriA: string;
  asmPriB: string;
  asmSec: string;
  mrkPriA: string;
  mrkPriB: string;
  mrkSec: string;
  attPriA: string;
  attPriB: string;
  attSec: string;
  shPriA: string; // student_health row (counselor/principal only)
  caPri: string; // class_assignment TPRI -> clsPriA
  caSec: string; // class_assignment TSEC -> clsSec
  vocabS1: string; // school-override vocab row
  evtS1: string; // events ledger row (append-only)
  docS1: string; // documents (evidence) row
  conS1: string; // consents row (never-deletable)
  enrPriA: string; // enrollment: stuPriA in clsPriA (primary)
  enrSec: string; // enrollment: stuSec in clsSec (secondary)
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
  clsS2: string;
  stuS2: string;
  asmS2: string;
  mrkS2: string;
  attS2: string;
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
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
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

  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await client.query(readFileSync(join(dir, file), "utf8"));
  }

  // Storage wall: shim the platform-owned storage schema, then replay the real
  // out-of-band bucket policy verbatim (the same file we apply to prod).
  await client.query(STORAGE_SHIM);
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

async function insClass(
  schoolId: string,
  name: string,
  grade: number,
  division: string,
): Promise<string> {
  return one(
    await client.query<{ id: string }>(
      `insert into classes (school_id, name, subject, academic_year, grade, division)
       values ($1, $2, 'Math', '2026-27', $3, $4) returning id`,
      [schoolId, name, grade, division],
    ),
  ).id;
}

// Students are now durable + class-less; membership is a separate enrollment row.
async function insStudent(
  schoolId: string,
  division: string,
  name: string,
): Promise<string> {
  return one(
    await client.query<{ id: string }>(
      `insert into students (school_id, division, full_name)
       values ($1, $2, $3) returning id`,
      [schoolId, division, name],
    ),
  ).id;
}

async function insAssessment(schoolId: string, classId: string): Promise<string> {
  return one(
    await client.query<{ id: string }>(
      `insert into assessments (school_id, class_id, name, max_marks)
       values ($1, $2, 'Unit test', 100) returning id`,
      [schoolId, classId],
    ),
  ).id;
}

async function insMark(
  schoolId: string,
  assessmentId: string,
  studentId: string,
  division: string,
): Promise<string> {
  return one(
    await client.query<{ id: string }>(
      `insert into marks (school_id, assessment_id, student_id, division, obtained_marks, status)
       values ($1, $2, $3, $4, 80, 'submitted') returning id`,
      [schoolId, assessmentId, studentId, division],
    ),
  ).id;
}

async function insAttendance(
  schoolId: string,
  classId: string,
  studentId: string,
  division: string,
  day: string,
): Promise<string> {
  return one(
    await client.query<{ id: string }>(
      `insert into attendance (school_id, class_id, student_id, division, day, status)
       values ($1, $2, $3, $4, $5, 'present') returning id`,
      [schoolId, classId, studentId, division, day],
    ),
  ).id;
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

  // School 1 classes across both divisions.
  const clsPriA = await insClass(S1, "Class 3A", 3, "primary");
  const clsPriB = await insClass(S1, "Class 4B", 4, "primary");
  const clsSec = await insClass(S1, "Class 8A", 8, "secondary");
  const clsS2 = await insClass(S2, "Class 3A", 3, "primary");

  // Assignments: TPRI -> a primary class, TSEC -> the secondary class.
  // Nobody is assigned to clsPriB — yet TPRI must still see its students
  // (everything-wide division access, ADR 0008).
  const caPri = one(
    await client.query<{ id: string }>(
      `insert into class_assignments (school_id, staff_id, class_id)
       values ($1, (select id from staff where user_id = $2), $3) returning id`,
      [S1, TPRI, clsPriA],
    ),
  ).id;
  const caSec = one(
    await client.query<{ id: string }>(
      `insert into class_assignments (school_id, staff_id, class_id)
       values ($1, (select id from staff where user_id = $2), $3) returning id`,
      [S1, TSEC, clsSec],
    ),
  ).id;

  const stuPriA = await insStudent(S1, "primary", "Pri A");
  const stuPriB = await insStudent(S1, "primary", "Pri B");
  const stuSec = await insStudent(S1, "secondary", "Sec");
  const stuS2 = await insStudent(S2, "primary", "S2");

  const asmPriA = await insAssessment(S1, clsPriA);
  const asmPriB = await insAssessment(S1, clsPriB);
  const asmSec = await insAssessment(S1, clsSec);
  const asmS2 = await insAssessment(S2, clsS2);

  const mrkPriA = await insMark(S1, asmPriA, stuPriA, "primary");
  const mrkPriB = await insMark(S1, asmPriB, stuPriB, "primary");
  const mrkSec = await insMark(S1, asmSec, stuSec, "secondary");
  const mrkS2 = await insMark(S2, asmS2, stuS2, "primary");

  const attPriA = await insAttendance(S1, clsPriA, stuPriA, "primary", "2026-05-01");
  const attPriB = await insAttendance(S1, clsPriB, stuPriB, "primary", "2026-05-01");
  const attSec = await insAttendance(S1, clsSec, stuSec, "secondary", "2026-05-01");
  const attS2 = await insAttendance(S2, clsS2, stuS2, "primary", "2026-05-01");

  const shPriA = one(
    await client.query<{ id: string }>(
      `insert into student_health (school_id, student_id, blood_group, notes)
       values ($1, $2, 'O+', 'none') returning id`,
      [S1, stuPriA],
    ),
  ).id;

  // School-override vocab rows (the global role/division rows are seeded by the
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

  // Golden-record rows: enrollments (division-scoped), one guardian + link, and
  // identity_claims across both divisions, for cross-school + division tests.
  const enr = async (school: string, student: string, cls: string, div: string, pos: number) =>
    one(
      await client.query<{ id: string }>(
        `insert into enrollments (school_id, student_id, class_id, division, position)
         values ($1, $2, $3, $4, $5) returning id`,
        [school, student, cls, div, pos],
      ),
    ).id;
  const enrPriA = await enr(S1, stuPriA, clsPriA, "primary", 1);
  const enrSec = await enr(S1, stuSec, clsSec, "secondary", 1);
  const enrS2 = await enr(S2, stuS2, clsS2, "primary", 1);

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
      `insert into student_guardians (school_id, student_id, guardian_id, division, relation)
       values ($1, $2, $3, 'primary', 'father') returning id`,
      [S1, stuPriA, gdnS1],
    ),
  ).id;
  const sgS2 = one(
    await client.query<{ id: string }>(
      `insert into student_guardians (school_id, student_id, guardian_id, division, relation)
       values ($1, $2, $3, 'primary', 'father') returning id`,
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
      `insert into student_guardians (school_id, student_id, guardian_id, division, relation)
       values ($1, $2, $3, 'primary', 'mother') returning id`,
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
      `insert into student_guardians (school_id, student_id, guardian_id, division, relation)
       values ($1, $2, $3, 'secondary', 'father') returning id`,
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

  const ic = async (school: string, student: string, div: string, value: string) =>
    one(
      await client.query<{ id: string }>(
        `insert into identity_claims (school_id, student_id, division, claim_type, value)
         values ($1, $2, $3, 'admission_no', $4) returning id`,
        [school, student, div, value],
      ),
    ).id;
  const icPriA = await ic(S1, stuPriA, "primary", "ADM-1");
  const icSec = await ic(S1, stuSec, "secondary", "ADM-2");
  const icS2 = await ic(S2, stuS2, "primary", "ADM-1"); // same value, different school: allowed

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
  const sc = async (school: string, student: string, div: string) =>
    one(
      await client.query<{ id: string }>(
        `insert into student_claims (school_id, student_id, division, field, value, source)
         values ($1, $2, $3, 'father_name', 'Seed Value', 'document') returning id`,
        [school, student, div],
      ),
    ).id;
  const scPriA = await sc(S1, stuPriA, "primary");
  const scS2 = await sc(S2, stuS2, "primary");

  // A document sitting at 'staged' — the state the commit function consumes.
  const docStagedS1 = one(
    await client.query<{ id: string }>(
      `insert into documents (school_id, storage_path, content_hash, doc_type, extraction_status)
       values ($1, $2, 'hash-staged', 'id_card_form', 'staged') returning id`,
      [S1, `${S1}/doc-staged/original.jpg`],
    ),
  ).id;

  return {
    clsPriA, clsPriB, clsSec, stuPriA, stuPriB, stuSec,
    asmPriA, asmPriB, asmSec, mrkPriA, mrkPriB, mrkSec,
    attPriA, attPriB, attSec, shPriA, caPri, caSec, vocabS1, evtS1, docS1, conS1,
    enrPriA, enrSec, gdnS1, gdnS1b, gdnS1c, sgPriA, sgPriB, sgSecPending,
    icPriA, icSec, vtS1, scPriA, docStagedS1,
    clsS2, stuS2, asmS2, mrkS2, attS2, vocabS2, evtS2, docS2, conS2,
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

rlsDescribe("RLS — school-as-tenant isolation, roles & division", () => {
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

  // ── Storage wall: cross-school blob isolation (M3 documents bucket) ─────────
  // The same is_member() school boundary, enforced one layer lower — on the file
  // objects in the private `documents` bucket, where a leak would expose a
  // child's scanned admission form. Proves the out-of-band policy in
  // supabase/storage/documents_bucket.sql (replayed verbatim in applySchema).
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

    it("a school sees only its own blobs, never another school's", async () => {
      const seen = async (uid: string) =>
        (
          await asUser(uid, (c) =>
            c.query<{ name: string }>(
              `select name from storage.objects where bucket_id = 'documents'`,
            ),
          )
        ).rows.map((r) => r.name);

      const s1 = await seen(P1);
      expect(s1).toContain(objS1);
      expect(s1).not.toContain(objS2);

      const s2 = await seen(P2);
      expect(s2).toContain(objS2);
      expect(s2).not.toContain(objS1);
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

    it("a member can write a blob into its own school's folder", async () => {
      const res = await asUser(P1, (c) =>
        c.query(
          `insert into storage.objects (bucket_id, name) values ('documents', $1) returning id`,
          [`${S1}/44444444-4444-4444-4444-444444444444/original.jpg`],
        ),
      );
      expect(res.rowCount).toBe(1);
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
  for (const table of [
    "classes",
    "students",
    "assessments",
    "marks",
    "attendance",
  ] as const) {
    it(`school 1 principal sees school 1 ${table} but never school 2's`, async () => {
      const ids = await visibleIds(P1, table);
      const s1key = { classes: s.clsPriA, students: s.stuPriA, assessments: s.asmPriA, marks: s.mrkPriA, attendance: s.attPriA }[table];
      const s2key = { classes: s.clsS2, students: s.stuS2, assessments: s.asmS2, marks: s.mrkS2, attendance: s.attS2 }[table];
      expect(ids).toContain(s1key);
      expect(ids).not.toContain(s2key);
    });
  }

  it("school 2 principal cannot see school 1's students", async () => {
    const ids = await visibleIds(P2, "students");
    expect(ids).toContain(s.stuS2);
    expect(ids).not.toContain(s.stuPriA);
    expect(ids).not.toContain(s.stuSec);
  });

  it("a school 1 user cannot insert a class into school 2 (WITH CHECK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into classes (school_id, name, subject, academic_year, grade, division)
           values ($1, 'Smuggled', 'Math', '2026-27', 3, 'primary')`,
          [S2],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("school 1 principal cannot update or delete school 2's class", async () => {
    const upd = await asUser(P1, (c) =>
      c.query("update classes set name = 'hijacked' where id = $1", [s.clsS2]),
    );
    expect(upd.rowCount).toBe(0);
    const del = await asUser(P1, (c) =>
      c.query("delete from students where id = $1", [s.stuS2]),
    );
    expect(del.rowCount).toBe(0);
  });

  // ── Composite-FK tenancy guard, re-keyed to school_id ───────────────────────
  // RLS lets a member write rows stamped with their OWN school_id; the composite
  // FKs additionally block stamping a child onto another school's parent. The
  // student↔class guard now lives on enrollments (see the golden-record section:
  // "cannot enroll a student into another school's class"); students are class-less.
  it("cannot attach a mark to another school's student (student-side FK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into marks (school_id, assessment_id, student_id, division, obtained_marks, status)
           values ($1, $2, $3, 'primary', 50, 'submitted')`,
          [S1, s.asmPriA, s.stuS2],
        ),
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  // ── Division: everything-wide within a division (ADR 0008) ──────────────────
  it("a primary teacher sees students of a peer primary class she is NOT assigned to", async () => {
    const ids = await visibleIds(TPRI, "students");
    expect(ids).toContain(s.stuPriA); // her assigned class
    expect(ids).toContain(s.stuPriB); // peer primary class — the headline
  });

  it("a primary teacher CAN see a secondary-division student (school-wide identity reads, ADR 0011)", async () => {
    // Deliberately inverted 2026-07-04: student IDENTITY reads are school-wide
    // (any staff member can look at any register); what stays scoped is marks,
    // attendance, health, and WRITES — pinned by the tests below.
    const ids = await visibleIds(TPRI, "students");
    expect(ids).toContain(s.stuSec);
  });

  it("a primary teacher sees primary marks & attendance, not secondary", async () => {
    const marks = await visibleIds(TPRI, "marks");
    expect(marks).toEqual(expect.arrayContaining([s.mrkPriA, s.mrkPriB]));
    expect(marks).not.toContain(s.mrkSec);
    const att = await visibleIds(TPRI, "attendance");
    expect(att).toEqual(expect.arrayContaining([s.attPriA, s.attPriB]));
    expect(att).not.toContain(s.attSec);
  });

  it("a secondary teacher sees primary students too (school-wide identity reads, ADR 0011)", async () => {
    const ids = await visibleIds(TSEC, "students");
    expect(ids).toContain(s.stuSec);
    expect(ids).toContain(s.stuPriA);
    expect(ids).toContain(s.stuPriB);
  });

  it("a primary teacher can update a peer primary student, not a secondary one", async () => {
    const ok = await asUser(TPRI, (c) =>
      c.query("update students set full_name = 'edited' where id = $1", [s.stuPriB]),
    );
    expect(ok.rowCount).toBe(1);
    const blocked = await asUser(TPRI, (c) =>
      c.query("update students set full_name = 'edited' where id = $1", [s.stuSec]),
    );
    expect(blocked.rowCount).toBe(0);
  });

  // ── Roles: privileged see all in the school; teacher = division ─────────────
  it("the principal sees every student in the school, both divisions", async () => {
    const ids = await visibleIds(P1, "students");
    expect(ids).toEqual(expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]));
    expect(ids).not.toContain(s.stuS2);
  });

  it("office sees all students & marks in the school (privileged)", async () => {
    expect(await visibleIds(OFF, "students")).toEqual(
      expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]),
    );
    expect(await visibleIds(OFF, "marks")).toContain(s.mrkSec);
  });

  // ── student_health: counselor/principal only ────────────────────────────────
  it("counselor and principal can read student_health", async () => {
    expect(await visibleIds(CNS, "student_health")).toContain(s.shPriA);
    expect(await visibleIds(P1, "student_health")).toContain(s.shPriA);
  });

  it("teacher and office CANNOT read student_health", async () => {
    expect(await visibleIds(TPRI, "student_health")).not.toContain(s.shPriA);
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

  // ── New tenant tables: schools / staff / vocab / class_assignments ──────────
  it("a member sees only their own school row", async () => {
    expect(await visibleIds(P1, "schools")).toEqual([S1]);
    expect(await visibleIds(P2, "schools")).toEqual([S2]);
  });

  it("staff and class_assignments are visible within a school, not across", async () => {
    const p1Staff = await asUser(P1, (c) =>
      c.query<{ user_id: string }>("select user_id from staff"),
    );
    const ids = p1Staff.rows.map((r) => r.user_id);
    expect(ids).toEqual(expect.arrayContaining([P1, TPRI, OFF, CNS]));
    expect(ids).not.toContain(P2);

    const cas = await asUser(P1, (c) =>
      c.query<{ id: string }>("select id from class_assignments"),
    );
    expect(cas.rows.map((r) => r.id)).toEqual(
      expect.arrayContaining([s.caPri, s.caSec]),
    );
    // school 2 has no assignments; its principal sees none of school 1's.
    expect(await visibleIds(P2, "class_assignments")).toHaveLength(0);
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

    it("sees the whole school's children, marks and attendance, like a principal", async () => {
      expect(await visibleIds(ADM, "students")).toEqual(
        expect.arrayContaining([s.stuPriA, s.stuPriB, s.stuSec]),
      );
      expect(await visibleIds(ADM, "marks")).toEqual(expect.arrayContaining([s.mrkPriA, s.mrkSec]));
      expect(await visibleIds(ADM, "attendance")).toEqual(expect.arrayContaining([s.attPriA, s.attSec]));
      expect(await visibleIds(ADM, "students")).not.toContain(s.stuS2);
    });

    it("cannot read or write children's health information", async () => {
      expect(await visibleIds(ADM, "student_health")).not.toContain(s.shPriA);
      expect(await visibleIds(ADM, "student_health")).toHaveLength(0);
      await refused(
        ADM,
        "insert into student_health (school_id, student_id, blood_group) values ($1, $2, 'O+')",
        [S1, s.stuSec],
        /row-level security/i,
      );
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

    it("a teacher still cannot change any staff row, their own included", async () => {
      const res = await asUser(TPRI, (c) =>
        c.query("update staff set role = 'admin' where user_id = $1", [TPRI]),
      );
      expect(res.rowCount).toBe(0);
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
      await asUser(ADM, async (c) => {
        await c.query("update staff set kind_id = $2 where user_id = $1", [TPRI, kind.admin]);
        expect((await c.query("delete from staff where user_id = $1", [TPRI])).rowCount).toBe(1);
      });
      await asUser(ADM, async (c) => {
        await c.query("update staff set kind_id = $2 where user_id = $1", [TPRI, kind.admin]);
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
    // gets a current 2026-27 with Term I; Class IV (level 4) with Section A,
    // Class VIII (level 8) with one unnamed Section; Mathematics taught to the
    // whole Section in Class IV; and a chosen word for Class.
    beforeAll(async () => {
      for (const [key, school] of [["s1", S1], ["s2", S2]] as const) {
        const session = await id(
          `insert into academic_sessions (school_id, name, starts_on, ends_on)
           values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id`,
          [school],
        );
        await client.query("update schools set current_session_id = $1 where id = $2", [session, school]);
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

    it("only the admin chooses the current session; the principal can still rename the school", async () => {
      // The principal's update policy admits her to the row; the trigger stops her.
      await refused(
        P1,
        "update schools set current_session_id = $1 where id = $2",
        [st.s1Next, S1],
        /only an admin may choose the current session/i,
      );
      // Office, counsellor and teachers have no update policy on schools at all.
      for (const uid of [OFF, CNS, TPRI]) {
        await asUser(uid, async (c) => {
          const res = await c.query("update schools set current_session_id = $1 where id = $2", [st.s1Next, S1]);
          expect(res.rowCount, `${uid} changes the current session`).toBe(0);
        });
      }
      await asUser(P1, async (c) => {
        const res = await c.query("update schools set name = 'School One (renamed)' where id = $1", [S1]);
        expect(res.rowCount).toBe(1);
      });
      await asUser(ADM, async (c) => {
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

    it("works out the hidden split from the level, whatever the caller sends, and Sections follow", async () => {
      await asUser(ADM, async (c) => {
        const insertLevel = async (name: string, short: string, level: number | null, claimed: string) =>
          one(
            await c.query<{ division: string }>(
              `insert into class_levels (school_id, name, short_name, sort_order, standard_level, division)
               values ($1, $2, $3, 9, $4, $5) returning division`,
              [S1, name, short, level, claimed],
            ),
          ).division;
        expect(await insertLevel("Class X", "X", 10, "primary")).toBe("secondary");
        expect(await insertLevel("Class V", "V", 5, "secondary")).toBe("primary");
        expect(await insertLevel("Class VI", "VI", 6, "primary")).toBe("secondary");
        expect(await insertLevel("Nursery", "Nursery", -2, "secondary")).toBe("primary");
        // No level: counts as primary, by the plan's rule (issue #79).
        expect(await insertLevel("Open school", "Open", null, "secondary")).toBe("primary");

        const forced = await c.query<{ division: string }>(
          "update class_levels set division = 'primary' where id = $1 returning division",
          [st.s1.level8],
        );
        expect(one(forced).division).toBe("secondary");

        await c.query("update class_levels set standard_level = 9 where id = $1", [st.s1.class_levels]);
        const sec = one(
          await c.query<{ division: string }>("select division from sections where id = $1", [st.s1.sections]),
        );
        expect(sec.division).toBe("secondary");
        const cls = one(
          await c.query<{ division: string }>("select division from class_levels where id = $1", [st.s1.class_levels]),
        );
        expect(cls.division).toBe("secondary");
      });
      // Rolled back: Class IV and its Section are primary again.
      const back = one(
        await client.query<{ division: string }>("select division from sections where id = $1", [st.s1.sections]),
      );
      expect(back.division).toBe("primary");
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
      // changed; it must not put the remover's name there instead.
      const tpri = await staffId(TPRI);
      await client.query("begin");
      try {
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: TPRI, role: "authenticated" }),
        ]);
        await client.query("update school_settings set value = '\"Standard\"' where id = $1", [
          st.s1.school_settings,
        ]);
        const stamped = one(
          await client.query<{ updated_by: string }>("select updated_by from school_settings where id = $1", [
            st.s1.school_settings,
          ]),
        );
        expect(stamped.updated_by).toBe(tpri);
        await client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: ADM, role: "authenticated" }),
        ]);
        await client.query("delete from staff where id = $1", [tpri]);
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
      expect(
        await hintOf(P1, "update schools set current_session_id = $1 where id = $2", [st.s1Next, S1]),
      ).toBe("not_admin");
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

    it("a Section's hidden split cannot be written directly either", async () => {
      await asUser(ADM, async (c) => {
        const res = one(
          await c.query<{ division: string }>(
            "update sections set division = 'secondary' where id = $1 returning division",
            [st.s1.sections],
          ),
        );
        expect(res.division).toBe("primary");
      });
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
            `insert into schools (slug, name) values ('s7-${zone.replace(/[^a-z]/gi, "")}', 'School Seven') returning id`,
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
          "insert into staff_kinds (school_id, name, codes, status) values ($1, 'Old kind', array['pupils.read_names'], 'retired') returning id",
          [S1],
        ),
      ).id;
      desig.s1 = one(
        await client.query<{ id: string }>(
          "insert into staff_designations (school_id, name, sort_order) values ($1, 'TGT', 1) returning id",
          [S1],
        ),
      ).id;
      desig.s2 = one(
        await client.query<{ id: string }>(
          "insert into staff_designations (school_id, name, sort_order) values ($1, 'PRT', 1) returning id",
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
          "insert into staff_kinds (school_id, name, description, codes) values ($1, 'Bus conductor', 'Rides the bus', array['pupils.read_names']) returning id",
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
            "insert into staff_kinds (school_id, name, codes) values ($1, 'Soon retired', array['pupils.read_names']) returning id",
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
      await refusedWith(ADM, "insert into staff_kinds (school_id, name, codes) values ($1, 'Twice', array['marks.all', 'marks.all'])", [S1], /staff_kinds_codes_valid/);
      await refusedWith(ADM, "insert into staff_kinds (school_id, name, base_role) values ($1, 'Second admin kind', 'admin')", [S1], /staff_kinds_admin_is_admin/);
      expect(await hintOf(ADM, "update staff_kinds set base_role = 'custom' where id = $1", [kinds.s1Teacher])).toBe(
        "kind_codes_invalid",
      );
    });

    it("changing a kind's bundle makes a new version", async () => {
      const res = await asUser(ADM, (c) =>
        c.query<{ version: number }>(
          "update staff_kinds set codes = array['pupils.read_names', 'transport.manage', 'documents.capture'] where id = $1 returning version",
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
        "insert into attendance (school_id, class_id, student_id, day, status, division) values ($1, $2, $3, '2026-07-01', 'present', 'primary')",
        [S1, s.clsPriA, s.stuPriA],
        /row-level security/i,
      );
    });

    it("proposals are the admin's alone and are never deleted", async () => {
      const id = one(
        await client.query<{ id: string }>(
          "insert into staff_kind_proposals (school_id, name, description, proposed_codes, reasons) values ($1, 'Bus conductor', 'Rides the bus', array['pupils.read_names'], '{\"pupils.read_names\": \"to know the children\"}') returning id",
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
          "insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values ($1, $2, 'co_class_teacher', $3, '2026-04-01')",
          [S1, fx.tsec, fx.s1.sectionA],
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
      for (const code of ["class_teacher", "co_class_teacher"]) {
        expect(
          await hintOf(
            ADM,
            `insert into responsibility_assignments (school_id, staff_id, code, valid_from) values ($1, $2, '${code}', '2026-04-01')`,
            [S1, fx.tsec],
          ),
        ).toBe("class_teacher_needs_section");
      }
      expect(
        await hintOf(ADM, "update responsibility_assignments set staff_id = $1 where id = $2", [fx.tsec, fx.s1.responsibility_assignments]),
      ).toBe("responsibility_moves");
      expect(
        await hintOf(ADM, "update responsibility_assignments set code = 'co_class_teacher' where id = $1", [fx.s1.responsibility_assignments]),
      ).toBe("responsibility_moves");
      expect(
        await hintOf(ADM, "update responsibility_assignments set section_id = null where id = $1", [fx.s1.responsibility_assignments]),
      ).toBe("responsibility_moves");
      // A Section may have a co-class teacher beside its Class teacher, and a
      // second Class teacher; Rahat has no "exactly one" rule.
      const ok = await asUser(ADM, (c) =>
        c.query(
          `insert into responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values
             ($1, $2, 'co_class_teacher', $3, '2026-04-01'), ($1, $2, 'class_teacher', $3, '2026-04-01')`,
          [S1, fx.tsec, fx.s1.sectionA],
        ),
      );
      expect(ok.rowCount).toBe(2);
      // Ending one: the row stays, dated.
      const ended = await asUser(ADM, (c) =>
        c.query<{ valid_to: string }>(
          "update responsibility_assignments set valid_to = '2026-09-30' where id = $1 returning valid_to::text",
          [fx.s1.responsibility_assignments],
        ),
      );
      expect(one(ended).valid_to).toBe("2026-09-30");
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

    it("teaches_group: true for the teacher with an open assignment, false for everyone else and across the wall", async () => {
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
          class_id: s.clsPriB,
          student_id: s.stuPriB,
          day: "2026-05-02",
          division: "primary",
        }),
        await seedEvent("attendance", s.attSec, "attendance.recorded", {
          class_id: s.clsSec,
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
        // markAllPresent's event: entity_type 'class', which the old policy left
        // school-wide readable. That widest case is closed too.
        await seedEvent("class", s.clsSec, "attendance.bulk_present", {
          class_id: s.clsSec,
          day: "2026-05-02",
          count: 3,
        }),
      );
    });

    it("every seeded identity — every role, both divisions, both schools — reads zero events", async () => {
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

  // ── documents + document_links: school-scoped evidence & provenance edges ───
  it("a member reads their school's documents, never another school's", async () => {
    const ids = await visibleIds(P1, "documents");
    expect(ids).toContain(s.docS1);
    expect(ids).not.toContain(s.docS2);
    const p2 = await visibleIds(P2, "documents");
    expect(p2).toContain(s.docS2);
    expect(p2).not.toContain(s.docS1);
  });

  it("a member can add a document to their own school but not another (WITH CHECK)", async () => {
    const ok = await asUser(P1, (c) =>
      c.query(
        `insert into documents (school_id, storage_path, content_hash) values ($1, 'p', 'h-new-1')`,
        [S1],
      ),
    );
    expect(ok.rowCount).toBe(1);
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into documents (school_id, storage_path, content_hash) values ($1, 'p', 'h-new-2')`,
          [S2],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a document_link can cite a document in its own school, never another's (composite FK)", async () => {
    // Own-school link: school_id + document_id agree → allowed.
    const ok = await asUser(P1, (c) =>
      c.query(
        `insert into document_links (school_id, document_id, entity_type, entity_id)
         values ($1, $2, 'student', $3)`,
        [S1, s.docS1, s.stuPriA],
      ),
    );
    expect(ok.rowCount).toBe(1);
    // Cross-school: own school_id but school 2's document → (docS2, S1) has no
    // parent in documents(id, school_id) → composite FK rejects it.
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into document_links (school_id, document_id, entity_type, entity_id)
           values ($1, $2, 'student', $3)`,
          [S1, s.docS2, s.stuPriA],
        ),
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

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
  it("staff read their school's verification tasks, never another school's", async () => {
    const p1 = await visibleIds(P1, "verification_tasks");
    expect(p1).toContain(s.vtS1);
    expect(p1).not.toContain(s.vtS2);
    // teachers see the queue too (school-wide staff read; the office/principal
    // gate on the queue UI is an action-layer rule, not the wall)
    expect(await visibleIds(TPRI, "verification_tasks")).toContain(s.vtS1);
    const p2 = await visibleIds(P2, "verification_tasks");
    expect(p2).toContain(s.vtS2);
    expect(p2).not.toContain(s.vtS1);
  });

  it("a parent staff row reads no verification tasks (Phase-2 adds the parent-target path)", async () => {
    expect(await visibleIds(PAR, "verification_tasks")).toHaveLength(0);
  });

  it("any staff role can raise a doubt in their school; a parent cannot; WITH CHECK blocks cross-school", async () => {
    // Triage runs as the capturer — a teacher's capture must be able to write
    // its own exception tasks.
    const ok = await asUser(TPRI, (c) =>
      c.query(
        `insert into verification_tasks (school_id, document_id, reason)
         values ($1, $2, 'no_key')`,
        [S1, s.docS1],
      ),
    );
    expect(ok.rowCount).toBe(1);
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into verification_tasks (school_id, document_id, reason)
           values ($1, $2, 'no_key')`,
          [S2, s.docS2],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
    await expect(
      asUser(PAR, (c) =>
        c.query(
          `insert into verification_tasks (school_id, document_id, reason)
           values ($1, $2, 'no_key')`,
          [S1, s.docS1],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("resolving a task is privileged: a teacher's update matches nothing, office resolves", async () => {
    const teacherTry = await asUser(TPRI, (c) =>
      c.query(
        `update verification_tasks set status = 'resolved', resolved_at = now() where id = $1`,
        [s.vtS1],
      ),
    );
    expect(teacherTry.rowCount).toBe(0);

    const officeTry = await asUser(OFF, (c) =>
      c.query(
        `update verification_tasks
         set status = 'resolved', resolved_at = now(),
             resolved_by = (select id from staff where user_id = $2)
         where id = $1`,
        [s.vtS1, OFF],
      ),
    );
    expect(officeTry.rowCount).toBe(1);
  });

  it("a raised doubt is never erased — DELETE is revoked for every app role", async () => {
    await expect(
      asUser(P1, (c) => c.query(`delete from verification_tasks where id = $1`, [s.vtS1])),
    ).rejects.toThrow(/permission denied/i);
  });

  it("a task can cite only its own school's document (composite FK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into verification_tasks (school_id, document_id, reason)
           values ($1, $2, 'no_key')`,
          [S1, s.docS2],
        ),
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  // ── student_claims: the value-claims store (sticky notes, ADR 0012) ─────────
  it("staff read their school's value claims, never another school's; parents read none", async () => {
    const p1 = await visibleIds(P1, "student_claims");
    expect(p1).toContain(s.scPriA);
    expect(p1).not.toContain(s.scS2);
    expect(await visibleIds(TSEC, "student_claims")).toContain(s.scPriA); // school-wide staff read (ADR 0011 shape)
    expect(await visibleIds(PAR, "student_claims")).toHaveLength(0);
  });

  it("claim writes follow the division rule: a teacher writes her division only", async () => {
    const ok = await asUser(TPRI, (c) =>
      c.query(
        `insert into student_claims (school_id, student_id, division, field, value, source)
         values ($1, $2, 'primary', 'mother_name', 'Sunita', 'document')`,
        [S1, s.stuPriA],
      ),
    );
    expect(ok.rowCount).toBe(1);
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into student_claims (school_id, student_id, division, field, value, source)
           values ($1, $2, 'secondary', 'mother_name', 'Sunita', 'document')`,
          [S1, s.stuSec],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a sticky note is never deleted — DELETE is revoked; supersede is a status flip", async () => {
    await expect(
      asUser(P1, (c) => c.query(`delete from student_claims where id = $1`, [s.scPriA])),
    ).rejects.toThrow(/permission denied/i);
    const flip = await asUser(P1, (c) =>
      c.query(`update student_claims set status = 'superseded' where id = $1`, [s.scPriA]),
    );
    expect(flip.rowCount).toBe(1);
  });

  it("the confirm floor (7a): a claim cannot be born or flipped 'confirmed' with a forged verifier", async () => {
    // Forged attribution: TPRI names the PRINCIPAL as verifier → refused below RLS.
    const p1StaffId = one(
      await client.query<{ id: string }>(`select id from staff where user_id = $1`, [P1]),
    ).id;
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `insert into student_claims (school_id, student_id, division, field, value, status, verified_by, verified_at)
           values ($1, $2, 'primary', 'father_name', 'X', 'confirmed', $3, now())`,
          [S1, s.stuPriA, p1StaffId],
        ),
      ),
    ).rejects.toThrow(/confirm_floor/i);
    await expect(
      asUser(TPRI, (c) =>
        c.query(
          `update student_claims set status = 'confirmed', verified_by = $2, verified_at = now()
           where id = $1`,
          [s.scPriA, p1StaffId],
        ),
      ),
    ).rejects.toThrow(/confirm_floor/i);
  });

  it("the confirm floor: confirming as YOURSELF works; a confirmed claim is then frozen except supersession", async () => {
    await client.query("begin");
    try {
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: OFF, role: "authenticated" }),
      ]);
      const confirm = await client.query(
        `update student_claims
         set status = 'confirmed',
             verified_by = (select id from staff where user_id = $2),
             verified_at = now()
         where id = $1`,
        [s.scPriA, OFF],
      );
      expect(confirm.rowCount).toBe(1);

      await client.query("savepoint sp");
      await expect(
        client.query(`update student_claims set value = 'REWRITTEN' where id = $1`, [s.scPriA]),
      ).rejects.toThrow(/confirm_floor/i);
      await client.query("rollback to savepoint sp");

      // Supersession stays open — the sticky-note lifecycle.
      const supersede = await client.query(
        `update student_claims set status = 'superseded' where id = $1`,
        [s.scPriA],
      );
      expect(supersede.rowCount).toBe(1);
    } finally {
      await client.query("rollback");
    }
  });

  it("the confirm floor: fresh unconfirmed claims cannot carry verification; guardian verification is Phase 2", async () => {
    const offStaffId = one(
      await client.query<{ id: string }>(`select id from staff where user_id = $1`, [OFF]),
    ).id;
    await expect(
      asUser(OFF, (c) =>
        c.query(
          `insert into student_claims (school_id, student_id, division, field, value, verified_by)
           values ($1, $2, 'primary', 'father_name', 'X', $3)`,
          [S1, s.stuPriA, offStaffId],
        ),
      ),
    ).rejects.toThrow(/confirm_floor/i);
    await expect(
      asUser(OFF, (c) =>
        c.query(
          `insert into student_claims (school_id, student_id, division, field, value, verified_by_guardian)
           values ($1, $2, 'primary', 'father_name', 'X', $3)`,
          [S1, s.stuPriA, s.gdnS1],
        ),
      ),
    ).rejects.toThrow(/confirm_floor/i);
  });

  it("the confirm floor: the staff verifier is school-pinned (composite FK)", async () => {
    // Below RLS: even the owner cannot record a verifier from another school.
    const p2StaffId = one(
      await client.query<{ id: string }>(`select id from staff where user_id = $1`, [P2]),
    ).id;
    await client.query("begin");
    try {
      await expect(
        client.query(
          `insert into student_claims (school_id, student_id, division, field, value, verified_by, verified_at, status)
           values ($1, $2, 'primary', 'father_name', 'X', $3, now(), 'confirmed')`,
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
          `insert into student_claims (school_id, student_id, division, field, value, status)
           values ($1, $2, 'primary', 'father_name', 'X', 'bogus')`,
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
          `insert into student_claims (school_id, student_id, division, field, value, verified_by_guardian)
           values ($1, $2, 'primary', 'father_name', 'X', $3)`,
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

  const COMMIT_SQL = `select public.commit_document_identity(
    $1, $2, $3, $4, $5, $6, $7::jsonb, $8
  ) as r`;

  function commitArgs(over: {
    mode?: string;
    studentId?: string | null;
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
      over.division ?? "primary",
      JSON.stringify(over.fields ?? COMMIT_FIELDS),
      over.admissionNormalized === undefined ? "ADM-777" : over.admissionNormalized,
    ];
  }

  it("a teacher commits a clean new student in her division — every row lands in one transaction", async () => {
    await asUser(TPRI, async (c) => {
      const res = await c.query<{ r: Record<string, unknown> }>(COMMIT_SQL, commitArgs());
      const r = one(res).r;
      expect(r.outcome).toBe("committed");
      expect(r.created).toBe(true);
      const studentId = r.student_id as string;

      const stu = one(
        await c.query(
          `select division, source, entered_via, verified_by, verified_at, date_of_birth::text as dob
           from students where id = $1`,
          [studentId],
        ),
      );
      expect(stu.division).toBe("primary");
      expect(stu.source).toBe("document");
      expect(stu.entered_via).toBe("ingestion_commit");
      expect(stu.verified_by).toBeNull(); // invariant 7a: the pipeline never mints "verified"
      expect(stu.verified_at).toBeNull();
      expect(stu.dob).toBe("2017-03-09");

      const registry = await c.query(
        `select student_id from identity_claims where school_id = $1 and claim_type = 'admission_no' and value = 'ADM-777'`,
        [S1],
      );
      expect(registry.rows.map((x) => x.student_id)).toEqual([studentId]);

      const claims = await c.query(
        `select field, status, source_region from student_claims where student_id = $1 order by field`,
        [studentId],
      );
      expect(claims.rows.map((x) => x.field)).toEqual([
        "admission_no",
        "date_of_birth",
        "father_name",
        "full_name",
      ]);
      expect(claims.rows.every((x) => x.status === "unconfirmed")).toBe(true);
      expect(claims.rows.find((x) => x.field === "full_name")?.source_region).toBeTruthy();

      const links = await c.query(
        `select entity_id from document_links where document_id = $1 and entity_type = 'student'`,
        [s.docStagedS1],
      );
      expect(links.rows.map((x) => x.entity_id)).toEqual([studentId]);

      const doc = one(
        await c.query(`select extraction_status, commit_key from documents where id = $1`, [
          s.docStagedS1,
        ]),
      );
      expect(doc.extraction_status).toBe("committed");
      expect(doc.commit_key).toBe(s.docStagedS1);

      // The ledger is write-only through the API (20260801220000 revoked SELECT
      // on events from authenticated), so this assertion — about what the RPC
      // WROTE, not about what a teacher may read — drops to the owner role for
      // the read and returns to `authenticated` immediately after, still inside
      // the same uncommitted transaction where the RPC's rows live.
      await c.query("reset role");
      const events = await c.query(
        `select action, payload from events where source_document_id = $1 and action in ('document.committed','student.created')`,
        [s.docStagedS1],
      );
      await c.query("set local role authenticated");
      const actions = events.rows.map((x) => x.action).sort();
      expect(actions).toEqual(["document.committed", "student.created"]);
      const committedPayload = events.rows.find((x) => x.action === "document.committed")!
        .payload as Record<string, unknown>;
      // ingestion event: non-PII — ids/counts/mode only, never the child's name
      expect(JSON.stringify(committedPayload)).not.toContain("NEW CHILD");
      expect(committedPayload.mode).toBe("new");
    });
  });

  it("a teacher outside her division cannot commit — and NOTHING persists (atomicity)", async () => {
    await client.query("begin");
    try {
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: TPRI, role: "authenticated" }),
      ]);
      await client.query("savepoint sp");
      await expect(
        client.query(COMMIT_SQL, commitArgs({ division: "secondary" })),
      ).rejects.toThrow(/row-level security/i);
      await client.query("rollback to savepoint sp");

      const doc = one(
        await client.query(`select extraction_status from documents where id = $1`, [
          s.docStagedS1,
        ]),
      );
      expect(doc.extraction_status).toBe("staged"); // the flip rolled back with everything else
      const stu = await client.query(
        `select count(*)::int as n from students where full_name = 'NEW CHILD'`,
      );
      expect(one(stu).n).toBe(0);
    } finally {
      await client.query("rollback");
    }
  });

  it("the office role commits school-wide — any division", async () => {
    await asUser(OFF, async (c) => {
      const res = await c.query<{ r: Record<string, unknown> }>(
        COMMIT_SQL,
        commitArgs({ division: "secondary" }),
      );
      expect(one(res).r.outcome).toBe("committed");
    });
  });

  it("a second commit of the same document is a calm idempotent no-op", async () => {
    await asUser(OFF, async (c) => {
      const first = one(await c.query<{ r: Record<string, unknown> }>(COMMIT_SQL, commitArgs()));
      expect(first.r.outcome).toBe("committed");
      const second = one(await c.query<{ r: Record<string, unknown> }>(COMMIT_SQL, commitArgs()));
      expect(second.r.outcome).toBe("already_committed");
      expect(second.r.idempotent).toBe(true);
      const links = await c.query(
        `select count(*)::int as n from document_links where document_id = $1`,
        [s.docStagedS1],
      );
      expect(one(links).n).toBe(1);
      const students = await c.query(
        `select count(*)::int as n from students where full_name = 'NEW CHILD'`,
      );
      expect(one(students).n).toBe(1);
    });
  });

  it("the register alarm: a number already claimed by another student aborts the whole commit", async () => {
    await client.query("begin");
    try {
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: OFF, role: "authenticated" }),
      ]);
      await client.query("savepoint sp");
      // icPriA already claims 'ADM-1' for stuPriA — committing a NEW student
      // with the same number must raise, not silently share the number.
      const fields = {
        ...COMMIT_FIELDS,
        admission_no: { ...COMMIT_FIELDS.admission_no, value: "ADM-1" },
      };
      await expect(
        client.query(COMMIT_SQL, commitArgs({ fields, admissionNormalized: "ADM-1" })),
      ).rejects.toThrow(/register_conflict/i);
      await client.query("rollback to savepoint sp");

      const doc = one(
        await client.query(`select extraction_status from documents where id = $1`, [
          s.docStagedS1,
        ]),
      );
      expect(doc.extraction_status).toBe("staged");
      expect(
        one(
          await client.query(
            `select count(*)::int as n from students where full_name = 'NEW CHILD'`,
          ),
        ).n,
      ).toBe(0);
    } finally {
      await client.query("rollback");
    }
  });

  it("attach mode enriches the existing student — claims + provenance, no new row, null-only column fill", async () => {
    await asUser(TPRI, async (c) => {
      const before = one(
        await c.query(`select count(*)::int as n from students where school_id = $1`, [S1]),
      ).n;
      const fields = {
        ...COMMIT_FIELDS,
        admission_no: { ...COMMIT_FIELDS.admission_no, value: "ADM-1" },
      };
      const res = one(
        await c.query<{ r: Record<string, unknown> }>(
          COMMIT_SQL,
          commitArgs({ mode: "attach", studentId: s.stuPriA, division: null, fields, admissionNormalized: "ADM-1" }),
        ),
      );
      expect(res.r.outcome).toBe("committed");
      expect(res.r.created).toBe(false);
      expect(res.r.student_id).toBe(s.stuPriA);

      const after = one(
        await c.query(`select count(*)::int as n from students where school_id = $1`, [S1]),
      ).n;
      expect(after).toBe(before); // corroboration merges — no duplicate child

      const stu = one(
        await c.query(
          `select full_name, date_of_birth::text as dob from students where id = $1`,
          [s.stuPriA],
        ),
      );
      expect(stu.full_name).toBe("Pri A"); // never overwritten
      expect(stu.dob).toBe("2017-03-09"); // filled from null only

      const claims = await c.query(
        `select count(*)::int as n from student_claims where student_id = $1 and source_document_id = $2`,
        [s.stuPriA, s.docStagedS1],
      );
      expect(one(claims).n).toBeGreaterThan(0);
    });
  });

  it("an ungrounded document value is refused by the function itself (belt below triage)", async () => {
    await asUser(OFF, async (c) => {
      const fields = {
        ...COMMIT_FIELDS,
        father_name: { ...COMMIT_FIELDS.father_name, grounded: false },
      };
      await expect(c.query(COMMIT_SQL, commitArgs({ fields }))).rejects.toThrow(/ungrounded/i);
    });
  });

  it("a parent staff row cannot commit (RLS walls hold below the policy layer)", async () => {
    await asUser(PAR, async (c) => {
      await expect(c.query(COMMIT_SQL, commitArgs())).rejects.toThrow(
        /row-level security|not_member/i,
      );
    });
  });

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
      ["identity_claims", s.icPriA, s.icS2],
    ];
    for (const [table, ownKey, otherKey] of cases) {
      const ids = await visibleIds(P1, table);
      expect(ids, `P1 should see ${table} ${ownKey}`).toContain(ownKey);
      expect(ids, `P1 should NOT see ${table} ${otherKey}`).not.toContain(otherKey);
    }
  });

  it("a primary teacher sees primary enrollments & identity_claims, not secondary", async () => {
    const enr = await visibleIds(TPRI, "enrollments");
    expect(enr).toContain(s.enrPriA);
    expect(enr).not.toContain(s.enrSec);
    const ic = await visibleIds(TPRI, "identity_claims");
    expect(ic).toContain(s.icPriA);
    expect(ic).not.toContain(s.icSec);
  });

  it("a guardian entity is school-wide visible to any staff member (not division-scoped)", async () => {
    // A secondary teacher (TSEC) still sees the school's guardian entities.
    expect(await visibleIds(TSEC, "guardians")).toContain(s.gdnS1);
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

  it("every staff role can read the school's guardians (the SELECT role list)", async () => {
    // One assertion per element of the SELECT array — office and counselor
    // included, so narrowing that list further can't slip through unnoticed.
    for (const uid of [P1, OFF, CNS, TPRI, TSEC] as const) {
      expect(
        await visibleIds(uid, "guardians"),
        `user ${uid} must read the school's guardians`,
      ).toContain(s.gdnS1);
    }
  });

  it("principal, office and counselor keep the guardian write (the privileged-commit roles)", async () => {
    // Each privileged role against BOTH write policies, so dropping any one of
    // the three from the insert or the update array fails here.
    for (const uid of [P1, OFF, CNS] as const) {
      const ins = await asUser(uid, (c) =>
        c.query(
          `insert into guardians (school_id, full_name) values ($1, 'New Parent')`,
          [S1],
        ),
      );
      expect(ins.rowCount, `user ${uid} must insert a guardian`).toBe(1);
      const upd = await asUser(uid, (c) =>
        c.query("update guardians set phone = '9222222222' where id = $1", [s.gdnS1]),
      );
      expect(upd.rowCount, `user ${uid} must update a guardian`).toBe(1);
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
      // stuPriB is GPAR2's child, in GPAR's own school and division. The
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
        "documents",
        "verification_tasks",
        "student_claims",
        "enrollments",
        "identity_claims",
        "student_health",
        "classes",
        "assessments",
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
      const stuDel = await asUser(GPAR, (c) =>
        c.query("delete from students where id = $1", [s.stuPriA]),
      );
      expect(stuDel.rowCount).toBe(0);
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into students (school_id, division, full_name)
             values ($1, 'primary', 'Smuggled Child')`,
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
            `insert into student_guardians (school_id, student_id, guardian_id, division)
             values ($1, $2, $3, 'primary')`,
            [S1, s.stuPriB, s.gdnS1],
          ),
        ),
      ).rejects.toThrow(
        /row-level security|only principal or office may link a child to a guardian carrying a login/i,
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
            `insert into marks (school_id, assessment_id, student_id, division, obtained_marks, status)
             values ($1, $2, $3, 'primary', 100, 'submitted')`,
            [S1, s.asmPriA, s.stuPriA],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
      await expect(
        asUser(GPAR, (c) =>
          c.query(
            `insert into student_claims (school_id, student_id, division, field, value, source)
             values ($1, $2, 'primary', 'father_name', 'Parent Typed', 'staff')`,
            [S1, s.stuPriA],
          ),
        ),
      ).rejects.toThrow(/row-level security/i);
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
        asUser(P1, (c) =>
          c.query(
            `insert into guardians (school_id, full_name, user_id) values ($1, 'Duplicate', $2)`,
            [S1, GPAR2],
          ),
        ),
      ).rejects.toThrow(/duplicate key|guardians_user_school_key/i);

      // Many UNLINKED guardians remain fine — the index is partial, and every
      // guardian is unlinked until the school creates their account.
      const ins = await asUser(P1, (c) =>
        c.query(`insert into guardians (school_id, full_name) values ($1, 'No Login Yet')`, [S1]),
      );
      expect(ins.rowCount).toBe(1);
    });

    it("the parent policies are ADDITIVE — the staff read surface is unchanged", async () => {
      // The new leg must not have narrowed anything: every staff role still
      // reads BOTH school-1 guardian rows (including the one carrying a login),
      // and still reads none of school 2's.
      for (const uid of [P1, OFF, CNS, TPRI, TSEC] as const) {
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

          // The school's own write, through guardians_update_privileged — the
          // same policy and the same predicate the action uses.
          await claimsAs(P1);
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
          await claimsAs(P1);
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
          await claimsAs(P1);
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

          await claimsAs(P1);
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
    // schools, classes and enrollments all gate on is_member(), which a parent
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
        expect(await displayFor(GPAR)).toEqual([
          {
            student_id: s.stuPriA,
            school_id: S1,
            school_name: "School One",
            class_label: "Class 3A",
          },
        ]);
      });

      it("gives a multi-school parent both children, each with its own school's name", async () => {
        // The row that carries the whole reason this function exists: two
        // children, two schools, and a switcher that must be able to tell them
        // apart. stuPriB has no enrollment — a child between enrolments still
        // appears, with a null class.
        expect(await displayFor(GPAR2)).toEqual(
          [
            {
              student_id: s.stuPriB,
              school_id: S1,
              school_name: "School One",
              class_label: null,
            },
            {
              student_id: s.stuS2,
              school_id: S2,
              school_name: "School Two",
              class_label: "Class 3A",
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
    // gates on is_member() and stays closed to a parent (the scope-limit test
    // above still asserts zero rows); this definer function is the one door,
    // it opens on is_guardian_of() and nothing else, and it never carries
    // attendance.notes, which is the teacher's note about the child.
    describe("parent_child_attendance — a parent reads their own child's register", () => {
      type AttendanceRow = {
        day: string;
        status: string;
        class_label: string;
        section: string | null;
        subject: string;
        grade: number | null;
        academic_year: string;
      };

      const SQL =
        "select day::text, status, class_label, section, subject, grade, academic_year from public.parent_child_attendance($1)";

      const attendanceFor = async (userId: string, studentId: string) =>
        (await asUser(userId, (c) => c.query<AttendanceRow>(SQL, [studentId]))).rows;

      it("returns the caller's own child's rows, with the class they were marked in", async () => {
        expect(await attendanceFor(GPAR, s.stuPriA)).toEqual([
          {
            day: "2026-05-01",
            status: "present",
            class_label: "Class 3A",
            section: null,
            subject: "Math",
            grade: 3,
            academic_year: "2026-27",
          },
        ]);
      });

      it("returns exactly seven columns, and none of them is the teacher's note", async () => {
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
          ]);
          expect(res.rows).toHaveLength(1);
          expect(JSON.stringify(res.rows)).not.toContain("STAFF-ONLY-NOTE");
        } finally {
          await client.query("rollback");
        }
      });

      it("gives nothing for another family's child in the same school and division", async () => {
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

      it("keeps last year's attendance when last year's class is archived", async () => {
        // A finished year's class is archived; the child's record of that year
        // is still theirs.
        await client.query("begin");
        try {
          await client.query("update classes set archived_at = now() where id = $1", [
            s.clsPriA,
          ]);
          await client.query("set local role authenticated");
          await client.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: GPAR, role: "authenticated" }),
          ]);
          expect((await client.query(SQL, [s.stuPriA])).rows).toHaveLength(1);
        } finally {
          await client.query("rollback");
        }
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
        // The service role is the only caller that gets an answer at all, and
        // it reaches this function from one place: the admin client inside
        // createParentAccount.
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
      const REFUSED = /only principal or office may change guardians\.user_id/i;

      // An UNLINKED school-1 guardian — every seeded guardian already holds a
      // login, and the link direction needs a row with none. Inserted on the
      // owner connection BEFORE the session drops to `authenticated`, so the
      // seeding is not itself under test, and rolled back with the case.
      const withUnlinkedGuardian = async (
        uid: string,
        fn: (guardianId: string) => Promise<void>,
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
          await client.query("set local role authenticated");
          await claimsAs(uid);
          await fn(row.id);
        } finally {
          await client.query("rollback");
        }
      };

      it("a counselor cannot stamp a login onto a guardian row — the link half", async () => {
        // The higher-stakes direction, and the one the action's role list never
        // sees. P2 is school 2's principal: an account with no connection to
        // this family, exactly what a mistyped address or a malicious clerk
        // reaches for. Linking it would give that login parent-read of a school-1
        // child's register entry, with nothing in the ledger to show it.
        await withUnlinkedGuardian(CNS, async (guardianId) => {
          await expect(
            client.query(
              `update guardians set user_id = $1 where id = $2 and school_id = $3`,
              [P2, guardianId, S1],
            ),
          ).rejects.toThrow(REFUSED);
        });
      });

      it("a counselor cannot clear a login either — the unlink half", async () => {
        // unlinkParentAccount refuses a counselor in application code and says
        // in a comment that the database is looser than its role list. This is
        // that refusal one layer down, where it holds even when the action is
        // bypassed entirely.
        await client.query("begin");
        try {
          await client.query("set local role authenticated");
          await claimsAs(CNS);
          await expect(
            client.query(
              `update guardians set user_id = null where id = $1 and school_id = $2`,
              [s.gdnS1, S1],
            ),
          ).rejects.toThrow(REFUSED);
        } finally {
          await client.query("rollback");
        }
      });

      it("principal and office keep both directions — the action's own path still works", async () => {
        // The write createParentAccount and unlinkParentAccount actually make,
        // through the caller's own RLS session. If the trigger broke this, the
        // fix would have closed the bypass by closing the feature.
        for (const uid of [P1, OFF] as const) {
          await withUnlinkedGuardian(uid, async (guardianId) => {
            const linked = await client.query(
              `update guardians set user_id = $1
                where id = $2 and school_id = $3 and user_id is null`,
              [P2, guardianId, S1],
            );
            expect(linked.rowCount, `user ${uid} must link a login`).toBe(1);
          });

          await client.query("begin");
          try {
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
        // P2 holds principal, so the trigger's own role check would pass. What
        // stops them is guardians_update_privileged's is_member() leg, which
        // filters the row out before the trigger ever sees it — so the failure
        // mode here is zero rows matched, not a raised refusal. Re-proven now
        // that a trigger sits in the same path.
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

      it("an ordinary guardian edit is untouched — every role the policy admits, counselor included", async () => {
        // The trigger is additive: it must not have narrowed the policy it sits
        // behind. The subject is gdnS1, a guardian that HOLDS a login — the
        // sharper case, because the row the trigger cares about is still the
        // one being edited.
        for (const uid of [P1, OFF, CNS] as const) {
          const upd = await asUser(uid, (c) =>
            c.query(
              `update guardians set phone = '9333333333', full_name = 'Edited Parent'
                where id = $1`,
              [s.gdnS1],
            ),
          );
          expect(upd.rowCount, `user ${uid} must still edit a guardian`).toBe(1);
        }

        // Unchanged means unchanged in VALUE, not absent from the SET list: a
        // no-op write of the same login is an ordinary edit too, so a counselor
        // correcting a phone number is never refused for naming the column.
        const noop = await asUser(CNS, (c) =>
          c.query(
            `update guardians set phone = '9444444444', user_id = user_id where id = $1`,
            [s.gdnS1],
          ),
        );
        expect(noop.rowCount).toBe(1);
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
    describe("a login reaches a child only through principal or office (slice 1f)", () => {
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
        /only principal or office may create a guardian carrying a login/i;
      const REFUSED_LINK =
        /only principal or office may link a child to a guardian carrying a login/i;
      const REFUSED_UNLINK =
        /only principal or office may unlink a child from a guardian carrying a login/i;

      // The write that would do the damage. gdnS1 carries GPAR's login and today
      // guards stuPriA alone; pointing it at stuPriB hands GPAR a second child,
      // with no ledger entry and none of the 1b–1d gates consulted.
      const linkStuPriBToGdnS1 = (c: Client) =>
        c.query(
          `insert into student_guardians (school_id, student_id, guardian_id, division, relation)
           values ($1, $2, $3, 'primary', 'mother')`,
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

      it("a counselor still creates ordinary guardians — the gate did not narrow data entry", async () => {
        // A guardian WITHOUT a login is data entry, not an access grant, and
        // stays open to counselor exactly as guardians_insert_privileged wrote
        // it. If this case ever goes red, the gate is too wide.
        const plain = await asUser(CNS, (c) =>
          c.query(
            `insert into guardians (school_id, full_name, phone)
             values ($1, 'Ordinary Parent', '9555555555')`,
            [S1],
          ),
        );
        expect(plain.rowCount).toBe(1);

        // Naming the column is not the same as setting it — 1e's "the rule is
        // about the VALUE, not the SET list" in its INSERT form.
        const explicitNull = await asUser(CNS, (c) =>
          c.query(
            `insert into guardians (school_id, full_name, user_id)
             values ($1, 'Ordinary Parent Two', null)`,
            [S1],
          ),
        );
        expect(explicitNull.rowCount).toBe(1);
      });

      it("a counselor cannot link a child to a guardian that carries a login", async () => {
        // Statement two of the two-statement route. Even with the guardian row
        // already in place, the counselor cannot be the one who points it at a
        // child.
        await expect(asUser(CNS, linkStuPriBToGdnS1)).rejects.toThrow(REFUSED_LINK);
      });

      it("a teacher in division cannot link a child to a guardian that carries a login", async () => {
        // The variant that reaches furthest and needs no guardian INSERT at all.
        // TPRI is assigned a PRIMARY class and stuPriB is a primary student, so
        // student_guardians_school_scope's in_division leg admits her — she is
        // INSIDE the policy, and the policy was the only thing ever checked
        // here. One INSERT and GPAR reads another family's child.
        await expect(asUser(TPRI, linkStuPriBToGdnS1)).rejects.toThrow(REFUSED_LINK);

        // The outcome, not merely the error: GPAR still sees exactly one child.
        expect(await visibleIds(GPAR, "students")).toEqual([s.stuPriA]);
      });

      it("a teacher in division still links children to guardians with no login — roster work is untouched", async () => {
        // The ordinary case this gate must never touch: a teacher recording who
        // a child's parent is. No login on that guardian row means no account
        // gains anything, so nothing here is an access grant.
        await seededAs(TPRI, noLoginGuardian, async (guardianId) => {
          const linked = await client.query(
            `insert into student_guardians (school_id, student_id, guardian_id, division, relation)
             values ($1, $2, $3, 'primary', 'mother')`,
            [S1, s.stuPriB, guardianId],
          );
          expect(linked.rowCount).toBe(1);
        });

        // And editing an existing link is untouched too — including a link that
        // points at a guardian who DOES hold a login. Correcting the relation on
        // sgPriB changes nobody's access: the gate is about which child a login
        // reaches, never about the row's other columns.
        const relabelled = await asUser(TPRI, (c) =>
          c.query(
            `update student_guardians set relation = 'guardian', is_primary_contact = true
              where id = $1`,
            [s.sgPriB],
          ),
        );
        expect(relabelled.rowCount).toBe(1);
      });

      it("principal and office can do both — the act the school office owns still works", async () => {
        // createParentAccount's own role list, one layer down. If the gate broke
        // this, it would have closed the bypass by closing the feature.
        for (const uid of [P1, OFF] as const) {
          const created = await asUser(uid, (c) =>
            c.query(
              `insert into guardians (school_id, full_name, user_id)
               values ($1, 'New Parent', $2)`,
              [S1, P2],
            ),
          );
          expect(created.rowCount, `user ${uid} must create a linked guardian`).toBe(1);

          const linked = await asUser(uid, linkStuPriBToGdnS1);
          expect(linked.rowCount, `user ${uid} must link a login-carrying guardian`).toBe(1);
        }
      });

      it("another school's principal still cannot — the tenancy wall, with the triggers in the path", async () => {
        // P2 holds `principal`, so a role check on its own would wave both
        // writes through. What refuses them is the SCHOOL: has_role is asked
        // about school 1, where P2 holds nothing. And the policies are still the
        // wall underneath — the two no-login cases prove it, because there the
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
              `insert into student_guardians (school_id, student_id, guardian_id, division)
               values ($1, $2, $3, 'primary')`,
              [S1, s.stuPriB, guardianId],
            ),
          ).rejects.toThrow(/row-level security/i);
        });
      });

      it("repointing a link onto — or off — a login-carrying guardian is refused for counselor and teacher", async () => {
        // An UPDATE reaches both transitions an INSERT does. Repointing a link
        // ONTO a login-carrying guardian hands that account a child; repointing
        // one OFF takes a child away from an account that had it. 1e gates both
        // directions on the column, so the link gates both too.
        for (const uid of [CNS, TPRI] as const) {
          await seededAs(
            uid,
            async () => {
              const guardianId = await noLoginGuardian();
              return one(
                await client.query<{ id: string }>(
                  `insert into student_guardians (school_id, student_id, guardian_id, division)
                   values ($1, $2, $3, 'primary') returning id`,
                  [S1, s.stuPriB, guardianId],
                ),
              ).id;
            },
            async (linkId) => {
              await expect(
                client.query("update student_guardians set guardian_id = $1 where id = $2", [
                  s.gdnS1,
                  linkId,
                ]),
              ).rejects.toThrow(REFUSED_LINK);
            },
          );

          // The other direction: sgPriA is GPAR's only route to stuPriA, and
          // pointing it at a guardian with no login would quietly cut it.
          await seededAs(uid, noLoginGuardian, async (guardianId) => {
            await expect(
              client.query("update student_guardians set guardian_id = $1 where id = $2", [
                guardianId,
                s.sgPriA,
              ]),
            ).rejects.toThrow(REFUSED_UNLINK);
          });
        }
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
        /only principal or office may unlink a child from a guardian carrying a login/i;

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
            class_label: "Class 8A",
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
      it("no staff role may stamp a confirmation onto a link", async () => {
        // The confirm/deny functions are SECURITY DEFINER and bypass RLS, and
        // staff hold a live FOR ALL policy on this table — so authorship has to
        // be enforced BELOW both. Each role is handed a link its own policy leg
        // admits, so what refuses is the trigger and never a filtered row.
        const targets: Array<[string, string]> = [
          [CNS, s.sgSecPending],
          [P1, s.sgSecPending],
          [OFF, s.sgSecPending],
          [TSEC, s.sgSecPending],
          [TPRI, s.sgPriA],
        ];
        for (const [uid, link] of targets) {
          await expect(
            asUser(uid, (c) =>
              c.query(
                `update student_guardians set confirmed_at = now(), confirmed_by = $1
                  where id = $2`,
                [GPAR3, link],
              ),
            ),
            `user ${uid} must not forge a confirmation`,
          ).rejects.toThrow(REFUSED_CONFIRM);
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
          await expect(
            asUser(uid, (c) =>
              c.query(
                `update student_guardians set denied_at = now(), denied_by = $1
                  where id = $2`,
                [GPAR3, link],
              ),
            ),
            `user ${uid} must not forge a denial`,
          ).rejects.toThrow(REFUSED_DENIAL);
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
                   (school_id, student_id, guardian_id, division, relation, confirmed_at, confirmed_by)
                 values ($1, $2, $3, 'primary', 'mother', now(), $4)`,
                [S1, s.stuPriB, s.gdnS1, GPAR],
              ),
            ),
            `user ${uid} must not create a pre-confirmed link`,
          ).rejects.toThrow(REFUSED_PRESET);

          await expect(
            asUser(uid, (c) =>
              c.query(
                `insert into student_guardians
                   (school_id, student_id, guardian_id, division, relation, denied_at, denied_by)
                 values ($1, $2, $3, 'primary', 'mother', now(), $4)`,
                [S1, s.stuPriB, s.gdnS1, GPAR],
              ),
            ),
            `user ${uid} must not create a pre-denied link`,
          ).rejects.toThrow(REFUSED_PRESET);
        }
      });

      it("principal and office may CLEAR a confirmation, and clearing genuinely closes the read", async () => {
        // The school-side half of the wrong-link correction: the only write
        // staff hold on these four columns is back to null.
        for (const uid of [P1, OFF] as const) {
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

      it("a counselor and a teacher may not clear one", async () => {
        for (const uid of [CNS, TPRI] as const) {
          await expect(
            asUser(uid, (c) =>
              c.query(
                `update student_guardians set confirmed_at = null, confirmed_by = null
                  where id = $1`,
                [s.sgPriA],
              ),
            ),
            `user ${uid} must not clear a confirmation`,
          ).rejects.toThrow(REFUSED_CONFIRM);
        }
      });

      it("an ordinary link edit is untouched — the gate did not narrow roster work", async () => {
        // The additive test every gate in this family carries: a teacher
        // correcting the relation on a link still works, confirmation columns
        // unnamed and unchanged.
        const relabelled = await asUser(TSEC, (c) =>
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
          // same one createParentAccount uses.
          await claimsAs(P1);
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

          await claimsAs(P1);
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
              `insert into student_guardians (school_id, student_id, guardian_id, division)
               values ($1, $2, $3, 'primary') returning id`,
              [S1, s.stuPriB, guardianId],
            ),
          ).id;
        };

        it("a teacher in division still deletes an ordinary no-login link", async () => {
          // Roster work, untouched: a guardian with no login means no account
          // loses anything, so this is data entry rather than an access change.
          await client.query("begin");
          try {
            const linkId = await noLoginLink();
            await client.query("set local role authenticated");
            await claimsAs(TPRI);
            const del = await client.query(
              "delete from student_guardians where id = $1",
              [linkId],
            );
            expect(del.rowCount).toBe(1);
          } finally {
            await client.query("rollback");
          }
        });

        it("a teacher in division cannot delete a link to a guardian carrying a login", async () => {
          // The hole itself. TSEC is assigned the secondary class and
          // sgSecPending is a secondary link, so the policy's in_division leg
          // admits her — the policy was the only thing ever checked here.
          await expect(
            asUser(TSEC, (c) =>
              c.query("delete from student_guardians where id = $1", [s.sgSecPending]),
            ),
          ).rejects.toThrow(REFUSED_UNLINK);

          // The outcome, not merely the error: the link is still there.
          const row = await client.query(
            "select id from student_guardians where id = $1",
            [s.sgSecPending],
          );
          expect(row.rowCount).toBe(1);
        });

        it("a counselor cannot either — the role list is principal and office", async () => {
          await expect(
            asUser(CNS, (c) =>
              c.query("delete from student_guardians where id = $1", [s.sgPriA]),
            ),
          ).rejects.toThrow(REFUSED_UNLINK);
        });

        it("principal and office still can — correcting a wrong link is their act", async () => {
          for (const uid of [P1, OFF] as const) {
            const del = await asUser(uid, (c) =>
              c.query("delete from student_guardians where id = $1", [s.sgSecPending]),
            );
            expect(del.rowCount, `user ${uid} must delete a login-carrying link`).toBe(1);
          }
        });

        it("another school's principal still cannot — zero rows, not a raise", async () => {
          // P2 holds principal, so the trigger's role check would pass; what
          // stops them is the policy's is_member() leg, a layer above.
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

  it("an in-division teacher can still INSERT an identity claim (the RPC's capturer leg)", async () => {
    // commit_document_identity is security invoker, so a teacher capturing a
    // document writes her admission-number claim through the in_division leg of
    // the INSERT policy. If that leg were ever dropped, ingestion breaks here.
    const ins = await asUser(TPRI, (c) =>
      c.query(
        `insert into identity_claims (school_id, student_id, division, claim_type, value)
         values ($1, $2, 'primary', 'admission_no', 'ADM-TPRI-1')`,
        [S1, s.stuPriB],
      ),
    );
    expect(ins.rowCount).toBe(1);
  });

  it("a member sees none of another school's identity claims", async () => {
    const ids = await visibleIds(P2, "identity_claims");
    expect(ids).toContain(s.icS2);
    expect(ids).not.toContain(s.icPriA);
  });

  it("an out-of-division teacher sees no claim from the other division", async () => {
    // The mirror of the primary-teacher case above: TSEC holds only secondary
    // classes, so a PRIMARY student's admission number stays invisible to her.
    const ids = await visibleIds(TSEC, "identity_claims");
    expect(ids).toContain(s.icSec);
    expect(ids).not.toContain(s.icPriA);
  });

  it("cannot enroll a student into another school's class (composite FK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into enrollments (school_id, student_id, class_id, division, position)
           values ($1, $2, $3, 'primary', 99)`,
          [S1, s.stuPriA, s.clsS2], // own school_id, school-2 class ⇒ no parent
        ),
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it("cannot link a student to another school's guardian (composite FK)", async () => {
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into student_guardians (school_id, student_id, guardian_id, division)
           values ($1, $2, $3, 'primary')`,
          [S1, s.stuPriA, s.gdnS2],
        ),
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it("the same admission_no is unique within a school but allowed across schools", async () => {
    // icPriA (S1) and icS2 (S2) already share value 'ADM-1' — cross-school is fine.
    // A duplicate (claim_type, value) WITHIN school 1 is rejected.
    await expect(
      asUser(P1, (c) =>
        c.query(
          `insert into identity_claims (school_id, student_id, division, claim_type, value)
           values ($1, $2, 'primary', 'admission_no', 'ADM-1')`,
          [S1, s.stuPriB],
        ),
      ),
    ).rejects.toThrow(/unique|duplicate/i);
  });

  it("a primary teacher can open an enrollment for own school, not another (WITH CHECK)", async () => {
    const ok = await asUser(TPRI, (c) =>
      c.query(
        `insert into enrollments (school_id, student_id, class_id, division, position)
         values ($1, $2, $3, 'primary', 50)`,
        [S1, s.stuPriB, s.clsPriB],
      ),
    );
    expect(ok.rowCount).toBe(1);
  });

  // ── class_roster view: enrolled students, division-scoped (security invoker) ─
  it("class_roster shows a class's enrolled students, scoped by the viewer's division", async () => {
    // A primary teacher sees the primary roster (stuPriA, enrolled in clsPriA)
    // but not a secondary student.
    const tpri = await asUser(TPRI, (c) =>
      c.query<{ id: string }>("select id from class_roster"),
    );
    const ids = tpri.rows.map((r) => r.id);
    expect(ids).toContain(s.stuPriA);
    expect(ids).not.toContain(s.stuSec);
    // Cross-school: school 2's principal sees only school 2's roster.
    const p2 = await asUser(P2, (c) =>
      c.query<{ id: string }>("select id from class_roster"),
    );
    expect(p2.rows.map((r) => r.id)).toContain(s.stuS2);
    expect(p2.rows.map((r) => r.id)).not.toContain(s.stuPriA);
  });

  // ── THE golden-record headline: a student survives a section move ───────────
  it("a student keeps her marks when she moves to a new section", async () => {
    await client.query("begin");
    try {
      // stuPriA is enrolled in clsPriA (enrPriA) and has a mark (mrkPriA).
      // Move her: close the clsPriA enrollment, open a fresh one in clsPriB —
      // the durable students.id is unchanged.
      await client.query(
        "update enrollments set valid_to = '2026-06-01', status = 'transferred' where id = $1",
        [s.enrPriA],
      );
      await client.query(
        `insert into enrollments (school_id, student_id, class_id, division, position)
         values ($1, $2, $3, 'primary', 1)`,
        [S1, s.stuPriA, s.clsPriB],
      );
      // Her mark (keyed on student_id, not class) is untouched.
      const mark = await client.query("select id from marks where id = $1", [s.mrkPriA]);
      expect(mark.rows).toHaveLength(1);
      // She now appears in clsPriB's roster, and no longer in clsPriA's.
      const roster = await client.query<{ class_id: string }>(
        "select class_id from class_roster where id = $1",
        [s.stuPriA],
      );
      const classes = roster.rows.map((r) => r.class_id);
      expect(classes).toContain(s.clsPriB);
      expect(classes).not.toContain(s.clsPriA);
    } finally {
      await client.query("rollback");
    }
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

  it("a school's own vocab override extends its statuses, isolated per school", async () => {
    await client.query("begin");
    try {
      // School 1 adds a custom attendance status.
      await client.query(
        "insert into vocab (school_id, domain, code, label) values ($1, 'attendance_status', 'half_day', 'Half day')",
        [S1],
      );
      // School 1's attendance can use it…
      const ok = await client.query(
        "update attendance set status = 'half_day' where id = $1",
        [s.attPriA],
      );
      expect(ok.rowCount).toBe(1);
      // …but school 2's cannot — the override is school-1-only.
      await expect(
        client.query("update attendance set status = 'half_day' where id = $1", [s.attS2]),
      ).rejects.toThrow(/not a valid attendance_status/i);
    } finally {
      await client.query("rollback");
    }
  });

  // ── Positive controls + no-JWT floor ────────────────────────────────────────
  it("the principal can create a class in their own school", async () => {
    const res = await asUser(P1, (c) =>
      c.query(
        `insert into classes (school_id, name, subject, academic_year, grade, division)
         values ($1, 'New class', 'Science', '2026-27', 5, 'primary')`,
        [S1],
      ),
    );
    expect(res.rowCount).toBe(1);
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
  // explicit provisioning (createParentAccount for a parent today; school and
  // staff onboarding is the Rahat team's manual act). The testing-era trigger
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
