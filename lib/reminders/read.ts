/**
 * The signed-in person's reminders at a school (lib/reminders/view.ts), read
 * under their own sign-in: the row rule on rahat_reminders answers only the
 * person's own, while they are on the school's staff (migration
 * 20261106210000), so the reads name no person; the index on the owner and
 * the time each is due serves them.
 *
 * A failed read throws (readData): a bar that silently found nothing would
 * tell the person nothing is due.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import type { FoundReminder, ReminderRepeats } from "./view";

const COLUMNS = "id, words, first_at, repeats, due_at, done_at, stopped_at";

/** The most due reminders the page draws at once; the rest wait their turn behind Done. */
export const DUE_MAX = 50;

/** The most finished or stopped reminders the Reminders list keeps showing, the latest first. */
export const PAST_MAX = 30;

/** The most set reminders the list reads: far more than anyone keeps. */
const SET_MAX = 200;

type Row = {
  id: string;
  words: string;
  first_at: string;
  repeats: string | null;
  due_at: string | null;
  done_at: string | null;
  stopped_at: string | null;
};

function found(r: Row): FoundReminder {
  return {
    id: r.id,
    words: r.words,
    firstAt: r.first_at,
    repeats: r.repeats === "daily" || r.repeats === "weekly" || r.repeats === "monthly" ? (r.repeats as ReminderRepeats) : null,
    dueAt: r.due_at,
    doneAt: r.done_at,
    stoppedAt: r.stopped_at,
  };
}

export type DueReminders = {
  /** Due by `now`, the oldest first. */
  due: (FoundReminder & { dueAt: string })[];
  /** When the next one after `now` is due, or null. */
  nextAt: string | null;
};

/** The person's reminders due by `now`, and when the next one is due, for the bar and "Waiting for you". */
export async function readDueReminders(db: ServerSupabase, schoolId: string, now: Date): Promise<DueReminders> {
  const at = now.toISOString();
  const [due, next] = await Promise.all([
    db.from("rahat_reminders").select(COLUMNS).eq("school_id", schoolId).lte("due_at", at).order("due_at").order("id").limit(DUE_MAX),
    db.from("rahat_reminders").select("due_at").eq("school_id", schoolId).gt("due_at", at).order("due_at").limit(1),
  ]);
  return {
    due: (readData(due) ?? []).map(found).filter((r): r is FoundReminder & { dueAt: string } => r.dueAt !== null),
    nextAt: readData(next)?.[0]?.due_at ?? null,
  };
}

/** Every reminder of the person's that is set, by when it shows next, then the latest finished or stopped ones. */
export async function readReminders(db: ServerSupabase, schoolId: string): Promise<FoundReminder[]> {
  const [set, past] = await Promise.all([
    db.from("rahat_reminders").select(COLUMNS).eq("school_id", schoolId).not("due_at", "is", null).order("due_at").order("id").limit(SET_MAX),
    db.from("rahat_reminders").select(COLUMNS).eq("school_id", schoolId).is("due_at", null).order("changed_at", { ascending: false }).limit(PAST_MAX),
  ]);
  return [...(readData(set) ?? []), ...(readData(past) ?? [])].map(found);
}
