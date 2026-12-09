// Runs the real readMonthRegister() (month-register-read.ts) against a stand-in
// database that keeps the filters the read asks for (eq, in, lte, gte and the
// "no last day, or a last day on or after" or), so what it asks the database
// is under test, not only what it draws: a month that has not begun is
// refused, a child who joins after the month is left out, and the newest
// place's roll number stands (audit F-169; Harsh, 5 December 2026). What the
// person's sign-in may read at all is proven on a real Postgres in
// supabase/rls.integration.test.ts.

import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { parseMonth } from "./month-register";
import { readMonthRegister } from "./month-register-read";

const SCHOOL = "school-1";
const SEC_4A = "section-4a";
type Row = Record<string, unknown>;

const TABLES: Record<string, Row[]> = {
  sections: [{ id: SEC_4A, school_id: SCHOOL, name: "A", session_id: "session-1", class_levels: { id: "level-4", name: "Class 4", short_name: "4" } }],
  academic_sessions: [{ id: "session-1", school_id: SCHOOL, starts_on: "2026-04-01", ends_on: "2027-03-31" }],
  schools: [{ id: SCHOOL, name: "Test School" }],
  enrollments: [
    // Aarav's first place in 4-A, then a new roll number from 11 November.
    { id: "e1", school_id: SCHOOL, section_id: SEC_4A, student_id: "aarav", roll_no: "7", valid_from: "2026-04-01", valid_to: "2026-11-10", students: { full_name: "Aarav Test" } },
    { id: "e2", school_id: SCHOOL, section_id: SEC_4A, student_id: "aarav", roll_no: "3", valid_from: "2026-11-11", valid_to: null, students: { full_name: "Aarav Test" } },
    // Diya joins 4-A in December.
    { id: "e3", school_id: SCHOOL, section_id: SEC_4A, student_id: "diya", roll_no: "9", valid_from: "2026-12-01", valid_to: null, students: { full_name: "Diya Test" } },
    // Kabir left 4-A at the end of October.
    { id: "e4", school_id: SCHOOL, section_id: SEC_4A, student_id: "kabir", roll_no: "5", valid_from: "2026-04-01", valid_to: "2026-10-31", students: { full_name: "Kabir Test" } },
  ],
  attendance: [{ id: "a1", school_id: SCHOOL, section_id: SEC_4A, student_id: "aarav", day: "2026-11-02", status: "absent" }],
};

/** Keeps the rows the chain's filters keep; a maybeSingle() answers one row or none. */
function answer(table: string) {
  return (chain: CallRecord[]) => {
    let rows = TABLES[table] ?? [];
    for (const { method, args } of chain) {
      const [col, value] = args as [string, unknown];
      if (method === "eq") rows = rows.filter((r) => r[col] === value);
      if (method === "in") rows = rows.filter((r) => (value as unknown[]).includes(r[col]));
      if (method === "lte") rows = rows.filter((r) => String(r[col]) <= String(value));
      if (method === "gte") rows = rows.filter((r) => String(r[col]) >= String(value));
      if (method === "or") {
        const m = /^(\w+)\.is\.null,\1\.gte\.(.+)$/.exec(col);
        if (!m) throw new Error(`the stand-in does not know the filter ${col}`);
        rows = rows.filter((r) => r[m[1]!] === null || String(r[m[1]!]) >= m[2]!);
      }
    }
    return { data: chain.some((c) => c.method === "maybeSingle") ? (rows[0] ?? null) : rows };
  };
}

function database() {
  const responses = Object.fromEntries(
    ["sections", "academic_sessions", "schools", "enrollments", "attendance", "responsibility_assignments", "calendar_weeks", "calendar_days"].map((t) => [`${t}.select`, answer(t)]),
  );
  return createMockSupabase({ user: { id: "u1" }, responses }) as never;
}

const TODAY = "2026-11-20";

describe("what goes into 4-A's month attendance register, as the real read asks the database", () => {
  it("refuses December's register on 20 November, a month that has not begun", async () => {
    expect(await readMonthRegister(database(), SCHOOL, SEC_4A, parseMonth("2026-12")!, TODAY)).toEqual({ ok: false, why: "month" });
  });

  it("refuses a month outside the school year, and answers a Section that is not this school's as not there", async () => {
    expect(await readMonthRegister(database(), SCHOOL, SEC_4A, parseMonth("2026-03")!, TODAY)).toEqual({ ok: false, why: "month" });
    expect(await readMonthRegister(database(), SCHOOL, "section-other", parseMonth("2026-11")!, TODAY)).toEqual({ ok: false, why: "gone" });
  });

  it("November's register leaves out Diya, who joined 4-A in December, and Kabir, who left in October", async () => {
    const read = await readMonthRegister(database(), SCHOOL, SEC_4A, parseMonth("2026-11")!, TODAY);
    if (!read.ok) throw new Error("expected November's register");
    expect(read.printed.register.rows.map((r) => r.studentId)).toEqual(["aarav"]);
  });

  it("prints Aarav once, with roll number 3 from his newest place in 4-A, and his absence on 2 November", async () => {
    const read = await readMonthRegister(database(), SCHOOL, SEC_4A, parseMonth("2026-11")!, TODAY);
    if (!read.ok) throw new Error("expected November's register");
    const [aarav] = read.printed.register.rows;
    expect(aarav).toMatchObject({ name: "Aarav Test", rollNo: "3" });
    expect(aarav!.totals.absent).toBe(1);
    expect(read.printed.label).toContain("4");
  });
});
