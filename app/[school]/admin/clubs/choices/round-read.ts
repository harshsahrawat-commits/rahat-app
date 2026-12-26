/**
 * The round of club choices a school has going, read with the admin's own
 * client: the clubs on offer, and every child with what the family chose, as
 * club_round_children() (migration 20261223230000) hands them to the admin
 * alone. A failed read throws (readData), so the admin never reads "nobody
 * has answered" because a read failed.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { todayInIndia } from "@/lib/attendance/register";
import { everyRow } from "@/lib/fees/reads";
import { choosingIsOver, type ClubPlacesBy } from "@/lib/school/club-choices";
import type { RoundChild } from "@/lib/school/club-round";
import { sectionLabel } from "@/lib/school/labels";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type RoundClub = {
  id: string;
  name: string;
  /** Null for no limit. */
  places: number | null;
  /** Closed since the families were asked, so nobody is offered it any more. */
  closed: boolean;
};

export type GoingRound = {
  id: string;
  /** Families choose until the end of it, YYYY-MM-DD in India. */
  lastDay: string;
  /** The last day is past: no family can answer, unless the admin gives another day. */
  over: boolean;
  placesBy: ClubPlacesBy;
  takeTurns: boolean;
  /** The day in India the admin made the draw; null before it, and where there is none to make. From then on no family is given another day. */
  drawnOn: string | null;
  /** By name. */
  clubs: RoundClub[];
  /** In the order of the Classes and Sections. */
  children: RoundChild[];
};

/** The round that is neither stopped nor finished, with its clubs and children; null when there is none. */
export async function readGoingRound(supabase: ServerSupabase, schoolId: string, today: string = todayInIndia()): Promise<GoingRound | null> {
  const round = readData(
    await supabase.from("club_choice_rounds").select("id, last_day, places_by, take_turns, drawn_at").eq("school_id", schoolId).is("stopped_at", null).is("placed_at", null).maybeSingle(),
  );
  if (!round) return null;
  const [clubsRes, sectionsRes, children] = await Promise.all([
    supabase.from("club_choice_round_clubs").select("student_groups(id, name, places, closed_on)").eq("round_id", round.id),
    supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId),
    everyRow((from, to) => supabase.rpc("club_round_children", { p_round: round.id }).range(from, to)),
  ]);
  const sections = new Map(
    (readData(sectionsRes) ?? []).flatMap((s) => (s.class_levels ? [[s.id, sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name)] as const] : [])),
  );
  return {
    id: round.id,
    lastDay: round.last_day,
    over: choosingIsOver(round.last_day, today),
    placesBy: round.places_by as ClubPlacesBy,
    takeTurns: round.take_turns,
    drawnOn: round.drawn_at ? istDayOf(round.drawn_at) : null,
    clubs: (readData(clubsRes) ?? [])
      .flatMap(({ student_groups: g }) => (g ? [{ id: g.id, name: g.name, places: g.places, closed: g.closed_on !== null }] : []))
      .sort((a, b) => a.name.localeCompare(b.name, "en-IN")),
    children: children.map((c) => ({
      id: c.student_id,
      name: c.full_name,
      admissionNo: c.admission_no,
      section: (c.section_id && sections.get(c.section_id)) || null,
      onRahat: c.on_rahat,
      offered: c.offered,
      clubs: c.clubs,
      answered: c.answered,
      nowIn: c.now_in,
      turn: c.turn,
    })),
  };
}
