/**
 * Everything the Staff pages show, read once for a request: the school's
 * staff, its kinds of account and post titles, who is Class teacher of each
 * Section of the shown session (?session=, else the current one), and the
 * school's other responsibilities. The Staff page (./page.tsx) opens with a
 * tile for each part and each tile opens its own page (Harsh, 13 December
 * 2026, answer a); every page reads through here, so they all agree.
 * Server-only; it only reads.
 */

import { DEFAULT_KIND_KEYS } from "@/lib/permissions/catalogue";
import { isBuiltInResponsibility } from "@/lib/school/responsibilities";
import { createClient } from "@/lib/supabase/server";
import { oneClassNamed } from "@/lib/school/presets";
import { readData } from "@/lib/supabase/read-guard";
import type { Terms } from "@/lib/terms";
import { readSectionsWithLabels, readSessions, readTeachableStaff } from "../structure-reads";
import type { ResponsibilityView } from "./ClassTeachersManager";
import { staffCopy } from "./copy";
import type { DesignationView } from "./DesignationsManager";
import type { KindView } from "./KindsManager";
import { readAllStaff, readOpenNotices, readResponsibilities, readResponsibilityKinds, readStudentGroups } from "./read";
import type { DutyOption, TitleOption } from "./options";
import { readRolesContext } from "./roles-read";
import { doesLine, readStaffWork } from "./work-read";

/**
 * Rahat's default kinds first, in the catalogue's order (Admin, Principal,
 * Teacher…), which is the order a school thinks of them in; then the school's
 * own kinds by name. A built-in key the catalogue no longer lists sits between
 * the two.
 */
function kindRank(builtInKey: string | null): number {
  if (builtInKey === null) return DEFAULT_KIND_KEYS.length + 1;
  const i = DEFAULT_KIND_KEYS.indexOf(builtInKey);
  return i === -1 ? DEFAULT_KIND_KEYS.length : i;
}

