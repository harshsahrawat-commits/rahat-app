// @vitest-environment happy-dom
//
// While one change of a family's details is being saved, no other form opens
// (#1592): a parent who pressed Save on the address and opened Aadhaar before
// the answer came lost what they had typed there when it did, and a refusal
// of the address had nowhere to show. Drawn and pressed here as the page is,
// with the save held back.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Confirmation } from "@/lib/parent/confirmation";
import type { ChildDetails } from "@/lib/parent/details";

const { changeChildDetail, contactEmailStep, fetchChildDetails } = vi.hoisted(() => ({ changeChildDetail: vi.fn(), contactEmailStep: vi.fn(), fetchChildDetails: vi.fn() }));
vi.mock("./parent-api", async (real) => ({ ...(await real<typeof import("./parent-api")>()), changeChildDetail, contactEmailStep, fetchChildDetails }));

import DetailsSection from "./DetailsSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const details: ChildDetails = {
  fullName: "Aarav Test", dateOfBirth: null, fatherName: null, motherName: null, aadhaar: null, gender: null, socialCategory: null, address: "12 Civil Lines, Jaipur",
  parents: [{ id: "g-pooja", name: "Pooja Test", relation: "mother", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: true, contactEmail: "pooja.work@mail.test" }],
  emergencyContacts: [{ position: 1, name: "Ramesh Test", relation: "uncle", phone: "98111 11111" }],
  health: { blood_group: null, conditions: null, allergies: null, medicines: null },
  changes: [],
};

const confirmation: Confirmation = { neededSince: "2026-04-01", confirmedAt: null, byName: null, byRelation: null, reason: null };

let root: Root;
let page: HTMLElement;

