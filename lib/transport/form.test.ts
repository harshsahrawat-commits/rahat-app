import { describe, expect, it } from "vitest";
import { changeDaysFrom, dayFrom, isCrewJob, nameFrom, plateFrom, seatsFrom } from "./form";

describe("what the Transport in-charge types", () => {
  it("a bus's name is tidied, and an empty or too long one is refused", () => {
    expect(nameFrom("  Bus   4 ", 40)).toBe("Bus 4");
    expect(nameFrom("   ", 40)).toBeNull();
    expect(nameFrom("x".repeat(40), 40)).toBe("x".repeat(40));
    expect(nameFrom("x".repeat(41), 40)).toBeNull();
    // The database counts letters, not halves of one.
    expect(nameFrom("🚌".repeat(40), 40)).toBe("🚌".repeat(40));
    expect(nameFrom(null, 40)).toBeNull();
  });

  it("a number plate is kept in capitals and may be left empty", () => {
    expect(plateFrom(" dl 1p  c 4321 ")).toBe("DL 1P C 4321");
    expect(plateFrom("")).toBeNull();
    expect(plateFrom(null)).toBeNull();
    expect(plateFrom("X".repeat(21))).toBeUndefined();
  });

  it("the seats are a whole number from 1 to 100, never guessed", () => {
    expect(seatsFrom("48")).toBe(48);
    expect(seatsFrom(" 100 ")).toBe(100);
    for (const bad of ["", "0", "101", "4.5", "-3", "forty", null]) expect(seatsFrom(bad), String(bad)).toBeNull();
  });

  it("a day is a real calendar day", () => {
    expect(dayFrom("2027-01-11")).toBe("2027-01-11");
    for (const bad of ["2027-02-30", "11/01/2027", "", null]) expect(dayFrom(bad), String(bad)).toBeNull();
  });

  it("a bus has a driver and a marshal, and no other job", () => {
    expect(isCrewJob("driver")).toBe(true);
    expect(isCrewJob("marshal")).toBe(true);
    expect(isCrewJob("conductor")).toBe(false);
  });

  it("a change is for good when Until is empty, and for some days when it is not", () => {
    const today = "2026-12-22";
    expect(changeDaysFrom({ from: "2027-01-11", until: "", reason: "" }, today)).toEqual({ from: "2027-01-11", until: null, reason: null });
    expect(changeDaysFrom({ from: "2027-01-11", until: "2027-01-15", reason: " Ramesh is  on leave " }, today)).toEqual({
      from: "2027-01-11",
      until: "2027-01-15",
      reason: "Ramesh is on leave",
    });
    // One day only.
    expect(changeDaysFrom({ from: "2027-01-11", until: "2027-01-11", reason: null }, today)).toMatchObject({ until: "2027-01-11" });
  });

  it("a last day before the first, or already past, is refused, and so is a reason of more than 200 letters", () => {
    const today = "2026-12-22";
    expect(changeDaysFrom({ from: "", until: "", reason: "" }, today)).toEqual({ error: "day" });
    expect(changeDaysFrom({ from: "2027-01-11", until: "2027-01-10", reason: "" }, today)).toEqual({ error: "until" });
    expect(changeDaysFrom({ from: "2026-12-14", until: "2026-12-18", reason: "" }, today)).toEqual({ error: "until" });
    expect(changeDaysFrom({ from: "2027-01-11", until: "soon", reason: "" }, today)).toEqual({ error: "until" });
    expect(changeDaysFrom({ from: "2027-01-11", until: "", reason: "x".repeat(200) }, today)).toMatchObject({ reason: "x".repeat(200) });
    expect(changeDaysFrom({ from: "2027-01-11", until: "", reason: "x".repeat(201) }, today)).toEqual({ error: "reason" });
  });
});
