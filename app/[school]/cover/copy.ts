/**
 * The words of cover (docs/timetable.md): the Cover page for whoever
 * arranges cover, "Can't come" on a teacher's home page, the item in
 * "Waiting for you", and the cover suggestions in School set-up. Plain
 * apostrophes, sentence case, no exclamation marks. Rahat's own suggestion is
 * tagged "Rahat" with a one-line reason (the owner's product rule). The
 * reason for an absence is never shown to whoever covers. An absence an
 * approved leave made says only "On leave", never the kind of leave, which
 * stays with her approvers, the principal and the admin (docs/leave.md, the
 * owner's follow-up A); the words about applying for and ending leave are
 * the Leave page's own (../leave/copy.ts).
 */

import { addDays } from "@/lib/calendar/days";
import type { Terms } from "@/lib/terms";
import { LEAVE_COPY } from "../leave/copy";

const WEEKDAY_DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });

/** "Tuesday 17 November". */
export function dayNamed(iso: string): string {
  return WEEKDAY_DAY.format(new Date(`${iso}T00:00:00Z`)).replace(",", "");
}

/** "Tue 17", for a day's pill. */
export function dayShort(iso: string): string {
  return SHORT_DAY.format(new Date(`${iso}T00:00:00Z`)).replace(",", "");
}

/** "today", "tomorrow" or "on Tuesday 17 November", for a sentence. */
export function whenSaid(iso: string, today: string): string {
  if (iso === today) return "today";
  if (iso === addDays(today, 1)) return "tomorrow";
  return `on ${dayNamed(iso)}`;
}

/** "Mrs Sharma", "Mrs Sharma and Mr Mehta", "Mrs Sharma, Mr Mehta and 2 others". */
export function namesSaid(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}

