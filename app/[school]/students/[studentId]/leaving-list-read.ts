/**
 * The read behind the list before Save on a child's record (L7b of
 * docs/leaving-plan.md, Part 4): what already depends on the child after
 * the day being typed in "Record leaving", by the database's own rules
 * (child_leaving_stands(), migration 20261201150000, for whoever records a
 * child leaving), with the group names, and whether each is a house, a club or
 * a team, that the words need, and the library books they still have
 * (docs/library.md). The words are
 * lib/school/leaving-stands.ts. A failed read throws.
 */

import { readLeavingBooks } from "@/lib/library/leaving";
import type { ChildStandItem } from "@/lib/school/leaving-stands";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readGroupLabels } from "../../cover/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** What already depends on a child after the day being typed (child_leaving_stands(), L7b), in words-ready items. */
export async function readChildLeavingStands(supabase: ServerSupabase, schoolId: string, studentId: string, day: string): Promise<ChildStandItem[]> {
  const [stands, books] = await Promise.all([
    supabase.rpc("child_leaving_stands", { p_school: schoolId, p_student: studentId, p_day: day }),
    // The library books they still have, whenever each is due: none while the school does not use Rahat's library.
    readLeavingBooks(supabase, schoolId, { student: studentId }, day),
  ]);
  const rows = readData(stands) ?? [];
  if (rows.length === 0) return books;
  const groupIds = [...new Set(rows.flatMap((r) => (r.group_id ? [r.group_id] : [])))];
  const groups = groupIds.length > 0 ? await readGroupLabels(supabase, schoolId, groupIds) : null;
  const group = (id: string | null) => (id && groups?.labels.get(id)) || "a group";
  // A house, club or team comes with its name; what it is comes from its own row.
  const studentGroupIds = rows.flatMap((r) => (r.item === "student_group" ? [r.ref] : []));
  const studentGroups =
    studentGroupIds.length > 0
      ? (readData(await supabase.from("student_groups").select("id, kind").eq("school_id", schoolId).in("id", studentGroupIds)) ?? [])
      : [];
  const kindOf = new Map(studentGroups.map((g) => [g.id, g.kind]));
  const items = rows.flatMap((r): ChildStandItem[] => {
    switch (r.item) {
      case "group":
        return [{ kind: "group", group: group(r.group_id) }];
      case "student_group": {
        const of = kindOf.get(r.ref);
        // A kind this page does not know yet is left out, as an unknown item is.
        return of === "house" || of === "club" || of === "team" ? [{ kind: "studentGroup", name: r.title ?? "A group", of }] : [];
      }
      case "test":
        return [{ kind: "test", title: r.title, group: group(r.group_id), on: r.on_day }];
      case "notice":
        return r.on_day ? [{ kind: "notice", title: r.title ?? "A notice", due: r.on_day }] : [];
      case "signing":
        return [{ kind: "signing", title: r.title ?? "A document" }];
      case "meeting":
        return r.on_day ? [{ kind: "meeting", title: r.title ?? "A meeting", next: r.on_day }] : [];
      case "request":
        return [{ kind: "request", title: r.title ?? "A request" }];
      default:
        return [];
    }
  });
  return [...items, ...books];
}
