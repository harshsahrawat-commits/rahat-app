/**
 * Reads the Staff pages share for "what a person does" (#225): this
 * session's Classes, each with its Sections and the subjects it teaches to
 * the whole Section, and Rahat's group for each subject in each Section, so
 * "Mathematics, Class VIII, 8-A and 8-B" becomes the two groups Who teaches
 * what shows. Teaching recorded from a person's page goes through the same
 * assignTeacher as Who teaches what. Also the current Class teacher of each
 * Section, since a Section has one at a time (the owner, 3 October 2026),
 * and the school's switched-on departments, which a Leave approver may hold
 * (audit F-059).
 *
 * Server-only. A failed read throws (readData) to the area's "couldn't load"
 * screen, never a half list.
 */

import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readSectionsWithLabels, type SessionRow } from "../structure-reads";
import { readGroups, readGroupSections } from "../teaching/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** A subject taught to the whole Section in a Class, with its group in each Section. */
export type TeachableSubject = {
  subjectId: string;
  name: string;
  /** Section id to Rahat's open group for this subject there. */
  groupBySection: Record<string, string>;
};

/** A Class running this session, as the forms offer it. */
export type TeachableClass = {
  id: string;
  name: string;
  /** class_levels.standard_level: pre-primary is 0 and below; null for "None of these". */
  level: number | null;
  sections: { id: string; label: string }[];
  subjects: TeachableSubject[];
};

/** Who is Class teacher of a Section today. */
export type CurrentClassTeacher = { sectionId: string; staffId: string; name: string; from: string };

export type RolesContext = {
  session: SessionRow | null;
  classes: TeachableClass[];
  classTeachers: CurrentClassTeacher[];
  /** Every Class of the school (for an in-charge's Classes and an ability's), in the school's order. */
  allClasses: { id: string; name: string; level: number | null }[];
  subjects: { id: string; name: string }[];
  /** The school's switched-on departments, in its order: a Leave approver may hold some (audit F-059). */
  departments: { id: string; name: string }[];
};

export async function readRolesContext(
  supabase: ServerSupabase,
  schoolId: string,
  session: SessionRow | null,
): Promise<RolesContext> {
  const [classesRes, subjectsRes, staffRes, departmentsRes] = await Promise.all([
    supabase.from("class_levels").select("id, name, standard_level, sort_order").eq("school_id", schoolId).order("sort_order").order("name"),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId).is("archived_at", null).order("name"),
    supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId),
    supabase.from("departments").select("id, name").eq("school_id", schoolId).eq("is_on", true).order("sort_order").order("name"),
  ]);
  const allClasses = (readData(classesRes) ?? []).map((c) => ({ id: c.id, name: c.name, level: c.standard_level }));
  const subjects = readData(subjectsRes) ?? [];
  const departments = readData(departmentsRes) ?? [];
  const staffName = new Map((readData(staffRes) ?? []).map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
  if (!session) return { session, classes: [], classTeachers: [], allClasses, subjects, departments };

  const today = todayInIndia();
  const [sections, classSubjectsRes, groups, groupSections, ctRes] = await Promise.all([
    readSectionsWithLabels(supabase, schoolId, session.id),
    supabase
      .from("class_subjects")
      .select("id, class_level_id, subject_id")
      .eq("school_id", schoolId)
      .eq("session_id", session.id)
      .eq("taught_to", "whole_section"),
    readGroups(supabase, schoolId, session.id),
    readGroupSections(supabase, schoolId, session.id),
    supabase
      .from("responsibility_assignments")
      .select("staff_id, section_id, valid_from, valid_to")
      .eq("school_id", schoolId)
      .eq("code", "class_teacher")
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const classSubjects = readData(classSubjectsRes) ?? [];
  const subjectName = new Map(subjects.map((s) => [s.id, s.name] as const));

  const sectionsOf = new Map<string, string[]>();
  for (const gs of groupSections) {
    const list = sectionsOf.get(gs.teaching_group_id) ?? [];
    list.push(gs.section_id);
    sectionsOf.set(gs.teaching_group_id, list);
  }
  // Rahat's open group for a subject (its class_subjects row) in a Section.
  const groupOf = new Map<string, string>();
  for (const g of groups) {
    if (g.kind !== "whole_section" || g.closed_on !== null || !g.class_subject_id) continue;
    for (const sectionId of sectionsOf.get(g.id) ?? []) groupOf.set(`${g.class_subject_id}:${sectionId}`, g.id);
  }

  const levelOf = new Map(allClasses.map((c) => [c.id, c.level] as const));
  const classes: TeachableClass[] = [];
  for (const s of sections) {
    let klass = classes.find((c) => c.id === s.classLevelId);
    if (!klass) {
      klass = { id: s.classLevelId, name: s.className, level: levelOf.get(s.classLevelId) ?? null, sections: [], subjects: [] };
      classes.push(klass);
    }
    klass.sections.push({ id: s.id, label: s.label });
  }
  for (const klass of classes) {
    klass.subjects = classSubjects
      .filter((cs) => cs.class_level_id === klass.id)
      .map((cs) => {
        const groupBySection: Record<string, string> = {};
        for (const section of klass.sections) {
          const g = groupOf.get(`${cs.id}:${section.id}`);
          if (g) groupBySection[section.id] = g;
        }
        return { subjectId: cs.subject_id, name: subjectName.get(cs.subject_id) ?? "", groupBySection };
      })
      .filter((s) => s.name !== "")
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const classTeachers: CurrentClassTeacher[] = (readData(ctRes) ?? [])
    .filter((r) => r.section_id !== null)
    .map((r) => ({ sectionId: r.section_id!, staffId: r.staff_id, name: staffName.get(r.staff_id) ?? "", from: r.valid_from }));

  return { session, classes, classTeachers, allClasses, subjects, departments };
}
