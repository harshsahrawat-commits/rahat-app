import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase } from "../tools/context";
import { draftFrom, editedVersion } from "./spec";
import { reminderChange, reminderSummary, reminderWhenWords, type SetReminder } from "./reminders";
import { reminderRuntime, REMINDER_REFUSED, type ReminderWrites } from "./reminders-run";

const ONCE: SetReminder = { words: "Call Aarav's mother", on: "2026-11-06", at: "4 pm", repeats: null };
const db = {} as ServerSupabase;
const CARD = "cccccccc-0000-4000-8000-0000000000c1";

describe("a reminder's card", () => {
  it("reads what, about whom, when, and where it shows", () => {
    expect(reminderChange.lines({ ...ONCE, studentId: "aaaaaaaa-0000-4000-8000-00000000aa01", about: "Aarav Sharma, 4-A" })).toEqual([
      "Call Aarav's mother",
      "About Aarav Sharma, 4-A",
      "On Friday, 6 November 2026 at 4 pm",
      "At its time it shows on any Rahat page you have open, and in Waiting for you, until you press Done",
    ]);
    expect(reminderWhenWords({ on: "2026-11-13", at: "7:30 am", repeats: "weekly" })).toBe("Every Friday at 7:30 am, from Friday, 13 November 2026");
    expect(reminderWhenWords({ on: "2026-11-13", at: "8 am", repeats: "daily" })).toBe("Every day at 8 am, from Friday, 13 November 2026");
    expect(reminderWhenWords({ on: "2026-11-30", at: "8 am", repeats: "monthly" })).toBe("Every month on the 30th at 8 am, from Monday, 30 November 2026");
  });

  it("keeps its line for What Rahat did for you short", () => {
    expect(reminderSummary(ONCE)).toBe("Set a reminder: Call Aarav's mother, on Friday, 6 November 2026 at 4 pm");
    expect(reminderSummary({ ...ONCE, repeats: "weekly" })).toBe("Set a reminder: Call Aarav's mother, every Friday at 4 pm, from Friday, 6 November 2026");
    expect(reminderSummary({ ...ONCE, words: "x".repeat(500) }).length).toBeLessThanOrEqual(300);
  });

  it("lets Edit change the words, day, time and how often, and take the child off", () => {
    const filed = { ...ONCE, repeats: "weekly" as const, studentId: "aaaaaaaa-0000-4000-8000-00000000aa01", about: "Aarav Sharma, 4-A" };
    const draft = draftFrom(reminderChange, filed);
    expect(draft).toEqual({ words: "Call Aarav's mother", on: "2026-11-06", at: "4 pm", repeats: "weekly", studentId: filed.studentId });
    expect(editedVersion(reminderChange, filed, { ...draft, at: "16:30", repeats: "", studentId: "" })).toMatchObject({ at: "16:30", repeats: null, studentId: null });
    expect(editedVersion(reminderChange, filed, { ...draft, at: "teatime" })).toBeNull();
    expect(editedVersion(reminderChange, filed, { ...draft, repeats: "yearly" })).toBeNull();
  });
});

function writes(over: Partial<ReminderWrites> = {}) {
  return {
    schoolOf: vi.fn(async () => "school-dev"),
    set: vi.fn(async () => ({ ok: true as const, id: "rrrrrrrr-0000-4000-8000-0000000000r1" })),
    takeBack: vi.fn(async () => ({ ok: true as const, taken: true })),
    ...over,
  };
}

describe("setting a reminder", () => {
  it("sets exactly the card's version for the card's school, keyed by the card, at its time in India", async () => {
    const w = writes();
    const done = await reminderRuntime(w).carryOut({ ...ONCE, studentId: "aaaaaaaa-0000-4000-8000-00000000aa01", about: "Aarav Sharma, 4-A" }, { slug: "dev-school", db, cardId: CARD });
    expect(w.schoolOf).toHaveBeenCalledWith(db, CARD);
    expect(w.set).toHaveBeenCalledWith(db, {
      schoolId: "school-dev",
      key: CARD,
      words: "Call Aarav's mother",
      firstAt: "2026-11-06T10:30:00.000Z",
      repeats: null,
      studentId: "aaaaaaaa-0000-4000-8000-00000000aa01",
      cardId: CARD,
    });
    expect(done).toEqual({
      ok: true,
      summary: "Set a reminder: Call Aarav's mother, on Friday, 6 November 2026 at 4 pm",
      before: null,
      after: { reminderId: "rrrrrrrr-0000-4000-8000-0000000000r1", words: "Call Aarav's mother", firstAt: "2026-11-06T10:30:00.000Z", repeats: null, studentId: "aaaaaaaa-0000-4000-8000-00000000aa01" },
      undoWith: { takeBack: "rrrrrrrr-0000-4000-8000-0000000000r1" },
    });
  });

  it("says why when nothing was set: a passed time, a child out of reach, not the person's card, anything else", async () => {
    const run = (w: ReturnType<typeof writes>) => reminderRuntime(w).carryOut(ONCE, { slug: "dev-school", db, cardId: CARD });
    expect(await run(writes({ set: vi.fn(async () => ({ ok: false as const, hint: "reminder_past" })) }))).toEqual({ ok: false, reason: "past", words: REMINDER_REFUSED.past });
    expect(await run(writes({ set: vi.fn(async () => ({ ok: false as const, hint: "memory_out_of_reach" })) }))).toEqual({ ok: false, reason: "child", words: REMINDER_REFUSED.child });
    expect(await run(writes({ set: vi.fn(async () => ({ ok: false as const, hint: null })) }))).toEqual({ ok: false, reason: "refused", words: REMINDER_REFUSED.other });
    const noCard = writes({ schoolOf: vi.fn(async () => null) });
    expect(await run(noCard)).toEqual({ ok: false, reason: "refused", words: REMINDER_REFUSED.other });
    expect(noCard.set).not.toHaveBeenCalled();
    const w = writes();
    expect(await reminderRuntime(w).carryOut({ ...ONCE, at: "teatime" }, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: false, reason: "not_valid" });
    expect(w.set).not.toHaveBeenCalled();
  });

  it("Undo takes it back while untouched, and leaves one done, put off or stopped since", async () => {
    const change = { after: { reminderId: "r1" }, undoWith: { takeBack: "r1" } };
    const ctx = { slug: "dev-school", db, cardId: CARD };
    const w = writes();
    expect(await reminderRuntime(w).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(w.takeBack).toHaveBeenCalledWith(db, "r1");
    expect(await reminderRuntime(writes({ takeBack: vi.fn(async () => ({ ok: true as const, taken: false })) })).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await reminderRuntime(writes({ takeBack: vi.fn(async () => ({ ok: false as const, hint: "reminder_not_yours" })) })).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await reminderRuntime(writes({ takeBack: vi.fn(async () => ({ ok: false as const, hint: null })) })).undo(change, ctx)).toEqual({ ok: false, words: REMINDER_REFUSED.other });
    expect(await reminderRuntime(writes()).undo({ after: null, undoWith: null }, ctx)).toMatchObject({ ok: false });
  });
});
