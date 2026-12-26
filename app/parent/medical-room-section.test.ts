// @vitest-environment happy-dom
//
// The Medical room part of the family's page beside the lines above it in "For
// your information" (Harsh, 22 December 2026): "Open visit" always shows its
// visit, and news in a line reaches the visits below it.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FamilyVisit } from "@/lib/parent/medical-visits";

const { family } = vi.hoisted(() => ({ family: { visits: [] as object[], keys: [] as string[], address: "", failure: "" } }));
vi.mock("./parent-api", () => ({ fetchMedicalVisits: vi.fn(async () => (family.failure ? { ok: false, error: family.failure } : { ok: true, value: family.visits })) }));
vi.mock("./ParentLists", () => ({
  useParentLists: () => ({ lists: { ok: true, value: { information: family.keys.map((key) => ({ key, studentId: "stu-aarav" })) } } }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(family.address) }));

import MedicalRoomSection from "./MedicalRoomSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const visit = (id: string, day: string, over: Partial<FamilyVisit> = {}): FamilyVisit => ({
  id, cameAt: `${day}T05:10:00Z`, reason: "regular_medicine", details: null, given: null, outcome: "back_to_class",
  leftAt: `${day}T05:25:00Z`, writtenBy: "Ms Joseph", reasonKeptBack: false, inErrorAt: null, ...over,
});

describe("Aarav's visits to the medical room on his mother's page", () => {
  let page: HTMLElement;
  let root: Root;
  const draw = () => act(async () => root.render(createElement(MedicalRoomSection, { studentId: "stu-aarav" })));
  const words = () => page.textContent ?? "";

  beforeEach(() => {
    Object.assign(family, { visits: [], keys: [], address: "", failure: "" });
    page = document.body.appendChild(document.createElement("div"));
    root = createRoot(page);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    page.remove();
  });

  it("Open visit on his injury ten days ago shows it, though he took his medicine there on each of the five school days since", async () => {
    family.visits = [
      ...["2026-12-22", "2026-12-21", "2026-12-18", "2026-12-17", "2026-12-16"].map((day) => visit(day, day)),
      visit("older", "2026-12-14"),
      visit("injury", "2026-12-12", { reason: "injury", details: "fell in the corridor" }),
    ];
    await draw();
    expect(page.querySelectorAll("li")).toHaveLength(5);
    expect(words()).not.toContain("Injury");

    family.address = "visit=injury";
    await draw();
    expect(page.querySelectorAll("li")).toHaveLength(6);
    expect(words()).toContain("Injury: fell in the corridor");

    await act(async () => [...page.querySelectorAll("button")].find((b) => b.textContent === "Show all")!.click());
    expect(page.querySelectorAll("li")).toHaveLength(7);
    expect(words()).not.toContain("Show all");
  });

  it("a line that he was sent home, read while the page is open, reaches the visits below it too", async () => {
    await draw();
    expect(words()).toContain("No visits to show.");

    family.visits = [visit("v1", "2026-12-22", { reason: "fever", outcome: "sent_home", leftAt: "2026-12-22T06:10:00Z" })];
    family.keys = ["family-medical-visit:v1:sent_home"];
    await draw();
    expect(words()).toContain("Fever");
    expect(words()).toContain("Sent home, 11:40 am");
  });

  it("a visit written on Aarav by mistake says only that, when it was written and by whom, never a reason or an ending", async () => {
    family.visits = [visit("v1", "2026-12-22", { reason: null, outcome: null, leftAt: null, inErrorAt: "2026-12-22T06:00:00Z" })];
    await draw();
    expect([...page.querySelectorAll("li p")].map((p) => p.textContent)).toEqual(["22 Dec 2026, 10:40 am", "Written by mistake.", "Written by Ms Joseph"]);
  });

  it("a private visit that ended with Aarav sent home asks his mother to ask the school, in place of the reason", async () => {
    family.visits = [visit("v1", "2026-12-22", { reason: null, outcome: "sent_home", leftAt: "2026-12-22T06:10:00Z", reasonKeptBack: true })];
    await draw();
    expect([...page.querySelectorAll("li p")].map((p) => p.textContent)).toEqual([
      "22 Dec 2026, 10:40 am",
      "The reason is not written here. Ask the school.",
      "Sent home, 11:40 am",
      "Written by Ms Joseph",
    ]);
  });

  it("when the visits can't be read she is told so, never that there are no visits to show", async () => {
    family.failure = "Rahat couldn't load the visits just now.";
    await draw();
    expect(words()).toContain("Rahat couldn't load the visits just now.");
    expect(words()).not.toContain("No visits to show.");
  });
});
