/**
 * The reads behind School set-up › Clubs, houses and teams › Club choices:
 * every running club with what families read about it, its places and its
 * Classes, and the school's Classes in their order. Read with the admin's own
 * client; a failed read throws (readData), so a club never looks unwritten
 * because a read failed.
 */

import { everyRow } from "@/lib/fees/reads";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type ClassOption = { id: string; name: string };

export type ClubView = {
  id: string;
  name: string;
  note: string | null;
  about: string | null;
  learns: string | null;
  /** Null for no limit. */
  places: number | null;
  everyClass: boolean;
  /** The Classes it is for, by id, when it is not for every Class. */
  classes: string[];
};

export type ChoicesPage = { clubs: ClubView[]; classes: ClassOption[] };

export async function readChoicesPage(supabase: ServerSupabase, schoolId: string): Promise<ChoicesPage> {
  const [clubsRes, clubClasses, classesRes] = await Promise.all([
    supabase.from("student_groups").select("id, name, note, about, learns, places, all_classes").eq("school_id", schoolId).eq("kind", "club").is("closed_on", null).order("name"),
    // Page by page: closed clubs keep their Classes, so the rows only grow, and
    // a Class missing here would be taken from its club by the next Save.
    everyRow((from, to) =>
      supabase.from("student_group_classes").select("group_id, class_level_id").eq("school_id", schoolId).order("group_id").order("class_level_id").range(from, to),
    ),
    supabase.from("class_levels").select("id, name").eq("school_id", schoolId).order("sort_order").order("name"),
  ]);
  const of = new Map<string, string[]>();
  for (const c of clubClasses) of.set(c.group_id, [...(of.get(c.group_id) ?? []), c.class_level_id]);
  return {
    clubs: (readData(clubsRes) ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      note: c.note,
      about: c.about,
      learns: c.learns,
      places: c.places,
      everyClass: c.all_classes,
      classes: of.get(c.id) ?? [],
    })),
    classes: readData(classesRes) ?? [],
  };
}
