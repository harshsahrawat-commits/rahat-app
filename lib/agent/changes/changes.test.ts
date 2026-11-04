import { describe, expect, it, vi } from "vitest";
import { changeSpec, draftFrom, editedVersion } from "./index";
import { diaryChange, diarySummary } from "./diary";
import { diaryRuntime, type DiaryActions } from "./carry-out";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));

describe("the diary card", () => {
  it("reads a promise and a note, day first", () => {
    expect(diaryChange.lines({ words: "Call Aarav's mother", dueOn: "2026-11-06" })).toEqual(["Call Aarav's mother", "A promise, due Friday, 6 November 2026"]);
    expect(diaryChange.lines({ words: "Prefers calls after 5", dueOn: null })).toEqual(["Prefers calls after 5", "A note, with no day it is due"]);
    expect(changeSpec("add_to_diary")).toBe(diaryChange);
    expect(changeSpec("mark_absent")).toBeNull();
  });

  it("opens Edit with the proposal's fields and checks the edit as the server does", () => {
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
const AFTER = { entryId: "entry-1", kind: "commitment", words: "Call Aarav's mother", dueOn: "2026-11-06" };

describe("carrying out the diary card", () => {
  it("writes the approved version through My memory's own action, keyed by the card, and keeps its way back", async () => {
    const a = actions();
    const done = await diaryRuntime(a).carryOut({ words: "Call Aarav's mother", dueOn: "2026-11-06" }, CTX);
    expect(a.save).toHaveBeenCalledWith("dev-school", expect.objectContaining({ key: CTX.cardId, entryId: null, kind: "commitment", body: "Call Aarav's mother", dueOn: "2026-11-06", sourcePlace: "Ask Rahat" }));
    expect(done).toEqual({ ok: true, summary: "Added to your diary: Call Aarav's mother, due Friday, 6 November 2026", before: null, after: AFTER, undoWith: { forget: "entry-1" } });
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
