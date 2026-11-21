/**
 * The words of the Leave page (docs/leave.md, "The Leave page"), its item in
 * "Waiting for you" for whoever approves leave, and its news in "For your
 * information". Plain apostrophes, sentence case, no exclamation marks.
 * Colleagues see who is away and when, never the kind of leave or the note
 * (the owner's follow-up A, 17 November 2026), so those words appear only
 * where the person, their approvers, the principal or the admin read them.
 * The words name no one's gender: a member of staff is "they".
 */

import { daysInWords } from "@/lib/leave/words";

export const LEAVE_COPY = {
  title: "Leave",
  intro: "Your days left, applying for leave, and your leave this year.",
  adminIntro:
    "The admin's account takes no leave of its own. The kinds of leave, the order a sick day is taken from and one person's days are set in School set-up.",
  setUpLink: "Open School set-up › Leave",

  days: {
    heading: "Your days",
    yearFrom: (from: string, to: string) => `Leave year ${from} to ${to}`,
    none: "Your school has no kinds of leave yet. The admin adds them in School set-up.",
  },

  apply: {
    heading: "Apply for leave",
    hint: "It goes to whoever approves your leave, and you'll see their answer here and in For your information.",
    type: "Kind of leave",
    chooseType: "Choose a kind of leave",
    from: "From",
    to: "To",
    toHint: "The last day you'll be away.",
    length: "How long",
    wholeDays: "Whole day",
    firstHalf: "First half",
    secondHalf: "Second half",
    halfOneDay: "Half a day is for one day only.",
    note: "Note for whoever approves it (optional)",
    noteHint: "Seen only by them, the principal and the admin. Colleagues see only that you're away and when.",
    submit: "Apply",
    pending: "Applying…",
    done: "Sent. You'll see the answer here.",
    doneApproved: "Approved and recorded.",
    doneSaved: "Saved. See where it stands under Your leave.",
    /**
     * From = today: an emergency (docs/leave.md, "Same-day emergency leave"),
     * sent as "I can't come today" is, with its reason and her words.
     */
    today: "Today is an emergency: you're away at once and whoever arranges cover for your classes sees it now. It comes off your paid leave while you have days left, and is leave without pay after that; whoever approves your leave, if anyone does, reads your reason and decides once whether the paid days stay paid.",
    todayWhole: "Whole days only. For some periods of today, use I can't come today on your home page.",
    todayLongest: "An emergency that starts today lasts at most 31 days. For longer, apply for the rest from tomorrow.",
    todaySubmit: "Send",
    todayPending: "Sending…",
  },

  record: {
    heading: "Record leave for someone",
    hint: "For someone whose leave you approve who doesn't use Rahat, or who told you instead. It is approved at once, from a month back up to a year ahead.",
    person: "Who",
    choosePerson: "Choose a person",
    submit: "Record leave",
    pending: "Recording…",
    done: (name: string) => `Recorded for ${name}.`,
  },

  mine: {
    heading: "Your leave",
    none: "No leave this year yet.",
    withdraw: "Take back",
    withdrawAria: (when: string) => `Take back your application for ${when}`,
    withdrawn: "Taken back.",
    cancel: "Cancel",
    cancelAria: (when: string) => `Cancel your leave for ${when}`,
    cancelled: "Cancelled. Your lessons no longer need cover.",
    back: "I'm back today",
    backAria: (when: string) => `Say you're back today from your leave for ${when}`,
    backDone: "Welcome back. The days from your return no longer count.",
    backDoneLastDay: "Welcome back. Covers of periods still to come today are called off.",
    sickDayHint: "A sick day ends when you say you can come after all, on your home page.",
    reason: (reason: string) => `Reason: ${reason}`,
    days: (n: number) => daysInWords(n),
  },

  decide: {
    heading: "To decide",
    intro: "Leave waiting for your decision. The first to decide settles it, and the others see the answer.",
    none: "Nothing is waiting for your decision.",
    asks: (name: string, type: string) => `${name}: ${type}`,
    days: (n: number) => daysInWords(n),
    daysLeft: (words: string) => `Days left: ${words}`,
    alsoAway: (names: string) => `Also away then: ${names}`,
    nobodyElse: "Nobody else is away then.",
    note: (note: string) => `Note: ${note}`,
    approve: "Approve",
    approveAria: (name: string, when: string) => `Approve ${name}'s leave for ${when}`,
    approved: (name: string) => `Approved. ${name} will see it, and their lessons come up for cover.`,
    decline: "Decline",
    declineAria: (name: string, when: string) => `Decline ${name}'s leave for ${when}`,
    reason: "Reason (they will see it)",
    reasonHint: "Optional, at most 300 characters. To ask for one day instead, message them.",
    confirmDecline: "Decline leave",
    keep: "Keep it waiting",
    declined: (name: string, withReason: boolean) =>
      withReason ? `Declined. ${name} will see your reason.` : `Declined. ${name} will see it.`,
    over: "Its days have passed, so it can't be approved now. If they were away, decline it and then record it below. They will see both.",
  },

  approved: {
    heading: "Approved leave",
    intro:
      "Leave you approve that is running or still to come. End one here when someone's plans change: once their cover is arranged, they can no longer end it themselves.",
    line: (name: string, type: string) => `${name}: ${type}`,
    running: "On leave now",
    toCome: "Still to come",
    cancel: "Cancel leave",
    cancelAria: (name: string, when: string) => `Cancel ${name}'s leave for ${when}`,
    cancelled: (name: string) => `Cancelled. ${name} will see it, and their lessons no longer need cover.`,
    back: "Back today",
    backAria: (name: string, when: string) => `Say ${name} is back today from their leave for ${when}`,
    backDone: (name: string) => `${name} is marked back today. Covers of periods still to come are called off.`,
  },

  plans: {
    heading: "Plans for long leave",
    intro:
      "For leave longer than two weeks, of someone whose leave you approve or whose classes you arrange cover for, Rahat suggests who takes each of their classes and who stands in as Class teacher. It only suggests: nothing changes until someone acts on it.",
    waiting: "Waiting for your decision",
    open: "See the plan",
    openAria: (name: string, when: string) => `See Rahat's plan for ${name}'s leave, ${when}`,
  },

  plan: {
    title: "Plan for a long leave",
    heading: (name: string) => `Plan for ${name}'s leave`,
    waiting: "Waiting for a decision. The plan is for if it is approved.",
    intro:
      "Rahat's suggestion by the school's rules, for the weeks they are away: who takes each of their classes, who stands in as Class teacher, and what is left for a temporary teacher. It only suggests. Nothing changes until someone acts on it, and cover for each day is still confirmed on the Cover page, up to 14 days ahead.",
    rules: (maxADay: number, principal: "never" | "last", order: "knows_the_class" | "fewest_covers") =>
      `Each class goes to someone free in all its periods who already teaches its subject or its Section: ${
        order === "knows_the_class"
          ? "those who teach both first, then its subject, then its Section, and among them whoever has the fewest extra periods from this plan and covers this month"
          : "whoever has the fewest extra periods from this plan and covers this month first, then those who teach both, then its subject, then its Section"
      }. At most ${maxADay} extra ${maxADay === 1 ? "period" : "periods"} a day for anyone, and ${principal === "never" ? "never the principal" : "the principal only when nobody else can"}.`,
    underway: (day: string) => `Their leave has begun, so the plan is for the rest of it, from ${day}, by the timetable then.`,
    pastSession: (session: string, day: string) =>
      `Their leave runs past the end of ${session} on ${day}. This plan is made from ${session}'s timetable; the next session's needs its own look once its timetable is in Rahat.`,
    classes: {
      heading: "Their classes",
      none: "They teach no lessons during their leave.",
      class: "Class",
      periods: "Periods a week",
      who: "Rahat suggests",
      why: "Why",
      knows: {
        subject_and_section: (subject: string, sections: string) => `Already teaches ${subject}, and teaches in ${sections}`,
        subject: (subject: string) => `Already teaches ${subject}`,
        section: (sections: string) => `Already teaches in ${sections}`,
      },
      nobody: "Nobody",
      nobodyWhy: "Nobody who teaches its subject or its Section is free in all its periods: work for a temporary teacher.",
    },
    classTeacher: {
      heading: "Class teacher",
      standIn: (section: string, name: string) => `${section}: ${name} stands in`,
      why: (n: number) => `Teaches it ${n} ${n === 1 ? "period" : "periods"} a week, and is Class teacher of no other Section.`,
      nobody: (section: string) => `${section}: nobody who teaches it is free of a Section of their own.`,
    },
    left: {
      heading: "Left for a temporary teacher",
      periods: (n: number) => `${n} ${n === 1 ? "period" : "periods"} a week`,
      none: "Nothing: every class has someone.",
    },
    nothing: "They teach no lessons during their leave and are Class teacher of no Section, so there is nothing to plan.",
    notYours: {
      heading: "This isn't a plan you see",
      body: "A plan for a long leave is for whoever approves that person's leave, and for whoever arranges cover for their classes once it is approved. The leave may also have been decided, taken back or ended.",
    },
    back: "Back to Leave",
  },

  emergency: {
    heading: "Away at short notice",
    intro:
      "Someone away today for an emergency was away at once, and their day counts as paid leave. Read their reason and decide once whether it stays paid leave or becomes leave without pay. If nobody decides within 14 days of their last day away, it stays paid leave.",
    asks: (name: string) => `${name}: away at short notice`,
    reason: (reason: string) => `Reason: ${reason}`,
    words: (words: string) => `In their words: "${words}"`,
    noWords: "They wrote nothing more.",
    countsNow: (types: string) => `Counts now as ${types}.`,
    decideBy: (day: string) => `Decide by ${day}.`,
    paid: "Paid leave",
    paidAria: (name: string, when: string) => `Keep ${name}'s absence on ${when} as paid leave`,
    unpaid: "Leave without pay",
    unpaidAria: (name: string, when: string) => `Make ${name}'s absence on ${when} leave without pay`,
    confirmUnpaid: "Make it leave without pay",
    unpaidSays: "They will see it, and it can't be changed afterwards.",
    keep: "Keep it waiting",
    donePaid: (name: string) => `Kept as paid leave. ${name} will see it.`,
    doneUnpaid: (name: string) => `Now leave without pay. ${name} will see it.`,
  },

  errors: {
    signIn: "Sign in again to do that.",
    notStaff: "Leave is for the school's staff. Ask the school's admin if you should be on the staff list.",
    notYoursDecide: "You don't approve this person's leave today. Reload the page to see what waits for you.",
    notYoursEnd: "Only the person or whoever approves their leave can change it.",
    notYoursRecord: "You don't approve this person's leave, so you can't record it.",
    pickType: "Choose a kind of leave.",
    pickPerson: "Choose who the leave is for.",
    pickDays: "Choose the first and last days.",
    whenApply: "Leave starts within a year from today, and lasts at most a year.",
    whenRecord: "Recorded leave starts within a month back or a year ahead, and lasts at most a year.",
    whenDecide: "That leave is over, so it can't be approved now. If they were away, decline it and then record it.",
    over: "That leave is over. Reload the page.",
    half: "Half a day is the first or the second half of one day.",
    note: "A note is at most 300 characters.",
    reason: "A reason is at most 300 characters.",
    type: "That kind of leave is no longer offered. Reload the page and choose another.",
    afterLeaving: "That person has left the school by then.",
    overlapMine: "You're already on leave, or waiting for leave, on some of those days.",
    overlapTheirs: "This person is already on leave, or waiting for leave, on some of those days.",
    alreadyAway: "This person is already marked away on some of those days. Once they're back, try again.",
    alreadyAwayMine: "You're already marked away on some of those days. Once you're back, try again.",
    decided: "It has already been decided or taken back. Reload the page.",
    notApproved: "Only approved leave is cancelled. Reload the page.",
    started: "It has started, so it can't be cancelled. Reload the page and use the back-today button instead.",
    notStarted: "It hasn't started yet. Cancel it instead.",
    sickDay: "A sick day ends when you say you can come after all, on your home page.",
    hasCover: "Cover is already arranged for it. Ask whoever approves your leave to end it, on their Leave page.",
    stale: "This page is out of date. Reload it and try again.",
    atThatMoment: "Someone else was saving at the same moment. Press again.",
    todayIsEmergency: "Today is an emergency, sent with its reason. Choose today on the Leave page or use I can't come today.",
    emergencyNotYours: "You don't approve this person's leave today. Reload the page to see what waits for you.",
    emergencyDecided: "It has already been decided, and a decision isn't changed. Reload the page.",
    emergencyWhen: "The 14 days to decide have passed, so it stays paid leave.",
    emergencyNothing: "None of it counts as paid leave now, so there is nothing to decide. Reload the page.",
    tryAgain: "Couldn't save. Try again.",
  },

  waiting: {
    what: (name: string) => `${name} asks for leave`,
    detail: (type: string, when: string) => `${type}, ${when}`,
    action: "Decide",
    /** An emergency of today: paid leave or leave without pay. */
    emergencyWhat: (name: string) => `${name} was away at short notice`,
    emergencyDetail: (reason: string, when: string) => `${reason}, ${when}: paid or without pay?`,
  },

  info: {
    approved: (when: string) => `Your leave is approved: ${when}`,
    declined: (when: string) => `Your leave was declined: ${when}`,
    recorded: (when: string) => `Leave recorded for you: ${when}`,
    cancelledForYou: (when: string) => `Your leave was cancelled: ${when}`,
    backForYou: (day: string) => `Your leave now ends early: you are back on ${day}`,
    byWhom: (type: string, name: string | null) => (name ? `${type} · ${name}` : type),
    declinedWhy: (type: string, name: string | null, reason: string | null) =>
      [type, name, reason ? `"${reason}"` : null].filter((x): x is string => Boolean(x)).join(" · "),
    sickDay: (name: string, when: string) => `${name} is away at short notice: ${when}`,
    sickDayDetail: (type: string) => `Counts as ${type}`,
    emergencyPaid: (when: string) => `Your absence stays paid leave: ${when}`,
    emergencyUnpaid: (when: string) => `Your absence is now leave without pay: ${when}`,
    cancelled: (name: string, when: string) => `${name} cancelled their leave: ${when}`,
    backEarly: (name: string, day: string) => `${name} is back from leave on ${day}`,
    action: "Open Leave",
  },
} as const;

export type LeaveCopy = typeof LEAVE_COPY;
