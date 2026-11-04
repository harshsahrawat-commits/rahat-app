import { describe, expect, it, vi } from "vitest";
import { DIARY_TOOL } from "./diary";
import { changeSpec, draftFrom, editedVersion } from "./index";
import { MARKS_TOOL } from "./marks";
import { NOTICE_TOOL } from "./notices";
import { ACCEPT_TOOL, MOVE_TOOL, SIGN_IN_TOOL, TEST_RESULT_TOOL } from "./office";
import { PARENT_DIARY_TOOL, parentDiaryChange, parentDiarySummary } from "./parent-diary";
import { parentChangeRuntime, parentDiaryRuntime, type ParentDiaryActions } from "./parent-diary-run";
import { REGISTER_TOOL } from "./register";

vi.mock("next/server", () => ({ after: vi.fn() }));

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const AARAV = { id: "bbbbbbbb-0000-4000-8000-000000000001", name: "Aarav Mehta" };
const CARD = "cccccccc-0000-4000-8000-000000000001";
const ENTRY = "eeeeeeee-0000-4000-8000-000000000001";
const ctx = { slug: "", db: {} as never, cardId: CARD };

function actions(over: Partial<ParentDiaryActions> = {}): ParentDiaryActions {
  return {
    remember: vi.fn(async () => ({ ok: true as const, value: ENTRY })),
    forget: vi.fn(async () => ({ ok: true as const, value: { namespace: "ns", documentIds: ["d1"] } })),
    read: vi.fn(async () => ({ body: "Aarav's fees are due on Friday", kind: "note", student_id: AARAV.id, replaced_at: null, until_on: null })),
    copy: vi.fn(),
    uncopy: vi.fn(),
    ...over,
  };
}

