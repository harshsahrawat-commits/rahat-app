// The requests gate on the seeded dev school (lib/requests/gate.ts says what
// it measures): the local seed (supabase/seed.sql) replayed onto a fresh
// database after the real migrations, as `supabase db reset` replays it,
// then every row of the gate that needs no model, run as the school's own
// people, and rolled back. So a change that misroutes a request, lets
// someone read a conversation that is not theirs, or stops a cover request
// closing by the register fails CI before it merges.
//
// The same run on NextGen's full school is `npm run gate:requests` on the
// Mac (lib/requests/gate.live.test.ts).
//
// Runs on a database of its own on the RLS suite's disposable server
// (scripts/school-import/test-database.ts). Self-skips when
// RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the CI job set it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testLimit } from "@/lib/test-time";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { ACCESS_CASES, gateReport, KNOWN_FINDINGS, newFailures } from "./gate";
import { preparationCheck } from "./gate-preparation";
import { runRequestsGate } from "./gate-run";

vi.mock("server-only", () => ({}));

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const SEED = readFileSync(join(process.cwd(), "supabase", "seed.sql"), "utf8");

/** How many rows the tables the gate writes to hold, to show the run left the school as it was. */
const TOUCHED = ["requests", "request_recipients", "request_messages", "request_standing_answers", "attendance", "notices", "notice_recipients", "guardians", "student_guardians", "responsibility_assignments", "school_settings", "rahat_runs", "auth.users"];

dbDescribe("the requests gate on the seeded dev school", () => {
  let db: pg.Client;

  const snapshot = async () => {
    const out: Record<string, number> = {};
    for (const t of TOUCHED) out[t] = Number((await db.query<{ n: string }>(`select count(*) as n from ${t}`)).rows[0]!.n);
    out["staff with a sign-in"] = Number((await db.query<{ n: string }>("select count(*) as n from staff where user_id is not null")).rows[0]!.n);
    return out;
  };

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_requests_gate");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query(SEED);
    // NextGen's shape, which the seed lacks: a member of the support staff (a
    // driver) on the kind that never signs in. The gate must leave them off
    // Rahat, as the staff trigger insists.
    await db.query(
      `insert into staff (school_id, role, kind_id, full_name, joined_on)
       select k.school_id, 'custom', k.id, 'Dinesh Driver Test', '2024-01-15'
         from staff_kinds k join schools s on s.id = k.school_id
        where s.slug = 'dev-school' and k.built_in_key = 'support'`,
    );
    // The seed starts its Class teachers with the school year, so on 1 April
    // none has held a Section since before today and the gate could not try a
    // handover. That day alone, date them from the day before (#1737).
    await db.query(
      `update responsibility_assignments set valid_from = valid_from - 1
        where code = 'class_teacher' and valid_from = (now() at time zone 'Asia/Kolkata')::date
          and to_char(valid_from, 'MM-DD') = '04-01'`,
    );
  }, testLimit(300_000));

  afterAll(async () => {
    await db?.end();
  });

  it("passes every row that needs no model but the known findings, and leaves the school as it was", { timeout: testLimit(300_000) }, async () => {
    const before = await snapshot();
    const run = await runRequestsGate(db, { school: "dev-school", extraChecks: [preparationCheck()] });
    expect(newFailures(run.checks), gateReport(run)).toEqual([]);
    // A known finding that now passes was fixed: take its line out of KNOWN_FINDINGS.
    expect(run.checks.filter((c) => !c.passed).map((c) => c.id).sort()).toEqual(Object.keys(KNOWN_FINDINGS).sort());
    expect(run.misroutes).toEqual([]);
    expect(run.checks.filter((c) => c.row === "access").map((c) => c.id)).toEqual(ACCESS_CASES.map((c) => c.id));
    expect(run.figures.addressBooks).toBeGreaterThan(0);
    expect(await snapshot()).toEqual(before);
  });
});
