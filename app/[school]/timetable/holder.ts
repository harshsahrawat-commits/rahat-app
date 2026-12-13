/**
 * Who the Timetable in Charge's own pages are for (docs/timetable.md, "Who
 * enters the week"; audit F-250): the person's staff row at the school in the
 * address, and the Sections whose week they enter today, the database's own
 * answer (sections_i_timetable()). The admin enters every week from School
 * set-up, so the pages send the admin there.
 */

import { cache } from "react";
import { isAdminRole } from "@/lib/roles";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { sectionsIEnterTimetable } from "../admin/timetable/access";

export type TimetablePlace = { kind: "admin"; actor: StaffActor } | { kind: "holder"; actor: StaffActor; sections: ReadonlySet<string> } | { kind: "neither"; actor: StaffActor };

/** Null when the person is not staff at this school; a failed read throws to the "couldn't load" screen. */
export const timetablePlace = cache(async (slug: string): Promise<TimetablePlace | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  if (isAdminRole(actor.role)) return { kind: "admin", actor };
  const sections = await sectionsIEnterTimetable(actor.supabase, actor.schoolId);
  return sections.size === 0 ? { kind: "neither", actor } : { kind: "holder", actor, sections };
});
