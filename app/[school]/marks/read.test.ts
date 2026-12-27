// Tests for the marks reads that the Rahat bar shares with the marks pages: here, the children of the groups a
// teacher keeps, which the bar reads to judge whether a name could mean a child of another group (#1550).
import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { countTest, readGroupChildren, readGroupTests, readTestPage, type Reader } from "./read";

const DAY = "2026-11-04";
const kid = (n: number) => `child-${String(n).padStart(4, "0")}`;

describe("the children of the groups a teacher keeps, as the Rahat bar reads them", () => {
  it("reads every child of the teacher's groups on the day when they hold more than a thousand, a page at a time", async () => {
    const memberships = Array.from({ length: 2300 }, (_, n) => ({ teaching_group_id: n < 1200 ? "g1" : "g2", student_id: kid(n) }));
    const ids = (chain: CallRecord[]) => (chain.find((c) => c.method === "in")?.args[1] as string[]) ?? [];
    const supabase = createMockSupabase({
      responses: {
        "subject_enrollments.select": (chain) => {
          const [from, to] = chain.find((c) => c.method === "range")?.args as [number, number];
          return { data: memberships.slice(from, Math.min(to + 1, from + 1000)) };
        },
        "students.select": (chain) => ({ data: ids(chain).map((id) => ({ id, full_name: `Name of ${id}` })) }),
        "enrollments.select": (chain) => ({ data: ids(chain).map((id) => ({ student_id: id, roll_no: "1" })) }),
      },
    });
    const children = await readGroupChildren({ supabase: supabase as never, schoolId: "s1" }, ["g1", "g2"], DAY);

    expect(children).toHaveLength(2300);
    expect(children[2299]).toEqual({ groupId: "g2", studentId: kid(2299), name: `Name of ${kid(2299)}`, rollNo: "1" });
    const reads = supabase.callsFor("subject_enrollments");
    expect(reads.filter((c) => c.method === "range").map((c) => c.args)).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    // Only the memberships of the day are read, so a page holds no child who has left the group.
    expect(reads).toEqual(expect.arrayContaining([{ table: "subject_enrollments", method: "lte", args: ["valid_from", DAY] }]));
    expect(reads).toEqual(expect.arrayContaining([{ table: "subject_enrollments", method: "or", args: [`valid_to.is.null,valid_to.gte.${DAY}`] }]));
  });

  it("reads only active memberships and children who are not archived, so a child who has left is never a child the teacher may mean (the review of #1636)", async () => {
    const supabase = createMockSupabase({
      responses: {
        "subject_enrollments.select": () => ({ data: [{ teaching_group_id: "g1", student_id: kid(1) }] }),
        "students.select": () => ({ data: [{ id: kid(1), full_name: "Aarav Mehta" }] }),
        "enrollments.select": () => ({ data: [{ student_id: kid(1), roll_no: "3" }] }),
      },
    });
    await readGroupChildren({ supabase: supabase as never, schoolId: "s1" }, ["g1"], DAY);
    expect(supabase.callsFor("subject_enrollments")).toEqual(expect.arrayContaining([{ table: "subject_enrollments", method: "eq", args: ["status", "active"] }]));
    expect(supabase.callsFor("students")).toEqual(expect.arrayContaining([{ table: "students", method: "is", args: ["archived_at", null] }]));
  });
});

// The reads behind a test's page and a group's list of tests, for the children
// whose marks the school has someone else enter (#1672): "Add tests and enter
// marks" taken away from Mrs Sharma for 3-B, in her group of 3-A and 3-B with
// Aarav of 3-A and Meera of 3-B.

const TEST = { id: "t1", name: "Reading test", conducted_on: "2026-12-15", max_marks: "20", marks_due_on: null, term_id: null, component: null, published_at: null, shared_with_parents_at: null, teaching_group_id: "g1", archived_at: null };
const since = (student_id: string) => ({ student_id, valid_from: "2026-04-01", valid_to: null });
const mark = (student_id: string, obtained_marks: number) => ({ assessment_id: "t1", student_id, status: "submitted", obtained_marks, notes: null });

