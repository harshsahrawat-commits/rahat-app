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

import { groupIsMine } from "./holder";
import { dayBefore, type Weekday } from "./week";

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
   * counted as coming off. `temporary` marks a temporary change, which a new
   * upload leaves on its own days (audit F-157): a lesson marked one-time (an
   * exam or event day's) or a colleague's lesson a long leave's plan made (or what the admin made of one since, inside the plan's days).
   * replace_timetable() (migration 20261209190000) decides the same.
   */
  lessons: readonly { teaching_group_id: string; period_id: string; weekday: number; staff_id: string; room_id: string | null; valid_from?: string; valid_to?: string | null; temporary?: boolean; handedFrom?: string[] }[];
  /** Each teaching group's kind and Sections, for the days a temporary change holds a box (a whole-Section group beside another group of its Section). */
  groupInfo?: ReadonlyMap<string, { whole: boolean; sections: readonly string[] }>;
  /** Each teacher's last day, for a row whose lesson the week carries on only up to it (null or missing: none). */
  leftOn?: ReadonlyMap<string, string | null>;
  /** The session's last day, which a lesson carried on never passes. */
  sessionEnd?: string;
  /** The day the change starts. */
  day?: string;
  /** Every member of staff's name, for a lesson already set by someone who no longer teaches. */
  staffNames: ReadonlyMap<string, string>;
  /**
   * For the Timetable in Charge, the Sections whose week they enter (audit
   * F-250): a row for any other Section is named as not theirs, and a row for
   * a subject shared with another Class as the admin's. `lessons` is still
   * the whole session's week, whose temporary changes hold their boxes
   * whoever's they are, while only their groups' lessons end or stay, as
   * replace_timetable() decides. Absent for the admin, who enters every week.
   */
  mine?: ReadonlySet<string>;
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
  /** A Section outside the Classes the Timetable in Charge enters (audit F-250). */
  | { row: number; kind: "notYours"; section: string }
  /** A subject shared with another Class, which only the admin sets: the Timetable in Charge cannot (audit F-250). */
  | { row: number; kind: "sharedSubject"; words: string; section: string }
  ;

/**
 * `sheet` is every row that matched, which the save sends whole: from the day
 * it is saved, the week becomes the sheet (audit F-157, the owner's pick, 5
 * December 2026). `lessons` are its rows not in the week yet, `alreadySet`
 * those already there as they stand, and `ending` the week's lessons the file
 * no longer has, which come off; a temporary change stays and counts in neither.
 */
/** A lesson as it stands: its group, period, day, teacher and room. */
export function asItStands(l: { teaching_group_id: string; period_id: string; weekday: number; staff_id: string; room_id: string | null }): string {
  return `${l.teaching_group_id}|${l.period_id}|${l.weekday}|${l.staff_id}|${l.room_id ?? ""}`;
}

/**
 * A long leave's plan, as leave_plan_changes holds it for a class (kind "group"): the colleague, the class, its days and
 * the lessons the plan made. `ended_on`, when she came back early, is the first day the class was hers again.
 */
export type LeavePlanRead = { staff_id: string; teaching_group_id: string | null; from_on: string; to_on: string; ended_on?: string | null; lesson_ids: readonly string[] };
/** A leaving teacher's notice plan for a class, as notice_plan_changes holds it. */
export type NoticePlanRead = { leaver_id: string; staff_id: string; teaching_group_id: string | null; from_on: string; made_lessons: readonly string[]; whole_lessons: readonly string[] };

/** A plan's last day: the day before she came back, when she came back early (#1363). */
function planLastDay(c: LeavePlanRead): string {
  return c.ended_on ? dayBefore(c.ended_on) : c.to_on;
}

/**
 * The session's lessons in force from the change day (`day`), each marked
 * whether it is a temporary change a new upload leaves on its own days: a
 * lesson marked one-time (an exam or event day's) or a colleague's lesson that
 * a long leave's plan made, while it is still the colleague's. It is told by
 * what recorded it, never from its dates alone. A lesson the admin made of a
 * recorded one since (a new room ends the lesson and begins another in the
 * same class, period and weekday, inside the plan's days) is told the same way
 * `leave_plan_end()` tells it. `lessons` is every lesson of the session, ended
 * ones included, because a recorded lesson may have ended since.
 * replace_timetable() (migration 20261209190000) decides the same.
 */
