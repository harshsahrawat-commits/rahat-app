/**
 * The terms of a school year a progress card can be written for, as the
 * progress card page lists them (audit F-162): those that have begun, by
 * India's date, oldest first. The database decides the same thing when a card
 * is saved (write_progress_card() refuses a term that has not begun,
 * progress_card_term), and a term that begins today has begun. Kept free of the
 * database client so a database test can compare the two on a real Postgres
 * (CLAUDE.md, "A rule the database decides"; review of #2023).
 */

/** One term of the session, as the page reads it. */
export type TermRow = { id: string; name: string; starts_on: string };

/** The terms that have begun on `today` (YYYY-MM-DD, India), oldest first. */
export function begunTerms(rows: readonly TermRow[], today: string): { id: string; name: string }[] {
  return rows
    .filter((t) => t.starts_on <= today)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on))
    .map((t) => ({ id: t.id, name: t.name }));
}
