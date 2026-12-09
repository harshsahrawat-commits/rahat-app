/**
 * The guesses switched on for the signed-in member of staff (habits,
 * capability 4; the rules are lib/habits/guesses.ts's): the pre-fill by habit
 * in the class chooser and the tie-break in "Waiting for you", each a change
 * Rahat made, in force, and the habits the person's latest summary shows,
 * which both guess from.
 *
 * Two small reads, the second only for someone with a guess switched on, and
 * both of the person's own rows alone (row-level security). Cached per
 * request: the layout's bell, "Waiting for you" and the chooser share them.
 */

import { cache } from "react";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { screensAdapt } from "@/lib/habits/adapts";
import { GUESS_KEYS, NO_GUESSES, parseHabits, type Guesses } from "@/lib/habits/guesses";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** The person's guesses in force at the school. A failed read throws. */
export async function readGuesses(supabase: ServerSupabase, schoolId: string): Promise<Guesses> {
  const changes =
    readData(
      await supabase
        .from("habit_arrangement")
        .select("id, key")
        .eq("school_id", schoolId)
        .eq("kind", "change")
        .in("key", [...GUESS_KEYS])
        .is("ended_at", null),
    ) ?? [];
  const order = changes.find((c) => c.key === "order")?.id ?? null;
  const prefill = changes.find((c) => c.key === "prefill")?.id ?? null;
  if (!order && !prefill) return NO_GUESSES;
  const latest = readData(
    await supabase
      .from("habit_summaries")
      .select("habits")
      .eq("school_id", schoolId)
      .order("summarised_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  return { order, prefill, habits: parseHabits(latest?.habits) };
}

/**
 * The person's guesses in force, or none for the admin, whose screens Rahat never arranges (audit F-254,
 * lib/habits/adapts.ts): neither the class chooser by the day nor same-day work in their order, even if the night
 * switched one on. A failed read throws.
 */
export async function guessesFor(actor: Pick<StaffActor, "supabase" | "schoolId" | "role">): Promise<Guesses> {
  if (!screensAdapt(actor.role)) return NO_GUESSES;
  return readGuesses(actor.supabase, actor.schoolId);
}

/** The guesses of the person at the school in the address; none for someone who is not its staff. */
export const staffGuesses = cache(async (slug: string): Promise<Guesses> => {
  const actor = await staffForPage(slug);
  if (!actor) return NO_GUESSES;
  return guessesFor(actor);
});
