/**
 * The words of School set-up's Calendar page (the school calendar flow,
 * step 1; migration 20261030140000). The actions in
 * app/actions/setup-calendar.ts return these too, so a refusal reads the same
 * wherever it is shown. Class and Section come from the school's own words.
 */

import type { DayKind, Saturdays } from "@/lib/calendar/days";
import type { Terms } from "@/lib/terms";

export function calendarCopy(t: Terms) {
  return {
    title: "Calendar",
    intro:
      "Your school's year, day by day: which Saturdays you open, your holidays and breaks, extra working days, exam weeks, PTMs and events. Your staff and parents will see it, and only you can change it.",
    /** Until Rahat counts school days from the calendar (its fourth pull request). */
    notUsedYet: "For now, registers and reminders still treat every day but Sunday as a school day. They will follow this calendar soon.",
    sessionLabel: "Session",
    currentMark: "(current)",
    noSession: {
      body: "Add your academic session first. The calendar belongs to a session.",
      link: "Open Session and terms",
    },
    start: {
      heading: (session: string) => `Start the calendar for ${session}.`,
      body: "Monday to Friday are school days and Sunday is a holiday. Choose which Saturdays your school opens; you then add the days that break the pattern.",
      submit: "Start the calendar",
      started: (session: string) => `The calendar for ${session} is started.`,
    },
    saturdays: {
      legend: "Saturdays",
      options: {
        all: { label: "Every Saturday", short: "every Saturday" },
        none: { label: "No Saturdays", short: "no Saturdays" },
        second_fourth_off: { label: "Second and fourth Saturdays off", short: "second and fourth Saturdays off" },
        first_third_off: { label: "First and third Saturdays off", short: "first and third Saturdays off" },
      } satisfies Record<Saturdays, { label: string; short: string }>,
      /** Shown with the two patterns that take some Saturdays off. */
      fifth: "A fifth Saturday in a month is a school day.",
    },
    week: {
      heading: "The week",
      line: "Monday to Friday are school days, Sunday is not.",
      school: (saturdays: string) => `Saturdays: ${saturdays}.`,
      change: "Change",
      changeHeading: "Change the school's Saturdays",
      saved: "Saturdays saved.",
      own: {
        heading: `${t.Classes} with their own Saturdays`,
        none: `Every ${t.Class} follows the school's Saturdays.`,
        item: (classes: string, saturdays: string) => `${classes}: ${saturdays}`,
        add: `Give a ${t.Class} its own Saturdays`,
        classLabel: t.Class,
        choose: `Choose a ${t.Class}`,
        submit: "Save",
        saved: (name: string) => `${name} has its own Saturdays.`,
        remove: "Use the school's",
        removeAria: (name: string) => `Use the school's Saturdays for ${name}`,
        removeQuestion: (name: string) => `${name} will follow the school's Saturdays again.`,
        removeConfirm: "Use the school's Saturdays",
        removing: "Saving…",
        removed: (name: string) => `${name} follows the school's Saturdays.`,
        noClasses: `Add your ${t.Classes} in ${t.Classes} and ${t.Sections} to give one its own Saturdays.`,
      },
    },
    kinds: {
      closed: { label: "Holiday or break", description: "The school is closed.", placeholder: "Diwali break" },
      open: { label: "Working day", description: "The school opens on a day it is usually closed.", placeholder: "Working Saturday" },
      exam: { label: "Exam week", description: "The school stays open.", placeholder: "Half-Yearly examinations" },
      ptm: { label: "PTM", description: "A parent-teacher meeting.", placeholder: "PTM" },
      event: { label: "Event", description: "Sports Day, Annual Day and the like.", placeholder: "Annual Sports Day" },
    } satisfies Record<DayKind, { label: string; description: string; placeholder: string }>,
    days: {
      heading: "Holidays, exam weeks and other days",
      add: "Add a day",
      addHeading: "Add a day to the calendar",
      empty: "Nothing added yet.",
      monthCount: (n: number) => (n === 1 ? "1 school day" : `${n} school days`),
      nothingThisMonth: "Nothing added.",
      wholeSchool: "Whole school",
      /** The date in words: "Marks due by 10 October 2026". */
      marksDue: (on: string) => `Marks due by ${on}`,
      change: "Change",
      changeAria: (name: string) => `Change ${name}`,
      changeHeading: (name: string) => `Change ${name}`,
      remove: "Remove",
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (name: string) => `This takes ${name} off the calendar. Rahat keeps a record that it was there.`,
      removeConfirm: "Remove",
      removing: "Removing…",
      removed: (name: string) => `${name} removed.`,
    },
    form: {
      kind: "What kind of day",
      name: "Name",
      nameHint: "As your school writes it.",
      startsOn: "First day",
      endsOn: "Last day",
      endsOnHint: "The same as the first day for a single day.",
      who: "Who it is for",
      whole: "The whole school",
      some: `Some ${t.Classes}`,
      classes: `Which ${t.Classes}`,
      marksDue: "Marks due by",
      marksDueHint: "Optional. Every test held in this week starts with this date. The examination in-charge or the principal can also set it.",
      add: "Add to the calendar",
      save: "Save the change",
      saving: "Saving…",
      added: (name: string) => `${name} added.`,
      saved: (name: string) => `${name} saved.`,
    },
    counts: {
      heading: (session: string) => `School days in ${session}`,
      item: (classes: string, n: number) => `${classes}: ${n === 1 ? "1 school day" : `${n} school days`}`,
      school: "The whole school",
      note: "Counted from the session's dates, the week and the days above. Check them against the number of school days your board and state ask for.",
    },
    errors: {
      saturdays: "Choose which Saturdays your school opens.",
      notStarted: "Choose the school's Saturdays first.",
      classGone: `That ${t.Class} no longer exists.`,
      weekGone: "That has already changed. Reload the page.",
      weekSchool: "The school's own Saturdays can be changed, not removed.",
      kind: "Choose what kind of day this is.",
      nameRequired: "Give it a name, such as Diwali break.",
      nameTooLong: "Keep the name to 80 characters.",
      datesRequired: "Give the first and the last day.",
      notADate: "That is not a real date.",
      endsBeforeStarts: "The last day can't be before the first.",
      outsideSession: (session: string, range: string) => `The dates must fall inside ${session}: ${range}.`,
      outsideSessionUnknown: "The dates must fall inside the session.",
      classes: `Choose the whole school, or at least one ${t.Class}.`,
      marksDue: "Marks must be due on or after the exam week's last day, and within 90 days of it.",
      marksDueNotADate: "The date marks are due is not a real date.",
      dayGone: "That day has already been changed or removed. Reload the page.",
      sessionGone: "That session no longer exists.",
    },
  };
}

export type CalendarCopy = ReturnType<typeof calendarCopy>;
