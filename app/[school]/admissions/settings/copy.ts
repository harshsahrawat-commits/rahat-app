/**
 * The words of the admissions settings page and its actions
 * (docs/admissions.md, step 2), in the school's own words for Class and
 * Section (lib/terms.ts).
 */

import type { ClassState } from "@/lib/admissions/settings";
import type { Terms } from "@/lib/terms";

export function admissionsSettingsCopy(t: Terms) {
  return {
    tabTitle: "Admissions settings — Rahat",
    title: "Admissions settings",
    intro: `Which session takes applications from the school's QR form, and for each ${t.Class} whether parents get the admission form or the waiting list. A ${t.Class} is full when its ${t.Sections}' seats are taken; you can also put a ${t.Class} on the waiting list yourself.`,
    poster: "Print the QR poster for parents →",
    entryLevel: `Entry level: Nursery, KG and ${t.Class} I, by published points`,
    sessionPicker: "Session",
    sessionName: (name: string, current: boolean) => (current ? `${name} (this session)` : name),
    noSessions: `Your school has no session yet. The admin adds one in School set-up.`,
    session: {
      heading: (name: string) => `Applications for ${name}`,
      taking: "Taking applications",
      takingOn: "Yes: parents can apply",
      takingOff: "No: parents can only join the waiting list",
      takingHint: "When no session takes applications, the QR form still takes waiting-list names.",
      note: "A note for parents",
      noteHint: "Shown at the top of the form, such as the last day to apply. Optional.",
      save: "Save",
      saved: "Saved.",
    },
    classes: {
      heading: `${t.Classes}`,
      intro: `Rahat works out each ${t.Class}'s state from the seats of its ${t.Sections} (School set-up) and the choices below.`,
      seats: (sections: number, capacity: number | null, placed: number) =>
        sections === 0
          ? `No ${t.Sections} in this session`
          : capacity === null
            ? `${placed} ${placed === 1 ? "child" : "children"} · seats not recorded for every ${t.Section}`
            : `${placed} of ${capacity} seats taken`,
      newSeats: (offered: number, taken: number) => `${taken} of ${offered} new seats taken`,
      states: {
        closed: "Not taking applications",
        not_offered: "Not offered",
        waiting_list: "Waiting list only",
        open: "Open: admission form",
        full: "Full: waiting list",
        needs_seats: "Waiting list until seats are set",
      } satisfies Record<ClassState, string>,
      stateHelp: {
        closed: "The session is not taking applications.",
        not_offered: `Parents can't choose this ${t.Class}.`,
        waiting_list: "You put it on the waiting list.",
        open: "Parents get the admission form.",
        full: "Every seat is taken, so parents join the waiting list.",
        needs_seats: `Set the new seats it offers, or record seats for its ${t.Sections}, before it opens.`,
      } satisfies Record<ClassState, string>,
      entryScheme: (open: string, close: string, closing: string) =>
        `On the QR form, its published entry-level scheme decides until ${closing}: forms from ${open} to ${close}, dates only outside them.`,
      free: (free: number) => (free === 1 ? "1 seat free" : `${free} seats free`),
      transferOnly: "Transfer only",
      streams: (list: readonly string[]) => `Streams: ${list.join(", ")}`,
      age: (words: string) => `Age: ${words}`,
      change: "Change",
      changeLabel: (name: string) => `Change ${name}`,
    },
    edit: {
      heading: (name: string) => `${name}`,
      offered: "Offered",
      offeredYes: `Parents can choose this ${t.Class}`,
      offeredNo: "Not offered",
      waitingList: "Waiting list only",
      waitingListHint: "Parents join the waiting list even when seats are free.",
      transferOnly: "Transfer only",
      transferOnlyHint: `Only for children whose parent has been transferred. Rahat starts ${t.Classes} X and XII this way (CBSE rules).`,
      seatsOffered: "New seats offered",
      seatsOfferedHint: `Optional. How many new children this ${t.Class} takes this session. Next session's ${t.Classes} need this before they open, unless their ${t.Sections} have seats recorded.`,
      streams: "Streams",
      streamsHint: `Optional, for ${t.Class} XI: separate with commas, such as Science, Commerce, Humanities.`,
      ageHeading: "Age",
      ageHint: "Rahat warns a parent whose child is outside this age; the office decides.",
      ageFrom: "From",
      ageUnder: "To under",
      years: "years",
      months: "months",
      referenceDate: "Age counted on",
      relaxation: "Days the head may relax it",
      removeAge: "Remove the age rule",
      save: "Save",
      cancel: "Cancel",
    },
    delhi: {
      heading: "Fill in Delhi's ages",
      body: `Delhi's ages for Nursery, KG and ${t.Class} I in 2026-27 (Directorate of Education, 22 November 2025): Nursery 3 to under 4, KG 4 to under 5, ${t.Class} I 5 to under 6, counted on 31 March, relaxable by a month. Later years change, so check the Directorate's circular.`,
      nursery: "Your Nursery",
      kg: "Your KG",
      classOne: `Your ${t.Class} I`,
      none: "None",
      apply: "Fill in these ages",
      applied: "Ages filled in.",
    },
    errors: {
      notAllowed: "Only the admin and staff who admit children can change admissions settings.",
      signIn: "Your sign-in has ended. Sign in again.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      couldntSave: "Couldn't save. Try again in a moment.",
      gone: `That session or ${t.Class} is no longer in your school. Reload the page.`,
      noteTooLong: "Keep the note to 300 characters.",
      seats: "Enter a number of seats from 0 to 999, or leave it empty.",
      streams: "Give up to 8 streams, each up to 40 characters.",
      age: "Enter an age in years and months (0 to 11 months).",
      ageOrder: "The upper age must be above the lower one.",
      referenceDate: "Enter the day the age is counted on.",
      relaxation: "Enter the days as a number from 0 to 366.",
      delhiPick: `Choose at least one of your ${t.Classes}.`,
      delhiSame: `Choose a different ${t.Class} for each.`,
    },
  };
}
