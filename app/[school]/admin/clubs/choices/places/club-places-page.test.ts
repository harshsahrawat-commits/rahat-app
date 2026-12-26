// @vitest-environment happy-dom
// The page Club places as the admin uses it (review of #1955): what it opens with, what "Draw now" and
// "Give places" ask and send, what "Undo" takes back, and where the keyboard is after each. Which club each
// child is proposed is in read.test.ts, and what a save does in supabase/rls.integration.test.ts.

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoundChild } from "@/lib/school/club-round";
import type { PlacesPage } from "./read";

const { drawClubRound, placeClubChildren, readPlacesPage } = vi.hoisted(() => ({ drawClubRound: vi.fn(), placeClubChildren: vi.fn(), readPlacesPage: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/setup-club-choices", () => ({ drawClubRound, placeClubChildren }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
vi.mock("../../../guard", () => ({ isAdminOf: vi.fn(async () => true), requireAdminSchool: vi.fn(async (slug: string) => ({ id: "school-1", slug })) }));
vi.mock("../../../school-words", async () => {
  const { DEFAULT_TERMS } = await import("@/lib/terms");
  return { schoolWords: vi.fn(async () => ({ terms: DEFAULT_TERMS })) };
});
vi.mock("./read", () => ({ readPlacesPage }));

import { clubsCopy } from "../../copy";
import ClubPlacesPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copy = clubsCopy().choices.giving;
const child = (id: string, name: string, clubs: string[] | null, turn: number | null = null): RoundChild => ({
  id, name, admissionNo: null, section: "8-A", onRahat: true, offered: ["music", "robotics"], clubs, answered: clubs !== null, nowIn: [], turn,
});
// Robotics has two places. Aarav and Meera get them; Rohan, third, wanted nothing else. Kabir's family never answered.
const READY: PlacesPage = {
  state: "ready",
  round: "r1",
  lastDay: "2027-01-05",
  placesBy: "draw",
  takeTurns: false,
  clubs: [
    { id: "music", name: "Music", places: null, closed: false, others: 0 },
    { id: "robotics", name: "Robotics", places: 2, closed: false, others: 0 },
  ],
  children: [child("aarav", "Aarav Gupta", ["robotics", "music"], 1), child("meera", "Meera Iyer", ["robotics"], 2), child("rohan", "Rohan Das", ["robotics"], 3), child("kabir", "Kabir Khan", null)],
  proposed: { aarav: "robotics", meera: "robotics", rohan: null },
};
let root: Root;
let page: HTMLDivElement;
const goTo = vi.fn<(url: string | URL) => void>();

beforeEach(() => {
  drawClubRound.mockReset().mockResolvedValue({ ok: true });
  placeClubChildren.mockReset().mockResolvedValue({ ok: true });
  readPlacesPage.mockReset().mockResolvedValue(READY);
  window.localStorage.clear();
  goTo.mockReset();
  vi.spyOn(window.location, "assign").mockImplementation(goTo);
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

/** Anita opens the page, afresh each time. */
async function open() {
  act(() => root.unmount());
  root = createRoot(page);
  const drawn = (await ClubPlacesPage({ params: Promise.resolve({ school: "dev-school" }) })) as ReactElement;
  act(() => root.render(drawn));
}
const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words);
const press = async (words: string) => {
  await act(async () => {
    button(words)!.click();
    await new Promise((done) => setTimeout(done, 20));
  });
};
const escape = () => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
/** A list at the side, by the name it starts with. */
const list = (name: string) => [...page.querySelectorAll("ul button")].find((b) => b.textContent!.startsWith(name)) as HTMLButtonElement;
const show = (name: string) => act(() => list(name).click());
const box = (name: string) => page.querySelector<HTMLSelectElement>(`select[aria-label="${copy.placeOf(name)}"]`)!;
const choose = (name: string, value: string) =>
  act(() => {
    const select = box(name);
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
/** Aarav goes to Music and Meera is left without a place, by hand. */
function changeTwo() {
  show("Robotics");
  choose("Aarav Gupta", "music");
  choose("Meera Iyer", "none");
}

describe("giving the clubs their places, on the page", () => {
  it("Anita moves Aarav to Music and leaves Meera without a place: Give places asks first, and Give now sends exactly her list, for the last day it was made from", async () => {
    await open();
    changeTwo();
    await press(copy.give);
    expect(page.textContent).toContain(copy.question(1, 2));
    expect(placeClubChildren).not.toHaveBeenCalled();
    await press(copy.confirm);
    expect(placeClubChildren.mock.calls).toEqual([
      ["dev-school", "r1", "2027-01-05", [{ student: "aarav", club: "music" }, { student: "meera", club: null }, { student: "rohan", club: null }]],
    ]);
    expect(goTo).toHaveBeenCalledWith("/dev-school/admin/clubs/choices");
    // Given, they wait in the browser no more.
    expect(window.localStorage.length).toBe(0);
  });

  it("she leaves the page and comes back: both changes are still there", async () => {
    await open();
    changeTwo();
    await open();
    expect(page.textContent).toContain(copy.changed(2));
    show("Music");
    expect(box("Aarav Gupta").value).toBe("music");
    show(copy.noPlace);
    expect(box("Meera Iyer").value).toBe("none");
  });

  it("Undo says how many children's clubs go back before anything does: Cancel keeps them, and only a second Undo takes them back, here and in the browser", async () => {
    await open();
    changeTwo();
    await press(copy.undo);
    expect(page.textContent).toContain(copy.undoQuestion(2));
    expect(box("Aarav Gupta").value).toBe("music");
    await press("Cancel");
    expect(document.activeElement).toBe(button(copy.undo));
    expect(box("Aarav Gupta").value).toBe("music");
    expect(page.textContent).toContain(copy.changed(2));
    await press(copy.undo);
    await press(copy.undo);
    expect(box("Aarav Gupta").value).toBe("robotics");
    expect(page.textContent).not.toContain(copy.changed(2));
    expect(document.activeElement).toBe(button(copy.give));
    await open();
    expect(page.textContent).not.toContain(copy.changed(2));
    expect(placeClubChildren).not.toHaveBeenCalled();
  });

  it("Cancel, and Escape, on Give places bring the keyboard back to that button; a child changed while it asks keeps the keyboard in his box", async () => {
    await open();
    await press(copy.give);
    await press("Cancel");
    expect(document.activeElement).toBe(button(copy.give));
    await press(copy.give);
    escape();
    expect(document.activeElement).toBe(button(copy.give));
    show("Robotics");
    await press(copy.give);
    act(() => box("Aarav Gupta").focus());
    choose("Aarav Gupta", "music");
    expect(button(copy.confirm)).toBeUndefined();
    expect(document.activeElement).toBe(box("Aarav Gupta"));
    // Changed back, then changed again: the Undo that comes doesn't take the keyboard either.
    choose("Aarav Gupta", "robotics");
    choose("Aarav Gupta", "music");
    expect(document.activeElement).toBe(box("Aarav Gupta"));
  });

  it("Robotics with both its places given reads (full) in Rohan's box, and is not in red; with one place left it is not full; with a third child by hand it is in red", async () => {
    await open();
    const robotics = () => {
      const state = list("Robotics").lastElementChild!;
      return [state.textContent, state.className.includes("text-primary-hover")];
    };
    const inRohansBox = () => [...box("Rohan Das").options].map((o) => o.textContent);
    // It opens with Rohan, who has no place.
    expect(robotics()).toEqual(["2 of 2 places", false]);
    expect(inRohansBox()).toEqual(["Music", "Robotics (full)", "No place"]);
    choose("Rohan Das", "robotics");
    expect(robotics()).toEqual(["3 of 2 places", true]);
    choose("Rohan Das", "none");
    changeTwo();
    show(copy.noPlace);
    expect(robotics()).toEqual(["0 of 2 places", false]);
    choose("Meera Iyer", "robotics");
    expect(robotics()).toEqual(["1 of 2 places", false]);
    expect(inRohansBox()).toEqual(["Music", "Robotics", "No place"]);
  });

  it("over the children without a place it says nothing that is untrue of one: Meera is there by hand, and Music has room", async () => {
    await open();
    expect(page.querySelector("h2")!.textContent).toBe(copy.noPlace);
    expect(page.textContent).toContain("These children have no place. Choose a club that has room, or leave them in none.");
  });
});

describe("making the draw, on the page", () => {
  it("Draw now asks first, because the draw is made only once: Cancel and Escape bring the keyboard back to it, and the second press draws", async () => {
    readPlacesPage.mockResolvedValue({ state: "undrawn", round: "r1", takeTurns: false, asked: 4, answered: 3 } satisfies PlacesPage);
    await open();
    await press(copy.draw.button);
    expect(page.textContent).toContain(copy.draw.question);
    await press("Cancel");
    expect(document.activeElement).toBe(button(copy.draw.button));
    await press(copy.draw.button);
    escape();
    expect(document.activeElement).toBe(button(copy.draw.button));
    expect(drawClubRound).not.toHaveBeenCalled();
    await press(copy.draw.button);
    await press(copy.draw.button);
    expect(drawClubRound.mock.calls).toEqual([["dev-school", "r1"]]);
    expect(document.activeElement).toBe(page.querySelector("h1"));
  });
});
