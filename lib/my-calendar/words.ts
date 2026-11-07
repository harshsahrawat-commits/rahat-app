/**
 * The words of the Calendar page on the staff side (app/[school]/calendar/;
 * the My calendar plan, pull request 1): its two tabs, My calendar and the
 * School calendar, and everything My calendar says about the person's own
 * days. The School calendar keeps its own words
 * (app/[school]/calendar/copy.ts). Plain strings, so a test can read them.
 */

export const CALENDAR_WORDS = {
  /** The page's heading, and its row in the side menu. */
  title: "Calendar",
  tabs: {
    label: "Which calendar",
    mine: "My calendar",
    school: "School calendar",
  },
  /** The browser tab's title on each tab. */
  tabTitle: {
    mine: "My calendar — Rahat",
    school: "School calendar — Rahat",
  },
} as const;

export const MY_CALENDAR_WORDS = {
  today: "Today",
  previous: { week: "Previous week", month: "Previous month" },
  next: { week: "Next week", month: "Next month" },
  view: { label: "Show", week: "Week", month: "Month" },
  /** Above the week's hours: what lasts all day. */
  allDay: "All day",
  todayMark: "today",
  /** A closed day, beside its reason: "Second Saturday". */
  closed: "School closed",
  more: (n: number) => `${n} more`,
  moreLabel: (n: number, day: string) => `${n} more on ${day}: open that week`,
  legend:
    "Shaded days: school closed. Across the top: what lasts all day, such as a deadline, a promise or a day in the School calendar. In the hours: your reminders and what Rahat runs for you. Press any of them to open it.",
  nothing: {
    week: "Nothing of yours this week. Your reminders, your promises with a date, the tasks Rahat runs for you and your deadlines show here.",
    month: "Nothing of yours this month. Your reminders, your promises with a date, the tasks Rahat runs for you and your deadlines show here.",
  },
  /** The School calendar's word for a day of the whole school. */
  wholeSchool: "Whole school",
  /** An item in one line, in a day of the month. */
  short: {
    timed: (clock: string, what: string) => `${clock} ${what}`,
    promise: (what: string) => `Promise: ${what}`,
    due: (what: string) => `Due: ${what}`,
    urgent: (what: string) => `Urgent: ${what}`,
    closed: (what: string) => `${what}, closed`,
  },
  /** The first line of an item, before its words. */
  kind: {
    reminder: (clock: string) => `${clock}, reminder`,
    reminderDone: (clock: string) => `${clock}, reminder, done`,
    task: (clock: string) => `${clock}, Rahat runs`,
    promise: "Promise",
    due: "Due",
    urgent: "Urgent, due",
  },
  /** The card an item opens. */
  card: {
    close: "Close",
    reminderDue: "Showing now.",
    reminderSet: "Rahat reminds you at this time.",
    reminderDone: "Done.",
    seeReminders: "See your reminders",
    promise: "A promise in your diary, with this date. Press Done once you have kept it.",
    task: (every: string) => `A task Rahat runs for you: ${every.charAt(0).toLowerCase()}${every.slice(1)}.`,
    seeTasks: "See your scheduled tasks",
    deadline: "A deadline of yours.",
    urgent: "Urgent",
    school: "On the School calendar.",
    marksDue: (day: string) => `Marks due by ${day}.`,
    seeSchool: "Open the School calendar",
  },
} as const;
