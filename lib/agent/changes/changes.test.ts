import { describe, expect, it, vi } from "vitest";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import { diaryChange, diarySummary } from "./diary";
import { diaryRuntime, type DiaryActions } from "./carry-out";
import { registerChange, registerSummary } from "./register";
import { registerRuntime, type MarkNow, type RegisterActions } from "./register-run";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));
vi.mock("@/app/actions/attendance", () => ({ markAttendance: vi.fn(), takeBackAttendanceMark: vi.fn() }));

const AARAV_ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const entry = (o: { words: string; dueOn: string | null; studentId?: string | null; about?: string | null }) => o;

describe("the diary card", () => {
  it("reads a promise and a note, day first", () => {
    expect(diaryChange.lines(entry({ words: "Call Aarav's mother", dueOn: "2026-11-06" }))).toEqual(["Call Aarav's mother", "A promise, due Friday, 6 November 2026"]);
    expect(diaryChange.lines(entry({ words: "Prefers calls after 5", dueOn: null }))).toEqual(["Prefers calls after 5", "A note, with no day it is due"]);
    expect(changeSpec("add_to_diary")).toBe(diaryChange);
    expect(changeSpec("mark_absent")).toBeNull();
  });

  it("says which child an entry is filed under, and drops the line once Edit takes the child off", () => {
    const aboutAarav = entry({ words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: AARAV_ID, about: "Aarav Sharma, 4-A" });
    expect(diaryChange.lines(aboutAarav)).toEqual(["Call Aarav's mother", "About Aarav Sharma, 4-A", "A promise, due Friday, 6 November 2026"]);
    expect(diaryChange.lines({ ...aboutAarav, studentId: null })).toEqual(["Call Aarav's mother", "A promise, due Friday, 6 November 2026"]);
    const about = fieldsOf(diaryChange, aboutAarav).find((f) => f.key === "studentId")!;
    expect(about).toMatchObject({ label: "About", kind: "choice", optional: true });
    expect(about.options).toEqual([
      { value: AARAV_ID, label: "Aarav Sharma, 4-A" },
      { value: "", label: "Not about a child" },
    ]);
    expect(draftFrom(diaryChange, aboutAarav)).toEqual({ words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: AARAV_ID });
    expect(editedVersion(diaryChange, aboutAarav, { words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: "" })).toMatchObject({ studentId: null });
    expect(editedVersion(diaryChange, aboutAarav, { words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: AARAV_ID })).toMatchObject({ studentId: AARAV_ID });
    // An entry about no child offers no About field.
    expect(fieldsOf(diaryChange, entry({ words: "Check the fee list", dueOn: null })).map((f) => f.key)).toEqual(["words", "dueOn"]);
  });

  it("opens Edit with the proposal's fields and checks the edit as the server does, a card from before a child was named included", () => {
    const proposal = { words: "Call Aarav's mother", dueOn: "2026-11-06" };
    expect(draftFrom(diaryChange, proposal)).toEqual({ words: "Call Aarav's mother", dueOn: "2026-11-06" });
    expect(draftFrom(diaryChange, { words: "Call", dueOn: null })).toEqual({ words: "Call", dueOn: "" });
    expect(editedVersion(diaryChange, proposal, { words: " Call Aarav's father ", dueOn: "" })).toEqual({ words: "Call Aarav's father", dueOn: null });
    expect(editedVersion(diaryChange, proposal, { words: "", dueOn: "2026-11-06" })).toBeNull();
    expect(editedVersion(diaryChange, proposal, { words: "Call", dueOn: "6/11" })).toBeNull();
  });

  it("keeps its line for What Rahat did for you within 300 characters", () => {
    expect(diarySummary({ words: "Call Aarav's mother", dueOn: "2026-11-06" })).toBe("Added to your diary: Call Aarav's mother, due Friday, 6 November 2026");
    const long = diarySummary({ words: "a ".repeat(500), dueOn: "2026-11-06" });
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long).toMatch(/…, due Friday, 6 November 2026$/);
  });
});

