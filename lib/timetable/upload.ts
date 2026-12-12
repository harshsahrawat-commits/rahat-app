/**
 * The week uploaded from Excel (docs/timetable.md, "Upload from Excel"): one
 * row a lesson, with its day, period, Section, subject, teacher and room, each
 * matched to the school's own names, so a school enters the week it already
 * has (the owner's decision 2, 15 November 2026). Every row Rahat could not
 * match is named with the reason before anything is saved, so the admin fixes
 * the file and checks it again, and the week is saved in one go. Pure: the
 * action reads the file and the school's lists, and saves what this returns;
 * the database's guard still decides clashes with lessons already set.
 */

import type { Weekday } from "./week";

/** More rows than a school's week (sixty Sections of forty-eight periods is 2,880). */
export const UPLOAD_MAX_ROWS = 3000;
/**
 * The largest file taken. A week's timetable is far smaller, and a server
 * action's body stops at 3 MB (next.config.ts), so the browser refuses a
 * larger file before sending it and the server refuses it again.
 */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

export type UploadColumn = "day" | "period" | "section" | "subject" | "teacher" | "room";
export const UPLOAD_COLUMNS: readonly UploadColumn[] = ["day", "period", "section", "subject", "teacher", "room"];
/** Every column but the room must be filled in. */
const NEEDED: readonly UploadColumn[] = ["day", "period", "section", "subject", "teacher"];

export type UploadLists = {
  /** The session's periods, in the order they ring. */
  periods: readonly { id: string; name: string }[];
  /** The session's Sections; `className` and `name` let "Class 4 A" match "4-A". */
  sections: readonly { id: string; label: string; className: string; name: string | null }[];
  /**
   * The teaching groups open on the day the week starts, each with the
   * Sections it draws from and its teachers that day in Who teaches what,
   * which tell apart two subjects of one Section that share a name.
   */
  groups: readonly { id: string; label: string; sectionIds: readonly string[]; teacherIds: readonly string[] }[];
  /** Who may teach a lesson (never the admin's account). */
  teachers: readonly { id: string; name: string; email: string | null }[];
  rooms: readonly { id: string; name: string }[];
  /**
   * The lessons standing on that day or later, so a row already in the week is
   * counted rather than added again, and those the file no longer has are
   * counted as coming off. `dated` marks a dated change, which a new upload
   * leaves as it is (audit F-157): a lesson with a last day that is not the
   * same lesson paused and starting again later (an exam day's lessons, a
   * colleague's for a long leave, a leaving teacher's up to her last day).
   * replace_timetable() (migration 20261209150000) decides the same.
   */
  lessons: readonly { teaching_group_id: string; period_id: string; weekday: number; staff_id: string; room_id: string | null; valid_to?: string | null; dated?: boolean }[];
  /** Each teacher's last day, for a row whose lesson the week carries on only up to it (null or missing: none). */
  leftOn?: ReadonlyMap<string, string | null>;
  /** The session's last day, which a lesson carried on never passes. */
  sessionEnd?: string;
  /** Every member of staff's name, for a lesson already set by someone who no longer teaches. */
  staffNames: ReadonlyMap<string, string>;
};

export type UploadLesson = {
  /** The row of the sheet it came from, counted from 1 as Excel does. */
  row: number;
  groupId: string;
  periodId: string;
  weekday: Weekday;
  staffId: string;
  roomId: string | null;
};

export type UploadProblem =
  /** A cell that must be filled in is empty. */
  | { row: number; kind: "missing"; column: UploadColumn }
  /** No day, period, Section, subject (taught to that Section), teacher or room by these words. */
  | { row: number; kind: "unknown"; column: UploadColumn; words: string; section?: string }
  /**
   * Two subjects taught to the Section share this name (two halves of Hindi,
   * say), and the row's teacher teaches neither or both in Who teaches what.
   */
  | { row: number; kind: "sameSubject"; words: string; section: string }
  /** Two members of staff share this name: the row names one by email instead. */
  | { row: number; kind: "sameName"; words: string }
  /** The same lesson as an earlier row. */
  | { row: number; kind: "twice"; other: number }
  /** The same teacher as an earlier row, in the same period of the same day. */
  | { row: number; kind: "teacherTwice"; other: number }
  ;

