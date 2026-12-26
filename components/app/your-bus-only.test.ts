// @vitest-environment happy-dom
//
// A driver's or a marshal's one page (YourBusOnly): any other address of the
// school shows nothing of it and brings them to Your bus (#1886's review).

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { replace, address } = vi.hoisted(() => ({ replace: vi.fn(), address: { now: "" } }));
const router = vi.hoisted(() => ({ replace: (() => {}) as (to: string) => void }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => address.now }));

import YourBusOnly from "./YourBusOnly";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLElement;
beforeEach(() => {
  vi.clearAllMocks();
  router.replace = replace;
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

/** Drawn as the [school] layout does, around the page asked for. */
const layout = () => createElement(YourBusOnly as (p: { school: string }) => ReactNode, { school: "dev-school" }, "what the page holds");

const open = (path: string) => {
  address.now = path;
  return act(async () => root.render(layout()));
};

it("Ramesh (driver of Bus 4) who opens Students is brought to Your bus and sees nothing of Students meanwhile; on Your bus he stays", async () => {
  for (const elsewhere of ["/dev-school/students", "/dev-school", "/dev-school/your-bus/anything"]) {
    replace.mockClear();
    await open("/dev-school/your-bus");
    expect(page.textContent).toBe("what the page holds");
    expect(replace).not.toHaveBeenCalled();
    await open(elsewhere);
    expect(replace, elsewhere).toHaveBeenCalledExactlyOnceWith("/dev-school/your-bus");
    expect(page.textContent, elsewhere).toBe("Opening your bus…");
  }
});
