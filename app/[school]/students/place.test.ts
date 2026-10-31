import { describe, expect, it } from "vitest";
import { placeOf, type Stint } from "./place";

const stint = (label: string, validFrom: string, validTo: string | null, status = validTo ? "promoted" : "active"): Stint => ({
  label,
  validFrom,
  validTo,
  status,
});

const TODAY = "2026-10-31";

describe("placeOf", () => {
  it("names the Section a child is in today", () => {
    expect(placeOf([stint("7-B", "2025-04-01", "2026-03-31"), stint("8-B", "2026-04-01", null)], TODAY)).toEqual({
      kind: "in",
      label: "8-B",
    });
  });

  it("counts a place that ends today as today's", () => {
    expect(placeOf([stint("8-B", "2026-04-01", TODAY, "withdrawn")], TODAY)).toEqual({ kind: "in", label: "8-B" });
  });

  it("says a child has never had a place", () => {
    expect(placeOf([], TODAY)).toEqual({ kind: "never" });
  });

  it("names a place still to start", () => {
    expect(placeOf([stint("8-B", "2026-11-15", null)], TODAY)).toEqual({ kind: "joins", label: "8-B", on: "2026-11-15" });
  });

  it("says a child was withdrawn, from where and on which day", () => {
    expect(
      placeOf([stint("7-B", "2025-04-01", "2026-03-31"), stint("8-B", "2026-04-01", "2026-08-31", "withdrawn")], TODAY),
    ).toEqual({ kind: "withdrawn", label: "8-B", on: "2026-08-31" });
  });

  it("says a child completed their last Class", () => {
    expect(placeOf([stint("12-A", "2025-04-01", "2026-03-31", "completed")], TODAY)).toEqual({
      kind: "completed",
      label: "12-A",
      on: "2026-03-31",
    });
  });

  it("says where a child was last when a place ended with no next one yet", () => {
    expect(placeOf([stint("6-A", "2024-04-01", "2025-03-31"), stint("7-B", "2025-04-01", "2026-03-31")], TODAY)).toEqual({
      kind: "ended",
      label: "7-B",
      on: "2026-03-31",
    });
  });

  it("reads the places in any order", () => {
    expect(placeOf([stint("7-B", "2025-04-01", "2026-03-31", "withdrawn"), stint("6-A", "2024-04-01", "2025-03-31")], TODAY)).toEqual({
      kind: "withdrawn",
      label: "7-B",
      on: "2026-03-31",
    });
  });
});