function actions(over: Partial<DiaryActions> = {}) {
  return {
    save: vi.fn(async () => ({ ok: true as const, id: "entry-1" })),
    forget: vi.fn(async () => ({ ok: true as const })),
    read: vi.fn(async () => ({ body: "Call Aarav's mother", due_on: "2026-11-06", done_at: null, replaced_at: null, until_on: null })),
    ...over,
  } as unknown as DiaryActions & { save: ReturnType<typeof vi.fn>; forget: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

const CTX = { slug: "dev-school", db: {} as never, cardId: "0b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e" };
const AFTER = { entryId: "entry-1", kind: "commitment", words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: null };

describe("carrying out the diary card", () => {
  it("writes the approved version through My memory's own action, keyed by the card, and keeps its way back", async () => {
    const a = actions();
    const done = await diaryRuntime(a).carryOut({ words: "Call Aarav's mother", dueOn: "2026-11-06" }, CTX);
    expect(a.save).toHaveBeenCalledWith("dev-school", expect.objectContaining({ key: CTX.cardId, entryId: null, kind: "commitment", body: "Call Aarav's mother", dueOn: "2026-11-06", sourcePlace: "Ask Rahat" }));
    expect(done).toEqual({ ok: true, summary: "Added to your diary: Call Aarav's mother, due Friday, 6 November 2026", before: null, after: AFTER, undoWith: { forget: "entry-1" } });
  });

  it("files the entry under the child the card names, and under none once Edit took the child off", async () => {
    const a = actions();
    const done = await diaryRuntime(a).carryOut({ words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: AARAV_ID, about: "Aarav Sharma, 4-A" }, CTX);
    expect(a.save).toHaveBeenCalledWith("dev-school", expect.objectContaining({ studentId: AARAV_ID, sectionId: null, applicationId: null, staffId: null }));
    expect(done).toMatchObject({ ok: true, after: { ...AFTER, studentId: AARAV_ID } });
    const b = actions();
    await diaryRuntime(b).carryOut({ words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: null, about: "Aarav Sharma, 4-A" }, CTX);
    expect(b.save).toHaveBeenCalledWith("dev-school", expect.objectContaining({ studentId: null }));
  });

  it("writes a note when there is no day, and passes the action's refusal on", async () => {
    const a = actions({ save: vi.fn(async () => ({ ok: false as const, error: "You are not on this school's staff." })) });
    expect(await diaryRuntime(a).carryOut({ words: "Prefers calls", dueOn: null }, CTX)).toEqual({ ok: false, reason: "refused", words: "You are not on this school's staff." });
    expect(a.save).toHaveBeenCalledWith("dev-school", expect.objectContaining({ kind: "note", dueOn: null }));
    expect(await diaryRuntime(actions()).carryOut({ words: "" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});

describe("undoing the diary card", () => {
  it("deletes the entry when it is as Rahat wrote it", async () => {
    const a = actions();
    expect(await diaryRuntime(a).undo({ after: AFTER, undoWith: { forget: "entry-1" } }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.forget).toHaveBeenCalledWith("dev-school", "entry-1");
  });

  it("leaves it as it is when it was corrected, closed, done, changed or deleted since", async () => {
    const now = { body: "Call Aarav's mother", due_on: "2026-11-06", done_at: null, replaced_at: null, until_on: null };
    for (const since of [{ replaced_at: "x" }, { until_on: "2026-11-05" }, { done_at: "x" }, { body: "Call Aarav's father" }, { due_on: "2026-11-07" }]) {
      const a = actions({ read: vi.fn(async () => ({ ...now, ...since })) });
      expect(await diaryRuntime(a).undo({ after: AFTER, undoWith: { forget: "entry-1" } }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.forget).not.toHaveBeenCalled();
    }
    const gone = actions({ read: vi.fn(async () => null) });
    expect(await diaryRuntime(gone).undo({ after: AFTER, undoWith: { forget: "entry-1" } }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("says so when the delete is refused, or there is nothing to undo with", async () => {
    const a = actions({ forget: vi.fn(async () => ({ ok: false as const, error: "Couldn't reach Rahat just now." })) });
    expect(await diaryRuntime(a).undo({ after: AFTER, undoWith: { forget: "entry-1" } }, CTX)).toEqual({ ok: false, words: "Couldn't reach Rahat just now." });
    expect(await diaryRuntime(actions()).undo({ after: AFTER, undoWith: null }, CTX)).toMatchObject({ ok: false });
  });
});

// ── The register card (pull request 9) ──────────────────────────────────────

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SECTION = uid(40);
const AARAV = { studentId: uid(1), name: "Aarav Mehta", rollNo: "1", status: "absent" as const, was: null };
const RIYA = { studentId: uid(2), name: "Riya Kapoor", rollNo: "2", status: "absent" as const, was: "present" as const };
const CARD = { sectionId: SECTION, section: "3-A", day: "2026-11-04", marks: [AARAV, RIYA] };

describe("the register card", () => {
  it("reads the Section and day, then each mark with the children it gives, and what a child had before", () => {
    expect(changeSpec("mark_register")).toBe(registerChange);
    expect(registerChange.lines(CARD)).toEqual(["3-A's register for Wednesday, 4 November 2026", "Absent: Aarav Mehta, Riya Kapoor (was Present)"]);
    const many = { ...CARD, marks: [AARAV, RIYA, { ...AARAV, studentId: uid(3), name: "Ishaan Verma", status: "present" as const }, ...[4, 5, 6, 7].map((n) => ({ ...AARAV, studentId: uid(n), name: `Child ${n}`, status: "present" as const }))] };
    expect(registerChange.lines(many)).toEqual([
      "3-A's register for Wednesday, 4 November 2026",
      "Present (5): Ishaan Verma, Child 4, Child 5, Child 6, Child 7",
      "Absent: Aarav Mehta, Riya Kapoor (was Present)",
    ]);
  });

  it("opens Edit with a choice of mark for each child, and checks the edit as the server does", () => {
    const fields = fieldsOf(registerChange, CARD);
    expect(fields.map((f) => [f.key, f.label, f.kind])).toEqual([
      ["marks.0.status", "Aarav Mehta, roll 1", "choice"],
      ["marks.1.status", "Riya Kapoor, roll 2", "choice"],
    ]);
    expect(fields[0]!.options?.map((o) => o.label)).toEqual(["Present", "Absent", "Approved leave", "Medical leave"]);
    expect(draftFrom(registerChange, CARD)).toEqual({ "marks.0.status": "absent", "marks.1.status": "absent" });
    const edited = editedVersion(registerChange, CARD, { "marks.0.status": "absent", "marks.1.status": "medical_leave" });
    expect(edited).toEqual({ ...CARD, marks: [AARAV, { ...RIYA, status: "medical_leave" }] });
    // The proposal itself is left as it was.
    expect(CARD.marks[1]!.status).toBe("absent");
    expect(editedVersion(registerChange, CARD, { "marks.0.status": "late", "marks.1.status": "absent" })).toBeNull();
    expect(fieldsOf(registerChange, { section: "3-A" })).toEqual([]);
  });

  it("refuses a card that names a child twice", () => {
    expect(registerChange.schema.safeParse({ ...CARD, marks: [AARAV, { ...AARAV, status: "present" }] }).success).toBe(false);
  });

  it("keeps its line for What Rahat did for you within 300 characters", () => {
    expect(registerSummary("3-A", "2026-11-04", [AARAV, RIYA])).toBe("Marked 3-A's register for Wednesday, 4 November 2026: Aarav Mehta and Riya Kapoor absent");
    expect(registerSummary("3-A", "2026-11-04", [{ name: "Ishaan Verma", status: "present" }, AARAV])).toBe(
      "Marked 3-A's register for Wednesday, 4 November 2026: Ishaan Verma present; Aarav Mehta absent",
    );
    const forty = Array.from({ length: 40 }, (_, i) => ({ name: `Child Number ${i + 1}`, status: "present" as const }));
    const line = registerSummary("3-A", "2026-11-04", forty);
    expect(line.length).toBeLessThanOrEqual(300);
    expect(line).toMatch(/and \d+ more present$/);
  });
});

function registerActions(over: Partial<RegisterActions> = {}) {
  let n = 0;
  return {
    mark: vi.fn(async () => ({ ok: true as const })),
    takeBack: vi.fn(async () => ({ ok: true as const, outcome: "taken_back" as const })),
    read: vi.fn(async () => {
      n += 1;
      // Before: Riya present, Aarav not marked. After: both absent.
      return n === 1
        ? new Map([[uid(2), { id: "mark-riya", status: "present" as const, notes: "Came at 10", markedAt: "2026-11-04T03:00:00.000001+00:00" }]])
        : new Map([
            [uid(1), { id: "mark-aarav", status: "absent" as const, notes: null, markedAt: "2026-11-04T09:31:12.123456+00:00" }],
            [uid(2), { id: "mark-riya", status: "absent" as const, notes: "Came at 10", markedAt: "2026-11-04T09:31:12.234567+00:00" }],
          ]);
    }),
    ...over,
  } as unknown as RegisterActions & { mark: ReturnType<typeof vi.fn>; takeBack: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

const MADE = [
  { studentId: uid(1), name: "Aarav Mehta", markId: "mark-aarav", status: "absent", markedAt: "2026-11-04T09:31:12.123456+00:00", notes: null, was: null },
  { studentId: uid(2), name: "Riya Kapoor", markId: "mark-riya", status: "absent", markedAt: "2026-11-04T09:31:12.234567+00:00", notes: "Came at 10", was: "present" },
];

describe("carrying out the register card", () => {
  it("makes each mark through the register's own action and keeps the way back, with each mark to the microsecond", async () => {
    const a = registerActions();
    const done = await registerRuntime(a).carryOut(CARD, CTX);
    expect(a.mark.mock.calls).toEqual([
      ["dev-school", { sectionId: SECTION, studentId: uid(1), day: "2026-11-04", status: "absent" }],
      ["dev-school", { sectionId: SECTION, studentId: uid(2), day: "2026-11-04", status: "absent" }],
    ]);
    expect(done).toEqual({
      ok: true,
      summary: "Marked 3-A's register for Wednesday, 4 November 2026: Aarav Mehta and Riya Kapoor absent",
      before: { sectionId: SECTION, day: "2026-11-04", marks: [{ studentId: uid(1), status: null }, { studentId: uid(2), status: "present" }] },
      after: { sectionId: SECTION, section: "3-A", day: "2026-11-04", marks: MADE },
      undoWith: { sectionId: SECTION, day: "2026-11-04", marks: MADE },
    });
  });

  it("leaves a child already so, and changes nothing when every child already is", async () => {
    const already = registerActions({ read: vi.fn(async () => new Map([[uid(1), { id: "m", status: "absent" as const, notes: null, markedAt: "x" }], [uid(2), { id: "n", status: "absent" as const, notes: null, markedAt: "y" }]])) });
    expect(await registerRuntime(already).carryOut(CARD, CTX)).toEqual({ ok: false, reason: "nothing_to_change", words: expect.stringContaining("already") });
    expect(already.mark).not.toHaveBeenCalled();
  });

  it("puts back the marks it made when a later one is refused, so a failed card changed nothing", async () => {
    const a = registerActions({
      mark: vi.fn(async (_slug: string, input: { studentId: string }) => (input.studentId === uid(2) ? { ok: false as const, error: "That child wasn't in this class on that day." } : { ok: true as const, markId: null })),
    });
    const done = await registerRuntime(a).carryOut(CARD, CTX);
    expect(done).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't mark Riya Kapoor: That child wasn't in this class on that day." });
    // Aarav had no mark, so his is taken back.
    expect(a.takeBack).toHaveBeenCalledWith("dev-school", { markId: "mark-aarav" });
  });

  it("refuses a version that is not a register card", async () => {
    expect(await registerRuntime(registerActions()).carryOut({ section: "3-A" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});

describe("undoing the register card", () => {
  const nowAsMade = () =>
    new Map<string, MarkNow>([
      [uid(1), { id: "mark-aarav", status: "absent", notes: null, markedAt: MADE[0]!.markedAt }],
      [uid(2), { id: "mark-riya", status: "absent", notes: "Came at 10", markedAt: MADE[1]!.markedAt }],
    ]);
  const change = { after: { marks: MADE }, undoWith: { sectionId: SECTION, day: "2026-11-04", marks: MADE } };

  it("takes back a mark made where there was none, and marks a child as they were before", async () => {
    const a = registerActions({ read: vi.fn(async () => nowAsMade()) });
    expect(await registerRuntime(a).undo(change, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.takeBack).toHaveBeenCalledWith("dev-school", { markId: "mark-aarav" });
    expect(a.mark).toHaveBeenCalledWith("dev-school", { sectionId: SECTION, studentId: uid(2), day: "2026-11-04", status: "present" });
  });

  it("leaves every mark as it is when any was changed, noted or removed since", async () => {
    const changes = [
      (m: ReturnType<typeof nowAsMade>) => m.set(uid(2), { ...m.get(uid(2))!, status: "present" }),
      (m: ReturnType<typeof nowAsMade>) => m.set(uid(1), { ...m.get(uid(1))!, notes: "Came at 11" }),
      (m: ReturnType<typeof nowAsMade>) => m.set(uid(1), { ...m.get(uid(1))!, markedAt: "2026-11-04T09:40:00+00:00" }),
      (m: ReturnType<typeof nowAsMade>) => m.delete(uid(1)),
    ];
    for (const since of changes) {
      const now = nowAsMade();
      since(now);
      const a = registerActions({ read: vi.fn(async () => now) });
      expect(await registerRuntime(a).undo(change, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.mark).not.toHaveBeenCalled();
      expect(a.takeBack).not.toHaveBeenCalled();
    }
  });

  it("says when the database found a mark changed at the last moment, when an action refuses, and when there is nothing to undo with", async () => {
    const late = registerActions({ read: vi.fn(async () => nowAsMade()), takeBack: vi.fn(async () => ({ ok: true as const, outcome: "changed_since" as const })) });
    expect(await registerRuntime(late).undo(change, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const refused = registerActions({ read: vi.fn(async () => nowAsMade()), takeBack: vi.fn(async () => ({ ok: false as const, error: "A mark can be taken back only in the half hour after it was made." })) });
    expect(await registerRuntime(refused).undo(change, CTX)).toEqual({ ok: false, words: "A mark can be taken back only in the half hour after it was made." });
    expect(await registerRuntime(registerActions()).undo({ after: null, undoWith: null }, CTX)).toMatchObject({ ok: false });
    expect(await registerRuntime(registerActions()).undo({ after: null, undoWith: { sectionId: SECTION, day: "2026-11-04", marks: [] } }, CTX)).toMatchObject({ ok: false });
  });
});
