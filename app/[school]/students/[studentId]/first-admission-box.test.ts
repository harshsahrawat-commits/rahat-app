// @vitest-environment happy-dom
// The box "Correct" opens under a child's first admission (#1895, option B),
// drawn the way the page draws it: what it starts from, what it sends as the
// admission that stood, and what it says before Save (part 80's first reading
// of #2037). The database's own refusals are proven on a real Postgres in
// supabase/rls.integration.test.ts.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { FIRST_ADMISSION_WORDS as W } from "@/lib/admissions/first-admission-words";
import FirstAdmission from "./FirstAdmission";
import type { FirstAdmissionView } from "./first-admission-read";

const correct = vi.fn(async (...args: unknown[]) => ({ ok: true as const, args }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/dev-school/students/aarav" }));
vi.mock("@/app/actions/first-admission", () => ({ correctFirstAdmission: (...a: unknown[]) => correct(...a) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TODAY = "2026-12-26";
const CLASSES = [
  { id: "c1", name: "Class I" },
  { id: "c2", name: "Class II" },
];
const admission = (over: Partial<FirstAdmissionView> = {}): FirstAdmissionView => ({
  admittedOn: "2026-04-01",
  classLevelId: "c2",
  className: "Class II",
  dayFilledIn: false,
  classFilledIn: false,
  ...over,
});

/** Aarav's page with his first admission, for someone who may correct it. */
function page(first: FirstAdmissionView) {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  /** The page drawn again with the admission as it stands now, as a refresh after a colleague's save does. */
  const draw = (now: FirstAdmissionView) =>
    act(() =>
      root.render(
        createElement(FirstAdmission, {
          school: "dev-school",
          studentId: "aarav",
          first: "Aarav",
          admission: now,
          corrections: [],
          canCorrect: true,
          classes: CLASSES,
          leftAsIs: { printed: [], signing: [] },
          today: TODAY,
        }),
      ),
    );
  draw(first);
  const field = <T extends HTMLInputElement | HTMLSelectElement>(id: string) => el.querySelector<T>(`#${id}`)!;
  const type = (id: string, value: string) =>
    act(() => {
      const box = field(id);
      const proto = box.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(box, value);
      box.dispatchEvent(new Event(box.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    });
  const press = (words: string) =>
    act(async () => {
      [...el.querySelectorAll("button")].find((b) => b.textContent === words)!.click();
    });
  const sent = () => correct.mock.calls.at(-1)![1] as { was: string; wasClassLevelId: string | null; admittedOn: string; classLevelId: string };
  return { el, draw, field, type, press, sent };
}

describe("The box under Aarav's first admission", () => {
  it("opens with the day and Class the page shows when Correct is pressed, after a colleague's correction redrew it, and sends those as what stood", async () => {
    correct.mockClear();
    const p = page(admission());
    p.draw(admission({ admittedOn: "2019-04-04", classLevelId: "c1", className: "Class I" }));
    await p.press(W.correct);
    expect([p.field("first-admission-day").value, p.field("first-admission-class").value]).toEqual(["2019-04-04", "c1"]);
    p.type("first-admission-why", "Admission register, page 12");
    await p.press(W.save);
    expect(p.sent()).toMatchObject({ was: "2019-04-04", wasClassLevelId: "c1", admittedOn: "2019-04-04", classLevelId: "c1" });
  });

  it("keeps what it opened with when the page is redrawn while it is open, so a colleague's correction made meanwhile is refused as changed, never laid over", async () => {
    correct.mockClear();
    const p = page(admission());
    await p.press(W.correct);
    p.type("first-admission-class", "c1");
    p.draw(admission({ admittedOn: "2019-04-04", classLevelId: "c1", className: "Class I" }));
    p.type("first-admission-why", "Admission register, page 12");
    await p.press(W.save);
    expect(p.sent()).toMatchObject({ was: "2026-04-01", wasClassLevelId: "c2", admittedOn: "2026-04-01", classLevelId: "c1" });
  });

  it("leaves a day and a Class Rahat filled in empty, so nobody confirms a stand-in they never typed", async () => {
    const p = page(admission({ dayFilledIn: true, classFilledIn: true }));
    await p.press(W.correct);
    expect([p.field("first-admission-day").value, p.field("first-admission-class").value]).toEqual(["", ""]);
  });

  it("leaves only the day empty when Rahat filled in only the day, and starts from the Class the school's list gave", async () => {
    const p = page(admission({ dayFilledIn: true }));
    await p.press(W.correct);
    expect([p.field("first-admission-day").value, p.field("first-admission-class").value]).toEqual(["", "c2"]);
  });

  it("lets Kabir, admitted from 1 April 2027, keep that day while only his Class is put right", async () => {
    const p = page(admission({ admittedOn: "2027-04-01" }));
    await p.press(W.correct);
    expect([p.field("first-admission-day").value, p.field<HTMLInputElement>("first-admission-day").max]).toEqual(["2027-04-01", "2027-04-01"]);
    // The picker can't leave out the days between today and his first day, which the database refuses, so the box says so.
    expect(p.el.textContent).toContain(W.comingDay("2027-04-01"));
  });

  it("tells the office that Kabir's coming day of 1 April 2027 is one Rahat filled in, so nobody keeps it as the school's own without the admission register", async () => {
    // Part 80's second reading of #2037: "keep it" beside a day Rahat filled in cleared its mark with nothing typed from the register.
    const p = page(admission({ admittedOn: "2027-04-01", dayFilledIn: true }));
    await p.press(W.correct);
    expect([p.field("first-admission-day").value, p.field<HTMLInputElement>("first-admission-day").max]).toEqual(["", "2027-04-01"]);
    expect(p.el.textContent).toContain(W.comingFilledIn("2027-04-01"));
    expect(p.el.textContent).not.toContain(W.comingDay("2027-04-01"));
  });

  it("offers no day after today for a child admitted in the past", async () => {
    const p = page(admission());
    await p.press(W.correct);
    expect(p.field<HTMLInputElement>("first-admission-day").max).toBe(TODAY);
    expect(p.el.textContent).not.toContain("is still to come");
  });

  it("says that a certificate already started, and not yet issued, keeps the old day and Class, even when none is printed or being signed", async () => {
    const p = page(admission());
    await p.press(W.correct);
    expect(p.el.textContent).toContain(W.drafts);
  });
});
