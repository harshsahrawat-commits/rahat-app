/**
 * What is waiting for the signed-in member of staff in this school, for the
 * home page's "Waiting for you" and the bell in the side menu, which read
 * this one list (lib/waiting/items.ts). Cached per request, so the layout,
 * its tab title and the page share one set of reads.
 *
 * The sources, each from its own records:
 *   - today's register of each Section the person is Class teacher of, for
 *     someone who takes attendance (lib/waiting/register-item.ts).
 * The admissions items, notices and requests add theirs in later pull
 * requests (docs/build-plan.md, step 1).
 *
 * A failed read throws, as every page read does (readData): a list that
 * silently came back empty would tell a teacher nothing is waiting.
 */

import { cache } from "react";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { staffForPage } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { takesAttendance, todayInIndia } from "@/lib/attendance/register";
import { BUILT_IN_RESPONSIBILITIES } from "@/lib/school/responsibilities";
import { inOrder, type WaitingItem } from "@/lib/waiting/items";
import { registerItem } from "@/lib/waiting/register-item";

export type StaffWaiting = {
  /** Today in India, the day the list was read for. */
  today: string;
  /** In their order: Urgent, Due soon, then the rest. */
  items: WaitingItem[];
};

/** The list for the person at the school in the address, or null when they are not its staff. */
export const staffWaiting = cache(async (slug: string): Promise<StaffWaiting | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const items: WaitingItem[] = [];

  if (takesAttendance(actor)) {
    // The Sections the person is Class teacher of today.
    const duties =
      readData(
        await supabase
          .from("responsibility_assignments")
          .select("section_id")
          .eq("school_id", schoolId)
          .eq("staff_id", actor.staffId)
          .in("code", [...BUILT_IN_RESPONSIBILITIES])
          .not("section_id", "is", null)
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`),
      ) ?? [];
    const sectionIds = [...new Set(duties.map((d) => d.section_id).filter((id): id is string => id !== null))];

    if (sectionIds.length > 0) {
      const sections =
        readData(
          await supabase
            .from("sections")
            .select("id, name, class_levels(name, short_name), academic_sessions(starts_on, ends_on)")
            .eq("school_id", schoolId)
            .in("id", sectionIds),
        ) ?? [];
      const registers = await Promise.all(
        sections
          .filter((s) => s.class_levels)
          .map(async (s) => {
            const [children, marked] = await Promise.all([
              supabase
                .from("enrollments")
                .select("id", { count: "exact", head: true })
                .eq("school_id", schoolId)
                .eq("section_id", s.id)
                .lte("valid_from", today)
                .or(`valid_to.is.null,valid_to.gte.${today}`),
              supabase
                .from("attendance")
                .select("id", { count: "exact", head: true })
                .eq("school_id", schoolId)
                .eq("section_id", s.id)
                .eq("day", today),
            ]);
            return registerItem(
              slug,
              {
                sectionId: s.id,
                label: sectionLabel({ name: s.class_levels!.name, shortName: s.class_levels!.short_name }, s.name),
                children: readCount(children),
                marked: readCount(marked),
                session: s.academic_sessions
                  ? { startsOn: s.academic_sessions.starts_on, endsOn: s.academic_sessions.ends_on }
                  : null,
              },
              today,
            );
          }),
      );
      items.push(...registers.filter((r): r is WaitingItem => r !== null));
    }
  }

  return { today, items: inOrder(items, today) };
});
