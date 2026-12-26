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
  setUpLink: "Leave set-up",

  days: {
    heading: "Your days",
    yearFrom: (from: string, to: string) => `Leave year ${from} to ${to}`,
    none: "Your school has no kinds of leave yet. The admin adds them in School set-up.",
  },

  apply: {
    heading: "Apply for leave",
    hint: "It goes to whoever approves your leave, and you'll see their answer here and in For your information.",
    type: "Leave kind",
    chooseType: "Choose kind",
    from: "From",
    to: "To",
    toHint: "The last day you'll be away.",
    length: "How long",
    wholeDays: "Whole day",
    firstHalf: "First half",
    secondHalf: "Second half",
    halfOneDay: "Half a day is for one day only.",
    note: "Approver note (optional)",
    noteHint: "Seen only by them, the principal and the admin. Colleagues see only that you're away and when.",
    submit: "Apply",
    pending: "Applying…",
    done: "Sent. You'll see the answer here.",
    doneApproved: "Approved and recorded.",
    doneSaved: "Saved. See where it stands under Your leave.",
    /** A training or workshop she chose herself (F-178): her approver decides whether it is paid. */
    training: "Training",
    trainingHint: "Tick this for a training or workshop you chose yourself: whoever approves your leave decides whether it is paid leave or unpaid leave. Training the school sends you to is Duty leave.",
    trainingTypes: "Choose a kind of leave that uses your paid days.",
    /**
     * From = today: an emergency (docs/leave.md, "Same-day emergency leave"),
     * sent as "Can't come" is, with its reason and her words.
     */
    today: "Today is an emergency: you're away at once and whoever arranges substitutions for your classes sees it now. It comes off the kinds of leave your school takes sick days from, while one of them has a day left, and is leave without pay after that; whoever approves your leave, if anyone does, reads your reason and decides once whether the paid days stay paid.",
    todayWhole: "Whole days only. If you teach, \"Can't come\" on your home page also takes some periods of today.",
    todayLongest: "An emergency that starts today lasts at most 31 days.",
    /** Shown only when her days at the school go on past those 31 (#1128). */
    todayRest: "For longer, apply for the rest from tomorrow.",
    todaySubmit: "Send",
    todayPending: "Sending…",
  },

  record: {
    heading: "Someone else",
    hint: "For someone whose leave you approve who doesn't use Rahat, or who told you instead. It is approved at once, from a month back up to a year ahead.",
    person: "Who",
    choosePerson: "Choose person",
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
    cancelled: "Cancelled. Your lessons no longer need a substitute.",
    back: "Back today",
    backAria: (when: string) => `Say you're back today from your leave for ${when}`,
    backDone: "Welcome back. The days from your return no longer count.",
    backDoneLastDay: "Welcome back. Substitutions for periods still to come today are called off.",
    sickDayHint: "An absence at short notice ends when you press Cancel absence on your home page.",
    /** A training she chose (F-178): approved as paid leave it keeps its kind, as unpaid leave it is Leave without pay. */
    training: "A training you chose.",
    trainingWaiting: "A training you chose: whoever approves your leave decides whether it is paid leave or unpaid leave.",
    /** "Shorten leave": she reports back ahead of time (./LastDayForm.tsx). */
    lastDay: {
      open: "Shorten leave",
      openAria: (when: string) => `Change the last day of your leave for ${when}`,
      label: "New last day of leave",
      hint: (from: string, to: string) =>
        from === to ? `Only ${from} can be chosen. Your leave ends on that day.` : `From ${from} to ${to}. Your leave ends on the day you choose.`,
      save: "Save new last day",
      keep: "Keep it as it is",
      done: (day: string) =>
        `Saved. Your last day of leave is ${day}. Whoever approves your leave, whoever arranges substitutions and the colleagues holding your classes are told.`,
    },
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
    /** A training she chose (F-178): Paid leave approves it as applied, Unpaid leave as Leave without pay. */
    training: (type: string) => `A training they chose. Paid leave takes it from their ${type}; unpaid leave uses none of their paid days.`,
    paid: "Paid leave",
    paidAria: (name: string, when: string) => `Approve ${name}'s training for ${when} as paid leave`,
    unpaid: "Unpaid leave",
    unpaidAria: (name: string, when: string) => `Approve ${name}'s training for ${when} as unpaid leave`,
    approvedPaid: (name: string) => `Approved as paid leave. ${name} will see it, and their lessons come up for substitution.`,
    approvedUnpaid: (name: string) => `Approved as unpaid leave. ${name} will see it, and their lessons come up for substitution.`,
    approve: "Approve",
    approveAria: (name: string, when: string) => `Approve ${name}'s leave for ${when}`,
    approved: (name: string) => `Approved. ${name} will see it, and their lessons come up for substitution.`,
    decline: "Decline",
    declineAria: (name: string, when: string) => `Decline ${name}'s leave for ${when}`,
    reason: "Reason (they will see it)",
    reasonHint: "Optional, at most 300 characters. To ask for one day instead, message them.",
    confirmDecline: "Decline leave",
    keep: "Keep waiting",
    declined: (name: string, withReason: boolean) =>
      withReason ? `Declined. ${name} will see your reason.` : `Declined. ${name} will see it.`,
    over: "Its days have passed, so it can't be approved now. If they were away, decline it and then record it below. They will see both.",
  },

  approved: {
    heading: "Approved leave",
    intro:
      "Leave you approve that is running or still to come. End one here when someone tells you their plans changed.",
    line: (name: string, type: string) => `${name}: ${type}`,
    running: "On leave now",
    toCome: "Still to come",
    lastDayNow: (day: string) => `last day now ${day}`,
    cancel: "Cancel leave",
    cancelAria: (name: string, when: string) => `Cancel ${name}'s leave for ${when}`,
    cancelled: (name: string) => `Cancelled. ${name} will see it, and their lessons no longer need a substitute.`,
    back: "Back today",
    backAria: (name: string, when: string) => `Say ${name} is back today from their leave for ${when}`,
    backDone: (name: string) => `${name} is marked back today. Substitutions for periods still to come are called off.`,
    /** "Shorten leave" for someone whose leave the person approves (./LastDayForm.tsx). */
    lastDay: {
      open: "Shorten leave",
      openAria: (name: string, when: string) => `Change the last day of ${name}'s leave for ${when}`,
      label: "New last day of leave",
      hint: (from: string, to: string) =>
        from === to ? `Only ${from} can be chosen. Their leave ends on that day.` : `From ${from} to ${to}. Their leave ends on the day you choose.`,
      save: "Save new last day",
      keep: "Keep it as it is",
      done: (name: string, day: string) =>
        `Saved. ${name}'s last day of leave is ${day}. They, whoever arranges substitutions and the colleagues holding their classes are told.`,
    },
  },

  plans: {
    heading: "Plans for long leave",
    intro:
      "For a long leave (15 days or more, unless the school set another length), of someone whose leave you approve or whose classes you arrange substitutions for, Rahat suggests who takes each of their classes and who stands in as Class teacher. It only suggests: nothing changes until someone acts on it.",
    waiting: "Waiting for your decision",
    open: "See plan",
    openAria: (name: string, when: string) => `See Rahat's plan for ${name}'s leave, ${when}`,
  },

  plan: {
    title: "Plan for a long leave",
    heading: (name: string) => `Plan for ${name}'s leave`,
    waiting: "Waiting for a decision. The plan is for if it is approved.",
    intro:
      "Rahat's suggestion by the school's rules, for the weeks they are away: who takes each of their classes, who stands in as Class teacher, and which periods nobody is free for. It only suggests. Nothing changes until someone acts on it, and substitution for each day is still confirmed on the Substitution page, up to 14 days ahead.",
    rules: (maxADay: number, principal: "never" | "last", order: "knows_the_class" | "fewest_covers") =>
      `Each class goes to someone free in all its periods who already teaches its subject or its Section: ${
        order === "knows_the_class"
          ? "those who teach both first, then its subject, then its Section, and among them whoever has the fewest extra periods from this plan and substitutions this month"
          : "whoever has the fewest extra periods from this plan and substitutions this month first, then those who teach both, then its subject, then its Section"
      }. At most ${maxADay} extra ${maxADay === 1 ? "period" : "periods"} a day for anyone, and ${principal === "never" ? "never the principal" : "the principal only when nobody else can"}.`,
    underway: (day: string) => `Their leave has begun, so the plan is for the rest of it, from ${day}, by the timetable then.`,
    pastSession: (session: string, day: string) =>
      `Their leave runs past the end of ${session} on ${day}. This plan is made from ${session}'s timetable; the next session's needs its own look once its timetable is in Rahat.`,
    /** Rahat's own plan, written by its model (./rahat-plan-read.ts). */
    rahat: {
      heading: "Rahat's plan",
      intro:
        "Rahat's suggestion for the weeks they are away, from their classes, their other responsibilities, and the exams, tests and events coming up. It only suggests. Nothing changes until someone acts on it, and substitution for each day is still confirmed on the Substitution page, up to 14 days ahead.",
      written: (day: string) => `Written on ${day}.`,
      writing: "Rahat is writing its plan. It usually takes less than a minute. Until then, this is the plan by the school's rules.",
      /** While the plan shown is Rahat's own, written earlier. */
      writingAgain: "Rahat is writing a new plan. It usually takes less than a minute. This one stays until it is ready.",
      failed: "Rahat couldn't write its plan just now, so this is the plan by the school's rules.",
      byRules: "Until it is written again, this is the plan by the school's rules.",
      noMoreToday: "Rahat has written this plan as often as it may today. It can write it again tomorrow.",
      /** Worked out by the code beside Rahat's summary, which may say that nobody is free. */
      partlyFree: (classes: string) => `For ${classes}, nobody is free for every period, but colleagues are free for some. The school decides who takes them.`,
      again: "Write again",
      changed: (what: string) => `Rahat's plan can't be used any more: ${what} changed after it was written.`,
      since: (what: string) => `Since this plan was written, ${what} changed. Who takes each class still holds.`,
      what: {
        handed: "what was handed over",
        dates: "the dates of the leave",
        timetable: "the timetable",
        booked: "the substitutions arranged",
        leave: "a colleague's leave",
        rules: "the school's substitution rules",
        duties: "their other responsibilities",
        events: "the exams, tests or events",
      },
      papers: {
        heading: "Exams and tests",
        note: "Only a suggestion: it gives nobody access to marks or papers.",
        line: (label: string, who: string | null) => (who ? `${label}: ${who} sets and marks` : `${label}: nobody to set and mark`),
        hasTheClass: "Has the class during the leave.",
        marksDue: (day: string) => `marks due ${day}`,
      },
      events: { heading: "Meetings and events", nobody: "Nothing to hand over" },
      duties: {
        heading: "Other responsibilities",
        note: "Only a suggestion: applying the plan moves none of these. The admin gives them in School set-up.",
        nobody: "Nobody needed",
      },
    },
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
      partlyFreeWhy: (n: number) => `Nobody is free for all ${n} periods, but colleagues are free for some of them. The school decides who takes them.`,
      nobodyWhy: "Nobody who teaches its subject or its Section is free in all its periods. The school decides who takes it.",
    },
    classTeacher: {
      heading: "Class teacher",
      standIn: (section: string, name: string) => `${section}: ${name} stands in`,
      why: (n: number) => `Teaches it ${n} ${n === 1 ? "period" : "periods"} a week, and is Class teacher of no other Section.`,
      nobody: (section: string) => `${section}: nobody who teaches it is free of a Section of their own.`,
      /** By Rahat's own plan, whose reason follows. */
      nobodyStands: (section: string) => `${section}: nobody stands in`,
    },
    left: {
      heading: "Nobody free",
      periods: (n: number) => `${n} ${n === 1 ? "period" : "periods"} a week. The school decides who takes ${n === 1 ? "it" : "them"}.`,
      partly: "Colleagues are free for some of these periods, but nobody for all the periods of a class.",
      none: "Every class has someone.",
    },
    nothing: "They teach no lessons during their leave and are Class teacher of no Section, so there is nothing to plan.",
    notYours: {
      heading: "This isn't a plan you see",
      body: "A plan for a long leave is for whoever approves that person's leave, and for whoever arranges substitutions for their classes once it is approved. The leave may also have been decided, taken back or ended.",
    },
    back: "Leave",
    /** Apply, for whoever arranges cover for their classes (app/actions/leave-plan.ts; migration 20261121160000). */
    apply: {
      heading: "Apply the plan",
      intro: (from: string, to: string, back: string) =>
        `Applying hands these over from ${from} to ${to}. Each colleague's timetable shows the class, and they reach its children as its teacher does; each is told. On ${back} it all goes back to them by itself.`,
      /** Her last day at the school falls within her leave (apply_long_leave_plan(), staff.left_on): nothing goes back to her. */
      introLeaving: (from: string, to: string, last: string, after: string) =>
        `Applying hands these over from ${from} to ${to}. Each colleague's timetable shows the class, and they reach its children as its teacher does; each is told. Their last day at the school is ${last}, so nothing goes back to them: from ${after} their classes need a new teacher, and a Class teacher post handed over ends when their own post does. The admin sets both in School set-up.`,
      group: (label: string, name: string) => `${label}: ${name}`,
      post: (section: string, name: string) => `Class teacher of ${section}: ${name}`,
      covers: "Substitutions already confirmed for these classes on those days are called off, and whoever was substituting is told.",
      othersLeft: "Some of their classes are in Sections you don't arrange substitutions for. Whoever arranges substitutions there applies those.",
      nothing: "Nothing here is yours to apply: Rahat found nobody for the classes left, or they are in Sections you don't arrange substitutions for.",
      button: "Apply plan",
      confirm: "Hand over",
      cancel: "Not now",
      working: "Applying…",
      done: (n: number) => (n === 1 ? "Applied. The colleague is told." : `Applied: ${n} handed over. Each colleague is told.`),
    },
    applied: {
      heading: "Applied",
      group: (label: string, name: string) => `${label}: ${name}`,
      post: (section: string, name: string) => `Class teacher of ${section}: ${name} stands in`,
      when: (from: string, to: string, by: string, on: string) => `${from} to ${to} · applied by ${by} on ${on}`,
      allDone: "Everything in the plan is applied.",
    },
  },

  /** "For your information" about Apply (./plan-news.ts). */
  planNews: {
    youTake: (day: string, label: string, name: string) => `From ${day} you take ${label} while ${name} is on leave`,
    youStandIn: (day: string, section: string, name: string) => `From ${day} you are Class teacher of ${section} while ${name} is on leave`,
    detail: (to: string, by: string) => `Until ${to} · applied by ${by}`,
    seeCalendar: "See your calendar",
    openClass: "Open your Class",
    yours: "Your classes are with colleagues while you are on leave",
    yoursGroup: (label: string, name: string) => `${label}: ${name}`,
    yoursPost: (section: string, name: string) => `Class teacher of ${section}: ${name}`,
    yoursBy: (by: string) => `applied by ${by}`,
    /** Her leave ended early, so what was handed over is hers again (leave_plan_end(), migration 20261122010000). */
    backGroup: (day: string, label: string, name: string) => `From ${day} ${name} takes ${label} again`,
    backPost: (day: string, section: string, name: string) => `From ${day} ${name} is Class teacher of ${section} again`,
    /** Given back before the colleague's first day with it. */
    neverGroup: (label: string, name: string) => `You won't take ${label} after all: ${name} keeps it`,
    neverPost: (section: string, name: string) => `You won't stand in as Class teacher of ${section} after all: ${name} stays`,
    backDetail: (name: string) => `${name}'s leave ends earlier than planned.`,
    yoursBack: "Your classes come back to you",
    yoursStay: "Your classes stay with you",
    yoursBackGroup: (label: string, day: string) => `${label} from ${day}`,
    yoursBackPost: (section: string, day: string) => `Class teacher of ${section} from ${day}`,
    yoursKeptGroup: (label: string) => `${label} stays with you`,
    yoursKeptPost: (section: string) => `You stay Class teacher of ${section}`,
  },

  emergency: {
    heading: "Away at short notice",
    intro:
      "Someone away today for an emergency was away at once, and their day counts as paid leave. Read their reason and decide once whether it stays paid leave or becomes leave without pay. If nobody decides within 14 days of their last day away, it stays paid leave.",
    asks: (name: string) => `${name}: away at short notice`,
    reason: (reason: string) => `Reason: ${reason}`,
    words: (words: string) => `In their words: "${words}"`,
    noWords: "They wrote nothing more.",
    /** A day reported more than once: each report on the card, in the order sent. */
    severalReports: (n: number, oneDay: boolean) => `They sent ${n} reports ${oneDay ? "that day" : "on those days"}, which count together.`,
    reportOf: (part: string, reason: string) => `${part}: ${reason}.`,
    wholeDay: "The whole day",
    somePeriods: "Some periods",
    periodsOn: (periods: string, day: string) => `${periods} on ${day}`,
    untilBack: (days: string) => `${days}, until they came back`,
    countsNow: (types: string) => `Counts now as ${types}.`,
    decideBy: (day: string) => `Decide by ${day}.`,
    paid: "Paid leave",
    paidAria: (name: string, when: string) => `Keep ${name}'s absence on ${when} as paid leave`,
    unpaid: "Unpaid leave",
    unpaidAria: (name: string, when: string) => `Make ${name}'s absence on ${when} unpaid leave`,
    confirmUnpaid: "Make unpaid",
    unpaidSays: "They will see it. Only the admin can correct it afterwards.",
    keep: "Keep waiting",
    donePaid: (name: string) => `Kept as paid leave. ${name} will see it.`,
    doneUnpaid: (name: string) => `Now leave without pay. ${name} will see it.`,
  },

  errors: {
    planNotYours: "You don't arrange substitutions for this person's classes, so you can't apply their plan. Reload the page.",
    planChanged: "The plan changed since you opened it. Reload the page to see it as it is now, then apply it.",
    planNothing: "There is nothing here for you to apply.",
    planNotSeen: "This isn't a plan you see any more. Reload the page.",
    planWriting: "Rahat is writing this plan already, or has written it as often as it may today. Reload the page in a minute.",
    planNotWritten: "Rahat couldn't write it just now. The plan below is as it was.",
    planNotLong: "This leave is shorter than the school's long leave, so it has no plan.",
    planOver: "Their leave ends today, so there is nothing left to hand over.",
    planApplied: "Some of this is already applied. Reload the page to see it.",
    planTimetable: "Their timetable or Class teacher post changed since the plan was made. Reload the page for a new plan.",
    planPostStarts: "Their Class teacher post begins on the plan's first day, so the admin hands it over in School set-up.",
    planColleague: "One of the colleagues is no longer on the staff through the whole leave. Reload the page for a new plan.",
    planBusy: "One of the colleagues already teaches or substitutes in another class in one of those periods on some day. Call that substitution off on the Substitution page, or reload the page for a new plan.",
    planRoom: "A room or a Section is taken in one of those periods on some day. Reload the page, and ask the admin if the timetable needs a change.",
    planCoverAfter: "A substitution is arranged for one of their lessons after their leave. Call it off on the Substitution page first, then apply the plan.",
    planClassTeacher: "Someone else is already Class teacher of that Section on some of those days. Reload the page for a new plan.",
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
    training: "A training you chose is applied for with a kind of leave that uses your paid days, such as Casual leave, and only when someone approves your leave; if nobody does, apply with the kind you choose. Training the school sends you to is Duty leave.",
    trainingDecide: "Only a training they chose can be approved as unpaid leave. Reload the page.",
    notApproved: "Only approved leave is cancelled. Reload the page.",
    started: "It has started, so it can't be cancelled. Reload the page and use the back-today button instead.",
    notStarted: "It hasn't started yet. Cancel it instead.",
    sickDay: "An absence at short notice ends when you press Cancel absence on your home page.",
    /** leave_has_cover: raised until 8 December 2026 (audit F-177); she now ends her own leave at any time. */
    hasCover: "A substitution is already arranged for it. Ask whoever approves your leave to end it, on their Leave page.",
    lastDay: "Choose a day before the leave's last day. For a longer leave, apply again for the extra days.",
    lastDayPast: "Choose today or a later day, on or after the leave's first day. If they are back already, use the back-today button.",
    lastDayNotApproved: "Only approved leave has its last day changed. Reload the page.",
    lastDayWhich: "Choose the new last day.",
    stale: "This page is out of date. Reload it and try again.",
    atThatMoment: "Someone else was saving at the same moment. Press again.",
    todayIsEmergency: "Today is an emergency, sent with its reason. Choose today on the Leave page or use \"Can't come\".",
    emergencyNotYours: "You don't approve this person's leave today. Reload the page to see what waits for you.",
    emergencyDecided: "It has already been decided. Only the admin can correct it now. Reload the page.",
    emergencyNotAdmin: "Only the admin corrects a decision. Reload the page.",
    emergencyUndecided: "Nobody has decided it yet, so there is nothing to correct. Reload the page.",
    emergencyNoDays: "They have no paid leave days left for it, so it stays unpaid leave.",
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
    /** Its last day was named ahead of time: the day after may be one the school is closed, so it says the last day. */
    lastDayForYou: (day: string) => `Your leave now ends early: its last day is ${day}`,
    byWhom: (type: string, name: string | null) => (name ? `${type} · ${name}` : type),
    declinedWhy: (type: string, name: string | null, reason: string | null) =>
      [type, name, reason ? `"${reason}"` : null].filter((x): x is string => Boolean(x)).join(" · "),
    sickDay: (name: string, when: string) => `${name} is away at short notice: ${when}`,
    sickDayDetail: (type: string) => `Counts as ${type}`,
    emergencyPaid: (when: string) => `Your absence stays paid leave: ${when}`,
    emergencyUnpaid: (when: string) => `Your absence is now leave without pay: ${when}`,
    /** The admin corrected her approver's answer (audit F-058). */
    emergencyCorrected: (paid: boolean, when: string) => (paid ? `Your absence is now paid leave: ${when}` : `Your absence is now leave without pay: ${when}`),
    correctedBy: (type: string, name: string | null) => (name ? `${type} · corrected by ${name}` : `${type} · corrected by the admin`),
    cancelled: (name: string, when: string) => `${name} cancelled their leave: ${when}`,
    backEarly: (name: string, day: string) => `${name} is back from leave on ${day}`,
    lastDayEarly: (name: string, day: string) => `${name}'s leave now ends early, on ${day}`,
    /** For whoever arranges her substitutions: her leave's last day was brought forward (./shortened-news.ts). */
    shortened: (name: string, day: string) => `${name}'s leave now ends early, on ${day}`,
    shortenedDetail: (was: string, by: string | null) =>
      [`It was to run until ${was}`, "substitutions after its new last day are called off", by ? `changed by ${by}` : null].filter((x): x is string => Boolean(x)).join(" · "),
    openSubstitution: "Open Substitution",
    action: "Open Leave",
  },
} as const;

export type LeaveCopy = typeof LEAVE_COPY;
