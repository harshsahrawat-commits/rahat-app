import { describe, it, expect } from "vitest";
import { IdentityFormExtractionSchema } from "@/lib/ingestion/identity-form";
import { assembleField, passesFormat, type RawField } from "@/lib/ingestion/fields";
import { isValueGroundedInTokens } from "@/lib/ingestion/source-region";
import { isImplausible } from "@/lib/ingestion/triage";
import type { OcrWord } from "@/lib/ingestion/ocr";

/**
 * Identity-form extraction EVAL CORPUS — the growing contract-regression library
 * for M3's typed extractor (admission forms + ID-card application forms).
 *
 * The extractor's deterministic guardrails are (1) the Zod schema every model
 * response must satisfy via messages.parse(), and (2) the GROUNDING GATE that
 * flags any value not traceable to the OCR tokens the model cited. This corpus
 * pins both: which model shapes are accepted, and — the load-bearing one — that
 * a value must be grounded in its cited tokens, not merely present somewhere on
 * the page. Add a case whenever a real form exposes a gap.
 *
 * No LLM is called; runs on every `npm test`. The behavioural quality of the
 * extraction itself (does a real photo map to the right fields?) is model-
 * dependent and needs a live check against real forms, which Rahat does not
 * have yet (a line on the first-school checklist, #135, from #116). Values in
 * these cases are synthetic — never real students.
 */

describe("identity-form eval — model schema contract (accepted)", () => {
  it("accepts a well-formed admission-form extraction with cited tokens", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "admission_form", label: "admission form", confidence: 0.98 },
      full_name: { value: "Aarav Gupta", source_token_ids: [0, 1] },
      date_of_birth: { value: "2014-05-12", source_token_ids: [7] },
      admission_no: { value: "4521", source_token_ids: [9] },
      father_name: { value: "Suresh Gupta", source_token_ids: [3, 4] },
      mother_name: { value: null, source_token_ids: [] },
      father_mobile: { value: "9812345670", source_token_ids: [11] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(true);
  });

  it("accepts an ID-card performa extraction (same field set, own type)", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "id_card_form", label: "ID card form", confidence: 0.97 },
      full_name: { value: "KAVYA REDDY", source_token_ids: [2, 3] },
      date_of_birth: { value: "2017-11-08", source_token_ids: [8] },
      admission_no: { value: "410233", source_token_ids: [5] },
      father_name: { value: "RAKESH REDDY", source_token_ids: [11, 12] },
      mother_name: { value: "SUNITA", source_token_ids: [14] },
      father_mobile: { value: "9876543210", source_token_ids: [16] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(true);
  });

  it("rejects an extraction missing the parent-mobile fields (the P1.4 widening is not optional)", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "id_card_form", label: "ID card form", confidence: 0.97 },
      full_name: { value: "KAVYA REDDY", source_token_ids: [2, 3] },
      date_of_birth: { value: "2017-11-08", source_token_ids: [8] },
      admission_no: { value: "410233", source_token_ids: [5] },
      father_name: { value: "RAKESH REDDY", source_token_ids: [11, 12] },
      mother_name: { value: "SUNITA", source_token_ids: [14] },
    });
    expect(r.success).toBe(false);
  });

  it("accepts an 'other' document: labelled, every field null", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "other", label: "fee receipt", confidence: 0.9 },
      full_name: { value: null, source_token_ids: [] },
      date_of_birth: { value: null, source_token_ids: [] },
      admission_no: { value: null, source_token_ids: [] },
      father_name: { value: null, source_token_ids: [] },
      mother_name: { value: null, source_token_ids: [] },
      father_mobile: { value: null, source_token_ids: [] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(true);
  });
});

describe("identity-form eval — model schema contract (rejected)", () => {
  it("rejects a missing document_type block", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      full_name: { value: "Aarav", source_token_ids: [0] },
      date_of_birth: { value: null, source_token_ids: [] },
      admission_no: { value: null, source_token_ids: [] },
      father_name: { value: null, source_token_ids: [] },
      mother_name: { value: null, source_token_ids: [] },
      father_mobile: { value: null, source_token_ids: [] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(false);
  });

  it("rejects a type outside the vocabulary (no free-text doc types)", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "report_card", label: "report card", confidence: 0.9 },
      full_name: { value: null, source_token_ids: [] },
      date_of_birth: { value: null, source_token_ids: [] },
      admission_no: { value: null, source_token_ids: [] },
      father_name: { value: null, source_token_ids: [] },
      mother_name: { value: null, source_token_ids: [] },
      father_mobile: { value: null, source_token_ids: [] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(false);
  });

  it("rejects a numeric value (must be string | null so leading zeros survive)", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "admission_form", label: null, confidence: 1 },
      full_name: { value: "Aarav", source_token_ids: [0] },
      date_of_birth: { value: null, source_token_ids: [] },
      admission_no: { value: 4521, source_token_ids: [9] }, // number, not string
      father_name: { value: null, source_token_ids: [] },
      mother_name: { value: null, source_token_ids: [] },
      father_mobile: { value: null, source_token_ids: [] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(false);
  });

  it("rejects non-integer token ids", () => {
    const r = IdentityFormExtractionSchema.safeParse({
      document_type: { type: "admission_form", label: null, confidence: 1 },
      full_name: { value: "Aarav", source_token_ids: [0.5] },
      date_of_birth: { value: null, source_token_ids: [] },
      admission_no: { value: null, source_token_ids: [] },
      father_name: { value: null, source_token_ids: [] },
      mother_name: { value: null, source_token_ids: [] },
      father_mobile: { value: null, source_token_ids: [] },
      mother_mobile: { value: null, source_token_ids: [] },
    });
    expect(r.success).toBe(false);
  });
});

