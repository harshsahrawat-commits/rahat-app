/**
 * The words of "First admission" on a child's page and its "Correct" (#1895,
 * option B): the office corrects the day and the Class a child first joined
 * the school from the school's admission register, and the database keeps
 * both values (correct_first_admission(), migration 20261227140000). Its
 * refusals arrive as hints and are put in words here. A certificate already
 * printed, or still being signed, stays as it is: the box names each one
 * before Save, as "Correct" beside a child's last day does (#1932), and
 * says that one started and not yet issued keeps the old day and Class too.
 */

import { dayInWords } from "@/lib/school/dates";

/** The longest reason the database keeps (correct_first_admission()). */
export const FIRST_ADMISSION_WHY_MAX = 200;

export const FIRST_ADMISSION_WORDS = {
  label: "First admission",
  /** "4 April 2019, Class I" with the Class's own name, or the day alone when the Class is not known. */
  value: (day: string, className: string | null) => (className ? `${dayInWords(day) ?? day}, ${className}` : (dayInWords(day) ?? day)),
  none: "—",
  // What the school's list import filled in itself, said under the value so the office knows what to check.
  dayFilledIn: "Rahat filled in this day when the school's list was loaded. Check it against the admission register.",
  classFilledIn: "The school's list did not say which Class the child joined, so certificates leave it empty until it is corrected.",
  correct: "Correct",
  intro: (first: string) =>
    `Type ${first}'s first day at the school and the Class ${first} joined, as the school's admission register gives them. Rahat keeps what stood before, with your reason.`,
  printed: "Certificates already printed keep what they show:",
  signing: "Certificates still being signed are issued as they were sent:",
  makeAgain: "Make a new certificate to print the corrected day and Class.",
  /** Always said: a certificate started in the Workspace was filled in when it was made, and Issue does not fill it in again. */
  drafts: "A certificate already started, and not yet issued, keeps the old day and Class: make it again after you save.",
  admittedOn: "Admitted on",
  /** Beside the day when the child's first day is still to come: the one day after today the database lets stay. */
  comingDay: (day: string) => `${dayInWords(day) ?? day} is still to come: keep it, or choose today or earlier.`,
  // A coming day Rahat filled in is not the school's word yet, so the line never asks to keep it.
  comingFilledIn: (day: string) => `Rahat filled in ${dayInWords(day) ?? day}, which is still to come: type it only if the admission register shows it, or choose today or earlier.`,
  classJoined: "Class joined",
  pickClass: "Choose Class",
  why: "Why",
  whyHint: "Where the right day and Class come from, such as the admission register's page.",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  done: "Saved. Certificates made from now on print the corrected day and Class.",
  /** What stood before a correction: the day, said to be Rahat's when it filled it in, and the Class unless Rahat filled that in. */
  wasValue: (day: string, className: string | null, dayFilledIn: boolean) =>
    `${dayInWords(day) ?? day}${dayFilledIn ? " (filled in by Rahat)" : ""}${className ? `, ${className}` : ""}`,
  /** One correction, under the value: who, when, what stood before and why. */
  corrected: (by: string | null, on: string, was: string, why: string) =>
    `Corrected${by ? ` by ${by}` : ""} on ${dayInWords(on) ?? on}, from ${was}: ${why}`,
  certificate: (title: string, number: string, issuedOn: string) => `${title}, ${number}, ${dayInWords(issuedOn) ?? issuedOn}`,
  sentOn: (title: string, sentOn: string) => `${title}, sent on ${dayInWords(sentOn) ?? sentOn}`,
  errors: {
    notAllowed: "Only whoever admits this child can correct their first admission.",
    notFound: "This child has no admission to correct.",
    changed: "Someone changed this child's first admission since you opened it. Reload the page to see it, then try again.",
    needsReason: "Say why, in up to 200 characters.",
    dayNeeded: "Choose the day the child was admitted.",
    afterToday: "A new first admission day can't be after today. Keep the day that stands, or choose today or earlier.",
    beforeBirth: "The first admission can't be before the child was born.",
    afterLeaving: "The first admission can't be after the child's last day at school.",
    afterFirstPlace: "The first admission can't be after the child's first day in a Section. Choose that day or earlier.",
    afterFirstRecord: "The first admission can't be after the child's first day in a house, club or team, on a bus or with a library book. Choose that day or earlier.",
    classNeeded: "Choose one of the school's Classes.",
    overlaps: "That day falls inside another admission of this child.",
    same: "That is already the child's first admission.",
    tryAgain: "Rahat couldn't save that. Try again.",
  },
} as const;

const REFUSALS: Record<string, keyof typeof FIRST_ADMISSION_WORDS.errors> = {
  admission_not_allowed: "notAllowed",
  admission_not_found: "notFound",
  admission_changed: "changed",
  admission_needs_reason: "needsReason",
  admission_day_needed: "dayNeeded",
  admission_after_today: "afterToday",
  admission_before_birth: "beforeBirth",
  admission_after_leaving: "afterLeaving",
  admission_after_first_place: "afterFirstPlace",
  admission_after_first_record: "afterFirstRecord",
  admission_class_needed: "classNeeded",
  admission_overlaps: "overlaps",
  admission_same: "same",
};

/** The words for a refusal of correct_first_admission(), by its hint; anything else is "try again". */
export function firstAdmissionRefusal(hint: string | null | undefined): string {
  const key = hint ? REFUSALS[hint] : undefined;
  return FIRST_ADMISSION_WORDS.errors[key ?? "tryAgain"];
}

/** Whether a hint is one of correct_first_admission()'s own refusals, which need no log line. */
export function isFirstAdmissionRefusal(hint: string | null | undefined): boolean {
  return !!hint && hint in REFUSALS;
}
