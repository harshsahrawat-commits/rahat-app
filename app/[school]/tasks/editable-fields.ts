import { SCHOOL_FIELDS, type FieldKey } from "@/lib/ingestion/fields";

/**
 * Which fields a queued document gives the clerk an editable input for.
 *
 * The doubted ones (every open field-scoped task), plus the school-assigned
 * fields (`SCHOOL_FIELDS` — the admission number today) ALWAYS, doubted or not.
 * That last part is the escape hatch: on a `name_contradiction` /
 * `weak_name_match` / `dob_contradiction` the doubt is document-level, so the
 * admission number carried no input of its own — and a misread digit that
 * collides with a classmate's number left the clerk with no correct move
 * ("add as a new student" re-sent the same number and hit the register
 * conflict every time). With the number editable they can simply fix it.
 *
 * Doubted fields keep their order (first doubt first); the school fields are
 * appended when they aren't already in the list. Pure, so the derivation is
 * pinned by tests — the component only renders what this returns.
 */
export function editableFields(tasks: { field: FieldKey | null }[]): FieldKey[] {
  const doubted = tasks.map((t) => t.field).filter((f): f is FieldKey => f !== null);
  return [...new Set<FieldKey>([...doubted, ...SCHOOL_FIELDS])];
}
