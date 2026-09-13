/**
 * Tier-1 identity resolution — the pure half (no I/O, red-first testable).
 *
 * Given the admission number extracted from a staged identity form and the
 * school's students, decide which existing records the document COULD belong
 * to, and say so explicitly. The note is the INPUT to the triage policy
 * (lib/ingestion/triage.ts, ADR 0012): a corroborated match auto-attaches, a
 * contradiction or doubt routes to a person — this module itself never merges
 * anything, it only names candidates. (Amends red-team #3 per locked decision
 * 2: identity auto-merges only on corroborated exact-key matches; the old
 * always-human gate is superseded.)
 *
 * Matching is deliberately strict (fork b): admission numbers are unique per
 * student within a school, i.e. precise identifiers — so only case and
 * whitespace are tidied, never zeros or separators ("045" is not "45"). On
 * identity, a missed match costs seconds; a wrong match invites a merge of
 * two children — which is why triage demands corroboration on top of the hit.
 */

export type ResolutionOutcome = "matched" | "multiple" | "no_match" | "no_key";

/** The admission number as read off the form, with its read-quality carried
 * along so review can present a shaky read tentatively (match-but-mark). */
export type ResolutionKey = {
  value: string;
  normalized: string;
  grounded: boolean;
  confidence: number;
};

/** IDs only, never names: documents are school-wide visible while students are
 * division-scoped, so the note points at records and review looks them up
 * under the reviewer's own RLS (fork c). */
export type ResolutionCandidate = {
  student_id: string;
  match_type: "admission_no_exact";
};

/** The transient note written to `documents.resolved_links` (fork e: an
 * annotation on the still-staged draft, not a pipeline stage). Permanent
 * `document_links` edges are written ONLY at commit, never here. */
export type ResolutionPayload = {
  schema: "resolution.v1";
  resolved_at: string;
  tier: "admission_no_exact";
  key: ResolutionKey | null;
  outcome: ResolutionOutcome;
  candidates: ResolutionCandidate[];
};

/** Trim, collapse internal whitespace runs, uppercase — and nothing cleverer.
 * Returns null when nothing usable remains. */
export function normalizeAdmissionNo(raw: string | null): string | null {
  if (raw == null) return null;
  const tidy = raw.trim().replace(/\s+/g, " ").toUpperCase();
  return tidy === "" ? null : tidy;
}

/** Exact match after normalizing BOTH sides — the DB value can be as messy as
 * the form. Students without an admission number never match. */
export function matchAdmissionNo(
  key: string,
  students: { id: string; admission_no: string | null }[],
): ResolutionCandidate[] {
  const target = normalizeAdmissionNo(key);
  if (target === null) return [];
  const out: ResolutionCandidate[] = [];
  for (const s of students) {
    if (normalizeAdmissionNo(s.admission_no) === target) {
      out.push({ student_id: s.id, match_type: "admission_no_exact" });
    }
  }
  return out;
}

/**
 * Build the full resolution.v1 note. Every situation is written down
 * explicitly — an empty note would be ambiguous between "never ran" and "ran,
 * found nothing":
 *  - no usable admission number → 'no_key'  (review offers a manual search)
 *  - zero hits                  → 'no_match' (likely a new student)
 *  - one hit                    → 'matched'  ("same child?" beside the record)
 *  - several hits               → 'multiple' (a register data-quality alarm —
 *    admission numbers are unique per school, so two records sharing one
 *    means a duplicate entry or a typo upstream)
 */
export function assembleResolution(input: {
  field: { value: string | null; grounded: boolean; confidence: number } | null;
  students: { id: string; admission_no: string | null }[];
  resolvedAt: string;
}): ResolutionPayload {
  const base = {
    schema: "resolution.v1" as const,
    resolved_at: input.resolvedAt,
    tier: "admission_no_exact" as const,
  };

  const value = input.field?.value ?? null;
  const normalized = normalizeAdmissionNo(value);
  if (value === null || normalized === null) {
    return { ...base, key: null, outcome: "no_key", candidates: [] };
  }

  const candidates = matchAdmissionNo(normalized, input.students);
  const outcome: ResolutionOutcome =
    candidates.length === 0 ? "no_match" : candidates.length === 1 ? "matched" : "multiple";

  return {
    ...base,
    key: {
      value,
      normalized,
      grounded: input.field?.grounded ?? false,
      confidence: input.field?.confidence ?? 0,
    },
    outcome,
    candidates,
  };
}
