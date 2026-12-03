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

import { describeGroups } from "@/app/[school]/marks/read";
import { packageParts, type PackageRow, type PartKind, type PartView } from "@/lib/leaving/handover-package";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type HandoverPage = {
  leaverName: string;
  leftOn: string | null;
  isLeaver: boolean;
  parts: PartView[];
  files: { id: string; title: string }[];
  /** How many files passed on: the admin sees the count and who has them, never their names. */
  fileCount: number;
  /** Whom the files passed to, for the admin, who sees them all. */
  filesTo: string | null;
};

export async function readHandover(actor: StaffActor, leaverId: string): Promise<HandoverPage | null> {
  const { supabase, schoolId } = actor;
  const [rowsRes, leaverRes, filesRes] = await Promise.all([
    supabase.rpc("handover_package", { p_school: schoolId, p_leaver: leaverId }),
    supabase.from("staff").select("id, full_name, email, left_on").eq("school_id", schoolId).eq("id", leaverId).maybeSingle(),
    supabase.rpc("handover_files", { p_school: schoolId, p_leaver: leaverId }),
  ]);
  const rows: PackageRow[] = (readData(rowsRes) ?? []).map((r) => ({
    part: r.part as PartKind,
    ref: r.ref,
    deptId: r.dept_id,
    holderId: r.holder_id,
    holderName: r.holder_name,
    opensOn: r.opens_on,
    note: r.note,
  }));
  const leaver = readData(leaverRes);
  if (rows.length === 0 || !leaver) return null;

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
  const names = {
    groups: new Map(groups.map((g) => [g.id, g.label] as const)),
    sections: new Map(
      (sectionRows ?? []).flatMap((s) => (s.class_levels ? [[s.id, sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name)] as const] : [])),
    ),
    departments: new Map((deptRows ?? []).map((d) => [d.id, d.name] as const)),
    jobs: new Map((jobRows ?? []).map((j) => [j.id, j.name] as const)),
  };

  // Her passed files, by title, as the person may read them (a file they cannot read is left out).
  const passed = readData(filesRes) ?? [];
  const docIds = passed.map((f) => f.document_id);
  const docs =
    docIds.length > 0
      ? (readData(await supabase.from("workspace_documents").select("id, title").eq("school_id", schoolId).in("id", docIds).is("deleted_at", null)) ?? [])
      : [];
  const toUser = passed[0]?.passed_to ?? null;
  const filesTo =
    toUser && toUser !== actor.userId
      ? (readData(await supabase.from("staff").select("full_name, email").eq("school_id", schoolId).eq("user_id", toUser).maybeSingle())?.full_name ?? null)
      : null;

  return {
    leaverName: leaver.full_name?.trim() || leaver.email || "",
    leftOn: leaver.left_on,
    isLeaver: leaver.id === actor.staffId,
    parts: packageParts(rows, names),
    files: docs.map((d) => ({ id: d.id, title: d.title })).sort((a, b) => a.title.localeCompare(b.title, "en")),
    fileCount: passed.length,
    filesTo,
  };
}
