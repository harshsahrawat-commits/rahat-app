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
    document.body.replaceChildren(place);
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

  it("leaves a parent who moved the page by the scrollbar or a screen reader where they are when it arrives", () => {
    scrollY = 300;
    window.dispatchEvent(new Event("scroll"));
    arrives();
    expect(brought).not.toHaveBeenCalled();
  });
});
