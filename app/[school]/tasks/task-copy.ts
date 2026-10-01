/**
 * Pure microcopy derivation for the exceptions queue — kept out of the
 * components so the exact wording (brand: sentence case, calm, no exclamation
 * marks, plain language) is pinned by tests. One line per doubt class in the
 * DOUBT_REASONS vocabulary (lib/ingestion/triage.ts); an unknown reason still
 * gets a safe generic line, because a doubt must never be invisible just
 * because its wording hasn't been written yet.
 */

const REASON_LINES: Record<string, string> = {
  no_name: "No student name could be read from the form.",
  ungrounded_field: "This doesn't match what's written on the form — check the scan.",
  implausible_value: "This doesn't look right — check the scan.",
  no_key: "No admission number on the form.",
  low_confidence_key: "The admission number was hard to read — check the scan.",
  multiple_match: "Two students already share this admission number.",
  name_contradiction: "The admission number belongs to a student with a different name.",
  weak_name_match:
    "The number matched a student, but only an initial of the name lines up — please confirm it's the same child.",
  dob_contradiction: "The date of birth doesn't match that student's record.",
  value_conflict: "This detail differs from that student's record.",
  // The capturer holds no single half, so the office chooses the Class the
  // child joins below (#84); the hidden split itself never reaches the screen.
  division_ambiguous: "A new child for the register: choose below where they join.",
  out_of_authority: "Checked and ready — adding students needs the office.",
  stale_resolution: "The register changed while this was being processed.",
  register_conflict: "This admission number is already on the register.",
  crop_mismatch: "The saved value may not match the scan — check it.",
};

export function reasonLine(reason: string): string {
  return REASON_LINES[reason] ?? "Take a look at this document.";
}

const FIELD_LABELS: Record<string, string> = {
  full_name: "Name",
  date_of_birth: "Date of birth",
  admission_no: "Admission number",
  father_name: "Father's name",
  mother_name: "Mother's name",
  father_mobile: "Father's mobile",
  mother_mobile: "Mother's mobile",
};

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

/**
 * The line under a field that is editable without carrying a doubt of its own —
 * the school-assigned values the office owns (the admission number today), which
 * stay editable so a misread number can be corrected rather than dead-ending on
 * a register conflict. It must read as an invitation to check, not as an alarm:
 * nothing is wrong with this value as far as the check could tell.
 */
export const CHECK_AGAINST_SCAN = "Check this against the scan — correct it if it was read wrong.";

export function queueCount(documents: number): string {
  if (documents === 0) return "Nothing needs a look right now.";
  if (documents === 1) return "1 document needs a look.";
  return `${documents} documents need a look.`;
}

/**
 * The number the headline speaks for — DOCUMENTS, across every visible section
 * of the queue: the doubt groups, the committed forms to double-check, and the
 * unfinished checks. Counting only some of the sections let the page say
 * "nothing needs a look" directly above a populated list.
 *
 * Groups and unfinished checks are already one entry per document. The review
 * section is not: it lists one row per open doubt, and crop-fidelity opens one
 * per mismatched field, so a single form with two bad values would otherwise be
 * announced as "2 documents" above a list holding one. Hence the dedupe — the
 * headline says "documents" and must mean it. (Review rows sit on committed
 * documents while the other two sections are staged ones, so the sections can't
 * overlap each other.)
 *
 * Documents Rahat couldn't read (issue #107) are one entry per document too,
 * and sit at statuses none of the other sections show, so they add straight on.
 *
 * Zero here is true only when every section is empty, which is exactly when
 * the "all caught up" empty state shows.
 */
export function queueTotal(counts: {
  groups: number;
  reviewItems: { documentId: string }[];
  unfinished: number;
  unread?: number;
}): number {
  const reviewDocuments = new Set(counts.reviewItems.map((i) => i.documentId));
  return counts.groups + reviewDocuments.size + counts.unfinished + (counts.unread ?? 0);
}

/** What the office hears after "Try again" on a document Rahat couldn't read
 * (issue #107). The outcomes are the register check's, plus "not-a-form". */
export function retryOutcomeLine(outcome: string | undefined): string {
  if (outcome === "committed") return "Read and added to the register.";
  if (outcome === "attached") return "Read and matched to a student.";
  if (outcome === "queued") return "Read. It needs a look — it's in the list above.";
  if (outcome === "not-a-form") {
    return "Read again: it still doesn't look like an admission or ID-card form.";
  }
  return "Read and saved.";
}