/**
 * `sheet` is every row that matched, which the save sends whole: from the day
 * it is saved, the week becomes the sheet (audit F-157, the owner's pick, 5
 * December 2026). `lessons` are its rows not in the week yet, `alreadySet`
 * those already there as they stand, and `ending` the week's lessons the file
 * no longer has, which come off; a dated change stays and counts in neither.
 */
/** A lesson as it stands: its group, period, day, teacher and room. */
export function asItStands(l: { teaching_group_id: string; period_id: string; weekday: number; staff_id: string; room_id: string | null }): string {
  return `${l.teaching_group_id}|${l.period_id}|${l.weekday}|${l.staff_id}|${l.room_id ?? ""}`;
}

/**
 * The session's lessons in force from the change day (`day`), each marked
 * whether it is a dated change a new upload leaves as it is, by what made it
 * and not by its look alone:
 * - a lesson with a last day is dated (an exam day's, a colleague's for a long
 *   leave, a leaver's last weeks) unless it is the week's own lesson paused:
 *   the same lesson starts again after a colleague's lesson that fills the gap
 *   exactly, or a colleague's lesson takes the box from the next day to the
 *   session's end and the teacher is not leaving on that last day;
 * - a lesson starting after the change day is dated (a leaver's class handed
 *   on from her last day) unless it takes up the same lesson that stopped
 *   before it, across a colleague's lesson that fills the gap exactly.
 * A colleague's lesson that ends on its own teacher's last day is a class
 * handed on, never a pause. `lessons` is every lesson of the session, ended
 * ones included. replace_timetable() (migration 20261209150000) decides the same.
 */
export function markDated<L extends { teaching_group_id: string; period_id: string; weekday: number; staff_id: string; room_id: string | null; valid_from: string; valid_to: string | null }>(
  lessons: readonly L[],
  day: string,
  leftOn: ReadonlyMap<string, string | null>,
  sessionEnd: string,
): (L & { dated: boolean })[] {
  const addDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const slotOf = (l: L) => `${l.teaching_group_id}|${l.period_id}|${l.weekday}`;
  const bySlot = new Map<string, L[]>();
  const byKey = new Map<string, L[]>();
  for (const l of lessons) {
    (bySlot.get(slotOf(l)) ?? bySlot.set(slotOf(l), []).get(slotOf(l))!).push(l);
    (byKey.get(asItStands(l)) ?? byKey.set(asItStands(l), []).get(asItStands(l))!).push(l);
  }
  const handedOn = (b: L) => b.valid_to !== null && leftOn.get(b.staff_id) === b.valid_to;
  // A colleague's lesson (not handed on) that fills exactly the days from `from` to `to`.
  const bridged = (l: L, from: string, to: string) =>
    (bySlot.get(slotOf(l)) ?? []).some((b) => b.valid_from === from && b.valid_to === to && !handedOn(b));
  return lessons
    .filter((l) => l.valid_to === null || l.valid_to >= day)
    .map((l) => {
      const copies = byKey.get(asItStands(l)) ?? [];
      let dated = false;
      if (l.valid_to !== null) {
        const next = addDay(l.valid_to, 1);
        const resumed = copies.some((r) => r.valid_from > l.valid_to! && bridged(l, next, addDay(r.valid_from, -1)));
        const handedBox = (bySlot.get(slotOf(l)) ?? []).some(
          (b) =>
            b.staff_id !== l.staff_id && b.valid_from === next && (b.valid_to === null || b.valid_to >= sessionEnd) &&
            // not the lesson this one interrupted, starting again
            !(byKey.get(asItStands(b)) ?? []).some((e) => e.valid_to === addDay(l.valid_from, -1)),
        );
        dated = !resumed && (!handedBox || handedOn(l));
      }
      if (!dated && l.valid_from > day) {
        const resumes = copies.some((e) => e.valid_to !== null && e.valid_to < l.valid_from && bridged(l, addDay(e.valid_to, 1), addDay(l.valid_from, -1)));
        dated = !resumes;
      }
      return { ...l, dated };
    });
}

export type UploadReading =
  | { ok: true; sheet: UploadLesson[]; lessons: UploadLesson[]; alreadySet: number; ending: number; problems: UploadProblem[] }
  | { ok: false; problem: "noHeader" | "empty" | "tooMany" };

