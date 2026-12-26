/**
 * The words of the Calendar page on the staff side (app/[school]/calendar/;
 * the My calendar plan, pull request 1): its two tabs, My calendar and the
 * School calendar, and everything My calendar says about the person's own
 * days. The School calendar keeps its own words
 * (app/[school]/calendar/copy.ts). Plain strings, so a test can read them.
 */

import { joinNames } from "@/lib/notices/parent-items";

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
    "Shaded days: school closed. Across the top: what lasts all day, such as your leave, a deadline, a promise or a day in the School calendar. In the hours: your lessons and the lessons you take as a substitute, your meetings and classes, your reminders and what Rahat runs for you. The month shows your substitutions and the lessons you are away for, not every lesson. Press any of them to open it.",
  nothing: {
    week: "Nothing of yours this week. Your lessons and substitutions, your leave, your meetings and classes, your reminders, your promises with a date, the tasks Rahat runs for you and your deadlines show here.",
    month: "Nothing of yours this month. Your substitutions, your leave, your meetings and classes, your reminders, your promises with a date, the tasks Rahat runs for you and your deadlines show here; your lessons show in the week.",
  },
  /** A plain Sunday, as the reason the school is closed beside a meeting held on it. */
  sunday: "Sunday",
  /** "+ New" above the calendar, and what it offers. */
  add: {
    button: "New",
    label: "Add to your calendar",
    meeting: "Meeting/class",
    reminder: "Reminder",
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
    /** A child's own PTM: its time when it has one, and whose it is in a family of more than one ("10 am PTM, Aarav Sharma"). */
    ptm: (clock: string | null, what: string, name: string | null) => `${clock ? `${clock} ` : ""}${what}${name ? `, ${name}` : ""}`,
    cancelled: (what: string) => `Cancelled: ${what}`,
    cover: (clock: string, what: string) => `${clock} Substitution: ${what}`,
    away: (clock: string, what: string) => `${clock} Away: ${what}`,
    leave: (what: string) => `On leave: ${what}`,
  },
  /** The first line of an item, before its words. */
  kind: {
    reminder: (clock: string) => `${clock}, reminder`,
    reminderDone: (clock: string) => `${clock}, reminder, done`,
    task: (clock: string) => `${clock}, Rahat runs`,
    promise: "Promise",
    due: "Due",
    urgent: "Urgent, due",
    meeting: (times: string) => times,
    meetingCancelled: (clock: string) => `${clock}, cancelled`,
    lesson: (clock: string, period: string) => `${clock}, ${period}`,
    cover: (clock: string, period: string) => `${clock}, ${period}, substitution`,
    away: (clock: string, period: string) => `${clock}, ${period}, you're away`,
    leave: (half: "first" | "second" | "periods" | null) =>
      half === "first" ? "On leave, first half" : half === "second" ? "On leave, second half" : half === "periods" ? "On leave, some periods" : "On leave",
  },
  /** The card an item opens. */
  card: {
    close: "Close",
    reminderDue: "Showing now.",
    reminderSet: "Rahat reminds you at this time.",
    reminderDone: "Done.",
    every: (rule: string) => `${rule}.`,
    seeReminders: "See reminders",
    promise: "A promise in your diary, with this date. Press Done once you have kept it.",
    task: (every: string) => `A task Rahat runs for you: ${every.charAt(0).toLowerCase()}${every.slice(1)}.`,
    seeTasks: "Scheduled tasks",
    deadline: "A deadline of yours.",
    urgent: "Urgent",
    school: "On the School calendar.",
    marksDue: (day: string) => `Marks due by ${day}.`,
    seeSchool: "School calendar",
    leave: "You're on leave this day. Its kind and dates are on your Leave page.",
    seeLeave: "Open Leave",
    /** A lesson's card: one of the person's own, or one they cover. */
    lesson: {
      period: (period: string, times: string) => `${period}, ${times}.`,
      room: (room: string) => `In ${room}.`,
      yours: "Your lesson, as the timetable has it.",
      cover: (teacher: string, kind: "substitute" | "supervision") =>
        kind === "substitute" ? `You teach this lesson for ${teacher}, who is away.` : `You sit with the class for ${teacher}, who is away.`,
      away: "You're away this period.",
      coveredBy: (name: string, kind: "substitute" | "supervision") =>
        kind === "substitute" ? `${name} teaches it for you.` : `${name} sits with the class for you.`,
      notCovered: "Nobody takes it. Whoever arranges substitutions for this Class can arrange it on their Substitution page, for today and the next 14 days.",
    },
    /** A meeting or class's card. */
    meeting: {
      yours: "You set this up.",
      from: (name: string) => `From ${name}.`,
      place: (place: string) => `In ${place}.`,
      invited: (labels: string) => `Invited: ${labels}.`,
      cancelledDay: "Cancelled for this day.",
      cancelledAll: "Cancelled.",
      over: "This one is over.",
      closed: (why: string, mine: boolean) =>
        mine
          ? `School is closed this day (${why}). It is still held unless you cancel this one.`
          : `School is closed this day (${why}). It is still held unless it is cancelled.`,
      change: "Change",
      cancelDay: "Cancel day",
      cancelAll: "Cancel all",
      cancelOnce: "Cancel it",
      sureDay: (day: string) => `Cancel it on ${day} only? Everyone invited is told; the other days stay.`,
      sureAll: "Cancel every day still to come? Everyone invited is told. This can't be undone.",
      sureOnce: "Cancel it? Everyone invited is told. This can't be undone.",
      yesDay: "Cancel day",
      yesAll: "Cancel all",
      keep: "Keep it",
      cancelling: "Cancelling…",
      failed: "Couldn't cancel it just now. Try again.",
      /** "Can't come" for someone invited (pull request 5), and the organiser's view of the answers. */
      cantCome: "Can't come",
      canCome: "Can come",
      saidCant: (organiser: string) => `You said you can't come this day. ${organiser} can see it.`,
      saving: "Saving…",
      answerFailed: "Couldn't save that just now. Try again.",
      answerCancelled: "That day has been cancelled, so there is nothing to answer.",
      answerOver: "That day's meeting is over.",
      whoCant: (names: readonly string[]) =>
        names.length === 1 ? `${names[0]} can't come this day.` : `${names.length} can't come this day: ${joinNames(names)}.`,
    },
  },
  /** Under the organiser's meeting in the week: "2 can't come". */
  cantCount: (n: number) => `${n} can't come`,
  /** Under a lesson in the week: who covers one of the person's own, and whose one they cover is. */
  coveredBy: (name: string) => `${name} substitutes`,
  coverFor: (teacher: string) => `For ${teacher}`,
} as const;

