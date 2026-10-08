/**
 * The words of a school's public admission lists (docs/admissions.md, step
 * 17): the children who applied, every applicant's points and the first
 * list, each up from its own day, and the draws of lots not held yet. For
 * parents, mostly on phones; Class and Section come from the school's own
 * words (lib/terms.ts). Plain sentences, as on the form.
 */

import type { ListGroup, Standing } from "@/lib/admissions/entry-lists";
import type { Terms } from "@/lib/terms";

const seats = (n: number) => (n === 1 ? "1 seat" : `${n} seats`);
const children = (n: number) => (n === 1 ? "1 child" : `${n} children`);

export function publicListsCopy(t: Terms) {
  const groups: Record<ListGroup, string> = {
    general: "General seats",
    sibling: "Seats for brothers and sisters",
    alumni: "Seats for children of former students",
    staff_child: "Seats for children of the school's staff",
  };
  return {
    title: "Admission lists",
    intro: `The lists for the school's entry ${t.Classes}: the children who applied, every applicant's points, and the first list with its waiting list, each put up on the day the school set, as the Directorate of Education asks. Seats filled by lottery, and children tied on equal points, are decided by a draw of lots held in front of the parents.`,
    back: "← Apply for admission",
    checkApplication: "Check your own application →",
    nothing: "No admission lists are up right now.",
    session: (name: string) => `Admissions for ${name}`,
    sessionNav: "Session",
    klass: t.Class,

    draws: {
      heading: "Draws of lots",
      intro: "Each is held in front of the parents and filmed. The family of every child in a draw has been emailed, and parents are welcome to attend.",
      block: (kind: "lottery" | "tie", group: ListGroup, points: number | null) =>
        kind === "lottery" ? `${groups[group]}: the lottery` : `${groups[group]}: tied at ${points} points`,
      line: (klass: string, block: string, when: string, place: string, onScreen = false) =>
        `${klass}, ${block}. ${when}, at ${place}${onScreen ? ", on screen: the parents there make a number, and Rahat orders the children from it" : ", with paper slips"}.`,
    },

    /** Draws held on screen, for anyone to check (step 20). */
    held: {
      heading: "Draws held on screen",
      intro:
        "The parents in the hall made a number, and Rahat ordered the children from it: for each child (twins together, by the smaller reference number) it takes the SHA-256 of the number, a colon and the reference number, such as \"470291:ADM-7F3A-91C2\", and puts the children in order of those, smallest first. Anyone can repeat it and get the same order.",
      title: (klass: string, block: string) => `${klass}, ${block}`,
      drawn: (when: string, n: string) => `Drawn ${when} with the number ${n}.`,
      again: (reason: string) => `Drawn again because: ${reason}`,
      counts: "This is the order that counts.",
      replaced: "Drawn before; the draw after it counts.",
      check: "Check this draw",
      checking: "Checking…",
      matches: (n: string) => `Checked in your browser: the number ${n} gives this order.`,
      differs: (n: string) => `Checked in your browser: the number ${n} gives a different order. Tell the school.`,
      cannot: "This browser can't check it. Try another browser.",
    },

    stage: {
      none: (klass: string) => `Nothing is up yet for ${klass}.`,
      next: {
        applicants: (day: string) => `The list of children who applied goes up on ${day}.`,
        points: (day: string) => `Every applicant's points go up on ${day}.`,
        list: (day: string) => `The first list goes up on ${day}.`,
        later: (r: "second" | "later", day: string) => `The ${r === "second" ? "second list" : "later list"} goes up on ${day}.`,
      },
      applicants: {
        heading: "Children who applied",
        put: (day: string, n: number) => `Put up on ${day}: ${children(n)}.`,
      },
      points: {
        heading: "Every applicant's points",
        put: (day: string, n: number) => `Put up on ${day}: ${children(n)}.`,
        note: "The points as they stand after the school's checks. A claim the school is still checking says so. A claim that isn't proved counts no points.",
      },
      list: {
        heading: "First list",
        put: (day: string) => `Put up on ${day}. The children offered a seat come first in each group, then the waiting list in order.`,
      },
      due: "The first list is due today. The school is putting it up: please look again later.",
      /** The second and later lists (step 21b). */
      later: {
        heading: (r: "second" | "later") => (r === "second" ? "Second list" : "Later list"),
        put: (day: string) =>
          `Put up on ${day}. It offers the seats children did not take up to the children still waiting: those offered a seat come first in each group, then the waiting list in order. Children admitted, or offered a seat on an earlier list, are on that list.`,
      },
      queries: (from: string, until: string | null) =>
        until && until !== from
          ? `Questions about the points: ask the school's office between ${from} and ${until}.`
          : `Questions about the points: ask the school's office on ${from}.`,
    },

    plan: {
      declared: (klass: string, n: number, directorate: number) =>
        `${klass} has ${seats(n)}. A quarter, ${directorate}, are filled by the Directorate of Education's own lottery.`,
      management: (n: number) => `${seats(n)} for the management quota, which the school fills itself.`,
      group: (n: number, fill: "points" | "lottery", passed: number) =>
        `${seats(n)}, by ${fill === "points" ? "points" : "lottery"}${passed > 0 ? `, ${passed} of them left empty by other groups` : ""}.`,
      count: (n: number) => children(n),
    },
    groups,
    appliedFor: (g: ListGroup) => groups[g],

    search: {
      label: "Find a child",
      hint: "A name or a reference number.",
      none: "No child matches that.",
      shown: (n: number, of: number) => `Showing ${n} of ${children(of)}.`,
    },
    table: {
      place: "Place",
      child: "Child",
      reference: "Reference",
      applied: "Seats applied for",
      total: "Total",
      noClaim: "—",
      checking: "being checked",
      standing: (s: Standing) => {
        switch (s.kind) {
          case "offered":
            return "Offered a seat";
          case "waiting":
            return `Waiting list ${s.place}`;
          default:
            // A published list has no draw left (step 16).
            return "Decided by a draw";
        }
      },
      twin: (names: string[]) => `Twin of ${names.join(" and ")}: together`,
      moved: (group: ListGroup) =>
        `Applied for ${({ general: "the general seats", sibling: "the seats for brothers and sisters", alumni: "the seats for children of former students", staff_child: "the seats for children of the school's staff" })[group]}`,
    },

    /** Short headings for each criterion's points, as on the Lists page. */
    columns: {
      distance: "Distance",
      sibling: "Brother or sister",
      alumni: "Parent studied here",
      staff_child: "Parent works here",
      girl_child: "Girl child",
      birth_order: "First or second child",
      single_parent: "Single parent",
      own_community: "Community",
    } as Record<string, string>,

    print: "Print this list",
    /** With a second or later list up: one button prints them all (step 21b). */
    printAll: "Print the lists",
    printNote: `For the notice board: prints the ${t.Class} shown, its lists only.`,
    unavailable: {
      title: "The lists can't be shown just now",
      body: "Please try again in a few minutes.",
    },
  };
}

export type PublicListsCopy = ReturnType<typeof publicListsCopy>;