/**
 * A name as it is matched: case, spaces, dots, dashes and slashes do not
 * count, so "4 A", "4-a" and "4A" are one Section and "Mrs. Rao" is "Mrs Rao".
 */
export function nameKey(words: string): string {
  return words.normalize("NFKC").toLowerCase().replace(/[\s.\-–—_/]+/g, "");
}

/** "Class 4-A", "Grade 4 A" and "Std. 4A" all name the Section 4-A (also the onboarding's timetable reading, lib/adapting/proposals.ts). */
export function sectionKey(words: string): string {
  return nameKey(words.replace(/^\s*(class|grade|std\.?|standard)\s+/i, ""));
}

const DAYS: Record<string, Weekday> = {
  monday: 1, mon: 1, mo: 1,
  tuesday: 2, tue: 2, tues: 2, tu: 2,
  wednesday: 3, wed: 3, we: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, th: 4,
  friday: 5, fri: 5, fr: 5,
  saturday: 6, sat: 6, sa: 6,
};

/** "Monday", "Mon", "mon." or 1 to 6 as a weekday; null for anything else (Sunday included). */
export function dayFrom(words: string): Weekday | null {
  const key = nameKey(words);
  if (/^[1-6]$/.test(key)) return Number(key) as Weekday;
  return DAYS[key] ?? null;
}

const HEADINGS: Record<UploadColumn, readonly string[]> = {
  day: ["day", "weekday"],
  period: ["period", "periodname", "bell"],
  section: ["section", "classandsection", "classsection"],
  subject: ["subject", "subjectorgroup", "group"],
  teacher: ["teacher", "teachername", "teachersname", "teacheremail", "teachernameoremail"],
  room: ["room", "roomorlab", "lab"],
};
/** A Class column: the Section's column on its own ("4-A"), or beside a Section column ("4" and "A"). */
const CLASS_HEADINGS: readonly string[] = ["class", "grade", "standard", "std"];

export type Headings = {
  at: number;
  columns: Record<UploadColumn, number | null>;
  /** A Class column beside the Section column, read together ("4" and "A" are 4-A); null when there is none. */
  classColumn: number | null;
};

