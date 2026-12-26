// @vitest-environment happy-dom
//
// The part "House, clubs and teams" of a child's page as the family sees it (docs/school-architecture.md, "Houses,
// clubs and teams"), drawn here with the answer of the school given. What the answer holds is tested in
// app/api/parent/children/[studentId]/groups/route.test.ts.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FamilyGroup } from "@/lib/parent/groups";

const { fetchGroups } = vi.hoisted(() => ({ fetchGroups: vi.fn() }));
vi.mock("./parent-api", () => ({ fetchGroups }));

import GroupsSection from "./GroupsSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLElement;
let root: Root;
beforeEach(() => {
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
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
