/**
 * The words of the Session and terms page (docs/school-architecture.md, part 3:
 * "Academic session", "Term"). The actions in app/actions/setup-sessions.ts
 * return these too, so a refusal reads the same wherever it is shown.
 */

import type { Terms } from "@/lib/terms";

export function sessionCopy(t: Terms) {
  return {
    title: "Session and terms",
    intro:
      "An academic session is your school year, such as 2026-27. Give it your school's own dates. Terms are the parts of a session, such as Term I and Term II.",
    first: {
      heading: "Add your academic session.",
      note: "Your first session becomes the current one.",
    },
    another: {
      open: "Add another session",
      heading: "Add another session.",
      note: "It is added beside your current session. You choose which one is current.",
    },
    fields: {
      name: "Name",
      namePlaceholder: "2026-27",
      nameHint: "As your school writes it.",
      startsOn: "Starts on",
      endsOn: "Ends on",
    },
    add: "Add session",
    adding: "Adding…",
    added: (name: string) => `${name} added.`,
    list: {
      heading: "Your sessions",
      current: "Current session",
      makeCurrent: "Make this the current session",
      makeCurrentAria: (name: string) => `Make ${name} the current session`,
      makingCurrent: "Changing…",
      madeCurrent: (name: string) => `${name} is now the current session.`,
      edit: "Edit",
      editAria: (name: string) => `Edit ${name}`,
      editHeading: (name: string) => `Change ${name}`,
      remove: "Remove",
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (name: string, hasSubjects: boolean) =>
        hasSubjects
          ? `This removes ${name}, its terms, and the subjects set for each ${t.Class} in it.`
          : `This removes ${name} and its terms.`,
      removed: (name: string) => `${name} removed.`,
      cannotRemoveCurrent: "It is the current session, so it cannot be removed.",
      cannotRemoveSections: `It has ${t.Sections}, so it cannot be removed. Remove them in ${t.Classes} and ${t.Sections} first.`,
    },
    terms: {
      heading: "Terms",
      headingFor: (session: string) => `Terms of ${session}`,
      empty: "No terms yet. A session does not need terms; add them if your school uses them.",
      add: "Add a term",
      addFor: (session: string) => `Add a term to ${session}`,
      namePlaceholder: "Term I",
      submit: "Add term",
      added: (name: string) => `${name} added.`,
      editAria: (name: string) => `Edit ${name}`,
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (term: string, session: string) => `This removes ${term} from ${session}.`,
      removed: (name: string) => `${name} removed.`,
      fitsInside: (range: string) => `Inside the session: ${range}.`,
    },
    errors: {
      nameRequired: "Give the session a name, such as 2026-27.",
      termNameRequired: "Give the term a name, such as Term I.",
      nameTooLong: "That name is too long.",
      datesRequired: "Give both dates.",
      notADate: "That is not a real date.",
      endsBeforeStarts: "The session must end after it starts.",
      termEndsBeforeStarts: "The term cannot end before it starts.",
      duplicate: (name: string) => `There is already a session called ${name}.`,
      termDuplicate: (name: string) => `This session already has a term called ${name}.`,
      overlap: (other: string, range: string) =>
        `These dates overlap ${other} (${range}). Sessions cannot overlap.`,
      overlapUnknown: "These dates overlap another session. Sessions cannot overlap.",
      strandsTerm: "A term would fall outside these dates. Change that term's dates first.",
      /** Since step 5a: children's places, attendance or tests fall outside the new dates. */
      strandsRecords: "Children's places, attendance or tests already fall outside these dates, so the session cannot be made shorter.",
      termOutside: (range: string) => `A term must fall inside its session (${range}).`,
      termOutsideUnknown: "A term must fall inside its session.",
      termOverlap: (other: string) => `These dates overlap ${other}. Terms cannot overlap.`,
      termOverlapUnknown: "These dates overlap another term. Terms cannot overlap.",
      gone: "That session no longer exists.",
      termGone: "That term no longer exists.",
      removeCurrent: "The current session cannot be removed. Make another session current first.",
      removeHasSections: `This session has ${t.Sections}. Remove them in ${t.Classes} and ${t.Sections} first.`,
      removeHasApplications: "Parents have applied for this session, so it can't be removed.",
    },
  };
}

export type SessionCopy = ReturnType<typeof sessionCopy>;
