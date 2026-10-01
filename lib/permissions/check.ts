/**
 * The one question pages and actions are to ask about the signed-in person:
 * does their kind of account hold this code? (docs/staff-kinds.md, part 6.)
 *
 * NOT CALLED YET (#186). It is written and tested, but no page, action or API
 * route calls it: they still decide by staff.role, the role word the kind
 * carries (lib/roles.ts), so a kind's ticks change nothing today and the
 * Kinds screen says so. Step 5b's rebuilt pages and actions call it.
 *
 * Once called, the answer comes from the person's kind, read with their staff
 * row, and the database keeps today's rules as the floor underneath, so a
 * "yes" here never reaches further than the database allows. An admin holds
 * every code, as has_role() admits an admin to every list.
 *
 * Pure: the caller supplies the codes it read. No Supabase, no React.
 */

import { ADMIN_ROLE } from "@/lib/roles";
import { isPermissionCode, type PermissionCode } from "./catalogue";

export type Actor = {
  /** staff.role, derived from the kind. */
  role: string;
  /** The kind's codes, as stored. */
  codes: readonly string[];
};

/** Whether this person may do what `code` describes. */
export function can(actor: Actor, code: PermissionCode): boolean {
  if (actor.role === ADMIN_ROLE) return true;
  if (!isPermissionCode(code)) return false;
  return actor.codes.includes(code);
}

/** The first of several codes the person holds, or null: for "own or all" pairs. */
export function firstHeld(actor: Actor, codes: readonly PermissionCode[]): PermissionCode | null {
  for (const code of codes) if (can(actor, code)) return code;
  return null;
}
