/**
 * The words of the page of one house, club or team (docs/school-architecture.md,
 * "Houses, clubs and teams"), which every member of staff may read. Its name
 * and its note are the school's own. Checked with School set-up's words
 * (../admin/copy.test.ts).
 */

import type { StudentGroupKind, StudentGroupPost } from "@/lib/school/student-groups";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";
import { andList } from "../admin/subjects/copy";

export function groupCopy(t: Terms = DEFAULT_TERMS) {
  const kinds: Record<StudentGroupKind, string> = { house: "House", club: "Club", team: "Team" };
  const posts: Record<StudentGroupPost, string> = { captain: "Captain", vice_captain: "Vice-captain" };
  /** The same two inside a sentence. */
  const inWords: Record<StudentGroupPost, string> = { captain: "captain", vice_captain: "vice-captain" };
  return {
    kinds,
    count: (n: number) => (n === 0 ? "No children yet" : n === 1 ? "1 child" : `${n} children`),
    inCharge: (names: readonly string[]) => (names.length === 0 ? "Nobody is in charge yet." : `In charge: ${andList([...names])}`),
    closed: (day: string) => `Closed on ${day}.`,
    captains: {
      heading: "Captains",
      posts,
      inWords,
      nobody: "Nobody yet",
      add: "Add",
      addAria: (post: string) => `Add a ${post}`,
      child: "Child",
      choose: "Choose a child",
      chooseFirst: "Choose a child first.",
      rollNo: (roll: string) => `Roll no. ${roll}`,
      /** Beside a child who holds the other post: they are never both. `from` is the day a child joins, while it is still to come: their post begins then. */
      instead: (child: string, held: string, post: string, from: string | null) => `${child} is ${held} ${from ? `from ${from}` : "now"}, and will be ${post} instead.`,
      added: (child: string, post: string, group: string, from: string | null) => (from ? `${child} is ${post} of ${group} from ${from}.` : `${child} is now ${post} of ${group}.`),
      removeAria: (child: string, post: string) => `Remove ${child} as ${post}`,
      removeWhat: (child: string, post: string, group: string) => `${child} as ${post} of ${group}`,
      removeNote: (child: string, group: string) => `${child} stays in ${group}.`,
      removed: (child: string, post: string, group: string) => `${child} is no longer ${post} of ${group}.`,
    },
    children: {
      heading: "Children",
      none: "No children yet.",
      noSection: `Not in a ${t.Section} today`,
      from: (day: string) => `from ${day}`,
    },
    errors: {
      signIn: "You've been signed out. Sign in and try again.",
      notStaff: "You're not on this school's staff.",
      notYours: "Only your school's admin and whoever is in charge choose the captains.",
      childGone: "This child is no longer there. Reload the page.",
      tryAgain: "Couldn't save. Try again in a moment.",
    },
  };
}

export type GroupCopy = ReturnType<typeof groupCopy>;