export async function readStaffSetUp(found: { id: string; slug: string }, terms: Terms, asked: string | string[] | undefined) {
  const copy = staffCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: staff points at staff_kinds and
  // staff_designations by (id, school_id) pairs, and the page joins the three
  // lists itself, which also gives the holder counts in one pass.
  const [staffRows, kindsRes, designationsRes, sessions, responsibilities, responsibilityKinds, subjectsRes, classesRes, notices] =
    await Promise.all([
      readAllStaff(supabase, found.id),
      supabase
        .from("staff_kinds")
        .select("id, name, description, codes, reach, built_in_key, no_sign_in, status, version, notice_days")
        .eq("school_id", found.id),
      supabase
        .from("staff_designations")
        .select("id, name, archived_at, kind_id, built_in_key, usual_level_from, usual_level_to")
        .eq("school_id", found.id)
        .order("sort_order")
        .order("name"),
      readSessions(supabase, found.id, asked),
      readResponsibilities(supabase, found.id),
      readResponsibilityKinds(supabase, found.id),
      supabase.from("subjects").select("id, name").eq("school_id", found.id).is("archived_at", null).order("name"),
      supabase
        .from("class_levels")
        .select("id, name, standard_level")
        .eq("school_id", found.id)
        .order("sort_order")
        .order("name"),
      readOpenNotices(supabase, found.id),
    ]);
  const kindRows = (readData(kindsRes) ?? []).sort((a, b) => {
    const ra = kindRank(a.built_in_key);
    const rb = kindRank(b.built_in_key);
    return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
  });
  const designationRows = readData(designationsRes) ?? [];
  const subjects = readData(subjectsRes) ?? [];
  const classes = readData(classesRes) ?? [];
  const shown = sessions.shown;
  const sections = shown ? await readSectionsWithLabels(supabase, found.id, shown.id) : [];
  const teachable = await readTeachableStaff(supabase, found.id);

  const holders = new Map<string, number>();
  for (const s of staffRows) {
    if (s.kind_id) holders.set(s.kind_id, (holders.get(s.kind_id) ?? 0) + 1);
  }

  const kinds: KindView[] = kindRows.map((k) => ({
    id: k.id,
    name: k.name,
    description: k.description,
    codes: k.codes,
    reach: k.reach === "own" ? "own" : "school",
    builtInKey: k.built_in_key,
    isAdmin: k.built_in_key === "admin",
    noSignIn: k.no_sign_in,
    active: k.status === "active",
    retired: k.status === "retired",
    version: k.version,
    holders: holders.get(k.id) ?? 0,
    noticeDays: k.notice_days,
  }));
  // Titles under their kind, in the kinds' order; the page's own order within.
  const kindOrder = new Map(kinds.map((k, i) => [k.id, i] as const));
  const kindNameOf = new Map(kinds.map((k) => [k.id, k.name] as const));
  const designations: DesignationView[] = [...designationRows]
    .sort((a, b) => (kindOrder.get(a.kind_id ?? "") ?? 99) - (kindOrder.get(b.kind_id ?? "") ?? 99))
    .map((d) => ({
      id: d.id,
      name: d.name,
      archived: d.archived_at !== null,
      kindName: d.kind_id ? (kindNameOf.get(d.kind_id) ?? null) : null,
      usual: usualClasses(d.usual_level_from, d.usual_level_to, classes),
      preset: d.built_in_key !== null,
    }));

  const kindName = new Map(kinds.map((k) => [k.id, k.name] as const));
  const designationName = new Map(designations.map((d) => [d.id, d.name] as const));
  const currentSession = sessions.sessions.find((x) => x.id === sessions.currentId) ?? null;
  const [roles, work, studentGroups] = await Promise.all([
    readRolesContext(supabase, found.id, currentSession),
    readStaffWork(supabase, found.id, new Map(responsibilityKinds.map((k) => [k.code, k.label] as const))),
    readStudentGroups(supabase, found.id, responsibilities),
  ]);
  const doesWords = { teaches: copy.person.summaryTeaches, classTeacherOf: copy.add.classTeacherOf };
  const titles: TitleOption[] = designationRows.map((d) => ({
    id: d.id,
    name: d.name,
    kindId: d.kind_id,
    archived: d.archived_at !== null,
    usual: d.usual_level_from !== null && d.usual_level_to !== null ? { from: d.usual_level_from, to: d.usual_level_to } : null,
  }));
  const duties: DutyOption[] = responsibilityKinds
    .filter((k) => !k.builtIn)
    .map((k) => ({ code: k.code, label: k.label, kind: k.kind, scope: k.scope, archived: k.archived }));
  const staff = staffRows.map((s) => ({
    id: s.id,
    name: s.full_name ?? s.email ?? "",
    signIn: s.user_id !== null || s.bus_user_id !== null,
    busEmail: s.bus_user_id !== null ? (s.email ?? "") : null,
    kindId: s.kind_id,
    kindName: s.kind_id ? (kindName.get(s.kind_id) ?? null) : null,
    designationId: s.designation_id,
    designationName: s.designation_id ? (designationName.get(s.designation_id) ?? null) : null,
    joinedOn: s.joined_on,
    leftOn: s.left_on,
    does: doesLine(work.get(s.id), doesWords),
    notice: notices.get(s.id) ?? null,
    noName: !s.full_name?.trim(),
  }));

  // Responsibilities in words: the person's name, the kind's label, and
  // where it applies. A Section of another session is labelled by its id's
  // absence: it is simply not shown under Class teachers, which lists only
  // the shown session's Sections.
  const staffName = new Map(staffRows.map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
  const sectionLabel = new Map(sections.map((s) => [s.id, s.label] as const));
  const className = new Map(classes.map((c) => [c.id, c.name] as const));
  // A job that holds Classes or departments in its lists is worded as a
  // person's page words it ("Class III and Finance"), never left blank as
  // though it were for the whole school (#1578).
  const placesHeld = new Map([...work.values()].flatMap((w) => w.duties.map((d) => [d.id, d.where] as const)));
  const subjectName = new Map(subjects.map((s) => [s.id, s.name] as const));
  const kindLabel = new Map(responsibilityKinds.map((k) => [k.code, k.label] as const));
  const views: ResponsibilityView[] = responsibilities.map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    staffName: staffName.get(r.staff_id) ?? "",
    code: r.code,
    codeLabel: kindLabel.get(r.code) ?? r.code,
    sectionId: r.section_id,
    sectionLabel: r.section_id ? (sectionLabel.get(r.section_id) ?? null) : null,
    classLevelId: r.class_level_id,
    className:
      r.class_level_ids?.length || r.department_ids?.length
        ? (placesHeld.get(r.id) ?? null)
        : (className.get(oneClassNamed(r) ?? "") ?? null),
    subjectId: r.subject_id,
    subjectName: r.subject_id ? (subjectName.get(r.subject_id) ?? null) : null,
    studentGroupName: r.student_group_id ? (studentGroups.called.get(r.student_group_id) ?? null) : null,
    from: r.valid_from,
    to: r.valid_to,
  }));
  const classTeacherRows = views.filter((v) => isBuiltInResponsibility(v.code));
  const otherRows = views.filter((v) => !isBuiltInResponsibility(v.code));
  const schoolKinds = responsibilityKinds
    .filter((k) => !k.builtIn)
    .map((k) => ({ code: k.code, label: k.label, preset: k.preset, archived: k.archived }));

  return { kinds, designations, titles, duties, roles, staff, sessions, shown, sections, teachable, classTeacherRows, otherRows, schoolKinds, classes, subjects };
}

export type StaffSetUp = Awaited<ReturnType<typeof readStaffSetUp>>;

/**
 * The school's own Classes a title usually teaches, as "Class VI to Class X":
 * the first and last of its Classes whose level falls in the title's range.
 * Null when the title has no usual Classes (PET, any non-teaching title) or the
 * school has no Class in the range yet.
 */
function usualClasses(
  from: number | null,
  to: number | null,
  classes: readonly { name: string; standard_level: number | null }[],
): string | null {
  if (from === null || to === null) return null;
  const inRange = classes.filter((c) => c.standard_level !== null && c.standard_level >= from && c.standard_level <= to);
  if (inRange.length === 0) return null;
  const first = inRange[0]!.name;
  const last = inRange[inRange.length - 1]!.name;
  return first === last ? first : `${first} to ${last}`;
}
