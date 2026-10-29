/**
 * A parent's "Waiting for you" and "For your information", for every child
 * they have confirmed, across every school: what GET /api/parent/waiting
 * answers, and the web app, Android and iOS read the same answer (the owner,
 * 29 October 2026; lib/waiting/child-attendance.ts says what is in them).
 *
 * Each item carries its child and its school: the bell lists every child's,
 * a child's page only theirs, a Clear goes to the item's school, and its
 * "New" tag starts where that school's visit does. What the parent cleared
 * is left out of both lists.
 *
 * Today, the register is the only source. Notices that ask for a reply, a
 * teacher's questions, and shared marks and remarks add theirs as their flows
 * are built (docs/build-plan.md, step 1).
 *
 * Pure: no Supabase, no React.
 */

import {
  absenceInformation,
  absenceWaiting,
  childToday,
  type ChildMark,
  type ChildToday,
} from "@/lib/waiting/child-attendance";
import { infoInOrder, type InfoItem } from "@/lib/waiting/information";
import { inOrder, type WaitingItem } from "@/lib/waiting/items";

export type FamilyChild = { id: string; fullName: string; schoolId: string };

/** Which child and school an item is about. */
export type Whose = { studentId: string; schoolId: string };

export type FamilyLists = {
  /** Today in India, the day the lists were read for. */
  today: string;
  /** Each child's mark today, for the quiet line on their page; null on a Sunday. */
  children: { studentId: string; schoolId: string; today: ChildToday | null }[];
  /** In their order: Urgent, Due soon, then the rest. */
  waiting: (WaitingItem & Whose)[];
  /** Newest first. */
  information: (InfoItem & Whose)[];
};

/** A cleared item's name: the school and its key, as cleared_items keeps it. */
export const clearedName = (schoolId: string, key: string) => `${schoolId} ${key}`;

/** The two lists from each child's register, leaving out what the parent cleared (named by `clearedName`). */
export function familyLists(
  children: readonly FamilyChild[],
  marks: ReadonlyMap<string, readonly ChildMark[]>,
  cleared: ReadonlySet<string>,
  today: string,
): FamilyLists {
  const waiting: (WaitingItem & Whose)[] = [];
  const information: (InfoItem & Whose)[] = [];
  for (const child of children) {
    const own = marks.get(child.id) ?? [];
    const whose = { studentId: child.id, schoolId: child.schoolId };
    for (const item of absenceWaiting(child, own, today)) {
      if (!cleared.has(clearedName(child.schoolId, item.key))) waiting.push({ ...item, ...whose });
    }
    for (const item of absenceInformation(child, own, today)) {
      if (!cleared.has(clearedName(child.schoolId, item.key))) information.push({ ...item, ...whose });
    }
  }
  return {
    today,
    children: children.map((c) => ({ studentId: c.id, schoolId: c.schoolId, today: childToday(marks.get(c.id) ?? [], today) })),
    waiting: inOrder(waiting, today),
    information: infoInOrder(information, new Set()),
  };
}

/** Every key the lists could hold, by school, so the read of what was cleared asks for these alone. */
export function possibleKeys(
  children: readonly FamilyChild[],
  marks: ReadonlyMap<string, readonly ChildMark[]>,
  today: string,
): { schoolId: string; key: string }[] {
  return children.flatMap((child) => {
    const own = marks.get(child.id) ?? [];
    return [...absenceWaiting(child, own, today), ...absenceInformation(child, own, today)].map((i) => ({
      schoolId: child.schoolId,
      key: i.key,
    }));
  });
}
