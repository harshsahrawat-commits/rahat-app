/**
 * The reads behind a leaver's handover package page (L16b of
 * docs/leaving-plan.md, Part 10): her parts as the database lets the person
 * see them (handover_package(), migration 20261211230000), what each part is
 * called, and her working files passed to the person (handover_files()), each
 * read as the person, so what they may see is the database's answer. A failed
 * read throws (readData): a package that silently came back short would hide
 * a part someone took over.
 *
 * Server-only.
 */

import { describeGroups, type MarkGroup } from "@/app/[school]/marks/read";
import { todayInIndia } from "@/lib/attendance/register";
import type { HoldItem } from "@/lib/leaving/handover-contents";
import { HANDOVER_WORDS as W, dayAfterLastDay, filesStillPassing, filesWith, handoverFilesLine, handoverLines, noteLine, stillWorking, myOpenedParts, packageParts, staffName, type PackageRow, type PartKind, type PartNames, type PartView } from "@/lib/leaving/handover-package";
import type { PrintedHandover } from "@/lib/leaving/handover-print";
import { isAdminRole } from "@/lib/roles";
import { dayWithWeekday } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { contentsViewer, readClassPart, readClassTeacherPart, readDepartmentPart } from "./contents-read";

export type HandoverPage = {
  leaverName: string;
  leftOn: string | null;
  isLeaver: boolean;
  /** Each part, with what it holds (L16c), read as the person looking. */
  parts: (PartView & { contents: HoldItem[] })[];
  files: { id: string; title: string }[];
  /**
   * Whom her passed files are with now, each but the person looking, with how
   * many: the admin sees the counts and who has them, never the files' names.
   */
  filesWith: { name: string; count: number }[];
  /**
   * For the admin after her last day: her files are listed by the database
   * and none has passed yet, so Rahat's hourly clock has still to reach them
   * (file_sort_for(), #1391). False for everyone else.
   */
  filesPassing: boolean;
};

export async function readHandover(actor: StaffActor, slug: string, leaverId: string): Promise<HandoverPage | null> {
  const { supabase, schoolId } = actor;
  const [rowsRes, leaverRes, filesRes] = await Promise.all([
    supabase.rpc("handover_package", { p_school: schoolId, p_leaver: leaverId }),
    supabase.from("staff").select("id, full_name, email, left_on").eq("school_id", schoolId).eq("id", leaverId).maybeSingle(),
    supabase.rpc("handover_files", { p_school: schoolId, p_leaver: leaverId }),
  ]);
  const rows = packageRows(readData(rowsRes) ?? []);
  const leaver = readData(leaverRes);
  if (rows.length === 0 || !leaver) return null;

  const { names, groups } = await readNamesAndGroups(actor, rows);

  // Her passed files, by title, as the person may read them (a file they cannot read is left out).
  const passed = readData(filesRes) ?? [];
  const docIds = passed.map((f) => f.document_id);
  const docs =
    docIds.length > 0
      ? (readData(await supabase.from("workspace_documents").select("id, title").eq("school_id", schoolId).in("id", docIds).is("deleted_at", null)) ?? [])
      : [];
  // Each file is with its part's present holder (F-068), so they can be several people.
  const holders = [...new Set(passed.flatMap((f) => (f.passed_to && f.passed_to !== actor.userId ? [f.passed_to] : [])))];
  const holderRows =
    holders.length > 0 ? (readData(await supabase.from("staff").select("user_id, full_name, email").eq("school_id", schoolId).in("user_id", holders)) ?? []) : [];
  // Whether her files are still waiting for Rahat's clock is the database's answer, which only the admin may read (#1391).
  const isLeaver = leaver.id === actor.staffId;
  const filesPassing =
    isAdminRole(actor.role) && !isLeaver && leaver.left_on !== null && !stillWorking(leaver.left_on, todayInIndia())
      ? filesStillPassing(readData(await supabase.rpc("file_sort_for", { p_school: schoolId, p_leaver: leaverId })) ?? [])
      : false;
  const holderNames = new Map(
    holderRows.flatMap((r) => {
      const name = staffName(r);
      return r.user_id && name ? [[r.user_id, name] as const] : [];
    }),
  );

  return {
    leaverName: leaver.full_name?.trim() || leaver.email || "",
    leftOn: leaver.left_on,
    isLeaver,
    parts: await withContents(actor, slug, packageParts(rows, names), groups, leaver.id),
    files: docs.map((d) => ({ id: d.id, title: d.title })).sort((a, b) => a.title.localeCompare(b.title, "en")),
    filesWith: filesWith(passed, actor.userId, holderNames),
    filesPassing,
  };
}

type PackageRpcRow = { part: string; ref: string; dept_id: string | null; holder_id: string | null; holder_name: string | null; opens_on: string | null; note: string | null };

/** handover_package()'s rows, as the screens use them. */
export function packageRows(rows: readonly PackageRpcRow[]): PackageRow[] {
  return rows.map((r) => ({
    part: r.part as PartKind,
    ref: r.ref,
    deptId: r.dept_id,
    holderId: r.holder_id,
    holderName: r.holder_name,
    opensOn: r.opens_on,
    note: r.note,
  }));
}

