import { describe, expect, it } from "vitest";
import { howManyChoices, rankClub, saidNoClub, startingPicks, toFamilyClubRound, whenClubsFill } from "./club-choices";

/**
 * The clubs a family chooses from (docs/school-architecture.md, "Families
 * choose the clubs"; the owner, 22 December 2026: "the parent can confirm the
 * top three priorities of the clubs through their app"). What the database
 * answers and refuses is proven in the RLS suite; here: what a family is sent
 * of it, and how the three choices move as she presses them.
 */

type Row = Parameters<typeof toFamilyClubRound>[0][number];
const row = (id: string, name: string, more: Partial<Row> = {}): Row => ({
  round_id: "round",
  last_day: "2026-12-28",
  group_id: id,
  name,
  note: null,
  about: `${name} is fun`,
  learns: `What ${name} teaches`,
  places: null,
  in_charge: [],
  is_new: false,
  choice: null,
  answered: false,
  chosen_at: null,
  chosen_by_name: null,
  chosen_by_relation: null,
  places_by: "draw",
  take_turns: false,
  ...more,
});

describe("what a family is sent", () => {
  it("each club on offer says what it is, what the child will learn, when it meets, how many places it has, who is in charge and whether it is new", () => {
    const round = toFamilyClubRound([row("r", "Robotics", { note: "Fridays, last period", places: 30, in_charge: ["Sunita Test"], is_new: true })]);
    expect(round).toEqual({
      id: "round",
      lastDay: "2026-12-28",
      clubs: [{ id: "r", name: "Robotics", note: "Fridays, last period", about: "Robotics is fun", learns: "What Robotics teaches", places: 30, inCharge: ["Sunita Test"], isNew: true }],
      answer: null,
      askAgain: false,
      placesBy: "draw",
      takeTurns: false,
    });
  });

  it("nothing when the school asks nothing of this child", () => {
    expect(toFamilyClubRound([])).toBeNull();
  });

  it("what the family chose, in its order, with who chose it and when", () => {
    const said = { answered: true, chosen_at: "2026-12-22T06:00:00Z", chosen_by_name: "Pooja Test", chosen_by_relation: "Mother" };
    const round = toFamilyClubRound([row("a", "Aeromodelling", { ...said, choice: 3 }), row("c", "Chess Club", said), row("m", "Music", { ...said, choice: 2 }), row("r", "Robotics", { ...said, choice: 1 })]);
    expect(round?.answer).toEqual({ clubs: ["r", "m", "a"], at: "2026-12-22T06:00:00Z", by: "Pooja Test", relation: "Mother" });
    expect(round?.askAgain).toBe(false);
  });

  it("no club this time is an answer, and not the same as no answer", () => {
    const round = toFamilyClubRound([row("c", "Chess Club", { answered: true, chosen_at: "2026-12-22T06:00:00Z", chosen_by_name: "Pooja Test" })]);
    expect(round?.answer).toEqual({ clubs: [], at: "2026-12-22T06:00:00Z", by: "Pooja Test", relation: null });
  });

  it("a family whose first choice is no longer on offer is asked again, with the other two where they were", () => {
    const said = { answered: false, chosen_at: "2026-12-22T06:00:00Z", chosen_by_name: "Pooja Test" };
    const round = toFamilyClubRound([row("a", "Aeromodelling", { ...said, choice: 3 }), row("c", "Chess Club", said), row("m", "Music", { ...said, choice: 2 })])!;
    expect(round.askAgain).toBe(true);
    expect(round.answer).toEqual({ clubs: [null, "m", "a"], at: "2026-12-22T06:00:00Z", by: "Pooja Test", relation: null });
    expect(startingPicks(round)).toEqual([null, "m", "a"]);
  });
});

