"use server";

/**
 * School set-up › Timetable, Upload from Excel (docs/timetable.md): the
 * admin downloads a template, fills in one row a lesson, and uploads it.
 * checkTimetableUpload reads the file and says which rows match and which do
 * not; saveTimetableUpload reads the same file again, saves nothing unless
 * every row matches, and then replaces the week with the file in one call,
 * replace_timetable() (migration 20261209190000), so it takes all of it or
 * none. Uploading the week the school already has is the owner's decision 2
 * (15 November 2026); a new upload replacing the year's timetable, from the
 * day it is saved, with an exam day's temporary change left as it is, is the
 * owner's pick for audit F-157 (5 December 2026).
 *
 * The matching is lib/timetable/upload.ts. The database's guard
 * (lessons_guard, 20261115060000) still decides clashes between the file's
 * own rows and with substitutions arranged, and replace_timetable() raises
 * its refusal again with the sheet's row. Every action re-checks who is
 * asking (gateTimetable, which re-reads the user) and writes as them: the
 * admin, or the Timetable in Charge for their Classes only (audit F-250),
 * whose file may name only their Sections and replaces only their groups.
 */

import { revalidatePath } from "next/cache";
import { gateTimetable, type TimetableActor } from "@/app/[school]/admin/action-gate";
import { groupIsMine } from "@/lib/timetable/holder";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { readSectionsWithLabels } from "@/app/[school]/admin/structure-reads";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { readAssignments, readGroups, readGroupSections } from "@/app/[school]/admin/teaching/read";
import { readLessons, readPeriods, readStaffNames } from "@/app/[school]/admin/timetable/read";
import { timetableCopy } from "@/app/[school]/admin/timetable/copy";
import { cellWords, eachCsvRow, openWorkbook } from "@/lib/documents/reading/sheet";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { readSchoolSettings } from "@/lib/settings/read";
import { DEFAULT_TERMS, termsFor, type Terms } from "@/lib/terms";
import {
  markTemporary,
  readUploadedWeek,
  UPLOAD_COLUMNS,
  UPLOAD_MAX_BYTES,
  UPLOAD_MAX_ROWS,
  type UploadLists,
  type UploadProblem,
} from "@/lib/timetable/upload";
import { changeDay } from "@/lib/timetable/week";

/** Enough columns for the six and a few of the school's own notes beside them. */
const MAX_COLUMNS = 20;

type Refusal = { ok: false; error: string };

export type UploadCheck =
  | { ok: true; ready: number; alreadySet: number; ending: number; left: number; held: number; problems: { row: number; words: string }[] }
  | Refusal;

export type UploadSaved = { ok: true; saved: number; alreadySet: number; ended: number } | Refusal;

export type TemplateFile = { ok: true; name: string; base64: string } | Refusal;

/** The words of the upload panel, in the school's own words for Class and Section. */
function words(terms: Terms = DEFAULT_TERMS) {
  return timetableCopy(terms).upload;
}

/** The school's words for Class and Section; the usual ones when its settings cannot be read. */
async function termsOf(actor: AdminActor): Promise<Terms> {
  try {
    return termsFor(await readSchoolSettings(actor.supabase, actor.schoolId));
  } catch {
    return DEFAULT_TERMS;
  }
}

type Words = ReturnType<typeof words>;

