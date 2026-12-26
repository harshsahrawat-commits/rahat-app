/**
 * The reads behind the page of one house, club or team: what it is, who is in
 * charge of it today, whether the person looking may name its captains (the
 * admin, or whoever is in charge: student_groups_i_lead()), and its children,
 * Class by Class (student_group_children(), which answers the school's staff
 * alone). A house's points this year come for the admin, the principal and
 * whoever is in charge of that house (house_points_totals()), and for nobody
 * else. Null when this school has no such group. A failed read throws
 * (readData), so a full club never looks empty.
 */

import { isAdminRole } from "@/lib/roles";
import type { StaffActor } from "@/lib/school/staff-actor";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import { isHouseColour, isStudentGroupKind, isStudentGroupPost, type HouseColour, type StudentGroupKind, type StudentGroupPost } from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";
import { readSectionsWithLabels, readSessions } from "../../admin/structure-reads";

export type GroupChild = {
  /** The child's place in the group, which a captain is named by. */
  memberId: string;
  studentId: string;
  name: string;
  /** "8-B"; null for a child in no Section today. */
  section: string | null;
  /** In that Section, which tells two children of one name apart; null when none is recorded. */
  rollNo: string | null;
  post: StudentGroupPost | null;
  /** The day they join, while it is still to come; null once they are in it. */
  from: string | null;
};

export type GroupPage = {
  id: string;
  kind: StudentGroupKind;
  name: string;
  colour: HouseColour | null;
  note: string | null;
  closedOn: string | null;
  inCharge: string[];
  mayChange: boolean;
  /** A house's points this year, as the database tells the admin, the principal and whoever is in charge of it; null for everyone else, and for a club or a team. */
  points: number | null;
  /** In it today (student_group_sizes(), as the group's card in School set-up counts them); a child who joins from a later day is not counted yet. */
  today: number;
  /** In the school's order of Classes; `name` is null for the children in no Section today, who come last. */
  classes: { name: string | null; children: GroupChild[] }[];
};

const PAGE_SIZE = 1000;

/** The children in a group today or from a later day, a page at a time until an empty one. */
export async function readChildren(supabase: StaffActor["supabase"], groupId: string) {
  const rows: { member_id: string; student_id: string; full_name: string; section_id: string | null; roll_no: string | null; valid_from: string; post: string | null }[] = [];
  for (let from = 0; ; ) {
    const page =
      readData(
        await supabase
          .rpc("student_group_children", { p_group: groupId })
          .order("member_id")
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) return rows;
    rows.push(...page);
    from += page.length;
  }
}

async function readInCharge(supabase: StaffActor["supabase"], schoolId: string, groupId: string, today: string): Promise<string[]> {
  const held =
    readData(
      await supabase
        .from("responsibility_assignments")
        .select("staff_id")
        .eq("school_id", schoolId)
        .eq("student_group_id", groupId)
        .lte("valid_from", today)
        .or(runsOnOrAfterFilter(today)),
    ) ?? [];
  if (held.length === 0) return [];
  const people = readData(await supabase.from("staff").select("full_name, email").eq("school_id", schoolId).in("id", held.map((h) => h.staff_id)).order("full_name")) ?? [];
  // By email while no name is recorded, as the group's card in School set-up says it.
  return people.flatMap((p) => p.full_name ?? p.email ?? []);
}

/** Whoever looks at a group, from a page or from the Rahat bar. */
export type GroupReader = Pick<StaffActor, "supabase" | "schoolId" | "role">;

/** One of the school's groups, and whether the person looking is the admin or in charge of it today, while it runs. Null when this school has no such group. */
export async function readGroup({ supabase, schoolId, role }: GroupReader, groupId: string) {
  const [groupRes, mineRes] = await Promise.all([
    supabase.from("student_groups").select("id, kind, name, colour, note, closed_on").eq("school_id", schoolId).eq("id", groupId).maybeSingle(),
    supabase.rpc("student_groups_i_lead"),
  ]);
  const group = readData(groupRes);
  const mine = readData(mineRes) ?? [];
  if (!group || !isStudentGroupKind(group.kind)) return null;
  return { ...group, kind: group.kind, mayChange: group.closed_on === null && (mine.includes(group.id) || isAdminRole(role)) };
}

export async function readGroupPage(actor: GroupReader, groupId: string, today: string): Promise<GroupPage | null> {
  const { supabase, schoolId } = actor;
  const group = await readGroup(actor, groupId);
  if (!group) return null;

  const [children, inCharge, sizesRes, pointsRes, { currentId }] = await Promise.all([
    readChildren(supabase, group.id),
    readInCharge(supabase, schoolId, group.id, today),
    supabase.rpc("student_group_sizes", { p_school: schoolId }),
    group.kind === "house" ? supabase.rpc("house_points_totals", { p_school: schoolId }) : null,
    readSessions(supabase, schoolId, undefined),
  ]);
  const sections = currentId ? await readSectionsWithLabels(supabase, schoolId, currentId) : [];
  const place = new Map(sections.map((s, i) => [s.id, { order: i, label: s.label, className: s.className }] as const));

  const ordered = children
    .map((c) => ({ row: c, at: c.section_id ? place.get(c.section_id) : undefined }))
    .sort((a, b) => (a.at?.order ?? Infinity) - (b.at?.order ?? Infinity) || a.row.full_name.localeCompare(b.row.full_name) || a.row.member_id.localeCompare(b.row.member_id));
  const classes: GroupPage["classes"] = [];
  for (const { row, at } of ordered) {
    const name = at?.className ?? null;
    if (classes.length === 0 || classes[classes.length - 1]!.name !== name) classes.push({ name, children: [] });
    classes[classes.length - 1]!.children.push({
      memberId: row.member_id,
      studentId: row.student_id,
      name: row.full_name,
      section: at?.label ?? null,
      rollNo: row.roll_no,
      post: isStudentGroupPost(row.post) ? row.post : null,
      from: row.valid_from > today ? row.valid_from : null,
    });
  }

  return {
    id: group.id,
    kind: group.kind,
    name: group.name,
    colour: isHouseColour(group.colour) ? group.colour : null,
    note: group.note,
    closedOn: group.closed_on,
    inCharge,
    mayChange: group.mayChange,
    points: (pointsRes ? (readData(pointsRes) ?? []) : []).find((p) => p.group_id === group.id)?.points ?? null,
    today: (readData(sizesRes) ?? []).find((s) => s.group_id === group.id)?.children ?? 0,
    classes,
  };
}
