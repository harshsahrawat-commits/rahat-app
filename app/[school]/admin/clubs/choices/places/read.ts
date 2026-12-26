/**
 * The reads behind School set-up › Clubs, houses and teams › Club choices ›
 * Give places: the round whose last day is over, with how many families have
 * answered while its draw is still to be made, and then the club each child
 * would get (lib/school/club-turns.ts), counted against the children who are
 * in each club already or join it from a later day. Read with the admin's own client; a failed read
 * throws (readData), so a full club never looks empty.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { everyRow } from "@/lib/fees/reads";
import type { ClubPlacesBy } from "@/lib/school/club-choices";
import { countRound, type RoundChild } from "@/lib/school/club-round";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import { placesByTurn, type Places, type TurnClub } from "@/lib/school/club-turns";
import type { createClient } from "@/lib/supabase/server";
import { readGoingRound } from "../round-read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type PlacesClub = TurnClub & { name: string };

export type PlacesPage =
  /** Nobody is asked now, or the places are given already. */
  | { state: "none" }
  /** Families may still choose. */
  | { state: "early"; lastDay: string }
  /** The places go by a draw, and the admin has not made it yet. */
  | { state: "undrawn"; round: string; takeTurns: boolean; asked: number; answered: number }
  | { state: "ready"; round: string; lastDay: string; placesBy: ClubPlacesBy; takeTurns: boolean; clubs: PlacesClub[]; children: RoundChild[]; proposed: Places };

export async function readPlacesPage(supabase: ServerSupabase, schoolId: string, today: string = todayInIndia()): Promise<PlacesPage> {
  const round = await readGoingRound(supabase, schoolId, today);
  if (!round) return { state: "none" };
  if (!round.over) return { state: "early", lastDay: round.lastDay };
  if (round.placesBy === "draw" && !round.drawnOn) {
    const { asked, answered } = countRound(round.children);
    return { state: "undrawn", round: round.id, takeTurns: round.takeTurns, asked, answered };
  }
  // As a child of the round is counted: a place from a later day is taken already.
  const members = await everyRow((from, to) =>
    supabase
      .from("student_group_members")
      .select("group_id, student_id")
      .eq("school_id", schoolId)
      .in("group_id", round.clubs.map((c) => c.id))
      .or(runsOnOrAfterFilter(today))
      .order("id")
      .range(from, to),
  );
  const asked = new Set(round.children.map((c) => c.id));
  const others = new Map<string, Set<string>>();
  for (const m of members) if (!asked.has(m.student_id)) others.set(m.group_id, (others.get(m.group_id) ?? new Set()).add(m.student_id));
  const clubs = round.clubs.map((c) => ({ ...c, others: others.get(c.id)?.size ?? 0 }));
  return { state: "ready", round: round.id, lastDay: round.lastDay, placesBy: round.placesBy, takeTurns: round.takeTurns, clubs, children: round.children, proposed: placesByTurn(clubs, round.children) };
}
