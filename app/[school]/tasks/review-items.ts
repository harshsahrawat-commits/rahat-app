/**
 * Pure assembly for the "committed forms to double-check" section of the
 * exceptions queue — kept out of the page so the surfacing rule (the
 * replacement for the invisible-crop_mismatch bug, P1.7) is pinned by tests.
 *
 * These rows are the open tasks whose document has already LEFT the staged set:
 * chiefly the post-commit crop_mismatch doubts (the document is 'committed' by
 * the time the fidelity check raises them, so they never appear in the staged
 * groups), plus any task orphaned by a crash between commit and resolution. The
 * page does the reads; this only shapes the list, scoped to COMMITTED documents
 * so a task stranded on a rejected form is never labelled "on the register".
 */

export type OpenTask = {
  id: string;
  document_id: string | null;
  student_id: string | null;
  field: string | null;
  reason: string;
  details: unknown;
};

export type ReviewDoc = { id: string; doc_type: string | null };
export type ReviewStudent = { id: string; full_name: string };

export type ReviewItem = {
  taskId: string;
  /** The committed document this doubt sits on. One document can raise several
   * rows here (crop-fidelity opens one task per mismatched field), so anything
   * counting DOCUMENTS rather than doubts has to dedupe on this. */
  documentId: string;
  docLabel: string;
  field: string | null;
  reason: string;
  student: { id: string; fullName: string } | null;
};

/**
 * The student ids a task points at — the candidate array when a triage doubt
 * recorded one, else the pinned `student_id`. A crop-fidelity row carries no
 * `candidate_student_ids` key (its details are `{ check: … }`), so the fallback
 * keeps its committed student hydratable; a triage row carries the array.
 * Ids only — names are read school-wide (ADR 0011), never copied into the task.
 */
export function taskStudentIds(task: {
  details: unknown;
  student_id: string | null;
}): string[] {
  const ids = (task.details as { candidate_student_ids?: string[] } | null)
    ?.candidate_student_ids;
  return ids ?? (task.student_id ? [task.student_id] : []);
}

function docLabel(docType: string | null): string {
  return docType === "admission_form" ? "Admission form" : "ID card form";
}

/**
 * One review row per open task whose document is committed and no longer in the
 * staged set. Tasks on a staged document (they render in the main groups), on a
 * rejected/absent document, or with no document at all are excluded — so this
 * section only ever shows forms genuinely on the register.
 */
export function buildReviewItems(input: {
  tasks: OpenTask[];
  stagedDocIds: Set<string>;
  committedDocsById: Map<string, ReviewDoc>;
  studentsById: Map<string, ReviewStudent>;
}): ReviewItem[] {
  const items: ReviewItem[] = [];
  for (const t of input.tasks) {
    if (!t.document_id || input.stagedDocIds.has(t.document_id)) continue;
    const doc = input.committedDocsById.get(t.document_id);
    if (!doc) continue; // not a committed doc (rejected/gone) — nothing to double-check
    const student = t.student_id ? input.studentsById.get(t.student_id) : null;
    items.push({
      taskId: t.id,
      documentId: t.document_id,
      docLabel: docLabel(doc.doc_type),
      field: t.field,
      reason: t.reason,
      student: student ? { id: student.id, fullName: student.full_name } : null,
    });
  }
  return items;
}
