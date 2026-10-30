/**
 * The words of the attendance register (app/[school]/sections/[sectionId]/
 * attendance) and of its actions (app/actions/attendance.ts), in one place.
 *
 * "Class" here is the everyday word a teacher uses for 8-B, as the owner
 * wrote it ("Your class: 8-B"), not the school's word for a year of school.
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import type { AttendanceStatus, DayCounts } from "@/lib/attendance/register";
import type { DayAnswer } from "@/lib/calendar/days";

const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth"] as const;

export const ATTENDANCE_COPY = {
  title: (label: string) => `Attendance, ${label}`,
  tabTitle: (label: string) => `Attendance, ${label} — Rahat`,
  back: "Home",
  classTeacher: (name: string) => `Class teacher: ${name}`,
  noClassTeacher: "No Class teacher yet",

  dayHeading: "Day",
  /**
   * Under the day buttons: which days can no longer be changed. The date's
   * spaces don't break, so "Thu, 1 Oct" never splits across two lines.
   */
  window: (oldestLabel: string) =>
    `Attendance can be changed for 7 days, today included. Days before ${oldestLabel.replaceAll(" ", " ")} can't be changed.`,
  noDays: "This class's session has no days that can still be marked.",
  /**
   * Why the school is closed on a day, by its calendar (lib/calendar/days.ts):
   * "Diwali break", "Second Saturday", "Sunday". Null on a school day.
   */
  closedWhy: (answer: DayAnswer): string | null => {
    if (answer.open) return null;
    if (answer.why === "day") return answer.day.name;
    if (answer.why === "saturday_off") return `${ORDINAL[answer.saturday - 1] ?? "A"} Saturday`;
    return "Sunday";
  },
  /** A closed day's button: "Sat 14 Nov · Second Saturday". */
  closedDay: (label: string, why: string) => `${label} · ${why}`,
  /** Above the register on a closed day: it stays open, as the owner chose. */
  closed: (why: string) => `The school is closed on this day (${why}). Mark the register only if this class came in.`,

  statuses: {
    present: "Present",
    absent: "Absent",
    approved_leave: "Approved leave",
    medical_leave: "Medical leave",
  } satisfies Record<AttendanceStatus, string>,
  /** On a narrow screen, where four whole words do not fit beside a name. */
  shortStatuses: {
    present: "P",
    absent: "A",
    approved_leave: "AL",
    medical_leave: "ML",
  } satisfies Record<AttendanceStatus, string>,
  statusGroup: (name: string) => `Attendance for ${name}`,

  counts: (c: DayCounts) =>
    [
      `${c.present} present`,
      `${c.absent} absent`,
      `${c.onLeave} on leave`,
      c.notMarked === 0 ? "everyone marked" : `${c.notMarked} not marked yet`,
    ].join(" · "),
  takenBy: (names: string) => `Taken by ${names}`,
  notTakenYet: "Nobody has marked this day yet.",
  noChildren: (label: string) => `No children are placed in ${label} on this day.`,
  noRoll: "—",

  note: {
    add: "Add a note",
    edit: "Change note",
    label: (name: string) => `Note for ${name}`,
    placeholder: "Came at 10",
    save: "Save note",
    saving: "Saving…",
    cancel: "Cancel",
    saved: "Note saved.",
    cleared: "Note removed.",
  },

  refusals: {
    signIn: "Sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    notTeacher: "You don't take this class's attendance.",
    locked: "Attendance older than 7 days can't be changed.",
    future: "Attendance can't be taken for a day that hasn't come yet.",
    notInClass: "That child wasn't in this class on that day.",
    badStatus: "Choose Present, Absent, Approved leave or Medical leave.",
    badDay: "That date doesn't look right.",
    markFirst: "Mark the child first, then add a note.",
    noteTooLong: "Keep the note under 500 characters.",
    couldntSave: "Couldn't save. Try again.",
  },
};
