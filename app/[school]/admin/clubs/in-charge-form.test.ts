// @vitest-environment happy-dom
// The open "Add in-charge" form while someone's time in charge ends on the
// same card: the person it shows changes only when the admin changes it, or
// when that person can't be chosen any more (#1811's review).

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import ClubsManager from "./ClubsManager";
import type { InChargeView, StudentGroupView } from "./read";

const assign = vi.fn(async () => ({ ok: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/setup-clubs", () => ({ addStudentGroup: vi.fn(), changeStudentGroup: vi.fn(), closeStudentGroup: vi.fn(), reopenStudentGroup: vi.fn() }));
vi.mock("@/app/actions/setup-responsibilities", () => ({ assignResponsibility: (...a: unknown[]) => assign(...(a as [])), endResponsibility: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SUNITA = { id: "s1", name: "Sunita" };
const TARUN = { id: "s2", name: "Tarun" };
const USHA = { id: "s3", name: "Usha" };
const runs = (who: { id: string; name: string }, to: string | null = null): InChargeView => ({ id: `r-${who.id}`, staffId: who.id, name: who.name, from: "2026-12-01", to });

/** The page with the Chess Club alone, and "Add in-charge" pressed on its card. */
function openForm(staff: { id: string; name: string }[], inCharge: InChargeView[]) {
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  const draw = (now: InChargeView[]) => {
    const chess: StudentGroupView = { id: "g1", kind: "club", name: "Chess Club", colour: null, note: null, closedOn: null, children: 0, inCharge: now };
    act(() => root.render(createElement(ClubsManager, { school: "dev-school", terms: DEFAULT_TERMS, groups: [chess], staff, stopped: { house: null, club: null, team: null }, today: "2026-12-23" })));
  };
  draw(inCharge);
  act(() => page.querySelector<HTMLButtonElement>('button[aria-label="Put someone in charge of Chess Club"]')!.click());
  const person = () => page.querySelector("select")!;
  return {
    /** The card redrawn with its rows as they are now, the form still open. */
    draw,
    shown: () => person().selectedOptions[0]?.textContent,
    pick: (name: string) =>
      act(() => {
        person().value = [...person().options].find((o) => o.textContent === name)!.value;
        person().dispatchEvent(new Event("change", { bubbles: true }));
      }),
    save: () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))),
    close: () => {
      act(() => root.unmount());
      page.remove();
    },
  };
}

describe("the person in the open Add in-charge form of the Chess Club", () => {
  it("stays Tarun when Sunita's time ends beside it, though she comes back before him in the list, and Save gives Tarun the club", async () => {
    const form = openForm([SUNITA, TARUN], [runs(SUNITA)]);
    expect(form.shown()).toBe("Tarun");
    form.draw([runs(SUNITA, "2026-12-23")]);
    expect(form.shown()).toBe("Tarun");
    await form.save();
    expect(assign).toHaveBeenCalledWith("dev-school", expect.objectContaining({ staffId: "s2", studentGroupId: "g1" }));
    form.close();
  });

  it("stays the one the admin picked, and moves to the first one offered only when that one is put in charge meanwhile", () => {
    const form = openForm([SUNITA, TARUN, USHA], []);
    expect(form.shown()).toBe("Sunita");
    form.pick("Usha");
    form.draw([runs(TARUN)]);
    expect(form.shown()).toBe("Usha");
    form.draw([runs(TARUN), runs(USHA)]);
    expect(form.shown()).toBe("Sunita");
    form.close();
  });
});
