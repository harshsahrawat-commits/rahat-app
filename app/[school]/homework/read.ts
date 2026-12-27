/**
 * The reads behind Homework (the owner, 22 December 2026): the classes the
 * signed-in person sets homework for, what is due in them, one piece to
 * change and the children it is for; and the same homework as a child's page
 * and Your Class show it.
 *
 * Who sees what is the database's answer: groups_i_set_homework() names the
 * classes (those the person teaches, and one whose lesson they take today as
 * its substitute), and the read rule on homework hands back only the pieces
 * the person may read. A failed read throws (readData), so a page never shows
 * an empty list for a read that failed (#75).
 *
 * Server-only.
 */

import { compareRoll } from "@/lib/attendance/register";
import { addDays, type DatedCalendar } from "@/lib/calendar/days";
import type { HomeworkItem } from "@/lib/homework/by-day";
import { dueDays, type DueDays } from "@/lib/homework/due-days";
import { HOMEWORK_PAST_DAYS } from "@/lib/homework/rules";
import { handedInOf, homeworkFilesOf, type HandedIn } from "@/lib/parent/homework";
import { idBatches } from "@/lib/requests/read";
import { isAdminRole } from "@/lib/roles";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { inPieces } from "../cover/read";
import { describeGroups, type MarkGroup } from "../marks/read";

/** A class to set homework for: "Hindi, 4-A", with the days it can be due on; no days once its year is over. */
export type HomeworkClass = { id: string; label: string; days: DueDays };

/** A piece under its class's label, "Hindi, 4-A"; `fileId` is the upload behind each worksheet, which a change names to keep it. */
export type HomeworkPiece = HomeworkItem & { groupId: string; files: { id: string; name: string; fileId: string }[] };

/** Where a member of staff opens a worksheet. */
export const staffHomeworkFile = (fileId: string) => `/api/homework/files/${fileId}`;

/** What a family handed in as staff read it: when, and the files to open. */
const handedInForStaff = (h: HandedIn | null): HomeworkItem["handedIn"] =>
  h && { at: h.at, changedAt: h.changedAt, files: h.files.map((f) => ({ id: f.fileId, name: f.name })) };

/** The setter's name, where the database has none to give. */
const SOMEONE = "a teacher";

const COLUMNS = "id, teaching_group_id, body, due_on, set_by, created_at, changed_at, setter:staff!homework_set_by_school_id_fkey(full_name), files:homework_files(id, file_id, name, position)";

type Row = {
  id: string;
  teaching_group_id: string;
  body: string;
  due_on: string;
  set_by: string;
  created_at: string;
  changed_at: string | null;
  setter: { full_name: string | null } | null;
  /** Those on it now: the read rule leaves out what was taken off. */
  files: { id: string; file_id: string; name: string; position: number }[];
};

function piece(row: Row, label: string, staffId: string): HomeworkPiece {
  return {
    id: row.id,
    groupId: row.teaching_group_id,
    title: label,
    body: row.body,
    dueOn: row.due_on,
    setBy: row.set_by === staffId ? null : (row.setter?.full_name ?? SOMEONE),
    setAt: row.created_at,
    changedAt: row.changed_at,
    files: [...row.files].sort((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name, fileId: f.file_id })),
  };
}

/** The classes with the days each can have homework due on, from its own year's calendar. */
async function withDays(
  actor: StaffActor,
  groups: readonly MarkGroup[],
  calendars: readonly DatedCalendar[],
  today: string,
): Promise<HomeworkClass[]> {
  if (groups.length === 0) return [];
  const years =
    readData(
      await actor.supabase
        .from("academic_sessions")
        .select("id, starts_on, ends_on")
        .eq("school_id", actor.schoolId)
        .in("id", [...new Set(groups.map((g) => g.sessionId))]),
    ) ?? [];
  return groups.flatMap((g) => {
    const y = years.find((s) => s.id === g.sessionId);
    const calendar = y ? calendars.find((c) => c.startsOn === y.starts_on && c.endsOn === y.ends_on) : undefined;
    return calendar ? [{ id: g.id, label: g.label, days: dueDays(calendar, g.classLevelIds[0] ?? null, today) }] : [];
  });
}

/** The classes whose homework the signed-in person sets today, in the school's order. */
export async function readHomeworkClasses(actor: StaffActor, calendars: readonly DatedCalendar[], today: string): Promise<HomeworkClass[]> {
  const ids = readData(await actor.supabase.rpc("groups_i_set_homework")) ?? [];
  return withDays(actor, await describeGroups(actor, ids), calendars, today);
}

/**
 * Whether the person sets homework for some class of this school today, for
 * the side menu, which asks on every page and needs no list.
 * groups_i_set_homework() answers for every school the person works at, so it
 * is asked of this school's classes; one found here answers.
 */
export async function setsHomeworkAt(supabase: StaffActor["supabase"], schoolId: string): Promise<boolean> {
  const anywhere = readData(await supabase.rpc("groups_i_set_homework")) ?? [];
  if (anywhere.length === 0) return false;
  const found = await Promise.all(
    inPieces(anywhere).map(async (ids) => readData(await supabase.from("teaching_groups").select("id").eq("school_id", schoolId).in("id", ids).limit(1)) ?? []),
  );
  return found.some((rows) => rows.length > 0);
}