export function markTemporary<L extends { id: string; staff_id: string; teaching_group_id: string; period_id: string; weekday: number; valid_from?: string; valid_to: string | null; one_time?: boolean }>(
  lessons: readonly L[],
  day: string,
  plans: readonly LeavePlanRead[] = [],
  /** The classes a leaving teacher's notice plan handed on: a lesson is marked with the leavers it was handed on from (while the colleague still has it). */
  notices: readonly NoticePlanRead[] = [],
): (L & { temporary: boolean; handedFrom?: string[] })[] {
  const byId = new Map(lessons.map((l) => [l.id, l] as const));
  // A lesson in the same class, period and weekday as one a plan recorded.
  const besideOne = (l: L, ids: readonly string[]) =>
    ids.some((id) => {
      const o = byId.get(id);
      return o !== undefined && o.period_id === l.period_id && o.weekday === l.weekday;
    });
  const fromPlan = (l: L) =>
    plans.some(
      (c) =>
        c.staff_id === l.staff_id &&
        (c.lesson_ids.includes(l.id) ||
          (c.teaching_group_id === l.teaching_group_id &&
            l.valid_from !== undefined && l.valid_from >= c.from_on &&
            l.valid_to !== null && l.valid_to <= planLastDay(c) &&
            besideOne(l, c.lesson_ids))),
    );
  const handedFrom = (l: L) =>
    notices
      .filter(
        (n) =>
          n.staff_id === l.staff_id &&
          (n.made_lessons.includes(l.id) ||
            n.whole_lessons.includes(l.id) ||
            (n.teaching_group_id === l.teaching_group_id &&
              l.valid_from !== undefined && l.valid_from >= n.from_on &&
              besideOne(l, [...n.made_lessons, ...n.whole_lessons]))),
      )
      .map((n) => n.leaver_id);
  return lessons
    .filter((l) => l.valid_to === null || l.valid_to >= day)
    .map((l) => {
      const from = handedFrom(l);
      return { ...l, temporary: l.one_time === true || fromPlan(l), ...(from.length > 0 ? { handedFrom: from } : {}) };
    });
}

export type UploadReading =
  | { ok: true; sheet: UploadLesson[]; lessons: UploadLesson[]; alreadySet: number; ending: number; left: number; held: number; problems: UploadProblem[] }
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
 * How a Section is found by the words a sheet writes: by its label ("4-A") or
 * its Class's name and its own ("Class 4 A"). Undefined when no Section, or
 * more than one, goes by them.
 */
export function sectionFinder<S extends UploadLists["sections"][number]>(sections: readonly S[]): (words: string) => S | undefined {
  const byKey = index(sections, (s) => [sectionKey(s.label), s.name === null ? sectionKey(s.className) : sectionKey(`${s.className} ${s.name}`)]);
  return (words) => {
    const found = byKey.get(sectionKey(words));
    return found?.length === 1 ? found[0] : undefined;
  };
}

/**
 * How a period is found by the words a sheet writes: by its name, or by the
 * number only its name carries ("3" and "P3" are Period 3). Undefined when no
 * period, or more than one, goes by them.
 */
export function periodFinder<P extends { name: string }>(periods: readonly P[]): (words: string) => P | undefined {
  const byName = index(periods, (p) => [nameKey(p.name)]);
  const byNumber = index(periods, (p) => {
    const digits = p.name.match(/\d+/g);
    return digits && digits.length === 1 ? [String(Number(digits[0]))] : [];
  });
  return (words) => {
    const numbered = nameKey(words).match(/^(?:p|pd|period)?(\d+)$/);
    const found = byName.get(nameKey(words)) ?? (numbered ? byNumber.get(String(Number(numbered[1]))) : undefined);
    return found?.length === 1 ? found[0] : undefined;
  };
}

/**
 * The rows of an uploaded sheet matched to the school's names. Rows before
 * the headings and empty rows are passed over; a row already in the week is
 * counted, not added again, and one that disagrees with the week is a problem.
 * `maxRows` is the most rows one file may have.
 */
