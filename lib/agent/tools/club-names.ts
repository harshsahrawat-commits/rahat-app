/**
 * Which house, club or team a person means when they name one to the Rahat bar
 * ("the Chess club", "Football team", "Blue house"), for every tool that takes
 * such a name, so that all of them answer to the same words.
 */

import { STUDENT_GROUP_KINDS, type HouseColour, type StudentGroupKind } from "@/lib/school/student-groups";
import { squash } from "./setup";
import type { ToolOutcome } from "./shape";

const tokens = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’]s\b/gu, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
/** The words that only say which kind it is: "the Chess club", "Football team", "Blue house". */
const KIND_WORDS: Record<string, StudentGroupKind> = { house: "house", houses: "house", club: "club", clubs: "club", team: "team", teams: "team" };

export type Named = { kind: StudentGroupKind; name: string; colour: HouseColour | null; closedOn: string | null };

/** The kinds a person says: "club" in "the Football club"; none in "Football". */
const kindsSaid = (asked: string) => new Set(tokens(asked).flatMap((w) => (Object.hasOwn(KIND_WORDS, w) ? [KIND_WORDS[w]!] : [])));

/**
 * The house, club or team a person names: by its name whatever the case or
 * spacing, with "the", "house", "club" or "team" said or not; a house also by
 * its colour. A name said whole comes before a part of one, then one of
 * `before` (the ones a person runs, when their time in one is to end), and one
 * that runs before one that has closed. Several when more than one fits, none
 * when nothing does. "Chess" may be the team Chess or the Chess Club, so both
 * come back. "The Football club" is never the Football team: when only another
 * kind fits, that comes back in a list, to be asked about.
 */
export function groupNamed<T extends Named>(all: readonly T[], asked: string, before: readonly (readonly T[])[] = []): T | T[] {
  const words = tokens(asked).filter((w) => w !== "the");
  const kinds = kindsSaid(asked);
  const bare = words.filter((w) => !Object.hasOwn(KIND_WORDS, w));
  const nameOf = (g: T) => tokens(g.name).filter((w) => !Object.hasOwn(KIND_WORDS, w));
  const saidInFull = (g: T) => squash(g.name) === squash(asked) || tokens(g.name).filter((w) => w !== "the").join(" ") === words.join(" ");
  const saidPlainly = (g: T) => bare.length > 0 && nameOf(g).join(" ") === bare.join(" ");
  const whole = [saidInFull, saidPlainly];
  const part = [(g: T) => bare.length > 0 && bare.every((w) => nameOf(g).includes(w)), (g: T) => bare.length === 1 && g.kind === "house" && g.colour === bare[0]];
  const pools = [...before, all.filter((g) => g.closedOn === null), all.filter((g) => g.closedOn !== null)];
  const first = (ofKind: boolean): T[] => {
    for (const ways of [whole, part]) {
      for (const pool of pools) {
        for (const way of ways) {
          const fits = pool.filter(way);
          const same = fits.filter((g) => kinds.has(g.kind));
          // A name said in full may hold a kind's word itself: a club called "Team Builders".
          const best = same.length > 0 || (ofKind && kinds.size > 0 && way !== saidInFull) ? same : fits;
          // "Chess", with no kind said, is as much the Chess Club as the team Chess.
          const alike = way === saidInFull && kinds.size === 0 ? pool.filter((g) => saidPlainly(g) && best.every((b) => b.kind !== g.kind)) : [];
          if (best.length > 0) return [...best, ...alike];
        }
      }
    }
    return [];
  };
  const found = first(true);
  return found.length === 1 ? found[0]! : found.length > 1 ? found : first(false);
}

/** "Football (team)": a club and a team may share a name. */
export const withKind = (g: { kind: StudentGroupKind; name: string }) => `${g.name} (${g.kind})`;

/** One house, club or team by the name asked, or what to hand back instead; `before` as in groupNamed(). */
export function pickGroup<T extends Named>(all: readonly T[], asked: string, before: readonly (readonly T[])[] = []): T | ToolOutcome {
  const found = groupNamed(all, asked, before);
  if (!Array.isArray(found)) return found;
  const kinds = [...kindsSaid(asked)];
  if (found.length > 0 && kinds.length > 0 && !found.some((g) => kinds.includes(g.kind))) {
    return { output: { whichOne: `No ${kinds.join(" or ")} is called "${asked}". Ask whether ${found.length === 1 ? "this is the one" : "one of these is what"} they mean.`, called: found.map(withKind) }, line: "Which one?" };
  }
  if (found.length > 1) return { output: { whichOne: `More than one is called "${asked}". Ask which they mean.`, called: found.map(withKind) }, line: "Which one?" };
  const there = STUDENT_GROUP_KINDS.flatMap((kind) => all.filter((g) => g.kind === kind && g.closedOn === null));
  return { output: { notFound: `No house, club or team is called "${asked}".`, there: there.map(withKind) }, line: "None by that name" };
}
