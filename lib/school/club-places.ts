/**
 * The list the admin reads before a round of club choices gets its places
 * (School set-up › Club choices › Give places): what each child ends up with,
 * club by club, and what is sent when it is saved. The proposal comes from
 * club-turns.ts, on the server; the admin's own changes are made on top of it.
 *
 * Pure: no Supabase, no React.
 */

import type { Places } from "./club-turns";
import type { RoundChild } from "./club-round";

export type { Places };

/** The three lists after the clubs' own. */
export const NO_PLACE = "no-place";
export const NOT_ANSWERED = "not-answered";
export const NO_CLUB = "no-club";

/** The clubs of this round the child is in once the list is saved. One the list leaves out keeps what he has. */
export function clubsAfter(child: RoundChild, places: Places): readonly string[] {
  const place = places[child.id];
  if (place === undefined) return child.nowIn;
  return place === null ? [] : [place];
}

/** Every club's children by its id, then the children who end up in none, by why. In the order the children come. */
export function groupPlaces(children: readonly RoundChild[], places: Places, clubs: readonly string[]): Map<string, RoundChild[]> {
  const lists = new Map<string, RoundChild[]>([...clubs, NO_PLACE, NOT_ANSWERED, NO_CLUB].map((key) => [key, []]));
  for (const c of children) {
    const after = clubsAfter(c, places);
    for (const club of after) lists.get(club)?.push(c);
    if (after.length === 0) lists.get(c.clubs === null ? NOT_ANSWERED : c.clubs.length === 0 ? NO_CLUB : NO_PLACE)!.push(c);
  }
  return lists;
}

/** How many children each club has once the list is saved, with those this round doesn't ask. */
export function countPlaces(children: readonly RoundChild[], places: Places, clubs: readonly { id: string; others: number }[]): Map<string, number> {
  const counts = new Map(clubs.map((k) => [k.id, k.others] as const));
  for (const c of children) for (const club of clubsAfter(c, places)) if (counts.has(club)) counts.set(club, counts.get(club)! + 1);
  return counts;
}

/** 1, 2 or 3 when the family chose this club; null when it didn't. */
export function whichChoice(child: RoundChild, club: string): number | null {
  const i = child.clubs?.indexOf(club) ?? -1;
  return i === -1 ? null : i + 1;
}

/** The clubs the admin may choose for this child, in the clubs' own order: those for his Class, those he is in now, and the one he is given. */
export function placeOptions(child: RoundChild, place: string | null | undefined, clubs: readonly string[]): string[] {
  return clubs.filter((id) => child.offered.includes(id) || child.nowIn.includes(id) || id === place);
}

/** What place_club_children() (migration 20261223230000) is sent. */
export function placesToSave(places: Places): { student: string; club: string | null }[] {
  return Object.entries(places).map(([student, club]) => ({ student, club }));
}
