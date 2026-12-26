/**
 * The reads behind Choose children: the current session's Sections with how
 * many of each are in the club or team, and the children of the Section
 * shown, each with whether they are in it. A child who is in it and in no
 * Section today stands under a line of their own, so they can still be taken
 * out. A failed read throws (readData), so nobody looks to be out of a club
 * because a read failed.
 */

import { compareRoll } from "@/lib/attendance/register";
import type { StaffActor } from "@/lib/school/staff-actor";
import { isStudentGroupPost, type StudentGroupPost } from "@/lib/school/student-groups";
import { readSectionsWithLabels, readSessions } from "../../../admin/structure-reads";
import { readPlacedChildren } from "../../../admin/teaching/read";
import { readChildren } from "../read";

/** The address's word for the children in no Section today. */
export const NO_SECTION = "none";

export type ChoosableChild = {
  id: string;
  name: string;
  rollNo: string | null;
  /** In the club or team today, or from a later day. */
  inIt: boolean;
  /** Their post in it, which ends if they are taken out. */
  post: StudentGroupPost | null;
};

export type ChooseChildrenPage = {
  /** Null while the school has no session running. */
  sessionId: string | null;
  /** `label` is null for the children in no Section today. */
  sections: { id: string; label: string | null; inIt: number }[];
  shown: { id: string; label: string | null; children: ChoosableChild[] } | null;
};

export async function readChooseChildren({ supabase, schoolId }: StaffActor, groupId: string, asked: unknown, today: string): Promise<ChooseChildrenPage> {
  const { currentId } = await readSessions(supabase, schoolId, undefined);
  if (!currentId) return { sessionId: null, sections: [], shown: null };
  const [labelled, rows] = await Promise.all([readSectionsWithLabels(supabase, schoolId, currentId), readChildren(supabase, groupId)]);

  const sectionIds = new Set(labelled.map((s) => s.id));
  const sectionOf = (r: (typeof rows)[number]) => (r.section_id && sectionIds.has(r.section_id) ? r.section_id : NO_SECTION);
  const inIt = new Map(rows.map((r) => [r.student_id, r] as const));
  const post = (r: (typeof rows)[number] | undefined) => (r && isStudentGroupPost(r.post) ? r.post : null);
  const count = (id: string) => rows.filter((r) => sectionOf(r) === id).length;

  const sections: ChooseChildrenPage["sections"] = labelled.map((s) => ({ id: s.id, label: s.label, inIt: count(s.id) }));
  // Kept, though empty, for whoever is on it: it is the line they just saved.
  if (count(NO_SECTION) > 0 || asked === NO_SECTION) sections.push({ id: NO_SECTION, label: null, inIt: count(NO_SECTION) });
  const section = sections.find((s) => s.id === asked) ?? sections.find((s) => s.inIt > 0) ?? sections[0];
  if (!section) return { sessionId: currentId, sections, shown: null };

  const children: ChoosableChild[] =
    section.id === NO_SECTION
      ? rows
          .filter((r) => sectionOf(r) === NO_SECTION)
          .map((r) => ({ id: r.student_id, name: r.full_name, rollNo: null, inIt: true, post: post(r) }))
      : (await readPlacedChildren(supabase, schoolId, currentId, [section.id], today)).map((c) => ({
          id: c.student_id,
          name: c.full_name,
          rollNo: c.roll_no,
          inIt: inIt.has(c.student_id),
          post: post(inIt.get(c.student_id)),
        }));
  return { sessionId: currentId, sections, shown: { id: section.id, label: section.label, children: children.sort(compareRoll) } };
}