/** What each part in the rows is called, read as the person. */
export async function readPartNames(actor: StaffActor, rows: readonly PackageRow[]): Promise<PartNames> {
  return (await readNamesAndGroups(actor, rows)).names;
}

/** The parts' names, and the class parts' groups as the person may read them (what a class part holds is read from these). */
async function readNamesAndGroups(actor: StaffActor, rows: readonly PackageRow[]): Promise<{ names: PartNames; groups: MarkGroup[] }> {
  const { supabase, schoolId } = actor;
  const ids = (kind: PartKind) => [...new Set(rows.filter((r) => r.part === kind).map((r) => r.ref))];
  const deptIds = [...new Set(rows.flatMap((r) => (r.deptId ? [r.deptId] : [])))];
  const [groups, sectionRows, deptRows, jobRows] = await Promise.all([
    describeGroups(actor, ids("group")),
    ids("class_teacher").length > 0
      ? supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", ids("class_teacher")).then(readData)
      : [],
    deptIds.length > 0 ? supabase.from("departments").select("id, name").eq("school_id", schoolId).in("id", deptIds).then(readData) : [],
    ids("job").length > 0 ? supabase.from("department_jobs").select("id, name").eq("school_id", schoolId).in("id", ids("job")).then(readData) : [],
  ]);
  const names: PartNames = {
    groups: new Map(groups.map((g) => [g.id, g.label] as const)),
    sections: new Map(
      (sectionRows ?? []).flatMap((s) => (s.class_levels ? [[s.id, sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name)] as const] : [])),
    ),
    departments: new Map((deptRows ?? []).map((d) => [d.id, d.name] as const)),
    jobs: new Map((jobRows ?? []).map((j) => [j.id, j.name] as const)),
  };
  return { names, groups };
}

/**
 * The lines of "Handed over to you" on the person's home page: each leaver my_handovers() gives them today, naming
 * the parts they took ("Sunita Gupta's handover for you: Hindi, 6-A and 6-C", Harsh's option (a), 3 December 2026).
 * Only the parts they hold that have opened are named (myOpenedParts), because handover_package() gives the admin
 * every row of the package.
 */
export async function readMyHandovers(actor: StaffActor, slug: string) {
  const { supabase, schoolId } = actor;
  const mine = readData(await supabase.rpc("my_handovers", { p_school: schoolId })) ?? [];
  const today = todayInIndia();
  const withParts = await Promise.all(
    mine.map(async (h) => {
      const all = packageRows(readData(await supabase.rpc("handover_package", { p_school: schoolId, p_leaver: h.leaver_id })) ?? []);
      const rows = myOpenedParts(all, actor.staffId, today);
      const names = await readPartNames(actor, rows);
      return { leaverId: h.leaver_id, leaverName: h.leaver_name, opensOn: h.opens_on, partTitles: packageParts(rows, names).map((p) => p.title) };
    }),
  );
  return handoverLines(slug, withParts);
}

/** Each part with what it holds, read as the person looking; parts are read side by side. */
async function withContents(actor: StaffActor, slug: string, parts: PartView[], groups: readonly MarkGroup[], leaverId: string): Promise<HandoverPage["parts"]> {
  const today = todayInIndia();
  const viewer = contentsViewer(actor, leaverId);
  const groupOf = new Map(groups.map((g) => [g.id, g] as const));
  const contentsOf = async (p: PartView): Promise<HoldItem[]> => {
    switch (p.part) {
      case "group": {
        const group = groupOf.get(p.ref);
        return group ? readClassPart(viewer, slug, group, today, leaverId) : [];
      }
      case "class_teacher":
        return readClassTeacherPart(viewer, slug, p.ref, today, leaverId);
      case "head":
      case "job":
        return readDepartmentPart(viewer, slug, { part: p.part, ref: p.ref, deptId: p.deptId }, today);
    }
  };
  return Promise.all(
    parts.map(async (p) => {
      return { ...p, contents: await contentsOf(p) };
    }),
  );
}

/** The words above the parts: the leaver's, the admin's, or a new holder's. */
export function introOf(view: HandoverPage, admin: boolean): string {
  const lastDay = view.leftOn ? (dayWithWeekday(view.leftOn) ?? view.leftOn) : "";
  return view.isLeaver ? W.introLeaver(lastDay) : admin ? W.introAdmin(view.leaverName, lastDay) : W.introHolder(view.leaverName);
}

/** What the PDF prints: exactly the parts and files the page shows the same person (check 9). */
export function printedFrom(view: HandoverPage, admin: boolean, school: string, today: string): PrintedHandover {
  const stillHere = stillWorking(view.leftOn, today);
  return {
    school,
    leaverName: view.leaverName,
    intro: introOf(view, admin),
    parts: view.parts.map((p) => ({ title: p.title, takers: p.takers, note: noteLine(p.note, stillHere), contents: p.contents })),
    files: view.isLeaver ? null : view.files.map((f) => f.title),
    // The same line the page shows under "Working files" (handoverFilesLine(), F-068).
    filesLine: view.isLeaver ? null : handoverFilesLine({ admin, listed: view.files.length, filesWith: view.filesWith, stillHere, passing: view.filesPassing, dayAfter: dayAfterLastDay(view.leftOn, today) }),
    madeOn: dayWithWeekday(today) ?? today,
  };
}
