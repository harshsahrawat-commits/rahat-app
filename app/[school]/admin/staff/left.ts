/**
 * Where a person's own page goes once the admin removes them, and what the
 * Staff list then says. The list says it from a fixed word in the address,
 * never from text the address carries. A removal whose sign-out failed still
 * stands, and the admin is told on the list that Rahat couldn't sign them out
 * (#900), as a removal from the list itself says beside it.
 */

import type { StaffCopy } from "./copy";

/** The address word for "removed, but still signed in somewhere". */
export const LEFT_SIGNED_IN = "signed-in";

/** The Staff list after a removal from the person's own page: `note` is the removal's, when its sign-out failed. */
export function staffListAfterRemoval(school: string, note: string | undefined): string {
  return note ? `/${school}/admin/staff/people?left=${LEFT_SIGNED_IN}` : `/${school}/admin/staff/people`;
}

/** What the Staff list says on arrival from the address's `left`: only the fixed word is read. */
export function saidOnArrival(left: string | string[] | undefined, copy: StaffCopy): string | null {
  return left === LEFT_SIGNED_IN ? `${copy.list.removedSomeone} ${copy.errors.notSignedOut}` : null;
}
