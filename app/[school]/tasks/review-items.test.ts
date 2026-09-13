import { describe, expect, it } from "vitest";
import {
  buildReviewItems,
  taskStudentIds,
  type OpenTask,
  type ReviewDoc,
  type ReviewStudent,
} from "./review-items";

// Synthetic ids only.
function task(over: Partial<OpenTask> = {}): OpenTask {
  return {
    id: "t1",
    document_id: "committed-doc",
    student_id: null,
    field: "admission_no",
    reason: "crop_mismatch",
    details: { check: "stitched_reocr" },
    ...over,
  };
}

describe("taskStudentIds — the hydration fallback", () => {
  it("uses the pinned student_id when a row carries no candidate array (a crop-fidelity row)", () => {
    expect(taskStudentIds({ details: { check: "stitched_reocr" }, student_id: "s1" })).toEqual([
      "s1",
    ]);
  });

  it("uses the candidate array when a triage row recorded one", () => {
    expect(
      taskStudentIds({ details: { candidate_student_ids: ["a", "b"] }, student_id: null }),
    ).toEqual(["a", "b"]);
  });

  it("prefers the candidate array even when a student_id is also pinned", () => {
    expect(
      taskStudentIds({ details: { candidate_student_ids: ["a"] }, student_id: "s1" }),
    ).toEqual(["a"]);
  });

  it("is empty when there is neither a candidate array nor a pinned student", () => {
    expect(taskStudentIds({ details: { check: "x" }, student_id: null })).toEqual([]);
  });

  it("uses the pinned student_id for a residual triage row (details carry no candidate array)", () => {
    // A Phase-B ungrounded-non-key residual task: its details omit
    // candidate_student_ids entirely (the doubt had no candidates), so the
    // fallback must reach the pinned student_id — not an empty array that would
    // shadow it.
    expect(
      taskStudentIds({
        details: { resolution_outcome: "no_match", key_grounded: true, key_confidence: 0.95 },
        student_id: "s1",
      }),
    ).toEqual(["s1"]);
  });
});

describe("buildReviewItems — surfacing committed-document doubts", () => {
  const committedDocsById = new Map<string, ReviewDoc>([
    ["committed-doc", { id: "committed-doc", doc_type: "admission_form" }],
  ]);
  const studentsById = new Map<string, ReviewStudent>([
    ["s1", { id: "s1", full_name: "AROHI SEN" }],
  ]);

  it("surfaces an open task on a committed document, with its student hydrated", () => {
    const items = buildReviewItems({
      tasks: [task({ student_id: "s1" })],
      stagedDocIds: new Set(),
      committedDocsById,
      studentsById,
    });
    expect(items).toEqual([
      {
        taskId: "t1",
        documentId: "committed-doc",
        docLabel: "Admission form",
        field: "admission_no",
        reason: "crop_mismatch",
        student: { id: "s1", fullName: "AROHI SEN" },
      },
    ]);
  });

  it("links the student on a residual triage row whose details carry no candidate array", () => {
    // The Phase-B residual task shape: details without candidate_student_ids, the
    // student pinned on the row (at insert for an attach, or back-filled after a
    // new-student commit). buildReviewItems must hydrate the pinned student.
    const items = buildReviewItems({
      tasks: [
        task({
          reason: "ungrounded_field",
          field: "father_name",
          student_id: "s1",
          details: { resolution_outcome: "no_match", key_grounded: true, key_confidence: 0.95 },
        }),
      ],
      stagedDocIds: new Set(),
      committedDocsById,
      studentsById,
    });
    expect(items).toEqual([
      {
        taskId: "t1",
        documentId: "committed-doc",
        docLabel: "Admission form",
        field: "father_name",
        reason: "ungrounded_field",
        student: { id: "s1", fullName: "AROHI SEN" },
      },
    ]);
  });

  it("emits one row per doubt, all carrying the document they share", () => {
    // Crop-fidelity raises a task per mismatched field, so a single committed
    // form legitimately produces several rows — each tagged with the document,
    // so a per-document count (the headline) can dedupe them.
    const items = buildReviewItems({
      tasks: [
        task({ id: "t1", field: "admission_no" }),
        task({ id: "t2", field: "date_of_birth" }),
      ],
      stagedDocIds: new Set(),
      committedDocsById,
      studentsById,
    });
    expect(items).toHaveLength(2);
    expect(new Set(items.map((i) => i.documentId))).toEqual(new Set(["committed-doc"]));
  });

  it("does NOT surface a task whose document is still staged (it renders in the main groups)", () => {
    const items = buildReviewItems({
      tasks: [task({ document_id: "staged-doc" })],
      stagedDocIds: new Set(["staged-doc"]),
      committedDocsById,
      studentsById,
    });
    expect(items).toEqual([]);
  });

  it("does NOT surface a task whose document is not committed (rejected or gone)", () => {
    const items = buildReviewItems({
      tasks: [task({ document_id: "rejected-doc" })],
      stagedDocIds: new Set(),
      committedDocsById, // 'rejected-doc' absent → excluded
      studentsById,
    });
    expect(items).toEqual([]);
  });

  it("leaves student null when the task pins none (or it couldn't be hydrated)", () => {
    const items = buildReviewItems({
      tasks: [task({ student_id: null }), task({ id: "t2", student_id: "missing" })],
      stagedDocIds: new Set(),
      committedDocsById,
      studentsById,
    });
    expect(items.map((i) => i.student)).toEqual([null, null]);
  });

  it("skips a task with no document at all", () => {
    const items = buildReviewItems({
      tasks: [task({ document_id: null })],
      stagedDocIds: new Set(),
      committedDocsById,
      studentsById,
    });
    expect(items).toEqual([]);
  });
});
