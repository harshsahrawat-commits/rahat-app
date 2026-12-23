import { describe, expect, it } from "vitest";
import { documentItems } from "./document-items";
import type { ChildDocumentRow } from "@/lib/parent/documents";

/** A parent's "For your information" about their child's documents. */

const CHILD = { id: "c1", fullName: "Aarav Test" };
const TODAY = "2026-11-03";

const doc = (o: Partial<ChildDocumentRow> = {}): ChildDocumentRow => ({
  id: "i1",
  kind: "certificate",
  number: "DPS/CT/2026-27/0001",
  title: "Bonafide certificate",
  issuedOn: "2026-11-03",
  shownAt: "2026-11-03T06:00:00Z",
  replaces: null,
  replacedBy: null,
  stands: true,
  term: null,
  ...o,
});

describe("documentItems", () => {
  it("tells the family a document reached them, and opens the child's documents", () => {
    expect(documentItems(CHILD, [doc()], TODAY)).toEqual([
      {
        key: "document:i1",
        what: "A document for Aarav Test: Bonafide certificate",
        detail: "DPS/CT/2026-27/0001 · Issued 3 Nov 2026",
        arrivedAt: "2026-11-03T06:00:00Z",
        href: "/parent/children/c1#documents",
        action: "Open document",
      },
    ]);
  });

  it("says a correction corrected the copy they had", () => {
    const [item] = documentItems(CHILD, [doc({ id: "i2", number: "DPS/CT/2026-27/0002", replaces: "DPS/CT/2026-27/0001" })], TODAY);
    expect(item).toMatchObject({
      key: "document:i2",
      what: "A corrected document for Aarav Test: Bonafide certificate",
      detail: "DPS/CT/2026-27/0002 replaces DPS/CT/2026-27/0001",
    });
  });

  it("names a report card by its child and term, corrected or not", () => {
    const card = { kind: "report_card", title: "Report card, Term II", number: "DPS/RC/2026-27/0002", term: "Term II" };
    const [first] = documentItems(CHILD, [doc(card)], TODAY);
    expect(first).toMatchObject({ what: "Aarav Test's report card for Term II is ready", detail: "DPS/RC/2026-27/0002 · Issued 3 Nov 2026" });
    const [again] = documentItems(CHILD, [doc({ ...card, id: "i2", number: "DPS/RC/2026-27/0004", replaces: "DPS/RC/2026-27/0002" })], TODAY);
    expect(again).toMatchObject({ what: "Aarav Test's corrected report card for Term II is ready", detail: "DPS/RC/2026-27/0004 replaces DPS/RC/2026-27/0002" });
    // A card with no term (none is issued so) falls back to its title.
    expect(documentItems(CHILD, [doc({ ...card, term: null })], TODAY)[0]!.what).toBe("A document for Aarav Test: Report card, Term II");
  });

  it("keeps each for 30 days from when the family first saw it", () => {
    expect(documentItems(CHILD, [doc({ shownAt: "2026-10-05T06:00:00Z" })], TODAY)).toHaveLength(1);
    expect(documentItems(CHILD, [doc({ shownAt: "2026-10-04T06:00:00Z" })], TODAY)).toEqual([]);
  });
});
