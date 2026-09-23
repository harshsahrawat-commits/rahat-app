import type { OcrWord } from "@/lib/ingestion/ocr";
import {
  citedWords,
  isDateGroundedInTokens,
  isValueGroundedInTokens,
  resolveSourceRegion,
  type SourceRegion,
} from "@/lib/ingestion/source-region";

/**
 * The core identity fields the identity-form extractor pulls. The original
 * five (decision #7) are the durable identity a student record is built from;
 * the parent mobiles were added by the parent program's Phase 1.4 (amending
 * the five-field lock) — they are Phase 2's invite targets, so they must ride
 * the same grounding gate as everything else. The stored original scan stays
 * the backstop for every other filled-in field.
 */
export const FIELD_KEYS = [
  "full_name",
  "date_of_birth",
  "admission_no",
  "father_name",
  "mother_name",
  "father_mobile",
  "mother_mobile",
] as const;

export type FieldKey = (typeof FIELD_KEYS)[number];

/**
 * The Student↔School intersection fields: values the SCHOOL assigns, which the
 * office owns — the clerk reviews them and may confirm them as their own act.
 *
 * The locked verification-ownership rule (founder, 2026-07-21):
 * > "Only personal details of parents and students can be confirmed by the
 * > parents. Any values that sit at the intersection of Student and School
 * > should be sent to the clerk to review and confirm."
 *
 * So everything NOT listed here is parent-verifiable — the child's own name and
 * date of birth, the parents' names and mobiles — and only the parent may
 * confirm it (Phase 2's notification). A clerk who types one of those supplies
 * the value (it becomes human-entered) but never verifies it. Class, division,
 * section, roll number and house join this list as they start being extracted;
 * today the admission number is the only one.
 *
 * This is the ONE place the split is written down — never duplicate the list.
 * It is a DIFFERENT axis from `NON_KEY_FIELDS` (lib/ingestion/triage.ts): that
 * one decides what BLOCKS a commit, this one decides WHO may confirm a value.
 */
export const SCHOOL_FIELDS = ["admission_no"] as const;

export type SchoolField = (typeof SCHOOL_FIELDS)[number];

/** True for a Student↔School field the clerk may confirm, false for every
 * parent-verifiable one. See {@link SCHOOL_FIELDS} for the locked rule. */
export function isSchoolField(key: FieldKey): boolean {
  return (SCHOOL_FIELDS as readonly FieldKey[]).includes(key);
}

/**
 * One extracted field, as stored under `documents.extraction.fields[key]`.
 * `confidence` is DERIVED from observable signals (grounding × OCR confidence ×
 * format sanity), never the model's self-rating. `grounded` is the load-bearing
 * flag: false means the value could not be traced to the tokens the model cited
 * — surfaced to the reviewer, never auto-committed. `source_region` is live
 * provenance: the exceptions queue renders it as a scan crop next to each
 * doubted value (`app/[school]/tasks/ScanCrop.tsx`, old repository PR #156), and the
 * commit-time fidelity check re-OCRs the same regions (`crop-fidelity.ts`).
 */
export type ExtractedField = {
  value: string | null;
  confidence: number;
  grounded: boolean;
  source_region: SourceRegion | null;
  /**
   * How this value earned `grounded: true`. Absent means the default —
   * token-text grounding (the value traced to its cited OCR tokens). Set to
   * `"region_read"` only when token grounding FAILED but the blind crop arbiter
   * (a second, independent model read of the exact scan region) agreed with the
   * value (`region-read.ts`). Never backfilled onto old rows.
   */
  grounded_via?: "region_read";
  /**
   * The blind crop arbiter's second opinion on this value, recorded whenever the
   * arbiter ran on it — agree OR disagree (the read is evidence either way).
   * `text` is exactly what the arbiter read from the region's crop (no field
   * name, no expected value shown to it). PII: persisted ONLY here, inside the
   * school-scoped `documents.extraction` — never in an event or a task payload.
   */
  region_read?: { text: string | null; model: string; at: string };
};

/**
 * Confidence stamped on a value grounded by the blind crop arbiter (two
 * independent model reads agreeing), before the format-sanity penalty. Chosen
 * deliberately ABOVE `LOW_CONFIDENCE_KEY_THRESHOLD` (0.5, in `triage.ts`) so an
 * arbiter-grounded admission number may still key resolution, yet BELOW the
 * typical token-grounded OCR confidences (~0.85-0.98) so the second-opinion
 * origin stays visible in the number. Halved by the arbiter when the value
 * fails its format check, same as token-grounded confidence.
 */
export const REGION_READ_CONFIDENCE = 0.7;

/**
 * The document types the identity extractor can classify. Two are extractable
 * — the admission form (creates a student) and the ID-card application form
 * (filled about a student, same five identity fields, admission number
 * included). 'other' is everything else: classified, null fields, never
 * fabricated identity data. The Zod enum in `identity-form.ts` is built from
 * this list, so the model contract and the stored payload can't drift.
 */
export const IDENTITY_DOC_TYPES = ["admission_form", "id_card_form", "other"] as const;

export type IdentityDocType = (typeof IDENTITY_DOC_TYPES)[number];

