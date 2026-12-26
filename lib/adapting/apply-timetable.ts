/**
 * Which lessons of a school's timetable sheet go into its week when its
 * week-two plan is applied, and what the week needs before them: the periods,
 * the rooms and the subjects each Class takes (docs/adapting-plan.md, section
 * 5.5; the rows are written by ./apply-timetable-db.ts).
 *
 * ONE WAY A TIMETABLE IS READ. The sheet is matched to the school by
 * readUploadedWeek(), the same code as School set-up's Upload from Excel, and
 * a row that does not match is named in the same words. That code asks for
 * periods, rooms and subjects the school has set up; a school that is being
 * set up has none yet, so each one it cannot find is added to the lists and
 * the sheet is read again, until every name is known or cannot be added.
 *
 * THE BELL. A timetable sheet names its periods and not their times, so the
 * Rahat team writes those in a file, one entry for each period.
 *
 * NOTHING GUESSED. A Section taught as one class is clear from the sheet. Two
 * Sections taught together, children split between two subjects at one time,
 * and a subject only some Sections of a Class have each need a teaching group
 * the school makes, so those lessons are left out and named. A row that
 * matches nobody or nothing stops the plan. A row the reading left out for an
 * empty cell or its day, such as a subject whose teacher is still to come, is
 * no lesson, and still counts for what each Section has.
 *
 * NO MODEL. Pure: no database, no file.
 */

import { timetableCopy } from "@/app/[school]/admin/timetable/copy";
import { problemWords } from "@/app/[school]/admin/timetable/upload-words";
import { checkTime, endsAfter, overlapping, shortTime } from "@/lib/timetable/times";
import { nameKey, periodFinder, readUploadedWeek, sectionFinder, UPLOAD_COLUMNS, type UploadLesson, type UploadLists, type UploadProblem } from "@/lib/timetable/upload";
import { names } from "./apply-lists";
import { periodKey, type ProposedLesson, type TimetableProposal } from "./proposals";

/** The longest name each table keeps (timetable_periods, rooms, subjects). */
const LONGEST = { period: 30, room: 40, subject: 60 } as const;
const BY_HAND = "or give null in the file PLAN_BELL names, which leaves the timetable to set up by hand";
const rows = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;