describe("a first, a second and a third choice", () => {
  const many = { clubs: ["a", "c", "m", "r"].map((id) => ({ id })) };

  it("three choices, or as many as there are clubs when there are fewer", () => {
    expect(howManyChoices(many)).toBe(3);
    expect(howManyChoices({ clubs: [{ id: "a" }, { id: "c" }] })).toBe(2);
    expect(howManyChoices({ clubs: [{ id: "a" }] })).toBe(1);
  });

  it("starts empty, and with the last answer once there is one", () => {
    expect(startingPicks({ ...many, answer: null })).toEqual([null, null, null]);
    expect(startingPicks({ ...many, answer: { clubs: ["r", "m", "a"] } })).toEqual(["r", "m", "a"]);
    expect(startingPicks({ ...many, answer: { clubs: [] } })).toEqual([null, null, null]);
  });

  it("with a club gone and two left, the two choices keep their order", () => {
    expect(startingPicks({ clubs: [{ id: "m" }, { id: "a" }], answer: { clubs: [null, "m", "a"] } })).toEqual(["m", "a"]);
  });

  it("\"No club\" is ticked as the page opens only when this family said so, not when every club it chose is no longer on offer", () => {
    const said = (row0: Partial<Row>) => toFamilyClubRound([row("m", "Music", { chosen_at: "2026-12-22T10:00:00Z", ...row0 })])!;
    expect(saidNoClub(said({ answered: true }))).toBe(true);
    expect(saidNoClub(said({ answered: false }))).toBe(false);
    expect(saidNoClub(said({ answered: true, choice: 1 }))).toBe(false);
    expect(saidNoClub(toFamilyClubRound([row("m", "Music")])!)).toBe(false);
  });

  it("with \"No club\" ticked, First on Music brings the choices back with Music first, and takes nothing away", () => {
    expect(rankClub(["m", "r", "c"], "m", 0, true)).toEqual(["m", "r", "c"]);
    expect(rankClub(["m", "r", "c"], "r", 0, true)).toEqual(["r", "m", "c"]);
    expect(rankClub([null, null, null], "m", 0, true)).toEqual(["m", null, null]);
  });

  it("a club takes the place pressed, and pressed again gives it up", () => {
    expect(rankClub([null, null, null], "r", 0)).toEqual(["r", null, null]);
    expect(rankClub(["r", null, null], "r", 0)).toEqual([null, null, null]);
    expect(rankClub(["r", null, null], "m", 2)).toEqual(["r", null, "m"]);
  });

  it("a club that takes another's place swaps with it when it had one, and sends it out when it had none", () => {
    expect(rankClub(["r", "m", "a"], "a", 0)).toEqual(["a", "m", "r"]);
    expect(rankClub(["r", "m", "a"], "c", 0)).toEqual(["c", "m", "a"]);
    expect(rankClub(["r", null, null], "r", 1)).toEqual([null, "r", null]);
  });
});

/** The owner, 22 December 2026: how a full club gives its places "might be different for every school", with a fair draw built in. */
describe("Pooja reads how the places will be given before she chooses", () => {
  const asked = (way: Partial<Row>, places: number | null) => toFamilyClubRound([row("m", "Music", way), row("r", "Robotics", { ...way, places })])!;

  it("a fair draw, a draw that takes turns, or the families who chose first, when a club can fill up", () => {
    expect(whenClubsFill(asked({}, 30))).toBe("draw");
    expect(whenClubsFill(asked({ take_turns: true }, 30))).toBe("turns");
    expect(whenClubsFill(asked({ places_by: "first_come" }, 30))).toBe("first_come");
  });

  it("nothing about full clubs when every club has room for all", () => {
    expect(whenClubsFill(asked({}, null))).toBeNull();
    expect(whenClubsFill(asked({ places_by: "first_come" }, null))).toBeNull();
  });

  it("that the school decides, whether or not a club can fill up", () => {
    expect(whenClubsFill(asked({ places_by: "school" }, 30))).toBe("school");
    expect(whenClubsFill(asked({ places_by: "school" }, null))).toBe("school");
  });
});
