/**
 * What an uploaded week's problems and clashes are called, in one place:
 * School set-up's Upload from Excel (app/actions/upload-timetable.ts) and a
 * school's week-two plan (lib/adapting/apply-timetable.ts) read a timetable
 * by the same code, so they name a row that did not match in the same words.
 */

import { setupErrorKind } from "@/lib/school/setup-errors";
import type { UploadProblem } from "@/lib/timetable/upload";
import { timetableCopy } from "./copy";

export type UploadWords = ReturnType<typeof timetableCopy>["upload"];

/** Why a row of the sheet could not be matched. */
export function problemWords(p: UploadProblem, w: UploadWords): string {
  switch (p.kind) {
    case "missing":
      return w.problems.missing(w.columns[p.column]);
    case "unknown":
      switch (p.column) {
        case "day":
          return w.problems.day(p.words);
        case "period":
          return w.problems.period(p.words);
        case "section":
          return w.problems.section(p.words);
        case "subject":
          return w.problems.subject(p.words, p.section ?? "");
        case "teacher":
          return w.problems.teacher(p.words);
        case "room":
          return w.problems.room(p.words);
      }
      return "";
    case "sameSubject":
      return w.problems.sameSubject(p.words, p.section);
    case "sameName":
      return w.problems.sameName(p.words);
    case "twice":
      return w.problems.twice(p.other);
    case "teacherTwice":
      return w.problems.teacherTwice(p.other);
    case "notYours":
      return w.problems.notYours(p.section);
    case "sharedSubject":
      return w.problems.sharedSubject(p.words, p.section);
  }
}

/** The guard's refusal of one lesson of the insert, in the words the Section's week uses. */
export function clashWords(error: { code?: string; message?: string; hint?: string }): string | null {
  const E = timetableCopy().sectionWeek.errors;
  switch (setupErrorKind(error)) {
    case "lesson_teacher_busy":
      return E.teacherBusy;
    case "lesson_room_busy":
      return E.roomBusy;
    case "lesson_section_busy":
      return E.childrenBusy;
    case "lesson_group_closed":
      return E.groupClosed;
    case "lesson_teacher_admin":
      return E.teacherAdmin;
    case "lesson_teacher_left":
      return E.teacherLeft;
    default:
      return null;
  }
}

/** The sheet's row a refusal names ("... (row 14)"), as replace_timetable_add() writes it; null when it names none. */
export function refusedRow(error: { message?: string }): number | null {
  const row = error.message?.match(/\(row (\d+)\)/)?.[1];
  return row === undefined ? null : Number(row);
}
