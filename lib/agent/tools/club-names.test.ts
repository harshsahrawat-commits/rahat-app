// Tests which house, club or team Rahat takes a person to mean when they name one to the Rahat bar.
import { describe, expect, it, vi } from "vitest";
import { groupNamed, pickGroup, withKind, type Named } from "./club-names";

vi.mock("server-only", () => ({}));

const group = (over: Partial<Named>): Named => ({ kind: "club", name: "", colour: null, closedOn: null, ...over });
const UDAIGIRI = group({ kind: "house", name: "Udaigiri", colour: "blue" });
const NILGIRI = group({ kind: "house", name: "Nilgiri", colour: "green" });
const CHESS = group({ name: "Chess Club" });
const FOOTBALL_CLUB = group({ name: "Football" });
const FOOTBALL_TEAM = group({ kind: "team", name: "Football" });
const DRAMA = group({ name: "Drama Club", closedOn: "2026-11-30" });
const ALL = [CHESS, DRAMA, FOOTBALL_CLUB, FOOTBALL_TEAM, NILGIRI, UDAIGIRI];

describe("which house, club or team a person names to the Rahat bar", () => {
  it("knows the Chess Club by its name in any case, with \"the\" and \"club\" said or not, and as someone's (\"the Chess Club's\")", () => {
    for (const said of ["Chess Club", "the chess club", "chess", "CHESS CLUB", "Chess  Club", "ChessClub", "the Chess Club's"]) expect(groupNamed(ALL, said), said).toBe(CHESS);
  });

  it("knows a house by its colour, and nothing else by one", () => {
    expect(groupNamed(ALL, "the blue house")).toBe(UDAIGIRI);
    expect(groupNamed(ALL, "Green")).toBe(NILGIRI);
    expect(groupNamed([group({ name: "Painting", colour: "blue" })], "blue")).toEqual([]);
  });

  it("asks which Football is meant, the club or the team, and takes \"the football team\" as said", () => {
    expect(groupNamed(ALL, "Football")).toEqual([FOOTBALL_CLUB, FOOTBALL_TEAM]);
    expect(groupNamed(ALL, "the football team")).toBe(FOOTBALL_TEAM);
    expect(groupNamed(ALL, "Football club")).toBe(FOOTBALL_CLUB);
    expect(pickGroup(ALL, "Football")).toEqual({
      output: { whichOne: 'More than one is called "Football". Ask which they mean.', called: ["Football (club)", "Football (team)"] },
      line: "Which one?",
    });
  });

  it("never takes the Football team for the Football club: a closed club is the one meant, and with none it asks", () => {
    const closed = { ...FOOTBALL_CLUB, closedOn: "2026-11-30" };
    expect(groupNamed([FOOTBALL_TEAM, closed], "the Football club")).toBe(closed);
    expect(groupNamed([FOOTBALL_TEAM, closed], "Football")).toBe(FOOTBALL_TEAM);
    expect(pickGroup([CHESS, FOOTBALL_TEAM], "the Football club")).toEqual({
      output: { whichOne: 'No club is called "the Football club". Ask whether this is the one they mean.', called: ["Football (team)"] },
      line: "Which one?",
    });
    const both = [FOOTBALL_TEAM, group({ kind: "team", name: "Junior Football" })];
    expect(pickGroup(both, "the junior football club")).toMatchObject({ output: { called: ["Junior Football (team)"] } });
  });

  it("takes a name said whole before one whose name only holds it, and a running one before a closed one", () => {
    const juniors = group({ name: "Drama Club Juniors" });
    expect(groupNamed([juniors, DRAMA], "Drama Club")).toBe(DRAMA);
    expect(groupNamed([juniors, DRAMA], "Juniors")).toBe(juniors);
    const again = group({ name: "Drama Club" });
    expect(groupNamed([DRAMA, again], "Drama")).toBe(again);
    // A name may hold a kind's word itself.
    const builders = group({ name: "Team Builders" });
    expect(groupNamed([CHESS, builders], "the Team Builders")).toBe(builders);
  });

  it("names the ones that run, houses first, when it knows none by the name asked", () => {
    expect(pickGroup(ALL, "Astronomy")).toEqual({
      output: {
        notFound: 'No house, club or team is called "Astronomy".',
        there: ["Nilgiri (house)", "Udaigiri (house)", "Chess Club (club)", "Football (club)", "Football (team)"],
      },
      line: "None by that name",
    });
    // The kind alone names none of them.
    expect(pickGroup(ALL, "the club")).toMatchObject({ output: { notFound: 'No house, club or team is called "the club".' } });
    expect(withKind(FOOTBALL_TEAM)).toBe("Football (team)");
    expect(pickGroup(ALL, "Udaigiri")).toBe(UDAIGIRI);
  });
});
