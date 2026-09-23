import { describe, it, expect } from "vitest";
import {
  resolveSourceRegion,
  isValueGroundedInTokens,
  isDateGroundedInTokens,
} from "./source-region";
import type { OcrWord } from "./ocr";

// A tiny two-cell admission form: father's name in one row, mother's in the next.
// Indices are the token ids the model cites.
const WORDS: OcrWord[] = [
  { text: "Father", box: { x: 0.1, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.99, page: 1 }, // 0
  { text: "Suresh", box: { x: 0.3, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.95, page: 1 }, // 1
  { text: "Kumar", box: { x: 0.42, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 }, // 2
  { text: "Mother", box: { x: 0.1, y: 0.2, w: 0.1, h: 0.02 }, confidence: 0.99, page: 1 }, // 3
  { text: "Priya", box: { x: 0.3, y: 0.2, w: 0.08, h: 0.02 }, confidence: 0.93, page: 1 }, // 4
  { text: "12/05/2014", box: { x: 0.3, y: 0.3, w: 0.15, h: 0.02 }, confidence: 0.8, page: 2 }, // 5 (page 2)
];

describe("resolveSourceRegion — union box from cited tokens", () => {
  it("unions adjacent tokens into one rectangle", () => {
    const region = resolveSourceRegion(WORDS, [1, 2]);
    expect(region).not.toBeNull();
    expect(region!.page).toBe(1);
    // spans Suresh (x 0.3..0.4) + Kumar (x 0.42..0.52), same row
    expect(region!.box.x).toBeCloseTo(0.3);
    expect(region!.box.y).toBeCloseTo(0.1);
    expect(region!.box.w).toBeCloseTo(0.22); // 0.52 - 0.3
    expect(region!.box.h).toBeCloseTo(0.02);
  });

  it("returns null when no cited token resolves", () => {
    expect(resolveSourceRegion(WORDS, [])).toBeNull();
    expect(resolveSourceRegion(WORDS, [99, -1, 1.5])).toBeNull();
  });

  it("ignores out-of-range and malformed ids but keeps the valid ones", () => {
    const region = resolveSourceRegion(WORDS, [1, 99, -3, 2]);
    expect(region!.box.w).toBeCloseTo(0.22);
  });

  it("keeps a single page when cited tokens span pages (dominant page wins)", () => {
    // ids 1,2 on page 1; id 5 on page 2 → page 1 has more, so page 2 is dropped.
    const region = resolveSourceRegion(WORDS, [1, 2, 5]);
    expect(region!.page).toBe(1);
    expect(region!.box.x).toBeCloseTo(0.3);
    expect(region!.box.w).toBeCloseTo(0.22);
  });

  it("breaks a page tie toward the lower page number", () => {
    // one token per page → tie → page 1.
    const region = resolveSourceRegion(WORDS, [1, 5]);
    expect(region!.page).toBe(1);
  });

  it("clamps the union box into 0..1", () => {
    const wide: OcrWord[] = [
      { text: "edge", box: { x: 0.9, y: 0.9, w: 0.5, h: 0.5 }, confidence: 1, page: 1 },
    ];
    const region = resolveSourceRegion(wide, [0]);
    expect(region!.box.x).toBeCloseTo(0.9);
    expect(region!.box.w).toBeCloseTo(0.1); // clamped to the page edge
    expect(region!.box.h).toBeCloseTo(0.1);
  });
});

describe("isValueGroundedInTokens — the grounding gate", () => {
  it("passes when the value is contained in the cited tokens", () => {
    expect(isValueGroundedInTokens(WORDS, [1, 2], "Suresh Kumar")).toBe(true);
  });

  it("is punctuation- and spacing-insensitive (a date read as one token)", () => {
    expect(isValueGroundedInTokens(WORDS, [5], "12-05-2014")).toBe(true);
  });

  it("REJECTS the wrong-cell transposition: father's name cited from the mother cell", () => {
    // The model claims father = "Priya" but cites the mother-row token (id 4).
    // A whole-document substring check would pass (Priya is on the page); the
    // grounding gate must catch that it isn't in the cited tokens.
    expect(isValueGroundedInTokens(WORDS, [4], "Suresh")).toBe(false);
  });

  it("rejects a fabricated value cited to real tokens", () => {
    expect(isValueGroundedInTokens(WORDS, [1, 2], "Rajesh")).toBe(false);
  });

  it("returns false with nothing to stand on (null value or no cited tokens)", () => {
    expect(isValueGroundedInTokens(WORDS, [1], null)).toBe(false);
    expect(isValueGroundedInTokens(WORDS, [], "Suresh")).toBe(false);
    expect(isValueGroundedInTokens(WORDS, [1], "   ")).toBe(false);
  });

  it("grounds a Devanagari value against a Devanagari token", () => {
    const hindi: OcrWord[] = [
      { text: "सुरेश", box: { x: 0.1, y: 0.1, w: 0.1, h: 0.02 }, confidence: 0.9, page: 1 },
    ];
    expect(isValueGroundedInTokens(hindi, [0], "सुरेश")).toBe(true);
    expect(isValueGroundedInTokens(hindi, [0], "प्रिया")).toBe(false);
  });
});

// A purely-numeric value (a mobile, an all-digit admission number) must appear
// as a COMPLETE digit run in the no-separator join of the cited tokens — not as
// a substring inside a longer number. This blocks a stranger's contact from
// grounding just because the real value's digits are a prefix of it.
describe("isValueGroundedInTokens — Fix 3: digit-boundary for all-digit values", () => {
  const asWords = (texts: string[]): OcrWord[] =>
    texts.map((text, i) => ({
      text,
      box: { x: 0.1 * i, y: 0.1, w: 0.08, h: 0.02 },
      confidence: 0.9,
      page: 1,
    }));

  it("a valid mobile that is its own cited token grounds", () => {
    expect(isValueGroundedInTokens(asWords(["9876543210"]), [0], "9876543210")).toBe(true);
  });

  it("a mobile split across adjacent tokens whose join is the exact run grounds", () => {
    expect(isValueGroundedInTokens(asWords(["98765", "43210"]), [0, 1], "9876543210")).toBe(true);
  });

  it("a mobile that is a substring of a longer numeric token does NOT ground", () => {
    expect(isValueGroundedInTokens(asWords(["987654321099"]), [0], "9876543210")).toBe(false);
  });

  it("a purely-numeric admission '045' does not ground against a token '0456'", () => {
    expect(isValueGroundedInTokens(asWords(["0456"]), [0], "045")).toBe(false);
  });

  it("an all-digit value abutting another number in the same cell does not ground", () => {
    // "9876543210 / 9123456780" → the slash drops in normalization, so the two
    // numbers join with no boundary; the first is no longer a complete run.
    expect(
      isValueGroundedInTokens(asWords(["9876543210", "/", "9123456780"]), [0, 1, 2], "9876543210"),
    ).toBe(false);
  });

  it("a value containing a letter keeps plain-substring grounding (alphanumeric admission)", () => {
    // Letters mean the no-separator join is legitimately needed, so the
    // digit-boundary rule does not apply: an alphanumeric value still grounds as
    // a substring.
    expect(isValueGroundedInTokens(asWords(["ADM", "0456"]), [0, 1], "adm045")).toBe(true);
  });

  it("requireDigitRun:false restores plain-substring grounding for all-digit values", () => {
    // The default enforces the digit boundary (extraction grounding)…
    expect(isValueGroundedInTokens(asWords(["987654321099"]), [0], "9876543210")).toBe(false);
    // …but a soft presence caller (crop-fidelity's stitched re-read, where one
    // field's digits abut another's) opts out and gets substring grounding back.
    expect(
      isValueGroundedInTokens(asWords(["987654321099"]), [0], "9876543210", {
        requireDigitRun: false,
      }),
    ).toBe(true);
  });
});

// Rule 2 (merged-cell exception, mobiles only): Google OCR fuses two adjacent
// form cells into ONE token, so a correct, on-page, format-valid mobile lands
// inside a longer single token. It grounds only when that token decomposes into
// whole cell-aligned numbers with the needle at its front — never as a mobile
// carved off a longer id. All numbers below are SYNTHETIC.
describe("isValueGroundedInTokens — Fix 3b: OCR-merged / dialing-prefixed mobile cells", () => {
  const asWords = (texts: string[]): OcrWord[] =>
    texts.map((text, i) => ({
      text,
      box: { x: 0.1 * i, y: 0.1, w: 0.08, h: 0.02 },
      confidence: 0.9,
      page: 1,
    }));

  // Two synthetic valid mobiles (start 6-9). `mother` starts "91" on purpose, to
  // prove the suffix parser backtracks rather than greedily eating a "91" prefix.
  const father = "9876543210";
  const mother = "9123456789";

  it("grounds the front number of a 20-digit merged cell — for either parent, in its own token", () => {
    // OCR fused each parent's cell: the father's token reads [father][mother],
    // the mother's token reads [mother][father]. Each parent's number sits at
    // the FRONT of its OWN merged token, so both ground — against different
    // tokens (this is the real 2026-07-20 batch shape).
    expect(isValueGroundedInTokens(asWords([father + mother]), [0], father)).toBe(true);
    expect(isValueGroundedInTokens(asWords([mother + father]), [0], mother)).toBe(true);
  });

  it("does NOT ground the SECOND number of a merged blob against that blob (it must cite its own cell)", () => {
    // The mother sits at offset 10 of the father's token; its prefix is a whole
    // number, not a dialing prefix, so it stays ungrounded there. This is the
    // deliberate asymmetry that still catches a mobile carved off a longer id.
    expect(isValueGroundedInTokens(asWords([father + mother]), [0], mother)).toBe(false);
  });

  it("grounds the front number when the merged second number carries a dialing 0 (21-digit cell)", () => {
    // [mother][0][father] — the office wrote the second number with a leading 0.
    // The mother grounds via a 0-prefixed mobile block in its suffix.
    expect(isValueGroundedInTokens(asWords([mother + "0" + father]), [0], mother)).toBe(true);
  });

  it("grounds a mobile sitting behind a dialing prefix in one token (0 / 91 / 091)", () => {
    expect(isValueGroundedInTokens(asWords(["0" + father]), [0], father)).toBe(true); // 11 digits
    expect(isValueGroundedInTokens(asWords(["91" + father]), [0], father)).toBe(true); // 12 digits
    expect(isValueGroundedInTokens(asWords(["091" + father]), [0], father)).toBe(true); // 13 digits
  });

  it("grounds an 11-digit token that is one stray/misread leading digit then the mobile (rule 2b)", () => {
    // A "0" dialing prefix misread by OCR as "5": one junk digit, then a full
    // trailing mobile. Rule 2b admits any single LEADING stray.
    expect(isValueGroundedInTokens(asWords(["5" + father]), [0], father)).toBe(true);
  });

  it("does NOT ground an 11-digit token that is the mobile then a stray TRAILING digit (asymmetry)", () => {
    // Mirror image of rule 2b: a stray digit AFTER the mobile is exactly the
    // shape of a mobile carved off the front of a longer number (old repository PR #166), so it
    // must stay ungrounded.
    expect(isValueGroundedInTokens(asWords([father + "5"]), [0], father)).toBe(false);
  });

  it("does NOT ground the 12-digit trailing-junk token — old repository PR #166's core case is preserved", () => {
    expect(isValueGroundedInTokens(asWords(["987654321099"]), [0], "9876543210")).toBe(false);
  });

  it("does NOT ground a mobile at a non-aligned offset inside a blob (junk digits both sides)", () => {
    // father embedded five junk digits into a 20-digit blob: the prefix is not a
    // dialing prefix, so nothing grounds.
    expect(isValueGroundedInTokens(asWords(["12345" + father + "67890"]), [0], father)).toBe(false);
  });

  it("does NOT extend rule 2 to non-mobile all-digit values (admission numbers)", () => {
    // A 10-digit admission number that is not mobile-shaped (starts with 1):
    // MOBILE_RE fails, so rule 2 never fires and a longer token merely
    // containing it does not ground.
    expect(isValueGroundedInTokens(asWords(["12345678901"]), [0], "1234567890")).toBe(false);
  });

  it("grounds a merged cell even when a printed field LABEL is glued to its front", () => {
    // Google fused the printed "MOBILE" label onto the merged number cell. A
    // leading label is not a hazard — it splits cleanly off (letters are
    // evidence boundaries), leaving the whole digit run, so the number grounds.
    expect(isValueGroundedInTokens(asWords(["MOBILE98765432109123456789"]), [0], "9876543210")).toBe(
      true,
    );
    expect(
      isValueGroundedInTokens(asWords(["MOBILE9876543210,9123456789"]), [0], "9876543210"),
    ).toBe(true);
  });

  it("does NOT ground when a LETTER sits BETWEEN digits (a misread digit, not a separator)", () => {
    // OCR misread a digit as "A" INSIDE the number: the letter is an evidence
    // boundary, so the token splits into "098765" / "43210" — neither a full
    // run — rather than being cleaned into a false "0"+mobile adjacency.
    expect(isValueGroundedInTokens(asWords(["098765A43210"]), [0], "9876543210")).toBe(false);
  });

  it("does NOT ground when a non-ASCII (Devanagari) digit sits between digits", () => {
    // A Devanagari digit "२" mid-number is also an evidence boundary: the token
    // splits into "598765" / "43210", so the stray-leading-digit shape is never
    // manufactured and this stays ungrounded.
    expect(isValueGroundedInTokens(asWords(["598765२43210"]), [0], "9876543210")).toBe(false);
  });
});

// The model is prompted to return dates as ISO, but forms write them as
// DD/MM/YYYY or "31 OCTOBER 2017" — so the plain substring gate can never pass
// for a converted date. The date gate parses the cited tokens AS A DATE and
// compares semantically. Formats below are taken from real ID-card performa
// photos (the gold corpus), not invented.
describe("isDateGroundedInTokens — the date-aware grounding gate", () => {
  const asWords = (texts: string[]): OcrWord[] =>
    texts.map((text, i) => ({
      text,
      box: { x: 0.1 * i, y: 0.1, w: 0.08, h: 0.02 },
      confidence: 0.9,
      page: 1,
    }));

  it("grounds an ISO value against a DD/MM/YYYY token (the shipped false-flag)", () => {
    expect(isDateGroundedInTokens(asWords(["12/05/2014"]), [0], "2014-05-12")).toBe(true);
  });

  it("grounds an ISO value against a D-M-YYYY token", () => {
    expect(isDateGroundedInTokens(asWords(["8-11-2017"]), [0], "2017-11-08")).toBe(true);
  });

  it("grounds an ISO value against a spelled month across tokens", () => {
    expect(
      isDateGroundedInTokens(asWords(["31", "OCTOBER", "2017"]), [0, 1, 2], "2017-10-31"),
    ).toBe(true);
  });

  it("grounds an ISO value against an abbreviated month", () => {
    expect(isDateGroundedInTokens(asWords(["13", "OCT", "2017"]), [0, 1, 2], "2017-10-13")).toBe(
      true,
    );
  });

  it("accepts either day/month reading of an ambiguous numeric date", () => {
    // 05/12/2014 is 5 Dec (Indian D/M) or 12 May (M/D). Grounding asks "is the
    // model's date consistent with the cited tokens?", so both readings pass;
    // choosing the right one is the model's job, gated by the prompt's
    // only-when-unambiguous rule.
    expect(isDateGroundedInTokens(asWords(["05/12/2014"]), [0], "2014-12-05")).toBe(true);
    expect(isDateGroundedInTokens(asWords(["05/12/2014"]), [0], "2014-05-12")).toBe(true);
  });

  it("REJECTS a date the cited tokens do not spell", () => {
    expect(isDateGroundedInTokens(asWords(["12/06/2014"]), [0], "2014-05-12")).toBe(false);
    expect(isDateGroundedInTokens(asWords(["31", "OCTOBER", "2017"]), [0, 1, 2], "2017-10-30")).toBe(
      false,
    );
  });

  it("rejects a fabricated date cited to non-date tokens", () => {
    expect(isDateGroundedInTokens(asWords(["Suresh", "Kumar"]), [0, 1], "2014-05-12")).toBe(false);
  });

  it("rejects a non-ISO value (the plain gate owns as-written values)", () => {
    expect(isDateGroundedInTokens(asWords(["12/05/2014"]), [0], "12/05/2014")).toBe(false);
  });

  it("returns false with nothing to stand on", () => {
    expect(isDateGroundedInTokens(asWords(["12/05/2014"]), [], "2014-05-12")).toBe(false);
    expect(isDateGroundedInTokens(asWords(["12/05/2014"]), [0], null)).toBe(false);
  });

  it("rejects an out-of-range calendar reading rather than wrapping it", () => {
    // 31/11/2017 — November has 30 days; must not silently roll to Dec 1.
    expect(isDateGroundedInTokens(asWords(["31-11-2017"]), [0], "2017-12-01")).toBe(false);
  });
});