function reader(over: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "sharma" },
    responses: {
      "assessments.select": { data: TEST },
      "teaching_groups.select": { data: [{ id: "g1", name: "Remedial English", kind: "custom", subject_id: "eng", session_id: "ses", closed_on: null }] },
      "teaching_group_sections.select": { data: ["3a", "3b"].map((section_id) => ({ teaching_group_id: "g1", section_id })) },
      "class_levels.select": { data: [{ id: "c3", name: "Class III", short_name: "3", sort_order: 3 }] },
      "subjects.select": { data: [{ id: "eng", name: "English" }] },
      "sections.select": { data: [{ id: "3a", name: "A", class_level_id: "c3" }, { id: "3b", name: "B", class_level_id: "c3" }] },
      "rpc.groups_i_may_mark_among": { data: ["g1"] },
      "subject_enrollments.select": { data: [since("aarav"), since("meera")] },
      "marks.select": { data: [mark("aarav", 14)] },
      "students.select": { data: [{ id: "aarav", full_name: "Aarav Mehta" }, { id: "meera", full_name: "Meera Nair" }] },
      "enrollments.select": { data: [{ student_id: "aarav", roll_no: "1" }, { student_id: "meera", roll_no: "2" }] },
      "rpc.children_closed_to_me_among": { data: ["meera"] },
      "rpc.test_children_closed_to_me": { data: ["meera"] },
      "rpc.test_average": { data: [{ marks_entered: 1, class_average: null }] },
      ...over,
    },
  });
  return { actor: { supabase, schoolId: "s1" } as unknown as Reader, supabase };
}

const asked = (supabase: ReturnType<typeof reader>["supabase"]) => supabase.callsFor("rpc.children_closed_to_me_among").map((c) => c.args[0]);

