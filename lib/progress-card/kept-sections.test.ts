/**
 * How the progress card page names the Sections a person keeps
 * (kept-sections.ts): this year's first, then last year's, named by its year
 * from the day after its last day. A database test compares the same with
 * progress_card_sections() (rls.integration.test.ts).
 */
import { describe, expect, it } from "vitest";
import { keptSections } from "./kept-sections";

const UKG = { name: "UKG", short_name: "UKG", sort_order: 3 };
const LKG = { name: "LKG", short_name: "LKG", sort_order: 2 };

describe("the Sections on the progress card page", () => {
  it("on 31 March 2027, the last day of 2026-27, UKG-A is still this year's; on 1 April it is last year's, '2026-27'", () => {
    const rows = [{ id: "ukg-a", name: "A", class_levels: UKG, academic_sessions: { name: "2026-27", ends_on: "2027-03-31" } }];
    expect(keptSections(rows, "2027-03-31")).toEqual([{ id: "ukg-a", label: "UKG-A", closedYear: null }]);
    expect(keptSections(rows, "2027-04-01")).toEqual([{ id: "ukg-a", label: "UKG-A", closedYear: "2026-27" }]);
  });

  it("this year's come first, by Class and Section, then last year's: LKG-B, UKG-A, UKG-B, then last year's UKG-A", () => {
    const year = { name: "2026-27", ends_on: "2027-03-31" };
    const last = { name: "2025-26", ends_on: "2026-03-31" };
    const rows = [
      { id: "ukg-a-last", name: "A", class_levels: UKG, academic_sessions: last },
      { id: "ukg-b", name: "B", class_levels: UKG, academic_sessions: year },
      { id: "ukg-a", name: "A", class_levels: UKG, academic_sessions: year },
      { id: "lkg-b", name: "B", class_levels: LKG, academic_sessions: year },
    ];
    expect(keptSections(rows, "2026-12-26").map((k) => k.id)).toEqual(["lkg-b", "ukg-a", "ukg-b", "ukg-a-last"]);
  });
});