function problemWords(p: UploadProblem, w: Words): string {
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

/** The file's first visible sheet (or the CSV) as rows of words, or why it cannot be read. */
async function rowsOf(file: unknown, w: Words): Promise<{ ok: true; rows: string[][] } | Refusal> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: w.errors.noFile };
  if (file.size > UPLOAD_MAX_BYTES) return { ok: false, error: w.errors.tooBig };
  const name = file.name.toLowerCase();
  if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) return { ok: false, error: w.errors.notASheet };
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Rows are kept, blank ones too so each keeps its number, until there are
  // more filled ones than any week with its headings and a title above them
  // (readUploadedWeek then says the file has too many).
  const rows: string[][] = [];
  let filled = 0;
  const keep = (cells: string[]) => {
    if (filled > UPLOAD_MAX_ROWS + 10) return false;
    rows.push(cells);
    if (cells.some((c) => c.trim() !== "")) filled += 1;
    return true;
  };
  if (name.endsWith(".csv")) {
    const read = eachCsvRow(bytes, (row) => {
      keep(row.slice(0, MAX_COLUMNS));
    });
    return read ? { ok: true, rows } : { ok: false, error: w.errors.unreadable };
  }
  const workbook = await openWorkbook(bytes);
  const sheet = workbook?.worksheets.find((ws) => ws.state === "visible");
  if (!sheet) return { ok: false, error: w.errors.unreadable };
  const width = Math.min(sheet.columnCount, MAX_COLUMNS);
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= width; c++) cells.push(cellWords(row.getCell(c).value));
    if (!keep(cells)) break;
  }
  return { ok: true, rows };
}

/** The session and the day its week changes from, while it has not ended. */
async function sessionDay(supabase: AdminActor["supabase"], schoolId: string, sessionId: string, w: Words) {
  const session = await supabase
    .from("academic_sessions")
    .select("id, name, starts_on, ends_on")
    .eq("school_id", schoolId)
    .eq("id", sessionId)
    .maybeSingle();
  if (session.error) return { ok: false as const, error: COULDNT_REACH };
  if (!session.data) return { ok: false as const, error: w.errors.changed };
  const day = changeDay(todayInIndia(), { startsOn: session.data.starts_on, endsOn: session.data.ends_on });
  if (!day) return { ok: false as const, error: timetableCopy().week.ended(session.data.name) };
  return { ok: true as const, day, name: session.data.name, endsOn: session.data.ends_on };
}

