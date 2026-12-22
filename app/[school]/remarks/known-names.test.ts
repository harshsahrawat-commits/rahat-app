import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readKnownNames, readSectionNames } from "./read";

// Moved here from read.test.ts when main met dated remarks (#1614), unchanged.
// The names a spoken remark is written against (#1586): the child's own and the
// classmates of the child's Section today. The stand-in database applies the
// read's own filters (the school, the Section, the dates the child is placed in
// it, the children's ids), so a filter the read leaves out lets a name through
// here as it would on the real database.
const SCHOOL = "school-dev";
const TODAY = "2026-12-22";
const SECTION = "8-b";

const ENROLLMENTS = [
  { student_id: "souvik", school_id: SCHOOL, section_id: SECTION, valid_from: "2026-04-01", valid_to: null },
  { student_id: "aadhya", school_id: SCHOOL, section_id: SECTION, valid_from: "2026-04-01", valid_to: "2027-03-31" },
  // In 8-A, not 8-B.
  { student_id: "rohit", school_id: SCHOOL, section_id: "8-a", valid_from: "2026-04-01", valid_to: null },
  // Moved away from 8-B in November.
  { student_id: "kavin", school_id: SCHOOL, section_id: SECTION, valid_from: "2026-04-01", valid_to: "2026-11-30" },
  // Joins 8-B in January.
  { student_id: "tenzin", school_id: SCHOOL, section_id: SECTION, valid_from: "2027-01-04", valid_to: null },
  // Another school's Section with the same id.
  { student_id: "elsewhere", school_id: "school-other", section_id: SECTION, valid_from: "2026-04-01", valid_to: null },
];
const STUDENTS = [
  { id: "souvik", school_id: SCHOOL, full_name: "Souvik Banerjee" },
  { id: "aadhya", school_id: SCHOOL, full_name: "Aadhya Menon" },
  { id: "rohit", school_id: SCHOOL, full_name: "Rohit Sharma" },
  { id: "kavin", school_id: SCHOOL, full_name: "Kavin Raj" },
  { id: "tenzin", school_id: SCHOOL, full_name: "Tenzin Dolma" },
  { id: "elsewhere", school_id: "school-other", full_name: "Zoya Khan" },
];

type Row = Record<string, unknown>;

/** The rows a chain of eq, lte, or (valid_to.is.null,valid_to.gte.<day>) and in filters lets through. */
function applied<T extends Row>(table: T[]) {
  return (chain: CallRecord[]) => {
    let rows = [...table];
    for (const c of chain) {
      const [column, value] = c.args as [string, unknown];
      if (c.method === "eq") rows = rows.filter((r) => r[column] === value);
      if (c.method === "lte") rows = rows.filter((r) => String(r[column]) <= String(value));
      if (c.method === "in") rows = rows.filter((r) => (value as unknown[]).includes(r[column]));
      if (c.method === "or") {
        const day = /^valid_to\.is\.null,valid_to\.gte\.(\d{4}-\d{2}-\d{2})$/.exec(column)?.[1];
        if (!day) throw new Error(`an or() filter this test does not know: ${column}`);
        rows = rows.filter((r) => r.valid_to === null || String(r.valid_to) >= day);
      }
    }
    return { data: rows, error: null };
  };
}

const actor = () => {
  const supabase = createMockSupabase({ responses: { "enrollments.select": applied(ENROLLMENTS), "students.select": applied(STUDENTS) } });
  return { supabase: supabase as never, schoolId: SCHOOL } as never;
};

describe("the names a spoken remark is written against", () => {
  it("are the classmates of the child's Section today, and no one else", async () => {
    expect((await readSectionNames(actor(), SECTION, TODAY)).sort()).toEqual(["Aadhya Menon", "Souvik Banerjee"]);
  });

  it("leave out a child of another Section, one who has moved away, one who joins later and another school's child", async () => {
    const names = await readSectionNames(actor(), SECTION, TODAY);
    for (const name of ["Rohit Sharma", "Kavin Raj", "Tenzin Dolma", "Zoya Khan"]) expect(names, name).not.toContain(name);
  });

  it("start with the child's own name, and are only that name for a child with no Section", async () => {
    expect(await readKnownNames(actor(), { name: "Aadhya Menon", sectionId: SECTION }, TODAY)).toEqual(
      expect.arrayContaining(["Aadhya Menon", "Souvik Banerjee"]),
    );
    expect((await readKnownNames(actor(), { name: "Aadhya Menon", sectionId: SECTION }, TODAY))[0]).toBe("Aadhya Menon");
    expect(await readKnownNames(actor(), { name: "Kavin Raj", sectionId: null }, TODAY)).toEqual(["Kavin Raj"]);
  });
});
