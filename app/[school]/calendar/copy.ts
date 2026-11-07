/**
 * The words of the staff School calendar, the Calendar page's second tab
 * (app/[school]/calendar/SchoolCalendar.tsx; the school calendar flow, step
 * 5). The page's own words and My calendar's are lib/my-calendar/words.ts. The calendar's own words (the kinds of day,
 * the week, the counts) are School set-up's, in
 * app/[school]/admin/calendar/copy.ts, so both pages say them alike.
 */

export const SCHOOL_CALENDAR_COPY = {
  title: "School calendar",
  intro:
    "The whole school's year: holidays and breaks, working days, exam weeks, PTMs and events. Registers, reminders and marks deadlines follow it.",
  whoChanges: "Only the school's admin changes it, in School set-up.",
  change: "Change it in School set-up",
  noSession: "Your school has no academic session yet, so there is no calendar to show.",
  notStarted: (session: string) =>
    `The calendar for ${session} isn't set up yet. Until it is, every day but Sunday counts as a school day.`,
  comingUp: {
    heading: "Coming up",
    hint: "The next 30 days.",
    none: "Nothing in the next 30 days.",
  },
  months: "Month by month",
} as const;
