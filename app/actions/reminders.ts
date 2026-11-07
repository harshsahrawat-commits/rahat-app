"use server";

/**
 * A reminder set by hand from "+ New" on My calendar (the My calendar plan:
 * "'+ New, Reminder' on the calendar uses the reminders already built").
 * It is the same reminder Rahat sets when asked ("remind me to …";
 * lib/agent/tools/reminders.ts): rahat_set_reminder() (migration
 * 20261106210000) adds it under the person's own sign-in, and it shows at
 * its time in the bar, in "Waiting for you" and on the calendar, until
 * Done. Typed by the person themselves, it needs no card to approve; Stop
 * is under Reminders on Your chats.
 *
 * The school comes from the address (#34). The same request key adds it
 * once, so a second press sets nothing more.
 */

import { revalidatePath } from "next/cache";
import { REMINDER_WORDS_MAX } from "@/lib/agent/changes/reminders";
import { inIndia, readClock } from "@/lib/agent/schedule";
import { isValidISODate } from "@/lib/dates";
import { REMINDER_FORM_WORDS } from "@/lib/my-calendar/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

export type ReminderInput = { words: string; on: string; at: string; repeats: "" | "daily" | "weekly" | "monthly" };
export type ReminderField = "words" | "on" | "at";
export type SetReminderResult = { ok: true } | { ok: false; error: string; field?: ReminderField };


const words = REMINDER_FORM_WORDS.errors;

/** Sets the person's reminder: their words, its first day and time, and how it repeats. */
export async function setReminder(slug: string, requestKey: string, input: ReminderInput): Promise<SetReminderResult> {
  const text = input.words.trim();
  if (text === "") return { ok: false, error: words.words, field: "words" };
  if (text.length > REMINDER_WORDS_MAX) return { ok: false, error: words.wordsLong, field: "words" };
  if (!isValidISODate(input.on)) return { ok: false, error: words.on, field: "on" };
  const clock = readClock(input.at.trim());
  if (!clock) return { ok: false, error: words.at, field: "at" };
  const first = inIndia(input.on, clock);
  if (first.getTime() < Date.now() - 60_000) return { ok: false, error: words.past, field: "at" };
  const repeats = input.repeats === "" ? null : input.repeats;
  if (repeats !== null && repeats !== "daily" && repeats !== "weekly" && repeats !== "monthly") return { ok: false, error: words.tryAgain };
  if (!isUuid(requestKey)) return { ok: false, error: words.tryAgain };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  const { supabase, schoolId } = gate.actor;

  const { error } = await supabase.rpc("rahat_set_reminder", {
    s: schoolId,
    p_key: requestKey,
    p_words: text,
    p_first_at: first.toISOString(),
    ...(repeats ? { p_repeats: repeats } : {}),
  });
  if (error) {
    if (error.hint === "reminder_past") return { ok: false, error: words.past, field: "at" };
    if (error.hint === "reminder_words") return { ok: false, error: words.words, field: "words" };
    if (error.hint === "reminder_not_staff" || error.code === "42501") return { ok: false, error: words.notStaff };
    console.error("[reminders] rahat_set_reminder failed:", error);
    return { ok: false, error: words.tryAgain };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
