import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Tests and marks, with Supabase and "who is asking" mocked. The database's
 * own rules (only a group's teachers write, a published test is frozen, share
 * needs publish, who and when, a test deleted only before it was ever published) are proven in
 * the tenant-isolation suite; here: the checks that come first, what is
 * written (never who published or shared it, never a note with a mark), the
 * ledger, the refusals in words, and "couldn't reach" for a failed read (#142).
 */

const { mockStaffForAction, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { addTest, changeTest, deleteTest, releaseTest, saveMark, saveMarkNote } from "./marks";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const GROUP = id(2);
const OTHER_GROUP = id(3);
const TEST = id(4);
const CHILD = id(5);
const STAFF = id(6);
const SESSION = id(7);
const TERM = id(8);
const SUBJECT = id(9);
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";
const NOT_YOURS = "Only the teachers of this class add its tests and change its marks.";

function setup(responses: MockResponses = {}, role = "teacher") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF, role, fullName: "Neeta Teacher", codes: defaultKind(role)?.codes ?? [] },
  });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const details = { name: "  Unit  Test 1 ", outOf: "25", conductedOn: "2026-11-12", marksDueOn: "2026-11-20", termId: TERM, component: "theory" };
const mineBoth = { "rpc.groups_i_may_mark_among": { data: [GROUP, OTHER_GROUP] } };
const groupsRead = {
  "teaching_groups.select": {
    data: [
      { id: GROUP, session_id: SESSION, subject_id: SUBJECT },
      { id: OTHER_GROUP, session_id: SESSION, subject_id: SUBJECT },
    ],
  },
};
const openTest = { "assessments.select": { data: { max_marks: 25, published_at: null, teaching_group_id: GROUP } } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addTest", () => {
  it("adds the test to the group and to each other group ticked, each its own, and never as published", async () => {
    const supabase = setup({
      ...mineBoth,
      ...groupsRead,
      "assessments.insert": { data: [{ id: TEST, teaching_group_id: GROUP }, { id: id(10), teaching_group_id: OTHER_GROUP }] },
    });
    expect(await addTest("sunrise", { ...details, groupId: GROUP, alsoGroupIds: [OTHER_GROUP] })).toEqual({ ok: true, testId: TEST });
    const rows = callsOf(supabase, "assessments", "insert")[0]!.args[0] as Record<string, unknown>[];
    expect(rows).toEqual([GROUP, OTHER_GROUP].map((g) => ({
      school_id: SCHOOL,
      teaching_group_id: g,
      session_id: SESSION,
      name: "Unit Test 1",
      max_marks: 25,
      conducted_on: "2026-11-12",
      marks_due_on: "2026-11-20",
      term_id: TERM,
      component: "theory",
    })));
    for (const row of rows) {
      expect(row).not.toHaveProperty("published_at");
      expect(row).not.toHaveProperty("shared_with_parents_at");
    }
    expect(mockRecordEvent).toHaveBeenCalledTimes(2);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "assessment.added", entityId: TEST, actorId: STAFF });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("leaves the due date empty when none was written, for the screens to count a week", async () => {
    const supabase = setup({ ...mineBoth, ...groupsRead, "assessments.insert": { data: [{ id: TEST, teaching_group_id: GROUP }] } });
    await addTest("sunrise", { ...details, marksDueOn: "", termId: "", component: "", groupId: GROUP, alsoGroupIds: [] });
    const rows = callsOf(supabase, "assessments", "insert")[0]!.args[0] as Record<string, unknown>[];
    expect(rows[0]).toMatchObject({ marks_due_on: null, term_id: null, component: null });
  });

  it("refuses a group the person does not keep the marks of, before writing anything", async () => {
    const supabase = setup({ "rpc.groups_i_may_mark_among": { data: [GROUP] } });
    expect(await addTest("sunrise", { ...details, groupId: GROUP, alsoGroupIds: [OTHER_GROUP] })).toEqual({ ok: false, error: NOT_YOURS });
    expect(callsOf(supabase, "assessments", "insert")).toHaveLength(0);
    // Asked of these groups only, never the whole list (#1051).
    expect(callsOf(supabase, "rpc.groups_i_may_mark_among", "rpc")[0]!.args[0]).toEqual({ p_groups: [GROUP, OTHER_GROUP] });
  });

  it("refuses another subject's group under \"Also add it for\"", async () => {
    setup({
      ...mineBoth,
      "teaching_groups.select": {
        data: [
          { id: GROUP, session_id: SESSION, subject_id: SUBJECT },
          { id: OTHER_GROUP, session_id: SESSION, subject_id: id(11) },
        ],
      },
    });
    expect(await addTest("sunrise", { ...details, groupId: GROUP, alsoGroupIds: [OTHER_GROUP] })).toEqual({ ok: false, error: NOT_YOURS });
  });

  it("checks the details first, in plain words", async () => {
    setup(mineBoth);
    const add = (over: Partial<typeof details>) => addTest("sunrise", { ...details, ...over, groupId: GROUP, alsoGroupIds: [] });
    expect(await add({ name: "  " })).toEqual({ ok: false, error: "Give the test a name." });
    expect(await add({ name: "x".repeat(81) })).toEqual({ ok: false, error: "Keep the name under 80 characters." });
    expect(await add({ outOf: "0" })).toEqual({ ok: false, error: "Write what the test is out of, as a number above 0." });
    expect(await add({ outOf: "twenty" })).toEqual({ ok: false, error: "Write what the test is out of, as a number above 0." });
    expect(await add({ conductedOn: "" })).toEqual({ ok: false, error: "Write the day the test was held." });
    expect(await add({ conductedOn: "2026-02-30" })).toEqual({ ok: false, error: "That date doesn't look right." });
    expect(await add({ marksDueOn: "2026-11-11" })).toEqual({ ok: false, error: "Marks can't be due before the test is held." });
    expect(await add({ termId: "term-1" })).toEqual({ ok: false, error: "Choose one of the session's terms." });
    expect(await add({ component: "Theory!" })).toEqual({ ok: false, error: "Choose a part of assessment from the list." });
  });

  it("says the database's refusals in words, and \"couldn't reach\" when a read fails", async () => {
    setup({ ...mineBoth, ...groupsRead, "assessments.insert": { error: { code: "23514", hint: "test_outside_session" } } });
    expect(await addTest("sunrise", { ...details, groupId: GROUP, alsoGroupIds: [] })).toEqual({
      ok: false,
      error: "The test has to be held inside the class's session.",
    });
    setup({ "rpc.groups_i_may_mark_among": { error: { message: "boom" } } });
    expect(await addTest("sunrise", { ...details, groupId: GROUP, alsoGroupIds: [] })).toEqual({ ok: false, error: COULDNT_REACH });
  });
});