/** Every row of a read that answers a page at a time, as PostgREST does (at most 1,000 a request). Throws on a failed read. */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let at = 0; ; at += 1000) {
    const got = await page(at, at + 999);
    if (got.error) throw new Error("timetable upload lists");
    const data = got.data ?? [];
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

/**
 * The school's names the file is matched against, read as whoever uploads.
 * For the Timetable in Charge (`mine`, their Sections) the week weighed is
 * only their groups', which is all replace_timetable() replaces. Throws on a
 * failed read.
 */
async function listsFor(
  supabase: AdminActor["supabase"],
  schoolId: string,
  sessionId: string,
  day: string,
  sessionEnd: string,
  mine: ReadonlySet<string> | null,
): Promise<UploadLists> {
  // Read by school and session, never by a list of ids, which a large school's would not fit in a request.
  const [periods, sections, groups, groupSections, assignments, staffRes, kindsRes, roomsRes, subjectsRes, names, lessons, oneTimeRows, plans, notices] = await Promise.all([
    readPeriods(supabase, schoolId, sessionId),
    readSectionsWithLabels(supabase, schoolId, sessionId),
    readGroups(supabase, schoolId, sessionId),
    readGroupSections(supabase, schoolId, sessionId),
    readAssignments(supabase, schoolId),
    // A leaving teacher is still named until her last day, so her rows match and her lessons stay to that day.
    supabase.from("staff").select("id, full_name, email, kind_id, role, left_on").eq("school_id", schoolId).or(`left_on.is.null,left_on.gte.${day}`),
    supabase.from("staff_kinds").select("id, no_sign_in").eq("school_id", schoolId),
    supabase.from("rooms").select("id, name").eq("school_id", schoolId),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    readStaffNames(supabase, schoolId),
    // Every lesson of the session, ended ones too: a lesson taken up again after a pause is told apart by them.
    readLessons(supabase, schoolId, sessionId, "0001-01-01"),
    // The lessons marked one-time (an exam or event day's), and the colleagues' lessons a long leave's plan made: the
    // temporary changes a new upload leaves on their own days, told by what recorded them and never by their dates.
    // Each read is paged, since a request answers at most 1,000 rows and the plan tables hold every session's.
    allPages((from, to) => supabase.from("lessons").select("id").eq("school_id", schoolId).eq("session_id", sessionId).eq("one_time", true).order("id").range(from, to)),
    // The Timetable in Charge cannot read these tables, which show a teacher only their own rows, so they ask the two
    // functions made for this check; the admin reads the tables, as before.
    allPages((from, to) =>
      mine === null
        ? supabase.from("leave_plan_changes").select("staff_id, teaching_group_id, from_on, to_on, ended_on, lesson_ids").eq("school_id", schoolId).eq("kind", "group").order("id").range(from, to)
        : supabase.rpc("timetable_leave_plans", { p_school: schoolId }).order("id").range(from, to),
    ),
    // The classes a leaving teacher's notice plan handed on, which stay while the file still names her for that box.
    allPages((from, to) =>
      mine === null
        ? supabase
            .from("notice_plan_changes")
            .select("leaver_id, staff_id, teaching_group_id, from_on, made_lessons, whole_lessons")
            .eq("school_id", schoolId)
            .eq("kind", "group")
            .order("id")
            .range(from, to)
        : supabase.rpc("timetable_notice_plans", { p_school: schoolId }).order("id").range(from, to),
    ),
  ]);
  if (staffRes.error || kindsRes.error || roomsRes.error || subjectsRes.error) throw new Error("timetable upload lists");

  const open = groups.filter((g) => g.closed_on === null || g.closed_on > day);
  const subjectName = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name] as const));
  // Each group's teachers on the day, from Who teaches what (an assignment holds from its first day through its last).
  const teachersOf = new Map<string, Set<string>>();
  for (const a of assignments) {
    if (a.valid_from > day || (a.valid_to !== null && a.valid_to < day)) continue;
    const set = teachersOf.get(a.teaching_group_id) ?? new Set<string>();
    set.add(a.staff_id);
    teachersOf.set(a.teaching_group_id, set);
  }

  const oneTime = new Set(oneTimeRows.map((l) => l.id));
  const leftOn = new Map((staffRes.data ?? []).map((s) => [s.id, s.left_on] as const));
  const signsIn = new Set((kindsRes.data ?? []).filter((k) => !k.no_sign_in).map((k) => k.id));
  // Temporary changes are told apart by every lesson of the session and every plan, whoever's.
  const week = markTemporary(
    lessons.map((l) => ({ ...l, one_time: oneTime.has(l.id) })),
    day,
    plans,
    notices,
  );
  return {
    periods: periods.map((p) => ({ id: p.id, name: p.name })),
    sections: sections.map((s) => ({ id: s.id, label: s.label, className: s.className, name: s.name })),
    // A whole-Section group is its subject; a group the school made is named.
    groups: open.map((g) => ({
      id: g.id,
      label: g.kind === "whole_section" || !g.name ? (subjectName.get(g.subject_id) ?? "") : g.name,
      sectionIds: groupSections.filter((gs) => gs.teaching_group_id === g.id).map((gs) => gs.section_id),
      teacherIds: [...(teachersOf.get(g.id) ?? [])],
    })),
    teachers: (staffRes.data ?? [])
      .filter((s) => s.role !== "admin" && s.kind_id !== null && signsIn.has(s.kind_id))
      .map((s) => ({ id: s.id, name: s.full_name ?? s.email ?? "", email: s.email })),
    rooms: roomsRes.data ?? [],
    // The whole week, whoever's: every temporary change holds its box against a new row, as replace_timetable() has it.
    lessons: week,
    leftOn,
    sessionEnd,
    day,
    groupInfo: new Map(groups.map((g) => [g.id, { whole: g.kind === "whole_section", sections: groupSections.filter((gs) => gs.teaching_group_id === g.id).map((gs) => gs.section_id) }] as const)),
    staffNames: names,
    ...(mine === null ? {} : { mine }),
  };
}

type Read = { ok: true; day: string; reading: Extract<ReturnType<typeof readUploadedWeek>, { ok: true }> } | Refusal;

