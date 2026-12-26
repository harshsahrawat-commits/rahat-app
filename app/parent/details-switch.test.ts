// @vitest-environment happy-dom
//
// Switch with a details form already open (#1663, case 3): the family shares one
// sign-in, and the page speaks as Sunita. Rajesh opens Change on the address,
// then presses Switch. The form now asks "Who is this?", and nobody is ticked:
// before, Sunita stayed ticked from when the form opened, so his change was
// saved as hers unless he noticed and ticked himself.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Confirmation } from "@/lib/parent/confirmation";
import { whoKey, type ChildDetails } from "@/lib/parent/details";

const { changeChildDetail, contactEmailStep, fetchChildDetails } = vi.hoisted(() => ({ changeChildDetail: vi.fn(), contactEmailStep: vi.fn(), fetchChildDetails: vi.fn() }));
vi.mock("./parent-api", async (real) => ({ ...(await real<typeof import("./parent-api")>()), changeChildDetail, contactEmailStep, fetchChildDetails }));

import DetailsSection from "./DetailsSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCHOOL = "school-dev";
const SUNITA = { id: "g-sunita", name: "Sunita Kumar", relation: "mother", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: true, contactEmail: null };
/** Aarav's father, with no sign-in of his own, whom the family's sign-in may speak for. */
const RAJESH = { id: "g-rajesh", name: "Rajesh Kumar", relation: "father", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: false, contactEmail: null };

const details: ChildDetails = {
  fullName: "Aarav Kumar", dateOfBirth: null, gender: null, socialCategory: null, fatherName: null, motherName: null, aadhaar: null, address: "12 Civil Lines, Jaipur",
  parents: [SUNITA, RAJESH],
  emergencyContacts: [],
  health: { blood_group: null, conditions: null, allergies: null, medicines: null },
  changes: [],
};
const confirmation: Confirmation = { neededSince: "2026-04-01", confirmedAt: null, byName: null, byRelation: null, reason: null };

let root: Root;
let page: HTMLElement;
let visit = 0;

beforeEach(async () => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  // A fresh sign-in for each test: the page keeps "Who is this?" for the whole visit.
  const signedIn = `u-family-${++visit}`;
  window.sessionStorage.setItem(whoKey(SCHOOL, signedIn), SUNITA.id);
  fetchChildDetails.mockResolvedValue({ ok: true, value: { today: "2026-12-22", signedIn, details, confirmation, checks: [] } });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => {
    root.render(
      createElement(DetailsSection, {
        studentId: "stu-aarav",
        child: { fullName: "Aarav Kumar", admissionNo: "DEV-001" } as unknown as Parameters<typeof DetailsSection>[0]["child"],
        schoolId: SCHOOL, schoolName: "Dev School", left: false, onNameChanged: () => {},
      }),
    );
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const row = (name: string) => [...page.querySelectorAll<HTMLElement>('[role="group"]')].find((g) => g.querySelector("dt")?.textContent === name)!;
const inRow = (name: string, words: string) => [...row(name).querySelectorAll("button")].find((b) => b.textContent === words);
const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words);
const press = (b: Element | undefined) => act(async () => (b as HTMLElement).click());
const ticked = () => [...page.querySelectorAll<HTMLInputElement>('input[name="family-who"]')].filter((i) => i.checked).map((i) => i.value);

describe("Switch while a details form is open", () => {
  it("the address form opened as Sunita asks Who is this? after Switch, with nobody ticked", async () => {
    await press(inRow("Address", "Change"));
    expect(page.textContent).toContain("Saving as Sunita Kumar (mother)");
    expect(page.querySelectorAll('input[name="family-who"]')).toHaveLength(0);

    await press(button("Switch"));
    expect(page.querySelectorAll('input[name="family-who"]')).toHaveLength(2);
    expect(ticked()).toEqual([]);
  });

  it("so pressing Save without ticking anyone asks who, and saves nothing as Sunita", async () => {
    await press(inRow("Address", "Change"));
    await press(button("Switch"));
    await press(inRow("Address", "Save"));
    expect(changeChildDetail).not.toHaveBeenCalled();
  });
});
