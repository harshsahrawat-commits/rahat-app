// How Rahat compares admission numbers: the twin of the database's
// public.normalize_admission_no(), which backs the one-number-per-child rule
// on students (supabase/rls.integration.test.ts checks the two agree). It
// lived with the paperwork pipeline until that was parked (#210); the rule
// itself belongs to the register.

/** Trim, collapse internal whitespace runs, uppercase, and nothing cleverer.
 * Returns null when nothing usable remains. */
export function normalizeAdmissionNo(raw: string | null): string | null {
  if (raw == null) return null;
  const tidy = raw.trim().replace(/\s+/g, " ").toUpperCase();
  return tidy === "" ? null : tidy;
}
