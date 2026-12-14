// Check 5 of the memory page plan on a real database (Harsh approved it on 14
// December 2026): "Every employee who opens Mrs Sharma's page sees her Classes,
// responsibilities and Part B lines, and never her pay, leave reasons or
// address." Who may read which row is the database's rule, so this runs the
// reads of lib/staff-page/read.ts as colleagues of the seeded teacher (Tarun
// Teacher Test, Class teacher of 4-A): another teacher and the office, who
// must reach all of his Part A, and none of his payslips or his leave; and a
// member of staff of another school, who reaches nothing. Part B's lines join
// this check with the plan's DB3, the table they live in.
//
// The local seed (supabase/seed.sql) replayed onto a fresh database after the
// real migrations, on the RLS suite's disposable server
// (scripts/school-import/test-database.ts). Self-skips when
// RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the CI job set it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { freshDatabase } from "@/scripts/school-import/test-database";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const SEED = readFileSync(join(process.cwd(), "supabase", "seed.sql"), "utf8");

const TARUN = "de000000-0000-4000-8000-0000000000b2";
const SUNITA_USER = "de000000-0000-4000-8000-000000000005";
const OFFICE_USER = "de000000-0000-4000-8000-000000000006";
const OTHER_SCHOOL_USER = "de000000-0000-4000-8000-000000000009";

/** What his page reads, row counts only: each of Part A's sources, and what must stay closed to colleagues. */
const READS = {
  staff: "select count(*)::int as n from staff where id = $1",
  teaching: "select count(*)::int as n from teaching_assignments where staff_id = $1",
  responsibilities: "select count(*)::int as n from responsibility_assignments where staff_id = $1",
  substitutions: "select count(*)::int as n from substitutions where staff_id = $1",
  payslips: "select count(*)::int as n from payslips where staff_id = $1",
  leave: "select count(*)::int as n from staff_leaves where staff_id = $1",
  absences: "select count(*)::int as n from staff_absences where staff_id = $1",
} as const;

dbDescribe("Tarun's page, opened by his colleagues on a real database", () => {
  let db: pg.Client;

  const count = async (sql: string, user: string | null) => {
    await db.query("begin");
    try {
      if (user) {
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
        await db.query("set local role authenticated");
      }
      return (await db.query<{ n: number }>(sql, [TARUN])).rows[0]!.n;
    } finally {
      await db.query("rollback");
    }
  };

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_staff_page");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query(SEED);
    // A day he is away, with its reason (unwell): what a colleague must never read.
    await db.query(
      `insert into staff_absences (school_id, staff_id, starts_on, ends_on, reason, reported_by, request_key, source)
       select school_id, id, current_date + 3, current_date + 3, 'unwell', id, gen_random_uuid(), 'self'
         from staff where id = $1`,
      [TARUN],
    );
  }, testLimit(300_000));

  afterAll(async () => {
    await db?.end();
  });

  it("Every employee who opens Mrs Sharma's page sees her Classes, responsibilities and Part B lines, and never her pay, leave reasons or address", async () => {
    // What is there, read with no rule in the way.
    expect(await count(READS.teaching, null)).toBeGreaterThan(0);
    expect(await count(READS.responsibilities, null)).toBeGreaterThan(0);
    expect(await count(READS.payslips, null)).toBeGreaterThan(0);
    expect(await count(READS.absences, null)).toBe(1);

    for (const colleague of [SUNITA_USER, OFFICE_USER]) {
      for (const part of ["staff", "teaching", "responsibilities", "substitutions"] as const) {
        expect(await count(READS[part], colleague), part).toBe(await count(READS[part], null));
      }
      for (const closed of ["payslips", "leave", "absences"] as const) {
        expect(await count(READS[closed], colleague), closed).toBe(0);
      }
    }
  });

  it("Staff of another school reach nothing of his page", async () => {
    for (const part of Object.keys(READS) as (keyof typeof READS)[]) {
      expect(await count(READS[part], OTHER_SCHOOL_USER), part).toBe(0);
    }
  });
});
