import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readKnownNames, readRemarkNames, readSectionNames } from "./read";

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

// What is told to a model when a name spoken into a remark fits no child (check 8 of the misheard names, #1607).
describe("the child and classmates a teacher may have a misheard name placed among", () => {
  /** The same filters, and one row or none for a read that ends in `.maybeSingle()`. */
  const answers = <T extends Row>(table: T[]) => {
    const rows = applied(table);
    return (chain: CallRecord[]) => {
      const found = rows(chain).data;
      return { data: chain.some((c) => c.method === "maybeSingle") ? (found[0] ?? null) : found, error: null };
    };
  };
  const placed = ENROLLMENTS.map((e) => ({ ...e, sections: { name: "B", class_levels: { name: "Class 8", short_name: "8" } } }));

  /** A teacher to whom the database's `codes_for_child` answers `codes`. */
  const teacher = (codes: string[]) =>
    createMockSupabase({
      responses: {
        "enrollments.select": answers(placed),
        "students.select": answers(STUDENTS),
        "responsibility_assignments.select": { data: [] },
        "rpc.codes_for_child": { data: codes },
      },
    });
  const names = (supabase: ReturnType<typeof teacher>, child: string) =>
    readRemarkNames({ supabase: supabase as never, schoolId: SCHOOL, staffId: "me" } as never, child, TODAY);

  it("are Souvik and the children of Souvik's Section today, for a teacher who may write a remark about Souvik", async () => {
    const found = await names(teacher(["remarks.write"]), "souvik");
    expect(found).toMatchObject({ name: "Souvik Banerjee", section: "8-B", classTeacher: false });
    expect([...new Set(found?.known)].sort()).toEqual(["Aadhya Menon", "Souvik Banerjee"]);
  });

  it.each([
    ["nothing about Souvik", []],
    ["Souvik's attendance and health, but not write a remark", ["attendance.see", "health.see"]],
  ])("are no one for a staff member who may open %s, and no classmate is read", async (_, codes) => {
    const supabase = teacher(codes);
    expect(await names(supabase, "souvik")).toBeNull();
    expect(supabase.callsFor("enrollments")).toEqual([]);
  });

  it("are no one when the child belongs to another school", async () => {
    expect(await names(teacher(["remarks.write"]), "elsewhere")).toBeNull();
  });
});
