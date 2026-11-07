import { describe, expect, it, vi } from "vitest";
import { CARD_WAITING } from "../cards";
import { inIndia } from "../schedule";
import type { ServerSupabase, StaffToolContext } from "./context";
import { reminderTools, type ReminderReads } from "./reminders";

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-06", sections: async () => [], who: { admin: false, codes: [] } };

const AARAV = { id: "aaaaaaaa-0000-4000-8000-00000000aa01", name: "Aarav Sharma", admissionNo: "1023", place: { kind: "in" as const, label: "4-A" } };
const AARAV_J = { id: "aaaaaaaa-0000-4000-8000-00000000aa02", name: "Aarav Jain", admissionNo: "1088", place: { kind: "in" as const, label: "4-B" } };

/** Friday, 6 November 2026, 10 am in India; the children a search finds, and those the person may write about. */
function reads(o: { found?: (typeof AARAV)[]; mine?: string[]; more?: boolean; now?: Date } = {}) {
  return {
    searchChildren: vi.fn(async () => ({ children: o.found ?? [], more: o.more ?? false })),
    mayWriteAbout: vi.fn(async (_db: unknown, _school: string, ids: string[]) => new Set(ids.filter((id) => (o.mine ?? []).includes(id)))),
    now: () => o.now ?? inIndia("2026-11-06", "10:00"),
  } as unknown as ReminderReads & { searchChildren: ReturnType<typeof vi.fn> };
}

const setReminder = (r = reads()) => reminderTools(ctx, r)[0]!;
const ASK = { words: "Call Aarav's mother", on: "2026-11-06" as string | null, at: "4 pm" as string | null, repeats: null as "daily" | "weekly" | "monthly" | null, child: null as string | null };

describe("set_reminder", () => {
  it("sets a reminder that goes off once at once, on a card with Undo, and writes nothing itself", async () => {
    const done = await setReminder().run(ASK, undefined);
    expect(done.card).toEqual({
      tool: "set_reminder",
      title: "Set a reminder",
      proposal: { words: "Call Aarav's mother", on: "2026-11-06", at: "4 pm", repeats: null },
      cannotUndo: false,
      setAtOnce: true,
    });
    // What the model reads until the socket has set it.
    expect(done.output).toEqual({ waiting: CARD_WAITING });
    expect(done.line).toBe("Reminder to set");
  });

  it("puts a repeating reminder on a card that waits for Approve, starting on the day given", async () => {
    const done = await setReminder().run({ ...ASK, on: "2026-11-13", at: "15:30", repeats: "weekly" }, undefined);
    expect(done.card).toMatchObject({ proposal: { on: "2026-11-13", at: "3:30 pm", repeats: "weekly" }, setAtOnce: false });
    expect(done.line).toBe("Card waiting: set a repeating reminder");
  });

  it("goes off at 8 am when no time is named, and today when no day is", async () => {
    const early = reads({ now: inIndia("2026-11-06", "07:00") });
    expect((await setReminder(early).run({ ...ASK, on: null, at: null }, undefined)).card?.proposal).toMatchObject({ on: "2026-11-06", at: "8 am" });
    expect((await setReminder().run({ ...ASK, on: "2026-11-09", at: null }, undefined)).card?.proposal).toMatchObject({ on: "2026-11-09", at: "8 am" });
  });

  it("refuses a time that has passed, the 8 am of today included, and a time it cannot read, asking the person instead", async () => {
    const passed = await setReminder().run({ ...ASK, at: "9 am" }, undefined);
    expect(passed.card).toBeUndefined();
    expect(passed.output).toEqual({ notProposed: "9 am on 2026-11-06 has passed (it is now 10 am on 2026-11-06). Ask the person for a time still to come." });
    const today = await setReminder().run({ ...ASK, on: null, at: null }, undefined);
    expect(today.card).toBeUndefined();
    expect(JSON.stringify(today.output)).toContain("8 am, the time a reminder takes when none is named,");
    const yesterday = await setReminder().run({ ...ASK, on: "2026-11-05", at: "4 pm" }, undefined);
    expect(yesterday.card).toBeUndefined();
    const unread = await setReminder().run({ ...ASK, at: "teatime" }, undefined);
    expect(unread.card).toBeUndefined();
    expect(unread.line).toBe("Which time?");
    // A reminder for "now" still sets.
    expect((await setReminder(reads({ now: inIndia("2026-11-06", "16:02") })).run(ASK, undefined)).card).toBeDefined();
  });

  it("files it under the one child the person may write about, asks which when two fit, and says when none does", async () => {
    const one = reads({ found: [AARAV, AARAV_J], mine: [AARAV.id] });
    const filed = await setReminder(one).run({ ...ASK, child: "Aarav" }, undefined);
    expect(filed.card?.proposal).toMatchObject({ studentId: AARAV.id, about: "Aarav Sharma, 4-A" });
    expect(one.searchChildren).toHaveBeenCalledWith({ supabase: ctx.db, schoolId: "school-dev" }, "Aarav", "2026-11-06");

    const two = await setReminder(reads({ found: [AARAV, AARAV_J], mine: [AARAV.id, AARAV_J.id] })).run({ ...ASK, child: "Aarav" }, undefined);
    expect(two.card).toBeUndefined();
    expect(two.output).toMatchObject({ children: [{ name: "Aarav Sharma" }, { name: "Aarav Jain" }] });

    const none = await setReminder(reads({ found: [AARAV], mine: [] })).run({ ...ASK, child: "Aarav" }, undefined);
    expect(none.card?.proposal).not.toHaveProperty("studentId");
    expect(none.output).toMatchObject({ notFiled: 'No child called "Aarav" is one this person may write about in their diary, so the reminder is filed under no child.' });
  });
});
