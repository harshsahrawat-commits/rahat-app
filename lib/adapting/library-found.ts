/**
 * The note the Rahat team writes when it checks what Rahat already has before
 * a gap goes to the owner (A17, docs/adapting-plan.md): its longest length and
 * the one test of it that the plan page's action makes. The database decides
 * the same rule (case_findings_library_check: trimmed, 1 to 2,000 characters
 * by char_length), so the action counts characters as Postgres does, by code
 * point, not by JavaScript's UTF-16 units; a test compares the two on a real
 * database (supabase/rls.integration.test.ts).
 */

/** The longest note of what the check of Rahat found, as the database keeps it. */
export const LIBRARY_FOUND_CHARS = 2000;

/** Whether an already-trimmed note is one the database keeps: not empty, and at most LIBRARY_FOUND_CHARS characters. */
export function libraryFoundFits(trimmed: string): boolean {
  const characters = [...trimmed].length;
  return characters >= 1 && characters <= LIBRARY_FOUND_CHARS;
}
