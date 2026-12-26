// @vitest-environment happy-dom
// Keeping the part a parent opened in view while their page loads (ScrollToHash with `settle`), for a part that is
// not on the page yet: journey 4 walks a part that is there from the start.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScrollToHash from "./ScrollToHash";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("a parent's page opened at a part that arrives late", () => {
  let root: Root;
  let grew = () => {};
  let scrollY = 0;
  let sections: HTMLElement;
  const brought = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          grew = callback;
        }
        observe() {}
        disconnect() {
          grew = () => {};
        }
      },
    );
    scrollY = 0;
    brought.mockClear();
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
    window.location.hash = "#leave";
    const place = document.createElement("div");
    sections = document.createElement("div");
    document.body.replaceChildren(place, sections);
    root = createRoot(place);
    act(() => root.render(createElement(ScrollToHash, { settle: true })));
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  /** The Leave section's read answers: it takes its place on the page and the page grows. */
  const arrives = () => {
    const part = document.createElement("section");
    part.id = "leave";
    part.scrollIntoView = brought;
    document.body.append(part);
    grew();
  };

  it("brings a parent who waited to the part when it arrives", () => {
    arrives();
    expect(brought).toHaveBeenCalledTimes(1);
  });

  /** The Leave section is put in among the sections, which stand beside a longer column, so the page grows no taller. */
  const arrivesBeside = async () => {
    const part = document.createElement("section");
    part.id = "leave";
    part.scrollIntoView = brought;
    sections.append(part);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  it("brings a parent on a laptop to the part when it arrives last, though the page grows no taller", async () => {
    await arrivesBeside();
    expect(brought).toHaveBeenCalledTimes(1);
  });

  it("leaves a mother who has begun to type a reason for leave where she is when the part arrives", async () => {
    window.dispatchEvent(new Event("keydown"));
    await arrivesBeside();
    expect(brought).not.toHaveBeenCalled();
  });

  it("leaves a parent who moved the page by the scrollbar or a screen reader where they are when it arrives", () => {
    scrollY = 300;
    window.dispatchEvent(new Event("scroll"));
    arrives();
    expect(brought).not.toHaveBeenCalled();
  });
});

describe("a parent's page where a section is put in above the part later (#1685)", () => {
  let root: Root;
  let observed = new Set<Element>();
  let grew = () => {};
  const brought = vi.fn();
  const column = document.createElement("div");

  beforeEach(() => {
    observed = new Set();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          grew = callback;
        }
        observe(el: Element) {
          observed.add(el);
        }
        disconnect() {
          observed.clear();
          grew = () => {};
        }
      },
    );
    brought.mockClear();
    window.location.hash = "#results";
    const results = document.createElement("section");
    results.id = "results";
    results.scrollIntoView = brought;
    column.replaceChildren(results);
    const place = document.createElement("div");
    document.body.replaceChildren(column, place);
    root = createRoot(place);
    act(() => root.render(createElement(ScrollToHash, { settle: true })));
    brought.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  it("watches Early collection when it is put in above the results, so the parent is brought to them again", async () => {
    const early = document.createElement("section");
    column.prepend(early);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // A browser calls a ResizeObserver once when it starts watching an element with a size.
    if (observed.has(early)) grew();
    expect(brought).toHaveBeenCalledTimes(1);
  });
});
