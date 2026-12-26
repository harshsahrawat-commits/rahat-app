// @vitest-environment happy-dom
// Asking the families on Club choices, on the form itself: what it starts from and what it sends (check 7
// of the plan, "the next year Rahat starts from what the school used last", and check 8, taking turns), and
// where the keyboard is after "Change day" is cancelled (review of #1954), and what the panel offers before
// the last day is over, after it and after the draw (review of #1955). The database's rules are in
// supabase/rls.integration.test.ts.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { clubsCopy } from "../copy";
import type { ChoicesPage, RoundView } from "./read";

const { askClubChoices } = vi.hoisted(() => ({ askClubChoices: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/setup-club-choices", () => ({ askClubChoices, moveClubRound: vi.fn(), stopClubRound: vi.fn() }));

import RoundPanel from "./RoundPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copy = clubsCopy().choices;
const club = (name: string) => ({ id: name.toLowerCase(), name, note: null, about: `What ${name} is`, learns: `What ${name} teaches`, places: null, everyClass: true, classes: [] });
const ROUND: RoundView = {
  id: "r1",
  lastDay: "2027-01-05",
  over: false,
  placesBy: "draw",
  drawnOn: null,
  takeTurns: false,
  asked: 1,
  answered: 1,
  notOnRahat: 0,
  clubs: [{ id: "robotics", name: "Robotics", places: null, closed: false, choices: [1, 0, 0], now: 0 }],
  notAnswered: [],
};
let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  askClubChoices.mockReset().mockResolvedValue({ ok: true, id: "r1" });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const show = (more: { way?: ChoicesPage["way"]; round?: RoundView } = {}) =>
  act(() =>
    root.render(
      createElement(RoundPanel, {
        school: "dev-school",
        terms: DEFAULT_TERMS,
        clubs: [club("Dance"), club("Music"), club("Robotics")],
        round: null,
        placedOn: null,
        way: { placesBy: "draw", takeTurns: false },
        today: "2026-12-22",
        ...more,
      }),
    ),
  );
/** The box or dot whose label starts with these words. */
const tick = (words: string) => [...page.querySelectorAll("label")].find((l) => l.textContent!.startsWith(words))?.querySelector("input") as HTMLInputElement | undefined;
const press = (words: string) => act(() => tick(words)!.click());
const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words)!;
const chosenWay = () => page.querySelector<HTMLInputElement>("input[type=radio]:checked")?.value;
/** The last day is typed and "Ask families" pressed; what went to Rahat. */
async function ask(lastDay = "2027-01-05") {
  const box = page.querySelector<HTMLInputElement>("input[type=date]")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, lastDay);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    page.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
    await new Promise((done) => setTimeout(done, 20));
  });
  return askClubChoices.mock.calls.map((c) => c[1]);
}

describe("asking the families to choose clubs", () => {
  it("in its first year the school starts from a fair draw without turns, with every ready club ticked", async () => {
    show();
    expect([chosenWay(), tick(copy.ask.turns)!.checked]).toEqual(["draw", false]);
    expect(await ask()).toEqual([{ clubs: ["dance", "music", "robotics"], lastDay: "2027-01-05", placesBy: "draw", takeTurns: false }]);
  });

  it("the school gave places by a draw that takes turns last year: the form opens with both, and sends both when Anita changes nothing", async () => {
    show({ way: { placesBy: "draw", takeTurns: true } });
    expect([chosenWay(), tick(copy.ask.turns)!.checked]).toEqual(["draw", true]);
    expect(await ask()).toMatchObject([{ placesBy: "draw", takeTurns: true }]);
  });

  it("the school gave places to those who chose first last year: the form opens with that, and sends it", async () => {
    show({ way: { placesBy: "first_come", takeTurns: false } });
    expect(chosenWay()).toBe("first_come");
    expect(tick(copy.ask.turns)).toBeUndefined();
    expect(await ask()).toMatchObject([{ placesBy: "first_come" }]);
  });

  it("Anita takes the tick off Dance and ticks Take turns: families are asked about Music and Robotics alone, and the draw takes turns", async () => {
    show();
    press("Dance");
    press(copy.ask.turns);
    expect(await ask()).toEqual([{ clubs: ["music", "robotics"], lastDay: "2027-01-05", placesBy: "draw", takeTurns: true }]);
  });

  it("Cancel, and Escape, in Change day bring the keyboard back to the panel's heading, never to the top of the page", () => {
    for (const how of ["Cancel", "Escape"]) {
      show({ round: ROUND });
      act(() => button(copy.round.change).click());
      const box = page.querySelector<HTMLInputElement>("input[type=date]")!;
      expect(document.activeElement, how).toBe(box);
      act(() => {
        if (how === "Cancel") button("Cancel").click();
        else box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(page.querySelector("input[type=date]"), how).toBeNull();
      expect(document.activeElement?.textContent, how).toBe(copy.round.going);
    }
  });

  it("Change day goes away once the draw is made, because no family can choose after it; Give places comes only once the last day is over", () => {
    const offers = (round: RoundView) => {
      show({ round });
      return [button(copy.round.change) !== undefined, page.querySelector("a[href$='/choices/places']")?.textContent ?? null];
    };
    expect(offers(ROUND)).toEqual([true, null]);
    expect(offers({ ...ROUND, over: true })).toEqual([true, copy.round.give]);
    expect(offers({ ...ROUND, over: true, drawnOn: "2027-01-06" })).toEqual([false, copy.round.give]);
  });
});
