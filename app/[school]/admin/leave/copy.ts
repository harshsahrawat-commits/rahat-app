/**
 * The words of School set-up › Leave (docs/leave.md): the school's kinds of
 * leave, the order a sick day is taken from, the leave year, one person's
 * days, and who approves. The actions in app/actions/setup-leave.ts return
 * these too, so a refusal reads the same wherever it is shown.
 *
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import { daysInWords, placeInWords } from "@/lib/leave/words";
import { FIELD_LIMITS } from "@/lib/text-input";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

export type LeaveSetupCopy = ReturnType<typeof leaveSetupCopy>;

/** The words of the page, in the school's words for Class and Section (lib/terms.ts). */
export function leaveSetupCopy(t: Terms = DEFAULT_TERMS) {
  return {
    title: "Leave",
    intro:
      "The kinds of leave your staff take, how many days each has, and which kinds a sick day comes off. Your staff see their days left and apply on their own Leave page.",

    approvers: {
      heading: "Who approves leave",
      intro: `Approving leave is a responsibility you give on the Staff page: "Leave approver", for some ${t.Classes}, some departments or the whole school. It approves the leave of everyone who teaches in those ${t.Classes} or is Class teacher there, and of everyone in those departments while they are switched on; several people can hold it, one for the teachers and one for Finance. Anyone nobody holds it for has their leave approved by the principal.`,
      none: "Nobody holds it yet, so the principal approves everyone's leave.",
      listLabel: "Leave approvers today",
      wholeSchool: "the whole school",
      // A holder added before their first day approves nobody's leave until then (#1580).
      fromFirstDay: (name: string, places: string, day: string) =>
        `${name} approves leave for ${places} from ${day}, their first day at the school. Until then, that leave goes to the other Leave approvers, or to the principal where none holds it.`,
      give: "Give it on the Staff page",
    },

    year: {
      heading: "The leave year",
      session: (session: string, from: string, to: string) =>
        `A leave year begins with your academic session and runs until the next one begins. This one is ${session}, from ${from} to ${to}. Each person's days start again with the next session.`,
      undated: (from: string, to: string) =>
        `No academic session is dated for this leave year yet, so it follows your sessions' dates: from ${from} to ${to}.`,
      aprilToMarch: (from: string, to: string) =>
        `With no academic session yet, a leave year runs from April to March: this one from ${from} to ${to}.`,
      month: (month: string, from: string, to: string) =>
        `A leave year begins on 1 ${month}: this one runs from ${from} to ${to}. Each person's days start again on 1 ${month}.`,
      short: (month: string | null, from: string, to: string) =>
        `This is a short leave year, from ${from} to ${to}, while your leave years move to ${month ? `begin on 1 ${month}` : "your academic sessions"}. Each kind's days a year are in proportion to the year's length, rounded to the half day.`,
      // What waits: a change made once leave was counted holds from the next leave year.
      nextMonth: (from: string, month: string) => `From ${from}, a leave year begins on 1 ${month}.`,
      nextSession: (from: string) => `From ${from}, a leave year is your academic session again.`,
      nextShort: (from: string, to: string) =>
        `Leave already counted stays in this leave year, so ${from} to ${to} is one short leave year in between. Each kind's days a year are in proportion to its length, rounded to the half day: nine months of a 12-day kind are 9 days.`,

      // Whether the holidays inside one leave count (audit F-278 part 2).
      holidaysOn: "A holiday inside one leave counts as a day of it, for the kinds counted on school days.",
      holidaysOff: "A holiday inside one leave does not count as a day of it.",
      nextHolidays: (from: string, counts: boolean) =>
        counts
          ? `From ${from}, a holiday inside one leave counts as a day of it.`
          : `From ${from}, a holiday inside one leave no longer counts as a day of it.`,

      // The admin's three choices.
      formLabel: "The leave year, holidays and long leave",
      begins: "Begins",
      sessionOption: "Academic session",
      beginsHint:
        "The month each leave year begins on its first day. Set before any leave is counted, it holds at once. Once leave is counted, this leave year stays as it is and the change holds from the next one, with a short leave year in between if needed.",
      holidays: "Holidays",
      holidaysCounted: "Counted",
      holidaysNotCounted: "Not counted",
      holidaysHint:
        "Whether a holiday or Sunday inside one leave, between two of its school days, counts as a day of it: Friday to Monday with the Saturday a holiday counts 4 days, or 2 when not counted. Two leaves either side of a holiday never count it, and kinds counted on every day already count every day. Set before any leave is counted, it holds at once; once leave is counted, it holds from the next leave year.",
      longLeave: "Long leave",
      longLeaveDays: "days or more",
      longLeaveHint: (usual: number) =>
        `A leave of this many days or more gets a plan for who takes the teacher's lessons while they are away. ${usual} unless you change it; an empty box is ${usual} again.`,
      months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const,
      save: "Save",
      saving: "Saving…",
      saved: "Saved.",
      errors: {
        month: "Choose a month, or Academic session.",
        holidays: "Choose Counted or Not counted.",
        days: (min: number, max: number) => `Type a whole number of days from ${min} to ${max}.`,
      },
    },

    types: {
      heading: "Kinds of leave",
      intro:
        "Every school starts with Rahat's usual list. Rename any of them, change their days, or add your own. A kind you stop using stays on the leave already taken.",
      listLabel: "Kinds of leave in use",
      paid: "Paid",
      unpaid: "Unpaid",
      perYear: (n: number) => `${daysInWords(n)} a year`,
      eachTime: (n: number) => `${daysInWords(n)} each time`,
      none: "counts against no days",
      schoolDays: "school days counted",
      allDays: "every day counted",
      sickPlace: (n: number) => `${placeInWords(n)} for a sick day`,
      alwaysThere: "Always there: a sick day with no paid days left becomes leave without pay.",
      edit: "Edit",
      editLabel: (name: string) => `Edit ${name}`,
      saved: (name: string) => `${name} saved.`,
      fields: {
        name: "Name",
        paid: "Is it paid?",
        paidYes: "Paid",
        paidNo: "Unpaid",
        allowance: "How many days",
        allowanceYear: "So many days a year",
        allowanceEachTime: "So many days each time, such as maternity leave",
        allowanceNone: "Counts against no days, such as duty leave",
        days: "Days",
        daysHint: "Whole or half days, such as 12 or 7.5.",
        counts: "Which days count",
        countsSchool: "Only the days the school is open",
        countsAll: "Every day, Sundays and holidays too",
        changeHint: "Changing the days changes everyone's days left this leave year.",
      },
      save: "Save",
      saving: "Saving…",
      cancel: "Cancel",
      add: {
        heading: "Add a kind of leave",
        button: "Add",
        adding: "Adding…",
        added: (name: string) => `${name} added.`,
      },
      retire: {
        button: "Stop using",
        label: (name: string) => `Stop using ${name}`,
        question: (name: string) =>
          `Stop using ${name}? Nobody can apply for it any more. Leave already taken or approved stays as it is.`,
        confirm: "Stop using it",
        pending: "Stopping…",
        done: (name: string) => `${name} is no longer used.`,
      },
      retiredHeading: "No longer used",
      restore: {
        button: "Use again",
        label: (name: string) => `Use ${name} again`,
        pending: "One moment…",
        done: (name: string) => `${name} is used again.`,
      },
      errors: {
        nameMissing: "Give the kind of leave a name.",
        nameTooLong: `Keep the name to ${FIELD_LIMITS.leaveTypeName} characters.`,
        daysMissing: "Give the number of days.",
        daysWrong: "Days are whole or half, from 0 to 366, such as 12 or 7.5.",
        notAnOption: "Choose one of the options.",
        duplicate: "Another kind of leave in use already has this name.",
        gone: "That kind of leave is no longer here. Reload the page.",
        withoutPay: "Leave without pay stays unpaid and is always there. Only its name and the days it counts change.",
      },
    },

    sick: {
      heading: "A sick day",
      intro:
        'When someone says "I can\'t come today", that day comes off their paid leave by itself: nobody applies and nobody waits for an approval, and whoever approves their leave then decides once whether it stays paid. Choose which kinds it comes off, in order. Once their days of those are used up, a sick day is leave without pay.',
      placeLabel: (name: string) => `${name}: place for a sick day`,
      never: "Not for a sick day",
      place: (n: number) => placeInWords(n),
      noKinds: "No paid kind of leave has so many days a year, so a sick day is leave without pay.",
      noneChosen: "With none chosen, a sick day is leave without pay.",
      save: "Save the order",
      saving: "Saving…",
      saved: "Order saved.",
      errors: {
        tooMany: "Choose at most nine kinds.",
        gone: "A kind of leave has changed. Reload the page.",
        atTheSameMoment: "Someone else saved the order at the same moment. Reload the page and choose again.",
      },
    },

    person: {
      heading: "One person's days",
      intro:
        "For someone who joined partway through the year, or took leave before your school used Rahat: their own days this leave year, and the days they had already taken.",
      choose: "Person",
      choosePlaceholder: "Choose someone",
      noStaff: "Add your staff on the Staff page first.",
      goToStaff: "Go to Staff",
      noYearly: "No kind of leave has so many days a year.",
      tableLabel: (name: string) => `${name}'s days this leave year`,
      kind: "Kind of leave",
      days: "Their days this year",
      daysHint: (n: number) => `Empty keeps the usual ${daysInWords(n)}.`,
      /** A short leave year: the kind's days in proportion, as the database counts them, when the person has none of their own (#1357). */
      daysHintShort: (n: number | null) =>
        n === null ? "Empty keeps the usual days, in proportion to this short leave year." : `Empty keeps ${daysInWords(n)}, the usual days in proportion to this short leave year.`,
      before: "Taken before Rahat",
      left: (n: number) => (n < 0 ? `${daysInWords(-n)} beyond their days` : `${daysInWords(n)} left`),
      takenSince: (n: number) => `${daysInWords(n)} taken`,
      save: "Save",
      saving: "Saving…",
      saved: (kind: string, name: string) => `${kind} saved for ${name}.`,
      withOwn: "With their own days this leave year",
      errors: {
        daysWrong: "Days are whole or half, from 0 to 366, such as 12 or 7.5.",
        gone: "That person or kind of leave is no longer here. Reload the page.",
        // The database did not take the leave year the page sent: the year
        // changed since the page was read.
        year: "These days couldn't be saved for this leave year. Reload the page.",
      },
    },

    // The admin corrects a mistaken paid-or-unpaid answer (audit F-058; the owner, 8 December 2026).
    corrections: {
      heading: "Away at short notice",
      intro:
        "When someone is away at short notice, whoever approves their leave decides once whether it is paid leave or unpaid leave. If that answer was a mistake, correct it here, at any time. Their days and their month's unpaid days follow, and they are told. If that month's salary was already ticked paid, whoever looks after salaries is told too.",
      choose: "Choose someone under One person's days to see their short-notice absences.",
      none: (name: string) => `No short-notice absence of ${name}'s has been decided.`,
      listLabel: (name: string) => `${name}'s short-notice absences`,
      answer: (paid: boolean) => (paid ? "Paid leave" : "Unpaid leave"),
      decidedBy: (name: string | null) => (name ? `Decided by ${name}` : "Decided"),
      correctedBy: (name: string | null, day: string) => (name ? `Corrected by ${name} on ${day}` : `Corrected on ${day}`),
      countsNow: (types: string) => `Counts now as ${types}.`,
      correct: "Correct",
      correctAria: (name: string, when: string) => `Correct ${name}'s absence on ${when}`,
      makePaid: "Make paid",
      makeUnpaid: "Make unpaid",
      cancel: "Cancel",
      paidSays: (name: string) => `${name}'s absence becomes paid leave, using the paid days they have left. They will see it.`,
      unpaidSays: (name: string) => `${name}'s absence becomes unpaid leave, and the paid days it used are given back. They will see it.`,
      done: (name: string) => `Corrected. ${name} will see it.`,
    },
  };
}
