// @vitest-environment happy-dom
//
// The child's details are read again after a change, and two reads can answer
// out of order on a slow line: the older one never wins (#1758).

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
const onNameChanged = vi.fn();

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
        schoolId: SCHOOL, schoolName: "Dev School", left: false, onNameChanged,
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

const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const changeAddress = async (to: string) => {
  await press(inRow("Address", "Change"));
  await type(row("Address").querySelector<HTMLInputElement>('input:not([type="radio"]), textarea')!, to);
  await press(inRow("Address", "Save"));
};
/** A read that answers only when the test says so. */
const slowRead = () => {
  let answer!: (address: string | null) => Promise<void>;
  fetchChildDetails.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = (address) =>
          act(async () =>
            resolve(address === null ? { ok: false, error: "No connection." } : { ok: true, value: { today: "2026-12-22", signedIn: `u-family-${visit}`, details: { ...details, address }, confirmation, checks: [] } }),
          );
      }),
  );
  return (address: string | null) => answer(address);
};

describe("the child's details read again after a change", () => {
  it("keeps the address saved last on screen when the read after the first save answers after the read after the second", async () => {
    changeChildDetail.mockResolvedValue({ ok: true });
    const first = slowRead();
    await changeAddress("14 Civil Lines, Jaipur");
    const second = slowRead();
    await changeAddress("16 Civil Lines, Jaipur");
    await second("16 Civil Lines, Jaipur");
    await first("14 Civil Lines, Jaipur");
    expect(row("Address").textContent).toContain("16 Civil Lines, Jaipur");
  });

  it("shows the address saved first when the read after the second save fails", async () => {
    changeChildDetail.mockResolvedValue({ ok: true });
    const first = slowRead();
    await changeAddress("14 Civil Lines, Jaipur");
    const second = slowRead();
    await changeAddress("16 Civil Lines, Jaipur");
    await first("14 Civil Lines, Jaipur");
    await second(null);
    expect(row("Address").textContent).toContain("14 Civil Lines, Jaipur");
  });

  it("fills a form reopened right after saving with the address just saved, so Save cannot write the old one back (#1767)", async () => {
    const now = { today: "2026-12-22", signedIn: `u-family-${visit}`, details: { ...details, address: "14 Civil Lines, Jaipur" }, confirmation, checks: [] };
    changeChildDetail.mockResolvedValue({ ok: true, now });
    await changeAddress("14 Civil Lines, Jaipur");
    await press(inRow("Address", "Change"));
    expect(row("Address").querySelector<HTMLInputElement>('input:not([type="radio"]), textarea')!.value).toBe("14 Civil Lines, Jaipur");
  });

  it("hands the heading the name the save answered with (#1768)", async () => {
    const now = { today: "2026-12-22", signedIn: `u-family-${visit}`, details: { ...details, fullName: "Aarav Dev Kumar" }, confirmation, checks: [] };
    changeChildDetail.mockResolvedValue({ ok: true, now });
    await press(inRow("Full name", "Change"));
    await type(row("Full name").querySelector<HTMLInputElement>('input:not([type="radio"]), textarea')!, "Aarav Dev Kumar");
    await press(inRow("Full name", "Save"));
    expect(onNameChanged).toHaveBeenCalledWith("Aarav Dev Kumar");
  });

  it("lets nothing else be changed after a refused contact email about who is speaking until the parents have been read again", async () => {
    contactEmailStep.mockResolvedValue({ ok: false, field: "who", error: "Choose who you are." });
    const again = slowRead();
    await press(inRow("Contact email", "Add"));
    await type(row("Contact email").querySelector<HTMLInputElement>('input[type="email"]')!, "sunita@example.com");
    await press(inRow("Contact email", "Send code"));
    expect(contactEmailStep).toHaveBeenCalled();
    expect((inRow("Birth date", "Change") ?? inRow("Birth date", "Add"))?.getAttribute("aria-disabled")).toBe("true");
    await again("12 Civil Lines, Jaipur");
    expect((inRow("Birth date", "Change") ?? inRow("Birth date", "Add"))?.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("lets nothing else be changed after a refusal about who is speaking until the parents have been read again", async () => {
    changeChildDetail.mockResolvedValue({ ok: false, field: "who", error: "Choose who you are." });
    const again = slowRead();
    await changeAddress("14 Civil Lines, Jaipur");
    expect((inRow("Birth date", "Change") ?? inRow("Birth date", "Add"))?.getAttribute("aria-disabled")).toBe("true");
    await again("12 Civil Lines, Jaipur");
    expect((inRow("Birth date", "Change") ?? inRow("Birth date", "Add"))?.getAttribute("aria-disabled")).not.toBe("true");
  });
});
