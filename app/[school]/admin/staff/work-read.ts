/**
 * What each member of staff does, in words, for the Staff list's one line and
 * a person's own page (#225): the groups they teach ("Mathematics, 8-A"), the
 * Section they are Class teacher of, and their other responsibilities with
 * where they apply ("In charge of a part of the school: Class I to Class V").
 * Both views read the same assignments, so a change made on one shows on the
 * other (the owner: "A change in one shows in the other").
 *
 * Server-only. Reads only the groups, Sections, Classes and subjects the
 * assignments name, in batches, so a large school's history never meets the
 * 1,000-row cap of one request. A failed read throws (readData).
 */

import { sectionLabel } from "@/lib/school/labels";
import { oneClassNamed } from "@/lib/school/presets";
import { isBuiltInResponsibility } from "@/lib/school/responsibilities";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { andList } from "../subjects/copy";
import { todayInIndia } from "../subjects/logic";
import { readAssignments, type AssignmentRow } from "../teaching/read";
import { readResponsibilities, readStudentGroups, type ResponsibilityRow } from "./read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type TeachingItem = {
  id: string;
  groupId: string;
  subject: string;
  /** "8-A" or "8-A and 8-B" for a group drawn from several Sections. */
  sections: string;
  /**
   * The same Sections one by one, in the school's order of Classes, each with
   * its place in that order across the school, so lists drawn from several
   * groups can be put in order too: [{ label: "8-A", place: 14 }, …].
   */
  sectionList: { label: string; place: number }[];
  /** A custom group's own name ("Physics practical, batch 2"); null for Rahat's whole-Section group. */
  groupName: string | null;
  /** The day the group was closed; null while it runs. */
  closedOn: string | null;
  from: string;
  to: string | null;
};

export type DutyItem = {
  id: string;
  code: string;
  label: string;
  /** Where it applies, in words: "8-B", "Class I to Class V", "Mathematics", "Finance", "Chess Club"; null when nowhere in particular. */
  where: string | null;
  sectionId: string | null;
  /** The day the house, club or team it is for was closed; null while that runs, and for any other. */
  groupClosedOn: string | null;
  /** The house, club or team it is for, which has a page of its own; null for every other responsibility. */
  studentGroupId: string | null;
  from: string;
  to: string | null;
};

export type StaffWork = { teaching: TeachingItem[]; duties: DutyItem[] };

const BATCH = 100;

async function inBatches<T>(ids: string[], read: (batch: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += BATCH) out.push(...(await read(ids.slice(i, i + BATCH))));
  return out;
}

/**
 * Everyone's teaching and responsibilities, or one person's, keyed by staff id.
 * For one person only their own assignments are read: the person's page in
 * School set-up, and their home page's "Your responsibilities".
 */
