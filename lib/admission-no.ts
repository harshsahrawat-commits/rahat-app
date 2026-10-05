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

/**
 * The admission number Rahat suggests for the next child: CBSE asks schools
 * to give admission numbers in sequence (Examination Bye-Laws, rule 8(ii);
 * docs/admissions.md). `latestFirst` is the school's numbers, the most
 * recently added child first. The suggestion follows that child's pattern:
 * the same prefix ("DEV-", "ADM/2026/" or none) and one more than the highest
 * number with that prefix, padded as that number was ("045" → "046"). A
 * number another child already has is skipped. Null when no number ends in
 * digits, so the office types the first one itself.
 */
export function nextAdmissionNo(latestFirst: readonly (string | null)[]): string | null {
  const parsed = latestFirst
    .map((raw) => (raw ?? "").trim())
    .map((n) => /^(.*?)(\d+)$/.exec(n))
    .filter((m): m is RegExpExecArray => m !== null);
  if (parsed.length === 0) return null;
  const prefix = parsed[0]![1]!;
  let best = parsed[0]![2]!;
  for (const m of parsed) {
    if (m[1] === prefix && BigInt(m[2]!) > BigInt(best)) best = m[2]!;
  }
  const taken = new Set(latestFirst.map((n) => normalizeAdmissionNo(n)).filter(Boolean));
  let next = BigInt(best) + BigInt(1);
  for (;;) {
    const candidate = `${prefix}${next.toString().padStart(best.length, "0")}`;
    if (!taken.has(normalizeAdmissionNo(candidate))) return candidate;
    next += BigInt(1);
  }
}
