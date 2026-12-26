import { describe, expect, it } from "vitest";
import type { RoundChild } from "./club-round";
import { placesByTurn, type TurnClub } from "./club-turns";

/**
 * How a full club gives its places, as the owner settled it on 22 December
 * 2026: one order of the children, and each in turn gets the highest choice
 * that still has a place. The checks are those of the plan he saw; the order
 * itself is the database's (supabase/rls.integration.test.ts, "whose turn
 * comes first when a club is full").
 */

const club = (id: string, places: number | null = null, more: Partial<TurnClub> = {}): TurnClub => ({ id, places, closed: false, others: 0, ...more });
const ALL = ["robotics", "music", "aero", "chess"];
const child = (id: string, turn: number | null, clubs: string[] | null, more: Partial<RoundChild> = {}): RoundChild => ({
  id,
  name: id,
  admissionNo: null,
  section: "8-A",
  onRahat: true,
  offered: ALL,
  clubs,
  answered: clubs !== null,
  nowIn: [],
  turn,
  ...more,
});
const inClub = (places: Record<string, string | null>, id: string) => Object.keys(places).filter((c) => places[c] === id);

describe("who gets a place in a club", () => {
  it("Robotics has 2 places and all three put it first: Rohan and Aarav, first and second in the order, get it, and Meera gets Music, her second choice", () => {
    const places = placesByTurn(
      [club("robotics", 2), club("music", 25), club("aero", 25)],
      [child("aarav", 2, ["robotics", "aero", "music"]), child("meera", 3, ["robotics", "music", "aero"]), child("rohan", 1, ["robotics", "music", "aero"])],
    );
    expect(places).toEqual({ rohan: "robotics", aarav: "robotics", meera: "music" });
  });

  it("Robotics and Music have 1 place each: Meera goes first and gets Robotics, Aarav gets Music, his second choice, and Rohan, third, who put Music first, gets his next choice that has a place", () => {
    const places = placesByTurn(
      [club("robotics", 1), club("music", 1), club("aero", 25)],
      [child("aarav", 2, ["robotics", "music", "aero"]), child("meera", 1, ["robotics", "music", "aero"]), child("rohan", 3, ["music", "robotics", "aero"])],
    );
    expect(places).toEqual({ meera: "robotics", aarav: "music", rohan: "aero" });
  });

  it("when the school decides nobody has a turn, so every child starts without a place, also one who is in a club now", () => {
    const places = placesByTurn([club("robotics", 30), club("music")], [child("aarav", null, ["robotics", "music"]), child("rohan", null, ["music", "robotics"], { nowIn: ["music"] })]);
    expect(places).toEqual({ aarav: null, rohan: null });
  });

  it("every child gets the first choice when every club has room, whoever goes first", () => {
    const places = placesByTurn([club("robotics", 30), club("music"), club("aero", 1)], [child("aarav", 3, ["robotics", "music", "aero"]), child("meera", 2, ["aero", "music", "robotics"]), child("rohan", 1, ["music", "aero", "robotics"])]);
    expect(places).toEqual({ aarav: "robotics", meera: "aero", rohan: "music" });
  });

  it("with 40 first choices for Robotics' 30 places, the first 30 of the order get it and the other 10 their second choice, in whatever order the list comes", () => {
    const clubs = [club("robotics", 30), club("music", 25), club("aero")];
    const children = Array.from({ length: 40 }, (_, i) => child(`child-${i + 1}`, i + 1, ["robotics", "music", "aero"]));
    const places = placesByTurn(clubs, children);
    expect(inClub(places, "robotics")).toEqual(children.slice(0, 30).map((c) => c.id));
    expect(inClub(places, "music")).toEqual(children.slice(30).map((c) => c.id));
    expect(placesByTurn(clubs, [...children].reverse())).toEqual(places);
  });

  it("a family that never answered keeps its child's club, which takes up a place, and so does a member of a Class the club is no longer for", () => {
    const quiet = child("rohan", null, null, { nowIn: ["robotics"] });
    const places = placesByTurn([club("robotics", 3, { others: 1 }), club("music")], [quiet, child("a", 1, ["robotics", "music"]), child("b", 2, ["robotics", "music"]), child("c", 3, ["robotics", "music"])]);
    expect(places).toEqual({ a: "robotics", b: "music", c: "music" });
  });

  it("a club that closed after Pooja chose it is nobody's, and Aarav gets her next choice in his turn", () => {
    const aarav = child("aarav", 1, ["robotics", "music", "aero"], { answered: false, offered: ["music", "aero", "chess"] });
    const places = placesByTurn([club("robotics", 30, { closed: true }), club("music", 1), club("aero")], [aarav, child("meera", 2, ["music", "aero", "chess"], { offered: ["music", "aero", "chess"] })]);
    expect(places).toEqual({ aarav: "music", meera: "aero" });
  });

  it("a club that is no longer for the child's Class is not given, though it has places", () => {
    expect(placesByTurn([club("robotics", 30), club("music")], [child("aarav", 1, ["robotics", "music"], { answered: false, offered: ["music"] })])).toEqual({ aarav: "music" });
  });

  it("a family that said no club this time has its child in none", () => {
    expect(placesByTurn([club("chess")], [child("rohan", null, [], { nowIn: ["chess"] })])).toEqual({ rohan: null });
  });

  it("a child for whom no choice had room keeps the club he is in while it has a place after those who chose it, and has none when it is full", () => {
    const rohan = child("rohan", 1, ["robotics", "music", "aero"], { nowIn: ["chess"] });
    const meera = child("meera", 2, ["chess", "music", "aero"]);
    const full = [club("robotics", 0), club("music", 0), club("aero", 0)];
    expect(placesByTurn([...full, club("chess", 2)], [rohan, meera])).toEqual({ rohan: "chess", meera: "chess" });
    expect(placesByTurn([...full, club("chess", 1)], [rohan, meera])).toEqual({ rohan: null, meera: "chess" });
  });

  it("a club with more children than places already takes no one more", () => {
    expect(placesByTurn([club("robotics", 2, { others: 5 })], [child("aarav", 1, ["robotics"])])).toEqual({ aarav: null });
  });
});
