/**
 * Who enters which week of the timetable (docs/timetable.md, "Who enters the
 * week"): the admin every Section's, and the Timetable in Charge the Sections
 * of their Classes (audit F-250, migration 20261213100000). The database's own
 * answer, sections_i_timetable(), is asked, never worked out again here: the
 * lessons' write rules and replace_timetable() ask the same function. It
 * answers for every school the person works at, so it is asked of this
 * school's Sections, as the Substitution page asks sections_i_arrange().
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { allPages, inPieces } from "../../cover/read";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The Sections of this school whose week the person enters as Timetable in Charge today. Throws on a failed read. */
export async function sectionsIEnterTimetable(supabase: Supabase, schoolId: string): Promise<Set<string>> {
  const anywhere = new Set(readData(await supabase.rpc("sections_i_timetable")) ?? []);
  if (anywhere.size === 0) return anywhere;
  const here = await allPages((a, b) => supabase.from("sections").select("id").eq("school_id", schoolId).order("id").range(a, b));
  return new Set(here.map((s) => s.id).filter((id) => anywhere.has(id)));
}

/**
 * Whether the person is the Timetable in Charge of some Section of this school
 * today, for the side menu, which asks on every page and needs no list. One
 * Section of theirs found at this school answers.
 */
export async function entersTimetableAt(supabase: Supabase, schoolId: string): Promise<boolean> {
  const anywhere = readData(await supabase.rpc("sections_i_timetable")) ?? [];
  if (anywhere.length === 0) return false;
  const found = await Promise.all(
    inPieces(anywhere).map(async (ids) => readData(await supabase.from("sections").select("id").eq("school_id", schoolId).in("id", ids).limit(1)) ?? []),
  );
  return found.some((rows) => rows.length > 0);
}
