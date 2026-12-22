// @vitest-environment happy-dom
// The deletes an editor carries out on the page itself, with no server action for the delete check to see: a key,
// or a row of a menu. Each opens the box first and changes nothing until it is confirmed (lib/delete-confirm-lint.ts).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyDeck } from "@/lib/slides/edit";
import { newSlide } from "@/lib/slides/layouts";
import { emptySheet } from "@/lib/sheets/model";
import { addChart, newChart } from "@/lib/sheets/chart";
import SheetGrid from "./sheet/SheetGrid";
import SlidesEditor from "./slides/SlidesEditor";
import { testLimit } from "@/lib/test-time";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const draw = (element: Parameters<Root["render"]>[0]) => act(() => root.render(element));
const press = (element: Element) => act(() => (element as HTMLElement).click());
const key = (element: Element, name: string) => act(() => void element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));
const box = () => page.querySelector("dialog");
const named = (words: string | RegExp) =>
  [...document.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find((b) => {
    const label = b.getAttribute("aria-label") ?? b.textContent ?? "";
    return typeof words === "string" ? label === words : words.test(label);
  })!;

describe("A delete made from the page itself", () => {
  it("asks before the Delete key takes a slide away", () => {
    const deck = emptyDeck();
    let n = 0;
    deck.slides.push(newSlide("title", () => `second-${(n += 1)}`));
    const changed = vi.fn();
    draw(createElement(SlidesEditor, { body: deck, editable: true, label: "Deck", font: "Lexend", onChange: changed }));
    const first = page.querySelector<HTMLElement>("button[aria-current]")!;
    key(first, "Delete");
    expect(box()?.open).toBe(true);
    expect(changed).not.toHaveBeenCalled();
    press([...box()!.querySelectorAll("button")].find((b) => b.textContent === "Delete")!);
    expect(changed).toHaveBeenCalled();
  }, testLimit(30_000));

  it("asks before the Delete key takes a slide's box away", () => {
    const changed = vi.fn();
    draw(createElement(SlidesEditor, { body: emptyDeck(), editable: true, label: "Deck", font: "Lexend", onChange: changed }));
    // A box is chosen by focusing it, as Tab does.
    const first = page.querySelector<HTMLElement>('[role="group"][tabindex="0"]')!;
    act(() => first.focus());
    key(first, "Delete");
    expect(box()?.open).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  }, testLimit(30_000));

  it("asks before the Delete key takes a sheet's chart away", () => {
    const sheet = emptySheet("t1");
    const withChart = addChart(sheet, "t1", newChart(sheet.tabs[0]!, { top: 0, left: 0, bottom: 2, right: 1 }, "chart1"));
    const changed = vi.fn();
    draw(createElement(SheetGrid, { body: withChart, editable: true, label: "Sheet", onChange: changed }));
    key(page.querySelector<HTMLElement>("[data-chart]")!, "Delete");
    expect(box()?.open).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  }, testLimit(30_000));

  it.each(["Delete row (1)", /^Delete column/])("asks before the sheet's menu runs %s", (entry) => {
    const changed = vi.fn();
    draw(createElement(SheetGrid, { body: emptySheet("t1"), editable: true, label: "Sheet", onChange: changed }));
    press(named("Rows & columns"));
    press(named(entry));
    expect(box()?.open).toBe(true);
    expect(changed).not.toHaveBeenCalled();
    press([...box()!.querySelectorAll("button")].find((b) => b.textContent === "Delete")!);
    expect(changed).toHaveBeenCalled();
  }, testLimit(30_000));
});