describe("changeTest", () => {
  it("changes the details of the test in the school from the address", async () => {
    const supabase = setup({ "assessments.update": { data: [{ id: TEST }] } });
    expect(await changeTest("sunrise", { ...details, testId: TEST })).toEqual({ ok: true });
    const update = callsOf(supabase, "assessments", "update")[0]!;
    expect(update.args[0]).toEqual({
      name: "Unit Test 1",
      max_marks: 25,
      conducted_on: "2026-11-12",
      marks_due_on: "2026-11-20",
      term_id: TERM,
      component: "theory",
    });
    expect(supabase.callsFor("assessments").map((c) => [c.method, ...c.args])).toEqual(
      expect.arrayContaining([
        ["eq", "school_id", SCHOOL],
        ["eq", "id", TEST],
      ]),
    );
  });

  it("says a published test is frozen, and a test that is not theirs is not theirs", async () => {
    setup({ "assessments.update": { error: { code: "23514", hint: "test_published" } } });
    expect(await changeTest("sunrise", { ...details, testId: TEST })).toEqual({ ok: false, error: "The test is published. Unpublish it to correct it." });
    setup({ "assessments.update": { data: [] } });
    expect(await changeTest("sunrise", { ...details, testId: TEST })).toEqual({ ok: false, error: NOT_YOURS });
  });
});

