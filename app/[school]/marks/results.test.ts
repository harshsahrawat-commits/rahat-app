import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { IDS_PER_READ, inPieces, readChildResults, readSectionResults } from "./results";

// What PostgREST hands back in one response at most (db-max-rows).
const CAP = 1000;

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  const actor = {
    supabase: supabase as unknown as StaffActor["supabase"],
    schoolId: "s1",
    slug: "nextgen",
    staffId: "st1",
    role: "principal",
    fullName: "Rachna Yadav",
    codes: [],
  } as unknown as StaffActor;
  return { actor, supabase };
}

/** The ids a chain's .in(column, ids) names, or null. */
const inList = (chain: CallRecord[], column: string) =>
  (chain.find((c) => c.method === "in" && c.args[0] === column)?.args[1] as string[] | undefined) ?? null;

/** The rows a chain's .range(from, to) asks for, as PostgREST would answer: never more than CAP. */
function page<T>(rows: T[], chain: CallRecord[]): T[] {
  const range = chain.find((c) => c.method === "range");
  if (!range) return rows.slice(0, CAP);
  const [from, to] = range.args as [number, number];
  return rows.slice(from, Math.min(to + 1, from + CAP));
}

const test = (i: number) => ({
  id: `t${i}`,
  name: `Unit test ${i}`,
  conducted_on: `20${String(14 + Math.floor(i / 100)).padStart(2, "0")}-07-${String((i % 28) + 1).padStart(2, "0")}`,
  max_marks: 25,
  teaching_group_id: `g${i % 70}`,
});

