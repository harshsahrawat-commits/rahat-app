/**
 * Who gets a place in each club once families have chosen (docs/school-
 * architecture.md, "A club more children want than it has places"; the owner,
 * 22 December 2026): the children go one after the other, and each gets the
 * highest of his choices that still has a place. The admin reads the whole
 * list before it is saved and may change any of it, so this only proposes.
 *
 * Whose turn comes when is the database's (club_round_turns(), migration
 * 20261223230000): one random order, or the order families chose in. Where the
 * school gives every place itself nobody has a turn, and nobody gets a club
 * here.
 *
 * Pure: no Supabase, no React.
 */

import type { RoundChild } from "./club-round";

export type TurnClub = {
  id: string;
  /** Null for no limit. */
  places: number | null;
  /** Closed since the families were asked: it takes nobody. */
  closed: boolean;
  /** Children in it today, or from a later day, whom this round doesn't ask, such as those of a Class it is no longer for. */
  others: number;
};

/** The club each child ends up in, or null for none. A child whose family never answered isn't in it: he keeps what he has. */
export type Places = Record<string, string | null>;

export function placesByTurn(clubs: readonly TurnClub[], children: readonly RoundChild[]): Places {
  const quiet = children.filter((c) => c.clubs === null);
  const left = new Map(
    clubs.map((k) => [k.id, k.closed ? 0 : k.places === null ? Infinity : k.places - k.others - quiet.filter((c) => c.nowIn.includes(k.id)).length] as const),
  );
  const places: Places = {};
  for (const c of children) if (c.clubs !== null) places[c.id] = null;
  const inTurn = children.filter((c) => c.clubs !== null && c.turn !== null).sort((a, b) => a.turn! - b.turn!);

  /** One after the other, each child without a club takes the first of these that has a place. */
  const go = (wants: (c: RoundChild) => readonly string[]) => {
    for (const c of inTurn) {
      if (places[c.id]) continue;
      const club = wants(c).find((id) => (left.get(id) ?? 0) > 0);
      if (club === undefined) continue;
      places[c.id] = club;
      left.set(club, left.get(club)! - 1);
    }
  };
  go((c) => c.clubs!.filter((id) => c.offered.includes(id)));
  // Nothing he chose had room: he stays in a club he is in, once those who chose it have had theirs.
  go((c) => c.nowIn);
  return places;
}
