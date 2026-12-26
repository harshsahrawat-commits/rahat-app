/**
 * The words of School set-up › Clubs, houses and teams
 * (docs/school-architecture.md, "Houses, clubs and teams"). A school's own
 * names (Udaigiri, Chess Club) are its own; everything else is here. The
 * page's words are checked with the rest of School set-up's
 * (../copy.test.ts).
 */

import type { StudentGroupKind } from "@/lib/school/student-groups";
import { STUDENT_GROUP_NAME_MAX, STUDENT_GROUP_NOTE_MAX } from "@/lib/school/student-groups";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

const andNames = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Each person's name once, however many times in charge they have here: until 31 December, and again from 5 January. */
export const eachOnce = (inCharge: readonly { staffId: string; name: string }[]): string[] => [...new Map(inCharge.map((p) => [p.staffId, p.name] as const)).values()];

export function clubsCopy(t: Terms = DEFAULT_TERMS) {
  const kinds: Record<StudentGroupKind, { heading: string; one: string; none: string; add: string; example: string }> = {
    house: { heading: "Houses", one: "house", none: "No houses yet.", add: "Add house", example: "Udaigiri" },
    club: { heading: "Clubs", one: "club", none: "No clubs yet.", add: "Add club", example: "Chess Club" },
    team: { heading: "Teams", one: "team", none: "No teams yet.", add: "Add team", example: "Football" },
  };
  return {
    title: "Clubs, houses and teams",
    intro: `The groups your children belong to across ${t.Classes} and ${t.Sections}: your houses, your clubs and your teams, and who is in charge of each.`,
    kinds,
    card: {
      children: (n: number) => (n === 0 ? "No children yet" : n === 1 ? "1 child" : `${n} children`),
      inCharge: "In charge",
      nobody: "Nobody yet",
      since: (day: string) => `since ${day}`,
      from: (day: string) => `from ${day}`,
      until: (from: string, to: string) => `${from} to ${to}`,
    },
    fields: {
      name: "Name",
      colour: "Colour",
      noColour: "No colour",
      note: "Note",
      noteExample: "Fridays, last period",
      optional: "Optional",
    },
    add: {
      adding: "Adding…",
      added: (name: string) => `${name} added.`,
    },
    edit: {
      button: "Edit",
      aria: (name: string) => `Edit ${name}`,
      saved: (name: string) => `${name} saved.`,
    },
    close: {
      button: "Close",
      aria: (name: string) => `Close ${name}`,
      /** Said before anything ends: who leaves it today, and that it can come back. */
      question: (name: string, children: number, inCharge: readonly { staffId: string; name: string }[]) => {
        const teachers = eachOnce(inCharge);
        const leave = children === 0 ? null : children === 1 ? "Its 1 child leaves it today" : `Its ${children} children leave it today`;
        const end = teachers.length === 0 ? null : `${andNames(teachers)} ${teachers.length === 1 ? "is" : "are"} no longer in charge`;
        const ends = leave && end ? `${leave}, and ${end}. ` : leave ? `${leave}. ` : end ? `${end}. ` : "";
        return `Close ${name}? ${ends}You can open it again later; it then starts empty.`;
      },
      closing: "Closing…",
      closed: (name: string) => `${name} closed.`,
    },
    closed: {
      summary: (n: number) => `Closed (${n})`,
      on: (day: string) => `closed on ${day}`,
      open: "Reopen",
      openAria: (name: string) => `Reopen ${name}`,
      opening: "Opening…",
      opened: (name: string) => `${name} is open again, with no children in it and nobody in charge.`,
    },
    lead: {
      button: "Add in-charge",
      aria: (name: string) => `Put someone in charge of ${name}`,
      person: "Person",
      from: "From",
      saving: "Saving…",
      saved: (person: string, name: string) => `${person} is in charge of ${name}.`,
      savedFrom: (person: string, name: string, day: string) => `${person} is in charge of ${name} from ${day}.`,
      end: "End",
      endAria: (person: string, name: string) => `End ${person}'s time in charge of ${name}`,
      lastDay: "Last day",
      ending: "Ending…",
      ended: (person: string, name: string, day: string) => `${person}'s last day in charge of ${name}: ${day}.`,
      noStaff: "Nobody on your Staff page can sign in yet.",
      allInCharge: (name: string) => `Everyone who can sign in is already in charge of ${name}.`,
      stopped: (label: string) => `Your school has stopped using “${label}”, so nobody new can be put in charge. Use it again under Staff, Other responsibilities.`,
    },
    errors: {
      nameMissing: "Give it a name.",
      nameTooLong: `Keep the name to ${STUDENT_GROUP_NAME_MAX} characters.`,
      noteTooLong: `Keep the note to ${STUDENT_GROUP_NOTE_MAX} characters.`,
      colour: "Choose one of the colours.",
      nameTaken: (one: string) => `Your school already has a ${one} with that name.`,
      gone: "That is no longer there. Reload the page.",
      closed: "That is closed. Reload the page.",
    },
  };
}

export type ClubsCopy = ReturnType<typeof clubsCopy>;
