/**
 * The words of Next year's Sections (docs/school-architecture.md, part 8; the
 * owner, 22 December 2026), in the school's own words for a Class and a
 * Section (lib/terms.ts). Plain apostrophes, sentence case, no exclamation
 * marks, English only.
 */

import type { Band, NextYearChild, Order } from "@/lib/school/next-year";
import { shownPercent } from "@/lib/attendance-rules/count";
import type { Terms } from "@/lib/terms";

const kids = (n: number) => (n === 1 ? "1 child" : `${n} children`);
const isAre = (n: number) => (n === 1 ? "is" : "are");

export function nextYearCopy(t: Terms) {
  const heading = `Next year's ${t.Sections}`;
  return {
    heading,
    tabTitle: `${heading} — Rahat`,
    classTitle: (name: string) => `${name}, next year's ${t.Sections} — Rahat`,
    notForYou: `This page is for whoever arranges ${t.Sections} for next year, the principal and the school's admin.`,
    notForYouHint: `The admin gives someone Section allotment for a ${t.Class} in School set-up.`,
    noYear: `Next year isn't set up yet. The admin adds it, with its ${t.Sections}, in School set-up.`,
    noClasses: (year: string) => `No ${t.Class} you can see here has ${t.Sections} for ${year} yet. The admin adds them in School set-up.`,
    /** The year has Sections, but the reader may open none of its lists (a principal in charge of only some Classes). */
    notTheirs: (year: string) => `None of the lists for ${year} are yours to open. Whoever has Section allotment for a ${t.Class}, the principal of the whole school and the admin open them.`,
    notHere: (year: string) => `This ${t.Class} has no ${t.Sections} for ${year} yet, or someone else arranges it.`,
    /** begun: the year is already the school's current one, so a list saved now is late (carry_out_next_year_lists() moves its children within the hour). */
    intro: (year: string, begun: boolean) =>
      `Which ${t.Section} each child sits in for ${year}. Rahat fills each ${t.Class}'s list first, then the person with Section allotment arranges and saves it. ${begun ? `${year} has begun, so the children of a list move within an hour of its saving.` : `Children move on the first day of ${year}, and until then families and next year's Class teachers see nothing.`}`,
    years: "School year",

    // Children on no list, for the principal and the admin.
    waiting: "Waiting",
    waitingFor: (w: { forClass: string; fromClass: string; children: number }, year: string) =>
      w.forClass === w.fromClass
        ? `${w.forClass} has no ${t.Sections} in ${year}, and no ${t.Class} comes after it. ${kids(w.children)} ${isAre(w.children)} on no list until the admin adds its ${t.Sections}.`
        : `${w.forClass} has no ${t.Sections} in ${year}. ${kids(w.children)} from ${w.fromClass} ${isAre(w.children)} on no list, and ${w.children === 1 ? "joins" : "join"} ${w.forClass}'s once the admin adds its ${t.Sections}.`,

    // One Class on the first page.
    status: { not_started: "Not started", open: "Not saved", saved: "Saved", done: "Places made" },
    sections: (n: number) => (n === 1 ? `1 ${t.Section}` : `${n} ${t.Sections}`),
    children: kids,
    unplaced: (n: number) => `${kids(n)} not yet placed`,
    savedBy: (who: string | null, day: string | null) => ["Saved", who ? `by ${who}` : null, day ? `on ${day}` : null].filter(Boolean).join(" "),
    yours: "Yours to arrange",

    // One Class's list.
    notStarted: (name: string, year: string) => `The list for ${name} in ${year} hasn't been started.`,
    startHint: (begun: boolean) =>
      `Rahat fills the list first, the way your school arranges its ${t.Sections}. Nothing changes for any child until the list is saved${begun ? "" : " and the new year begins"}.`,
    start: "Start",
    starting: "Starting…",
    openLine: (begun: boolean) => (begun ? "Not saved yet. The children move once the list is saved." : "Not saved yet. Only a saved list moves children on the first day."),
    savedLine: (begun: boolean) =>
      begun ? "The new year has begun, so the children move within the hour. The list can still be changed until then." : "The children move on the first day of the new year. The list can still be changed until then.",
    savedUnplaced: (n: number) => `${kids(n)} joined this list after it was saved and ${isAre(n)} not yet placed. Place them here, or they stay without a ${t.Section} next year.`,
    doneLine: `The children are in their new ${t.Sections}. A child is moved from their own page from now on.`,
    empty: "No children are on this list now.",

    // The Sections' balance.
    balance: `The new ${t.Sections}`,
    seatsFor: (capacity: number) => `Seats for ${capacity}`,
    over: (label: string, children: number, capacity: number) => `${label}: ${kids(children)}, seats for ${capacity}`,
    overHint: "More children than seats. The list can still be saved.",
    bands: { top: "Top third", middle: "Middle third", bottom: "Bottom third", none: "No marks", closed: "Marks not open to you" } satisfies Record<Band, string>,
    bandsHint: `Thirds of the ${t.Class} coming up, by each child's average in this year's published tests.`,
    repeating: (n: number) => `${n} repeating`,
    already: (n: number) => `${n} already given a place`,

    // The list.
    list: "The children",
    order: "Order",
    orders: { next: "Next year", now: "This year", average: "Average", name: "Name" } satisfies Record<Order, string>,
    columns: { child: "Child", now: "This year", average: "Average", next: "Next year", filledBy: "Placed by" },
    choose: (name: string) => `Choose ${name}`,
    chooseAll: "Choose all",
    chosen: (n: number) => (n === 0 ? "Choose children to change their place." : `${kids(n)} chosen`),
    average: (percent: number) => shownPercent(percent),
    noMarks: "No published marks",
    marksClosed: "You can't open their marks",
    testsClosed: "Some tests aren't open to you",
    marksOf: (name: string) => `${name}'s marks`,
    /** A child's marks beside the list, for its holder. */
    marksIn: (year: string) => `Published tests in ${year}`,
    outOf: (marks: number, max: number) => `${marks} out of ${max}`,
    absent: "Absent",
    noMark: "No mark yet",
    close: "Close",
    repeats: "Repeating",
    leaving: "Leaving",
    notPlaced: "Not yet placed",
    filledBy: (c: Pick<NextYearChild, "filledBy" | "setByName" | "outcome">): { rahat: boolean; text: string } | null => {
      if (c.filledBy === null) return null;
      if (c.filledBy === "by_hand") return { rahat: false, text: c.setByName ? `By hand, ${c.setByName}` : "By hand" };
      if (c.outcome === "leaves") return { rahat: true, text: "last year here" };
      if (c.outcome === null) return { rahat: true, text: `no ${t.Section} of the same name` };
      return { rahat: true, text: c.filledBy === "spread_by_results" ? "spread by results" : "kept together" };
    },
    rahat: "Rahat",
    section: t.Section,
    chooseSection: `Choose ${t.Section}`,
    move: "Move",
    repeat: "Repeat",
    leave: "Leaving",
    changing: "Changing…",
    save: "Save",
    saving: "Saving…",

    // Children marked as repeating, who are on their own Class's list: its holder places them, or marks them as leaving.
    repeatingHeading: "Not coming up",
    repeatingHint: `These children are on their own ${t.Class}'s list, marked as repeating. Whoever arranges that ${t.Class} places them, or marks them as leaving.`,
    takeBackHint: "Take one back if it was a mistake.",
    takeBack: "Take back",

    errors: {
      signIn: "Your sign-in has ended. Sign in again, then try once more.",
      notAllowed: `Only the person with Section allotment for this ${t.Class}, or the admin, changes this list.`,
      noSections: `This ${t.Class} has no ${t.Sections} for next year yet. The admin adds them in School set-up.`,
      repeatNoSections: `The child's own ${t.Class} has no ${t.Sections} for next year yet, so they can't repeat it. The admin adds them in School set-up.`,
      archived: "That school year is archived.",
      noYearBefore: "There is no school year before this one for the children to come from.",
      done: "The places on this list, or on the list the child would go to, are already made.",
      notOnList: "A child you chose is no longer on this list. Open the page again.",
      wrongSection: `That ${t.Section} isn't one of this ${t.Class}'s for next year. Open the page again.`,
      nothingChosen: "Choose at least one child.",
      tooMany: "Choose fewer children at once.",
      unplaced: (name: string | null) => `${name ?? "A child"} isn't placed yet. Choose a ${t.Section}, Repeat or Leaving, then save.`,
      someChanged: (n: number) => `${kids(n)} ${n === 1 ? "was" : "were"} changed before this. Open the page again to see them.`,
      tryAgain: "Rahat couldn't change the list just now. Try again in a moment.",
    },

    /** Home, under "Your responsibilities": the way to the page for whoever arranges a Class. */
    home: { before: "You arrange ", link: `next year's ${t.Sections}`, after: (year: string) => ` for ${year}.` },
    /** On Classes, for the principal and the admin. */
    fromClasses: heading,
  };
}
