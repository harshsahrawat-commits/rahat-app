import { describe, expect, it } from "vitest";
import { endsAfter, endsAfterFilter, firstToStart, leavingEnds, leavingGivesBack, runsOnOrAfter, runsOnOrAfterFilter } from "./still-running";

describe("when a dated row still counts as running (#647)", () => {
  it("runs on a day with no last day, or a last day on or after it", () => {
    expect(runsOnOrAfter(null, "2026-11-09")).toBe(true);
    expect(runsOnOrAfter("2027-03-31", "2026-11-09")).toBe(true);
    expect(runsOnOrAfter("2026-11-09", "2026-11-09")).toBe(true);
    expect(runsOnOrAfter("2026-11-08", "2026-11-09")).toBe(false);
  });

  it("is changed by an end on a day only when it would end later", () => {
    expect(endsAfter(null, "2026-11-09")).toBe(true);
    expect(endsAfter("2027-03-31", "2026-11-09")).toBe(true);
    // Already ends that day, or sooner: an end never moves a last day later.
    expect(endsAfter("2026-11-09", "2026-11-09")).toBe(false);
    expect(endsAfter("2026-11-01", "2026-11-09")).toBe(false);
  });

  it("says the same as PostgREST filters, and lets only a plain date into one", () => {
    expect(runsOnOrAfterFilter("2026-11-09")).toBe("valid_to.is.null,valid_to.gte.2026-11-09");
    expect(endsAfterFilter("2026-11-09")).toBe("valid_to.is.null,valid_to.gt.2026-11-09");
    expect(() => endsAfterFilter("2026-11-09,id.neq.x")).toThrow();
    expect(() => runsOnOrAfterFilter("")).toThrow();
  });

  it("picks the row that starts first", () => {
    expect(firstToStart([])).toBeNull();
    const a = { id: "a", from: "2026-12-01" };
    const b = { id: "b", from: "2026-04-01" };
    expect(firstToStart([a, b])).toBe(b);
  });

  it("says a last day ends what a person holds when it is set or moved earlier, as the database does (#323)", () => {
    expect(leavingEnds(null, "2026-12-20")).toBe(true);
    expect(leavingEnds("2027-03-31", "2026-12-20")).toBe(true);
    expect(leavingEnds("2026-12-20", "2026-12-20")).toBe(false);
    expect(leavingEnds("2026-12-20", "2027-03-31")).toBe(false);
    expect(leavingEnds("2026-12-20", null)).toBe(false);
    expect(leavingEnds(null, null)).toBe(false);
  });

  it("says a last day gives back what it ended when it is moved later or cleared, as the database does (#921)", () => {
    expect(leavingGivesBack("2026-12-20", "2027-03-31")).toBe(true);
    expect(leavingGivesBack("2026-12-20", null)).toBe(true);
    expect(leavingGivesBack("2026-12-20", "2026-12-20")).toBe(false);
    expect(leavingGivesBack("2027-03-31", "2026-12-20")).toBe(false);
    expect(leavingGivesBack(null, "2026-12-20")).toBe(false);
    expect(leavingGivesBack(null, null)).toBe(false);
  });
});
