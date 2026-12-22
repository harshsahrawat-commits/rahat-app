import { describe, expect, it } from "vitest";
import { countRound, notAnsweredBySection, type RoundChild } from "./club-round";

/**
 * What the admin reads while families choose clubs. The rows come from
 * club_round_children(); which clubs a child is offered and what counts as an
 * answer are the database's (supabase/rls.integration.test.ts).
 */

const child = (id: string, more: Partial<RoundChild> = {}): RoundChild => ({
  id,
  name: `${id} Test`,
  admissionNo: null,
  section: "8-A",
  onRahat: true,
  offered: ["robotics", "music", "aero"],
  clubs: null,
  answered: false,
  nowIn: [],
  turn: null,
  ...more,
});

describe("counting a round of club choices", () => {
  it("two of three families have answered, and Robotics is one first choice and one second", () => {
    const counts = countRound([
      child("aarav", { clubs: ["robotics", "music", "aero"], answered: true }),
      child("rohan", { clubs: ["music", "robotics", "aero"], answered: true }),
      child("meera"),
    ]);
    expect(counts).toMatchObject({ asked: 3, answered: 2, notOnRahat: 0 });
    expect(counts.clubs.get("robotics")).toEqual({ choices: [1, 1, 0] });
    expect(counts.clubs.get("music")).toEqual({ choices: [1, 1, 0] });
    expect(counts.clubs.get("aero")).toEqual({ choices: [0, 0, 2] });
  });

  it("a family that said no club this time has answered, and no club counts it", () => {
    const counts = countRound([child("aarav", { clubs: [], answered: true })]);
    expect(counts.answered).toBe(1);
    expect(counts.clubs.size).toBe(0);
  });

  it("when Robotics closes, a family that chose it is asked again, and its second choice still counts as a second", () => {
    const counts = countRound([child("aarav", { offered: ["music", "aero"], clubs: ["robotics", "music", "aero"], answered: false })]);
    expect(counts.answered).toBe(0);
    expect(counts.clubs.has("robotics")).toBe(false);
    expect(counts.clubs.get("music")).toEqual({ choices: [0, 1, 0] });
  });

  it("counts those with no parent on Rahat among the ones who have not answered", () => {
    const counts = countRound([child("aarav"), child("rohan", { clubs: [], answered: true, onRahat: false }), child("meera", { onRahat: false })]);
    expect(counts.notOnRahat).toBe(1);
  });
});

describe("who has not answered", () => {
  it("is listed Section by Section in the order the database gives, those in no Section last", () => {
    const list = notAnsweredBySection([
      child("aarav", { section: "3-A" }),
      child("rohan", { section: "8-A", clubs: [], answered: true }),
      child("meera", { section: "8-A", onRahat: false }),
      child("kabir", { section: null }),
      child("zoya", { section: "8-A" }),
    ]);
    expect(list).toEqual([
      { section: "3-A", children: [{ id: "aarav", name: "aarav Test", onRahat: true }] },
      { section: "8-A", children: [{ id: "meera", name: "meera Test", onRahat: false }, { id: "zoya", name: "zoya Test", onRahat: true }] },
      { section: null, children: [{ id: "kabir", name: "kabir Test", onRahat: true }] },
    ]);
  });
});