export function readUploadedWeek(
  rows: readonly (readonly string[])[],
  lists: UploadLists,
  sectionWord = "Section",
  classWord = "Class",
  maxRows = UPLOAD_MAX_ROWS,
): UploadReading {
  const headings = findHeadings(rows, sectionWord, classWord);
  if (!headings) return { ok: false, problem: "noHeader" };
  const body = rows.slice(headings.at + 1);
  const filled = body.filter((r) => r.some((c) => c.trim() !== "")).length;
  if (filled === 0) return { ok: false, problem: "empty" };
  if (filled > maxRows) return { ok: false, problem: "tooMany" };

  const periodOf = periodFinder(lists.periods);
  const sectionOf = sectionFinder(lists.sections);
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
    const period = periodOf(words.period);
    if (!period) {
      problems.push({ row: at, kind: "unknown", column: "period", words: words.period });
      return;
    }
    const section = sectionOf(sectionWords) ?? sectionOf(words.section);
    if (!section) {
      problems.push({ row: at, kind: "unknown", column: "section", words: sectionWords });
      return;
    }
    if (lists.mine && !lists.mine.has(section.id)) {
      problems.push({ row: at, kind: "notYours", section: section.label });
      return;
    }
    // The Timetable in Charge sets only the groups every Section of which is theirs: a subject shared with another Class is the admin's.
    const taught = (subject: string, shared = false) =>
      lists.groups.filter(
        (g) =>
          g.sectionIds.includes(section.id) &&
          nameKey(g.label) === nameKey(subject) &&
          (!lists.mine || groupIsMine(g.sectionIds, lists.mine) !== shared),
      );
    // "Mathematics (4-A)", as the template's Lists sheet writes it, names Mathematics.
    const unbracketed = words.subject.replace(/\s*\([^()]*\)$/, "");
    let group = taught(words.subject);
    if (group.length === 0) group = taught(unbracketed);
    if (group.length === 0) {
      const shared = lists.mine && (taught(words.subject, true).length > 0 || taught(unbracketed, true).length > 0);
      problems.push(
        shared
          ? { row: at, kind: "sharedSubject", words: words.subject, section: section.label }
          : { row: at, kind: "unknown", column: "subject", words: words.subject, section: section.label },
      );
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
        problems.push({ row: at, kind: "sameSubject", words: group[0]!.label, section: section.label });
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
      periodId: period.id,
      weekday,
      staffId: teacher[0]!.id,
      roomId,
    };
    const lessonKey = `${lesson.groupId}|${lesson.periodId}|${lesson.weekday}|${lesson.staffId}`;
    const before = seenLesson.get(lessonKey);
    if (before !== undefined) {
      // A group drawn from several Sections is one lesson, which a sheet laid
      // out Section by Section writes under each of them: taken once.
      if (before.sectionId !== section.id && before.roomId === roomId) return;
      problems.push({ row: at, kind: "twice", other: before.row });
      return;
    }
    seenLesson.set(lessonKey, { row: at, sectionId: section.id, roomId });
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

  const { ready: lessons, alreadySet, ending, left, held } = weighAgainstWeek(sheet, lists.lessons, lists);
  return { ok: true, sheet, lessons, alreadySet, ending, left, held, problems };
}

/**
 * What a sheet does to the week, as replace_timetable() (migration
 * 20261209190000) decides it. A row the week has as it stands (teacher and
 * room alike), a temporary change included, is already set, yet is ready when the
 * days before its first copy, or after its last copy when every copy has a
 * last day, can be filled: around the days a temporary change holds the box, and
 * no later than its teacher's last day and the session's end. Any other row is
 * ready to add. Every lesson the sheet does not have, but a temporary change,
 * comes off, and `left` counts the temporary changes the sheet does not have, which
 * stay. The tenant suite compares these counts with the database's.
 */
