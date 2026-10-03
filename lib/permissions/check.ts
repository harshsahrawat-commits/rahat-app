/**
 * The one question pages and actions ask about the signed-in person: do they
 * hold this code? (docs/staff-kinds.md, part 6.)
 *
 * The codes come from the database (my_codes, read with the person's staff
 * row by staffForPage and staffForAction): their kind's ticks, the abilities
 * the admin gave them, and what their responsibilities bring, less anything
 * taken away for the whole school. So a page asks the same rule the database
 * enforces, and never reaches further: the database still decides, row by
 * row, which children and Sections a code reaches (codes_for_child for one
 * child, codes_for_section for one Section).
 *
 * The admin holds set-up and staff only. The admin READS every record of the
 * school by being the admin, and changes none of a child's (the owner, 3
 * October 2026); a page that shows records checks for the admin itself.
 *
 * Pure: the caller supplies the codes it read. No Supabase, no React.
 */

import { isPermissionCode, type PermissionCode } from "./catalogue";

export type Actor = {
  /** The codes the person holds anywhere in the school, as my_codes answered. */
  codes: readonly string[];
};

/** Whether this person may do what `code` describes, somewhere in the school. */
export function can(actor: Actor, code: PermissionCode): boolean {
  if (!isPermissionCode(code)) return false;
  return actor.codes.includes(code);
}
