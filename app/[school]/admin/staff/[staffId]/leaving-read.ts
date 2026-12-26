/**
 * The reads behind a member of staff's last day on their page (docs/recheck.md,
 * "A person's last day"; #921): what still stands on them after it, by
 * the database's own rules (staff_leaving_stands(), migrations
 * 20261123120000 and 20261201150000, the admin's alone), for the saved day
 * or, before Save, the day being typed (L7b), with the names the words need;
 * the days it leaves a bus without its driver or marshal (bus_jobs_left_by(),
 * migration 20261223120000); and
 * what a save that moved the day later or cleared it gave back
 * (staff_leaving_ends, which the admin reads). The words are
 * lib/school/leaving-stands.ts. A failed read throws, as every page read
 * does.
 */

import { dayInIndia } from "@/lib/attendance-rules/section";
import { todayInIndia } from "@/lib/attendance/register";
import { LOOSE_ORDER, type LooseEnd } from "@/lib/leaving/day-after-card";
import { filesPassed, partChoices, workingFiles, type WorkingFilesView } from "@/lib/leaving/working-files";
import { isOperationsDepartment, keptOutByKind, OFFICE_KEY, officeInWords } from "@/lib/school/departments";
import { LEAVING_LIST_WORDS, type BackItem, type StandItem } from "@/lib/school/leaving-stands";
import type { createClient } from "@/lib/supabase/server";
import { isCrewJob } from "@/lib/transport/form";
import { byBusName } from "@/lib/transport/view";
import { sectionLabel } from "@/lib/school/labels";
import { isStudentGroupKind, type StudentGroupKind } from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";
import { coverTitleFromWords } from "@/lib/requests/cover";
import { readGroupLabels } from "../../../cover/read";
import type { ResponsibilityRow } from "../read";
import type { AssignmentRow } from "../../teaching/read";
import { readStaffWork } from "../work-read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

const SOMEONE = "A member of staff";

/** Staff names by id, the departed included. */
async function namesOf(supabase: ServerSupabase, schoolId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", [...ids])) ?? [];
  return new Map(rows.map((r) => [r.id, r.full_name?.trim() || r.email || SOMEONE] as const));
}

/** Department names by id, the Office as "the office", as requests say it (or as `office` names it). */
async function departmentNames(supabase: ServerSupabase, schoolId: string, ids: readonly string[], office = "the office"): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("departments").select("id, name, built_in_key").eq("school_id", schoolId).in("id", [...ids])) ?? [];
  return new Map(rows.map((r) => [r.id, r.built_in_key === "office" ? office : r.name] as const));
}

/** Section names ("3-A") by id. */
async function sectionNames(supabase: ServerSupabase, schoolId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const [sections, classes] = await Promise.all([
    readData(await supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).in("id", [...ids])) ?? [],
    readData(await supabase.from("class_levels").select("id, name, short_name").eq("school_id", schoolId)) ?? [],
  ]);
  const klass = new Map(classes.map((c) => [c.id, c] as const));
  return new Map(
    sections.map((x) => {
      const k = klass.get(x.class_level_id);
      return [x.id, k ? sectionLabel({ name: k.name, shortName: k.short_name }, x.name) : (x.name ?? "a Section")] as const;
    }),
  );
}

/** Houses, clubs and teams by id, each with its name and which of the three it is. */
async function studentGroups(supabase: ServerSupabase, schoolId: string, ids: readonly string[]): Promise<Map<string, { name: string; of: StudentGroupKind }>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("student_groups").select("id, kind, name").eq("school_id", schoolId).in("id", [...ids])) ?? [];
  return new Map(rows.flatMap((r) => (isStudentGroupKind(r.kind) ? [[r.id, { name: r.name, of: r.kind }] as const] : [])));
}

/**
 * What stands on a person after a last day, in words-ready items: the day
 * being typed when one is given (before Save), else the saved one; none when
 * there is neither.
 */
