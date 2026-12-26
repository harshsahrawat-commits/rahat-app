// @vitest-environment happy-dom
//
// The part "House, clubs and teams" of a child's page as the family sees it (docs/school-architecture.md, "Houses,
// clubs and teams"), drawn here with the answer of the school given. What the answer holds is tested in
// app/api/parent/children/[studentId]/groups/route.test.ts.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FamilyClubRound } from "@/lib/parent/club-choices";
import type { FamilyGroup } from "@/lib/parent/groups";

const { fetchGroups, fetchClubChoices } = vi.hoisted(() => ({ fetchGroups: vi.fn(), fetchClubChoices: vi.fn() }));
vi.mock("./parent-api", () => ({ fetchGroups, fetchClubChoices }));

import GroupsSection from "./GroupsSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLElement;
let root: Root;
beforeEach(() => {
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  // The school asks for no clubs, unless a test says otherwise.
  fetchClubChoices.mockResolvedValue({ ok: true, value: null });
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.clearAllMocks();
});

const UDAIGIRI: FamilyGroup = { id: "g1", kind: "house", name: "Udaigiri", colour: "green", note: null, post: "captain", inCharge: ["Sunita Rao"], points: 35 };
const CHESS: FamilyGroup = { id: "g2", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", post: "vice_captain", inCharge: ["Ravi Kumar", "Sunita Rao"], points: null };
const FOOTBALL: FamilyGroup = { id: "g3", kind: "team", name: "Football", colour: null, note: null, post: null, inCharge: [], points: null };

const draw = () => act(async () => root.render(createElement(GroupsSection, { studentId: "meera", childName: "Meera" })));
/** What each card says, line by line; a house's colour, drawn as a spot, is read before its name. */
const cards = () => [...page.querySelectorAll("article")].map((a) => [...a.querySelectorAll("p, h3")].map((line) => [...line.childNodes].map((n) => n.textContent).join(" ")));

describe("the house, clubs and teams on the family's page of their child", () => {
  it("Meera's father reads that she is captain of Udaigiri and vice-captain of the Chess Club, her house's 35 points this year, when the club meets and who is in charge; of her team, only its name", async () => {
    fetchGroups.mockResolvedValue({ ok: true, value: [UDAIGIRI, CHESS, FOOTBALL] });
    await draw();
    expect(fetchGroups.mock.calls).toEqual([["meera"]]);
    expect(page.querySelector("h2")!.textContent).toBe("House, clubs and teams");
    expect(cards()).toEqual([
      ["House", "Green Udaigiri", "Meera is captain.", "Points this year: 35", "In charge: Sunita Rao"],
      ["Club", "Chess Club", "Meera is vice-captain.", "Fridays, last period", "In charge: Ravi Kumar and Sunita Rao"],
      ["Team", "Football"],
    ]);
  });

  it("a house that stands at 5 below nothing says so with a minus sign; one nobody has given points says nothing of points", async () => {
    fetchGroups.mockResolvedValue({ ok: true, value: [{ ...UDAIGIRI, points: -5 }] });
    await draw();
    expect(cards()[0]).toContain("Points this year: −5");
    fetchGroups.mockResolvedValue({ ok: true, value: [{ ...UDAIGIRI, points: 0 }] });
    await act(async () => root.unmount());
    root = createRoot(page);
    await draw();
    expect(cards()).toEqual([["House", "Green Udaigiri", "Meera is captain.", "In charge: Sunita Rao"]]);
  });

  it("a family whose child is in none sees nothing of it, not even the heading", async () => {
    fetchGroups.mockResolvedValue({ ok: true, value: [] });
    await draw();
    expect(fetchGroups).toHaveBeenCalledWith("meera");
    expect(page.innerHTML).toBe("");
  });

  it("a read that failed is said under the heading, never shown as no house and no club", async () => {
    fetchGroups.mockResolvedValue({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    await draw();
    expect(page.textContent).toBe("House, clubs and teamsCouldn't load right now. Try again in a moment.");
  });

  it("a long link in the club's line, or a long name, breaks inside its card, so it never runs over the next one", async () => {
    const link = "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit";
    fetchGroups.mockResolvedValue({ ok: true, value: [{ ...CHESS, note: link }] });
    await draw();
    const line = (words: string) => [...page.querySelectorAll("p, h3")].find((l) => l.textContent === words)!;
    expect(line(link).className).toContain("[overflow-wrap:anywhere]");
    expect(line("Chess Club").className).toContain("[overflow-wrap:anywhere]");
  });
});

describe("the line over them while the school asks families to choose clubs", () => {
  const club = (id: string, name: string) => ({ id, name, note: null, about: "A", learns: "B", places: 20, inCharge: [], isNew: false });
  const ROUND: FamilyClubRound = { id: "r1", lastDay: "2027-01-10", clubs: [club("g2", "Chess Club"), club("g5", "Robotics Club"), club("g6", "Music Club")], answer: null, askAgain: false, placesBy: "draw", takeTurns: false };
  const answer = (clubs: (string | null)[]) => ({ clubs, at: "2026-12-26T10:00:00Z", by: "Ravi Test", relation: "father" });
  const asked = async (round: FamilyClubRound, groups: FamilyGroup[] = []) => {
    fetchGroups.mockResolvedValue({ ok: true, value: groups });
    fetchClubChoices.mockResolvedValue({ ok: true, value: round });
    await draw();
    const [link] = page.querySelectorAll("a");
    return { says: [...page.querySelectorAll("section > div p")].map((p) => p.textContent), link: [link?.textContent, link?.getAttribute("href")] };
  };

  it("a family that has not chosen yet reads until when, also when the child is in no house, club or team", async () => {
    expect(await asked(ROUND)).toEqual({ says: ["Families choose clubs until the end of 10 January 2027."], link: ["Choose clubs", "/parent/children/meera/clubs"] });
    expect(fetchClubChoices.mock.calls).toEqual([["meera"]]);
    expect(page.querySelector("h2")!.textContent).toBe("House, clubs and teams");
  });

  it("one that chose reads its choices in their order and can change them; one that chose none reads that", async () => {
    expect(await asked({ ...ROUND, answer: answer(["g5", "g2", "g6"]) }, [CHESS])).toEqual({
      says: ["Your family chose Robotics Club, Chess Club and Music Club.", "Families choose clubs until the end of 10 January 2027."],
      link: ["Change choices", "/parent/children/meera/clubs"],
    });
    expect(cards().map(([, name]) => name)).toEqual(["Chess Club"]);
    await act(async () => root.unmount());
    root = createRoot(page);
    expect((await asked({ ...ROUND, answer: answer([]) })).says[0]).toBe("Your family chose no club this time.");
  });

  it("one whose chosen club is no longer on offer is asked to choose again", async () => {
    expect(await asked({ ...ROUND, answer: answer(["g5", null, "g6"]), askAgain: true })).toEqual({
      says: ["A club you chose is no longer on offer. Choose again.", "Families choose clubs until the end of 10 January 2027."],
      link: ["Choose clubs", "/parent/children/meera/clubs"],
    });
  });

  it("a read of the choice that failed is said, and leaves the child's clubs on the page; two that failed alike are said once", async () => {
    const down = { ok: false, error: "Couldn't load right now. Try again in a moment." };
    fetchGroups.mockResolvedValue({ ok: true, value: [CHESS] });
    fetchClubChoices.mockResolvedValue(down);
    await draw();
    expect(page.querySelector("section > p")!.textContent).toBe(down.error);
    expect(cards()).toHaveLength(1);
    await act(async () => root.unmount());
    root = createRoot(page);
    fetchGroups.mockResolvedValue(down);
    await draw();
    expect(page.textContent).toBe(`House, clubs and teams${down.error}`);
  });
});
