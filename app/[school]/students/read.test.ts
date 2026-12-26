import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readEarliestStart, readFirstDayAhead, searchChildrenBySound } from "./read";

// The children table of two schools, as the stand-in database applies the
// read's own filters to it: the school, the register (no archived child), each
// word's pattern, the order and the limit. So a filter the read leaves out lets
// a child through here as it would on the real database. That Postgres reads
// each pattern as JavaScript does is checked on a real database in
// lib/speech/heard-names.integration.test.ts.
const SCHOOL = "school-dev";
const STUDENTS = [
  { id: "kabir", school_id: SCHOOL, full_name: "Kabir Test", admission_no: "DEV-003", archived_at: null },
  { id: "kabeer", school_id: SCHOOL, full_name: "Kabeer Shah", admission_no: "DEV-004", archived_at: null },
  { id: "left", school_id: SCHOOL, full_name: "Kabir Left", admission_no: "DEV-020", archived_at: "2026-06-30T00:00:00Z" },
  { id: "other-school", school_id: "school-other", full_name: "Kabir Elsewhere", admission_no: "OTH-001", archived_at: null },
  // The pattern for kabir lets "Kabier" through ([ie] once or more); the smoothing does not take it for Kabir.
  { id: "kabier", school_id: SCHOOL, full_name: "Kabier Rao", admission_no: "DEV-021", archived_at: null },
  { id: "diya", school_id: SCHOOL, full_name: "Diya Test", admission_no: "DEV-002", archived_at: null },
];

function applied(chain: CallRecord[]) {
  let rows = [...STUDENTS];
  let limit = Infinity;
  for (const c of chain) {
    const [column, value] = c.args as [keyof (typeof STUDENTS)[number], unknown];
    if (c.method === "eq") rows = rows.filter((r) => r[column] === value);
    if (c.method === "is") rows = rows.filter((r) => r[column] === value);
    if (c.method === "regexIMatch") rows = rows.filter((r) => new RegExp(value as string, "i").test(String(r[column])));
    if (c.method === "limit") limit = c.args[0] as number;
  }
  return { data: rows.sort((a, b) => a.full_name.localeCompare(b.full_name)).slice(0, limit), error: null };
}

const reader = () => {
  const supabase = createMockSupabase({ responses: { "students.select": applied, "enrollments.select": { data: [], error: null } } });
  return { supabase: supabase as never, schoolId: SCHOOL };
};

const found = async (q: string) => (await searchChildrenBySound(reader(), q, "2026-12-22")).children.map((c) => c.name);

describe("Rahat's search for a child by how the name sounds (#1536)", () => {
  it("finds every child of the school whose name sounds like the one said, however it is written", async () => {
    expect(await found("Kabeer")).toEqual(["Kabeer Shah", "Kabir Test"]);
    expect(await found("Kabir Test")).toEqual(["Kabir Test"]);
  });

  it("never finds a child of another school", async () => {
    expect(await found("Kabir")).not.toContain("Kabir Elsewhere");
  });

  it("never finds a child taken off the register", async () => {
    expect(await found("Kabir")).not.toContain("Kabir Left");
  });

  it("finds only names that sound the same, not every name the database's wider pattern lets through", async () => {
    expect(await found("Kabir")).not.toContain("Kabier Rao");
  });

  it("finds nobody for an admission number, or a name in Devanagari", async () => {
    expect(await found("DEV003")).toEqual([]);
    expect(await found("कबीर")).toEqual([]);
  });
});

describe("Before the school's first session the Students page says nothing is due yet", () => {
  it("counts from the school's earliest session: with 2027-28 and 2028-29 both set up, from 1 April 2027", async () => {
    // Applied as the database would: the school's own sessions, in the order and number the read asks for.
    const sessions = [
      { school_id: SCHOOL, starts_on: "2028-04-01" },
      { school_id: SCHOOL, starts_on: "2027-04-01" },
      { school_id: "school-other", starts_on: "2020-04-01" },
    ];
    const answer = (chain: CallRecord[]) => {
      let rows = [...sessions];
      for (const c of chain) {
        if (c.method === "eq") rows = rows.filter((r) => r[c.args[0] as "school_id"] === c.args[1]);
        if (c.method === "order") {
          const up = (c.args[1] as { ascending?: boolean } | undefined)?.ascending ?? true;
          rows.sort((a, b) => (up ? 1 : -1) * a.starts_on.localeCompare(b.starts_on));
        }
      }
      return { data: rows[0] ?? null, error: null };
    };
    const supabase = createMockSupabase({ responses: { "academic_sessions.select": answer } });
    expect(await readEarliestStart({ supabase: supabase as never, schoolId: SCHOOL } as never)).toBe("2027-04-01");
  });
});

// Before their first day a member of staff signs in and sees the school's frame but no child (#1580, Harsh, 22
// December 2026), so the page tells them when the children open instead of "No students on the register yet."
// supabase/rls.integration.test.ts compares this answer with staff_has_joined() on a real database.
describe("the Students page for someone whose first day is still to come", () => {
  const me = (row: { role: string; joined_on: string | null }) => {
    const supabase = createMockSupabase({ responses: { "staff.select": { data: row, error: null } } });
    return { supabase, actor: { supabase: supabase as never, staffId: "kumar", role: row.role } };
  };

  it("Mr Kumar, added on 26 December with his first day on 5 January, is told the children open on 5 January", async () => {
    const { actor } = me({ role: "teacher", joined_on: "2027-01-05" });
    expect(await readFirstDayAhead(actor, "2026-12-26")).toBe("2027-01-05");
  });

  it("on 5 January, his first day, Mr Kumar sees the page as everyone does", async () => {
    const { actor } = me({ role: "teacher", joined_on: "2027-01-05" });
    expect(await readFirstDayAhead(actor, "2027-01-05")).toBeNull();
  });

  it("the admin account sees the children from the day it is set up, whatever its joining day says", async () => {
    const { actor } = me({ role: "admin", joined_on: "2027-01-05" });
    expect(await readFirstDayAhead(actor, "2026-12-26")).toBeNull();
  });

  it("reads the person's own staff row, by its id", async () => {
    const { supabase, actor } = me({ role: "teacher", joined_on: null });
    expect(await readFirstDayAhead(actor, "2026-12-26")).toBeNull();
    expect(supabase.callsFor("staff")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", "kumar"] }));
  });
});
