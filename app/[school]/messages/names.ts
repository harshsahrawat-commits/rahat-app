/**
 * The names the Messages pages show beside a conversation (R4): the child it
 * is about (or whose family wrote or was written to), and who in the
 * department is handling it (the office's included), with the departments
 * the person is in today, whose items nobody is handling wait for them
 * ("Your turn"); the Section a cover request is about (R8); and the
 * Section or teaching group a standing answer is kept for (R13). A
 * conversation keeps only ids for these, so they are
 * read here, through the person's own client: every member of staff reads
 * the school's children and staff by name (students_select_school_staff,
 * staff_member_read).
 *
 * A failed read throws (readData), as every page read does.
 *
 * Server-only.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { isDepartmentKind, isDepartmentRequest } from "@/lib/requests/messages";
import { idBatches, readMyDepartments, type MyDepartment, type RequestSummary } from "@/lib/requests/read";
import { sectionLabel } from "@/lib/school/labels";
import { isAdminRole } from "@/lib/roles";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type ConversationNames = {
  children: ReadonlyMap<string, string>;
  staff: ReadonlyMap<string, string>;
  /** The departments the person is in today, by id with their names, read only when a department's item is among the conversations. */
  myDepartments: ReadonlyMap<string, MyDepartment>;
  /** Whether the person is the school's admin, for whose turn a conversation is (#953). */
  admin: boolean;
};

/** The child a conversation is about, or the child whose family wrote or was written to. */
export function childOf(r: RequestSummary): string | null {
  return r.aboutStudentId ?? r.askerStudentId ?? r.recipient?.studentId ?? null;
}

/**
 * The names for these conversations. `myDepartments` is the person's
 * departments when the page has already read them (Messages); otherwise
 * they are read here when a department's item is among the conversations.
 */
export async function readNames(
  actor: StaffActor,
  requests: readonly RequestSummary[],
  myDepartments?: ReadonlyMap<string, MyDepartment>,
): Promise<ConversationNames> {
  const childIds = [...new Set(requests.map(childOf).filter((id): id is string => id !== null))];
  const staffIds = [
    ...new Set(
      requests
        .map((r) => (isDepartmentKind(r.recipient) ? r.recipient!.claimedBy : null))
        .filter((id): id is string => id !== null && id !== actor.staffId),
    ),
  ];
  // A list of conversations can name a few hundred children (#949), and one read names each id in its
  // address, so the children and the staff are read in batches (idBatches).
  const [children, staff, departments] = await Promise.all([
    Promise.all(
      idBatches(childIds).map(async (ids) =>
        readData(await actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).in("id", ids)) ?? [],
      ),
    ).then((pieces) => pieces.flat()),
    Promise.all(
      idBatches(staffIds).map(async (ids) =>
        readData(await actor.supabase.from("staff").select("id, full_name").eq("school_id", actor.schoolId).in("id", ids)) ?? [],
      ),
    ).then((pieces) => pieces.flat()),
    myDepartments
      ? Promise.resolve(myDepartments)
      : requests.some(isDepartmentRequest)
        ? readMyDepartments(actor.supabase, actor.schoolId, actor.staffId, todayInIndia())
        : Promise.resolve(new Map<string, MyDepartment>()),
  ]);
  return {
    children: new Map(children.map((s) => [s.id, s.full_name])),
    staff: new Map(staff.filter((s) => s.full_name && s.full_name.trim()).map((s) => [s.id, s.full_name!.trim()])),
    myDepartments: departments,
    admin: isAdminRole(actor.role),
  };
}

/** A Section of the school by its label ("4-A"), for a cover request; null for an id that names none of the school's. */
export async function readSectionLabel(actor: StaffActor, sectionId: string): Promise<string | null> {
  const row = readData(
    await actor.supabase
      .from("sections")
      .select("name, class_levels(name, short_name)")
      .eq("school_id", actor.schoolId)
      .eq("id", sectionId)
      .maybeSingle(),
  );
  if (!row?.class_levels) return null;
  return sectionLabel({ name: row.class_levels.name, shortName: row.class_levels.short_name }, row.name);
}

/** A teaching group's label, its own name or else its subject's: "Hindi 4-A", "Hindi". Null when it can't be read. */
export async function readGroupLabel(actor: StaffActor, groupId: string): Promise<string | null> {
  const row = readData(
    await actor.supabase.from("teaching_groups").select("name, subjects(name)").eq("school_id", actor.schoolId).eq("id", groupId).maybeSingle(),
  );
  return row?.name ?? row?.subjects?.name ?? null;
}
