import { describe, expect, it } from "vitest";
import { DOCUMENT_NAME_MAX, documentName, isSchoolDocumentKind, SCHOOL_DOCUMENT_KINDS } from "./school-documents";

/** The kinds the admin can say a document is, and the name it is kept under ("Show Rahat your document"). */

describe("the school's documents", () => {
  it("offers five kinds, and no report card (a report card belongs to a stage)", () => {
    expect(SCHOOL_DOCUMENT_KINDS).toEqual(["certificate", "letter", "circular", "form", "other"]);
    for (const kind of SCHOOL_DOCUMENT_KINDS) expect(isSchoolDocumentKind(kind)).toBe(true);
    for (const kind of ["report_card", "", "Certificate", null, 3]) expect(isSchoolDocumentKind(kind)).toBe(false);
  });

  it("keeps a name on one tidy line, and refuses an empty or overlong one", () => {
    expect(documentName("  Bonafide\n certificate\t")).toBe("Bonafide certificate");
    expect(documentName("   ")).toBeNull();
    expect(documentName(undefined)).toBeNull();
    expect(documentName("a".repeat(DOCUMENT_NAME_MAX))).toBe("a".repeat(DOCUMENT_NAME_MAX));
    expect(documentName("a".repeat(DOCUMENT_NAME_MAX + 1))).toBeNull();
  });
});
