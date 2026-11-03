/**
 * A child's issued documents in the order their pages list them (the
 * documents' core, pull request 10, part c): the newest first, and a copy a
 * correction replaced right below the correction, so the two read together
 * (the owner's answer of 3 November 2026, "Both, old one marked replaced").
 * A correction of a correction carries on down the same way.
 *
 * The database lets one printed correction replace an issue
 * (issued_documents_one_correction), so each copy sits under one at most.
 *
 * Pure: no Supabase, no React.
 */

export type Corrected = {
  number: string;
  /** The number of the printed correction that replaced it, or null. */
  replacedBy: string | null;
};

/** The rows, newest first, with each replaced copy moved to just below the one that replaced it; a new array. */
export function correctionsTogether<T extends Corrected>(rows: readonly T[]): T[] {
  // The copy each correction replaced, by the correction's number.
  const replacedBy = new Map<string, T>();
  for (const r of rows) if (r.replacedBy) replacedBy.set(r.replacedBy, r);
  const listed = new Set(rows.map((r) => r.number));
  const placed = new Set<T>();
  const out: T[] = [];
  for (const r of rows) {
    // A replaced copy waits for its correction, when the correction is listed too.
    if (placed.has(r) || (r.replacedBy !== null && listed.has(r.replacedBy))) continue;
    let next: T | undefined = r;
    while (next && !placed.has(next)) {
      out.push(next);
      placed.add(next);
      next = replacedBy.get(next.number);
    }
  }
  // Nothing is ever dropped: a row left over keeps its place at the end.
  for (const r of rows) if (!placed.has(r)) out.push(r);
  return out;
}
