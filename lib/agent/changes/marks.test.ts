import { describe, expect, it, vi } from "vitest";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import { changeRuntime } from "./carry-out";
import { marksChange, marksSummary } from "./marks";
import { marksRuntime, type MarksActions, type SheetMarkNow } from "./marks-run";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));
vi.mock("@/app/actions/attendance", () => ({ markAttendance: vi.fn(), takeBackAttendanceMark: vi.fn() }));
vi.mock("@/app/actions/marks", () => ({ saveMark: vi.fn() }));

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TEST = uid(100);
const CTX = { slug: "dev-school", db: {} as never, cardId: "card-1" };

const CARD = {
  testId: TEST,
  test: "Unit Test 2",
  group: "Mathematics, 3-A",
  outOf: 25,
  marks: [
    { studentId: uid(1), name: "Aarav Mehta", rollNo: "1", mark: "18", was: null },
    { studentId: uid(2), name: "Riya Kapoor", rollNo: "2", mark: "absent", was: "15" },
  ],
};

describe("the marks card", () => {
  it("reads the test, then each child's mark as the sheet shows it, with what a child had before", () => {
    expect(changeSpec("save_marks")).toBe(marksChange);
    expect(marksChange.lines(CARD)).toEqual(["Unit Test 2, Mathematics, 3-A, out of 25", "Aarav Mehta: 18", "Riya Kapoor: Absent (was 15)"]);
    expect(marksChange.lines({ ...CARD, outOf: 12.5, marks: [{ ...CARD.marks[0]!, was: "18" }] })).toEqual(["Unit Test 2, Mathematics, 3-A, out of 12.5", "Aarav Mehta: 18"]);
  });

  it("opens Edit with a box for each child, and checks the edit as the server does", () => {
    expect(fieldsOf(marksChange, CARD)).toEqual([
      { key: "marks.0.mark", label: "Aarav Mehta, roll 1", kind: "text", hint: "A number up to 25, or absent." },
      { key: "marks.1.mark", label: "Riya Kapoor, roll 2", kind: "text", hint: "A number up to 25, or absent." },
    ]);
    expect(draftFrom(marksChange, CARD)).toEqual({ "marks.0.mark": "18", "marks.1.mark": "absent" });
    const edited = editedVersion(marksChange, CARD, { "marks.0.mark": " 19.5 ", "marks.1.mark": "Absent" });
    expect(edited?.marks).toEqual([
      { ...CARD.marks[0], mark: "19.5" },
      { ...CARD.marks[1], mark: "Absent" },
    ]);
    for (const wrong of ["26", "-1", "12.125", "twelve", ""]) {
      expect(editedVersion(marksChange, CARD, { "marks.0.mark": wrong, "marks.1.mark": "absent" }), wrong).toBeNull();
    }
  });

  it("refuses a card that names a child twice", () => {
    expect(marksChange.schema.safeParse({ ...CARD, marks: [CARD.marks[0], CARD.marks[0]] }).success).toBe(false);
  });

  it("keeps its line for What Rahat did for you within 300 characters", () => {
    expect(marksSummary("Unit Test 2", "Mathematics, 3-A", CARD.marks)).toBe("Saved Unit Test 2 marks for Mathematics, 3-A: Aarav Mehta 18 and Riya Kapoor absent");
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `Child Number ${i}`, mark: "20" }));
    const line = marksSummary("Unit Test 2", "Mathematics, 3-A", many);
    expect(line.length).toBeLessThanOrEqual(300);
    expect(line).toMatch(/and \d+ more$/);
  });
});

