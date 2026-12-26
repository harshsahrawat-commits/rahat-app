/**
 * The clubs a family chooses from for one child, while the school asks
 * (docs/school-architecture.md, "Families choose the clubs"; the owner, 22
 * December 2026): the contract of GET
 * /api/parent/children/[studentId]/club-choices, which the web app's page and,
 * later, the phone apps read, and how the three choices move as a parent
 * presses them (app/parent/ClubChoices.tsx).
 *
 * Built field by field from `parent_club_choices()` (migration
 * 20261223230000), so a function that grows a column never widens what a
 * family is sent: the clubs on offer to this child and this family's own
 * answer, never another family's, nor how many asked for a club.
 *
 * Pure: no Supabase, no React.
 */

import type { ClubPlacesBy } from "@/lib/school/club-choices";
import type { Database } from "@/lib/supabase/database.types";

type ChoicesRpcRow = Database["public"]["Functions"]["parent_club_choices"]["Returns"][number];

export type FamilyClub = {
  id: string;
  name: string;
  /** The school's own line about it, such as "Fridays, last period". */
  note: string | null;
  /** What the club is, and what a child learns there. */
  about: string;
  learns: string;
  /** Null for no limit. */
  places: number | null;
  /** The teachers in charge today, by name. */
  inCharge: string[];
  /** Families of the school chose before, and it was not on offer then; in a first choice nothing is new. */
  isNew: boolean;
};

export type FamilyClubAnswer = {
  /** First choice first; empty for no club this time. A null stands for a choice no longer on offer to the child. */
  clubs: (string | null)[];
  at: string;
  by: string;
  relation: string | null;
};

export type FamilyClubRound = {
  id: string;
  /** Families choose until the end of it, YYYY-MM-DD in India. */
  lastDay: string;
  /** By name. */
  clubs: FamilyClub[];
  answer: FamilyClubAnswer | null;
  /** A club the family had chosen has closed, or is not for the child's Class any more, so the school asks again. */
  askAgain: boolean;
  /** How the places are given once the last day is over, as the school picked when it asked. */
  placesBy: ClubPlacesBy;
  /** A draw that turns the last one round: a child who came last goes first. */
  takeTurns: boolean;
};

/** What the school asks of this child's family today; null when it asks nothing. */
export function toFamilyClubRound(rows: readonly ChoicesRpcRow[]): FamilyClubRound | null {
  const first = rows[0];
  if (!first) return null;
  const clubs: (string | null)[] = [];
  for (const r of rows) {
    if (r.choice === null) continue;
    while (clubs.length < r.choice) clubs.push(null);
    clubs[r.choice - 1] = r.group_id;
  }
  return {
    id: first.round_id,
    lastDay: first.last_day,
    clubs: rows.map((r) => ({
      id: r.group_id,
      name: r.name,
      note: r.note,
      // The database keeps both lines written while it asks (save_club_details()).
      about: r.about ?? "",
      learns: r.learns ?? "",
      places: r.places,
      inCharge: r.in_charge,
      isNew: r.is_new,
    })),
    answer: first.chosen_at === null ? null : { clubs, at: first.chosen_at, by: first.chosen_by_name ?? "", relation: first.chosen_by_relation },
    askAgain: first.chosen_at !== null && !first.answered,
    placesBy: first.places_by as ClubPlacesBy,
    takeTurns: first.take_turns,
  };
}

/** What a family reads of it before choosing. A draw, or being first, matters only where a club can fill up; a school that decides does so for every place. */
export function whenClubsFill(round: Pick<FamilyClubRound, "clubs" | "placesBy" | "takeTurns">): "draw" | "turns" | "first_come" | "school" | null {
  if (round.placesBy === "school") return "school";
  if (round.clubs.every((c) => c.places === null)) return null;
  return round.placesBy === "draw" && round.takeTurns ? "turns" : round.placesBy;
}

/** This family's answer is "no club this time". One whose every chosen club is no longer on offer said no such thing, and is asked again. */
export function saidNoClub(round: Pick<FamilyClubRound, "answer" | "askAgain">): boolean {
  return round.answer !== null && !round.askAgain && round.answer.clubs.length === 0;
}

/** Three choices, or as many as there are clubs on offer when there are fewer; choose_clubs() asks for exactly that many, or none. */
export function howManyChoices(round: { clubs: readonly { id: string }[] }): number {
  return Math.min(3, round.clubs.length);
}

/** A club, or nothing yet, for each choice in order. */
export type Picks = (string | null)[];

/** The choices as the page opens: the family's last answer, less what is no longer on offer. */
export function startingPicks(round: { clubs: readonly { id: string }[]; answer: { clubs: readonly (string | null)[] } | null }): Picks {
  const size = howManyChoices(round);
  const offered = new Set(round.clubs.map((c) => c.id));
  const said = (round.answer?.clubs ?? []).map((c) => (c !== null && offered.has(c) ? c : null));
  // With fewer clubs left than choices given, the ones left keep their order.
  const fit = said.length > size ? said.filter((c) => c !== null).slice(0, size) : said;
  return Array.from({ length: size }, (_, i) => fit[i] ?? null);
}

/** Pressing a choice on a club: it takes that place, swaps with the club there if it had a place itself, and pressed again gives it up. While "No club" is ticked no choice shows as pressed, so the same press brings it back. */
export function rankClub(picks: Picks, club: string, place: number, noClub = false): Picks {
  const next = [...picks];
  const had = picks.indexOf(club);
  if (had === place) {
    if (!noClub) next[place] = null;
    return next;
  }
  if (had !== -1) next[had] = picks[place] ?? null;
  next[place] = club;
  return next;
}
