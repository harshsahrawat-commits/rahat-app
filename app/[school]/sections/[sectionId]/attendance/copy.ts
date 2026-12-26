/**
 * The words of the attendance register (app/[school]/sections/[sectionId]/
 * attendance) and of its actions (app/actions/attendance.ts), in one place.
 *
 * "Class" here is the everyday word a teacher uses for 8-B, as the owner
 * wrote it ("Your class: 8-B"), not the school's word for a year of school.
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import type { AttendanceStatus, DayCounts } from "@/lib/attendance/register";
import { closedWhy } from "@/lib/calendar/words";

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
  closedWhy,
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
  /** While some children are still unmarked: "Taken by" would say the whole day is done. */
  markedSoFarBy: (names: string) => `Marked so far by ${names}`,
  notTakenYet: "Nobody has marked this day yet.",
  noChildren: (label: string) => `No children are placed in ${label} on this day.`,
  noRoll: "—",

  note: {
    add: "Add note",
    edit: "Change note",
    label: (name: string) => `Note for ${name}`,
    placeholder: "Came at 10",
    save: "Save note",
    saving: "Saving…",
    cancel: "Cancel",
    saved: "Note saved.",
    cleared: "Note removed.",
  },

  /**
   * A child whose family told the school they are away on the day
   * (docs/children-leave.md, "The register"). The register offers Approved
   * leave; nothing is saved until the teacher saves it.
   */
  leave: {
    /** Beside the child's name. */
    told: "On leave: the school was told",
    /** Above the rows, for the children on leave and not marked yet. */
    offer: (names: string, count: number, today: boolean) =>
      `${names} ${count === 1 ? "is" : "are"} on leave ${today ? "today" : "on this day"}, as the school was told. Approved leave is ready for you to save.`,
    save: (names: string, count: number) => (count <= 3 ? `Save Approved leave for ${names}` : `Save Approved leave for these ${count} children`),
    /** On the row of a child marked absent on a day of their leave. */
    change: (today: boolean) => (today ? "Change today's mark to Approved leave" : "Change the mark to Approved leave"),
  },

  /** Speaking the register (voice V5; SpeakRegister.tsx). Rahat never answers aloud: these are written beside the register. */
  speak: {
    button: "Speak",
    hint: `Say each child's name and how they are, like "Aarav Sharma present" or "roll 12 absent". Say "undo" to take one back.`,
    recent: "What Rahat heard",
    heard: (words: string) => `Heard: "${words}"`,
    saved: (name: string, status: string) => `${name}: ${status}`,
    which: (heard: string) => `Heard "${heard}": which child is it? Choose, or say the full name again.`,
    pick: (name: string, roll: string | null) => (roll ? `${name}, roll ${roll}` : name),
    notInClass: (heard: string) => `Heard "${heard}", but no child in this class has that name. Say the name again.`,
    /** "All present", "the rest are present": the register is called child by child. */
    everyone: "Rahat marks each child by name. Say each name with Present or Absent.",
    unclear: (heard: string) => `Didn't catch whose "${heard}" is. Say the name with it.`,
    /** "Harsh late": Rahat has no late mark (docs/school-architecture.md), so nothing is saved for the child. */
    late: (heard: string) => `Heard "${heard}". Rahat has no late mark, so nothing was saved. Tap the child's row to mark them.`,
    /** Names said after a status that came before any name, then a different status: either could be theirs. */
    order: (heard: string) => `Heard "${heard}" after another status, so it isn't clear which status is theirs. Tap their marks, or say each name, then its status.`,
    undone: (name: string) => `Took back ${name}'s mark.`,
    /** "Undo" of a status the child already had: it changed nothing, so nothing is taken back. */
    unchanged: (name: string, status: string) => `${name} already had ${status}, so there was nothing to take back.`,
    cleared: "Cleared that.",
    nothingToUndo: "There's no spoken mark to take back.",
    notSaved: (name: string, why: string) => `${name}'s mark wasn't saved. ${why}`,
    notTakenBack: (name: string, why: string) => `Couldn't take back ${name}'s mark. ${why}`,
    /** A first mark changed since it was spoken (a tap, a note): the database keeps it. */
    changedSince: "It was changed since. Tap the right mark instead.",
    /** Under the hint: the children the school was told are on leave, and how to say it. */
    onLeave: (names: string, first: string) => `On leave, as the school was told: ${names}. Say "${first} on leave" to save it.`,
    /** After "absent" is spoken for a child on leave: the mark is saved as said, and this offers the other. */
    toldOnLeave: (name: string) => `The school was told ${name} is on leave. Say "${name} on leave" to change the mark.`,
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
    /** Taking back a fresh mark (Rahat's Undo) after its half hour. */
    takeBackClosed: "A mark can be taken back only in the half hour after it was made.",
  },
};
