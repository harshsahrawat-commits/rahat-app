// @vitest-environment happy-dom
//
// Check 7 of the transport plan, on the page as it is drawn: Kavita (marshal of
// Bus 4) opens Your bus at 6:40 in the morning and sees the way to school, its
// stops in order and the children at each; a tap on "To home" shows the other
// way (#1886's review). Which bus, stops and children are hers is the
// database's answer, tested in supabase/rls.integration.test.ts.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { journeysOf } from "@/lib/transport/your-bus";
import type { YourBus } from "@/lib/transport/your-bus-read";

const { readYourBus, router } = vi.hoisted(() => ({ readYourBus: vi.fn(), router: { refresh: () => {} } }));
vi.mock("next/navigation", () => ({ useRouter: () => router, notFound: () => { throw new Error("not found"); } }));
vi.mock("@/lib/transport/your-bus-read", () => ({ busPersonForPage: async () => ({ schoolId: "sch1" }), readYourBus }));

import YourBusPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stop = (stop_id: string, name: string, to_school: string | null, to_home: string | null) => ({ route_id: "r1", route: "Civil Lines", stop_id, stop: name, to_school, to_home });
const child = (student_id: string, name: string, section: string, trip: string, stop_id: string) => ({ student_id, child: name, section, trip, stop_id });

/** Aarav gets on at Civil Lines and goes home to his grandmother at Malviya Nagar. */
const today: NonNullable<YourBus["today"]> = {
  busId: "b4", bus: "Bus 4", numberPlate: "RJ14 PB 4412", job: "marshal", from: "2026-12-01", to: null, other: "Ramesh",
  journeys: journeysOf(
    [stop("s2", "Malviya Nagar", "07:20:00", "14:10:00"), stop("s1", "Civil Lines", "07:05:00", "14:30:00")],
    [
      child("aarav", "Aarav Test", "4-A", "to_school", "s1"),
      child("diya", "Diya Test", "1-B", "to_school", "s2"),
      child("diya", "Diya Test", "1-B", "to_home", "s2"),
      child("aarav", "Aarav Test", "4-A", "to_home", "s2"),
    ],
  ),
  moves: [],
};

let root: Root;
let page: HTMLElement;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T06:40:00+05:30"));
  readYourBus.mockResolvedValue({ today, coming: [] });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  const drawn = await YourBusPage({ params: Promise.resolve({ school: "dev-school" }) });
  await act(async () => root.render(drawn));
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.useRealTimers();
});

const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words)!;
/** The stops on the page from the top: the time, the stop and who is there. */
const stops = () =>
  [...page.querySelectorAll("ol > li")].map((li) => [li.querySelector("p")!.textContent, li.querySelector("h3")!.textContent, ...[...li.querySelectorAll("ul > li")].map((c) => [...c.children].map((part) => part.textContent).join(", "))]);

it("check 7: Kavita (marshal of Bus 4) reads the way to school first, its stops in order with the children at each, and one tap on To home shows that way's own times and children", async () => {
  expect(readYourBus).toHaveBeenCalledWith({ schoolId: "sch1" }, "2026-12-22");
  expect(page.querySelector("h1")!.textContent).toBe("Bus 4");
  expect([...page.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["Ramesh", "You"]);

  expect(button("To school").getAttribute("aria-pressed")).toBe("true");
  expect(stops()).toEqual([
    ["7:05 am", "Civil Lines", "Aarav Test, 4-A"],
    ["7:20 am", "Malviya Nagar", "Diya Test, 1-B"],
  ]);

  await act(async () => button("To home").click());
  expect(button("To home").getAttribute("aria-pressed")).toBe("true");
  expect(button("To school").getAttribute("aria-pressed")).toBe("false");
  expect(stops()).toEqual([
    ["2:10 pm", "Malviya Nagar", "Diya Test, 1-B", "Aarav Test, 4-A"],
    ["2:30 pm", "Civil Lines"],
  ]);

  await act(async () => button("To school").click());
  expect(stops()[0]).toEqual(["7:05 am", "Civil Lines", "Aarav Test, 4-A"]);
});
