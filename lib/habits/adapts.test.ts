import { describe, expect, it } from "vitest";
import { screensAdapt } from "./adapts";

// Harsh, 5 December 2026 (audit F-254): the admin, who can see everything in
// the school, always finds everything in the same place, so Rahat changes
// nothing on the admin's screens by itself. Everyone else's still adapt.
describe("whose screens Rahat arranges by itself (audit F-254)", () => {
  it("Mrs Rao (admin): Rahat never arranges her screens", () => {
    expect(screensAdapt("admin")).toBe(false);
  });

  it("Mrs Sharma (teacher; Class teacher of 3-A), and every other kind of account: their screens still adapt as today", () => {
    for (const role of ["teacher", "principal", "office", "counselor", "custom"]) expect(screensAdapt(role)).toBe(true);
  });
});
