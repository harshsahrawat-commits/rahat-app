/**
 * The terms a progress card can be written for (begun-terms.ts): those begun
 * by India's date, a term that begins today among them. A database test
 * compares the same with write_progress_card() (rls.integration.test.ts).
 */
import { describe, expect, it } from "vitest";
import { begunTerms } from "./begun-terms";

describe("the terms the progress card page offers", () => {
  it("on 26 December: Term 1 from April and Term 2, which begins today, oldest first; not Term 3, which begins on 6 January", () => {
    const rows = [
      { id: "t3", name: "Term 3", starts_on: "2027-01-06" },
      { id: "t2", name: "Term 2", starts_on: "2026-12-26" },
      { id: "t1", name: "Term 1", starts_on: "2026-04-01" },
    ];
    expect(begunTerms(rows, "2026-12-26")).toEqual([
      { id: "t1", name: "Term 1" },
      { id: "t2", name: "Term 2" },
    ]);
  });
});