export async function readLeavingStands(supabase: ServerSupabase, schoolId: string, staffId: string, day: string | null = null): Promise<StandItem[]> {
  const ask = { p_school: schoolId, p_staff: staffId, p_day: day };
  const [standing, left] = await Promise.all([supabase.rpc("staff_leaving_stands", ask), supabase.rpc("bus_jobs_left_by", ask)]);
  const rows = readData(standing) ?? [];
  const busJobs = readData(left) ?? [];
  if (rows.length === 0 && busJobs.length === 0) return [];
  const people = [...new Set([...rows.flatMap((r) => [...r.takers, ...(r.person_id ? [r.person_id] : [])]), ...busJobs.flatMap((j) => (j.then_staff_id ? [j.then_staff_id] : []))])];
  const groupIds = [...new Set(rows.flatMap((r) => (r.group_id ? [r.group_id] : [])))];
  const periodIds = [...new Set(rows.flatMap((r) => (r.period_id ? [r.period_id] : [])))];
  const deptIds = [...new Set(rows.flatMap((r) => (r.dept_id ? [r.dept_id] : [])))];
  const sectionIds = [...new Set(rows.flatMap((r) => (r.item === "class_teacher" && r.ref ? [r.ref] : [])))];
  const studentGroupIds = [...new Set(rows.flatMap((r) => (r.item === "student_group" && r.ref ? [r.ref] : [])))];
  const [names, depts, groups, periods, sections, clubs] = await Promise.all([
    namesOf(supabase, schoolId, people),
    departmentNames(supabase, schoolId, deptIds),
    groupIds.length > 0 ? readGroupLabels(supabase, schoolId, groupIds) : null,
    periodIds.length > 0 ? (readData(await supabase.from("timetable_periods").select("id, name").eq("school_id", schoolId).in("id", periodIds)) ?? []) : [],
    sectionNames(supabase, schoolId, sectionIds),
    studentGroups(supabase, schoolId, studentGroupIds),
  ]);
  const periodName = new Map(periods.map((p) => [p.id, p.name] as const));
  // Her working files come one row each, nameless; the list counts them on one line.
  const files = rows.filter((r) => r.item === "files");
  const who = (ids: readonly string[]) => ids.map((id) => names.get(id) ?? SOMEONE);
  const dept = (id: string | null) => (id ? (depts.get(id) ?? "a department") : "a department");
  const today = todayInIndia();
  const items: StandItem[] = [];
  for (const r of rows) {
    switch (r.item) {
      case "substitution": {
        const lesson = (r.group_id && groups?.labels.get(r.group_id)) || "a lesson";
        const period = r.period_id ? periodName.get(r.period_id) : undefined;
        if (r.on_day) items.push({ kind: "substitution", on: r.on_day, lesson: period ? `${lesson}, ${period}` : lesson, takers: who(r.takers) });
        break;
      }
      case "meeting":
        if (r.on_day) items.push({ kind: "meeting", next: r.on_day, until: r.until_day, title: r.title ?? "A meeting" });
        break;
      case "leave":
        if (r.on_day && r.until_day) {
          items.push({ kind: "leave", person: r.person_id ? (names.get(r.person_id) ?? SOMEONE) : SOMEONE, from: r.on_day, to: r.until_day, takers: who(r.takers) });
        }
        break;
      case "request":
        // A substitution request left open reads by its day once that day has passed, as on every screen (#753).
        items.push({ kind: "request", title: r.title ? coverTitleFromWords(r.title, r.on_day, today) : "A request", takers: who(r.takers) });
        break;
      case "handling":
        items.push({ kind: "handling", title: r.title ? coverTitleFromWords(r.title, r.on_day, today) : "A request", dept: dept(r.dept_id) });
        break;
      case "job":
        items.push({ kind: "job", title: r.title ?? "A named job", dept: dept(r.dept_id), takers: who(r.takers) });
        break;
      case "head":
        items.push({ kind: "head", dept: dept(r.dept_id), takers: who(r.takers) });
        break;
      case "lesson":
        // On her page once her day is saved, a class whose hand-over has begun no longer stands on her.
        if (day === null && r.person_id && r.on_day && r.on_day <= today) break;
        items.push({
          kind: "lesson",
          lesson: (r.group_id && groups?.labels.get(r.group_id)) || "a class",
          handedTo: r.person_id ? (names.get(r.person_id) ?? SOMEONE) : null,
          from: r.person_id ? r.on_day : null,
          takers: who(r.takers),
        });
        break;
      case "class_teacher":
        items.push({ kind: "classTeacher", section: (r.ref && sections.get(r.ref)) || "a Section", takers: who(r.takers) });
        break;
      case "student_group": {
        const club = r.ref ? clubs.get(r.ref) : undefined;
        if (club) items.push({ kind: "studentGroup", ...club, takers: who(r.takers) });
        break;
      }
      case "signature":
        items.push({ kind: "signature", title: r.title ?? "A document", takers: who(r.takers) });
        break;
      case "notice":
        if (r.on_day) items.push({ kind: "notice", title: r.title ?? "A notice", due: r.on_day, takers: who(r.takers) });
        break;
    }
  }
  // By bus as the Transport page orders them; the days of one bus come in order from the database.
  for (const j of [...busJobs].sort((a, b) => byBusName({ name: a.bus }, { name: b.bus }))) {
    if (!isCrewJob(j.job)) continue;
    items.push({ kind: "bus", bus: j.bus, job: j.job, from: j.valid_from, to: j.valid_to, after: j.then_staff_id ? (names.get(j.then_staff_id) ?? SOMEONE) : null });
  }
  if (files.length > 0) items.push({ kind: "files", count: files.length, takers: who(files[0].takers) });
  return items;
}