export async function readStaffWork(
  supabase: ServerSupabase,
  schoolId: string,
  responsibilityLabels: ReadonlyMap<string, string>,
  onlyStaffId?: string,
  /** Rows no longer in the tables to name beside the rest: what a last day removed (#995, staff_leaving_ends.removed_row). */
  removed: { assignments?: AssignmentRow[]; duties?: ResponsibilityRow[] } = {},
): Promise<Map<string, StaffWork>> {
  const [readAssignmentRows, readDutyRows] = await Promise.all([
    readAssignments(supabase, schoolId, onlyStaffId),
    readResponsibilities(supabase, schoolId, onlyStaffId),
  ]);
  const allAssignments = [...readAssignmentRows, ...(removed.assignments ?? [])];
  const allDuties = [...readDutyRows, ...(removed.duties ?? [])];
  const assignments = onlyStaffId ? allAssignments.filter((a) => a.staff_id === onlyStaffId) : allAssignments;
  const duties = onlyStaffId ? allDuties.filter((d) => d.staff_id === onlyStaffId) : allDuties;

  const groupIds = [...new Set(assignments.map((a) => a.teaching_group_id))];
  const [groups, groupSections] = await Promise.all([
    inBatches(groupIds, async (batch) =>
      readData(
        await supabase.from("teaching_groups").select("id, name, kind, subject_id, closed_on").eq("school_id", schoolId).in("id", batch),
      ) ?? [],
    ),
    inBatches(groupIds, async (batch) =>
      readData(
        await supabase
          .from("teaching_group_sections")
          .select("teaching_group_id, section_id")
          .eq("school_id", schoolId)
          .in("teaching_group_id", batch),
      ) ?? [],
    ),
  ]);
  const sectionIds = [
    ...new Set([...groupSections.map((g) => g.section_id), ...duties.map((d) => d.section_id).filter((x): x is string => !!x)]),
  ];
  const heldDepartmentIds = [...new Set(duties.flatMap((d) => d.department_ids ?? []))];
  const [sections, classesRes, subjectsRes, departmentsRes, studentGroups] = await Promise.all([
    inBatches(sectionIds, async (batch) =>
      readData(await supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).in("id", batch)) ?? [],
    ),
    supabase.from("class_levels").select("id, name, short_name, sort_order").eq("school_id", schoolId).order("sort_order"),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    // A Leave approver's departments (audit F-059), named even once switched off; read only when one is held.
    heldDepartmentIds.length === 0
      ? null
      : supabase.from("departments").select("id, name, sort_order").eq("school_id", schoolId).in("id", heldDepartmentIds).order("sort_order").order("name"),
    readStudentGroups(supabase, schoolId, duties),
  ]);
  const classes = readData(classesRes) ?? [];
  const classOf = new Map(classes.map((c) => [c.id, c] as const));
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const classOrder = new Map(classes.map((c, i) => [c.id, i] as const));
  const labelOfSection = new Map<string, string>();
  // Where a Section comes in the school's order: its Class, then its name ("8-A" before "8-B").
  const placeOfSection = new Map<string, { order: number; name: string }>();
  for (const s of sections) {
    const k = classOf.get(s.class_level_id);
    if (!k) continue;
    labelOfSection.set(s.id, sectionLabel({ name: k.name, shortName: k.short_name }, s.name));
    placeOfSection.set(s.id, { order: classOrder.get(k.id) ?? 0, name: s.name ?? "" });
  }
  const groupOf = new Map(groups.map((g) => [g.id, g] as const));
  const sectionIdsOfGroup = new Map<string, string[]>();
  for (const gs of groupSections) {
    if (!labelOfSection.has(gs.section_id)) continue;
    sectionIdsOfGroup.set(gs.teaching_group_id, [...(sectionIdsOfGroup.get(gs.teaching_group_id) ?? []), gs.section_id]);
  }
  const ranked = [...placeOfSection.entries()].sort(
    ([, a], [, b]) => a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }),
  );
  const rankOfSection = new Map(ranked.map(([id], i) => [id, i] as const));
  const sectionsOfGroup = new Map<string, { label: string; place: number }[]>();
  for (const [groupId, ids] of sectionIdsOfGroup) {
    const ordered = [...ids].sort((a, b) => rankOfSection.get(a)! - rankOfSection.get(b)!);
    sectionsOfGroup.set(
      groupId,
      ordered.map((id) => ({ label: labelOfSection.get(id)!, place: rankOfSection.get(id)! })),
    );
  }
  const classNames = (ids: string[]) =>
    [...ids].sort((a, b) => (classOrder.get(a) ?? 0) - (classOrder.get(b) ?? 0)).map((id) => classOf.get(id)?.name ?? "");
  const departments = departmentsRes ? (readData(departmentsRes) ?? []) : [];
  const departmentNames = (ids: string[]) => departments.filter((dep) => ids.includes(dep.id)).map((dep) => dep.name);
  // A Leave approver's Classes, then its departments: "Class III and Finance".
  const placesInWords = (classIds: string[], departmentIds: string[]) =>
    andList([...classNames(classIds), ...departmentNames(departmentIds)].filter(Boolean));

  const work = new Map<string, StaffWork>();
  const of = (staffId: string) => {
    let w = work.get(staffId);
    if (!w) {
      w = { teaching: [], duties: [] };
      work.set(staffId, w);
    }
    return w;
  };

  for (const a of assignments) {
    const g = groupOf.get(a.teaching_group_id);
    if (!g) continue;
    of(a.staff_id).teaching.push({
      id: a.id,
      groupId: g.id,
      subject: subjectName.get(g.subject_id) ?? "",
      sections: andList((sectionsOfGroup.get(g.id) ?? []).map((x) => x.label)),
      sectionList: sectionsOfGroup.get(g.id) ?? [],
      groupName: g.kind === "custom" ? g.name : null,
      closedOn: g.closed_on,
      from: a.valid_from,
      to: a.valid_to,
    });
  }
  for (const d of duties) {
    let where: string | null = null;
    // The lists come first: they are what the database reaches, even beside a Section saved the old way.
    if ((d.class_level_ids?.length ?? 0) > 0 || (d.department_ids?.length ?? 0) > 0) {
      where = placesInWords(d.class_level_ids ?? [], d.department_ids ?? []);
    }
    else if (d.section_id) where = labelOfSection.get(d.section_id) ?? null;
    else if (oneClassNamed(d)) where = classOf.get(oneClassNamed(d)!)?.name ?? null;
    else if (d.subject_id) where = subjectName.get(d.subject_id) ?? null;
    else if (d.student_group_id) where = studentGroups.called.get(d.student_group_id) ?? null;
    of(d.staff_id).duties.push({
      id: d.id,
      code: d.code,
      label: responsibilityLabels.get(d.code) ?? d.code,
      where,
      sectionId: d.section_id,
      groupClosedOn: (d.student_group_id && studentGroups.closedOn.get(d.student_group_id)) || null,
      studentGroupId: d.student_group_id ?? null,
      from: d.valid_from,
      to: d.valid_to,
    });
  }
  return work;
}