describe("inPieces", () => {
  it("cuts a list into pieces of at most the size, in order", () => {
    expect(inPieces([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inPieces([], 2)).toEqual([]);
  });
});

describe("one child's results (#456)", () => {
  function childWith(testCount: number, average: { marks_entered?: number; class_average: number | null } = { class_average: 18 }) {
    const tests = Array.from({ length: testCount }, (_, i) => test(i));
    const marks = tests.map((t, i) => ({ assessment_id: t.id, status: "submitted", obtained_marks: i % 26 }));
    return actorWith({
      "marks.select": (chain) => ({ data: page(marks, chain) }),
      "assessments.select": (chain) => ({ data: tests.filter((t) => inList(chain, "id")?.includes(t.id)) }),
      "teaching_groups.select": (chain) => ({
        data: (inList(chain, "id") ?? []).map((id) => ({ id, subject_id: "sub1" })),
      }),
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "rpc.test_average": { data: [average] },
    });
  }

  it("names at most 50 tests and 50 groups in one request, and still reads every one of a child's hundreds", async () => {
    const { actor, supabase } = childWith(320);
    const results = await readChildResults(actor, "child1");

    expect(results).toHaveLength(320);
    const testLists = supabase.callsFor("assessments").filter((c) => c.method === "in").map((c) => c.args[1] as string[]);
    expect(testLists.length).toBe(7);
    expect(Math.max(...testLists.map((l) => l.length))).toBeLessThanOrEqual(IDS_PER_READ);
    expect(new Set(testLists.flat()).size).toBe(320);
    const groupLists = supabase.callsFor("teaching_groups").filter((c) => c.method === "in").map((c) => c.args[1] as string[]);
    expect(Math.max(...groupLists.map((l) => l.length))).toBeLessThanOrEqual(IDS_PER_READ);
    expect(results.every((r) => r.subject === "Mathematics" && r.average === 18)).toBe(true);
    expect(supabase.callsFor("rpc.test_average")).toHaveLength(320);
  });

  it("tells a class average closed to the person from one that waits for five marks (#1713)", async () => {
    const of = async (marks_entered: number) => (await readChildResults(childWith(1, { marks_entered, class_average: null }).actor, "child1"))[0]!;
    expect((await of(6)).averageClosed).toBe(true);
    expect((await of(5)).averageClosed).toBe(true);
    expect((await of(4)).averageClosed).toBeUndefined();
  });

  it("reads a child's marks past the 1,000 rows one response holds", async () => {
    const { actor } = childWith(1200);
    expect(await readChildResults(actor, "child1")).toHaveLength(1200);
  });

  it("lists the newest first", async () => {
    const { actor } = childWith(3);
    const results = await readChildResults(actor, "child1");
    expect(results.map((r) => r.conductedOn)).toEqual([...results.map((r) => r.conductedOn)].sort().reverse());
  });

  it("lists Unit test 7 and Unit test 8, which Aarav was left blank on, as No mark yet, as the database names them (blank_marks_i_see), so a Class teacher looking at Aarav alone sees them (Harsh, 22 December 2026, audit F-268)", async () => {
    const tests = [test(1), test(7), test(8)];
    const marks = [
      { assessment_id: "t1", status: "submitted", obtained_marks: 15 },
      // Only the teacher's note beside Unit test 7.
      { assessment_id: "t7", status: "submitted", obtained_marks: null },
    ];
    const { actor, supabase } = actorWith({
      "marks.select": (chain) => ({ data: page(marks, chain) }),
      "rpc.blank_marks_i_see": (chain) => ({
        data: page(
          [
            { test_id: "t7", student_id: "aarav" },
            { test_id: "t8", student_id: "aarav" },
          ],
          chain,
        ),
      }),
      "assessments.select": (chain) => ({ data: tests.filter((t) => inList(chain, "id")?.includes(t.id)) }),
      "teaching_groups.select": (chain) => ({ data: (inList(chain, "id") ?? []).map((id) => ({ id, subject_id: "sub1" })) }),
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "rpc.test_average": { data: [{ class_average: null }] },
    });

    const results = await readChildResults(actor, "aarav");

    expect(Object.fromEntries(results.map((r) => [r.id, r.mark]))).toEqual({
      t1: { kind: "marks", value: 15 },
      t7: { kind: "none" },
      t8: { kind: "none" },
    });
    expect(supabase.callsFor("rpc.blank_marks_i_see")[0].args).toEqual([{ p_students: ["aarav"] }]);
  });
});

describe("a Section's results", () => {
  it("reads every mark of a Section with many tests, past the 1,000 rows one response holds", async () => {
    const tests = Array.from({ length: 60 }, (_, i) => ({ ...test(i), teaching_group_id: "g1" }));
    const children = Array.from({ length: 35 }, (_, i) => ({
      student_id: `c${i}`,
      roll_no: String(i + 1).padStart(2, "0"),
      students: { full_name: `Child ${i}` },
    }));
    const marks = tests.flatMap((t) =>
      children.map((c) => ({ assessment_id: t.id, student_id: c.student_id, status: "submitted", obtained_marks: 20 })),
    );
    const { actor, supabase } = actorWith({
      "sections.select": { data: { id: "sec8b", name: "B", class_levels: { name: "Class VIII", short_name: "8" } } },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1" }] },
      "enrollments.select": { data: children },
      "assessments.select": { data: tests },
      "marks.select": (chain) => ({
        data: page(
          marks.filter((m) => inList(chain, "assessment_id")?.includes(m.assessment_id)),
          chain,
        ),
      }),
      "teaching_groups.select": { data: [{ id: "g1", subject_id: "sub1" }] },
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "rpc.test_average": { data: [{ class_average: 20 }] },
    });

    const results = await readSectionResults(actor, "sec8b");

    expect(results?.label).toBe("8-B");
    const count = [...(results?.marks.values() ?? [])].reduce((n, byChild) => n + byChild.size, 0);
    expect(count).toBe(60 * 35);
    const lists = supabase.callsFor("marks").filter((c) => c.method === "in" && c.args[0] === "assessment_id");
    expect(Math.max(...lists.map((c) => (c.args[1] as string[]).length))).toBeLessThanOrEqual(IDS_PER_READ);
  });

  it("hands the Section's table which class average is closed to the person (#1713)", async () => {
    const { actor } = actorWith({
      "sections.select": { data: { id: "sec4a", name: "A", class_levels: { name: "Class 4", short_name: "4" } } },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1" }] },
      "enrollments.select": { data: [{ student_id: "c1", roll_no: "1", valid_from: "2026-04-01", students: { full_name: "Aarav" } }] },
      "assessments.select": { data: [{ ...test(1), teaching_group_id: "g1" }] },
      "teaching_groups.select": { data: [{ id: "g1", subject_id: "sub1" }] },
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "rpc.test_average": { data: [{ marks_entered: 6, class_average: null }] },
    });

    const results = await readSectionResults(actor, "sec4a");

    expect(results?.subjects[0]?.tests[0]?.averageClosed).toBe(true);
  });

  it("lists a child placed twice in the Section today once, with the newer place's roll number (#1076)", async () => {
    const { actor } = actorWith({
      "sections.select": { data: { id: "sec4a", name: "A", class_levels: { name: "Class 4", short_name: "4" } } },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1" }] },
      "enrollments.select": {
        data: [
          { student_id: "c1", roll_no: "7", valid_from: "2026-04-01", students: { full_name: "Aarav" } },
          { student_id: "c2", roll_no: "2", valid_from: "2026-04-01", students: { full_name: "Diya" } },
          { student_id: "c1", roll_no: "1", valid_from: "2026-11-28", students: { full_name: "Aarav" } },
        ],
      },
      "assessments.select": { data: [{ ...test(1), teaching_group_id: "g1" }] },
      "marks.select": (chain) => ({ data: page([{ assessment_id: "t1", student_id: "c1", status: "submitted", obtained_marks: 20 }], chain) }),
      "teaching_groups.select": { data: [{ id: "g1", subject_id: "sub1" }] },
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "rpc.test_average": { data: [{ class_average: 20 }] },
    });

    const results = await readSectionResults(actor, "sec4a", { averages: false });

    expect(results?.children).toEqual([
      { studentId: "c1", name: "Aarav", rollNo: "1" },
      { studentId: "c2", name: "Diya", rollNo: "2" },
    ]);
  });

  it("reads No mark yet for Diya and Kabir, whom the database names as left blank on Unit test 7 (blank_marks_i_see), and a dash for Meera, whom it does not, as she joined 4-A Mathematics after the test (Harsh, 22 December 2026, audit F-268)", async () => {
    const { actor, supabase } = actorWith({
      "sections.select": { data: { id: "sec4a", name: "A", class_levels: { name: "Class 4", short_name: "4" } } },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1" }] },
      "enrollments.select": {
        data: ["aarav", "diya", "kabir", "meera"].map((id, i) => ({ student_id: id, roll_no: String(i + 1), students: { full_name: id } })),
      },
      "assessments.select": {
        data: [{ id: "t7", name: "Unit test 7", conducted_on: "2026-11-20", max_marks: 20, teaching_group_id: "g1", term_id: null }],
      },
      "marks.select": (chain) => ({
        data: page(
          [
            { assessment_id: "t7", student_id: "aarav", status: "submitted", obtained_marks: 15 },
            // Kabir's row holds only the teacher's note.
            { assessment_id: "t7", student_id: "kabir", status: "submitted", obtained_marks: null },
          ],
          chain,
        ),
      }),
      "rpc.blank_marks_i_see": (chain) => ({
        data: page(
          [
            { test_id: "t7", student_id: "diya" },
            { test_id: "t7", student_id: "kabir" },
            // A test of another Section's group, not on this page.
            { test_id: "t9", student_id: "meera" },
          ],
          chain,
        ),
      }),
      "teaching_groups.select": { data: [{ id: "g1", subject_id: "sub1" }] },
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
    });

    const results = await readSectionResults(actor, "sec4a", { averages: false });

    expect(Object.fromEntries(results?.marks.get("t7") ?? [])).toEqual({
      aarav: { kind: "marks", value: 15 },
      diya: { kind: "none" },
      kabir: { kind: "none" },
    });
    expect(results?.marks.has("t9")).toBe(false);
    expect(supabase.callsFor("rpc.blank_marks_i_see")[0].args).toEqual([{ p_students: ["aarav", "diya", "kabir", "meera"] }]);
  });

  it("gives each test its term and its subject, and skips the class averages when asked to", async () => {
    const { actor, supabase } = actorWith({
      "sections.select": { data: { id: "sec4a", name: "A", class_levels: { name: "Class 4", short_name: "4" } } },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1" }] },
      "enrollments.select": { data: [{ student_id: "c1", roll_no: "1", students: { full_name: "Aarav" } }] },
      "assessments.select": { data: [{ ...test(1), teaching_group_id: "g1", term_id: "term2" }, { ...test(2), teaching_group_id: "g1", term_id: null }] },
      "marks.select": (chain) => ({ data: page([{ assessment_id: "t1", student_id: "c1", status: "submitted", obtained_marks: 20 }], chain) }),
      "teaching_groups.select": { data: [{ id: "g1", subject_id: "sub1" }] },
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "rpc.test_average": { data: [{ class_average: 20 }] },
    });

    const results = await readSectionResults(actor, "sec4a", { averages: false });

    expect(results?.subjects).toEqual([
      {
        subject: "Mathematics",
        tests: [
          expect.objectContaining({ id: "t1", termId: "term2", subjectId: "sub1", average: null }),
          expect.objectContaining({ id: "t2", termId: null, subjectId: "sub1", average: null }),
        ],
      },
    ]);
    expect(supabase.callsFor("rpc.test_average")).toEqual([]);
    expect(supabase.callsFor("assessments")).toContainEqual(
      expect.objectContaining({ method: "select", args: ["id, name, conducted_on, max_marks, teaching_group_id, term_id"] }),
    );
  });
});