async function readTheFile(actor: TimetableActor, sessionId: string, form: FormData, w: Words, terms: Terms): Promise<Read> {
  const when = await sessionDay(actor.supabase, actor.schoolId, sessionId, w);
  if (!when.ok) return when;
  const rows = await rowsOf(form.get("file"), w);
  if (!rows.ok) return rows;
  let lists: UploadLists;
  try {
    lists = await listsFor(actor.supabase, actor.schoolId, sessionId, when.day, when.endsOn, actor.sections);
  } catch (error) {
    console.error("[upload-timetable] reading the school's lists failed:", error);
    return { ok: false, error: COULDNT_REACH };
  }
  const reading = readUploadedWeek(rows.rows, lists, terms.Section, terms.Class);
  if (!reading.ok) return { ok: false, error: w.errors[reading.problem] };
  return { ok: true, day: when.day, reading };
}

export async function checkTimetableUpload(slug: string, sessionId: string, form: FormData): Promise<UploadCheck> {
  if (!isUuid(sessionId ?? "")) return { ok: false, error: words().errors.changed };
  const gate = await gateTimetable(slug);
  if (!gate.ok) return gate;
  const terms = await termsOf(gate.actor);
  const w = words(terms);
  const read = await readTheFile(gate.actor, sessionId, form, w, terms);
  if (!read.ok) return read;
  const { reading } = read;
  return {
    ok: true,
    ready: reading.lessons.length,
    alreadySet: reading.alreadySet,
    ending: reading.ending,
    left: reading.left,
    held: reading.held,
    problems: reading.problems.map((p) => ({ row: p.row, words: problemWords(p, w) })),
  };
}