export function weighAgainstWeek<R extends Pick<UploadLesson, "groupId" | "periodId" | "weekday" | "staffId" | "roomId">>(
  sheet: readonly R[],
  rawWeek: UploadLists["lessons"],
  limits: { day?: string; leftOn?: ReadonlyMap<string, string | null>; sessionEnd?: string; groupInfo?: UploadLists["groupInfo"]; mine?: ReadonlySet<string> } = {},
): { ready: R[]; alreadySet: number; ending: number; left: number; held: number } {
  const keyOf = (l: R) =>
    asItStands({ teaching_group_id: l.groupId, period_id: l.periodId, weekday: l.weekday, staff_id: l.staffId, room_id: l.roomId });
  // A class a leaving teacher's notice plan handed on stays, as a temporary change, while the sheet still names her for that box.
  const names = new Set(sheet.map((l) => `${l.groupId}|${l.periodId}|${l.weekday}|${l.staffId}`));
  const week = rawWeek.map((l) =>
    !l.temporary && l.handedFrom?.some((leaver) => names.has(`${l.teaching_group_id}|${l.period_id}|${l.weekday}|${leaver}`)) ? { ...l, temporary: true } : l,
  );
  const copies = new Map<string, (typeof week)[number][]>();
  for (const l of week) (copies.get(asItStands(l)) ?? copies.set(asItStands(l), []).get(asItStands(l))!).push(l);
  const inSheet = new Set(sheet.map(keyOf));
  const addDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const minDate = (...ds: (string | undefined | null)[]) => ds.filter((d): d is string => !!d).sort()[0];
  // The temporary changes that stay and are not the sheet's own rows hold a box against a new row.
  const holders = week.filter((l) => l.temporary && !inSheet.has(asItStands(l)));
  // Only the Timetable in Charge's own groups end or stay; the rest of the week still holds its boxes (replace_timetable() does the same).
  const inScope = (l: { teaching_group_id: string }) =>
    !limits.mine || groupIsMine(limits.groupInfo?.get(l.teaching_group_id)?.sections ?? [], limits.mine);
  const holds = (h: (typeof week)[number], l: R): boolean => {
    if (h.weekday !== l.weekday || h.period_id !== l.periodId) return false;
    if (h.staff_id === l.staffId || h.teaching_group_id === l.groupId || (l.roomId !== null && h.room_id === l.roomId)) return true;
    const a = limits.groupInfo?.get(h.teaching_group_id);
    const b = limits.groupInfo?.get(l.groupId);
    return !!a && !!b && (a.whole || b.whole) && a.sections.some((x) => b.sections.includes(x));
  };
  /** Whether a stretch of days (`to` null: open) leaves any day to add around the boxes held. */
  const fills = (l: R, from: string, to: string | null): boolean => {
    const last = minDate(limits.sessionEnd, limits.leftOn?.get(l.staffId));
    const cap = minDate(last, to);
    let start: string | null = from;
    const holes = holders.filter((h) => holds(h, l) && (h.valid_to == null || h.valid_to >= from)).sort((x, y) => (x.valid_from ?? "").localeCompare(y.valid_from ?? ""));
    for (const h of holes) {
      if (start === null || (cap !== undefined && start > cap)) return false;
      if ((h.valid_from ?? "") > start) return true;
      start = h.valid_to == null ? null : h.valid_to >= start ? addDay(h.valid_to, 1) : start;
    }
    return start !== null && (cap === undefined || start <= cap);
  };
  const day = limits.day;
  const ready = sheet.filter((l) => {
    const have = copies.get(keyOf(l));
    if (!have) return day === undefined || fills(l, day, null);
    if (day === undefined) return false;
    const first = have.reduce((m, c) => ((c.valid_from ?? day) < m ? (c.valid_from ?? day) : m), "9999-12-31");
    if (first > day && fills(l, day, addDay(first, -1))) return true;
    if (have.every((c) => !!c.valid_to)) {
      const end = have.reduce((m, c) => (c.valid_to! > m ? c.valid_to! : m), "");
      return fills(l, addDay(end, 1), null);
    }
    return false;
  });
  // A row the week does not have, whose days a temporary change holds all: the save adds nothing for it.
  const held = day === undefined ? 0 : sheet.filter((l) => !copies.has(keyOf(l)) && !fills(l, day, null)).length;
  return {
    ready,
    held,
    alreadySet: sheet.length - ready.length - held,
    ending: week.filter((l) => !l.temporary && !inSheet.has(asItStands(l)) && inScope(l)).length,
    left: holders.filter(inScope).length,
  };
}