/**
 * What still points at a leaver the day after their last day, with names, in
 * the page's order (leaver_loose_ends(), migration 20261203120000, the
 * admin's alone; L14): what nobody has taken on, which also makes the
 * admin's card in "Waiting for you". None before the day after the last day.
 */
export async function readStillPointing(supabase: ServerSupabase, schoolId: string, staffId: string): Promise<LooseEnd[]> {
  const rows = readData(await supabase.rpc("leaver_loose_ends", { p_school: schoolId, p_staff: staffId })) ?? [];
  if (rows.length === 0) return [];
  const groupIds = [...new Set(rows.flatMap((r) => (r.group_id ? [r.group_id] : [])))];
  const periodIds = [...new Set(rows.flatMap((r) => (r.period_id ? [r.period_id] : [])))];
  const deptIds = [...new Set(rows.flatMap((r) => (r.dept_id ? [r.dept_id] : [])))];
  const sectionIds = [...new Set(rows.flatMap((r) => (r.item === "class_teacher" && r.ref ? [r.ref] : [])))];
  const studentGroupIds = [...new Set(rows.flatMap((r) => (r.item === "student_group" && r.ref ? [r.ref] : [])))];
  const [groups, periods, depts, sections, clubs] = await Promise.all([
    groupIds.length > 0 ? readGroupLabels(supabase, schoolId, groupIds) : null,
    periodIds.length > 0 ? (readData(await supabase.from("timetable_periods").select("id, name").eq("school_id", schoolId).in("id", periodIds)) ?? []) : [],
    departmentNames(supabase, schoolId, deptIds, "the Office"),
    sectionNames(supabase, schoolId, sectionIds),
    studentGroups(supabase, schoolId, studentGroupIds),
  ]);
  const periodName = new Map(periods.map((p) => [p.id, p.name] as const));
  const lesson = (id: string | null, fallback: string) => (id && groups?.labels.get(id)) || fallback;
  const dept = (id: string | null) => (id ? (depts.get(id) ?? "a department") : "a department");
  const items = rows.flatMap((r): LooseEnd[] => {
    switch (r.item) {
      case "lesson":
        return [{ kind: "lesson", lesson: lesson(r.group_id, "A class") }];
      case "class_teacher":
        return [{ kind: "classTeacher", section: (r.ref && sections.get(r.ref)) || "a Section" }];
      case "student_group": {
        const club = r.ref ? clubs.get(r.ref) : undefined;
        return club ? [{ kind: "studentGroup", ...club }] : [];
      }
      case "head":
        return [{ kind: "head", dept: dept(r.dept_id) }];
      case "job":
        return [{ kind: "job", title: r.title ?? "A named job", dept: dept(r.dept_id) }];
      case "substitution": {
        if (!r.on_day) return [];
        const period = r.period_id ? periodName.get(r.period_id) : undefined;
        const what = lesson(r.group_id, "a lesson");
        return [{ kind: "substitution", lesson: period ? `${what}, ${period}` : what, on: r.on_day }];
      }
      case "signature":
        return [{ kind: "signature", title: r.title ?? "A document" }];
      case "files":
        return [{ kind: "files" }];
      default:
        return [];
    }
  });
  return items.sort((a, b) => LOOSE_ORDER.indexOf(a.kind) - LOOSE_ORDER.indexOf(b.kind));
}

