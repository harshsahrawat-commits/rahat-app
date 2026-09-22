/**
 * How a Section is written on screen (docs/school-architecture.md, part 5).
 *
 * A Section's label is its Class's short name and its own name: IV-A in a
 * school that writes Classes in Roman numerals, 4-A in one that writes
 * numbers, Nursery-Rose in one that names its Sections after flowers. A Class
 * with a single, unnamed Section is shown by the Class's full name alone
 * ("Class IV"), so a small school never has to invent an "A".
 *
 * ONE RULE, TWO PLACES. The database writes the same label with
 * section_label() (migration 20260922180000), for the parent functions and
 * exports that build labels in SQL. The RLS suite runs both over the same
 * cases and fails if they ever disagree.
 */

export type ClassNames = {
  /** The Class's full name: "Class IV", "Nursery", "Grade 4". */
  name: string;
  /** The short name used in Section labels: "IV", "Nursery", "4". */
  shortName: string;
};

/** The label for a Section of `klass` named `sectionName` (null: unnamed). */
export function sectionLabel(klass: ClassNames, sectionName: string | null): string {
  return sectionName === null ? klass.name : `${klass.shortName}-${sectionName}`;
}
