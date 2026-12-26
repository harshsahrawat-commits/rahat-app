/**
 * Reads the Staff page shares. Server-only (it uses the request's Supabase
 * client); what the page makes of the rows is in page.tsx.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { istDayOf } from "@/lib/admissions/status-view";
import { studentGroupCalled } from "@/lib/school/student-groups";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type StaffRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  user_id: string | null;
  /** The account a driver or a marshal signs in to their own bus with (docs/transport.md). */
  bus_user_id: string | null;
  kind_id: string | null;
  designation_id: string | null;
  joined_on: string | null;
  left_on: string | null;
};

const PAGE_SIZE = 1000;

/**
 * Everyone on the school's staff, by name, read page by page. The API returns
 * at most 1,000 rows a request (max_rows in supabase/config.toml), and a large
 * school with its drivers, conductors and housekeeping on record can pass
 * that; a list cut short would hide people the admin needs to see. So, as in
 * admin/subjects/read.ts, the loop moves on by the rows actually received and
 * stops only at an empty page, which is right whatever the cap. The id is the
 * tie-break, so two people with one name never straddle a page boundary
 * twice. A failed read throws (readData) to the set-up area's "couldn't load"
 * screen, never a half list.
 */
export async function readAllStaff(supabase: ServerSupabase, schoolId: string): Promise<StaffRow[]> {
  const rows: StaffRow[] = [];
  for (let from = 0; ; ) {
    const page =
      readData(
        await supabase
          .from("staff")
          .select("id, full_name, email, role, user_id, bus_user_id, kind_id, designation_id, joined_on, left_on")
          .eq("school_id", schoolId)
          .order("full_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}

export type ResponsibilityRow = {
  id: string;
  staff_id: string;
  code: string;
  section_id: string | null;
  class_level_id: string | null;
  subject_id: string | null;
  /** An in-charge's Classes; null for the whole school or any other responsibility. */
  class_level_ids: string[] | null;
  /** A Leave approver's departments (audit F-059); null for none. A row a last day removed may predate it. */
  department_ids?: string[] | null;
  /** The house, club or team it is for; null for any other responsibility. */
  student_group_id: string | null;
  valid_from: string;
  valid_to: string | null;
};

/**
 * Every responsibility the school has ever assigned, newest first, page by
 * page for the same reason as readAllStaff: years of Class teachers pass
 * 1,000 rows in a large school. Given a member of staff, only theirs (a
 * person's own page, and their home page's "Your responsibilities").
 */
export async function readResponsibilities(
  supabase: ServerSupabase,
  schoolId: string,
  staffId?: string,
): Promise<ResponsibilityRow[]> {
  const rows: ResponsibilityRow[] = [];
  for (let from = 0; ; ) {
    let query = supabase
      .from("responsibility_assignments")
      .select("id, staff_id, code, section_id, class_level_id, subject_id, class_level_ids, department_ids, student_group_id, valid_from, valid_to")
      .eq("school_id", schoolId);
    if (staffId) query = query.eq("staff_id", staffId);
    const page =
      readData(
        await query
          .order("valid_from", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}

/** The houses, clubs and teams the given responsibilities are for, by id: what to call each, and the day a closed one closed. Reads nothing when none is for one. */
export async function readStudentGroups(
  supabase: ServerSupabase,
  schoolId: string,
  rows: readonly { student_group_id?: string | null }[],
): Promise<{ called: ReadonlyMap<string, string>; closedOn: ReadonlyMap<string, string> }> {
  if (!rows.some((r) => r.student_group_id)) return { called: new Map(), closedOn: new Map() };
  const groups = readData(await supabase.from("student_groups").select("id, kind, name, closed_on").eq("school_id", schoolId)) ?? [];
  return {
    called: new Map(groups.map((g) => [g.id, studentGroupCalled(groups, g)] as const)),
    closedOn: new Map(groups.flatMap((g) => (g.closed_on ? [[g.id, g.closed_on] as const] : []))),
  };
}

export type ResponsibilityKindRow = {
  code: string;
  label: string;
  builtIn: boolean;
  sortOrder: number;
  /** One of the responsibilities every school starts with (#225): stopped, never removed. */
  preset: boolean;
  /** The school has stopped using it: it stays on every assignment made before. */
  archived: boolean;
  /** For a preset: the kind it is offered to (a DEFAULT_KINDS key); null otherwise. */
  kind: string | null;
  /** What it applies to: a Section, Classes, a subject, or nothing beyond the person. */
  scope: "section" | "classes" | "subject" | "none";
};

/** Rahat's own responsibilities and the school's list (its presets first), in order. */
export async function readResponsibilityKinds(supabase: ServerSupabase, schoolId: string): Promise<ResponsibilityKindRow[]> {
  const rows =
    readData(
      await supabase
        .from("vocab")
        .select("code, label, school_id, sort_order, meta, archived_at")
        .eq("domain", "responsibility")
        .or(`school_id.is.null,school_id.eq.${schoolId}`),
    ) ?? [];
  return rows
    .map((r) => ({
      code: r.code,
      label: r.label,
      builtIn: r.school_id === null,
      sortOrder: r.sort_order ?? 0,
      preset: r.school_id !== null && isPreset(r.meta),
      archived: r.archived_at !== null,
      kind: metaText(r.meta, "kind"),
      scope: scopeOf(r.code, r.meta),
    }))
    .sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
}

/** Whether a vocab row's meta marks it as one of Rahat's presets. */
function isPreset(meta: unknown): boolean {
  return typeof meta === "object" && meta !== null && "built_in_key" in meta;
}

function metaText(meta: unknown, key: string): string | null {
  if (typeof meta !== "object" || meta === null || !(key in meta)) return null;
  const value = (meta as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

/** What a responsibility applies to: Rahat's Class teacher a Section; a preset what its meta says. */
function scopeOf(code: string, meta: unknown): ResponsibilityKindRow["scope"] {
  if (code === "class_teacher") return "section";
  const scope = metaText(meta, "scope");
  return scope === "section" || scope === "classes" || scope === "subject" ? scope : "none";
}

/**
 * The open notices of leaving (docs/leaving-plan.md, Part 1), by the person
 * they are from: at most one each (staff_leaving_notices_one_open). Given a
 * member of staff, only theirs. The admin reads every notice of the school.
 */
export async function readOpenNotices(
  supabase: ServerSupabase,
  schoolId: string,
  staffId?: string,
): Promise<Map<string, { id: string; lastDay: string; note: string | null; givenOn: string }>> {
  let query = supabase
    .from("staff_leaving_notices")
    .select("id, staff_id, last_day, note, given_at")
    .eq("school_id", schoolId)
    .is("taken_back_at", null)
    .is("settled_at", null);
  if (staffId) query = query.eq("staff_id", staffId);
  const rows = readData(await query) ?? [];
  return new Map(rows.map((r) => [r.staff_id, { id: r.id, lastDay: r.last_day, note: r.note, givenOn: istDayOf(r.given_at) }] as const));
}
