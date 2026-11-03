import { describe, expect, it } from "vitest";
import { correctionLine, documentLine, type ChildDocumentRow } from "./documents-view";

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
