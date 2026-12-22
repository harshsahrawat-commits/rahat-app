// @vitest-environment happy-dom
// MoveOn sends a person on once, in the browser, and never loads a page by
// itself (#1674): a load the person did not ask for is what wiped the test
// name a teacher had typed on Marks.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

import MoveOn from "./MoveOn";
import MoveOnNow, { MOVE_ON_SLOW_MS, MOVE_ON_WORDS } from "./MoveOnNow";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Sending a person on from a page with one place to go", () => {
  let page: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockClear();
    page = document.createElement("div");
    document.body.append(page);
  });
  afterEach(() => {
    vi.useRealTimers();
    page.remove();
  });

  it("moves Mr Tarun to his one group once, in place of this address, and shows One moment… meanwhile", () => {
    const root = createRoot(page);
    act(() => root.render(createElement(MoveOnNow, { href: "/dev-school/marks/groups/g1" })));
    act(() => root.render(createElement(MoveOnNow, { href: "/dev-school/marks/groups/g1" })));
    expect(replace.mock.calls).toEqual([["/dev-school/marks/groups/g1"]]);
    expect(page.querySelector('[role="status"]')?.textContent).toBe(MOVE_ON_WORDS.waiting);
    expect(page.querySelector("meta")).toBeNull();
    act(() => root.unmount());
  });

  it("offers a plain Open link when the move is slow, and loads nothing by itself", () => {
    const root = createRoot(page);
    const before = window.location.href;
    act(() => root.render(createElement(MoveOnNow, { href: "/dev-school/salaries/2026-11" })));
    expect(page.querySelector("a")).toBeNull();
    act(() => vi.advanceTimersByTime(MOVE_ON_SLOW_MS));
    const link = page.querySelector("a");
    expect(link?.textContent).toBe(MOVE_ON_WORDS.open);
    expect(link?.getAttribute("href")).toBe("/dev-school/salaries/2026-11");
    expect(window.location.href).toBe(before);
    expect(replace).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });

  it("keeps this address out of the history when Open is pressed, so Back does not send the person on again", () => {
    const go = vi.spyOn(window.location, "replace").mockImplementation(() => {});
    const root = createRoot(page);
    act(() => root.render(createElement(MoveOnNow, { href: "/dev-school/marks/groups/g1" })));
    act(() => vi.advanceTimersByTime(MOVE_ON_SLOW_MS));
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    act(() => void page.querySelector("a")!.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
    expect(go.mock.calls).toEqual([["/dev-school/marks/groups/g1"]]);
    act(() => root.unmount());
    go.mockRestore();
  });

  it("sends Mr Tarun again when he presses Marks a second time while One moment… shows", () => {
    // The second press drops the move under way, and the server answers /marks
    // afresh. Each answer must send him, not only the first.
    const root = createRoot(page);
    act(() => root.render(MoveOn({ href: "/dev-school/marks/groups/g1" })));
    act(() => root.render(MoveOn({ href: "/dev-school/marks/groups/g1" })));
    expect(replace.mock.calls).toEqual([["/dev-school/marks/groups/g1"], ["/dev-school/marks/groups/g1"]]);
    act(() => root.unmount());
  });
});
