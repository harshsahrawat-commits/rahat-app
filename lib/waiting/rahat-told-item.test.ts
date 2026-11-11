import { describe, expect, it } from "vitest";
import { rahatToldItem, rahatToldKey } from "./rahat-told-item";

/** The writer told that Rahat told a family about their note on its own (memory's idea B, step 4). */

const TOLD = {
  tellingId: "tl-1",
  studentId: "stu-1",
  childName: "Aarav Mehta",
  words: "Aarav will sit in the front row from Monday so he can see the board.",
  sentAt: "2026-11-11T05:00:00Z",
  wrongAt: null,
};

describe("Rahat told the family about your note", () => {
  it("tells the writer, From Rahat, with what the family read, and opens the note on the child's page", () => {
    expect(rahatToldItem("dev-school", TOLD)).toEqual({
      key: rahatToldKey("tl-1"),
      what: "Rahat told Aarav Mehta's parents about your note",
      detail: "Aarav will sit in the front row from Monday so he can see the board.",
      arrivedAt: "2026-11-11T05:00:00Z",
      href: "/dev-school/students/stu-1#notes",
      action: "See the note",
      fromRahat: true,
    });
  });

  it("says when it was marked shouldn't have gone", () => {
    expect(rahatToldItem("dev-school", { ...TOLD, wrongAt: "2026-11-11T06:00:00Z" }).detail).toBe(
      'Aarav will sit in the front row from Monday so he can see the board. (marked "shouldn\'t have gone")',
    );
  });
});