describe("saveMark", () => {
  it("records a number, never a note and never who gave it", async () => {
    const supabase = setup({ ...openTest, ...mineBoth, "marks.upsert": { data: { id: "mark-1" } } });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: " 21.5 " })).toEqual({ ok: true });
    const upsert = callsOf(supabase, "marks", "upsert")[0]!;
    expect(upsert.args[0]).toEqual({ school_id: SCHOOL, assessment_id: TEST, student_id: CHILD, status: "submitted", obtained_marks: 21.5 });
    expect(upsert.args[1]).toEqual({ onConflict: "assessment_id,student_id" });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ entityType: "mark", entityId: "mark-1", action: "mark.recorded" });
  });

  it("records absent, and clears a mark", async () => {
    const supabase = setup({ ...openTest, ...mineBoth, "marks.upsert": { data: { id: "mark-1" } } });
    await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "absent" });
    await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "" });
    const rows = callsOf(supabase, "marks", "upsert").map((c) => c.args[0]);
    expect(rows).toEqual([
      { school_id: SCHOOL, assessment_id: TEST, student_id: CHILD, status: "absent", obtained_marks: null },
      { school_id: SCHOOL, assessment_id: TEST, student_id: CHILD, status: "submitted", obtained_marks: null },
    ]);
  });

  it("refuses a mark above the maximum, a word or a negative, before writing", async () => {
    const supabase = setup({ ...openTest, ...mineBoth });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "26" })).toEqual({ ok: false, error: "The mark can't be above 25." });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "AB" })).toEqual({
      ok: false,
      error: "Write the mark as a number, or press Absent.",
    });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "-2" })).toEqual({ ok: false, error: "A mark can't be below 0." });
    expect(callsOf(supabase, "marks", "upsert")).toHaveLength(0);
  });

  it("refuses a published test, and another teacher's group", async () => {
    setup({ "assessments.select": { data: { max_marks: 25, published_at: "2026-11-13T10:00:00Z", teaching_group_id: GROUP } }, ...mineBoth });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "12" })).toEqual({
      ok: false,
      error: "The test is published. Unpublish it to correct it.",
    });
    setup({ ...openTest, "rpc.groups_i_may_mark_among": { data: [OTHER_GROUP] } });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "12" })).toEqual({ ok: false, error: NOT_YOURS });
  });

  it("says a child outside the group in words, and \"couldn't reach\" for a failed read", async () => {
    setup({ ...openTest, ...mineBoth, "marks.upsert": { error: { code: "23514", hint: "mark_needs_membership" } } });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "12" })).toEqual({
      ok: false,
      error: "That child wasn't in this class on the day of the test.",
    });
    setup({ "assessments.select": { error: { message: "boom" } } });
    expect(await saveMark("sunrise", { testId: TEST, studentId: CHILD, mark: "12" })).toEqual({ ok: false, error: COULDNT_REACH });
  });
});

describe("saveMarkNote", () => {
  it("saves the note alone, and asks for a mark first", async () => {
    const supabase = setup({ ...openTest, ...mineBoth, "marks.update": { data: [{ id: "mark-1" }] } });
    expect(await saveMarkNote("sunrise", { testId: TEST, studentId: CHILD, note: "  Left  Q5 " })).toEqual({ ok: true });
    expect(callsOf(supabase, "marks", "update")[0]!.args[0]).toEqual({ notes: "Left Q5" });
    setup({ ...openTest, ...mineBoth, "marks.update": { data: [] } });
    expect(await saveMarkNote("sunrise", { testId: TEST, studentId: CHILD, note: "x" })).toEqual({
      ok: false,
      error: "Give a mark or Absent first, then add a note.",
    });
  });
});