beforeEach(async () => {
  vi.clearAllMocks();
  fetchChildDetails.mockResolvedValue({ ok: true, value: { today: "2026-12-22", signedIn: "u-pooja", details, confirmation, checks: [] } });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => {
    root.render(
      createElement(DetailsSection, {
        studentId: "stu-aarav",
        child: { fullName: "Aarav Test", admissionNo: "DEV-001" } as unknown as Parameters<typeof DetailsSection>[0]["child"],
        schoolId: "school-dev", schoolName: "Dev School", left: false, onNameChanged: () => {},
      }),
    );
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

/** The page's buttons with these words. */
const buttons = (...words: string[]) => [...page.querySelectorAll("button")].filter((b) => words.includes(b.textContent ?? ""));
const row = (name: string) => [...page.querySelectorAll<HTMLElement>('[role="group"]')].find((g) => g.querySelector("dt")?.textContent === name)!;
const inRow = (name: string, words: string) => [...row(name).querySelectorAll("button")].find((b) => b.textContent === words);
const press = (b: Element | undefined) => act(async () => (b as HTMLElement).click());
const waits = (b: Element) => b.getAttribute("aria-disabled") === "true";

/** Pooja presses Save on the address; the answer comes when the test gives it. */
async function saveAddress() {
  let answer!: (a: unknown) => void;
  changeChildDetail.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await press(inRow("Address", "Change"));
  await press(inRow("Address", "Save"));
  expect(changeChildDetail).toHaveBeenCalledOnce();
  return (a: unknown) => act(async () => answer(a));
}

describe("a family's change while it is being saved (#1592)", () => {
  it("until Pooja's new address is saved, Aadhaar and every other detail wait; once it is, Aadhaar opens and stays open", async () => {
    const answer = await saveAddress();
    const others = buttons("Change", "Add", "Remove");
    expect(others.length).toBeGreaterThan(8);
    expect(others.filter((b) => !waits(b)).map((b) => b.closest('[role="group"]')?.textContent)).toEqual([]);
    await press(inRow("Aadhaar", "Change"));
    expect(page.querySelectorAll("form")).toHaveLength(1);
    expect(row("Aadhaar").querySelector("form")).toBeNull();

    await answer({ ok: true });
    expect(page.querySelectorAll("form")).toHaveLength(0);
    expect(buttons("Change", "Add", "Remove").filter(waits)).toEqual([]);
    await press(inRow("Aadhaar", "Change"));
    expect(row("Aadhaar").querySelector("form")).not.toBeNull();
  });

  it("a refused address says why under its own form, and the other details open again", async () => {
    const answer = await saveAddress();
    await press(inRow("Aadhaar", "Change"));
    await answer({ ok: false, error: "An address is at most 300 letters.", field: "address" });
    expect(row("Address").textContent).toContain("An address is at most 300 letters.");
    await press(inRow("Aadhaar", "Change"));
    expect(row("Aadhaar").querySelector("form")).not.toBeNull();
  });

  it("the same while her contact email is being taken away", async () => {
    let answer!: (a: unknown) => void;
    contactEmailStep.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await press(inRow("Contact email", "Remove"));
    await press(row("Contact email").querySelector('button[type="submit"]')!);
    expect(contactEmailStep).toHaveBeenCalledOnce();
    await press(inRow("Aadhaar", "Change"));
    expect(row("Aadhaar").querySelector("form")).toBeNull();
    await act(async () => answer({ ok: true, email: null }));
    await press(inRow("Aadhaar", "Change"));
    expect(row("Aadhaar").querySelector("form")).not.toBeNull();
  });

  it("Confirm waits too: Pooja cannot say Aarav's details are right while one of them is still being saved", async () => {
    const answer = await saveAddress();
    const confirm = () => buttons("Confirm")[0];
    expect(waits(confirm())).toBe(true);
    await press(confirm());
    expect(page.querySelectorAll("form")).toHaveLength(1);
    await answer({ ok: true });
    expect(waits(confirm())).toBe(false);
  });
});

describe("Aarav's gender and category (Harsh, 22 December 2026: his parents see and correct what goes on an official form)", () => {
  const select = (name: string) => row(name).querySelector("select")!;
  const pick = (name: string, value: string) =>
    act(async () => {
      const box = select(name);
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(box, value);
      box.dispatchEvent(new Event("change", { bubbles: true }));
    });

  it("Pooja picks each from a short list, never by typing, and it is saved in her name", async () => {
    changeChildDetail.mockResolvedValue({ ok: true });
    await press(inRow("Gender", "Change"));
    expect([...select("Gender").options].map((o) => o.textContent)).toEqual(["Not recorded", "Girl", "Boy", "Transgender"]);
    await pick("Gender", "boy");
    await press(inRow("Gender", "Save"));
    expect(changeChildDetail).toHaveBeenLastCalledWith("stu-aarav", { kind: "detail", field: "gender", value: "boy", who: "g-pooja" });

    await press(inRow("Category", "Change"));
    expect([...select("Category").options].map((o) => o.textContent)).toEqual(["Not recorded", "General", "SC", "ST", "OBC", "EWS"]);
    await pick("Category", "general");
    await press(inRow("Category", "Save"));
    expect(changeChildDetail).toHaveBeenLastCalledWith("stu-aarav", { kind: "detail", field: "social_category", value: "general", who: "g-pooja" });
  });

  it("they stand right under his birth date, and Pooja reads who sees them: the family too, for his father reads them from a sign-in of his own", () => {
    const labels = [...page.querySelectorAll("dt")].map((dt) => dt.textContent);
    expect(labels.slice(0, 4)).toEqual(["Full name", "Birth date", "Gender", "Category"]);
    expect(row("Category").textContent).toContain("Only the child's family, the school's admin and the staff who admit children see both.");
  });

  it("before she confirms, the box names what is still empty; Confirm works all the same", () => {
    const box = [...page.querySelectorAll<HTMLElement>('[role="group"]')].find((g) => g.querySelector("h3")?.textContent === "Confirmation")!;
    expect(box.textContent).toContain("Still empty: Birth date, Gender, Category");
    expect(buttons("Confirm")).toHaveLength(1);
  });
});
