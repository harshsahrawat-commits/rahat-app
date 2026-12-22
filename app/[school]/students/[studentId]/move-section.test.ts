// @vitest-environment happy-dom
//
// "Move to another Section", drawn and pressed as the page draws it: nobody
// confirms or plans a move before the list of groups it changes is there, and
// a first day the school can't take is said on the page.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SectionMove } from "@/lib/school/section-move";
import { DEFAULT_TERMS } from "@/lib/terms";
import { moveCopy } from "./copy";

const { moveToSection, previewMove } = vi.hoisted(() => ({ moveToSection: vi.fn(), previewMove: vi.fn() }));
vi.mock("@/app/actions/section-move", () => ({ moveToSection, previewMove }));

import MoveSection from "./MoveSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const w = moveCopy(DEFAULT_TERMS);
const move: SectionMove = {
  placeId: "place", fromLabel: "4-A",
  targets: [{ id: "4-b", label: "4-B", children: 31, capacity: 40, nextRoll: "32" }],
  preselected: "4-b", suggested: null,
  earliest: "2026-12-22", latest: "2027-02-20", firstDay: "2026-12-23",
};
const list = { ok: true, preview: { ends: ["Maths, 4-A"], begins: [], withoutGroup: [] } };

let root: Root;
let page: HTMLElement;
let answer: (a: unknown) => void;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  previewMove.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => root.render(createElement(MoveSection, { school: "dev", studentId: "diya", first: "Diya", move, today: "2026-12-22", terms: DEFAULT_TERMS })));
  await press(button(w.move));
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.useRealTimers();
});

const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words)!;
const press = (b: Element) => act(async () => (b as HTMLElement).click());
const wait = () => act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
const reply = (a: unknown) => act(async () => answer(a));
/** The form is sent without its button, as a key press in a box would. */
const submit = () => act(async () => void page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
async function chooseDay(day: string) {
  const box = page.querySelector<HTMLInputElement>('input[type="date"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, day);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a move is not confirmed or planned before its groups are shown", () => {
  it("Plan move is off while the check is awaited, and sending the form does nothing", async () => {
    await wait();
    expect(button(w.plan).disabled).toBe(true);
    await submit();
    expect(moveToSection).not.toHaveBeenCalled();
  });

  it("after a failed check Plan move stays off and Try again is offered", async () => {
    await wait();
    await reply({ ok: false, error: w.errors.tryAgain });
    expect(page.textContent).toContain(w.checkFailed);
    expect(button(w.checkAgain)).toBeDefined();
    expect(button(w.plan).disabled).toBe(true);
    await submit();
    expect(moveToSection).not.toHaveBeenCalled();
  });

  it("once the list is there Plan move is on", async () => {
    await wait();
    await reply(list);
    expect(page.textContent).toContain("Maths, 4-A");
    expect(button(w.plan).disabled).toBe(false);
  });

  it.each([
    ["75 days ahead", "2027-03-07", w.errors.ahead],
    ["yesterday", "2026-12-21", w.errors.past],
  ])("a first day %s says why, and no longer promises a move on that day", async (_, day, why) => {
    await chooseDay(day);
    await wait();
    expect(previewMove).toHaveBeenLastCalledWith("dev", { studentId: "diya", toSectionId: "4-b", firstDay: day });
    await reply({ ok: false, error: why });
    expect(page.textContent).toContain(why);
    expect(page.textContent).not.toContain("Diya stays in 4-A");
    expect([...page.querySelectorAll('button[type="submit"]')].every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });
});