/** The row holding the column headings among the first ten, and which column is which. */
export function findHeadings(rows: readonly (readonly string[])[], sectionWord = "Section", classWord = "Class"): Headings | null {
  const sectionHeadings = [...HEADINGS.section, nameKey(sectionWord)];
  const classHeadings = [...CLASS_HEADINGS, nameKey(classWord)];
  for (let at = 0; at < Math.min(rows.length, 10); at++) {
    const columns: Record<UploadColumn, number | null> = { day: null, period: null, section: null, subject: null, teacher: null, room: null };
    let classColumn: number | null = null;
    rows[at]!.forEach((cell, i) => {
      const key = nameKey(cell).replace(/[()'’:]/g, "");
      for (const column of UPLOAD_COLUMNS) {
        if (columns[column] !== null) continue;
        const known = column === "section" ? sectionHeadings : HEADINGS[column];
        if (known.includes(key)) {
          columns[column] = i;
          return;
        }
      }
      if (classColumn === null && classHeadings.includes(key)) classColumn = i;
    });
    if (columns.section === null && classColumn !== null) {
      columns.section = classColumn;
      classColumn = null;
    }
    if (NEEDED.every((c) => columns[c] !== null)) return { at, columns, classColumn };
  }
  return null;
}

/** Keys that name more than one thing map to every one of them. */
function index<T>(items: readonly T[], keys: (item: T) => (string | null | undefined)[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    for (const key of new Set(keys(item).filter((k): k is string => !!k))) {
      const list = map.get(key);
      if (list) list.push(item);
      else map.set(key, [item]);
    }
  }
  return map;
}

/**
 * The rows of an uploaded sheet matched to the school's names. Rows before
 * the headings and empty rows are passed over; a row already in the week is
 * counted, not added again, and one that disagrees with the week is a problem.
 */
export function readUploadedWeek(
  rows: readonly (readonly string[])[],
  lists: UploadLists,
  sectionWord = "Section",
  classWord = "Class",
): UploadReading {
  const headings = findHeadings(rows, sectionWord, classWord);
  if (!headings) return { ok: false, problem: "noHeader" };
  const body = rows.slice(headings.at + 1);
  const filled = body.filter((r) => r.some((c) => c.trim() !== "")).length;
  if (filled === 0) return { ok: false, problem: "empty" };
  if (filled > UPLOAD_MAX_ROWS) return { ok: false, problem: "tooMany" };

  const periods = index(lists.periods, (p) => [nameKey(p.name)]);
  // "3" or "P3" names the one period whose name carries the number 3.
  const periodsByNumber = index(lists.periods, (p) => {
    const digits = p.name.match(/\d+/g);
    return digits && digits.length === 1 ? [String(Number(digits[0]))] : [];
  });
  const sections = index(lists.sections, (s) => [
    sectionKey(s.label),
    s.name === null ? sectionKey(s.className) : sectionKey(`${s.className} ${s.name}`),
  ]);
  const teachers = index(lists.teachers, (t) => [nameKey(t.name), t.email ? t.email.trim().toLowerCase() : null]);
  const rooms = index(lists.rooms, (r) => [nameKey(r.name)]);

  const cellAt = (row: readonly string[], at: number | null) => (at === null ? "" : (row[at] ?? "").trim());
  const cell = (row: readonly string[], column: UploadColumn) => cellAt(row, headings.columns[column]);

  const sheet: UploadLesson[] = [];
  const problems: UploadProblem[] = [];
  const seenLesson = new Map<string, { row: number; sectionId: string; roomId: string | null }>();
  const seenTeacher = new Map<string, number>();

  body.forEach((row, i) => {
    if (row.every((c) => c.trim() === "")) return;
    const at = headings.at + 2 + i; // Excel counts rows from 1, after the headings' row.
    const words = Object.fromEntries(UPLOAD_COLUMNS.map((c) => [c, cell(row, c)])) as Record<UploadColumn, string>;
    // A Class column beside the Section column: "4" and "A" are read as "4 A".
    const klass = cellAt(row, headings.classColumn);
    const sectionWords = [klass, words.section].filter(Boolean).join(" ");
    if (words.section === "") words.section = klass;
    const missing = NEEDED.find((c) => words[c] === "");
    if (missing) {
      problems.push({ row: at, kind: "missing", column: missing });
      return;
    }

    const weekday = dayFrom(words.day);
    if (weekday === null) {
      problems.push({ row: at, kind: "unknown", column: "day", words: words.day });
      return;
    }
    const numbered = nameKey(words.period).match(/^(?:p|pd|period)?(\d+)$/);
    const period = periods.get(nameKey(words.period)) ?? (numbered ? periodsByNumber.get(String(Number(numbered[1]))) : undefined);
    if (!period || period.length !== 1) {
      problems.push({ row: at, kind: "unknown", column: "period", words: words.period });
      return;
    }
    const one = (found: UploadLists["sections"][number][] | undefined) => (found?.length === 1 ? found : undefined);
    const section = one(sections.get(sectionKey(sectionWords))) ?? one(sections.get(sectionKey(words.section)));
    if (!section) {
      problems.push({ row: at, kind: "unknown", column: "section", words: sectionWords });
      return;
    }
    const taught = (subject: string) =>
      lists.groups.filter((g) => g.sectionIds.includes(section[0]!.id) && nameKey(g.label) === nameKey(subject));
    // "Mathematics (4-A)", as the template's Lists sheet writes it, names Mathematics.
    let group = taught(words.subject);
    if (group.length === 0) group = taught(words.subject.replace(/\s*\([^()]*\)$/, ""));
    if (group.length === 0) {
      problems.push({ row: at, kind: "unknown", column: "subject", words: words.subject, section: section[0]!.label });
      return;
    }
    // "Sara Khan (sara@school.test)", as the Lists sheet writes it, names her by her email.
    const bracketed = words.teacher.match(/\(([^()]+@[^()]+)\)$/)?.[1];
    const teacher =
      teachers.get(nameKey(words.teacher)) ??
      teachers.get(words.teacher.toLowerCase()) ??
      (bracketed ? teachers.get(bracketed.trim().toLowerCase()) : undefined);
    if (!teacher) {
      problems.push({ row: at, kind: "unknown", column: "teacher", words: words.teacher });
      return;
    }
    if (teacher.length > 1) {
      problems.push({ row: at, kind: "sameName", words: words.teacher });
      return;
    }
    if (group.length > 1) {
      // Two subjects of the Section by this name: the one this teacher teaches.
      const theirs = group.filter((g) => g.teacherIds.includes(teacher[0]!.id));
      if (theirs.length !== 1) {
        problems.push({ row: at, kind: "sameSubject", words: group[0]!.label, section: section[0]!.label });
        return;
      }
      group = theirs;
    }
    let roomId: string | null = null;
    if (words.room !== "") {
      const room = rooms.get(nameKey(words.room));
      if (!room || room.length !== 1) {
        problems.push({ row: at, kind: "unknown", column: "room", words: words.room });
        return;
      }
      roomId = room[0]!.id;
    }

    const lesson: UploadLesson = {
      row: at,
      groupId: group[0]!.id,
      periodId: period[0]!.id,
      weekday,
      staffId: teacher[0]!.id,
      roomId,
    };
    const lessonKey = `${lesson.groupId}|${lesson.periodId}|${lesson.weekday}|${lesson.staffId}`;
    const before = seenLesson.get(lessonKey);
    if (before !== undefined) {
      // A group drawn from several Sections is one lesson, which a sheet laid
      // out Section by Section writes under each of them: taken once.
      if (before.sectionId !== section[0]!.id && before.roomId === roomId) return;
      problems.push({ row: at, kind: "twice", other: before.row });
      return;
    }
    seenLesson.set(lessonKey, { row: at, sectionId: section[0]!.id, roomId });
    // One teacher in two rows of the same period and day; one group's two
    // teachers in one box (taught together) are two rows and stay.
    const teacherKey = `${lesson.staffId}|${lesson.periodId}|${lesson.weekday}`;
    const busy = seenTeacher.get(teacherKey);
    if (busy !== undefined) {
      problems.push({ row: at, kind: "teacherTwice", other: busy });
      return;
    }
    seenTeacher.set(teacherKey, at);
    sheet.push(lesson);
  });

  const { ready: lessons, alreadySet, ending } = weighAgainstWeek(sheet, lists.lessons, lists);
  return { ok: true, sheet, lessons, alreadySet, ending, problems };
}

/**
 * What a sheet does to the week, as replace_timetable() (migration
 * 20261209150000) decides it: a row the week has as it stands (teacher and
 * room alike), a dated change included, is already set, unless every copy of
 * it has a last day, when the week carries it on from the day after (up to
 * its teacher's last day and the session's end): such a row counts as a lesson
 * to add. Any other row is ready to add, and every lesson the sheet does not
 * have, but a dated change, comes off. The tenant suite compares these counts
 * with the database's.
 */
export function weighAgainstWeek<R extends Pick<UploadLesson, "groupId" | "periodId" | "weekday" | "staffId" | "roomId">>(
  sheet: readonly R[],
  week: UploadLists["lessons"],
  limits: { leftOn?: ReadonlyMap<string, string | null>; sessionEnd?: string } = {},
): { ready: R[]; alreadySet: number; ending: number } {
  const keyOf = (l: R) =>
    asItStands({ teaching_group_id: l.groupId, period_id: l.periodId, weekday: l.weekday, staff_id: l.staffId, room_id: l.roomId });
  const copies = new Map<string, (typeof week)[number][]>();
  for (const l of week) (copies.get(asItStands(l)) ?? copies.set(asItStands(l), []).get(asItStands(l))!).push(l);
  const inSheet = new Set(sheet.map(keyOf));
  const carriedOn = (l: R): boolean => {
    const have = copies.get(keyOf(l));
    if (!have || have.some((c) => !c.valid_to)) return false;
    const end = have.reduce((m, c) => (c.valid_to! > m ? c.valid_to! : m), "");
    const last = [limits.sessionEnd, limits.leftOn?.get(l.staffId) ?? undefined].filter((d): d is string => !!d).sort()[0];
    const start = new Date(Date.parse(`${end}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
    return last === undefined || start <= last;
  };
  const ready = sheet.filter((l) => !copies.has(keyOf(l)) || carriedOn(l));
  return {
    ready,
    alreadySet: sheet.length - ready.length,
    ending: week.filter((l) => !l.dated && !inSheet.has(asItStands(l))).length,
  };
}
