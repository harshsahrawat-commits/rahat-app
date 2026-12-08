/**
 * The words of School set-up › Attendance rules (docs/attendance-rules.md):
 * the least attendance each Class needs in a school year, set by the board or
 * by the school. The actions in app/actions/setup-attendance-rules.ts return
 * these too, so a refusal reads the same wherever it is shown.
 *
 * Plain apostrophes, sentence case, no exclamation marks. Class and Section
 * come from the school's words (lib/terms.ts).
 */

import { BOARD_FLOOR, type BoardGap, CLOSE_DAYS_MOST, SOURCE_MOST } from "@/lib/attendance-rules/setup";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

export type AttendanceRulesCopy = ReturnType<typeof attendanceRulesCopy>;

export function attendanceRulesCopy(t: Terms = DEFAULT_TERMS) {
  const kindName = { board: "Board's rule", school: "school's own rule" } as const;
  return {
    title: "Attendance rules",
    intro: `The least attendance a ${t.Class} needs in a school year, set by your board or by your school, such as 75% for ${t.Classes} 10 and 12 to sit the Board exams. A rule never stops a leave or a mark.`,
    countNote: `Rahat counts each child's days in school out of the days the register was taken, from the start of the school year to the rule's day, every day away counted as away, approved and medical leave included. Each family sees where their child stands on the child's page, the Class teacher sees it for the children of their own ${t.Section}, and the principal and the admin see it on ${t.Classes} › Attendance rules.`,
    sessionLabel: "Session",
    currentMark: "(current)",
    noSession: {
      body: "Add your academic session first: a rule is for one school year.",
      link: "Session and terms",
    },
    noClasses: {
      body: `Add your ${t.Classes} first: a rule is for one ${t.Class}.`,
      link: `${t.Classes} and ${t.Sections}`,
    },
    listLabel: (session: string) => `Attendance rules for each ${t.Class} in ${session}`,
    kinds: {
      board: "Board's rule",
      school: "School's own rule",
    },
    none: "None",
    rule: (percent: number, until: string) => `${percent}%, counted up to ${until}`,
    yearEnd: "the last day of the school year",
    close: (n: number) => (n === 1 ? "close at 1 school day left to miss" : `close at ${n} school days left to miss`),
    source: (words: string) => `From: ${words}`,
    set: {
      board: "Set the Board's rule",
      school: "Add a rule of your own",
    },
    setLabel: (kind: "board" | "school", className: string) =>
      kind === "board" ? `Set the Board's rule for ${className}` : `Add a rule of your own for ${className}`,
    change: "Change",
    changeLabel: (kind: "board" | "school", className: string) => `Change the ${kindName[kind]} for ${className}`,

    // Beside a saved line that is below its board's (audit F-158): Rahat
    // points it out and never refuses it.
    belowBoard: (gap: BoardGap) =>
      gap.kind === "board_asks"
        ? `${gap.boardName} asks for ${gap.percent}% in ${t.Class} ${gap.level}, so this line is below the board's.`
        : `The Board's rule for this ${t.Class} is ${gap.percent}%, so this line is below the board's.`,

    proposals: {
      cbse: (until: string) => `CBSE asks for ${BOARD_FLOOR}% in ${t.Classes} 10 and 12, counted up to ${until}.`,
      cbseUse: "Use CBSE's rule",
      cbseUseLabel: (className: string) => `Use CBSE's rule for ${className}`,
      carried: (percent: number) => `Last school year: ${percent}%.`,
      carriedUse: "Use it again",
      carriedUseLabel: (kind: "board" | "school", className: string) =>
        `Use last school year's ${kindName[kind]} again for ${className}`,
      note: "Nothing changes until you save it.",
    },

    form: {
      heading: (kind: "board" | "school", className: string) =>
        kind === "board" ? `The Board's rule for ${className}` : `Your own rule for ${className}`,
      percent: "Least attendance",
      percentHint: "A whole percentage. A child under it is below the line.",
      percentSuffix: "%",
      until: "Counted up to",
      untilHint: (from: string, to: string) =>
        `The day attendance is counted up to, such as 1 January for CBSE, between ${from} and ${to}. Leave it empty to count the whole school year.`,
      close: "Close",
      closeHint: `A child who can miss only this many school days or fewer before that day, and still meet the rule, is close to it. From 0 to ${CLOSE_DAYS_MOST}.`,
      closeSuffix: "school days",
      source: "Where it comes from",
      sourceHint: "So anyone can check it: the Board's circular, or your school's rulebook.",
      optional: "Optional",
      save: "Save rule",
      saving: "Saving…",
      cancel: "Cancel",
      saved: (className: string) => `Rule saved for ${className}.`,
    },

    remove: {
      label: "Remove",
      ariaLabel: (kind: "board" | "school", className: string) => `Remove the ${kindName[kind]} for ${className}`,
      question: (kind: "board" | "school", className: string) =>
        `Remove the ${kindName[kind]} for ${className}? Rahat keeps it on record as removed.`,
      confirm: "Remove rule",
      removing: "Removing…",
      cancel: "Cancel",
      removed: (className: string) => `Rule removed for ${className}.`,
    },

    errors: {
      kind: "Choose the Board's rule or your school's own.",
      percentMissing: "Write the least attendance, as a whole percentage.",
      percentWrong: "Write a whole percentage from 1 to 100.",
      untilWrong: "Write a day, or leave it empty.",
      untilOutside: (from: string, to: string) => `Choose a day inside the school year, from ${from} to ${to}.`,
      closeWrong: `Write a number of school days from 0 to ${CLOSE_DAYS_MOST}.`,
      sourceTooLong: `Keep it to ${SOURCE_MOST} letters or fewer.`,
      gone: "This rule changed since the page opened. Reload the page and look again.",
      classGone: `This ${t.Class} or school year is no longer there. Reload the page.`,
    },
  };
}
