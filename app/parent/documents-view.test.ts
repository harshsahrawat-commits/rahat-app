import { describe, expect, it } from "vitest";
import { answersLine, correctionLine, documentLine, signedLine, type ChildDocumentRow, type SignedCopyRow } from "./documents-view";

/** What a family reads under each of their child's documents. */

const doc = (o: Partial<ChildDocumentRow> = {}): ChildDocumentRow => ({
  id: "i1",
  kind: "certificate",
  number: "DPS/CT/2026-27/0001",
  title: "Bonafide certificate",
  issuedOn: "2026-11-03",
  shownAt: "2026-11-03T06:00:00Z",
  replaces: null,
  replacedBy: null,
  term: null,
  stands: true,
  ...o,
});

describe("a document's lines on the child's page", () => {
  it("names its number and the day it was issued", () => {
    expect(documentLine(doc())).toBe("DPS/CT/2026-27/0001 · Issued 3 Nov 2026");
  });

  it("says a replaced copy was replaced and by which, a correction what it corrects, and nothing otherwise", () => {
    expect(correctionLine(doc({ replacedBy: "DPS/CT/2026-27/0002" }))).toBe("Replaced by DPS/CT/2026-27/0002. Use the newer copy.");
    expect(correctionLine(doc({ replaces: "DPS/CT/2026-27/0001", number: "DPS/CT/2026-27/0002" }))).toBe("Corrects DPS/CT/2026-27/0001.");
    expect(correctionLine(doc())).toBeNull();
  });

  // The plan's checks 5 and 6 for the yearly fee certificate for income tax (docs/fees.md, part 9).
  it("check 6: a fee certificate that counted a cheque the bank returned says it is no longer valid and where to get a new one", () => {
    const lapsed = "No longer valid: a payment it counted was returned or cancelled. Get a new one from Fees.";
    expect(correctionLine(doc({ kind: "fee_tax_certificate", stands: false }))).toBe(lapsed);
    // Also one that had itself replaced an earlier certificate.
    expect(correctionLine(doc({ kind: "fee_tax_certificate", stands: false, replaces: "DPS/FT/2026-27/0001" }))).toBe(lapsed);
  });

  it("check 5: once Sunita gets the new one, the earlier certificate names it, whether or not it had lapsed", () => {
    expect(correctionLine(doc({ kind: "fee_tax_certificate", stands: false, replacedBy: "DPS/FT/2026-27/0002" }))).toBe("Replaced by DPS/FT/2026-27/0002. Use the newer copy.");
  });
});

describe("a signed form's lines", () => {
  const copy = (o: Partial<SignedCopyRow> = {}): SignedCopyRow => ({
    id: "c1",
    number: "DPS/CF/2026-27/0004",
    title: "Trip consent",
    completedAt: "2026-11-11T20:00:00Z",
    answers: ["consent"],
    ...o,
  });

  it("says the day it was signed in India, not in UTC", () => {
    // 8 pm UTC on 11 November is 1:30 am on 12 November in India.
    expect(signedLine(copy())).toBe("DPS/CF/2026-27/0004 · Signed 12 Nov 2026");
  });

  it("says a slip the family signed in ink was signed on paper, on the day the school recorded it in India (a80)", () => {
    expect(signedLine(copy({ paper: true }))).toBe("DPS/CF/2026-27/0004 · Signed on paper 12 Nov 2026");
    expect(answersLine(copy({ paper: true, answers: ["no_consent"] }))).toBe("Answer: I do not give consent");
  });

  it("gives one answer, or both answers of a two-signature form in order", () => {
    expect(answersLine(copy())).toBe("Answer: I give consent");
    expect(answersLine(copy({ answers: ["consent", "no_consent"] }))).toBe("Answers: I give consent; I do not give consent");
    expect(answersLine(copy({ answers: [] }))).toBeNull();
  });
});
