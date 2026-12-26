/**
 * The Sections the signed-in person is Class teacher of today, for "Your
 * Class" in the side menu (the owner, 29 October 2026: "being a class teacher
 * is a big responsibility"). The dates the admin gives decide it, so a Class
 * teacher of 8-B this year is Class teacher of 7-B next year with no change
 * here. A failed read throws (readData; #75).
 *
 * Server-only.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { paperFormFamilies, type PaperFamilies } from "@/lib/documents/signing/paper-forms";
import type { ClassFamilyNotice } from "@/lib/notices/waiting-families";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { readClassFamilyNotices } from "../notices/read";

/** classLevelId: the Section's Class, for the school calendar's days that are for some Classes only. */
export type ClassSection = { id: string; label: string; classLevelId: string };

export async function readMyClassSections(actor: StaffActor): Promise<ClassSection[]> {
  const today = todayInIndia();
  const rows =
    readData(
      await actor.supabase
        .from("responsibility_assignments")
        .select("section_id, sections(id, name, class_level_id, class_levels(name, short_name, sort_order))")
        .eq("school_id", actor.schoolId)
        .eq("staff_id", actor.staffId)
        .eq("code", "class_teacher")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const seen = new Set<string>();
  return rows
    .flatMap((r) => {
      const s = r.sections;
      if (!s?.class_levels || seen.has(s.id)) return [];
      seen.add(s.id);
      return [
        {
          id: s.id,
          classLevelId: s.class_level_id,
          label: sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name),
          order: s.class_levels.sort_order,
          name: s.name ?? "",
        },
      ];
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }))
    .map(({ id, label, classLevelId }) => ({ id, label, classLevelId }));
}

/**
 * The Section's notices waiting on families (readClassFamilyNotices()), each
 * with the waiting families whose slip signed in ink the Class teacher may
 * record (paper_form_families(), should-have a80): a notice the principal
 * sent to the whole school included, as Harsh's option (a) describes.
 */
export async function readClassFamilyNoticesWithSlips(
  actor: StaffActor,
  sectionId: string,
): Promise<{ notices: ClassFamilyNotice[]; paper: Map<string, PaperFamilies> }> {
  const notices = await readClassFamilyNotices(actor, sectionId);
  return { notices, paper: await paperFormFamilies(actor.supabase, notices.map((n) => n.id)) };
}
