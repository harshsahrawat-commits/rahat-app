/**
 * The server's half of a reminder Rahat sets (./reminders.ts holds the
 * card's pure half): setting exactly the version on the card, and Undo.
 *
 * A reminder is written only through its functions (migration
 * 20261106210000), under the person's own sign-in: rahat_set_reminder()
 * keeps it for the signed-in person at the card's school, refuses a time
 * that has passed and a child they may not write about, checks the card is
 * their own, and keys the write by the card, so a second Approve sets one.
 * The card's school is read under the same sign-in, so only the person's own
 * card is found and the reminder takes its school, never anything the model
 * wrote.
 *
 * Undo, for 30 minutes, takes the reminder away while nobody touched it
 * (rahat_take_back_reminder()); one already done, put off or stopped is left
 * as it is, and the person is told so.
 *
 * The writes are handed in, so the tests run without a database.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { firstAt, reminderSummary, SetReminder } from "./reminders";

export type ReminderWrites = {
  /** The card's school, read under the person's own sign-in; null when it is not their card. */
  schoolOf(db: ServerSupabase, cardId: string): Promise<string | null>;
  /** rahat_set_reminder(), under the same sign-in: the reminder's id, or the database's refusal by its hint. */
  set(
    db: ServerSupabase,
    r: { schoolId: string; key: string; words: string; firstAt: string; repeats: string | null; studentId: string | null; cardId: string },
  ): Promise<{ ok: true; id: string } | { ok: false; hint: string | null }>;
  /** rahat_take_back_reminder(): whether it was taken away, or the database's refusal by its hint. */
  takeBack(db: ServerSupabase, id: string): Promise<{ ok: true; taken: boolean } | { ok: false; hint: string | null }>;
};

const REAL: ReminderWrites = {
  async schoolOf(db, cardId) {
    const row = readData(await db.from("rahat_cards").select("school_id").eq("id", cardId).maybeSingle());
    return row?.school_id ?? null;
  },
  async set(db, r) {
    const { data, error } = await db.rpc("rahat_set_reminder", {
      s: r.schoolId,
      p_key: r.key,
      p_words: r.words,
      p_first_at: r.firstAt,
      p_repeats: r.repeats,
      p_student: r.studentId,
      p_card: r.cardId,
    });
    if (error) return { ok: false, hint: error.hint ?? null };
    return typeof data === "string" ? { ok: true, id: data } : { ok: false, hint: null };
  },
  async takeBack(db, id) {
    const { data, error } = await db.rpc("rahat_take_back_reminder", { p_id: id });
    if (error) return { ok: false, hint: error.hint ?? null };
    return { ok: true, taken: data === true };
  },
};

/** What the person reads when a reminder could not be set, by the database's refusal. */
export const REMINDER_REFUSED = {
  past: "That time has passed, so nothing was set. Ask Rahat again with a time still to come.",
  child: "That child isn't one you can file a reminder under, so nothing was set. Edit the card and take the child off, or ask again.",
  other: "Rahat couldn't set this reminder, so nothing was set. Try again in a moment.",
  notValid: "The words, the day or the time were not right.",
} as const;

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function reminderRuntime(writes: ReminderWrites = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = SetReminder.safeParse(final);
      const at = parsed.success ? firstAt(parsed.data) : null;
      if (!parsed.success || !at) return { ok: false, reason: "not_valid", words: REMINDER_REFUSED.notValid };
      const r = parsed.data;
      const schoolId = await writes.schoolOf(ctx.db, ctx.cardId);
      if (!schoolId) return { ok: false, reason: "refused", words: REMINDER_REFUSED.other };
      const studentId = r.studentId ?? null;
      const set = await writes.set(ctx.db, {
        schoolId,
        key: ctx.cardId,
        words: r.words,
        firstAt: at.toISOString(),
        repeats: r.repeats,
        studentId,
        cardId: ctx.cardId,
      });
      if (!set.ok) {
        if (set.hint === "reminder_past") return { ok: false, reason: "past", words: REMINDER_REFUSED.past };
        // memory_about_checks, the diary's own rule for the child.
        if (set.hint === "memory_out_of_reach") return { ok: false, reason: "child", words: REMINDER_REFUSED.child };
        return { ok: false, reason: "refused", words: REMINDER_REFUSED.other };
      }
      return {
        ok: true,
        summary: reminderSummary(r),
        before: null,
        after: { reminderId: set.id, words: r.words, firstAt: at.toISOString(), repeats: r.repeats, studentId },
        undoWith: { takeBack: set.id },
      };
    },

    async undo(change, ctx) {
      const id = str(change.undoWith?.takeBack);
      if (!id) return { ok: false, words: "Rahat can't find the reminder it set." };
      const taken = await writes.takeBack(ctx.db, id);
      if (taken.ok) return { ok: true, outcome: taken.taken ? "undone" : "changed_since" };
      // Gone already (the person left the school's staff): nothing to take back.
      if (taken.hint === "reminder_not_yours") return { ok: true, outcome: "changed_since" };
      return { ok: false, words: REMINDER_REFUSED.other };
    },
  };
}
