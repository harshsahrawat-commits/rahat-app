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

  it("gives one answer, or both answers of a two-signature form in order", () => {
    expect(answersLine(copy())).toBe("Answer: I give consent");
    expect(answersLine(copy({ answers: ["consent", "no_consent"] }))).toBe("Answers: I give consent; I do not give consent");
    expect(answersLine(copy({ answers: [] }))).toBeNull();
  });
});
