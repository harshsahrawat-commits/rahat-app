/**
 * Which families have not confirmed their child's details, Section by Section,
 * and whom "Ask families" can ask, as the Students page shows them (the
 * families plan, P5, reading 4; check 6). The database gives one row a Section
 * with only the children the person admits (families_not_confirmed(),
 * 20261222185000), so a Section outside their work has no line here, rather
 * than one that reads "all confirmed".
 *
 * Pure: no Supabase, no React.
 */

import type { ClassRow } from "./read";

/** The children in no Section yet, in place of a Section's id: in the address, in a pick, and to the server. */
export const UNPLACED = "none";

/** Where the list is on the page, for landing back on it. */
export const CONFIRM_ANCHOR = "confirmation";

export type NotConfirmedRow = { section_id: string | null; children: string[]; not_confirmed: string[] };

/** One line of the list. */
export type ConfirmLine = { key: string; label: string; count: number; open: readonly string[]; klass: string | null };

/** One line for each Section the person admits children for, in the page's order, and one for the children in none yet. */
export function confirmLines(classes: readonly ClassRow[], rows: readonly NotConfirmedRow[], unplaced: string): ConfirmLine[] {
  const bySection = new Map(rows.map((r) => [r.section_id ?? UNPLACED, r]));
  const line = (key: string, label: string, klass: string | null): ConfirmLine[] => {
    const row = bySection.get(key);
    return row && row.children.length > 0 ? [{ key, label, count: row.children.length, open: row.not_confirmed, klass }] : [];
  };
  return [...classes.flatMap((k) => k.sections.flatMap((s) => line(s.id, s.label, k.name))), ...line(UNPLACED, unplaced, null)];
}

/**
 * Whether any session of the school has begun, given the first day of its
 * earliest one: before that nothing is due unless the office asked, and the
 * database lists nobody (family_session_since()), so an empty list must not
 * read "all confirmed". supabase/rls.integration.test.ts compares the two.
 */
export function sessionBegun(earliestStart: string | null, today: string): boolean {
  return earliestStart !== null && earliestStart <= today;
}

/**
 * Whether a child's record shows Confirmation, and "Ask family" in it. Only
 * while the child is at the school: after the last day, and on an archived
 * record, the family can confirm nothing and the office can ask nothing
 * (child_still_at_school()). Someone who may not read the last day sees it only
 * while the child is in a Section today, which every member of staff reads.
 */
export function confirmationBox(r: {
  archived: boolean;
  /** The child's last day, once recorded. */
  leftOn: string | null;
  /** Whether the person may read that day (student_admissions_read), so none means there is none. */
  readsLastDay: boolean;
  placedToday: boolean;
  /** Whether the person admits children, for this child (codes_for_child()). */
  admits: boolean;
  today: string;
}): { shown: boolean; mayAsk: boolean } {
  const atSchool = !r.archived && (r.readsLastDay ? r.leftOn === null || r.leftOn >= r.today : r.placedToday);
  return { shown: atSchool, mayAsk: atSchool && r.admits };
}

/** Whom one ask reaches: its words and the lines it covers. */
export type AskChoice = { label: string; keys: string[] };

/** All families, then each Class with its Sections: a trip can take the school, a Class or one Section. */
export function askChoices(lines: readonly ConfirmLine[], everyone: string): AskChoice[] {
  const choices: AskChoice[] = lines.length > 1 ? [{ label: everyone, keys: lines.map((l) => l.key) }] : [];
  let klass: string | null = null;
  for (const l of lines) {
    if (l.klass !== null && l.klass !== klass) {
      const here = lines.filter((x) => x.klass === l.klass);
      if (here.length > 1) choices.push({ label: l.klass, keys: here.map((x) => x.key) });
    }
    klass = l.klass;
    choices.push({ label: l.label, keys: [l.key] });
  }
  return choices;
}
