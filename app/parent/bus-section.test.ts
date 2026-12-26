// @vitest-environment happy-dom
//
// The part "School bus" of a child's page as the family sees it (docs/transport.md,
// part 3), drawn here with the answer of the school given. What the answer
// holds is tested in lib/transport/child-bus.test.ts.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { childRides } from "@/lib/transport/riders";

const { fetchBus } = vi.hoisted(() => ({ fetchBus: vi.fn() }));
vi.mock("./parent-api", () => ({ fetchBus }));

import BusSection from "./BusSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLElement;
let root: Root;
beforeEach(() => {
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});
const draw = () => act(async () => root.render(createElement(BusSection, { studentId: "aarav" })));

describe("the school bus on the family's page of their child", () => {
  it("check 10: a family whose school does not use transport sees nothing of it, not even the heading", async () => {
    fetchBus.mockResolvedValue({ ok: true, value: null });
    await draw();
    expect(fetchBus).toHaveBeenCalledWith("aarav");
    expect(page.innerHTML).toBe("");
  });

  it("nothing stands there while the answer is on its way, and then the heading with Aarav's (6-B) stops and times", async () => {
    let answer!: (value: unknown) => void;
    fetchBus.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await draw();
    expect(page.innerHTML).toBe("");
    const row = (trip: string, at: string) => ({ trip, bus: "Bus 4", stop: "Sector 21 market", at, valid_from: "2026-07-01", valid_to: null });
    await act(async () => answer({ ok: true, value: childRides([row("to_school", "07:05:00"), row("to_home", "14:35:00")], "2026-12-22") }));
    expect(page.querySelector("h2")!.textContent).toBe("School bus");
    expect([...page.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["Bus 4, Sector 21 market at 7:05 am", "Bus 4, Sector 21 market at 2:35 pm"]);
  });

  it("a read that failed is said under the heading, never shown as no bus", async () => {
    fetchBus.mockResolvedValue({ ok: false, error: "Couldn't load the school bus." });
    await draw();
    expect(page.textContent).toBe("School busCouldn't load the school bus.");
  });
});
