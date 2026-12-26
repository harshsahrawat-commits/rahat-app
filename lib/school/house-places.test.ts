import { describe, expect, it } from "vitest";
import { houseCounts, houseOf, housesOn, runningChoices, shareEvenly, unsavedHouses, type HouseChoices } from "./house-places";

/**
 * Giving a whole Section its houses on School set-up › Clubs, houses and
 * teams (Harsh, 22 December 2026: the admin gives houses). The answers here
 * come from the plan's own words: "Share evenly" fills only the children
 * with no house, fewest in the Section first, then fewest in the school, then
 * the houses' own order, and nothing is saved before Save.
 */

const HOUSES = ["aravalli", "nilgiri", "udaigiri"];
const none = { aravalli: 0, nilgiri: 0, udaigiri: 0 };
const child = (id: string, house: string | null = null) => ({ id, house });

describe("Share evenly", () => {
  it("shares the ten children of 8-B who have no house over three houses, 4, 3 and 3", () => {
    const children = Array.from({ length: 10 }, (_, i) => child(`c${i + 1}`));
    const given = shareEvenly(children, {}, HOUSES, none);
    expect(Object.keys(given)).toHaveLength(10);
    const count = (house: string) => Object.values(given).filter((h) => h === house).length;
    expect(HOUSES.map(count)).toEqual([4, 3, 3]);
  });

  it("leaves Aarav in Udaigiri and Meera in Nilgiri, where the admin has just put her, and fills the other houses first", () => {
    const children = [child("aarav", "udaigiri"), child("meera"), child("kabir"), child("riya")];
    const given = shareEvenly(children, { meera: "nilgiri" }, HOUSES, { ...none, udaigiri: 1 });
    // Kabir goes to Aravalli, the only house 8-B has nobody in; then all three have one, and Aravalli comes first.
    expect(given).toEqual({ kabir: "aravalli", riya: "aravalli" });
  });

  it("gives the odd child to the house with the fewest children in the school", () => {
    expect(shareEvenly([child("kabir")], {}, HOUSES, { aravalli: 212, nilgiri: 209, udaigiri: 211 })).toEqual({ kabir: "nilgiri" });
    // Two odd children never both go to that house.
    expect(shareEvenly([child("kabir"), child("riya")], {}, HOUSES, { aravalli: 212, nilgiri: 209, udaigiri: 211 })).toEqual({ kabir: "nilgiri", riya: "udaigiri" });
  });

  it("counts each child it gives as it goes, in the school too: two make Nilgiri the fuller house of the school, so the third goes to Aravalli", () => {
    // Aravalli has two of this Section's children and 100 in the school, Nilgiri none and 99.
    const children = [child("aarav", "aravalli"), child("diya", "aravalli"), child("meera"), child("kabir"), child("riya")];
    expect(shareEvenly(children, {}, ["aravalli", "nilgiri"], { aravalli: 100, nilgiri: 99 })).toEqual({ meera: "nilgiri", kabir: "nilgiri", riya: "aravalli" });
  });

  it("gives a house again to a child the admin has just taken out of one", () => {
    expect(shareEvenly([child("aarav", "udaigiri")], { aarav: null }, HOUSES, { aravalli: 5, nilgiri: 4, udaigiri: 5 })).toEqual({ aarav: "nilgiri" });
  });

  it("gives nothing when every child has a house, or the school has none", () => {
    expect(shareEvenly([child("aarav", "udaigiri")], {}, HOUSES, none)).toEqual({});
    expect(shareEvenly([child("aarav")], {}, [], {})).toEqual({});
  });
});

describe("what is chosen and not saved yet", () => {
  const children = [child("aarav", "udaigiri"), child("meera"), child("kabir", "nilgiri")];

  it("counts Meera's new house and Kabir's move, and not Aarav put back where he was", () => {
    const choices: HouseChoices = { aarav: "udaigiri", meera: "udaigiri", kabir: null };
    expect(unsavedHouses(children, choices)).toEqual([
      { student: "meera", house: "udaigiri" },
      { student: "kabir", house: null },
    ]);
    expect(houseCounts(children, choices, HOUSES)).toEqual({ houses: { aravalli: 0, nilgiri: 0, udaigiri: 2 }, none: 1 });
    expect(children.map((c) => houseOf(c, choices))).toEqual(["udaigiri", "udaigiri", null]);
  });

  it("is nothing before anything is chosen, and a choice for a child who has left the Section is not sent", () => {
    expect(unsavedHouses(children, {})).toEqual([]);
    expect(unsavedHouses(children, { riya: "nilgiri" })).toEqual([]);
    expect(houseCounts(children, {}, HOUSES)).toEqual({ houses: { aravalli: 0, nilgiri: 1, udaigiri: 1 }, none: 1 });
  });
});

describe("The house a child is in today", () => {
  it("is Nilgiri for Aarav, who leaves on the 27th and is back from the 31st, and Udaigiri for Meera, moved there this morning; Kabir, whose place ended yesterday, has none", () => {
    const places = [
      { student: "aarav", house: "nilgiri", from: "2026-04-01", to: "2026-12-27" },
      { student: "aarav", house: "udaigiri", from: "2026-12-31", to: null },
      { student: "meera", house: "nilgiri", from: "2026-04-01", to: "2026-12-21" },
      { student: "meera", house: "udaigiri", from: "2026-12-22", to: null },
      { student: "kabir", house: "nilgiri", from: "2026-04-01", to: "2026-12-21" },
    ];
    const on = (day: string) => Object.fromEntries(housesOn(places, day));
    expect(on("2026-12-22")).toEqual({ aarav: "nilgiri", meera: "udaigiri" });
    expect(on("2026-12-27")).toEqual({ aarav: "nilgiri", meera: "udaigiri" });
    expect(on("2026-12-28")).toEqual({ meera: "udaigiri" });
    expect(on("2026-12-31")).toEqual({ aarav: "udaigiri", meera: "udaigiri" });
  });
});

describe("A house closed while the admin is choosing", () => {
  it("is no choice any more: Meera has no house again and Share evenly gives her another, while Kabir keeps Nilgiri", () => {
    const children = [child("meera"), child("kabir")];
    const choices = runningChoices({ meera: "udaigiri", kabir: "nilgiri", aarav: null }, ["nilgiri", "vikrant"]);
    expect(choices).toEqual({ kabir: "nilgiri", aarav: null });
    expect(houseCounts(children, choices, ["nilgiri", "vikrant"]).none).toBe(1);
    expect(shareEvenly(children, choices, ["nilgiri", "vikrant"], {})).toEqual({ meera: "vikrant" });
  });
});
