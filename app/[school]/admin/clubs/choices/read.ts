/**
 * The reads behind School set-up › Clubs, houses and teams › Club choices:
 * every running club with what families read about it, its places and its
 * Classes, the school's Classes in their order, and, while families are being
 * asked, how far that is. Read with the admin's own client; a failed read
 * throws (readData), so a club never looks unwritten because a read failed.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { todayInIndia } from "@/lib/attendance/register";
import { everyRow } from "@/lib/fees/reads";
import type { ClubPlacesBy } from "@/lib/school/club-choices";
import { countRound, notAnsweredBySection, type NotAnswered } from "@/lib/school/club-round";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readGoingRound, type GoingRound, type RoundClub } from "./round-read";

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

export type RoundView = {
  id: string;
  lastDay: string;
  over: boolean;
  placesBy: ClubPlacesBy;
  takeTurns: boolean;
  /** The day in India the draw was made, or null. */
  drawnOn: string | null;
  asked: number;
  answered: number;
  notOnRahat: number;
  /** `now`: every child in the club today, also one whose Class this round does not ask, since he keeps his place in it. */
  clubs: (RoundClub & { choices: [number, number, number]; now: number })[];
  notAnswered: NotAnswered[];
};

export type ChoicesPage = {
  clubs: ClubView[];
  classes: ClassOption[];
  /** While families are asked, and until the places are given. */
  round: RoundView | null;
  /** The day in India the last places were given, when no round is going. */
  placedOn: string | null;
  /** How the school last gave places, where the next asking starts; a fair draw for its first time. */
  way: { placesBy: ClubPlacesBy; takeTurns: boolean };
};

export async function readChoicesPage(supabase: ServerSupabase, schoolId: string, today: string = todayInIndia()): Promise<ChoicesPage> {
  const [clubsRes, clubClasses, classesRes, going, sizesRes, placedRes, lastRes] = await Promise.all([
    supabase.from("student_groups").select("id, name, note, about, learns, places, all_classes").eq("school_id", schoolId).eq("kind", "club").is("closed_on", null).order("name"),
    // Page by page: closed clubs keep their Classes, so the rows only grow, and
    // a Class missing here would be taken from its club by the next Save.
    everyRow((from, to) =>
      supabase.from("student_group_classes").select("group_id, class_level_id").eq("school_id", schoolId).order("group_id").order("class_level_id").range(from, to),
    ),
    supabase.from("class_levels").select("id, name").eq("school_id", schoolId).order("sort_order").order("name"),
    readGoingRound(supabase, schoolId, today),
    supabase.rpc("student_group_sizes", { p_school: schoolId }),
    supabase.from("club_choice_rounds").select("placed_at").eq("school_id", schoolId).not("placed_at", "is", null).order("placed_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("club_choice_rounds").select("places_by, take_turns").eq("school_id", schoolId).order("asked_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const placed = readData(placedRes);
  const last = readData(lastRes);
  const sizes = new Map((readData(sizesRes) ?? []).map((s) => [s.group_id, s.children] as const));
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
    round: going ? viewOf(going, sizes) : null,
    placedOn: !going && placed?.placed_at ? istDayOf(placed.placed_at) : null,
    way: { placesBy: (last?.places_by as ClubPlacesBy | undefined) ?? "draw", takeTurns: last?.take_turns ?? false },
  };
}

function viewOf({ children, ...round }: GoingRound, sizes: ReadonlyMap<string, number>): RoundView {
  const { clubs, ...counts } = countRound(children);
  return {
    ...round,
    ...counts,
    clubs: round.clubs.map((c) => ({ ...c, choices: clubs.get(c.id)?.choices ?? [0, 0, 0], now: sizes.get(c.id) ?? 0 })),
    notAnswered: notAnsweredBySection(children),
  };
}