function marksActions(over: Partial<MarksActions> = {}) {
  let reads = 0;
  return {
    save: vi.fn(async () => ({ ok: true as const })),
    read: vi.fn(async () => {
      reads += 1;
      return reads === 1
        ? new Map<string, SheetMarkNow>([[uid(2), { id: "mark-riya", mark: "15", notes: "Left Q4", updatedAt: "2026-11-04T03:00:00.000001+00:00" }]])
        : new Map<string, SheetMarkNow>([
            [uid(1), { id: "mark-aarav", mark: "18", notes: null, updatedAt: "2026-11-04T09:31:12.123456+00:00" }],
            [uid(2), { id: "mark-riya", mark: "absent", notes: "Left Q4", updatedAt: "2026-11-04T09:31:12.234567+00:00" }],
          ]);
    }),
    ...over,
  } as unknown as MarksActions & { save: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

const SAVED = [
  { studentId: uid(1), name: "Aarav Mehta", markId: "mark-aarav", mark: "18", updatedAt: "2026-11-04T09:31:12.123456+00:00", was: null },
  { studentId: uid(2), name: "Riya Kapoor", markId: "mark-riya", mark: "absent", updatedAt: "2026-11-04T09:31:12.234567+00:00", was: "15" },
];

describe("carrying out the marks card", () => {
  it("is the server half of save_marks", () => {
    expect(changeRuntime("save_marks")).not.toBeNull();
  });

  it("saves each mark through the mark sheet's own action and keeps the way back", async () => {
    const a = marksActions();
    const done = await marksRuntime(a).carryOut(CARD, CTX);
    expect(a.save.mock.calls).toEqual([
      ["dev-school", { testId: TEST, studentId: uid(1), mark: "18" }],
      ["dev-school", { testId: TEST, studentId: uid(2), mark: "absent" }],
    ]);
    expect(done).toEqual({
      ok: true,
      summary: "Saved Unit Test 2 marks for Mathematics, 3-A: Aarav Mehta 18 and Riya Kapoor absent",
      before: { testId: TEST, marks: [{ studentId: uid(1), mark: null }, { studentId: uid(2), mark: "15" }] },
      after: { testId: TEST, test: "Unit Test 2", group: "Mathematics, 3-A", marks: SAVED },
      undoWith: { testId: TEST, marks: SAVED },
    });
  });

  it("saves an edited mark as the sheet writes it, leaves a child already so, and changes nothing when every child already is", async () => {
    const a = marksActions();
    await marksRuntime(a).carryOut({ ...CARD, marks: [{ ...CARD.marks[0]!, mark: "18.50" }, { ...CARD.marks[1]!, mark: "Absent" }] }, CTX);
    expect(a.save.mock.calls.map((c) => c[1].mark)).toEqual(["18.5", "absent"]);
    const already = marksActions({
      read: vi.fn(async () => new Map<string, SheetMarkNow>([[uid(1), { id: "m", mark: "18", notes: null, updatedAt: "x" }], [uid(2), { id: "n", mark: "absent", notes: null, updatedAt: "y" }]])),
    });
    expect(await marksRuntime(already).carryOut(CARD, CTX)).toEqual({ ok: false, reason: "nothing_to_change", words: expect.stringContaining("already") });
    expect(already.save).not.toHaveBeenCalled();
  });

  it("puts back the marks it saved when a later one is refused, so a failed card changed nothing", async () => {
    const a = marksActions({
      save: vi.fn(async (_slug: string, input: { studentId: string; mark: string }) =>
        input.studentId === uid(2) && input.mark === "absent" ? { ok: false as const, error: "The test is published. Unpublish it to correct it." } : { ok: true as const },
      ),
    });
    const done = await marksRuntime(a).carryOut(CARD, CTX);
    expect(done).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't save Riya Kapoor's mark: The test is published. Unpublish it to correct it." });
    // Aarav had no mark, so his box is cleared again.
    expect(a.save).toHaveBeenLastCalledWith("dev-school", { testId: TEST, studentId: uid(1), mark: "" });
  });

  it("says so when a mark it saved could not be put back, and refuses a version that is not a marks card", async () => {
    const a = marksActions({
      save: vi.fn(async (_slug: string, input: { studentId: string; mark: string }) => (input.studentId === uid(1) && input.mark === "18" ? { ok: true as const } : { ok: false as const, error: "Couldn't reach Rahat just now. Try again." })),
    });
    expect(await marksRuntime(a).carryOut(CARD, CTX)).toMatchObject({ ok: false, reason: "partly_done", words: expect.stringContaining("Check the mark sheet") });
    expect(await marksRuntime(marksActions()).carryOut({ test: "Unit Test 2" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(await marksRuntime(marksActions()).carryOut({ ...CARD, marks: [{ ...CARD.marks[0]!, mark: "30" }] }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});

describe("undoing the marks card", () => {
  const nowAsSaved = () =>
    new Map<string, SheetMarkNow>([
      [uid(1), { id: "mark-aarav", mark: "18", notes: null, updatedAt: SAVED[0]!.updatedAt }],
      [uid(2), { id: "mark-riya", mark: "absent", notes: "Left Q4", updatedAt: SAVED[1]!.updatedAt }],
    ]);
  const change = { after: { marks: SAVED }, undoWith: { testId: TEST, marks: SAVED } };

  it("puts each mark back as it was: none cleared, a number given again", async () => {
    const a = marksActions({ read: vi.fn(async () => nowAsSaved()) });
    expect(await marksRuntime(a).undo(change, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.save.mock.calls).toEqual([
      ["dev-school", { testId: TEST, studentId: uid(1), mark: "" }],
      ["dev-school", { testId: TEST, studentId: uid(2), mark: "15" }],
    ]);
  });

  it("leaves every mark as it is when any was changed, saved again or cleared since", async () => {
    const changes = [
      (m: Map<string, SheetMarkNow>) => m.set(uid(2), { ...m.get(uid(2))!, mark: "12" }),
      (m: Map<string, SheetMarkNow>) => m.set(uid(1), { ...m.get(uid(1))!, updatedAt: "2026-11-04T09:40:00+00:00" }),
      (m: Map<string, SheetMarkNow>) => m.set(uid(1), { ...m.get(uid(1))!, mark: null }),
      (m: Map<string, SheetMarkNow>) => m.delete(uid(1)),
    ];
    for (const since of changes) {
      const now = nowAsSaved();
      since(now);
      const a = marksActions({ read: vi.fn(async () => now) });
      expect(await marksRuntime(a).undo(change, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.save).not.toHaveBeenCalled();
    }
  });

  it("says when the sheet refuses, as for a test published since, and when there is nothing to undo with", async () => {
    const published = marksActions({ read: vi.fn(async () => nowAsSaved()), save: vi.fn(async () => ({ ok: false as const, error: "The test is published. Unpublish it to correct it." })) });
    expect(await marksRuntime(published).undo(change, CTX)).toEqual({ ok: false, words: "The test is published. Unpublish it to correct it." });
    expect(await marksRuntime(marksActions()).undo({ after: null, undoWith: null }, CTX)).toMatchObject({ ok: false });
    expect(await marksRuntime(marksActions()).undo({ after: null, undoWith: { testId: TEST, marks: [] } }, CTX)).toMatchObject({ ok: false });
  });
});