/** Whether an assignment holds today: started, and not yet ended. */
export function isCurrent(item: { from: string; to: string | null }, today = todayInIndia()): boolean {
  return item.from <= today && (item.to === null || item.to >= today);
}

/**
 * One line of what a person does today: "Teaches Mathematics to 4-A and 8-A;
 * English to 4-A · Class teacher of 4-A · Head of department (English)".
 * Null when they hold nothing today.
 */
export function doesLine(
  work: StaffWork | undefined,
  words: { teaches: (what: string) => string; classTeacherOf: (section: string) => string },
  today = todayInIndia(),
): string | null {
  if (!work) return null;
  const parts: string[] = [];
  // Each subject's Sections in the school's order of Classes ("4-A and 8-A"),
  // as the teacher's home page lists them, not in the order they were given (#400).
  const bySubject = new Map<string, { label: string; place: number }[]>();
  for (const t of work.teaching.filter((x) => isCurrent(x, today) && !x.closedOn)) {
    const subject = t.groupName ? `${t.subject} (${t.groupName})` : t.subject;
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), ...t.sectionList]);
  }
  if (bySubject.size > 0) {
    const inOrder = (where: { label: string; place: number }[]) =>
      [...new Map([...where].sort((a, b) => a.place - b.place).map((x) => [x.label, x.label])).values()];
    parts.push(words.teaches([...bySubject.entries()].map(([subject, where]) => `${subject} to ${andList(inOrder(where))}`).join("; ")));
  }
  for (const d of work.duties.filter((x) => isCurrent(x, today))) {
    if (isBuiltInResponsibility(d.code)) parts.push(words.classTeacherOf(d.where ?? ""));
    else parts.push(d.where ? `${d.label} (${d.where})` : d.label);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