/** The reminder set by hand from "+ New" (app/actions/reminders.ts). */
export const REMINDER_FORM_WORDS = {
  title: "New reminder",
  words: "Remind me",
  wordsHint: "Such as: Call Aarav's mother.",
  on: "Day",
  at: "Time",
  atHint: "8:00 am unless you change it.",
  often: "How often",
  once: "Once",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
  set: "Set reminder",
  setting: "Setting…",
  cancel: "Cancel",
  errors: {
    words: "Say what to remind you of.",
    wordsLong: "A reminder holds up to 500 characters.",
    on: "Choose the day.",
    at: "Give a time, such as 8:00 am.",
    past: "That time has passed. Choose a time still to come.",
    notStaff: "Only the school's staff keep reminders here.",
    signIn: "Sign in again to continue.",
    tryAgain: "Couldn't set it just now. Try again.",
  },
} as const;

/**
 * The parent's own calendar (the My calendar plan, pull request 4): the
 * family's week or month, with their children's school days, the notices
 * with a deadline still waiting for them, and the meetings and classes a
 * member of staff invited a child of theirs to (app/parent/FamilyMyCalendar.tsx).
 * The grid and the item lines are My calendar's own (MY_CALENDAR_WORDS).
 */
export const FAMILY_CALENDAR_WORDS = {
  /** Whose an item is, in a family of more than one child and always for a meeting: "For Aarav Sharma", "For Aarav Sharma and Riya Sharma". */
  whose: (names: string) => `For ${names}`,
  legend:
    "Shaded days: school closed for every child. Across the top: a school day off, an exam week, a PTM or an event, and a notice's deadline. In the hours: the meetings and classes your children are invited to. Press any of them to open it.",
  nothing: {
    week: "Nothing for your family this week. Your children's meetings and classes and the notices with a deadline show here, beside their school days.",
    month: "Nothing for your family this month. Your children's meetings and classes and the notices with a deadline show here, beside their school days.",
  },
  card: {
    deadline: "A notice from the school that still needs you, due this day.",
    school: "On the School calendar.",
    seeSchool: "School calendar",
    /** A meeting or class's card. */
    meeting: {
      invited: (names: string) => `${names} ${names.includes(" and ") ? "are" : "is"} invited.`,
      cantCome: (name: string) => `${name} can't come`,
      canCome: (name: string) => `${name} can come after all`,
      saidCant: (name: string, organiser: string) => `You said ${name} can't come this day. ${organiser} can see it.`,
      saving: "Saving…",
      failed: "Couldn't save that just now. Try again.",
    },
  },
} as const;

/**
 * The bar ten minutes before a meeting or class, on any open Rahat page, and
 * today's meetings in "Waiting for you" (pull request 5; lib/my-calendar/soon.ts).
 */
export const SOON_WORDS = {
  barLabel: "Starting soon",
  tag: "Starting soon",
  tagOn: "On now",
  startsIn: (title: string, minutes: number) => `${title} starts in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
  started: (title: string, until: string) => `${title} has started, until ${until}`,
  place: (place: string) => `In ${place}`,
  hide: "Hide",
  hideLabel: (title: string) => `Hide ${title} from this bar`,
  /** Under a meeting in "Waiting for you": "Today, 4 pm to 5 pm" or "Today, 4 pm to 5 pm, in Room 12". */
  itemDetail: (times: string, place: string | null) => (place ? `Today, ${times}, in ${place}` : `Today, ${times}`),
  action: "See it on your calendar",
} as const;