describe("releaseTest", () => {
  it("sends only which step, and leaves who and when to the database", async () => {
    const steps = {
      publish: { published_at: expect.any(String) },
      share: { shared_with_parents_at: expect.any(String) },
      unpublish: { published_at: null },
      unshare: { shared_with_parents_at: null },
      publish_and_share: { published_at: expect.any(String), shared_with_parents_at: expect.any(String) },
    } as const;
    for (const [action, change] of Object.entries(steps)) {
      const supabase = setup({ "assessments.update": { data: [{ id: TEST }] } });
      expect(await releaseTest("sunrise", { testId: TEST, action: action as keyof typeof steps }), action).toEqual({ ok: true });
      const update = callsOf(supabase, "assessments", "update")[0]!.args[0] as Record<string, unknown>;
      expect(update, action).toEqual(change);
      expect(update).not.toHaveProperty("published_by");
      expect(update).not.toHaveProperty("shared_by");
      expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: `assessment.${action}`, entityId: TEST });
    }
  });

  // "Says how many children still have no mark when Publish is refused" went: since Harsh's answer of
  // 22 December 2026 (audit F-268, pick b) the database publishes with gaps, after the screen asks.

  // Publish counts the blanks itself, just before publishing (part 55's review of #1740): the page's own count can be
  // out of date after a save that failed, a colleague who cleared a mark, or a child who joined.
  it("asks again with the database's 3 when Mrs Rao agreed to publish Unit Test 2 with 2 children blank, and publishes only once she agrees to 3 (Harsh, 22 December 2026, audit F-268, pick b)", async () => {
    let supabase = setup({ "rpc.test_blanks": { data: 3 }, "assessments.update": { data: [{ id: TEST }] } });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish", confirmedBlanks: 2 })).toEqual({
      ok: false,
      error: "3 children have no mark. Publish anyway?",
      blanks: 3,
    });
    expect(supabase.callsFor("rpc.test_blanks")[0]!.args).toEqual([{ p_test: TEST }]);
    expect(callsOf(supabase, "assessments", "update")).toEqual([]);
    // The page saw every child marked, so it asked nothing: the database's blank still brings the question.
    supabase = setup({ "rpc.test_blanks": { data: 1 }, "assessments.update": { data: [{ id: TEST }] } });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish_and_share", confirmedBlanks: 0 })).toEqual({
      ok: false,
      error: "1 child has no mark. Publish anyway?",
      blanks: 1,
    });
    expect(callsOf(supabase, "assessments", "update")).toEqual([]);
    supabase = setup({ "rpc.test_blanks": { data: 3 }, "assessments.update": { data: [{ id: TEST }] } });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish", confirmedBlanks: 3 })).toEqual({ ok: true });
    expect(callsOf(supabase, "assessments", "update")).toHaveLength(1);
  });

  it("publishes at once when the database finds every child marked, and asks it nothing for Share, Unpublish or Stop sharing", async () => {
    let supabase = setup({ "rpc.test_blanks": { data: 0 }, "assessments.update": { data: [{ id: TEST }] } });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish", confirmedBlanks: 0 })).toEqual({ ok: true });
    for (const action of ["share", "unpublish", "unshare"] as const) {
      supabase = setup({ "rpc.test_blanks": { data: 4 }, "assessments.update": { data: [{ id: TEST }] } });
      expect(await releaseTest("sunrise", { testId: TEST, action }), action).toEqual({ ok: true });
      expect(supabase.callsFor("rpc.test_blanks"), action).toEqual([]);
    }
  });

  it("publishes nothing when the count of blanks fails, and says it couldn't save", async () => {
    const supabase = setup({ "rpc.test_blanks": { error: { code: "XX000", message: "boom" } }, "assessments.update": { data: [{ id: TEST }] } });
    const result = await releaseTest("sunrise", { testId: TEST, action: "publish", confirmedBlanks: 0 });
    expect(result.ok).toBe(false);
    expect(callsOf(supabase, "assessments", "update")).toEqual([]);
  });

  it("says sharing needs publishing, and that a test that is not theirs is not theirs", async () => {
    setup({ "assessments.update": { error: { code: "23514", hint: "share_needs_publish" } } });
    expect(await releaseTest("sunrise", { testId: TEST, action: "share" })).toEqual({ ok: false, error: "Publish the test before sharing it with parents." });
    setup({ "assessments.update": { data: [] } });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish" })).toEqual({ ok: false, error: NOT_YOURS });
  });

  it("asks a person who is not signed in to sign in again, and says \"couldn't reach\" when the check fails", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish" })).toEqual({ ok: false, error: "Sign in again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await releaseTest("sunrise", { testId: TEST, action: "publish" })).toEqual({ ok: false, error: COULDNT_REACH });
  });
});

describe("deleteTest: a test never published goes, its marks with it (Harsh, 22 December 2026, audit F-268, pick c)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks the database to delete Unit Test 2, says how many marks went, and writes it to the ledger", async () => {
    const supabase = setup({ "rpc.delete_test": { data: 3 } });
    expect(await deleteTest("sunrise", { testId: TEST })).toEqual({ ok: true, marks: 3 });
    expect(supabase.callsFor("rpc.delete_test")[0]!.args).toEqual([{ p_test: TEST }]);
    expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: "assessment.delete", entityType: "assessment", entityId: TEST });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("says a test that was ever published stays, and that a test that is not theirs is not theirs, writing nothing to the ledger", async () => {
    setup({ "rpc.delete_test": { error: { code: "23514", hint: "test_was_published" } } });
    expect(await deleteTest("sunrise", { testId: TEST })).toEqual({ ok: false, error: "This test was published once, so it stays. Correct its marks instead." });
    setup({ "rpc.delete_test": { error: { code: "42501" } } });
    expect(await deleteTest("sunrise", { testId: TEST })).toEqual({ ok: false, error: NOT_YOURS });
    expect(await deleteTest("sunrise", { testId: "not-a-test" })).toEqual({ ok: false, error: NOT_YOURS });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});
