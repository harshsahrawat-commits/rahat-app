/**
 * Who takes a Section's attendance register, read from the database, which
 * decides it (migration 20261208100000; audit F-046, F-261 and F-266,
 * decided by Harsh on 5 and 8 December 2026; docs/school-architecture.md,
 * part 9). Screens and actions ask here rather than work the rule out again:
 *   - on any day the register can still change: its Class teacher today,
 *     and the admin for every Section (registers_i_keep());
 *   - today only (registers_i_cover()): a teacher named for the day by the
 *     Class teacher or the admin ("named"), a teacher who took on a cover
 *     request the Class teacher or the admin sent ("asked", #718; teachers
 *     only, Harsh, 8 December 2026), and, while nobody
 *     else has marked a child there today, the first teacher to teach the
 *     Section today, from the start of her lesson by Rahat's clock
 *     ("first_lesson", which a substitute in that lesson is too).
 * Nobody else opens it, and the principal only by one of these ways. The tick
 * "Take attendance" (attendance.mark) opens no register by itself any more.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** How a register is open to someone today only. */
export type OpenTodayWhy = "named" | "asked" | "first_lesson";

export type OpenToday = { sectionId: string; day: string; why: OpenTodayWhy };

const WHYS: readonly OpenTodayWhy[] = ["named", "asked", "first_lesson"];

/** The Sections whose register the person takes on any day it can still change. A failed read throws. */
export async function registersIKeep(supabase: ServerSupabase): Promise<Set<string>> {
  return new Set(readData(await supabase.rpc("registers_i_keep")) ?? []);
}

/** The registers open to the person today only, and why. A failed read throws. */
export async function registersOpenToday(supabase: ServerSupabase): Promise<OpenToday[]> {
  return (readData(await supabase.rpc("registers_i_cover")) ?? []).flatMap((r) =>
    WHYS.includes(r.why as OpenTodayWhy) ? [{ sectionId: r.section_id, day: r.day, why: r.why as OpenTodayWhy }] : [],
  );
}

/**
 * Every Section whose register the person takes today: those they keep and
 * those open to them today only. A failed read throws.
 */
export async function registersITakeToday(supabase: ServerSupabase, today: string): Promise<Set<string>> {
  const [keep, open] = await Promise.all([registersIKeep(supabase), registersOpenToday(supabase)]);
  for (const r of open) if (r.day === today) keep.add(r.sectionId);
  return keep;
}

/**
 * Why a register is open to the person today only, when it is: a naming
 * first, then their own cover request, then the first lesson, so the words
 * name the way the person most likely knows of. Null when none opens it.
 */
export function openTodayWhy(rows: readonly OpenToday[], sectionId: string, today: string): OpenTodayWhy | null {
  const here = rows.filter((r) => r.sectionId === sectionId && r.day === today).map((r) => r.why);
  return WHYS.find((w) => here.includes(w)) ?? null;
}

/**
 * Whether the person may record or change marks in a Section's register on a
 * day, as the database answers it; null when the database could not be
 * reached, so an action can say "try again" rather than "not yours".
 */
export async function mayTakeRegister(supabase: ServerSupabase, sectionId: string, day: string): Promise<boolean | null> {
  const { data, error } = await supabase.rpc("may_take_register", { p_section: sectionId, p_day: day });
  if (error) return null;
  return data === true;
}
