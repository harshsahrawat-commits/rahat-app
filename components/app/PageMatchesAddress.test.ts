// @vitest-environment happy-dom
// The page on screen is the page of the address (#1657): Next.js 15.5 draws a page that was still loading over the
// one the person went back to, under the old address.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PageMatchesAddress from "./PageMatchesAddress";

// One router object for the whole run, as Next gives.
const at = vi.hoisted(() => {
  const refresh = vi.fn();
  return { pathname: "", segments: [] as string[], refresh, router: { refresh } };
});
vi.mock("next/navigation", () => ({
  usePathname: () => at.pathname,
  useSelectedLayoutSegments: () => at.segments,
  useRouter: () => at.router,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => {
  at.refresh.mockClear();
  root = createRoot(document.createElement("div"));
});
afterEach(() => act(() => root.unmount()));

const show = (pathname: string, segments: string[]) => {
  at.pathname = pathname;
  at.segments = segments;
  act(() => root.render(createElement(PageMatchesAddress)));
};

describe("the page on screen and the address", () => {
  it("leaves a page that belongs to its address alone, the school's home and an admin page among them", () => {
    show("/dev-school", []);
    show("/dev-school/calendar", ["calendar"]);
    show("/dev-school/admin/documents/report-cards/foundational", ["admin", "documents", "report-cards", "foundational"]);
    show("/dev-school/no/such/page", ["no/such/page"]);
    // A route group names no part of the address.
    show("/parent/children/s1", ["(family)", "children", "s1"]);
    show("/dev-school/students/Anu%20Test", ["students", "Anu Test"]);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("reads the address's own page again when Calendar is drawn under the Workspace's address", () => {
    show("/dev-school/workspace", ["workspace"]);
    show("/dev-school/workspace", ["calendar"]);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("does so for the school's home too, and asks only once for the same mix", () => {
    show("/dev-school", ["messages"]);
    show("/dev-school", ["messages"]);
    expect(at.refresh).toHaveBeenCalledTimes(1);
    // Put right, then drawn wrong again: asked again.
    show("/dev-school", []);
    show("/dev-school", ["messages"]);
    expect(at.refresh).toHaveBeenCalledTimes(2);
  });
});
