/**
 * "This isn't my child" reaching the office (requests, capability 3, R9;
 * #3: "The office sees 'This isn't my family'"). When the person signing in
 * with the email the school gave a parent says the children shown are not
 * theirs, the answer is stored on each link (parent_deny_links(), migration
 * 20260806120000) and shows on the child's record, but until now nobody was
 * told. Now whoever admits children (pupils.admit, the office) finds it in
 * "Waiting for you" and the bell: one card per parent's sign-in, which opens
 * the child's record where the email is put right (docs/admissions.md, step
 * 9a).
 *
 * Why a card and not a conversation: a conversation would let the person who
 * just said "this is not my family" read the office's replies about the
 * child, and the requests' records only let a child's confirmed parents ask
 * as a family. The card asks for nothing back from them.
 *
 * The card goes by itself once the office corrects the email or moves the
 * sign-in to the other parent: a no counts only for the sign-in that gave it
 * (parent-sign-in-state.ts), and a new sign-in has answered nothing yet. A
 * child who has left the school is left out.
 *
 * Pure: no Supabase, no React.
 */

import type { WaitingItem } from "./items";

/** One refused link, as the office's read of student_guardians returns it. */
export type RefusedLink = {
  studentId: string;
  childName: string;
  childLeft: boolean;
  guardianId: string;
  guardianName: string;
  /** The guardian's sign-in now; the no counts only when it is the one that said it. */
  signInId: string | null;
  deniedBy: string | null;
  /** The day in India the no was given. */
  deniedOn: string;
};

export const NOT_THEIR_CHILD_COPY = {
  what: (children: string, many: boolean) => `A parent says ${children} ${many ? "aren't their children" : "isn't their child"}`,
  detail: (guardian: string) =>
    `The sign-in given for ${guardian} sees nothing of the family until the email is put right. Check the email with the family.`,
  action: "Check the email",
} as const;

/** "Aarav", "Aarav and Ria", "Aarav, Ria and Kabir". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The cards: one per parent whose current sign-in said no, naming the
 * children it said no to (in name order), from the day of the first no. It
 * opens the first child's record at its "Parent's sign-in" part.
 */
export function notTheirChildItems(slug: string, links: readonly RefusedLink[]): WaitingItem[] {
  const byGuardian = new Map<string, RefusedLink[]>();
  for (const l of links) {
    if (l.childLeft || !l.signInId || l.deniedBy !== l.signInId) continue;
    const known = byGuardian.get(l.guardianId);
    if (known) known.push(l);
    else byGuardian.set(l.guardianId, [l]);
  }
  return [...byGuardian.entries()].map(([guardianId, refused]) => {
    const children = [...refused].sort((a, b) => a.childName.localeCompare(b.childName));
    const first = children[0]!;
    const deniedOn = children.reduce((day, l) => (l.deniedOn < day ? l.deniedOn : day), first.deniedOn);
    return {
      key: `admissions:not-their-child:${guardianId}`,
      what: NOT_THEIR_CHILD_COPY.what(joinNames(children.map((c) => c.childName)), children.length > 1),
      detail: NOT_THEIR_CHILD_COPY.detail(first.guardianName),
      dueOn: null,
      arrivedOn: deniedOn,
      arrived: "Sent",
      urgent: false,
      href: `/${slug}/students/${first.studentId}#parent-sign-in`,
      action: NOT_THEIR_CHILD_COPY.action,
    };
  });
}