/** The guard's refusal of one lesson of the insert, in the words the Section's week uses. */
function clashWords(error: { code?: string; message?: string; hint?: string }): string | null {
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

/** What replace_timetable() answers it did. */
type ReplaceDone = { from: string; added: number; already_set: number; held: number; carried_on: number; kept: number; ended: number; removed: number; called_off: number };

/** replace_timetable()'s refusal in the upload's words: a clash names the sheet's row ("... (row 14)"). */
function replaceRefusal(error: { code?: string; message?: string; hint?: string }, w: Words): string {
  const row = Number(error.message?.match(/\(row (\d+)\)/)?.[1] ?? NaN);
  const why = clashWords(error);
  if (why && Number.isInteger(row)) return w.errors.clash(row, why);
  switch (error.hint) {
    case "timetable_cover_on_record":
      return w.errors.coverOnRecord;
    case "timetable_not_yours":
      if (Number.isInteger(row)) return w.errors.notYours(row);
      break;
    case "timetable_session_ended":
    case "timetable_changed":
      return w.errors.changed;
    case "not_admin":
      return timetableCopy().holder.notTimetable;
  }
  if (why) return w.errors.changed;
  console.error("[upload-timetable] replace failed:", error);
  return ADMIN_COPY.refusals.tryAgain;
}

export async function saveTimetableUpload(slug: string, sessionId: string, form: FormData): Promise<UploadSaved> {
  if (!isUuid(sessionId ?? "")) return { ok: false, error: words().errors.changed };
  const gate = await gateTimetable(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const terms = await termsOf(actor);
  const w = words(terms);
  const read = await readTheFile(actor, sessionId, form, w, terms);
  if (!read.ok) return read;
  const { reading } = read;
  // The file is checked again here: a row that stopped matching since saves nothing.
  if (reading.problems.length > 0) return { ok: false, error: w.fixFirst(reading.problems.length) };
  if (reading.lessons.length === 0 && reading.ending === 0) return { ok: false, error: reading.held > 0 ? w.nothingCanChange : w.nothingNew };

  // The whole sheet goes in one call: the week from that day becomes the file.
  const replaced = await actor.supabase.rpc("replace_timetable", {
    p_school: actor.schoolId,
    p_session: sessionId,
    p_lessons: reading.sheet.map((l) => ({
      row: l.row,
      group_id: l.groupId,
      period_id: l.periodId,
      weekday: l.weekday,
      staff_id: l.staffId,
      room_id: l.roomId,
    })),
  });
  if (replaced.error) return { ok: false, error: replaceRefusal(replaced.error, w) };
  const done = replaced.data as ReplaceDone;

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "academic_session",
    entityId: sessionId,
    action: "timetable.uploaded",
    payload: {
      replaced: true,
      valid_from: done.from,
      added: done.added,
      already_set: done.already_set,
      carried_on: done.carried_on,
      held: done.held,
      ended: done.ended,
      removed: done.removed,
      called_off: done.called_off,
    },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, saved: done.added + done.carried_on, alreadySet: done.already_set - done.carried_on, ended: done.ended + done.removed };
}

/**
 * The template: a "Week" sheet with the six headings, and a "Lists" sheet of
 * the school's periods, Sections, subjects (with the Sections each is taught
 * to), teachers and rooms, written as Rahat matches them.
 */
export async function timetableTemplate(slug: string, sessionId: string): Promise<TemplateFile> {
  if (!isUuid(sessionId ?? "")) return { ok: false, error: words().errors.changed };
  const gate = await gateTimetable(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const terms = await termsOf(actor);
  const w = words(terms);
  const when = await sessionDay(actor.supabase, actor.schoolId, sessionId, w);
  if (!when.ok) return when;
  let lists: UploadLists;
  try {
    lists = await listsFor(actor.supabase, actor.schoolId, sessionId, when.day, when.endsOn, actor.sections);
  } catch (error) {
    console.error("[upload-timetable] reading the school's lists failed:", error);
    return { ok: false, error: COULDNT_REACH };
  }
  // The Timetable in Charge's template lists only their Sections and the subjects taught to them.
  const mine = actor.sections;
  const sections = mine === null ? lists.sections : lists.sections.filter((s) => mine.has(s.id));
  const groups = mine === null ? lists.groups : lists.groups.filter((g) => groupIsMine(g.sectionIds, mine));

  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  book.creator = "Rahat";
  const week = book.addWorksheet(w.weekSheet, { views: [{ state: "frozen", ySplit: 1 }] });
  week.columns = UPLOAD_COLUMNS.map((c) => ({ header: w.columns[c], key: c, width: c === "teacher" ? 28 : 16 }));
  week.getRow(1).font = { bold: true };
  // Every cell is text, so "1" stays a period's name and "4-A" never turns into a date.
  for (let c = 1; c <= UPLOAD_COLUMNS.length; c++) week.getColumn(c).numFmt = "@";

  const listsSheet = book.addWorksheet(w.listsSheet);
  const sectionLabel = new Map(lists.sections.map((s) => [s.id, s.label] as const));
  const columns: string[][] = [
    [w.columns.day, ...timetableCopy(terms).week.days],
    [w.columns.period, ...lists.periods.map((p) => p.name)],
    [w.columns.section, ...sections.map((s) => s.label)],
    [
      w.columns.subject,
      ...groups
        .map((g) => `${g.label} (${g.sectionIds.map((id) => sectionLabel.get(id) ?? "").filter(Boolean).join(", ")})`)
        .sort((a, b) => a.localeCompare(b)),
    ],
    [w.columns.teacher, ...lists.teachers.map((t) => (t.email ? `${t.name} (${t.email})` : t.name)).sort((a, b) => a.localeCompare(b))],
    [w.columns.room, ...lists.rooms.map((r) => r.name).sort((a, b) => a.localeCompare(b))],
  ];
  columns.forEach((list, c) => {
    listsSheet.getColumn(c + 1).width = c === 3 || c === 4 ? 36 : 16;
    list.forEach((value, r) => {
      // A plain string: Excel shows it as text and never runs it, even one starting with "=".
      listsSheet.getCell(r + 1, c + 1).value = value;
    });
  });
  listsSheet.getRow(1).font = { bold: true };

  const buffer = await book.xlsx.writeBuffer();
  return { ok: true, name: w.templateName(when.name), base64: Buffer.from(buffer as ArrayBuffer).toString("base64") };
}
