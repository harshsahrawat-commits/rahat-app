import { describe, expect, it } from "vitest";
import { correctionsTogether, namesCorrecting } from "./corrections";

/** A child's issued documents as their pages list them: newest first, each replaced copy under its correction. */

const row = (number: string, replacedBy: string | null = null) => ({ number, replacedBy });

describe("correctionsTogether", () => {
  it("keeps the newest first when nothing was corrected", () => {
    const rows = [row("LT/0003"), row("CT/0002"), row("CT/0001")];
    expect(correctionsTogether(rows)).toEqual(rows);
  });

  it("moves a replaced copy to just below the correction, however much was issued between them", () => {
    const rows = [row("CT/0004"), row("LT/0003"), row("CT/0002"), row("CT/0001", "CT/0004")];
    expect(correctionsTogether(rows).map((r) => r.number)).toEqual(["CT/0004", "CT/0001", "LT/0003", "CT/0002"]);
  });

  it("carries a correction of a correction on down the same way", () => {
    const rows = [row("CT/0003"), row("CT/0002", "CT/0003"), row("CT/0001", "CT/0002")];
    expect(correctionsTogether(rows).map((r) => r.number)).toEqual(["CT/0003", "CT/0002", "CT/0001"]);
    const shuffled = [row("CT/0001", "CT/0002"), row("CT/0003"), row("CT/0002", "CT/0003")];
    expect(correctionsTogether(shuffled).map((r) => r.number)).toEqual(["CT/0003", "CT/0002", "CT/0001"]);
  });

  it("keeps a replaced copy in its place when its correction is not listed, and never drops a row", () => {
    const rows = [row("CT/0002"), row("CT/0001", "CT/0009")];
    expect(correctionsTogether(rows)).toEqual(rows);
    const loop = [row("A", "B"), row("B", "A")];
    expect(correctionsTogether(loop).map((r) => r.number).sort()).toEqual(["A", "B"]);
  });
});

describe("whether a document's page names the copy its Issue corrects, in the line above it and in a copy saved from it", () => {
  // Part 46's third review of #1573: a copy of a relieving letter keeps nobody it is about (saveAsCopy()), so
  // start_issue() refuses it as the correction, and issued plainly it would be a letter about nobody.
  it("the admin's relieving letter for Mr Khan, with Mrs Kapoor (principal) to sign and so not editable, names none, and so offers no Save copy to correct it", () => {
    expect(namesCorrecting({ aboutStaff: true, canEdit: false })).toBe(false);
  });

  it("while the admin can edit Mr Khan's relieving letter, it names the letter that stands", () => {
    expect(namesCorrecting({ aboutStaff: true, canEdit: true })).toBe(true);
  });

  it("a certificate about Aarav that the person can only read still names the copy, with Save copy to correct it from their own Workspace", () => {
    expect(namesCorrecting({ aboutStaff: false, canEdit: false })).toBe(true);
    expect(namesCorrecting({ aboutStaff: false, canEdit: true })).toBe(true);
  });
});
