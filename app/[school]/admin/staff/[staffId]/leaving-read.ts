/**
 * The reads behind a member of staff's last day on their page (docs/recheck.md,
 * "A person's last day"; #921): what still stands on them after it, by
 * the database's own rules (staff_leaving_stands(), migration
 * 20261123120000, the admin's alone), with the names the words need; and
 * what a save that moved the day later or cleared it gave back
 * (staff_leaving_ends, which the admin reads). The words are
 * lib/school/leaving-stands.ts. A failed read throws, as every page read
 * does.
 */

import type { BackItem, StandItem } from "@/lib/school/leaving-stands";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readGroupLabels } from "../../../cover/read";
import { readStaffWork } from "../work-read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

const SOMEONE = "A member of staff";

/** Staff names by id, the departed included. */
async function namesOf(supabase: ServerSupabase, schoolId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", [...ids])) ?? [];
  return new Map(rows.map((r) => [r.id, r.full_name?.trim() || r.email || SOMEONE] as const));
}

/** Department names by id, the Office as "the office", as requests say it. */
async function departmentNames(supabase: ServerSupabase, schoolId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("departments").select("id, name, built_in_key").eq("school_id", schoolId).in("id", [...ids])) ?? [];
  return new Map(rows.map((r) => [r.id, r.built_in_key === "office" ? "the office" : r.name] as const));
}

/** What stands on a person after their last day, in words-ready items; none when they have no last day. */
export async function readLeavingStands(supabase: ServerSupabase, schoolId: string, staffId: string): Promise<StandItem[]> {
  const rows = readData(await supabase.rpc("staff_leaving_stands", { p_school: schoolId, p_staff: staffId })) ?? [];
  if (rows.length === 0) return [];
  const people = [...new Set(rows.flatMap((r) => [...r.takers, ...(r.person_id ? [r.person_id] : [])]))];
  const groupIds = [...new Set(rows.flatMap((r) => (r.group_id ? [r.group_id] : [])))];
  const periodIds = [...new Set(rows.flatMap((r) => (r.period_id ? [r.period_id] : [])))];
  const deptIds = [...new Set(rows.flatMap((r) => (r.dept_id ? [r.dept_id] : [])))];
  const [names, depts, groups, periods] = await Promise.all([
    namesOf(supabase, schoolId, people),
    departmentNames(supabase, schoolId, deptIds),
    groupIds.length > 0 ? readGroupLabels(supabase, schoolId, groupIds) : null,
    periodIds.length > 0 ? (readData(await supabase.from("timetable_periods").select("id, name").eq("school_id", schoolId).in("id", periodIds)) ?? []) : [],
  ]);
  const periodName = new Map(periods.map((p) => [p.id, p.name] as const));
  const who = (ids: readonly string[]) => ids.map((id) => names.get(id) ?? SOMEONE);
  const dept = (id: string | null) => (id ? (depts.get(id) ?? "a department") : "a department");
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
        items.push({ kind: "request", title: r.title ?? "A request", takers: who(r.takers) });
        break;
      case "handling":
        items.push({ kind: "handling", title: r.title ?? "A request", dept: dept(r.dept_id) });
        break;
      case "job":
        items.push({ kind: "job", title: r.title ?? "A named job", dept: dept(r.dept_id), takers: who(r.takers) });
        break;
      case "head":
        items.push({ kind: "head", dept: dept(r.dept_id), takers: who(r.takers) });
        break;
    }
  }
  return items;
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
        .select("kind, row_id, last_change, head_stays_ended")
        .eq("school_id", schoolId)
        .eq("staff_id", staffId)
        .eq("changed_at", at)
        .in("last_change", ["back", "partly_back", "taken", "changed_since"]),
    ) ?? [];
  if (rows.length === 0) return [];
  const placeIds = rows.filter((r) => r.kind === "department").map((r) => r.row_id);
  const [work, places] = await Promise.all([
    rows.some((r) => r.kind !== "department") ? readStaffWork(supabase, schoolId, responsibilityLabels, staffId) : null,
    placeIds.length > 0
      ? (readData(await supabase.from("department_members").select("id, departments(name, built_in_key)").eq("school_id", schoolId).in("id", placeIds)) ?? [])
      : [],
  ]);
  const mine = work?.get(staffId) ?? { teaching: [], duties: [] };
  // Named as the page's Teaching list names them.
  const teaching = new Map(mine.teaching.map((t) => [t.id, `${t.groupName ? `${t.subject} (${t.groupName})` : t.subject}, ${t.sections}`] as const));
  const duties = new Map(mine.duties.map((d) => [d.id, d.where ? `${d.label}, ${d.where}` : d.label] as const));
  const deptOf = new Map(places.map((p) => [p.id, p.departments?.built_in_key === "office" ? "the Office" : (p.departments?.name ?? "a department")] as const));
  return rows.flatMap((r): BackItem[] => {
    const change = r.last_change as BackItem["change"];
    if (!CHANGES.has(change)) return [];
    if (r.kind === "department") {
      const dept = deptOf.get(r.row_id) ?? "a department";
      return [{ label: `their place in ${dept}`, change, headStaysEnded: r.head_stays_ended, dept }];
    }
    const label = r.kind === "teaching" ? teaching.get(r.row_id) : duties.get(r.row_id);
    return [{ label: label ?? (r.kind === "teaching" ? "a class they teach" : "a responsibility"), change, headStaysEnded: false }];
  });
}
