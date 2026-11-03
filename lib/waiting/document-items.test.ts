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
        action: "See the document",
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

  it("keeps each for 30 days from when the family first saw it", () => {
    expect(documentItems(CHILD, [doc({ shownAt: "2026-10-05T06:00:00Z" })], TODAY)).toHaveLength(1);
    expect(documentItems(CHILD, [doc({ shownAt: "2026-10-04T06:00:00Z" })], TODAY)).toEqual([]);
  });
});
