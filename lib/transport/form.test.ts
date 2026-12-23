import { describe, expect, it } from "vitest";
import { changeDaysFrom, dayFrom, isCrewJob, isTrip, nameFrom, plateFrom, seatsFrom, stopTimesFrom, timeFrom, timesFrom, timesToChange } from "./form";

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

describe("a stop's two times", () => {
  it("a time is read from its box, an empty box is no time, and anything else is refused", () => {
    expect(timeFrom("07:05")).toBe("07:05");
    expect(timeFrom("")).toBeNull();
    expect(timeFrom(null)).toBeNull();
    expect(timeFrom("25:00")).toBeUndefined();
    expect(timeFrom("soon")).toBeUndefined();
  });

  it("a stop needs a pick-up time, a drop time, or both", () => {
    expect(stopTimesFrom({ to_school: "07:05", to_home: "14:35" })).toEqual({ to_school: "07:05", to_home: "14:35" });
    expect(stopTimesFrom({ to_school: "07:05", to_home: "" })).toEqual({ to_school: "07:05", to_home: null });
    expect(stopTimesFrom({ to_school: "", to_home: "" })).toBeUndefined();
    expect(stopTimesFrom({ to_school: "07:05", to_home: "25:00" })).toBeUndefined();
  });

  it("only a time that was changed is saved, so a planned change of the other journey stays", () => {
    const now = { to_school: "07:05", to_home: "14:35" };
    expect(timesToChange(now, { to_school: "06:55", to_home: "14:35" })).toEqual({ to_school: "06:55" });
    // The bus no longer stops there on the way home.
    expect(timesToChange(now, { to_school: "07:05", to_home: null })).toEqual({ to_home: null });
    expect(timesToChange(now, { to_school: "06:55", to_home: "14:45" })).toEqual({ to_school: "06:55", to_home: "14:45" });
  });

  it("Mr Khan (Transport in-charge) takes back the pick-up planned from 11 January, and the drop planned from 20 January stays", () => {
    const now = { to_school: "07:05", to_home: "14:35" };
    expect(timesToChange(now, now, ["to_school"])).toEqual({ to_school: "07:05" });
    expect(timesToChange(now, now, ["to_school", "to_home"])).toEqual(now);
    // One taken back and the other changed, in one save.
    expect(timesToChange(now, { to_school: "07:05", to_home: "14:45" }, ["to_school"])).toEqual({ to_school: "07:05", to_home: "14:45" });
  });

  it("a stop in use may be left with neither time, and a time that is none is still refused", () => {
    expect(timesFrom({ to_school: "", to_home: "" })).toEqual({ to_school: null, to_home: null });
    expect(timesFrom({ to_school: "07:05", to_home: "25:00" })).toBeUndefined();
  });

  it("with neither time changed nor taken back there is nothing to save", () => {
    const now = { to_school: "07:05", to_home: "14:35" };
    expect(timesToChange(now, now)).toBeUndefined();
  });

  it("the two journeys are to school and home", () => {
    expect(["to_school", "to_home"].every(isTrip)).toBe(true);
    expect(isTrip("to_market")).toBe(false);
  });
});
