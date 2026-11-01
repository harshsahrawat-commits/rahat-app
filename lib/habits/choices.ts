/**
 * Remembered choices (habits, capability 4; docs/habits-plan.md, "Remembered
 * choices"): a picker or filter opens on the person's last choice, shown as
 * the chosen value and reset in one step. It guesses nothing, so it works from
 * the first day (decision 7). A pre-fill by habit ("7-C on Tuesdays") is a
 * guess and waits for the suggestions (pull request 5).
 *
 * Each control has one name (CONTROLS). The value is kept in place by
 * remember_choice() (migration 20261101090000_habits.sql) as the person's own
 * arrangement row, read only by them. The page reads it here and checks it
 * against what it offers today, so a remembered Class that was removed, or a
 * session no longer offered, is simply not applied.
 *
 * Server-only; the browser's half is ./remember.ts.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

type Db = SupabaseClient<Database>;

/** The controls that remember: one name each, as habit_arrangement.key holds it. */
export const CONTROLS = {
  /** The Section in "Take attendance for another class" on the home page. */
  anotherClass: "home.another_class",
  /** The applications list's session, Class and status. */
  applicationsFilters: "admissions.filters",
  /** The entry Class on the claims page. */
  claimsClass: "admissions.claims_class",
  /** The session the admin's Subjects page shows. */
  subjectsSession: "admin.subjects_session",
  /**
   * Not a control: that the person has seen the one-time notice the first time
   * Rahat changed something for them (components/app/HabitsNotice.tsx), kept
   * as a remembered choice so it needs no table of its own.
   */
  habitsNotice: "home.habits_notice",
} as const;

export type Control = (typeof CONTROLS)[keyof typeof CONTROLS];

const KNOWN: readonly string[] = Object.values(CONTROLS);

export function isControl(value: unknown): value is Control {
  return typeof value === "string" && KNOWN.includes(value);
}

/** The person's last choice on a control, or null when there is none. A failed read throws. */
export async function readChoice(db: Db, schoolId: string, control: Control): Promise<Json | null> {
  const row = readData(
    await db
      .from("habit_arrangement")
      .select("value")
      .eq("school_id", schoolId)
      .eq("kind", "choice")
      .eq("key", control)
      .is("ended_at", null)
      .maybeSingle(),
  );
  const value = row?.value;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return (value as { value?: Json }).value ?? null;
}

/** A remembered value that is one of the given ids, or null. */
export function oneOf(value: Json | null, ids: readonly string[]): string | null {
  return typeof value === "string" && ids.includes(value) ? value : null;
}
