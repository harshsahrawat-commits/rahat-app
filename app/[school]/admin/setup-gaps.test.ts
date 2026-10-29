import { describe, expect, it } from "vitest";
import { earlierOf, endingAlone, holdsOn } from "./setup-gaps";

const TODAY = "2026-10-29";
const SESSION_ENDS = "2027-03-31";

describe("who holds something on a day (#400)", () => {
  it("holds from the first day to the last, both included", () => {
    const a = { from: "2026-04-01", last: "2026-10-31" };
    expect(holdsOn(a, "2026-04-01")).toBe(true);
    expect(holdsOn(a, "2026-10-31")).toBe(true);
    expect(holdsOn(a, "2026-11-01")).toBe(false);
    expect(holdsOn(a, "2026-03-31")).toBe(false);
    expect(holdsOn({ from: "2026-04-01", last: null }, "2027-03-31")).toBe(true);
  });

  it("takes the earlier of the end date and the person's own last day", () => {
    expect(earlierOf(null, null)).toBeNull();
    expect(earlierOf("2026-10-31", null)).toBe("2026-10-31");
    expect(earlierOf(null, "2026-11-15")).toBe("2026-11-15");
    expect(earlierOf("2026-12-01", "2026-11-15")).toBe("2026-11-15");
  });
});

describe("a teacher leaving with nobody after", () => {
  const kapoor = { id: "a1", staffId: "s1", from: "2026-04-01", last: "2026-10-31" };

  it("finds an assignment that ends before the session does, with nobody the next day", () => {
    expect(endingAlone([kapoor], TODAY, SESSION_ENDS)).toEqual([kapoor]);
  });

  it("leaves it out once someone takes over the next day", () => {
    const sharma = { id: "a2", staffId: "s2", from: "2026-11-01", last: null };
    expect(endingAlone([kapoor, sharma], TODAY, SESSION_ENDS)).toEqual([]);
  });

  it("still finds it when the next teacher starts days later", () => {
    const later = { id: "a2", staffId: "s2", from: "2026-11-05", last: null };
    expect(endingAlone([kapoor, later], TODAY, SESSION_ENDS)).toEqual([kapoor]);
  });

  it("leaves out one that runs to the session's end, one with no end, and one already over", () => {
    expect(endingAlone([{ ...kapoor, last: SESSION_ENDS }], TODAY, SESSION_ENDS)).toEqual([]);
    expect(endingAlone([{ ...kapoor, last: null }], TODAY, SESSION_ENDS)).toEqual([]);
    expect(endingAlone([{ ...kapoor, last: "2026-10-28" }], TODAY, SESSION_ENDS)).toEqual([]);
  });

  it("leaves out one that has not started yet", () => {
    expect(endingAlone([{ ...kapoor, from: "2026-11-01", last: "2026-12-15" }], TODAY, SESSION_ENDS)).toEqual([]);
  });
});