export const TIMETABLE_WORDS = {
  // Why nothing was applied.
  notKept: "The reading of the timetable cannot be opened, so nothing was applied. Read the sheet again and make a new version of the plan.",
  readBefore: (sheet: string) => `"${sheet}" was read before Rahat kept what the rows it leaves out say, so nothing was applied. Read the sheet again and make a new version of the plan.`,
  noTimetable: "PLAN_BELL gives bell times and the plan has no timetable, so nothing was applied. Leave PLAN_BELL out.",
  bellShape: `The file PLAN_BELL names holds a list with one entry for each period, like { "period": "Period 1", "starts": "08:00", "ends": "08:40" }, or only null, which leaves the timetable to set up by hand. Nothing was applied.`,
  bellNeeded: (periods: readonly string[]) =>
    `The timetable does not say when its periods ring, so nothing was applied. Give the times of ${names(periods)} in the file PLAN_BELL names, ${BY_HAND}.`,
  bellTime: (period: string) => `The bell time of ${period} is not a time like 08:40, so nothing was applied.`,
  bellEnds: (period: string) => `${period} ends no later than it starts, so nothing was applied.`,
  bellTwice: (period: string) => `The bell times give ${period} twice, so nothing was applied.`,
  bellUnknown: (period: string) => `The bell times give ${period}, which is not a period of the timetable, so nothing was applied.`,
  bellOverlaps: (period: string, other: string) => `${period} rings while ${other} is still on, so nothing was applied. One period can end as the next begins.`,
  sameSection: (section: string, one: string, other: string) =>
    `"${one}" and "${other}" both give a week for ${section}, so nothing was applied. Set the reading of the one that is not in use aside and make a new version of the plan.`,
  tooLong: (name: string, most: number) => `"${name}" on the timetable is longer than the ${most} letters Rahat keeps, so nothing was applied. Shorten it on the sheet and read it again, ${BY_HAND}.`,
  unread: (why: string) => `${why} Nothing was applied. Read the right sheet and make a new version of the plan, ${BY_HAND}.`,
  rowsRefused: `Some rows of the timetable do not match the school, so nothing was applied. Correct them on the sheet and read it again, ${BY_HAND}.`,
  // What the Rahat team should know once it is applied.
  together: (what: readonly string[]) =>
    `Left out of the week, because one teacher takes these Sections together: ${what.join("; ")}. The school makes a teaching group for each, then sets its lessons.`,
  atOnce: (what: readonly string[]) =>
    `Left out of the week, because a Section has them at the same time as another subject, so each child takes one: ${what.join("; ")}. The school makes a teaching group for each, then sets its lessons.`,
  noSubject: (what: readonly string[]) =>
    `Left out of the week, because a row for the Section at the same time does not say its subject: ${what.join("; ")}. The school sets these lessons.`,
  someSections: (what: readonly string[]) =>
    `Left out of the week, because only some Sections of the Class have them on the timetable: ${what.join("; ")}. The school makes a teaching group for each, then sets its lessons.`,
  otherWay: (what: readonly string[]) =>
    `Left out of the week, because the school has set the subject up in another way or taken it off its list: ${what.join("; ")}. The school sets these lessons.`,
  noLessons: (sections: readonly string[]) =>
    `The timetable has no lessons for ${names(sections)}. Where the rest of a Class is on it, its other Sections have its subjects too, with no teacher yet.`,
  rowsLeft: (lines: readonly string[]) => `Left out of the week already when the sheet was read. ${lines.join(" ")}`,
  otherTimes: (period: string, inRahat: string, given: string) => `${period} rings from ${inRahat} in Rahat and from ${given} in the bell times. It stays as it is in Rahat.`,
  otherTeacher: (what: string, inRahat: string, onSheet: string) =>
    `${what} is taught by ${inRahat} in Who teaches what and by ${onSheet} on the timetable. The lessons are ${onSheet}'s, and Who teaches what stays as it is.`,
} as const;

/** What the school has already, from the day the week starts. */
export type TimetableHeld = {
  periods: readonly { id: string; name: string; startsAt: string; endsAt: string }[];
  rooms: UploadLists["rooms"];
  teachers: UploadLists["teachers"];
  sections: readonly (UploadLists["sections"][number] & { classId: string })[];
  /** The open teaching groups, `teacherIds` those who teach each from that day or later; `whole` for a Section taught as one class. */
  groups: readonly (UploadLists["groups"][number] & { whole: boolean })[];
  subjects: readonly { id: string; name: string; archived: boolean }[];
  classSubjects: readonly { classId: string; subjectId: string }[];
};

/** What to write, in this order. An id starting "new:" stands for a row not written yet. */
export type WeekToAdd = {
  periods: { id: string; name: string; startsAt: string; endsAt: string }[];
  rooms: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
  /** A subject its whole Class takes, with the teaching group each Section then has. */
  classSubjects: { classId: string; subjectId: string; groups: { id: string; sectionId: string }[] }[];
  lessons: UploadLesson[];
  teaching: { groupId: string; staffId: string }[];
  notes: string[];
  /** How a lesson's row is called: "Row 14", with its sheet where the case has several. */
  rowName: (row: number) => string;
};

type Sheets = readonly { title: string; proposal: TimetableProposal }[];
export type TimetableAnswer = { ok: true; week: WeekToAdd } | { ok: false; why: string };

type BellTime = { name: string; startsAt: string; endsAt: string };

