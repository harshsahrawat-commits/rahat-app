import { describe, it, expect } from "vitest";
import { arbitrateField, blindReadAgrees } from "@/lib/ingestion/region-read";
import { REGION_READ_CONFIDENCE, type ExtractedField } from "@/lib/ingestion/fields";
import { isValueGroundedInTokens } from "@/lib/ingestion/source-region";
import type { OcrWord } from "@/lib/ingestion/ocr";

/**
 * Blind crop-read ARBITER eval corpus — the guardrail-regression library for
 * Phase C's second, independent model read (`region-read.ts`).
 *
 * The arbiter's contract: when token-text grounding fails, a BLIND read of the
 * exact scan region can still ground a value — but ONLY when that read actually
 * agrees, and the reader never sees the field name or the expected value, so it
 * cannot confabulate agreement. This corpus pins the load-bearing shapes: a
 * genuine OCR misread the arbiter rescues, a real disagreement it leaves flagged,
 * an unreadable crop, the merged-cell mobile (rule 2), and — the wall that must
 * never fall — a fabricated value the arbiter refuses to ground.
 *
 * No LLM is called; the "model reads" are literal strings, so it runs on every
 * `npm test`. Behavioural quality of the real reads is not checked by any test
 * in this repository yet (a line on the first-school checklist, #135, from
 * #116). Values are synthetic.
 */

const ungrounded = (value: string): ExtractedField => ({
  value,
  confidence: 0,
  grounded: false,
  source_region: { page: 1, box: { x: 0.3, y: 0.3, w: 0.2, h: 0.03 } },
});

const AT = "2026-07-21T00:00:00.000Z";

describe("region-read eval — the arbiter grounds a genuine OCR misread", () => {
  it("GUARDRAIL: a DOB the OCR garbled, read correctly from its own crop, grounds via region_read at 0.7", () => {
    // The 11237126 shape: the form's D.O.B is "13 OCT 2017"; Google OCR read the
    // "13" as "1.3", so token grounding produced 2017-10-03 and the model's
    // correct 2017-10-13 could not ground. A blind read of the DOB crop returns
    // "13 OCT 2017" — the date-aware compare grounds it.
    const out = arbitrateField("date_of_birth", ungrounded("2017-10-13"), "13 OCT 2017", AT);
    expect(out.grounded).toBe(true);
    expect(out.grounded_via).toBe("region_read");
    expect(out.confidence).toBe(REGION_READ_CONFIDENCE); // 0.7, DOB format passes
    expect(out.region_read).toEqual({ text: "13 OCT 2017", model: expect.any(String), at: AT });
  });

  it("GUARDRAIL: a name the OCR mangled, confirmed by its crop, grounds at 0.7", () => {
    const out = arbitrateField("father_name", ungrounded("RAJESH"), "RAJESH", AT);
    expect(out.grounded).toBe(true);
    expect(out.grounded_via).toBe("region_read");
    expect(out.confidence).toBe(0.7);
  });
});

describe("region-read eval — the arbiter stays conservative", () => {
  it("GUARDRAIL: a disagreeing crop leaves the value ungrounded, but records the second opinion", () => {
    // The crop actually reads the OCR's version, not the model's — no rescue.
    const out = arbitrateField("father_name", ungrounded("RAJESH"), "SANTOSH", AT);
    expect(out.grounded).toBe(false);
    expect(out.grounded_via).toBeUndefined();
    expect(out.confidence).toBe(0);
    expect(out.region_read?.text).toBe("SANTOSH"); // evidence, even in disagreement
  });

  it("GUARDRAIL: an unreadable (null) crop read never grounds", () => {
    const out = arbitrateField("date_of_birth", ungrounded("2017-10-13"), null, AT);
    expect(out.grounded).toBe(false);
    expect(out.region_read?.text).toBeNull();
  });

  it("GUARDRAIL: a fabricated value — in NEITHER the tokens NOR the blind read — never grounds", () => {
    // Token side: the value is nowhere in the cited OCR tokens.
    const tokens: OcrWord[] = [
      { text: "SANTOSH", box: { x: 0.3, y: 0.3, w: 0.1, h: 0.02 }, confidence: 0.95, page: 1 },
      { text: "KUMAR", box: { x: 0.42, y: 0.3, w: 0.1, h: 0.02 }, confidence: 0.95, page: 1 },
    ];
    expect(isValueGroundedInTokens(tokens, [0, 1], "MANOJ SINGH")).toBe(false);
    // Blind side: the crop reads the real name, not the fabricated one.
    expect(blindReadAgrees("father_name", "MANOJ SINGH", "SANTOSH KUMAR")).toBe(false);
    const out = arbitrateField("father_name", ungrounded("MANOJ SINGH"), "SANTOSH KUMAR", AT);
    expect(out.grounded).toBe(false);
  });
});

describe("region-read eval — merged-cell mobile (Phase A rule 2, reused)", () => {
  it("GUARDRAIL: a father mobile read from the fused father/mother cell still grounds (rule 2)", () => {
    // The crop of the father-mobile cell legitimately contains BOTH numbers
    // ("9911002772/7701942213"); rule 2 grounds the first without a new rule.
    const out = arbitrateField(
      "father_mobile",
      ungrounded("9911002772"),
      "9911002772/7701942213",
      AT,
    );
    expect(out.grounded).toBe(true);
    expect(out.grounded_via).toBe("region_read");
    expect(out.confidence).toBe(0.7); // valid 10-digit mobile, format passes
  });
});