const CHANGES = new Set<BackItem["change"]>(["back", "partly_back", "taken", "changed_since", "ended"]);

/**
 * What one save gave back, or left ended, of what the person's last day had
 * ended: the records the database changed in that save, which carry the
 * moment it saved the person (`at`, staff.updated_at), with each assignment
 * or place named as the page names it.
 */
export async function readGivenBack(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  at: string,
  responsibilityLabels: ReadonlyMap<string, string>,
): Promise<BackItem[]> {
  const rows =
    readData(
      await supabase
        .from("staff_leaving_ends")
        .select("kind, row_id, last_change, head_stays_ended, ended_to, removed_row")
        .eq("school_id", schoolId)
        .eq("staff_id", staffId)
        .eq("changed_at", at)
        .in("last_change", ["back", "partly_back", "taken", "changed_since"]),
    ) ?? [];
  if (rows.length === 0) return [];
  // A row a last day removed and that stays removed is no longer in its table: it is named as it stood (#995).
  const removedOf = (kind: string) =>
    rows.flatMap((r) => {
      const row = r.kind === kind ? (r.removed_row as { row?: Record<string, unknown> } | null)?.row : undefined;
      return row ? [{ ...row, id: r.row_id, staff_id: staffId } as Record<string, unknown>] : [];
    });
  const removedTeaching = removedOf("teaching") as unknown as AssignmentRow[];
  const removedDuties = removedOf("responsibility") as unknown as ResponsibilityRow[];
  const removedPlaces = new Map(removedOf("department").map((p) => [String(p.id), String(p.department_id ?? "")] as const));
  const placeIds = rows.filter((r) => r.kind === "department").map((r) => r.row_id);
  const [work, places, removedDepartments] = await Promise.all([
    rows.some((r) => r.kind !== "department")
      ? readStaffWork(supabase, schoolId, responsibilityLabels, staffId, { assignments: removedTeaching, duties: removedDuties })
      : null,
    placeIds.length > 0
      ? (readData(await supabase.from("department_members").select("id, departments(name, built_in_key)").eq("school_id", schoolId).in("id", placeIds)) ?? [])
      : [],
    removedPlaces.size > 0
      ? (readData(await supabase.from("departments").select("id, name, built_in_key").eq("school_id", schoolId).in("id", [...new Set(removedPlaces.values())])) ?? [])
      : [],
  ]);
  const mine = work?.get(staffId) ?? { teaching: [], duties: [] };
  // Named as the page's Teaching list names them.
  const teaching = new Map(mine.teaching.map((t) => [t.id, `${t.groupName ? `${t.subject} (${t.groupName})` : t.subject}, ${t.sections}`] as const));
  const duties = new Map(mine.duties.map((d) => [d.id, d.where ? `${d.label}, ${d.where}` : d.label] as const));
  const ofClosedGroup = new Set(mine.duties.flatMap((d) => (d.groupClosedOn ? [d.id] : [])));
  const deptOf = new Map(places.map((p) => [p.id, p.departments?.built_in_key === "office" ? "the Office" : (p.departments?.name ?? "a department")] as const));
  const departmentById = new Map(removedDepartments.map((d) => [d.id, d.built_in_key === "office" ? "the Office" : d.name] as const));
  for (const [place, department] of removedPlaces) {
    if (!deptOf.has(place) && departmentById.has(department)) deptOf.set(place, departmentById.get(department)!);
  }
  const whyEnded = rows.some((r) => r.kind === "department" && r.last_change === "taken") ? await readPlacesNow(supabase, schoolId, staffId) : null;
  return rows.flatMap((r): BackItem[] => {
    const change = r.last_change as BackItem["change"];
    if (!CHANGES.has(change)) return [];
    if (r.kind === "department") {
      const dept = deptOf.get(r.row_id) ?? "a department";
      const removed = (r.removed_row as { row?: { department_id?: string; valid_from?: string } } | null)?.row;
      const why = change === "taken" && whyEnded ? whyEnded(r.row_id, r.ended_to, removed) : {};
      return [{ label: `their place in ${dept}`, change, headStaysEnded: r.head_stays_ended, dept, ...why }];
    }
    const label = r.kind === "teaching" ? teaching.get(r.row_id) : duties.get(r.row_id);
    return [{ label: label ?? (r.kind === "teaching" ? "a class they teach" : "a responsibility"), change, headStaysEnded: false, ...(r.kind === "responsibility" && ofClosedGroup.has(r.row_id) ? { groupClosed: true as const } : {}) }];
  });
}

