import { describe, expect, it } from "vitest";
import { countSheet } from "@/lib/marks/sheet";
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
