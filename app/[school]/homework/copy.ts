/**
 * The words of Homework (app/[school]/homework) and of its actions
 * (app/actions/homework.ts), in one place: the form a teacher sets homework
 * with, the list of what is due, and changing or deleting a piece (the
 * owner, 22 December 2026).
 *
 * "Class" is the everyday word a teacher uses for 4-A, as in Marks. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import type { DueDayProblem } from "@/lib/homework/due-days";
import { HOMEWORK_CLASSES_MAX, HOMEWORK_MAX } from "@/lib/homework/rules";
import { dayNamed } from "@/lib/recheck/copy";

export const HOMEWORK_COPY = {
  title: "Homework",
  tabTitle: "Homework — Rahat",
  nothing: "No class's homework is yours to set.",
  nothingHint: "If that's wrong, ask the admin to update it in School set-up.",
  /** For the admin, who would otherwise be told to ask the admin (#1386): who teaches what is set in School set-up. */
  nothingAdmin: { before: "Change this in ", link: "School set-up", after: "." },

  form: {
    heading: "Set homework",
    classes: "Classes",
    classesHint: "Each class gets its own copy, so you can change one class's day later.",
    body: "Homework",
    bodyHint: "What to do, in your own words. Every family of the class reads it on their child's page.",
    due: "Due day",
    characters: (n: number) => `${n.toLocaleString("en-IN")} of ${HOMEWORK_MAX.toLocaleString("en-IN")} characters`,
    set: "Set homework",
    setting: "Setting…",
    save: "Save",
    saving: "Saving…",
  },

  /** The lists; the lines under each piece are lib/homework/by-day.ts. */
  list: {
    ahead: "Due next",
    none: "Nothing is due. What you set shows here until its day.",
  },
  /** The Homework part of a child's page and of Your Class, where it is read. */
  child: {
    heading: "Homework",
    none: "Nothing is due.",
  },
  yourClass: {
    heading: "Homework",
    hint: "What each subject's teacher set for the class, as families read it.",
    none: "Nothing is due.",
  },

  one: {
    tabTitle: (label: string) => `Homework, ${label} — Rahat`,
    back: "Homework",
    /** For someone who came from a child's page. */
    backToChild: "Child's page",
    heading: (label: string) => `Homework for ${label}`,
    keep: "Families read the new words at once, marked as changed today.",
    remove: "Delete",
    removeAria: "Delete this homework",
    /** The box every delete opens first (components/app/ConfirmDelete.tsx): what goes, and what goes with it. */
    removeWhat: (label: string) => `the homework for ${label}`,
    removeNote: (label: string) => `It goes from the page of every child in ${label}, and it can't be brought back.`,
  },

  /** Why a day will not do for a class: "Sunday 10 January is not a school day for Hindi, 4-A." */
  dueDay: (problem: DueDayProblem, day: string, label: string) => {
    switch (problem.why) {
      case "early":
        return "Pick a day after today.";
      case "before_year":
        return `Pick a day from ${dayNamed(problem.first)}, the first day of the year for ${label}.`;
      case "after_year":
        return `Pick a day by ${dayNamed(problem.last)}, the last day of the year for ${label}.`;
      case "closed": {
        const why = dayNamed(day).startsWith(problem.name) ? "" : ` (${problem.name})`;
        return `${dayNamed(day)} is not a school day for ${label}${why}.`;
      }
    }
  },

  refusals: {
    signIn: "Please sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    couldntSave: "Couldn't save that. Try again.",
    notYours: "Only a teacher of that class sets or changes its homework.",
    noClasses: "Pick at least one class.",
    tooManyClasses: `Pick up to ${HOMEWORK_CLASSES_MAX} classes at a time.`,
    empty: "Write what the homework is.",
    tooLong: `Homework is up to ${HOMEWORK_MAX.toLocaleString("en-IN")} characters. Shorten it a little.`,
    noDueDay: "Pick the day it is due.",
    dueDay: "Pick a school day after today, in this school year.",
    noChildren: "One class has no children on that day, so no family would read it.",
    gone: "That homework was already deleted.",
    changed: "This homework has changed since you opened it. Reload the page.",
  },
} as const;