/** "Period 2", "Period 2 and Period 3", "Period 1, Period 2 and Period 4". */
export function listSaid(items: readonly string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Today", "Tomorrow" or "Tuesday 17 November", to begin a line. */
export function daySaid(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return dayNamed(iso);
}

/**
 * When an absence is, in a line: "Today, the whole day", "Tuesday 17
 * November, Period 2 and Period 3", or "Tomorrow to Friday 20 November".
 */
export function absenceSaid(
  a: { startsOn: string; endsOn: string; periodIds: readonly string[] | null },
  periodName: (id: string) => string | undefined,
  today: string,
  /** The ids of the session's periods in the order of the school day; the absence's periods are named in that order (#977). */
  dayOrder: readonly string[] = [],
): string {
  if (a.startsOn !== a.endsOn) {
    const end = a.endsOn === addDays(today, 1) ? "tomorrow" : dayNamed(a.endsOn);
    return `${daySaid(a.startsOn, today)} to ${end}`;
  }
  if (a.periodIds === null) return `${daySaid(a.startsOn, today)}, the whole day`;
  // report_absence() stores the chosen periods sorted by id, which is not the order of the day.
  const rank = (id: string) => {
    const i = dayOrder.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const names = [...a.periodIds].sort((x, y) => rank(x) - rank(y)).flatMap((id) => periodName(id) ?? []);
  return names.length > 0 ? `${daySaid(a.startsOn, today)}, ${listSaid(names)}` : daySaid(a.startsOn, today);
}

export const ABSENCE_REASONS = ["unwell", "family_emergency", "personal", "training", "school_duty", "other"] as const;
export type AbsenceReason = (typeof ABSENCE_REASONS)[number];

/**
 * The reasons for her own same-day absence, which is an emergency (docs/leave.md,
 * "Same-day emergency leave"; the owner, 20 November 2026): a planned day is
 * applied for beforehand, so Personal, Training and School duty are not among them.
 */
export const EMERGENCY_REASONS = ["unwell", "family_emergency", "other"] as const satisfies readonly AbsenceReason[];
export type EmergencyReason = (typeof EMERGENCY_REASONS)[number];

export function isEmergencyReason(r: string | null): r is EmergencyReason {
  return r !== null && (EMERGENCY_REASONS as readonly string[]).includes(r);
}

export function coverCopy(t: Terms) {
  return {
    title: "Substitution",
    intro:
      "Who is away, and who takes their classes. For each period Rahat suggests someone free then, who already teaches the class or the subject, with the fewest substitutions this month. Nothing is a substitution until you confirm it.",
    notYours: {
      heading: "Substitutions are arranged by others here",
      body: `The Substitution in Charge of each ${t.Class} arranges its substitutions, and the principal arranges them for any ${t.Class} without one. Ask the admin if this should be you.`,
      /**
       * For the admin, who arranges substitutions for every Section (the owner,
       * 13 December 2026), so reaches this only while the school has none.
       */
      adminHeading: `No ${t.Sections} yet`,
      adminBody: `Substitutions are arranged for each ${t.Section}, and this school has none yet.`,
      adminChange: { before: "Add them in ", link: "School set-up", after: "." },
    },
    noSession: "No session covers this day, so it has no timetable.",
    noPeriods: "This session has no bell times yet, so there are no periods to arrange.",
    days: {
      label: "Choose a day",
      today: "Today",
      tomorrow: "Tomorrow",
      away: (n: number) => (n === 1 ? "1 away" : `${n} away`),
    },
    awayOn: (day: string) => `Away on ${day}`,
    nobody: (day: string) => `Nobody is away on ${day} in the ${t.Classes} you arrange substitutions for.`,
    wholeDay: "The whole day",
    periodsAway: (names: readonly string[]) => names.join(", "),
    reasons: {
      unwell: "Unwell or medical",
      family_emergency: "Family emergency",
      personal: "Personal",
      training: "Training",
      school_duty: "School duty",
      other: "Other",
    } satisfies Record<AbsenceReason, string>,
    saidSelf: "Said so on Rahat",
    markedBy: (name: string) => `Marked absent by ${name}`,
    onLeave: "On leave",
    noLessons: `No lessons in your ${t.Classes} that day.`,
    back: {
      button: "Cancel absence",
      aria: (name: string) => `Cancel ${name}'s absence`,
      question: (name: string) => `Mark ${name} back? Substitutions for periods still to come are called off.`,
      questionLeave: (name: string) => `Mark ${name} back? Their leave ends from now, and substitutions for periods still to come are called off.`,
      /** A leave not yet begun is cancelled whole when its absence is withdrawn (staff_absences_end_leave). */
      questionLeaveAhead: (name: string) => `Mark ${name} back? Their leave hasn't started, so all of it is cancelled, and its substitutions are called off.`,
      leaveEnds: "Ended by them or whoever approves their leave.",
      confirm: "Mark back",
      pending: "Marking…",
      cancel: "Cancel",
      done: (name: string) => `${name} is marked back.`,
      since: (time: string) => `Back since ${time}`,
    },
    table: {
      label: (name: string) => `${name}'s lessons`,
      period: "Period",
      lesson: "Lesson",
      cover: "Substitution",
    },
    times: (from: string, to: string) => `${from} to ${to}`,
    over: "Over",
    coveredBy: (name: string, kind: "substitute" | "supervision") =>
      kind === "substitute" ? `${name}, substitute` : `${name}, supervision`,
    leftSchool: (name: string) => `${name} has left the school, so this needs a substitute again.`,
    choose: {
      label: (period: string, lesson: string) => `Who takes ${period}, ${lesson}`,
      none: "No one yet",
      principal: "principal",
      full: (n: number) => (n === 1 ? "1 substitution that day" : `${n} substitutions that day`),
      kindLabel: "As",
      substitute: "Substitute (teaches the lesson)",
      supervision: "Supervision (sits with the class)",
      sameTwice: (name: string, period: string) => `${name} is chosen twice in ${period}. Choose someone else for one of them.`,
    },
    change: "Change",
    keep: "Keep as it was",
    callOff: {
      button: "Call off",
      aria: (period: string, lesson: string) => `Call off the substitution for ${period}, ${lesson}`,
      question: (name: string) => `Call off ${name}'s substitution? The class then has no substitute.`,
      confirm: "Call off",
      pending: "Calling off…",
      done: "Substitution called off.",
    },
    rahat: {
      tag: "Rahat",
      section: (period: string, section: string) => `Free in ${period}, and teaches ${section}.`,
      subject: (period: string, subject: string) => `Free in ${period}, and teaches ${subject}.`,
      fewest: (period: string, n: number) =>
        n === 0 ? `Free in ${period}, with no substitutions yet this month.` : `Free in ${period}, with the fewest substitutions this month (${n}).`,
      nobody: (period: string) => `Nobody is free in ${period} within the school's substitution rules. You may still choose someone.`,
    },
    confirm: {
      button: (n: number) => (n === 1 ? "Confirm 1 substitution" : `Confirm ${n} substitutions`),
      plain: "Confirm substitutions",
      nothing: "Choose someone for a period to confirm a substitution.",
      pending: "Confirming…",
      hint: "Rahat checks again as you confirm that everyone is free then and not away.",
      done: (n: number) => (n === 1 ? "1 substitution confirmed." : `${n} substitutions confirmed.`),
    },
    mark: {
      heading: "Mark a teacher absent",
      hint: "When a teacher tells you instead of Rahat. Today or a day in the next 14 days.",
      teacher: "Teacher",
      chooseTeacher: "Choose a teacher",
      submit: "Mark absent",
      pending: "Marking…",
      done: (name: string) => `${name} is marked absent.`,
    },
    form: {
      from: "From",
      to: "To",
      toHint: "The same day for one day.",
      length: "For",
      wholeDay: "The whole day",
      somePeriods: "Some periods",
      somePeriodsOneDay: "Some periods can be chosen for one day only.",
      periods: "Periods",
      periodTeaches: (period: string, lesson: string) => `${period} (${lesson})`,
      reason: "Reason",
      reasonNone: "Not given",
      reasonHint: "Seen only by the teacher, whoever approves their leave, whoever arranges substitutions for their classes, the principal and the admin. Never by the substitute.",
      /** "Mark a teacher absent" today: what they said, for whoever approves their leave (optional). */
      theirWords: "What they said (optional)",
      theirWordsHint: "Seen only by them, whoever approves their leave, the principal and the admin.",
    },
    cantCome: {
      heading: "Can't come",
      hint: "Today is for an emergency, with its reason: whoever arranges substitutions for your classes sees it at once and chooses who takes each one. A day ahead is leave, so it goes to whoever approves your leave.",
      /** With no kind of leave offered, a day ahead stays an absence (AbsenceForm). */
      hintNoLeave: "Say which days, or which periods today. Whoever arranges substitutions for your classes sees it at once and chooses who takes each one.",
      submit: "Send",
      pending: "Sending…",
      done: "Sent. Whoever arranges substitutions for your classes can see it now.",
      /**
       * Her own absence today is an emergency (docs/leave.md, "Same-day emergency
       * leave"): a reason from three and a line of her words, both required.
       */
      emergency: {
        says: "Today is an emergency. Whoever arranges substitutions for your classes sees it at once. It comes off the kinds of leave your school takes sick days from, while one of them has a day left, and is leave without pay after that; whoever approves your leave, if anyone does, reads your reason and decides once whether the paid days stay paid.",
        reason: "Reason",
        chooseReason: "Choose a reason",
        reasons: {
          unwell: "Unwell or medical",
          family_emergency: "Family emergency",
          other: "Other emergency",
        } satisfies Record<EmergencyReason, string>,
        words: "What happened",
        wordsHint: "A line in your own words, at most 300 characters. Seen only by whoever approves your leave, the principal and the admin.",
        done: "Sent. Whoever arranges substitutions for your classes can see it now. It comes off the kinds of leave your school takes sick days from while one of them has a day left, unless whoever approves your leave decides it's leave without pay.",
        pickReason: "Choose the reason for today.",
        writeWords: "Write a line about what happened.",
      },
      yours: "You said you're away",
      /** The heading once an approved leave is among them. */
      yoursAway: "You're away",
      onLeave: "On leave",
      openLeave: "Open Leave",
      openLeaveAria: (when: string) => `Open Leave to change your leave: ${when}`,
      /** A day ahead is leave (docs/leave.md): the form applies for it instead. */
      ahead: {
        says: "A day ahead is leave. It goes to whoever approves your leave, and you'll see their answer in For your information.",
        daysLeft: "See your days left on the Leave page",
        type: LEAVE_COPY.apply.type,
        chooseType: LEAVE_COPY.apply.chooseType,
        length: LEAVE_COPY.apply.length,
        wholeDays: LEAVE_COPY.apply.wholeDays,
        firstHalf: LEAVE_COPY.apply.firstHalf,
        secondHalf: LEAVE_COPY.apply.secondHalf,
        halfOneDay: LEAVE_COPY.apply.halfOneDay,
        note: LEAVE_COPY.apply.note,
        noteHint: LEAVE_COPY.apply.noteHint,
        submit: LEAVE_COPY.apply.submit,
        pending: LEAVE_COPY.apply.pending,
        done: "Sent to whoever approves your leave. You'll see their answer in For your information.",
        doneApproved: LEAVE_COPY.apply.doneApproved,
        /** The home page has no "Your leave" heading (#909). */
        doneSaved: "Saved. See where it stands on the Leave page.",
        pickType: LEAVE_COPY.errors.pickType,
      },
      takeBack: "Cancel absence",
      takeBackAria: (when: string) => `Cancel your absence: ${when}`,
      takenBack: "Cancelled. Anyone taking your lessons is told you're back.",
    },
    /**
     * A teacher whose last day has passed, whose lessons nobody has taken
     * over (#1106): on the Substitution page and in "Waiting for you". A
     * substitute can be confirmed for each day (confirm_cover(), L6b) until
     * the admin gives the lessons to another teacher in the timetable.
     */
    left: {
      heading: "Lessons of teachers who have left",
      hint: "Until the admin gives each of these lessons to another teacher in School set-up › Timetable, choose a substitute for the day. Confirm saves them with the rest.",
      /**
       * Her last day has passed (today is after it); otherwise the page is
       * looking ahead. It claims no more: each row says whether a substitute
       * teaches it, since one can be confirmed for each day (L6b).
       */
      lastDay: (day: string, passed: boolean) => (passed ? `Their last day was ${day}.` : `Their last day is ${day}.`),
      /**
       * A change in the timetable starts the day it is made
       * (app/actions/setup-lessons.ts), so giving a lesson away before her
       * last day would take it off her early.
       */
      notYet: (dayAfter: string) => `A change in the timetable starts the day it is made, so the admin gives them away on ${dayAfter}.`,
      tableLabel: (name: string) => `${name}'s lessons with no teacher`,
      teacher: "Teacher",
      nobody: "Nobody",
      what: (name: string, when: string) => `${name}'s lessons have no teacher ${when}`,
      detail: (lastDay: string, dayAfter: string, passed: boolean) =>
        passed
          ? `Their last day was ${lastDay}. Until the admin gives each lesson to another teacher in School set-up › Timetable, each class needs someone.`
          : `Their last day is ${lastDay}. A change in School set-up › Timetable starts the day it is made, so the admin gives each lesson to another teacher there on ${dayAfter}.`,
      action: "See the lessons",
    },
    arrange: "Arrange substitutions",
    waiting: {
      what: (n: number, when: string) => (n === 1 ? `1 period needs a substitute ${when}` : `${n} periods need a substitute ${when}`),
      detail: (names: string) => `${names} ${names.includes(" and ") ? "are" : "is"} away.`,
      action: "Arrange substitutions",
    },
    /**
     * Telling people about each cover (./news.ts): whoever covers, in
     * "Waiting for you" on the day and in "For your information" before it;
     * the teacher who is away; and the Section's Class teacher.
     */
    news: {
      kind: { substitute: "Substitute", supervision: "Supervision" } satisfies Record<"substitute" | "supervision", string>,
      times: (from: string, to: string, room: string | null) => (room ? `${from} to ${to}, in ${room}` : `${from} to ${to}`),
      /** Whoever covers, on the day: "Cover Period 2, English, 3-A". */
      today: (period: string, lesson: string) => `Substitution: ${period}, ${lesson}`,
      todayDetail: (times: string, kind: string, teacher: string) => `Today, ${times} · ${kind} for ${teacher}`,
      seeIt: "See it on your calendar",
      takeRegister: "Take attendance",
      /** Whoever covers, before the day. */
      yours: (period: string, lesson: string, when: string) => `Your substitution: ${period}, ${lesson} ${when}`,
      yoursDetail: (times: string, kind: string, teacher: string) => `${times} · ${kind} for ${teacher}`,
      off: (period: string, lesson: string, when: string) => `Your substitution for ${period}, ${lesson} ${when} is called off`,
      offWhy: {
        changed: () => "Someone else takes it now.",
        absence_withdrawn: (teacher: string) => `${teacher} is back.`,
        substitute_away: () => "You're marked away then.",
        lesson_ended: () => "The lesson's group has closed.",
        cancelled: () => "Whoever arranges substitutions called it off.",
        school_closed: () => "The school is closed that day now.",
        // Apply on the plan for a long leave gave the class a teacher of its own for those weeks (migration 20261121160000).
        // Not by name: a lesson not yet begun is handed over whole, so the lesson's teacher is the colleague by now.
        plan_applied: () => "A colleague now teaches this class while its teacher is on leave.",
        // Her leave ends early (cancelled, or back sooner), so the class a colleague held for it is hers again (migration
        // 20261122010000). Not by name either: the lesson's teacher is her by now, or still the colleague until the day before.
        plan_ended: () => "Its own teacher teaches it again: their leave ends earlier than planned.",
        // Apply on the plan for a leaver's notice period, or her last day moved after it, gave the lesson that day to
        // another teacher, or moved a colleague's own lesson for a swap (migration 20261201120000). Not "on leave": she has left.
        notice_plan: () => "The timetable changed for that day, so this substitution is no longer needed.",
        // A new timetable upload no longer has the lesson, from the day it was saved (audit F-157, migration 20261209190000).
        timetable_replaced: () => "The new timetable no longer has this lesson.",
      },
      /** Called off because the school closed that day, and the closure since taken back: the cover stays off. */
      offReopened: "It was called off when the school closed that day. That day is a school day again.",
      seeCalendar: "See your calendar",
      /** The teacher who is away. */
      forYou: (name: string, period: string, lesson: string, when: string) => `${name} takes your ${period}, ${lesson} ${when}`,
      forYouDetail: (kind: string, times: string) => `${kind} · ${times}`,
      forYouOff: (name: string, period: string, lesson: string, when: string) => `${name} no longer takes your ${period}, ${lesson} ${when}`,
      forYouOffWhy: {
        substitute_away: (name: string) => `${name} is away then too. Whoever arranges substitutions for this ${t.Class} can choose someone else.`,
        cancelled: () => `Whoever arranges substitutions for this ${t.Class} called it off.`,
        school_closed: () => "The school is closed that day now.",
      },
      /** The Section's Class teacher. */
      inClass: (name: string, period: string, section: string, when: string) => `${name} takes ${period} in ${section} ${when}`,
      /** `left`: the lesson's teacher has left the school by that day (L6b), so is not away but gone. */
      inClassDetail: (lesson: string, teacher: string, times: string, left: boolean) => `${lesson} · ${teacher} ${left ? "has left the school" : "is away"} · ${times}`,
      openClass: "Open Your Class",
      /**
       * Whoever confirmed a substitution, once the teacher it was for says she
       * is back herself (or her leave is shortened) and it is called off
       * (audit F-177; the Substitution in Charge stays aware, F-281).
       */
      arrangedOff: (teacher: string, when: string) => `${teacher} is back ${when}`,
      arrangedOffDetail: (off: readonly { substitute: string; period: string; lesson: string }[]) =>
        off.length === 1
          ? `${off[0]!.substitute}'s substitution for ${off[0]!.period}, ${off[0]!.lesson} is called off.`
          : `${off.length} substitutions are called off: ${off.map((o) => `${o.substitute} for ${o.period}, ${o.lesson}`).join("; ")}.`,
      openSubstitution: "Open Substitution",
    },
    /**
     * A card Rahat raises when the calendar changes under a cover
     * (docs/recheck.md), for whoever arranges it, in "Waiting for you" and
     * the bell: Call off or Keep while the day is closed, and Put back or
     * Leave it off once the closure is taken back. Nothing changes until one
     * is pressed.
     */
    recheck: {
      callOff: (who: string, period: string, lesson: string, when: string) => `Call off ${who}'s substitution for ${period}, ${lesson} ${when}?`,
      callOffDetail: (sections: string) => `The calendar now closes that day for ${sections}. The substitution stands until you call it off.`,
      putBack: (who: string, period: string, lesson: string, when: string) => `Put ${who}'s substitution for ${period}, ${lesson} back ${when}?`,
      /** A lesson of one Section names it; one drawn from several is open again once any of them is, so names none. */
      /** `left`: the lesson's teacher has left the school by that day (L6b), so is not away but gone. */
      putBackDetail: (sections: string | null, teacher: string, left: boolean) =>
        `That day is a school day again${sections === null ? "" : ` for ${sections}`}, and ${teacher} ${left ? "has left the school" : "is still away"}.`,
      /** When the lesson's group draws from no Section a name can be given to. */
      theClass: `this ${t.Class}`,
      action: { call_off: "Call off", put_back: "Put back" } satisfies Record<"call_off" | "put_back", string>,
      keep: { call_off: "Keep the substitution", put_back: "Leave it off" } satisfies Record<"call_off" | "put_back", string>,
      label: (button: string, what: string) => `${button}: ${what}`,
      saving: "Saving…",
      closed: "This was settled already, or the calendar changed again. Reload the page to see where things stand.",
    },
    errors: {
      pickTeacher: "Choose the teacher who is away.",
      pickDays: "Choose the day, or the first and last days.",
      pickPeriods: "Choose at least one period.",
      notStaff: "Only the school's staff can be marked away or arrange substitutions.",
      notYoursAbsence: "You don't arrange substitutions for this teacher's classes on those days.",
      when: "Choose today or a day in the next 14 days. An absence lasts at most 31 days.",
      afterLeaving: "This teacher leaves the school before then.",
      periods: "Choose periods from that day's bell times, for one day only.",
      already: "Already marked away for some of those days or periods.",
      hasCover: "A substitution is arranged, so ask whoever arranged it to undo it.",
      notYoursCover: "You don't arrange substitutions for this class.",
      coverWhen: "Substitutions are arranged for today and the next 14 days.",
      past: "That period is already over.",
      pastChosen: "A period you chose is already over. Reload the page to see the periods that still need a substitute.",
      teacherPresent: "The teacher is no longer away then, or their last day has moved. Reload the page.",
      absenceOver: "That absence is already over.",
      note: "What happened is at most 300 characters.",
      newDay: "The day has changed since this page opened. Check the form and press again.",
      aheadIsLeave: "A day ahead is leave. Apply for it on the Leave page.",
      /** Her own absence today without one of the three reasons or without her words: cantCome.emergency's words (#914). */
      emergencyReason: "Choose the reason for today.",
      emergencyWords: "Write a line about what happened.",
      leaveNotYours: LEAVE_COPY.errors.notYoursEnd,
      leaveSickDay: LEAVE_COPY.errors.sickDay,
      leaveHasCover: LEAVE_COPY.errors.hasCover,
      staffUnknown: "Choose someone on the school's staff.",
      staffLeft: "Someone you chose has left the school by then.",
      staffAway: "Someone you chose is away then.",
      staffBusy: "Someone you chose already teaches or substitutes in another class in that period.",
      staffPrincipal: "This school doesn't ask the principal to substitute. Choose someone else.",
      atThatMoment: "Someone changed the timetable at that moment. Press Confirm again.",
      stale: "This page is out of date. Reload it and try again.",
      tryAgain: "Rahat couldn't save that just now. Try again.",
      signIn: "Sign in again to do this.",
    },
    rules: {
      heading: "Substitution suggestions",
      intro:
        "How Rahat chooses whom to suggest when a teacher is away. It always suggests someone free in that period, and whoever arranges substitutions confirms every one.",
      maxADay: "Daily limit",
      maxADayHint: "The most substitutions Rahat suggests for one teacher in a day. A whole number from 1 to 8. Leave it empty for 2.",
      principal: "The principal",
      principalNever: "Never offer the principal as a substitute",
      principalLast: "Offer the principal last, only when nobody else is free",
      order: "After someone free, put first",
      orderKnows: "Someone who already teaches the class or the subject",
      orderFewest: "Whoever has substituted least this month",
      save: "Save",
      saving: "Saving…",
      saved: "Saved.",
      maxADayWrong: "Write a whole number from 1 to 8, or leave it empty for 2.",
    },
  };
}

export type CoverCopy = ReturnType<typeof coverCopy>;
