import { describe, expect, it } from "vitest";
import { leaveOffer, leaveToSave, namesOnRegister } from "./on-register";

/** A child's leave on the register (docs/children-leave.md, "The register"). */

describe("what the register offers for a child the school was told is on leave", () => {
  it("offers to save Approved leave for a child not marked yet, and to change an absence to it", () => {
    expect(leaveOffer(true, null)).toBe("save");
    expect(leaveOffer(true, "absent")).toBe("change");
  });

  it("leaves a child marked present or on leave as the teacher marked them: Rahat changes no mark by itself", () => {
    expect(leaveOffer(true, "present")).toBeNull();
    expect(leaveOffer(true, "approved_leave")).toBeNull();
    expect(leaveOffer(true, "medical_leave")).toBeNull();
  });

  it("offers nothing for a child nobody told the school about", () => {
    expect(leaveOffer(false, null)).toBeNull();
    expect(leaveOffer(false, "absent")).toBeNull();
  });

  it("offers nothing to save on a day the school is closed, such as a Sunday inside a leave, but still the change of an absence", () => {
    expect(leaveOffer(true, null, false)).toBeNull();
    expect(leaveOffer(true, "absent", false)).toBe("change");
    expect(leaveToSave([{ onLeave: true, status: null }], false)).toEqual([]);
  });

  it("lists the children one press saves Approved leave for: on leave and not marked yet, in the register's order", () => {
    const rows = [
      { id: "a", onLeave: true, status: null },
      { id: "b", onLeave: false, status: null },
      { id: "c", onLeave: true, status: "absent" as const },
      { id: "d", onLeave: true, status: null },
    ];
    expect(leaveToSave(rows).map((r) => r.id)).toEqual(["a", "d"]);
  });

  it("names children by first name, and by the whole name when another child of the roster shares it", () => {
    const roster = [{ name: "Aarav Mehta" }, { name: "Aarav Shah" }, { name: "Riya Kapoor" }];
    expect(namesOnRegister([roster[0]!, roster[2]!], roster)).toEqual(["Aarav Mehta", "Riya"]);
    expect(namesOnRegister([{ name: "Riya Kapoor" }], [{ name: "Riya Kapoor" }, { name: "riya Sen" }])).toEqual(["Riya Kapoor"]);
  });
});