/** What those classes have been set, from 30 days back onwards: by due day, and within a day in the classes' order. */
export async function readHomework(
  actor: StaffActor,
  classes: readonly { id: string; label: string }[],
  today: string,
): Promise<HomeworkPiece[]> {
  if (classes.length === 0) return [];
  const label = new Map(classes.map((c) => [c.id, c.label] as const));
  const place = new Map(classes.map((c, i) => [c.id, i] as const));
  const rows =
    readData(
      await actor.supabase
        .from("homework")
        .select(COLUMNS)
        .eq("school_id", actor.schoolId)
        .in("teaching_group_id", [...label.keys()])
        .gte("due_on", addDays(today, -HOMEWORK_PAST_DAYS))
        .order("due_on")
        .order("created_at"),
    ) ?? [];
  return rows
    .map((r) => piece(r, label.get(r.teaching_group_id) ?? "", actor.staffId))
    .sort(
      (a, b) =>
        a.dueOn.localeCompare(b.dueOn) || (place.get(a.groupId) ?? 0) - (place.get(b.groupId) ?? 0) || a.setAt.localeCompare(b.setAt),
    );
}

/** Everything the teachers of one Section set for it, for its Class teacher in Your Class: every class that draws on the Section. */
export async function readSectionHomework(actor: StaffActor, sectionId: string, today: string): Promise<HomeworkPiece[]> {
  const links =
    readData(
      await actor.supabase
        .from("teaching_group_sections")
        .select("teaching_group_id")
        .eq("school_id", actor.schoolId)
        .eq("section_id", sectionId),
    ) ?? [];
  // A class closed since keeps its homework, so it is named too.
  return readHomework(actor, await describeGroups(actor, links.map((l) => l.teaching_group_id), { closedToo: true }), today);
}

/**
 * One child's homework, as his family reads it, for his page on the staff
 * side: only of the classes whose homework the person may read
 * (child_homework()), what the family handed in for each (child_handed_in()),
 * and whether the person may change each piece, as change_homework() asks
 * again.
 */
export async function readChildHomework(actor: StaffActor, studentId: string): Promise<(HomeworkItem & { mayChange: boolean })[]> {
  const rows = readData(await actor.supabase.rpc("child_homework", { stu: studentId })) ?? [];
  if (rows.length === 0) return [];
  const [own, mine, handedIn] = await Promise.all([
    // In batches: a read names every id in its address, and an address of about 205 ids is refused.
    Promise.all(
      idBatches(rows.map((r) => r.homework_id)).map((ids) =>
        actor.supabase.from("homework").select("id, teaching_group_id, set_by").eq("school_id", actor.schoolId).in("id", ids).then(readData),
      ),
    ),
    actor.supabase.rpc("groups_i_set_homework").then(readData),
    actor.supabase.rpc("child_handed_in", { stu: studentId }).then(readData),
  ]);
  const given = new Map((handedIn ?? []).map((h) => [h.homework_id, h] as const));
  const of = new Map(own.flatMap((batch) => batch ?? []).map((h) => [h.id, h] as const));
  return rows.map((r) => {
    const h = of.get(r.homework_id);
    return {
      id: r.homework_id,
      title: r.subject,
      body: r.body,
      dueOn: r.due_on,
      setBy: h?.set_by === actor.staffId ? null : (r.set_by_name ?? SOMEONE),
      setAt: r.set_at,
      changedAt: r.changed_at,
      notDoneAt: r.not_done_at,
      files: homeworkFilesOf(r.files).map((f) => ({ id: f.fileId, name: f.name })),
      handedIn: handedInForStaff(handedInOf(given.get(r.homework_id))),
      mayChange: isAdminRole(actor.role) || (h !== undefined && (mine ?? []).includes(h.teaching_group_id)),
    };
  });
}

/**
 * One piece the person may change, with its class: a teacher of the class,
 * its substitute today, or the school's admin, as change_homework() asks
 * again. Null for anyone else, also someone who may only read it.
 */
export async function readHomeworkToChange(
  actor: StaffActor,
  homeworkId: string,
  calendars: readonly DatedCalendar[],
  today: string,
): Promise<{ piece: HomeworkPiece; of: HomeworkClass } | null> {
  const row = readData(
    await actor.supabase.from("homework").select(COLUMNS).eq("school_id", actor.schoolId).eq("id", homeworkId).maybeSingle(),
  );
  if (!row) return null;
  const mine = readData(await actor.supabase.rpc("groups_i_set_homework")) ?? [];
  if (!mine.includes(row.teaching_group_id) && !isAdminRole(actor.role)) return null;
  // A class closed since keeps its homework, so it is named too.
  const [of] = await withDays(actor, await describeGroups(actor, [row.teaching_group_id], { closedToo: true }), calendars, today);
  if (!of) return null;
  return { piece: piece(row, of.label, actor.staffId), of };
}

/** A child a piece is for, whether its teacher marked that it was not done, and what the family handed in through Rahat; null there never means missing. */
export type HomeworkChild = { id: string; name: string; rollNo: string | null; notDone: boolean; handedIn: HomeworkItem["handedIn"] };

/** The children one piece is for, as the attendance register is called, for whoever may change it; nobody else is answered (homework_class(), homework_class_handed_in()). */
export async function readHomeworkChildren(actor: StaffActor, homeworkId: string): Promise<HomeworkChild[]> {
  const [children, handedIn] = await Promise.all([
    actor.supabase.rpc("homework_class", { p_homework: homeworkId }).then(readData),
    actor.supabase.rpc("homework_class_handed_in", { p_homework: homeworkId }).then(readData),
  ]);
  const given = new Map((handedIn ?? []).map((h) => [h.student_id, h] as const));
  return (children ?? [])
    .map((r) => ({
      id: r.student_id,
      name: r.full_name,
      rollNo: r.roll_no,
      notDone: r.not_done_at !== null,
      handedIn: handedInForStaff(handedInOf(given.get(r.student_id))),
    }))
    .sort(compareRoll);
}
