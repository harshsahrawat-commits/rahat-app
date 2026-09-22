/**
 * Worked examples of a Section's label, shared by two tests so the app's rule
 * (lib/school/labels.ts) and the database's (section_label(), migration
 * 20260922180000) are checked against the same cases and cannot drift apart:
 * lib/school/labels.test.ts runs them through the app, and
 * supabase/rls.integration.test.ts through Postgres.
 */
export const SECTION_LABEL_CASES: readonly {
  klass: { name: string; shortName: string };
  section: string | null;
  label: string;
}[] = [
  { klass: { name: "Class IV", shortName: "IV" }, section: "A", label: "IV-A" },
  { klass: { name: "Class 4", shortName: "4" }, section: "A", label: "4-A" },
  { klass: { name: "Class IV", shortName: "IV" }, section: null, label: "Class IV" },
  { klass: { name: "Nursery", shortName: "Nursery" }, section: "Rose", label: "Nursery-Rose" },
  { klass: { name: "Grade 11", shortName: "11" }, section: "2", label: "11-2" },
];
