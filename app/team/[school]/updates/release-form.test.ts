// @vitest-environment happy-dom
// The Rahat team's form to release a new update in Rahat (Harsh's answer
// F-285), pressed as Tara (Rahat team) presses it: an update goes to its
// readers at once and is never changed afterwards, so the readers she chose
// are the readers the action is given, and a refusal never reads as released.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const release = vi.fn();
vi.mock("@/app/actions/rahat-updates", () => ({ releaseRahatUpdate: (...a: unknown[]) => release(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { TEAM_UPDATES_WORDS } from "@/lib/updates/words";
import { ReleaseForm } from "./ReleaseForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const w = TEAM_UPDATES_WORDS;
const SCHOOL = "5b0a4c1e-2f3d-4e5a-8b6c-7d8e9f0a1b2c";

function open() {
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  act(() => root.render(createElement(ReleaseForm, { schoolId: SCHOOL })));
  const box = (id: string) => page.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
  const choices = (name: string) => [...page.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
  return {
    write: (id: string, text: string) =>
      act(() => {
        const el = box(id);
        // React listens to the browser's own setter, not to the property it put on the box.
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, text);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    choose: (name: string, value: string) => act(() => choices(name).find((c) => c.value === value)!.click()),
    chosen: (name: string) => choices(name).find((c) => c.checked)?.value ?? null,
    written: (id: string) => box(id).value,
    press: () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))),
    text: () => page.textContent ?? "",
    close: () => {
      act(() => root.unmount());
      page.remove();
    },
  };
}

beforeEach(() => release.mockReset());

describe("Tara (Rahat team) fills in the form for a new update in Rahat (F-285)", () => {
  it("opens with Everyone chosen and no version, so an update she does not narrow is given to the action for everyone", async () => {
    release.mockResolvedValue({ ok: true, value: undefined });
    const form = open();
    expect(form.chosen("update-for")).toBe("everyone");
    expect(form.chosen("update-release")).toBeNull();
    form.write("update-title", "Fees by UPI");
    form.write("update-words", "Pay from the Fees page.");
    form.choose("update-release", "full");
    await form.press();
    expect(release.mock.calls).toEqual([[{ schoolId: SCHOOL, title: "Fees by UPI", words: "Pay from the Fees page.", release: "full", forWhom: "everyone", key: expect.any(String) }]]);
    form.close();
  });

  it("an update she narrows to Staff, or to Families, is given to the action for them alone; once released the form is empty and back on Everyone", async () => {
    release.mockResolvedValue({ ok: true, value: undefined });
    const form = open();
    for (const forWhom of ["staff", "families"]) {
      form.write("update-title", "Late fees in the Library");
      form.write("update-words", "Each late fee shows beside the loan.");
      form.choose("update-release", "beta");
      form.choose("update-for", forWhom);
      await form.press();
      expect(release).toHaveBeenLastCalledWith(expect.objectContaining({ release: "beta", forWhom }));
      expect(form.text()).toContain(w.form.sent);
      expect([form.written("update-title"), form.written("update-words"), form.chosen("update-release"), form.chosen("update-for")]).toEqual(["", "", null, "everyone"]);
    }
    form.close();
  });

  it("a refused release says why, never \"Released\", and keeps what she typed and chose", async () => {
    release.mockResolvedValue({ ok: false, error: w.refusals.tryAgain });
    const form = open();
    form.write("update-title", "Late fees in the Library");
    form.write("update-words", "Each late fee shows beside the loan.");
    form.choose("update-release", "beta");
    form.choose("update-for", "staff");
    await form.press();
    expect(form.text()).toContain(w.refusals.tryAgain);
    expect(form.text()).not.toContain(w.form.sent);
    expect([form.written("update-title"), form.written("update-words"), form.chosen("update-release"), form.chosen("update-for")]).toEqual([
      "Late fees in the Library",
      "Each late fee shows beside the loan.",
      "beta",
      "staff",
    ]);
    form.close();
  });
});
