/**
 * The reads behind School set-up › Clubs, houses and teams: every one the
 * school runs or has closed, how many children are in each today
 * (student_group_sizes()), who is in charge of it now or from a day ahead,
 * and the staff who can be put in charge. Read with the admin's own client;
 * a failed read throws (readData), so the page never shows a full house as
 * an empty one.
 */

import { IN_CHARGE_CODE, isHouseColour, isStudentGroupKind, type HouseColour, type StudentGroupKind } from "@/lib/school/student-groups";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readTeachableStaff, type StaffOption } from "../structure-reads";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** One person's time in charge, running today or still to begin. */
export type InChargeView = { id: string; staffId: string; name: string; from: string; to: string | null };

export type StudentGroupView = {
  id: string;
  kind: StudentGroupKind;
  name: string;
  colour: HouseColour | null;
  note: string | null;
  /** The first day it no longer runs; null while it runs. */
  closedOn: string | null;
  children: number;
  inCharge: InChargeView[];
};

export type ClubsPage = {
  groups: StudentGroupView[];
  staff: StaffOption[];
  /** The school's own words for the two responsibilities, when it has stopped using one: nobody new can be put in charge. */
  stopped: Record<StudentGroupKind, string | null>;
};

export async function readClubsPage(supabase: ServerSupabase, schoolId: string, today: string): Promise<ClubsPage> {
  const [groupsRes, sizesRes, inChargeRes, peopleRes, codesRes, staff] = await Promise.all([
    supabase.from("student_groups").select("id, kind, name, colour, note, closed_on").eq("school_id", schoolId).order("name"),
    supabase.rpc("student_group_sizes", { p_school: schoolId }),
    supabase
      .from("responsibility_assignments")
      .select("id, staff_id, student_group_id, valid_from, valid_to")
      .eq("school_id", schoolId)
      .not("student_group_id", "is", null)
      .or(runsOnOrAfterFilter(today))
      .order("valid_from"),
    supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId),
    supabase
      .from("vocab")
      .select("code, label, archived_at")
      .eq("school_id", schoolId)
      .eq("domain", "responsibility")
      .in("code", [...new Set(Object.values(IN_CHARGE_CODE))]),
    readTeachableStaff(supabase, schoolId),
  ]);
  const sizes = new Map((readData(sizesRes) ?? []).map((s) => [s.group_id, s.children] as const));
  const names = new Map((readData(peopleRes) ?? []).map((p) => [p.id, p.full_name ?? p.email ?? ""] as const));
  const leads = new Map<string, InChargeView[]>();
  for (const r of readData(inChargeRes) ?? []) {
    const list = leads.get(r.student_group_id!) ?? [];
    list.push({ id: r.id, staffId: r.staff_id, name: names.get(r.staff_id) ?? "", from: r.valid_from, to: r.valid_to });
    leads.set(r.student_group_id!, list);
  }
  const labels = new Map((readData(codesRes) ?? []).filter((c) => c.archived_at !== null).map((c) => [c.code, c.label] as const));
  const stopped = (kind: StudentGroupKind) => labels.get(IN_CHARGE_CODE[kind]) ?? null;

  return {
    groups: (readData(groupsRes) ?? []).flatMap((g) =>
      isStudentGroupKind(g.kind)
        ? [
            {
              id: g.id,
              kind: g.kind,
              name: g.name,
              colour: isHouseColour(g.colour) ? g.colour : null,
              note: g.note,
              closedOn: g.closed_on,
              children: sizes.get(g.id) ?? 0,
              inCharge: leads.get(g.id) ?? [],
            },
          ]
        : [],
    ),
    staff,
    stopped: { house: stopped("house"), club: stopped("club"), team: stopped("team") },
  };
}