describe("a parent's diary card", () => {
  it("reads the words, then a note or a preference and the child it is about", () => {
    expect(parentDiaryChange.lines({ words: "Aarav's fees are due on Friday", kind: "note", child: AARAV })).toEqual(["Aarav's fees are due on Friday", "A note about Aarav Mehta"]);
    expect(parentDiaryChange.lines({ words: "Call me after 5 pm", kind: "preference", child: null })).toEqual(["Call me after 5 pm", "Something you prefer"]);
    expect(changeSpec(PARENT_DIARY_TOOL)).toBe(parentDiaryChange);
    expect(parentDiaryChange.title).toBe("Add to your diary");
  });

  it("opens Edit with the words and the kind, keeps the child, and checks the edit as the server does", () => {
    const proposal = { words: "Aarav's fees are due on Friday", kind: "note", child: AARAV };
    expect(draftFrom(parentDiaryChange, proposal)).toEqual({ words: "Aarav's fees are due on Friday", kind: "note" });
    expect(editedVersion(parentDiaryChange, proposal, { words: " Fees due Friday ", kind: "preference" })).toEqual({ words: "Fees due Friday", kind: "preference", child: AARAV });
    expect(editedVersion(parentDiaryChange, proposal, { words: "", kind: "note" })).toBeNull();
    expect(editedVersion(parentDiaryChange, proposal, { words: "Fees", kind: "promise" })).toBeNull();
    // Never a day it is due: a parent's diary keeps no promises.
    expect(parentDiaryChange.schema.safeParse({ ...proposal, dueOn: "2026-11-06" }).data).toEqual(proposal);
    expect(parentDiaryChange.schema.safeParse({ ...proposal, child: { id: "s-aarav", name: "Aarav" } }).success).toBe(false);
  });

  it("keeps its line for What Rahat did for you within 300 characters", () => {
    expect(parentDiarySummary({ words: "Aarav's fees are due on Friday", kind: "note", child: AARAV })).toBe("Added to your diary: Aarav's fees are due on Friday");
    const long = parentDiarySummary({ words: "a ".repeat(500), kind: "note", child: null });
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("carrying out a parent's diary card", () => {
  it("writes the approved version as the parent's own Save does, keyed by the card, on the parent side, then sends its copy", async () => {
    const a = actions();
    const done = await parentDiaryRuntime(SCHOOL, a).carryOut({ words: "Aarav's fees are due on Friday", kind: "note", child: AARAV }, ctx);
    expect(done).toEqual({
      ok: true,
      summary: "Added to your diary: Aarav's fees are due on Friday",
      before: null,
      after: { entryId: ENTRY, kind: "note", words: "Aarav's fees are due on Friday", childId: AARAV.id },
      undoWith: { forget: ENTRY },
    });
    expect(a.remember).toHaveBeenCalledWith(ctx.db, {
      schoolId: SCHOOL,
      key: CARD,
      side: "parent",
      kind: "note",
      body: "Aarav's fees are due on Friday",
      aboutOn: null,
      dueOn: null,
      studentId: AARAV.id,
      sectionId: null,
      applicationId: null,
      staffId: null,
      sourcePlace: "Ask Rahat",
    });
    expect(a.copy).toHaveBeenCalledWith(ctx.db, ENTRY, SCHOOL);
  });

  it("writes a preference about no child, and passes the database's refusal on in words, with no copy", async () => {
    const a = actions();
    await parentDiaryRuntime(SCHOOL, a).carryOut({ words: "Call me after 5 pm", kind: "preference", child: null }, ctx);
    expect(a.remember).toHaveBeenCalledWith(ctx.db, expect.objectContaining({ kind: "preference", studentId: null }));
    const refused = actions({ remember: vi.fn(async () => ({ ok: false as const, refusal: "out_of_reach" as const })) });
    const said = await parentDiaryRuntime(SCHOOL, refused).carryOut({ words: "Note", kind: "note", child: AARAV }, ctx);
    expect(said).toMatchObject({ ok: false, reason: "out_of_reach" });
    expect(refused.copy).not.toHaveBeenCalled();
    expect(await parentDiaryRuntime(SCHOOL, actions()).carryOut({ words: "", kind: "note", child: null }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
  });

  it("knows the parent's diary card alone, so a parent's tap never carries out a staff change", () => {
    const runtime = parentChangeRuntime(SCHOOL);
    expect(runtime(PARENT_DIARY_TOOL)).not.toBeNull();
    for (const staff of [DIARY_TOOL, REGISTER_TOOL, MARKS_TOOL, NOTICE_TOOL, MOVE_TOOL, TEST_RESULT_TOOL, SIGN_IN_TOOL, ACCEPT_TOOL]) expect(runtime(staff)).toBeNull();
  });
});

describe("undoing a parent's diary card", () => {
  const change = { after: { entryId: ENTRY, kind: "note", words: "Aarav's fees are due on Friday", childId: AARAV.id }, undoWith: { forget: ENTRY } };

  it("deletes the entry when it is as Rahat wrote it, and takes its copies out", async () => {
    const a = actions();
    expect(await parentDiaryRuntime(SCHOOL, a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.forget).toHaveBeenCalledWith(ctx.db, ENTRY);
    expect(a.uncopy).toHaveBeenCalledWith({ namespace: "ns", documentIds: ["d1"] });
  });

  it("leaves it as it is when it was corrected, closed, changed or deleted since", async () => {
    const now = { body: "Aarav's fees are due on Friday", kind: "note", student_id: AARAV.id, replaced_at: null, until_on: null };
    for (const read of [null, { ...now, replaced_at: "2026-11-04T10:00:00Z" }, { ...now, until_on: "2026-11-05" }, { ...now, body: "Fees" }, { ...now, kind: "preference" }, { ...now, student_id: null }]) {
      const a = actions({ read: vi.fn(async () => read) });
      expect(await parentDiaryRuntime(SCHOOL, a).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.forget).not.toHaveBeenCalled();
    }
  });

  it("says so when the delete is refused, or there is nothing to undo with", async () => {
    const refused = actions({ forget: vi.fn(async () => ({ ok: false as const, refusal: "not_yours" as const })) });
    expect(await parentDiaryRuntime(SCHOOL, refused).undo(change, ctx)).toMatchObject({ ok: false });
    expect(refused.uncopy).not.toHaveBeenCalled();
    expect(await parentDiaryRuntime(SCHOOL, actions()).undo({ after: null, undoWith: null }, ctx)).toEqual({ ok: false, words: "Rahat can't find what it wrote." });
  });
});
