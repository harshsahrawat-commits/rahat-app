/**
 * The one question every page and action asks about the signed-in person:
 * does their kind of account hold this code? (docs/staff-kinds.md, part 6.)
 *
 * The answer comes from the person's kind, read with their staff row. The
 * database keeps today's rules as the floor underneath (a code the database
 * does not yet enforce is refused here; a code it does enforce is refused in
 * both places), so a "yes" here never reaches further than the database
 * allows. An admin holds every code, as has_role() admits an admin to every
 * list.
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
