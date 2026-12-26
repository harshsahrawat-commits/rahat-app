/**
 * The house, the clubs and the teams a child is in today, each with the post
 * they hold in it, for the child's page. Every member of staff of the school
 * reads who is in which, as they read who is in which Section (migration
 * 20261223080000). A failed read throws (readData), so a child never looks to
 * be in no house because a read failed.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import {
  isHouseColour,
  isStudentGroupKind,
  isStudentGroupPost,
  STUDENT_GROUP_KINDS,
  type HouseColour,
  type StudentGroupKind,
  type StudentGroupPost,
} from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";

export type ChildGroup = { id: string; kind: StudentGroupKind; name: string; colour: HouseColour | null; post: StudentGroupPost | null };

/** The house first, then the clubs, then the teams, each kind by name. */
export async function readChildGroups(supabase: StaffActor["supabase"], schoolId: string, studentId: string, today: string): Promise<ChildGroup[]> {
  const places =
    readData(
      await supabase
        .from("student_group_members")
        .select("id, student_groups(id, kind, name, colour), student_group_posts(post, valid_from, valid_to)")
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .lte("valid_from", today)
        .or(runsOnOrAfterFilter(today)),
    ) ?? [];
  return places
    .flatMap(({ student_groups: group, student_group_posts: posts }) => {
      if (!group || !isStudentGroupKind(group.kind)) return [];
      const held = posts.find((p) => p.valid_from <= today && (p.valid_to === null || p.valid_to >= today))?.post;
      return [{ id: group.id, kind: group.kind, name: group.name, colour: isHouseColour(group.colour) ? group.colour : null, post: isStudentGroupPost(held) ? held : null }];
    })
    .sort((a, b) => STUDENT_GROUP_KINDS.indexOf(a.kind) - STUDENT_GROUP_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