/** The bell times as the Rahat team wrote them, by period; or what is wrong with them. */
function bellTimes(bell: unknown, onSheet: ReadonlySet<string>): Map<string, BellTime> | string {
  const times = new Map<string, BellTime>();
  if (bell === undefined) return times;
  if (!Array.isArray(bell)) return TIMETABLE_WORDS.bellShape;
  for (const entry of bell as unknown[]) {
    if (typeof entry !== "object" || entry === null || Object.keys(entry).length !== 3) return TIMETABLE_WORDS.bellShape;
    const { period, starts, ends } = entry as Record<string, unknown>;
    if (typeof period !== "string" || typeof starts !== "string" || typeof ends !== "string" || period.trim() === "") return TIMETABLE_WORDS.bellShape;
    const name = period.trim();
    const [from, to] = [checkTime(starts), checkTime(ends)];
    if (!from.ok || !to.ok) return TIMETABLE_WORDS.bellTime(name);
    if (!endsAfter(from.time, to.time)) return TIMETABLE_WORDS.bellEnds(name);
    const key = periodKey(name);
    if (times.has(key)) return TIMETABLE_WORDS.bellTwice(name);
    if (!onSheet.has(key)) return TIMETABLE_WORDS.bellUnknown(name);
    times.set(key, { name, startsAt: from.time, endsAt: to.time });
  }
  return times;
}

/** Lines that say the same, once each with every row they are for: "Rows 3 and 5: No Section is called ...". */
function rowLines(problems: readonly { sheet: string; row: number; words: string }[], several: boolean): string[] {
  const same = new Map<string, { sheet: string; words: string; rows: number[] }>();
  for (const { sheet, row, words } of problems) {
    const key = JSON.stringify([sheet, words]);
    const line = same.get(key) ?? { sheet, words, rows: [] };
    line.rows.push(row);
    same.set(key, line);
  }
  return [...same.values()].map((l) => `${l.rows.length === 1 ? "Row" : "Rows"} ${names(l.rows.map(String))}${several ? ` of "${l.sheet}"` : ""}: ${l.words}`);
}

/** Each sheet with a name of its own, since a school can hand over two of one name: "Timetable" and "Timetable (2)". */
function named(sheets: Sheets): Sheets {
  const used = new Set<string>();
  return sheets.map(({ title, proposal }) => {
    let name = title;
    for (let n = 2; used.has(name); n++) name = `${title} (${n})`;
    used.add(name);
    return { title: name, proposal };
  });
}

/** Why a lesson is left for the school to set. */
type Left = "otherWay" | "atOnce" | "noSubject" | "together" | "someSections";

/**
 * The week the plan's timetable sheets give this school. `bell` is what the
 * Rahat team wrote of the periods' times (undefined: nothing).
 */
