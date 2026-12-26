import { describe, expect, it } from "vitest";
import type { RoundChild } from "./club-round";
import { clubsAfter, countPlaces, groupPlaces, placeOptions, placesToSave, whichChoice, type Places } from "./club-places";

const child = (id: string, clubs: string[] | null, nowIn: string[] = []): RoundChild => ({
  id,
  name: id,
  admissionNo: null,
  section: "8-A",
  onRahat: true,
  offered: ["robotics", "music", "chess"],
  clubs,
  answered: clubs !== null,
  nowIn,
  turn: null,
});
const aarav = child("aarav", ["robotics", "music", "chess"], ["chess"]);
const meera = child("meera", ["robotics", "music", "chess"]);
const rohan = child("rohan", null, ["chess", "music"]);
const diya = child("diya", null);
const kabir = child("kabir", [], ["chess"]);
const ALL = [aarav, meera, rohan, diya, kabir];
const PLACES: Places = { aarav: "music", meera: null, kabir: null };

describe("the admin's list of who gets which club", () => {
  it("a child given a club is in that one alone; one whose family never answered keeps his", () => {
    expect(clubsAfter(aarav, PLACES)).toEqual(["music"]);
    expect(clubsAfter(meera, PLACES)).toEqual([]);
    expect(clubsAfter(rohan, PLACES)).toEqual(["chess", "music"]);
    expect(clubsAfter(kabir, PLACES)).toEqual([]);
    expect(clubsAfter(rohan, { ...PLACES, rohan: "robotics" })).toEqual(["robotics"]);
  });

  it("lists each club's children, then who has no place, whose family has not answered and who wants no club", () => {
    const lists = groupPlaces(ALL, PLACES, ["chess", "music", "robotics"]);
    const names = (key: string) => lists.get(key)!.map((c) => c.id);
    expect([...lists.keys()]).toEqual(["chess", "music", "robotics", "no-place", "not-answered", "no-club"]);
    expect(names("chess")).toEqual(["rohan"]);
    expect(names("music")).toEqual(["aarav", "rohan"]);
    expect(names("robotics")).toEqual([]);
    expect(names("no-place")).toEqual(["meera"]);
    expect(names("not-answered")).toEqual(["diya"]);
    expect(names("no-club")).toEqual(["kabir"]);
  });

  it("counts a club's children with those this round doesn't ask", () => {
    expect(countPlaces(ALL, PLACES, [{ id: "chess", others: 4 }, { id: "robotics", others: 0 }])).toEqual(new Map([["chess", 5], ["robotics", 0]]));
  });

  it("says which choice a club is, and none for one the family didn't name", () => {
    expect(whichChoice(aarav, "music")).toBe(2);
    expect(whichChoice(child("x", ["music"]), "chess")).toBeNull();
    expect(whichChoice(rohan, "chess")).toBeNull();
  });

  it("offers the clubs for the child's Class, and the one he is given though it isn't among them", () => {
    expect(placeOptions(meera, "music", ["chess", "music", "robotics"])).toEqual(["chess", "music", "robotics"]);
    expect(placeOptions({ ...meera, offered: ["music"] }, "chess", ["chess", "music", "robotics"])).toEqual(["chess", "music"]);
    expect(placeOptions({ ...meera, offered: ["music"] }, null, ["chess", "music", "robotics"])).toEqual(["music"]);
  });

  it("Rohan stays in reach of the Chess Club he is in, though it is no longer for his Class and Music was picked by mistake", () => {
    const rohanNow = { ...rohan, nowIn: ["chess"], offered: ["music", "robotics"] };
    expect(placeOptions(rohanNow, "music", ["chess", "music", "robotics"])).toEqual(["chess", "music", "robotics"]);
    expect(placeOptions(rohanNow, null, ["chess", "music", "robotics"])).toEqual(["chess", "music", "robotics"]);
  });

  it("saves every child whose place was decided, those with none too, and leaves out the family that never answered", () => {
    expect(placesToSave(PLACES)).toEqual([
      { student: "aarav", club: "music" },
      { student: "meera", club: null },
      { student: "kabir", club: null },
    ]);
  });
});