/** The subset that actually carries extractable identity — the doc types whose
 * staged drafts feed Tier-1 resolution. One place to extend when the next form
 * type lands, so the server guard and the capture chain can't drift apart. */
export const EXTRACTABLE_IDENTITY_TYPES = ["admission_form", "id_card_form"] as const;

export type ExtractableIdentityType = (typeof EXTRACTABLE_IDENTITY_TYPES)[number];

export function isExtractableIdentityType(
  docType: string | null | undefined,
): docType is ExtractableIdentityType {
  return (EXTRACTABLE_IDENTITY_TYPES as readonly string[]).includes(docType ?? "");
}

/** The model's document-type classification (its own judgment — a human
 * confirms it later). An 'other' document comes back flagged, with null
 * fields, rather than as fabricated identity data. */
export type DocTypeGuess = {
  type: IdentityDocType;
  label: string | null;
  confidence: number;
};

/** What the model returns per field: the value plus the OCR token ids it read
 * that value from. Geometry and grounding are derived from the ids, never asked
 * of the model. */
export type RawField = { value: string | null; source_token_ids: number[] };

/** The typed draft written to `documents.extraction.fields` (sibling to `.ocr`,
 * which is never touched). A re-extract overwrites this cleanly. The schema tag
 * was "admission_form" before the ID-card generalization; nothing reads the old
 * shape (the only prod row carrying it is a null-fields test doc slated for the
 * pre-alpha wipe). */
export type FieldsPayload = {
  schema: "identity_form";
  model: string;
  extractedAt: string;
  docType: DocTypeGuess;
  fields: Record<FieldKey, ExtractedField>;
};

function meanCitedConfidence(words: OcrWord[], tokenIds: number[]): number {
  const cited = citedWords(words, tokenIds);
  if (cited.length === 0) return 0;
  return cited.reduce((sum, w) => sum + (w.confidence ?? 0), 0) / cited.length;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A cheap, deterministic sanity check per field. Inside this module it is a
 * soft signal folded into confidence (a form value that fails format is flagged
 * low, never dropped). Exported because triage's `isImplausible` reuses the same
 * rules as a hard gate: a grounded value that fails its content format (a name
 * with no letter, a malformed mobile, a non-alphanumeric admission number) must
 * route to a person rather than auto-commit a garbage identity record. */
export function passesFormat(key: FieldKey, value: string): boolean {
  const v = value.trim();
  if (v === "") return false;
  if (key === "date_of_birth") {
    if (!ISO_DATE.test(v)) return false;
    const d = new Date(`${v}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return false;
    const year = d.getUTCFullYear();
    return year >= 1900 && year <= new Date().getUTCFullYear();
  }
  if (key === "admission_no") return /[a-z0-9]/i.test(v);
  // Indian mobile: exactly 10 digits starting 6-9 (the prompt strips +91/0 and
  // separators). A 9-digit read is the classic dropped-handwritten-digit
  // misread — halved confidence keeps it out of Phase 2's invite targets
  // until a person looks.
  if (key === "father_mobile" || key === "mother_mobile") return /^[6-9]\d{9}$/.test(v);
  // names: must carry at least one letter (unicode-aware, so Devanagari counts)
  return /\p{L}/u.test(v);
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Turn one raw model field into a stored {@link ExtractedField} — the whole
 * confidence/grounding/provenance derivation for a single value.
 *
 * A null value is a clean "not found" (confidence 0). Otherwise the value is run
 * through the grounding gate; an ungrounded value is KEPT (never silently
 * dropped) but pinned to confidence 0 and `grounded: false` so the reviewer's
 * attention is drawn to it. A grounded value's confidence is the mean OCR
 * confidence of its cited tokens, halved if it fails the format sanity check.
 */
export function assembleField(
  words: OcrWord[],
  raw: RawField,
  key: FieldKey,
): ExtractedField {
  const value = raw.value?.trim() ? raw.value.trim() : null;
  if (value === null) {
    return { value: null, confidence: 0, grounded: false, source_region: null };
  }

  const tokenIds = raw.source_token_ids ?? [];
  // DOB is the one field whose value legitimately differs in FORM from the
  // tokens (the prompt converts to ISO; the form writes DD/MM/YYYY or a spelled
  // month), so it gets the date-aware gate as a fallback.
  const grounded =
    isValueGroundedInTokens(words, tokenIds, value) ||
    (key === "date_of_birth" && isDateGroundedInTokens(words, tokenIds, value));
  const source_region = resolveSourceRegion(words, tokenIds);

  let confidence = 0;
  if (grounded) {
    const ocr = meanCitedConfidence(words, tokenIds);
    confidence = round3(ocr * (passesFormat(key, value) ? 1 : 0.5));
  }

  return { value, confidence, grounded, source_region };
}

/** Assemble every extracted field from the model's raw output. Missing keys
 * default to an empty (null) field, so a partial model response never throws. */
export function assembleFields(
  words: OcrWord[],
  raws: Partial<Record<FieldKey, RawField>>,
): Record<FieldKey, ExtractedField> {
  const out = {} as Record<FieldKey, ExtractedField>;
  for (const key of FIELD_KEYS) {
    out[key] = assembleField(
      words,
      raws[key] ?? { value: null, source_token_ids: [] },
      key,
    );
  }
  return out;
}
