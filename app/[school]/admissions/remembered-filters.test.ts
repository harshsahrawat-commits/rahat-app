import { describe, expect, it } from "vitest";
import { addressChooses, applicationsHref, filtersValue, rememberedFilters } from "./remembered-filters";

const S1 = "00000000-0000-4000-8000-000000000001";
const C1 = "00000000-0000-4000-8000-0000000000c1";
const none = { session: null, klass: null, status: null };

describe("the applications list's remembered filters", () => {
  it("writes the whole list as ?all=1, so clearing the filters is never taken for no choice", () => {
    expect(applicationsHref("sunrise", none)).toBe("/sunrise/admissions?all=1");
    expect(applicationsHref("sunrise", { session: S1, klass: C1, status: "submitted" })).toBe(
      `/sunrise/admissions?session=${S1}&class=${C1}&status=submitted`,
    );
  });

  it("applies a remembered choice only to an address that chooses nothing", () => {
    expect(addressChooses({})).toBe(false);
    expect(addressChooses({ session: "" })).toBe(false);
    expect(addressChooses({ all: "1" })).toBe(true);
    expect(addressChooses({ status: "submitted" })).toBe(true);
    expect(addressChooses({ class: C1 })).toBe(true);
  });

  it("keeps only the filters set, and nothing for the whole list", () => {
    expect(filtersValue(none)).toBeNull();
    expect(filtersValue({ session: null, klass: C1, status: "waiting_list" })).toEqual({ class: C1, status: "waiting_list" });
  });

  it("drops a remembered session or Class the list no longer offers, and an unknown status", () => {
    expect(rememberedFilters({ session: S1, class: C1, status: "submitted" }, [S1], [C1])).toEqual({
      session: S1,
      klass: C1,
      status: "submitted",
    });
    expect(rememberedFilters({ session: S1, class: C1 }, [], [C1])).toEqual({ session: null, klass: C1, status: null });
    expect(rememberedFilters({ session: S1, status: "lost" }, [], [])).toBeNull();
    expect(rememberedFilters("anything", [S1], [C1])).toBeNull();
    expect(rememberedFilters(null, [S1], [C1])).toBeNull();
  });
});
