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
    /** The Timetable in Charge's own Timetable page (app/[school]/timetable), and what only the admin may do. */
    holder: {
      intro: `The week of the ${t.Classes} you enter the timetable for, as Timetable in Charge. Your school's admin sets the bell times and the rooms.`,
      noSession: "Your school's admin has not set up this session yet.",
      noPeriods: "Your school's admin has not set the bell times yet: the week is laid out period by period.",
      noSections: (session: string) => `None of your ${t.Classes} has a ${t.Section} in ${session} yet.`,
      notTimetable: "Only your school's admin or its Timetable in Charge can change this.",
      noGroups: `Nothing is taught to this ${t.Section} yet. Your school's admin sets its subjects and who teaches them.`,
      notYours: {
        heading: "Not one of your jobs",
        body: `The ${t.Classes}' weeks are entered by your school's admin, and by the Timetable in Charge of some ${t.Classes} when the admin gives that job.`,
      },
    },

    periods: {
      heading: "Bell times",
      intro: (session: string) =>
        `The periods of the school day in ${session}, in the order they ring. When your summer or winter timings start, change the times here.`,
      listLabel: (session: string) => `Periods of the school day in ${session}`,
      empty: (session: string) => `No periods for ${session} yet.`,
      /** "8:00 am to 8:40 am · 40 minutes" */
      times: (from: string, to: string) => `${from} to ${to}`,
      minutes: (n: number) => (n === 1 ? "1 minute" : `${n} minutes`),
      add: "Add period",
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
      removed: (name: string) => `${name} removed.`,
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
      add: "Add room",
      fields: {
        name: "Name",
        namePlaceholder: "Room 12",
      },
      submit: "Add room",
      adding: "Adding…",
      added: (name: string) => `${name} added.`,
      removed: (name: string) => `${name} removed.`,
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
      back: "← Timetable",
      from: (day: string) => `from ${day}`,
      shared: `Shared with another ${t.Class}: the admin changes it.`,
    },

    /** Upload from Excel: the panel under "The week" (app/actions/upload-timetable.ts returns these too). */
    upload: {
      heading: "Upload Excel",
      intro: `One row for each lesson: its day, period, ${t.Section}, subject, teacher and room (the room may be left empty). Rahat matches the names to your school's and shows every row it could not match before anything is saved. Saving replaces the week with the file from the day a change starts; earlier days stay as they were, and a change set for an exam or event day stays.`,
      template: "Download template",
      templateHint: `It lists your periods, ${t.Sections}, subjects, teachers and rooms on a second sheet, written as Rahat knows them.`,
      templateName: (session: string) => `Timetable ${session}.xlsx`,
      file: "Excel/CSV",
      check: "Check file",
      checking: "Checking…",
      save: "Replace week",
      saving: "Saving…",
      saved: (added: number, ended: number) =>
        `The week now follows this file: ${added === 1 ? "1 lesson added" : `${added} lessons added`}, ${ended === 1 ? "1 taken off" : `${ended} taken off`}.`,
      ready: (n: number) => (n === 1 ? "1 lesson is ready to save." : `${n} lessons are ready to save.`),
      alreadySet: (n: number) =>
        n === 1 ? "1 row is already in the week, so it is left as it is." : `${n} rows are already in the week, so they are left as they are.`,
      nothingNew: "The week already matches this file.",
      nothingCanChange: "Nothing in this file can change the week.",
      ending: (n: number) =>
        n === 1
          ? "1 lesson in the week is not in this file, so it comes off the week when the change starts."
          : `${n} lessons in the week are not in this file, so they come off the week when the change starts.`,
      held: (n: number) =>
        n === 1
          ? "1 row cannot be added: an exam day or a leave holds all of that lesson's days."
          : `${n} rows cannot be added: an exam day or a leave holds all of those lessons' days.`,
      left: (n: number) =>
        n === 1
          ? "1 lesson for its own days, such as an exam day's or a colleague's for a leave, stays as it is. The rest of the week follows the file."
          : `${n} lessons for their own days, such as exam days' or colleagues' for a leave, stay as they are. The rest of the week follows the file.`,
      fixFirst: (n: number) =>
        n === 1
          ? "1 row could not be matched. Fix it in the file and check it again; nothing is saved until every row matches."
          : `${n} rows could not be matched. Fix them in the file and check it again; nothing is saved until every row matches.`,
      problemsLabel: "Rows that could not be matched",
      rowLabel: (row: number) => `Row ${row}`,
      columns: { day: "Day", period: "Period", section: t.Section, subject: "Subject", teacher: "Teacher", room: "Room" },
      listsSheet: "Lists",
      weekSheet: "Week",
      problems: {
        missing: (column: string) => `${column} is empty.`,
        day: (words: string) => `"${words}" is not a day from Monday to Saturday.`,
        period: (words: string) => `No period is called "${words}" in this session.`,
        section: (words: string) => `No ${t.Section} is called "${words}" in this session.`,
        subject: (words: string, section: string) => `No subject called "${words}" is taught to ${section}.`,
        teacher: (words: string) => `Nobody on the staff who can teach is called "${words}".`,
        room: (words: string) => `No room is called "${words}".`,
        sameSubject: (words: string, section: string) =>
          `Two subjects taught to ${section} are called "${words}", and this teacher teaches neither or both of them in Who teaches what, so Rahat can't tell which one this row means. Set this lesson on the ${t.Section}'s week instead, then take this row out.`,
        sameName: (words: string) => `Two members of staff are called "${words}". Write the teacher's email instead.`,
        twice: (other: number) => `The same lesson as row ${other}.`,
        teacherTwice: (other: number) => `The same teacher as row ${other}, in the same period of the same day.`,
        notYours: (section: string) => `${section} is not in the ${t.Classes} you enter the timetable for.`,
        sharedSubject: (words: string, section: string) =>
          `"${words}" is taught to ${section} together with another ${t.Class}, so only the admin sets its lessons.`,
      },
      errors: {
        noFile: "Choose a file first.",
        notASheet: "Choose an Excel (.xlsx) or CSV file.",
        fileChanged: "This file changed after you chose it. Choose it again, then check it.",
        tooBig: "This file is larger than 2 MB. A week's timetable is much smaller: save only the timetable in it.",
        unreadable: "Rahat could not read this file. Save it again as an Excel (.xlsx) or CSV file and try once more.",
        noHeader: `The first rows should hold the headings Day, Period, ${t.Section}, Subject, Teacher and Room. Start from the template.`,
        empty: "There are no lessons under the headings.",
        tooMany: "This file has more than 3,000 rows, more than any school's week.",
        changed: "Something in the school changed since the file was checked. Check it again.",
        clash: (row: number, why: string) => `Row ${row}: ${why} Nothing was saved.`,
        coverOnRecord:
          "A substitution was arranged for a lesson this file takes off, which has not started yet, so it stays on record. Nothing was saved. Upload again once its first day has passed, after whoever arranges substitutions calls off any substitution still arranged.",
        notYours: (row: number) => `Row ${row} is for a ${t.Section} outside the ${t.Classes} you enter the timetable for. Nothing was saved.`,
      },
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
        chooseGroup: "Choose subject",
        teacher: "Teacher",
        chooseTeacher: "Choose teacher",
        groupTeachers: "Teaches this in Who teaches what",
        otherTeachers: "Everyone else",
        room: "Room",
        noRoom: "No room",
      },
      add: "Add lesson",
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
        teacherBusy: "This teacher already teaches or substitutes in another lesson in this period.",
        roomBusy: "Another lesson is in this room in this period.",
        childrenBusy: "These children already have a lesson in this period.",
        hasCover: "A substitution is arranged for this lesson. Whoever arranges substitutions calls it off first.",
        coverOnRecord:
          "A substitution was arranged for this lesson, so it stays on record. It can be taken off once its first day has passed, after whoever arranges substitutions calls off any substitution still arranged.",
        groupClosed: "This group has closed, so it takes no new lessons.",
        teacherAdmin: "The admin's account teaches no lessons. Choose a teacher.",
        teacherLeft: "This teacher has left the school by then.",
        gone: "This lesson is no longer there. Reload the page.",
        stale: "Something here has changed. Reload the page.",
        notYours: `This ${t.Section} is not in the ${t.Classes} you enter the timetable for.`,
        sharedGroup: `This subject is taught together with another ${t.Class}, so only the admin sets its lessons.`,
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