/**
 * Why a department place stayed ended, asked in the order the database asks
 * (department_members_guard()): nothing to add when they are in that
 * department again, put back by hand; else their kind of account; else the
 * other of the Office, Finance, HR and IT they have a place in.
 */
async function readPlacesNow(supabase: ServerSupabase, schoolId: string, staffId: string) {
  const [person, held, all] = await Promise.all([
    supabase.from("staff").select("role").eq("school_id", schoolId).eq("id", staffId).maybeSingle(),
    supabase.from("department_members").select("id, department_id, valid_from, valid_to, departments(name, built_in_key)").eq("school_id", schoolId).eq("staff_id", staffId),
    supabase.from("departments").select("id, built_in_key").eq("school_id", schoolId),
  ]);
  const role = readData(person)?.role ?? null;
  const places = readData(held) ?? [];
  const keys = new Map((readData(all) ?? []).map((d) => [d.id, d.built_in_key] as const));
  return (row: string, endedTo: string, removed?: { department_id?: string; valid_from?: string }): Pick<BackItem, "keptOut" | "inOther"> => {
    const place = places.find((p) => p.id === row);
    const department = place?.department_id ?? removed?.department_id;
    const key = place?.departments?.built_in_key ?? (department ? keys.get(department) : null) ?? null;
    // On a day it would have come back for: after the day it was brought to, or from the first day of one removed whole.
    const after = (to: string | null) => to === null || (removed?.valid_from ? to >= removed.valid_from : to > endedTo);
    const others = places.filter((p) => p.id !== row && after(p.valid_to));
    if (others.some((p) => p.department_id === department)) return {};
    const kind = keptOutByKind(role, key);
    if (kind !== null) return { keptOut: kind };
    const other = isOperationsDepartment(key) ? others.find((p) => isOperationsDepartment(p.departments?.built_in_key)) : undefined;
    if (!other) return {};
    return { inOther: other.departments?.built_in_key === OFFICE_KEY ? officeInWords(other.departments.name) : (other.departments?.name ?? "another department") };
  };
}

