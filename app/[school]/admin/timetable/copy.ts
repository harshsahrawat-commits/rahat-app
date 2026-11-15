/**
 * The words of the Timetable page of School set-up: the bell times of each
 * session's school day and the school's rooms (docs/timetable.md). The
 * actions in app/actions/setup-timetable.ts return these too, so a refusal
 * reads the same wherever it is shown.
 *
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import { FIELD_LIMITS } from "@/lib/text-input";

export type TimetableCopy = ReturnType<typeof timetableCopy>;

export function timetableCopy() {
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
        gone: "This period is no longer there. The page has been brought up to date.",
        sessionGone: "This session is no longer there. The page has been brought up to date.",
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
        gone: "This room is no longer there. The page has been brought up to date.",
      },
    },
  };
}