const FORM: OcrWord[] = [
  { text: "Father", box: { x: 0.1, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.99, page: 1 }, // 0
  { text: "Suresh", box: { x: 0.3, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.92, page: 1 }, // 1
  { text: "Mother", box: { x: 0.1, y: 0.2, w: 0.1, h: 0.02 }, confidence: 0.99, page: 1 }, // 2
  { text: "Priya", box: { x: 0.3, y: 0.2, w: 0.08, h: 0.02 }, confidence: 0.9, page: 1 }, // 3
];

describe("identity-form eval — grounding gate guardrails", () => {
  it("GUARDRAIL: a value must be grounded in the tokens it cites, not just present on the page", () => {
    // father="Priya" cited to the mother-row token: on the page, but wrong cell.
    const raw: RawField = { value: "Priya", source_token_ids: [1] }; // cites the Suresh token
    expect(isValueGroundedInTokens(FORM, raw.source_token_ids, raw.value)).toBe(false);
    const field = assembleField(FORM, raw, "father_name");
    expect(field.grounded).toBe(false);
    expect(field.confidence).toBe(0); // flagged for the human, never a confident draft
    expect(field.value).toBe("Priya"); // but never silently dropped
  });

  it("GUARDRAIL: a fabricated value not on the page is caught", () => {
    const field = assembleField(FORM, { value: "Rajesh", source_token_ids: [1] }, "father_name");
    expect(field.grounded).toBe(false);
  });

  it("a correctly-cited value is grounded and gets a source region", () => {
    const field = assembleField(FORM, { value: "Suresh", source_token_ids: [1] }, "father_name");
    expect(field.grounded).toBe(true);
    expect(field.source_region).not.toBeNull();
    expect(field.confidence).toBeGreaterThan(0);
  });

  it("GUARDRAIL: an ISO DOB converted from the form's own spelling stays grounded", () => {
    // The ID-card performa regime: the form writes "8-11-2017", the model (per
    // its prompt) returns "2017-11-08". Same date, different spelling — must
    // ground; a DIFFERENT date cited to the same token must not.
    const words: OcrWord[] = [
      { text: "8-11-2017", box: { x: 0.3, y: 0.3, w: 0.12, h: 0.02 }, confidence: 0.9, page: 1 },
    ];
    const same = assembleField(words, { value: "2017-11-08", source_token_ids: [0] }, "date_of_birth");
    expect(same.grounded).toBe(true);
    expect(same.confidence).toBeGreaterThan(0);
    const different = assembleField(words, { value: "2017-11-09", source_token_ids: [0] }, "date_of_birth");
    expect(different.grounded).toBe(false);
    expect(different.confidence).toBe(0);
  });

  it("GUARDRAIL: an implausible DOB year is penalised even when grounded", () => {
    const words: OcrWord[] = [
      { text: "1820-01-01", box: { x: 0.3, y: 0.3, w: 0.15, h: 0.02 }, confidence: 1, page: 1 },
    ];
    const field = assembleField(words, { value: "1820-01-01", source_token_ids: [0] }, "date_of_birth");
    expect(field.grounded).toBe(true);
    expect(field.confidence).toBeLessThan(1); // format penalty applied
  });

  it("a parent mobile written with separators grounds against its cited tokens", () => {
    // The form writes "98765 43210"; the model (per its prompt) returns bare
    // digits. Normalization strips separators on both sides — must ground.
    const words: OcrWord[] = [
      { text: "98765", box: { x: 0.3, y: 0.4, w: 0.08, h: 0.02 }, confidence: 0.94, page: 1 },
      { text: "43210", box: { x: 0.4, y: 0.4, w: 0.08, h: 0.02 }, confidence: 0.92, page: 1 },
    ];
    const field = assembleField(words, { value: "9876543210", source_token_ids: [0, 1] }, "father_mobile");
    expect(field.grounded).toBe(true);
    expect(field.confidence).toBeGreaterThan(0.9); // 10-digit format passes, no penalty
  });

  it("GUARDRAIL (Fix 3): two numbers in one cell — the first grounds on its own token, not on the whole cell", () => {
    // The performa cell reads "9876543210 / 9123456780"; the rule (plan 1.4) is
    // take the first. Cited to its own token, the first number is a complete
    // digit run and grounds. But when the WHOLE cell is cited the slash drops in
    // normalization, so the first number's last digit abuts the second number's
    // first digit — no longer a complete run. Under Fix 3's digit-boundary rule
    // that no longer grounds: the value is flagged for a person rather than
    // assembled across a numeric boundary (safer; the take-the-first behavior is
    // preserved when the model cites the number's own token).
    const words: OcrWord[] = [
      { text: "9876543210", box: { x: 0.3, y: 0.4, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 },
      { text: "/", box: { x: 0.41, y: 0.4, w: 0.01, h: 0.02 }, confidence: 0.9, page: 1 },
      { text: "9123456780", box: { x: 0.43, y: 0.4, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 },
    ];
    expect(
      assembleField(words, { value: "9876543210", source_token_ids: [0] }, "father_mobile").grounded,
    ).toBe(true);
    expect(
      assembleField(words, { value: "9876543210", source_token_ids: [0, 1, 2] }, "father_mobile")
        .grounded,
    ).toBe(false);
  });

  it("GUARDRAIL (Fix 3): a mobile that is a substring of a longer numeric token is not grounded", () => {
    // A 10-digit value must not ground against a 12-digit token that merely
    // contains it — otherwise a stranger's number could auto-commit as a parent
    // contact. The value is kept (never dropped) but flagged for a person.
    const words: OcrWord[] = [
      { text: "987654321099", box: { x: 0.3, y: 0.4, w: 0.12, h: 0.02 }, confidence: 1, page: 1 },
    ];
    const field = assembleField(
      words,
      { value: "9876543210", source_token_ids: [0] },
      "father_mobile",
    );
    expect(field.grounded).toBe(false);
    expect(field.confidence).toBe(0);
    expect(field.value).toBe("9876543210");
  });

  it("GUARDRAIL: a malformed mobile is kept but penalised (soft format signal)", () => {
    // 9 digits — a dropped digit is the classic handwriting misread. The value
    // is never dropped, but confidence is halved so Phase 2 won't invite it
    // without a person looking first.
    const words: OcrWord[] = [
      { text: "987654321", box: { x: 0.3, y: 0.4, w: 0.1, h: 0.02 }, confidence: 1, page: 1 },
    ];
    const field = assembleField(words, { value: "987654321", source_token_ids: [0] }, "father_mobile");
    expect(field.grounded).toBe(true);
    expect(field.confidence).toBeLessThanOrEqual(0.5);
    expect(field.value).toBe("987654321"); // kept, never silently dropped

    // A landline-shaped or 0/+91-prefixed leftover fails the same soft gate.
    const words2: OcrWord[] = [
      { text: "01123456789", box: { x: 0.3, y: 0.5, w: 0.1, h: 0.02 }, confidence: 1, page: 1 },
    ];
    const field2 = assembleField(
      words2,
      { value: "01123456789", source_token_ids: [0] },
      "mother_mobile",
    );
    expect(field2.confidence).toBeLessThanOrEqual(0.5);
  });
});

// Fix 2: triage's isImplausible now also rejects a value that fails its field's
// basic content format, so a grounded-but-garbage value (a name with no letter,
// a malformed mobile) becomes a routed doubt instead of auto-committing onto a
// child's record. passesFormat holds the rules; these pin the guardrail.
describe("identity-form eval — content-format guardrail (Fix 2)", () => {
  it("GUARDRAIL: a name with no letter is implausible (must not auto-commit)", () => {
    expect(passesFormat("full_name", "12")).toBe(false);
    expect(isImplausible("full_name", "12")).toBe(true);
  });

  it("GUARDRAIL: a malformed mobile is implausible", () => {
    expect(isImplausible("father_mobile", "12345")).toBe(true); // not [6-9]\d{9}
    expect(isImplausible("mother_mobile", "01123456789")).toBe(true); // 0-prefixed/11 digits
  });

  it("GUARDRAIL: a non-alphanumeric admission number is implausible", () => {
    expect(isImplausible("admission_no", "//")).toBe(true);
  });

  it("does not flag legitimate values — a well-formed field or a Devanagari name", () => {
    expect(isImplausible("full_name", "आरव वर्मा")).toBe(false); // unicode letters count
    expect(isImplausible("father_mobile", "9876543210")).toBe(false);
    expect(isImplausible("admission_no", "501234")).toBe(false);
    expect(isImplausible("father_name", "RAKESH VERMA")).toBe(false);
  });
});