/** The admin's choice of who receives a leaver's working files (leaver_files, L7a), and the colleagues on offer. */
export type FilesReceiverView = {
  chosenId: string | null;
  /** Set once the files have passed: to whom, and when. */
  passed: { name: string; on: string } | null;
  /** The colleagues choose_files_receiver() accepts (files_receiver_choices()). */
  colleagues: { id: string; name: string }[];
  /**
   * The colleague chosen before, when Rahat no longer offers them (they have
   * a last day of their own, say): the choice stands until they have gone
   * (leaver_files_receiver_on()), so the box keeps showing it.
   */
  earlier: { id: string; name: string } | null;
  /**
   * Set when the page is the signed-in admin's own: she is leaving herself,
   * so she does not choose (choose_files_receiver() refuses her); another
   * admin, whom the principal names, does (Harsh, 16 December 2026). The
   * line says whom another admin chose, else who chooses.
   */
  ownLine: string | null;
};

export async function readFilesReceiver(supabase: ServerSupabase, schoolId: string, staffId: string): Promise<FilesReceiverView> {
  const [rows, offered, staff, me] = await Promise.all([
    readData(await supabase.from("leaver_files").select("chosen_id, passed_to, passed_at").eq("school_id", schoolId).eq("staff_id", staffId)) ?? [],
    // Exactly whom choose_files_receiver() accepts (files_receiver_choices(), L7b).
    readData(await supabase.rpc("files_receiver_choices", { p_school: schoolId, p_staff: staffId })) ?? [],
    readData(await supabase.from("staff").select("id, full_name, email, user_id").eq("school_id", schoolId)) ?? [],
    supabase.auth.getUser(),
  ]);
  const row = rows[0] ?? null;
  // The page is the signed-in admin's own when the leaver's account is hers.
  const leaverUser = staff.find((x) => x.id === staffId)?.user_id ?? null;
  const own = leaverUser !== null && leaverUser === (me.data.user?.id ?? null);
  const nameOf = (r: { full_name: string | null; email: string | null }) => r.full_name?.trim() || r.email || SOMEONE;
  const receiver = row?.passed_to ? staff.find((x) => x.user_id === row.passed_to) : undefined;
  const ids = new Set(offered);
  const chosen = row?.chosen_id && !ids.has(row.chosen_id) ? staff.find((x) => x.id === row.chosen_id) : undefined;
  const view = {
    chosenId: row?.chosen_id ?? null,
    passed: row?.passed_at ? { name: receiver ? nameOf(receiver) : SOMEONE, on: dayInIndia(row.passed_at) } : null,
    colleagues: staff
      .filter((x) => ids.has(x.id))
      .map((x) => ({ id: x.id, name: nameOf(x) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    earlier: chosen ? { id: chosen.id, name: nameOf(chosen) } : null,
  };
  return { ...view, ownLine: own ? ownFilesLine(view) : null };
}

/** On a leaving admin's own page: whom another admin chose, else who chooses (Harsh, 16 December 2026). */
export function ownFilesLine(view: Pick<FilesReceiverView, "chosenId" | "colleagues" | "earlier">): string {
  const chosen = view.earlier ?? view.colleagues.find((c) => c.id === view.chosenId);
  return chosen ? LEAVING_LIST_WORDS.filesOwnChosen(chosen.name) : LEAVING_LIST_WORDS.filesOwn;
}

/**
 * Where each of a leaver's working files goes (F-068, L17c): Rahat's sort
 * as the admin reads it (file_sort_for()), the parts Change offers
 * (file_parts_for(), none once Change no longer works) and whether her
 * files have passed. All the database's answers, read as the admin.
 */
export async function readWorkingFiles(supabase: ServerSupabase, schoolId: string, staffId: string): Promise<WorkingFilesView> {
  const [sortRes, partsRes] = await Promise.all([
    supabase.rpc("file_sort_for", { p_school: schoolId, p_leaver: staffId }),
    supabase.rpc("file_parts_for", { p_school: schoolId, p_leaver: staffId }),
  ]);
  const rows = readData(sortRes) ?? [];
  // Whether her files have passed is the database's answer, never worked out here.
  const passed = filesPassed(rows);
  return {
    files: workingFiles(rows, { passed }),
    parts: partChoices(readData(partsRes) ?? []),
    passed,
  };
}