describe("a test's page, with children whose marks someone else enters (#1672)", () => {
  it("Mrs Sharma's sheet lists Aarav of 3-A and not Meera of 3-B, counts him alone and says one child is left out", async () => {
    const { actor, supabase } = reader();
    const page = (await readTestPage(actor, "t1"))!;
    expect(page.mine).toBe(true);
    expect(page.rows.map((r) => r.name)).toEqual(["Aarav Mehta"]);
    expect(page.test.counts).toEqual({ marked: 1, absent: 0, missing: 0, total: 1, elsewhere: 1 });
    expect(supabase.callsFor("rpc.test_children_closed_to_me").map((c) => c.args[0])).toEqual([{ p_test: "t1" }]);
  });

  it("with nothing taken away both are listed, Meera without a mark, and nothing is said to be left out", async () => {
    const page = (await readTestPage(reader({ "rpc.test_children_closed_to_me": { data: [] } }).actor, "t1"))!;
    expect(page.rows.map((r) => [r.name, r.mark.kind])).toEqual([["Aarav Mehta", "marks"], ["Meera Nair", "none"]]);
    expect(page.test.counts).toEqual({ marked: 1, absent: 0, missing: 1, total: 2 });
  });

  const published = { "assessments.select": { data: { ...TEST, published_at: "2026-12-18T10:00:00Z" } }, "rpc.groups_i_may_mark_among": { data: [] } };

  it("Mrs Iyer, coordinator of English, is told that a child of the published test is left out, though the database never tells her who is in a group she doesn't teach, and the marks are counted as the sheet shows them", async () => {
    const page = (await readTestPage(reader({ ...published, "subject_enrollments.select": { data: [] } }).actor, "t1"))!;
    expect(page.mine).toBe(false);
    expect(page.rows.map((r) => r.name)).toEqual(["Aarav Mehta"]);
    expect(page.test.counts).toEqual({ marked: 1, absent: 0, missing: 0, total: 1, elsewhere: 1 });
  });

  it("a child whose mark can be read is always listed, and nobody is said to be left out", async () => {
    // Meera's Class teacher teaches the group too: she enters no mark of 3-B's here and reads the published one.
    const page = (await readTestPage(reader({ ...published, "marks.select": { data: [mark("aarav", 14), mark("meera", 11)] } }).actor, "t1"))!;
    expect(page.rows.map((r) => r.name)).toEqual(["Aarav Mehta", "Meera Nair"]);
    expect(page.test.counts).toEqual({ marked: 2, absent: 0, missing: 0, total: 2 });
  });

  // Every reader of names is given these, so "Aarav" said for a mark is asked about when another Aarav is left out.
  describe("the names of the children left out", () => {
    const CLASS = [
      { id: "aarav", full_name: "Aarav Mehta", roll_no: "1" },
      { id: "nair", full_name: "Aarav Nair", roll_no: "12" },
      { id: "meera", full_name: "Meera Nair", roll_no: "2" },
    ];
    const idsAsked = (chain: CallRecord[]) => chain.find((c) => c.method === "in")!.args[1] as string[];
    /** The class of three, each read answered for the children it asks about alone. */
    const ofThree = (closed: string[], over: MockResponses = {}) =>
      reader({
        "subject_enrollments.select": { data: CLASS.map((c) => since(c.id)) },
        "rpc.test_children_closed_to_me": { data: closed },
        "students.select": (chain) => ({ data: CLASS.filter((c) => idsAsked(chain).includes(c.id)).map(({ id, full_name }) => ({ id, full_name })) }),
        "enrollments.select": (chain) => ({ data: CLASS.filter((c) => idsAsked(chain).includes(c.id)).map((c) => ({ student_id: c.id, roll_no: c.roll_no })) }),
        ...over,
      });

    it("come with Mrs Sharma's open sheet, in roll order and never as rows", async () => {
      const page = (await readTestPage(ofThree(["nair", "meera"]).actor, "t1"))!;
      expect(page.rows.map((r) => r.name)).toEqual(["Aarav Mehta"]);
      expect(page.leftOut).toEqual([
        { studentId: "meera", name: "Meera Nair", rollNo: "2" },
        { studentId: "nair", name: "Aarav Nair", rollNo: "12" },
      ]);
    });

    it("come when every child is left out too, and none come when nobody is", async () => {
      const none = (await readTestPage(ofThree(["aarav", "nair", "meera"], { "marks.select": { data: [] } }).actor, "t1"))!;
      expect([none.rows.length, none.leftOut.map((c) => c.name)]).toEqual([0, ["Aarav Mehta", "Meera Nair", "Aarav Nair"]]);
      expect((await readTestPage(ofThree([]).actor, "t1"))!.leftOut).toEqual([]);
    });

    it("are neither read nor given once the test is published, or for someone who doesn't keep its marks", async () => {
      const others: MockResponses[] = [{ "assessments.select": published["assessments.select"] }, { "rpc.groups_i_may_mark_among": { data: [] } }];
      for (const over of others) {
        const { actor, supabase } = ofThree(["nair", "meera"], over);
        const page = (await readTestPage(actor, "t1"))!;
        expect([page.leftOut, page.test.counts.elsewhere]).toEqual([[], 2]);
        expect(idsAsked(supabase.callsFor("students"))).toEqual(["aarav"]);
      }
    });
  });

  it("a failed read of who is left out fails the page, never lists a child she can't mark", async () => {
    await expect(readTestPage(reader({ "rpc.test_children_closed_to_me": { data: null, error: { message: "boom" } } }).actor, "t1")).rejects.toThrow();
  });
});

describe("a group's list of tests, with children whose marks someone else enters (#1672)", () => {
  it("lists and counts a child whose mark she can read though the school has someone else enter it: only those with no mark to show are left out", () => {
    const counted = countTest(TEST, [since("aarav"), since("meera"), since("kabir")], [mark("aarav", 14), mark("meera", 11)], "2026-12-26", new Set(["meera", "kabir"]));
    expect(counted).toEqual({ marked: 2, absent: 0, missing: 0, total: 2, elsewhere: 1 });
  });

  it("counts Mrs Sharma's own children, and those left out apart", async () => {
    const { actor, supabase } = reader({ "assessments.select": { data: [TEST, { ...TEST, id: "t2", name: "Spelling" }] } });
    const tests = await readGroupTests(actor, "g1");
    expect(tests.map((t) => t.counts)).toEqual([
      { marked: 1, absent: 0, missing: 0, total: 1, elsewhere: 1 },
      { marked: 0, absent: 0, missing: 1, total: 1, elsewhere: 1 },
    ]);
    expect(asked(supabase)).toEqual([{ p_code: "marks.enter", p_children: ["aarav", "meera"] }]);
  });

  it("asks nothing when the group has no test yet", async () => {
    const { actor, supabase } = reader({ "assessments.select": { data: [] } });
    expect(await readGroupTests(actor, "g1")).toEqual([]);
    expect(asked(supabase)).toEqual([]);
  });
});
