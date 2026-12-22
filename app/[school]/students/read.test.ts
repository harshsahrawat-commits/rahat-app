import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { searchChildrenBySound } from "./read";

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
