// Tests what a parent's Rahat says of their child's house, clubs and teams, and of the clubs the school asks them to choose.
import { describe, expect, it, vi } from "vitest";
import type { FamilyClubRound } from "@/lib/parent/club-choices";
import type { FamilyGroup } from "@/lib/parent/groups";
import type { ParentChild } from "../briefing";
import { CHILD_CLUBS_TOOL, parentClubTools, type ParentClubReads } from "./parent-clubs";
import type { ParentToolContext } from "./parents";

vi.mock("server-only", () => ({}));

const AARAV: ParentChild = { id: "s-aarav", name: "Aarav Test", section: "4-A" };
const DIYA: ParentChild = { id: "s-diya", name: "Diya Test", section: "8-A" };
const HOUSE: FamilyGroup = { id: "g-udaigiri", kind: "house", name: "Udaigiri", colour: "blue", note: null, post: null, inCharge: ["Tarun Rao"], points: 35 };
const CHESS: FamilyGroup = { id: "g-chess", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", post: "captain", inCharge: ["Sunita Teacher"], points: null };
const club = (id: string, name: string, over: Partial<FamilyClubRound["clubs"][number]> = {}) => ({ id, name, note: null, about: `About ${name}.`, learns: `Learns ${name}.`, places: null, inCharge: [], isNew: false, ...over });
const ROUND: FamilyClubRound = {
  id: "round",
  lastDay: "2026-12-31",
  clubs: [club("g-chess", "Chess Club", { note: "Fridays, last period", places: 20, inCharge: ["Sunita Teacher"] }), club("g-music", "Music Club"), club("g-robotics", "Robotics Club", { isNew: true })],
  answer: null,
  askAgain: false,
  placesBy: "draw",
  takeTurns: false,
};
const reads = (groups: FamilyGroup[] = [HOUSE, CHESS], round: FamilyClubRound | null = null): ParentClubReads => ({ groups: vi.fn(async () => groups), round: vi.fn(async () => round) });
const ask = (r: ParentClubReads, child: string | null = null, children: ParentChild[] = [AARAV]) => {
  const ctx = { db: {}, schoolId: "school", today: "2026-12-22", children: async () => children } as unknown as ParentToolContext;
  const tool = parentClubTools(ctx, r).find((t) => t.name === CHILD_CLUBS_TOOL)!;
  return tool.run(tool.input.parse({ child }), undefined);
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const out = (o: { output: unknown }) => o.output as any;

describe("a child's house, clubs and teams, asked by their parent", () => {
  it("says Aarav's house with its own points, and his club with when it meets, who is in charge and that he is captain", async () => {
    const answer = await ask(reads());
    expect(out(answer)).toEqual({
      child: "Aarav Test",
      house: { name: "Udaigiri", inCharge: ["Tarun Rao"], pointsThisYear: 35 },
      clubs: [{ name: "Chess Club", about: "Fridays, last period", inCharge: ["Sunita Teacher"], post: "captain" }],
      teams: "None",
      otherHouses: "The school does not show families another house's points.",
      onTheirPage: "Aarav's page, under House, clubs and teams",
    });
    expect(answer.line).toBe("Aarav Test's house, clubs and teams");
    expect(answer.links).toEqual([{ href: "/parent/children/s-aarav#groups", title: "Aarav's clubs" }]);
  });

  it("says a child in none is in none, with no word of points", async () => {
    const answer = await ask(reads([]));
    expect(out(answer)).toEqual({ child: "Aarav Test", house: "None", clubs: "None", teams: "None" });
    expect(answer.links).toBeUndefined();
  });

  it("while the school asks, says until when, what each club is and teaches, which is new and that nothing is chosen yet, with the button to choose", async () => {
    const answer = await ask(reads([], ROUND));
    expect(out(answer).clubChoices).toEqual({
      chooseUntil: "the end of 31 December 2026",
      choicesToGive: 3,
      clubs: [
        { name: "Chess Club", about: "Fridays, last period", whatItIs: "About Chess Club.", whatChildrenLearn: "Learns Chess Club.", places: 20, inCharge: ["Sunita Teacher"] },
        { name: "Music Club", whatItIs: "About Music Club.", whatChildrenLearn: "Learns Music Club." },
        { name: "Robotics Club", whatItIs: "About Robotics Club.", whatChildrenLearn: "Learns Robotics Club.", new: true },
      ],
      whenAClubFills: "If a club fills up, the children who chose are put in one random order, and each in turn gets the highest choice that still has a place.",
      yourChoices: "Not chosen yet",
      how: "Only the parent chooses, on the page the button opens; Rahat can't choose for them.",
    });
    expect(answer.links).toEqual([{ href: "/parent/children/s-aarav/clubs", title: "Choose clubs", first: true }]);
  });

  it("gives the family's own choices in order, a closed one named as closed", async () => {
    const chosen = { ...ROUND, answer: { clubs: ["g-robotics", null, "g-chess"], at: "2026-12-20T10:00:00Z", by: "Pooja Test", relation: "mother" }, askAgain: true };
    expect(out(await ask(reads([], chosen))).clubChoices.yourChoices).toEqual(["First: Robotics Club", "Second: a club that has closed since", "Third: Chess Club"]);
    expect(out(await ask(reads([], chosen))).clubChoices.chooseAgain).toBe("A club this family chose has closed, so the parent needs to choose again.");
    const none = { ...ROUND, answer: { clubs: [], at: "2026-12-20T10:00:00Z", by: "Pooja Test", relation: "mother" } };
    expect(out(await ask(reads([], none))).clubChoices.yourChoices).toBe("No club this time");
  });

  it("tells the parent to choose again when a chosen club closed, though the last choice leaves no gap, and when all of them closed", async () => {
    const lastClosed = { ...ROUND, answer: { clubs: ["g-robotics", "g-chess"], at: "2026-12-20T10:00:00Z", by: "Pooja Test", relation: "mother" }, askAgain: true };
    expect(out(await ask(reads([], lastClosed))).clubChoices).toMatchObject({
      chooseAgain: "A club this family chose has closed, so the parent needs to choose again.",
      yourChoices: ["First: Robotics Club", "Second: Chess Club"],
    });
    const allClosed = { ...lastClosed, answer: { ...lastClosed.answer, clubs: [] } };
    expect(out(await ask(reads([], allClosed))).clubChoices).toMatchObject({ chooseAgain: "A club this family chose has closed, so the parent needs to choose again.", yourChoices: "None of the clubs they chose runs now" });
    // An answer that stands asks for nothing.
    expect(out(await ask(reads([], { ...lastClosed, askAgain: false }))).clubChoices).not.toHaveProperty("chooseAgain");
  });

  it("asks which child when the parent has two here", async () => {
    const r = reads();
    expect(out(await ask(r, null, [AARAV, DIYA]))).toMatchObject({ children: ["Aarav Test (4-A)", "Diya Test (8-A)"] });
    expect(r.groups).not.toHaveBeenCalled();
    await ask(r, "Diya", [AARAV, DIYA]);
    expect(r.groups).toHaveBeenCalledWith(expect.anything(), "s-diya");
  });
});
