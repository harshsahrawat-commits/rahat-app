import { describe, expect, it } from "vitest";
import { countSheet } from "@/lib/marks/sheet";
import { MARKS_ITEM_COPY } from "@/lib/waiting/marks-items";
import { MARKS_COPY } from "./copy";

describe("where a test stands on a class's Marks page (#437)", () => {
  it("says every child has a mark once none is missing, as the home page does", () => {
    const done = countSheet([{ kind: "marks", value: 3 }, { kind: "absent" }]);
    expect(MARKS_COPY.state.working(done)).toBe("Every child has a mark: ready to publish");
  });

  it("keeps the count while any child is missing a mark, and says so for no children", () => {
    const some = countSheet([{ kind: "marks", value: 3 }, { kind: "none" }]);
    expect(MARKS_COPY.state.working(some)).toBe("Marks being entered: 1 of 2");
    expect(MARKS_COPY.state.working(countSheet([]))).toBe("No children yet");
  });
});

// "Add tests and enter marks" taken away from Mrs Sharma for 3-B: her group of
// 3-A and 3-B keeps Aarav of 3-A on her sheet and leaves Meera of 3-B out.
describe("a test with children whose marks the person doesn't enter (#1672)", () => {
  const hers = countSheet([{ kind: "marks", value: 14 }], 1);

  it("never says that every child has a mark, or that everyone is done: only the children she enters marks for", () => {
    expect(MARKS_COPY.state.working(hers)).toBe("Every child you enter marks for has one");
    expect(MARKS_COPY.state.working(hers)).toBe(MARKS_ITEM_COPY.yoursDone);
    expect(MARKS_COPY.test.counts(hers)).toBe("1 marked · everyone listed done");
    expect(MARKS_COPY.state.working(countSheet([{ kind: "marks", value: 14 }, { kind: "none" }], 1))).toBe("Marks being entered: 1 of 2");
  });

  it("says that none of its marks are hers when every child is left out, not that it has no children", () => {
    expect(MARKS_COPY.state.working(countSheet([], 2))).toBe("You enter none of its marks");
  });

  it("says how many children aren't listed and why, and that one with no mark stays blank when she publishes", () => {
    expect(MARKS_COPY.test.notListed(1, { enters: true, publishes: true })).toBe(
      "1 child of this class isn't listed, because you don't enter their marks. If that's wrong, ask the admin to update it in School set-up. If they have no mark when you publish the test, they stay blank.",
    );
    expect(MARKS_COPY.test.notListed(3, { enters: true, publishes: false })).toBe(
      "3 children of this class aren't listed, because you don't enter their marks. If that's wrong, ask the admin to update it in School set-up.",
    );
    expect(MARKS_COPY.test.notListed(1, { enters: false, publishes: false })).toBe(
      "1 child of this class isn't listed, because you don't see their marks. If that's wrong, ask the admin to update it in School set-up.",
    );
  });

  it("says before a delete that any mark of the children who aren't listed goes too, never how many they have", () => {
    expect(MARKS_COPY.release.deleteNote(2, 1)).toBe("The 2 marks listed here go with it, for good, and so does any mark of the child who isn't listed.");
    expect(MARKS_COPY.release.deleteNote(1, 2)).toBe("The 1 mark listed here goes with it, for good, and so do any marks of the 2 children who aren't listed.");
    expect(MARKS_COPY.release.deleteNote(0, 1)).toBe("Any mark of the child who isn't listed goes with it, for good.");
    expect(MARKS_COPY.release.deleteNote(0, 3)).toBe("Any marks of the 3 children who aren't listed go with it, for good.");
    // With every child listed, as before.
    expect([0, 1, 2].map((n) => MARKS_COPY.release.deleteNote(n))).toEqual(["It has no marks yet.", "Its 1 mark goes with it, for good.", "Its 2 marks go with it, for good."]);
  });
});
