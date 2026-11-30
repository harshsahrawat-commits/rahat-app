/**
 * The read behind the list before Save on a child's record (L7b of
 * docs/leaving-plan.md, Part 4): what already depends on the child after
 * the day being typed in "Record leaving", by the database's own rules
 * (child_leaving_stands(), migration 20261201150000, for whoever records a
 * child leaving), with the group names the words need. The words are
 * lib/school/leaving-stands.ts. A failed read throws.
 */

import type { ChildStandItem } from "@/lib/school/leaving-stands";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readGroupLabels } from "../../cover/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** What already depends on a child after the day being typed (child_leaving_stands(), L7b), in words-ready items. */
export async function readChildLeavingStands(supabase: ServerSupabase, schoolId: string, studentId: string, day: string): Promise<ChildStandItem[]> {
  const rows = readData(await supabase.rpc("child_leaving_stands", { p_school: schoolId, p_student: studentId, p_day: day })) ?? [];
  if (rows.length === 0) return [];
  const groupIds = [...new Set(rows.flatMap((r) => (r.group_id ? [r.group_id] : [])))];
  const groups = groupIds.length > 0 ? await readGroupLabels(supabase, schoolId, groupIds) : null;
  const group = (id: string | null) => (id && groups?.labels.get(id)) || "a group";
  return rows.flatMap((r): ChildStandItem[] => {
    switch (r.item) {
      case "group":
        return [{ kind: "group", group: group(r.group_id) }];
      case "test":
        return [{ kind: "test", title: r.title ?? "A test", group: group(r.group_id), on: r.on_day }];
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
}
