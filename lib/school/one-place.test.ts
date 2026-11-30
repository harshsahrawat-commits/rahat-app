import { describe, expect, it } from "vitest";
import { onePlacePerChild } from "./one-place";

const place = (student_id: string, valid_from: string, valid_to: string | null, roll_no: number) => ({ student_id, valid_from, valid_to, roll_no });

describe("A child placed twice in one Section on the same day is listed once, with the newer place", () => {
  it("keeps a child with one place as they are", () => {
    expect(onePlacePerChild([place("a", "2026-04-01", null, 3)]).map((p) => p.roll_no)).toEqual([3]);
  });

  it("keeps the place that begins today over the one that ends today", () => {
    const ended = place("a", "2026-04-01", "2026-11-29", 7);
    const begun = place("a", "2026-11-29", null, 1);
    expect(onePlacePerChild([ended, begun]).map((p) => p.roll_no)).toEqual([1]);
    expect(onePlacePerChild([begun, ended]).map((p) => p.roll_no)).toEqual([1]);
  });

  it("keeps the open place when both begin today, whichever comes first", () => {
    const ended = place("a", "2026-11-29", "2026-11-29", 7);
    const open = place("a", "2026-11-29", null, 1);
    expect(onePlacePerChild([ended, open]).map((p) => p.roll_no)).toEqual([1]);
    expect(onePlacePerChild([open, ended]).map((p) => p.roll_no)).toEqual([1]);
  });

  it("keeps the later end when neither is open", () => {
    const sooner = place("a", "2026-11-29", "2026-11-29", 7);
    const later = place("a", "2026-11-29", "2026-12-31", 2);
    expect(onePlacePerChild([sooner, later]).map((p) => p.roll_no)).toEqual([2]);
  });

  it("keeps one place for each child", () => {
    const rows = [place("a", "2026-04-01", null, 1), place("b", "2026-04-01", "2026-11-29", 2), place("b", "2026-11-29", null, 5)];
    expect(onePlacePerChild(rows).map((p) => `${p.student_id}:${p.roll_no}`).sort()).toEqual(["a:1", "b:5"]);
  });
});
