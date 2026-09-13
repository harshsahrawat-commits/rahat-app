import { describe, it, expect } from "vitest";
import {
  assembleField,
  assembleFields,
  FIELD_KEYS,
  isSchoolField,
  SCHOOL_FIELDS,
  type FieldKey,
} from "./fields";
import type { OcrWord } from "./ocr";

const WORDS: OcrWord[] = [
  { text: "Suresh", box: { x: 0.3, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 }, // 0
  { text: "Kumar", box: { x: 0.42, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.8, page: 1 }, // 1
  { text: "Priya", box: { x: 0.3, y: 0.2, w: 0.08, h: 0.02 }, confidence: 0.95, page: 1 }, // 2
  { text: "12/05/2014", box: { x: 0.3, y: 0.3, w: 0.15, h: 0.02 }, confidence: 0.6, page: 1 }, // 3
];

describe("assembleField", () => {
  it("a null value is a clean not-found (confidence 0, no region)", () => {
    const f = assembleField(WORDS, { value: null, source_token_ids: [] }, "father_name");
    expect(f).toEqual({ value: null, confidence: 0, grounded: false, source_region: null });
  });

  it("a grounded name gets confidence = mean OCR confidence of cited tokens + a region", () => {
    const f = assembleField(
      WORDS,
      { value: "Suresh Kumar", source_token_ids: [0, 1] },
      "father_name",
    );
    expect(f.value).toBe("Suresh Kumar");
    expect(f.grounded).toBe(true);
    expect(f.confidence).toBeCloseTo(0.85); // mean(0.9, 0.8)
    expect(f.source_region).not.toBeNull();
    expect(f.source_region!.page).toBe(1);
  });

  it("keeps an UNGROUNDED value but zeroes confidence and flags it (never dropped)", () => {
    // Model claims father = "Rajesh" but cites the real Suresh/Kumar tokens.
    const f = assembleField(
      WORDS,
      { value: "Rajesh", source_token_ids: [0, 1] },
      "father_name",
    );
    expect(f.value).toBe("Rajesh"); // preserved for the human to see
    expect(f.grounded).toBe(false);
    expect(f.confidence).toBe(0);
  });

  it("halves confidence when a grounded value fails its format check (implausible DOB)", () => {
    // "12/05/2014" is grounded but not ISO — format sanity fails, so confidence halves.
    const f = assembleField(
      WORDS,
      { value: "12/05/2014", source_token_ids: [3] },
      "date_of_birth",
    );
    expect(f.grounded).toBe(true);
    expect(f.confidence).toBeCloseTo(0.3); // 0.6 * 0.5
  });

  it("grounds an ISO DOB converted from a spelled-out form date at full confidence", () => {
    // The real-world case: the form says 31 OCTOBER 2017, the model (per its
    // prompt) returns 2017-10-31. Grounding must hold and the ISO format earns
    // full confidence — this was false-flagged before the date gate existed.
    const words: OcrWord[] = [
      { text: "31", box: { x: 0.3, y: 0.3, w: 0.04, h: 0.02 }, confidence: 0.8, page: 1 },
      { text: "OCTOBER", box: { x: 0.36, y: 0.3, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 },
      { text: "2017", box: { x: 0.48, y: 0.3, w: 0.06, h: 0.02 }, confidence: 0.7, page: 1 },
    ];
    const f = assembleField(
      words,
      { value: "2017-10-31", source_token_ids: [0, 1, 2] },
      "date_of_birth",
    );
    expect(f.grounded).toBe(true);
    expect(f.confidence).toBeCloseTo(0.8); // mean(0.8, 0.9, 0.7), no format penalty
    expect(f.source_region).not.toBeNull();
  });

  it("keeps full confidence for a grounded, well-formed ISO DOB", () => {
    const words: OcrWord[] = [
      { text: "2014-05-12", box: { x: 0.3, y: 0.3, w: 0.15, h: 0.02 }, confidence: 0.7, page: 1 },
    ];
    const f = assembleField(words, { value: "2014-05-12", source_token_ids: [0] }, "date_of_birth");
    expect(f.grounded).toBe(true);
    expect(f.confidence).toBeCloseTo(0.7);
  });

  it("rejects an out-of-range DOB year as a format failure", () => {
    const words: OcrWord[] = [
      { text: "1820-01-01", box: { x: 0.1, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 },
    ];
    const f = assembleField(words, { value: "1820-01-01", source_token_ids: [0] }, "date_of_birth");
    expect(f.confidence).toBeCloseTo(0.45); // grounded 0.9 * 0.5 format penalty
  });
});

describe("assembleFields", () => {
  it("always returns all five field keys, defaulting missing ones to null", () => {
    const out = assembleFields(WORDS, {
      full_name: { value: "Aarav", source_token_ids: [] }, // ungrounded (no tokens)
    });
    expect(Object.keys(out).sort()).toEqual([...FIELD_KEYS].sort());
    expect(out.mother_name.value).toBeNull();
    expect(out.full_name.grounded).toBe(false); // no cited tokens → ungrounded
  });
});

// The locked verification-ownership rule (founder, 2026-07-21): parents confirm
// personal details, the office confirms the values that sit at the intersection
// of Student and School. This pin is what stops the clerk path from quietly
// minting a "confirmed" claim on a parent's own data.
describe("SCHOOL_FIELDS — who may confirm a value", () => {
  it("the admission number is the school's to confirm", () => {
    expect(SCHOOL_FIELDS).toEqual(["admission_no"]);
    expect(isSchoolField("admission_no")).toBe(true);
  });

  it("every personal detail is the PARENT's — never the clerk's to confirm", () => {
    const parentVerifiable: FieldKey[] = [
      "full_name",
      "date_of_birth",
      "father_name",
      "mother_name",
      "father_mobile",
      "mother_mobile",
    ];
    for (const key of parentVerifiable) {
      expect(isSchoolField(key), key).toBe(false);
    }
    // and the two lists together are the whole field set — no field escapes the
    // split when a new one is added
    expect([...SCHOOL_FIELDS, ...parentVerifiable].sort()).toEqual([...FIELD_KEYS].sort());
  });
});
