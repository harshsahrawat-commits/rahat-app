import { describe, expect, it } from "vitest";
import { BOARD_SUGGESTIONS, checkSchoolDetails } from "./details";

// The checks the School details card and saveSchoolDetails share. The action
// itself is tested in app/actions/setup-settings.test.ts.

describe("the school's details", () => {
  it("keeps the name and board as typed, trimmed, with runs of spaces folded", () => {
    expect(checkSchoolDetails({ name: "  NextGen   School ", board: " CBSE ", udise: "" })).toEqual({
      ok: true,
      name: "NextGen School",
      board: "CBSE",
      udise: null,
    });
  });

  it("stores an empty board or UDISE code as none", () => {
    expect(checkSchoolDetails({ name: "NextGen School", board: "   ", udise: "  " })).toEqual({
      ok: true,
      name: "NextGen School",
      board: null,
      udise: null,
    });
  });

  it("accepts any board the school types, not only the suggestions", () => {
    const check = checkSchoolDetails({ name: "A school", board: "Board of Secondary Education, Rajasthan", udise: "" });
    expect(check).toMatchObject({ ok: true, board: "Board of Secondary Education, Rajasthan" });
    expect(BOARD_SUGGESTIONS).not.toContain("Board of Secondary Education, Rajasthan");
  });

  it("needs a name, and refuses one or a board that is too long", () => {
    expect(checkSchoolDetails({ name: "  ", board: "", udise: "" })).toEqual({ ok: false, field: "name", reason: "missing" });
    expect(checkSchoolDetails({ name: "x".repeat(101), board: "", udise: "" })).toEqual({
      ok: false,
      field: "name",
      reason: "too_long",
    });
    expect(checkSchoolDetails({ name: "x".repeat(100), board: "", udise: "" })).toMatchObject({ ok: true });
    expect(checkSchoolDetails({ name: "A school", board: "b".repeat(61), udise: "" })).toEqual({
      ok: false,
      field: "board",
      reason: "too_long",
    });
  });

  it("keeps only the digits of a UDISE code typed with spaces or dashes, and needs exactly 11", () => {
    expect(checkSchoolDetails({ name: "A school", board: "", udise: "1234 5678 901" })).toMatchObject({
      ok: true,
      udise: "12345678901",
    });
    expect(checkSchoolDetails({ name: "A school", board: "", udise: "1234-5678-901" })).toMatchObject({
      ok: true,
      udise: "12345678901",
    });
    for (const udise of ["1234567890", "123456789012", "1234567890A", "UDISE"]) {
      expect(checkSchoolDetails({ name: "A school", board: "", udise })).toEqual({
        ok: false,
        field: "udise",
        reason: "not_udise",
      });
    }
  });

  it("treats a missing input as a missing name, not a crash", () => {
    expect(checkSchoolDetails(null)).toEqual({ ok: false, field: "name", reason: "missing" });
    expect(checkSchoolDetails({})).toEqual({ ok: false, field: "name", reason: "missing" });
  });

  it("keeps NextGen's affiliation number 2130456 as typed and trimmed, and an empty box as none", () => {
    expect(checkSchoolDetails({ name: "NextGen School", board: "CBSE", udise: "", affiliation: "  2130456 " })).toMatchObject({ ok: true, affiliation: "2130456" });
    expect(checkSchoolDetails({ name: "NextGen School", board: "CBSE", udise: "", affiliation: "  " })).toMatchObject({ ok: true, affiliation: null });
  });

  it("refuses an affiliation number longer than the database keeps", () => {
    expect(checkSchoolDetails({ name: "NextGen School", board: "", udise: "", affiliation: "1".repeat(41) })).toEqual({ ok: false, field: "affiliation", reason: "too_long" });
  });

  it("leaves the affiliation number out when the caller sent none, so it stays as it is", () => {
    expect(checkSchoolDetails({ name: "NextGen School", board: "", udise: "" })).not.toHaveProperty("affiliation");
  });
});
