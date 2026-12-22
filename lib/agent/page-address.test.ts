// The page address the Rahat bar sends with a question (the review of #1636): Your Class names its Section only after
// "?", so without it a teacher looking at 4-A there was asked which Section a child is in.
import { describe, expect, it } from "vitest";
import { pageAddress } from "./page-address";

describe("the page address the Rahat bar sends with a question", () => {
  it("keeps the Section a page names after \"?section=\", as Your Class and the marks pages do", () => {
    expect(pageAddress("/dev-school/your-class", "?section=sec-4a")).toBe("/dev-school/your-class?section=sec-4a");
    expect(pageAddress("/dev-school/marks/tests/t1", "?section=sec-4a&view=all")).toBe("/dev-school/marks/tests/t1?section=sec-4a");
  });

  it("sends only the path when the page names no Section, and leaves any other part of the address in the browser", () => {
    expect(pageAddress("/dev-school/your-class", "")).toBe("/dev-school/your-class");
    expect(pageAddress("/dev-school/students", "?q=Riya")).toBe("/dev-school/students");
  });
});
