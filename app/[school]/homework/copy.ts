/**
 * The words of Homework (app/[school]/homework) and of its actions
 * (app/actions/homework.ts), in one place: the form a teacher sets homework
 * with, the list of what is due, and changing or deleting a piece (the
 * owner, 22 December 2026).
 *
 * "Class" is the everyday word a teacher uses for 4-A, as in Marks. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import { todayInIndia } from "@/lib/attendance/register";
import type { DueDayProblem } from "@/lib/homework/due-days";
import { HOMEWORK_MAX } from "@/lib/homework/rules";
import { dayNamed } from "@/lib/recheck/copy";
import { dayNoYearInWords } from "@/lib/school/dates";

/** The day in India of a moment: "4 January". */
const onDay = (at: string) => dayNoYearInWords(todayInIndia(new Date(at))) ?? "";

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

  list: {
    ahead: "Due next",
    none: "Nothing is due. What you set shows here until its day.",
    past: "Past",
    pastHint: "The last 30 days.",
    dueToday: "today",
    dueTomorrow: "tomorrow",
    setBy: (who: string, at: string) => `Set by ${who} on ${onDay(at)}`,
    you: "you",
    changed: (at: string) => `Changed on ${onDay(at)}`,
    change: "Change",
    changeAria: (label: string, dueOn: string) => `Change ${label} homework due ${dayNamed(dueOn)}`,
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
    removeQuestion: (label: string) => `Delete this homework? It goes from the page of every child in ${label}, and it can't be brought back.`,
    removeConfirm: "Delete",
    removing: "Deleting…",
    cancel: "Cancel",
  },

  /** Why a day will not do for a class: "Sunday 10 January is not a school day for Hindi, 4-A." */
  dueDay: (problem: DueDayProblem, day: string, label: string) => {
    switch (problem.why) {
      case "early":
        return "Pick a day after today.";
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
    empty: "Write what the homework is.",
    tooLong: `Homework is up to ${HOMEWORK_MAX.toLocaleString("en-IN")} characters. Shorten it a little.`,
    noDueDay: "Pick the day it is due.",
    dueDay: "Pick a school day after today, in this school year.",
    noChildren: "One of those classes has no children yet, so no family would read it.",
    gone: "That homework was already deleted.",
  },
} as const;
