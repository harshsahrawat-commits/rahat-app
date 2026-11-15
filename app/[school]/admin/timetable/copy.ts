/**
 * The words of the Timetable page of School set-up: the bell times of each
 * session's school day and the school's rooms (docs/timetable.md). The
 * actions in app/actions/setup-timetable.ts return these too, so a refusal
 * reads the same wherever it is shown.
 *
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import { FIELD_LIMITS } from "@/lib/text-input";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

export type TimetableCopy = ReturnType<typeof timetableCopy>;

/** Monday to Saturday, as lessons.weekday counts them from 1. */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** The words of the page, in the school's words for Class and Section (lib/terms.ts). */
export function timetableCopy(t: Terms = DEFAULT_TERMS) {
  return {
    title: "Timetable",
    intro:
      "The periods of your school day with their bell times, set for each session, and the rooms and labs where lessons happen.",
    sessionNav: "Session",
    currentMark: "(current)",
    noSession: "Bell times are set for each academic session. Add your session first.",
    noSessionLink: "Go to Session and terms",

    periods: {
      heading: "Bell times",
      intro: (session: string) =>
        `The periods of the school day in ${session}, in the order they ring. When your summer or winter timings start, change the times here.`,
      listLabel: (session: string) => `Periods of the school day in ${session}`,
      empty: (session: string) => `No periods for ${session} yet.`,
      /** "8:00 am to 8:40 am · 40 minutes" */
      times: (from: string, to: string) => `${from} to ${to}`,
      minutes: (n: number) => (n === 1 ? "1 minute" : `${n} minutes`),
      add: "Add a period",
      addFor: (session: string) => `Add a period to ${session}`,
      fields: {
        name: "Name",
        namePlaceholder: "Period 1",
        startsAt: "Starts",
        endsAt: "Ends",
      },
      submit: "Add period",
      adding: "Adding…",
      added: (name: string) => `${name} added.`,
      editAria: (name: string) => `Edit ${name}`,
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (name: string, session: string) => `Remove ${name} from the bell times of ${session}?`,
      errors: {
        nameRequired: "Give the period a name, such as Period 1 or Zero period.",
        nameTooLong: `Keep the name to ${FIELD_LIMITS.periodName} letters or fewer.`,
        duplicate: "This session already has a period with that name.",
        timesRequired: "Give the time the period starts and the time it ends.",
        endsBeforeStarts: "A period ends after it starts.",
        overlaps: (name: string, from: string, to: string) =>
          `This overlaps ${name} (${from} to ${to}). One period can end as the next begins; change the other period's times first if they move.`,
        overlapsAnother: "This overlaps another period. One period can end as the next begins.",
        inUse: "Lessons are timetabled in this period, so it stays.",
        gone: "This period is no longer there. Reload the page.",
        sessionGone: "This session is no longer there. Reload the page.",
      },
    },

    rooms: {
      heading: "Rooms",
      intro: "Classrooms and labs, named once, so a lesson can say where it happens. Rooms are the same in every session.",
      listLabel: "Your school's rooms",
      empty: "No rooms yet.",
      add: "Add a room",
      fields: {
        name: "Name",
        namePlaceholder: "Room 12",
      },
      submit: "Add room",
      adding: "Adding…",
      added: (name: string) => `${name} added.`,
      editAria: (name: string) => `Rename ${name}`,
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (name: string) => `Remove ${name}?`,
      errors: {
        nameRequired: "Give the room a name, such as Room 12 or Physics lab.",
        nameTooLong: `Keep the name to ${FIELD_LIMITS.roomName} letters or fewer.`,
        duplicate: "Your school already has a room with that name.",
        inUse: "Lessons are timetabled in this room, so it stays.",
        gone: "This room is no longer there. Reload the page.",
      },
    },

    /** The week of lessons: the list on the Timetable page, and the two weeks it leads to. */
    week: {
      heading: "The week",
      intro: (session: string) =>
        `The lessons of ${session}, period by period from Monday to Saturday: choose a ${t.Section} to set its week, or a teacher to see theirs.`,
      fromToday: "A change starts today. Days already taught stay on record as they were.",
      fromStart: (day: string) => `A change starts on ${day}, the session's first day.`,
      ended: (session: string) => `${session} has ended, so its week stays as it was.`,
      noPeriods: "Add the bell times first: the week is laid out period by period.",
      sectionsHeading: `Each ${t.Section}'s week`,
      sectionsLabel: (session: string) => `${t.Sections} of ${session}`,
      noSections: (session: string) => `No ${t.Sections} in ${session} yet.`,
      noSectionsLink: `Go to ${t.Classes} and ${t.Sections}`,
      filled: (n: number, total: number) => `${n} of ${total} periods set`,
      teachersHeading: "Each teacher's week",
      teachersLabel: "Teachers",
      noTeachers: "Nobody on your staff can sign in yet.",
      load: (n: number) => (n === 0 ? "no lessons yet" : n === 1 ? "1 period a week" : `${n} periods a week`),
      days: DAYS,
      period: "Period",
      back: "← Back to Timetable",
      from: (day: string) => `from ${day}`,
    },

    sectionWeek: {
      title: (label: string) => `${label}'s week`,
      intro: (session: string) =>
        `Choose a box to set its lesson: the subject, who teaches it and where. Two groups the school made, such as Hindi and Sanskrit, may share a period. In ${session}.`,
      gridLabel: (label: string) => `${label}'s week, periods down and days across`,
      free: "Free",
      cellAria: (day: string, period: string, what: string) => `${day}, ${period}: ${what}`,
      chooseHint: "Choose a box of the week to set its lesson.",
      panelHeading: (day: string, period: string) => `${day}, ${period}`,
      nothingYet: "Nothing is timetabled here yet.",
      noGroups: `Nothing is taught to this ${t.Section} yet. Set its subjects, then who teaches them.`,
      noGroupsLink: "Go to Who teaches what",
      fields: {
        group: "Subject",
        chooseGroup: "Choose a subject",
        teacher: "Teacher",
        chooseTeacher: "Choose a teacher",
        groupTeachers: "Teaches this in Who teaches what",
        otherTeachers: "Everyone else",
        room: "Room",
        noRoom: "No room",
      },
      add: "Add a lesson here",
      submit: "Add lesson",
      adding: "Adding…",
      added: (what: string) => `${what} added.`,
      changeAria: (what: string) => `Change ${what}`,
      removeAria: (what: string) => `Take ${what} off this period`,
      removeQuestion: (what: string, day: string, period: string) => `Take ${what} off ${day}, ${period}?`,
      removed: (what: string) => `${what} taken off.`,
      errors: {
        groupRequired: "Choose a subject.",
        teacherRequired: "Choose a teacher.",
        notInGroup: "That subject is not taught to these children. Reload the page.",
        teacherBusy: "This teacher already teaches or covers another lesson in this period.",
        roomBusy: "Another lesson is in this room in this period.",
        childrenBusy: "These children already have a lesson in this period.",
        hasCover: "A cover is arranged for this lesson. Whoever arranges cover calls it off first.",
        coverOnRecord:
          "A cover was arranged for this lesson, so it stays on record. It can be taken off once its first day has passed, after whoever arranges cover calls off any cover still arranged.",
        groupClosed: "This group has closed, so it takes no new lessons.",
        teacherAdmin: "The admin's account teaches no lessons. Choose a teacher.",
        teacherLeft: "This teacher has left the school by then.",
        gone: "This lesson is no longer there. Reload the page.",
        stale: "Something here has changed. Reload the page.",
      },
    },

    teacherWeek: {
      title: (name: string) => `${name}'s week`,
      intro: (session: string) => `Every lesson this teacher has in ${session}, as the week stands.`,
      load: (n: number) => (n === 0 ? "No lessons yet." : n === 1 ? "1 period a week." : `${n} periods a week.`),
      gridLabel: (name: string) => `${name}'s week, periods down and days across`,
      empty: "Nothing is timetabled for this teacher yet.",
      free: "Free",
    },
  };
}