export function timetableToAdd(given: Sheets, bell: unknown, held: TimetableHeld): TimetableAnswer {
  const sheets = named(given);
  const words = timetableCopy().upload;
  const several = sheets.length > 1;
  const sectionOf = sectionFinder(held.sections);

  /** "Mathematics (8-A)", as School set-up's template writes it, is Mathematics; any other bracket is part of the name. */
  const subjectName = (words: string) => {
    const [, name, inside] = words.match(/^(.*?)\s*\(([^()]*)\)$/) ?? [];
    return name && inside!.split(",").every((part) => sectionOf(part)) ? name : words;
  };
  // Every sheet's lessons under one heading, so the school's week is read as one.
  const lines = sheets.flatMap(({ title, proposal }) =>
    proposal.lessons.map((l) => ({ title, lesson: { ...l, subject: subjectName(l.subject) }, section: sectionOf(l.section) })),
  );
  const lineOf = (row: number) => lines[row - 2]!;
  // The rows the reading left out, where they say a Section the school has.
  const early = sheets.find(({ proposal }) => !proposal.leftOut && proposal.problems.some((p) => p.kind !== "twice"));
  if (early) return { ok: false, why: TIMETABLE_WORDS.readBefore(early.title) };
  const leftOut = sheets.flatMap(({ title, proposal }) =>
    (proposal.leftOut ?? []).flatMap((l) => {
      const section = l.section === null ? undefined : sectionOf(l.section);
      // On one sheet "1" and "P1" are one period, called as its lessons call it.
      const period = proposal.periods.find((p) => l.period !== null && periodKey(p) === periodKey(l.period)) ?? l.period;
      // An empty line of a printed sheet says neither subject nor teacher, and counts for nothing.
      return section && (l.subject !== null || l.teacher !== null) ? [{ title, section, day: l.day, period, subject: l.subject === null ? null : subjectName(l.subject) }] : [];
    }),
  );

  const sheetOf = new Map<string, string>();
  for (const { title, section } of [...lines, ...leftOut.filter((l) => l.subject !== null)]) {
    if (!section) continue;
    const before = sheetOf.get(section.id) ?? title;
    if (before !== title) return { ok: false, why: TIMETABLE_WORDS.sameSection(section.label, before, title) };
    sheetOf.set(section.id, title);
  }

  // The periods as the sheets write them: those with a lesson, and those only a row the reading left out names.
  const written = new Set(sheets.flatMap((s) => s.proposal.periods));
  const writtenLeftOut = sheets.flatMap((s) => (s.proposal.leftOut ?? []).flatMap((l) => l.period ?? []));
  const onSheets = new Set([...written, ...writtenLeftOut].map(periodKey));
  const times = bellTimes(bell, onSheets);
  if (typeof times === "string") return { ok: false, why: times };

  // The school's period a sheet means: by its name there, or the bell times' name for it. "1" can also be the school's P1,
  // Period 1 or Lesson 1: the one the bell times ring it with; else the one P1 or Period 1; else the one period with that
  // number, unless the sheets name that one as well, such as Activity 1. Undefined where it could be more than one.
  const inSchool = (words: string): TimetableHeld["periods"][number] | undefined => {
    const key = periodKey(words);
    const time = times.get(key);
    const only = (found: TimetableHeld["periods"]) => (found.length === 1 ? found[0] : undefined);
    const called = (name: string) => held.periods.find((p) => nameKey(p.name) === nameKey(name));
    const couldBe = held.periods.filter((p) => periodFinder([p])(words));
    // Lesson 1 rings when the bell times say it does, and otherwise when the school has it.
    const ringsWith = (p: TimetableHeld["periods"][number]) => {
      const other = (periodKey(p.name) !== key && times.get(periodKey(p.name))) || p;
      return time !== undefined && shortTime(other.startsAt) === time.startsAt && shortTime(other.endsAt) === time.endsAt;
    };
    const byNumber = only(couldBe);
    return (
      called(words) ??
      (time && called(time.name)) ??
      only(couldBe.filter(ringsWith)) ??
      only(couldBe.filter((p) => periodKey(p.name) === key)) ??
      (byNumber && !onSheets.has(periodKey(byNumber.name)) ? byNumber : undefined)
    );
  };
  const newPeriods: WeekToAdd["periods"] = [];
  const periodName = new Map<string, string>();
  const untimed = new Map<string, string>();
  for (const words of new Set([...written, ...writtenLeftOut])) {
    const key = periodKey(words);
    const time = times.get(key);
    const has = inSchool(words);
    const is = has ?? time;
    if (is) periodName.set(words, is.name);
    // A period with no lesson is not added, and needs no bell time.
    if (has || !written.has(words)) continue;
    if (!time) untimed.set(key, words);
    else if (!newPeriods.some((p) => p.id === `new:period|${key}`)) newPeriods.push({ id: `new:period|${key}`, ...time });
  }
  if (untimed.size > 0) return { ok: false, why: TIMETABLE_WORDS.bellNeeded([...untimed.values()]) };
  const cells = (l: ProposedLesson) => [String(l.day), periodName.get(l.period)!, l.section, l.subject, l.teacher, l.room ?? ""];
  const table = [UPLOAD_COLUMNS.map((c) => words.columns[c]), ...lines.map((l) => cells(l.lesson))];

  // What else the school does not have yet, found by reading the sheet: a name it cannot match is added, and the sheet read again.
  const newRooms: WeekToAdd["rooms"] = [];
  const newGroups = new Map<string, { id: string; label: string; section: TimetableHeld["sections"][number]; subjectKey: string }>();
  const tried = new Set<string>();
  const addSubject = (section: TimetableHeld["sections"][number], label: string) => {
    const id = `new:subject|${nameKey(label)}|${section.label}`;
    newGroups.set(id, { id, label, section, subjectKey: nameKey(label) });
  };
  // Upload from Excel reads "Science (Lab)" as Science where the school has Science; here it is a subject of its own, whatever the school has already.
  for (const { section, lesson } of lines) {
    const key = nameKey(lesson.subject);
    if (section && lesson.subject.endsWith(")") && !held.groups.some((g) => g.sectionIds.includes(section.id) && nameKey(g.label) === key)) addSubject(section, lesson.subject);
  }
  const groups = () => [...held.groups, ...[...newGroups.values()].map((g) => ({ id: g.id, label: g.label, sectionIds: [g.section.id], teacherIds: [], whole: true }))];
  // Each sheet was one file within the limit; together they may be more.
  const read = () =>
    readUploadedWeek(
      table,
      { periods: [...held.periods, ...newPeriods], sections: held.sections, groups: groups(), teachers: held.teachers, rooms: [...held.rooms, ...newRooms], lessons: [], staffNames: new Map() },
      undefined,
      undefined,
      table.length,
    );
  let reading = read();
  for (;;) {
    if (!reading.ok) return { ok: false, why: TIMETABLE_WORDS.unread(words.errors[reading.problem]) };
    const before = tried.size;
    for (const p of reading.problems) {
      if (p.kind !== "unknown") continue;
      const key = `${p.column}|${nameKey(p.words)}|${p.section ?? ""}`;
      if (tried.has(key)) continue;
      if (p.column === "room") {
        newRooms.push({ id: `new:${key}`, name: p.words });
      } else if (p.column === "subject") {
        addSubject(held.sections.find((s) => s.label === p.section)!, p.words);
      } else {
        continue;
      }
      tried.add(key);
    }
    if (tried.size === before) break;
    reading = read();
  }

  for (const [added, most] of [[newPeriods.map((p) => p.name), LONGEST.period], [newRooms.map((r) => r.name), LONGEST.room], [[...newGroups.values()].map((g) => g.label), LONGEST.subject]] as const) {
    const long = added.find((name) => name.length > most);
    if (long) return { ok: false, why: TIMETABLE_WORDS.tooLong(long, most) };
  }
  newPeriods.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (const [i, p] of newPeriods.entries()) {
    const other = overlapping(p, [...held.periods, ...newPeriods.slice(0, i)]);
    if (other) return { ok: false, why: TIMETABLE_WORDS.bellOverlaps(p.name, other.name) };
  }

  // One teacher in two Sections at once with one subject teaches them together; any other row that did not match stops the plan.
  const subjectOf = (row: number) => nameKey(lineOf(row).lesson.subject);
  const taughtTogether = new Set<number>();
  const unmatched: UploadProblem[] = [];
  for (const p of reading.problems) {
    if (p.kind === "teacherTwice" && subjectOf(p.row) === subjectOf(p.other)) taughtTogether.add(p.row).add(p.other);
    else unmatched.push(p);
  }
  if (unmatched.length > 0) {
    const named = unmatched.map((p) => {
      const { title, lesson } = lineOf(p.row);
      if (!("other" in p)) return { sheet: title, row: lesson.row, words: problemWords(p, words) };
      const other = lineOf(p.other);
      const elsewhere = other.title === title ? "" : ` Row ${other.lesson.row} is one of "${other.title}".`;
      return { sheet: title, row: lesson.row, words: `${problemWords({ ...p, other: other.lesson.row }, words)}${elsewhere}` };
    });
    return { ok: false, why: [TIMETABLE_WORDS.rowsRefused, ...rowLines(named, several)].join("\n") };
  }

  /** When a row is: its period, by the name it has in Rahat where the sheets write it two ways, and its day. */
  const when = (day: number | null, period: string | null) => (day === null || period === null ? null : `${periodName.get(period) ?? periodKey(period)}|${day}`);
  // Every row that says a Section: those the matched lessons came from, and those the reading left out, which are no lesson.
  const groupById = new Map(groups().map((g) => [g.id, g] as const));
  const lessonsRead = reading.sheet;
  const lessonAt = new Map(lessonsRead.map((l) => [l.row, l] as const));
  const all = [
    ...lines.map(({ lesson, section }, i) => ({ row: i + 2, section: section!, day: lesson.day, period: lesson.period, subject: lesson.subject })),
    ...leftOut.map((l) => ({ ...l, row: null })),
  ].map(({ row, section, day, period, subject }) => {
    const subjectKey = subject === null ? null : nameKey(subject);
    const time = when(day, period);
    const ofSubject = (g: { label: string; sectionIds: readonly string[] }) => g.sectionIds.includes(section.id) && nameKey(g.label) === subjectKey;
    const lesson = row === null ? undefined : lessonAt.get(row);
    // A row with no lesson of its own is of the one its teaching group has then, such as the one another Section of the group gave.
    const groupId = (lesson ?? lessonsRead.find((l) => time === when(lineOf(l.row).lesson.day, lineOf(l.row).lesson.period) && ofSubject(groupById.get(l.groupId)!)))?.groupId;
    return {
      row,
      lesson,
      section,
      subject,
      subjectKey,
      box: time && `${section.id}|${time}`,
      /** The Class and subject a new teaching group is of, null where the school has the group. */
      newFor: subjectKey !== null && !held.groups.some(ofSubject) ? `${section.classId}|${subjectKey}` : null,
      sharedAs: groupId === undefined ? null : `${groupId}|${time}`,
      /** A class of the whole Section; one the reading left out is that only where the school has it so. */
      whole: lesson ? groupById.get(lesson.groupId)!.whole : row === null ? held.groups.some((g) => g.whole && ofSubject(g)) : taughtTogether.has(row),
    };
  });
  type Row = (typeof all)[number];
  const by = (key: (r: Row) => string | null) => {
    const map = new Map<string, Row[]>();
    for (const r of all) {
      const k = key(r);
      if (k !== null) map.set(k, [...(map.get(k) ?? []), r]);
    }
    return map;
  };
  // What a Section has at one time: more than one subject with a whole-Section class among them means the children are split.
  const split = new Map<string | null, Left>();
  for (const [box, at] of by((r) => r.box)) {
    const subjects = new Set(at.map((r) => r.subjectKey));
    if (subjects.size > 1 && at.some((r) => r.whole)) split.set(box, subjects.size === 2 && subjects.has(null) ? "noSubject" : "atOnce");
  }
  const sectionsOfClass = new Map([...by((r) => (r.subject === null ? null : r.section.classId))].map(([id, of]) => [id, new Set(of.map((r) => r.section.id)).size] as const));
  const subjectHeld = (key: string) => held.subjects.find((s) => nameKey(s.name) === key && !s.archived) ?? held.subjects.find((s) => nameKey(s.name) === key);
  const leftWhole = new Map<string, Left>();
  for (const [key, of] of by((r) => r.newFor)) {
    const { section, subjectKey } = of[0]!;
    const has = subjectHeld(subjectKey!);
    const splitWhy = of.map((r) => split.get(r.box)).find((why) => why !== undefined);
    if (has && (has.archived || held.classSubjects.some((c) => c.classId === section.classId && c.subjectId === has.id))) leftWhole.set(key, "otherWay");
    else if (splitWhy) leftWhole.set(key, splitWhy);
    else if (new Set(of.map((r) => r.section.id)).size < sectionsOfClass.get(section.classId)!) leftWhole.set(key, "someSections");
  }
  const whyRowLeft = (r: Row): Left | null =>
    (r.newFor !== null && leftWhole.get(r.newFor)) || (split.get(r.box) ?? (r.row !== null && taughtTogether.has(r.row) ? "together" : null));
  // What a teaching group has at one time goes in for all its Sections and teachers, or for none.
  const shared = by((r) => r.sharedAs);
  const whyLeft = (r: Row): Left | null => whyRowLeft(r) ?? (r.sharedAs === null ? null : (shared.get(r.sharedAs)!.map(whyRowLeft).find((why) => why !== null) ?? null));
  const notes: string[] = [];
  for (const why of ["together", "atOnce", "noSubject", "someSections", "otherWay"] as const) {
    const of = new Map<string, { subject: string; sections: Set<string>; n: number }>();
    for (const r of all.filter((row) => row.row !== null && whyLeft(row) === why)) {
      const item = of.get(r.subjectKey!) ?? { subject: r.subject!, sections: new Set<string>(), n: 0 };
      item.sections.add(r.section.label);
      item.n += 1;
      of.set(r.subjectKey!, item);
    }
    if (of.size > 0) notes.push(TIMETABLE_WORDS[why]([...of.values()].map((i) => `${i.subject} in ${names([...i.sections])} (${rows(i.n)})`)));
  }

  const absent = held.sections.filter((s) => !sheetOf.has(s.id));
  if (absent.length > 0) notes.push(TIMETABLE_WORDS.noLessons(absent.map((s) => s.label)));

  const leftAtReading = sheets.flatMap(({ title, proposal }) =>
    proposal.problems.map((p) => ({ sheet: title, row: p.row, words: problemWords(p.kind === "day" ? { row: p.row, kind: "unknown", column: "day", words: p.words } : p, words) })),
  );
  if (leftAtReading.length > 0) notes.push(TIMETABLE_WORDS.rowsLeft(rowLines(leftAtReading, several)));

  const lessons = all.filter((r) => r.lesson && whyLeft(r) === null).map((r) => r.lesson!);
  const usedIds = new Set(lessons.flatMap((l) => [l.groupId, l.roomId]));
  const usedGroups = [...newGroups.values()].filter((g) => usedIds.has(g.id));

  // The subjects each Class takes, from the lessons that go in.
  const newSubjects = new Map<string, { id: string; name: string }>();
  const classSubjects = new Map<string, WeekToAdd["classSubjects"][number]>();
  for (const g of usedGroups) {
    let subjectId = subjectHeld(g.subjectKey)?.id;
    if (subjectId === undefined) {
      const subject = newSubjects.get(g.subjectKey) ?? { id: `new:subject:${g.subjectKey}`, name: g.label };
      newSubjects.set(g.subjectKey, subject);
      subjectId = subject.id;
    }
    const key = `${g.section.classId}|${subjectId}`;
    const taken = classSubjects.get(key) ?? { classId: g.section.classId, subjectId, groups: [] };
    taken.groups.push({ id: g.id, sectionId: g.section.id });
    classSubjects.set(key, taken);
  }

  // Who teaches what, from the lessons; a teaching group that has a teacher already keeps the ones it has.
  const teaching: WeekToAdd["teaching"] = [];
  const nameOf = (id: string) => held.teachers.find((t) => t.id === id)?.name ?? "someone else";
  for (const groupId of new Set(lessons.map((l) => l.groupId))) {
    const onSheet = [...new Set(lessons.filter((l) => l.groupId === groupId).map((l) => l.staffId))];
    const group = held.groups.find((g) => g.id === groupId);
    if (!group || group.teacherIds.length === 0) teaching.push(...onSheet.map((staffId) => ({ groupId, staffId })));
    else if (onSheet.some((id) => !group.teacherIds.includes(id))) {
      const sections = group.sectionIds.map((id) => held.sections.find((s) => s.id === id)?.label ?? "");
      notes.push(TIMETABLE_WORDS.otherTeacher(`${group.label} in ${names(sections)}`, names(group.teacherIds.map(nameOf)), names(onSheet.map(nameOf))));
    }
  }

  // A period the school has keeps its times. One bell time can be of two, the school's P1 and its Period 1; and two of one.
  const otherTimes = new Set<string>();
  for (const [key, time] of times) {
    for (const id of new Set(lessons.filter((l) => periodKey(lineOf(l.row).lesson.period) === key).map((l) => l.periodId))) {
      const has = held.periods.find((p) => p.id === id);
      if (has && (shortTime(has.startsAt) !== time.startsAt || shortTime(has.endsAt) !== time.endsAt)) {
        otherTimes.add(TIMETABLE_WORDS.otherTimes(has.name, `${shortTime(has.startsAt)} to ${shortTime(has.endsAt)}`, `${time.startsAt} to ${time.endsAt}`));
      }
    }
  }
  notes.push(...otherTimes);

  return {
    ok: true,
    week: {
      periods: lessons.length > 0 ? newPeriods : [],
      rooms: newRooms.filter((r) => usedIds.has(r.id)),
      subjects: [...newSubjects.values()],
      classSubjects: [...classSubjects.values()],
      lessons,
      teaching,
      notes,
      rowName: (row) => `Row ${lineOf(row).lesson.row}${several ? ` of "${lineOf(row).title}"` : ""}`,
    },
  };
}
