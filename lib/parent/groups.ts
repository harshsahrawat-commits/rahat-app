/**
 * A child's house, clubs and teams as the parent endpoint hands them on: the
 * contract of GET /api/parent/children/[studentId]/groups, which the web
 * app's child page and, later, the phone apps read.
 *
 * Built field by field from `parent_child_groups()` (migration
 * 20261223080000), so a function that grows a column never widens what a
 * family is sent: each group the child is in today, its own name, a house's
 * colour, the school's line about it, the child's post, and who is in charge.
 * Never another child, and never how a house stands beside the others: only
 * the admin and the principal see every house's points (the owner, 22 December 2026).
 */

import {
  isHouseColour,
  isStudentGroupKind,
  isStudentGroupPost,
  type HouseColour,
  type StudentGroupKind,
  type StudentGroupPost,
} from "@/lib/school/student-groups";
import type { Database } from "@/lib/supabase/database.types";

type GroupsRpcRow = Database["public"]["Functions"]["parent_child_groups"]["Returns"][number];

export type FamilyGroup = {
  id: string;
  kind: StudentGroupKind;
  name: string;
  colour: HouseColour | null;
  /** The school's own line about it, such as "Fridays, last period". */
  note: string | null;
  post: StudentGroupPost | null;
  /** The teachers in charge today, by name. */
  inCharge: string[];
};

/** In the function's order: the house, the clubs, the teams, each by name. */
export function toFamilyGroups(rows: readonly GroupsRpcRow[]): FamilyGroup[] {
  return rows.flatMap((r) =>
    isStudentGroupKind(r.kind)
      ? [
          {
            id: r.group_id,
            kind: r.kind,
            name: r.name,
            colour: isHouseColour(r.colour) ? r.colour : null,
            note: r.note,
            post: isStudentGroupPost(r.post) ? r.post : null,
            inCharge: r.in_charge,
          },
        ]
      : [],
  );
}
