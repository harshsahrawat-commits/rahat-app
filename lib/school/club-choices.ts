/**
 * What a club is, as its families read it before they choose
 * (docs/school-architecture.md, "Families choose the clubs"; migration
 * 20261223230000): a line on what it is, one on what children learn there,
 * how many places it has and the Classes it is for. The database decides all
 * of it again in save_club_details(), and supabase/rls.integration.test.ts
 * holds the two together.
 */

import { dayInWords } from "./dates";
import { cleanName } from "./validate";

export const CLUB_LINE_MAX = 300;
export const CLUB_PLACES_MAX = 1000;

/** How a round gives its places when a club is full: one random order of the children, the order their families chose in, or the school, place by place (club_round_turns()). */
export const CLUB_PLACES_BY = ["draw", "first_come", "school"] as const;
export type ClubPlacesBy = (typeof CLUB_PLACES_BY)[number];

export type ClubDetails = {
  about: string | null;
  learns: string | null;
  /** Null for no limit. */
  places: number | null;
  /** Empty for every Class. */
  classes: string[];
};

export type ClubDetailsTyped = { about?: unknown; learns?: unknown; places?: unknown; everyClass?: unknown; classes?: unknown };

/** Counted as the database counts, where an emoji is one character. */
const tooLong = (line: string | null) => line !== null && [...line].length > CLUB_LINE_MAX;

/** What the admin typed, tidied and checked as the database will check it. */
export function checkClubDetails(
  input: ClubDetailsTyped | null | undefined,
): { ok: true; details: ClubDetails } | { ok: false; wrong: "about" | "learns" | "places" | "classes" } {
  const about = cleanName(input?.about) || null;
  const learns = cleanName(input?.learns) || null;
  const typed = cleanName(input?.places);
  if (tooLong(about)) return { ok: false, wrong: "about" };
  if (tooLong(learns)) return { ok: false, wrong: "learns" };
  const places = typed === "" ? null : /^\d{1,6}$/.test(typed) ? Number(typed) : 0;
  if (places !== null && (places < 1 || places > CLUB_PLACES_MAX)) return { ok: false, wrong: "places" };
  const classes = input?.everyClass !== true && Array.isArray(input?.classes) ? [...new Set(input.classes.map(String))] : [];
  // No Class at all would mean every Class to the database.
  if (input?.everyClass !== true && classes.length === 0) return { ok: false, wrong: "classes" };
  return { ok: true, details: { about, learns, places, classes } };
}

/**
 * The last day families may be given: today in India or a later day, as
 * ask_club_choices() and move_club_round() take it (hint club_round_day).
 */
export function isLastDay(day: unknown, today: string): day is string {
  return typeof day === "string" && dayInWords(day) !== null && day >= today;
}

/** Families choose until the end of the last day, as choose_clubs() lets them; from the next day no family can. */
export function choosingIsOver(lastDay: string, today: string): boolean {
  return lastDay < today;
}

/** Families are asked only about a club that says both (ask_club_choices(), hint club_about_missing). */
export function isReadyForFamilies(club: { about: string | null; learns: string | null }): boolean {
  return club.about !== null && club.learns !== null;
}

/** The chosen Classes in the school's order, three or more in a row as "Class VI to Class VIII". */
export function classesInShort(classes: readonly { id: string; name: string }[], chosen: ReadonlySet<string>): string {
  const runs: string[][] = [];
  let run: string[] | null = null;
  for (const c of classes) {
    if (!chosen.has(c.id)) run = null;
    else if (run) run.push(c.name);
    else runs.push((run = [c.name]));
  }
  return runs.map((r) => (r.length > 2 ? `${r[0]} to ${r[r.length - 1]}` : r.join(", "))).join(", ");
}
