// @vitest-environment happy-dom
//
// A child's clubs page as the family uses it while the school asks (docs/school-architecture.md, "Families choose
// the clubs"), drawn here with the school's answers given: what it says of the child's turn, and what a save sends
// and shows. What the endpoint takes and refuses is tested in club-choices-api.test.ts.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FamilyClubRound } from "@/lib/parent/club-choices";

const { fetchClubChoices, saveClubChoices } = vi.hoisted(() => ({ fetchClubChoices: vi.fn(), saveClubChoices: vi.fn() }));
vi.mock("./parent-api", () => ({ fetchChild: async () => ({ ok: true, value: { fullName: "Aarav Test" } }), fetchClubChoices, saveClubChoices }));
vi.mock("./ParentLists", () => ({ useParentLists: () => ({ reread: vi.fn() }) }));

import ClubChoices from "./ClubChoices";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLElement;
let root: Root;
beforeEach(() => {
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  saveClubChoices.mockResolvedValue({ ok: true, value: null });
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.resetAllMocks();
});

const club = (id: string, name: string) => ({ id, name, note: null, about: "A", learns: "B", places: 20, inCharge: [], isNew: false });
const ROUND: FamilyClubRound = { id: "r1", lastDay: "2027-01-10", clubs: [club("c", "Chess Club"), club("m", "Music"), club("r", "Robotics")], answer: null, askAgain: false, placesBy: "first_come", takeTurns: false };
const answer = (clubs: (string | null)[]) => ({ clubs, at: "2026-12-26T10:00:00Z", by: "Pooja Test", relation: "Mother" });
const draw = async (round: FamilyClubRound) => {
  fetchClubChoices.mockResolvedValueOnce({ ok: true, value: round });
  await act(async () => root.render(createElement(ClubChoices, { studentId: "aarav" })));
};
const press = (name: string) => act(async () => [...page.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!.click());
const LOSES = "If you change your choices, your child goes behind those who chose before.";
const KEEPS = "Your child keeps the same turn when you choose again now.";
const AGAIN = "A club you chose is no longer on offer. Choose again.";

describe("the turn of a child where the families who choose first go first", () => {
  it("Pooja, who has not chosen or changes her mind of her own accord, reads that a change puts Aarav behind the others", async () => {
    await draw(ROUND);
    expect(page.textContent).toContain(`children whose families chose first go first. ${LOSES}`);
    await act(async () => root.unmount());
    root = createRoot(page);
    await draw({ ...ROUND, answer: answer(["r", "m", "c"]) });
    expect(page.textContent).toContain(LOSES);
    expect(page.textContent).not.toContain(KEEPS);
  });

  it("asked again because a club she chose is no longer on offer, she reads that Aarav keeps his turn, and once she has chosen, that a further change loses it", async () => {
    await draw({ ...ROUND, answer: answer([null, "m", "c"]), askAgain: true });
    expect(page.textContent).toContain(AGAIN);
    expect(page.textContent).toContain(`children whose families chose first go first. ${KEEPS}`);
    expect(page.textContent).not.toContain(LOSES);
    fetchClubChoices.mockResolvedValueOnce({ ok: true, value: { ...ROUND, answer: answer(["r", "m", "c"]) } });
    await press("First choice: Robotics");
    await press("Save");
    expect(saveClubChoices.mock.calls).toEqual([["aarav", { round: "r1", clubs: ["r", "m", "c"] }]]);
    // Who chose is what the school's record says after the save.
    expect(page.querySelector("aside [role=status]")!.textContent).toBe("Saved. You can change it until the end of 10 January 2027.Chosen by Pooja Test (Mother) on 26 December 2026.");
    expect(page.textContent).toContain(LOSES);
    expect(page.textContent).not.toContain(KEEPS);
  });

  it("a draw says nothing of a turn kept or lost", async () => {
    await draw({ ...ROUND, placesBy: "draw", answer: answer([null, "m", "c"]), askAgain: true });
    expect(page.textContent).toContain("one random order");
    expect(page.textContent).not.toContain(KEEPS);
    expect(page.textContent).not.toContain(LOSES);
  });
});

describe("saving the choices", () => {
  it("two choices of three are not sent, and the page says what is missing", async () => {
    await draw(ROUND);
    await press("First choice: Robotics");
    await press("Second choice: Music");
    await press("Save");
    expect(saveClubChoices).not.toHaveBeenCalled();
    expect(page.querySelector("aside [role=status]")!.textContent).toBe("Give all three choices, or tick No club.");
  });

  it("saved while the page can't read the choices back: it says Saved, and no longer asks to choose again", async () => {
    await draw({ ...ROUND, answer: answer([null, "m", "c"]), askAgain: true });
    fetchClubChoices.mockResolvedValueOnce({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    await press("First choice: Robotics");
    await press("Save");
    expect(page.querySelector("aside [role=status]")!.textContent).toBe("Saved. You can change it until the end of 10 January 2027.");
    expect(page.textContent).not.toContain(AGAIN);
    expect(page.textContent).toContain("Robotics");
  });
});
