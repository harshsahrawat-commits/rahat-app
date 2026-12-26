// @vitest-environment happy-dom
//
// "Who is this?" is asked once for the whole of a child's page, not once per
// section (the review of #1655): the child's details and Early collection
// both name the parent speaking, and on a shared sign-in a parent who picked
// themselves under one, or pressed Switch there, must be the one the other
// names too. Otherwise Rajesh adds his father under Early collection while that
// section still holds Sunita from earlier, and the list says "Added by Sunita".
// Drawn here as two sections of one page, each asking the hook as the real
// sections do.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whoKey } from "@/lib/parent/details";
import { useWho } from "./who-choice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCHOOL = "school-dev";
const RAJESH = "g-rajesh";
const SUNITA = "g-sunita";

let root: Root;
let page: HTMLElement;
/** Each section's choice as it stands, and the way it changes it. */
const sections: Record<string, { who: string | null; setWho: (id: string | null) => void }> = {};

function Section({ name, signedIn }: { name: string; signedIn: string }) {
  const [who, setWho] = useWho(SCHOOL, signedIn);
  sections[name] = { who, setWho };
  return createElement("p", { "data-section": name }, who ?? "asks");
}

async function draw(...parts: { name: string; signedIn: string }[]) {
  await act(async () => root.render(createElement("div", null, ...parts.map((p) => createElement(Section, { key: p.name, ...p })))));
}
const shown = (name: string) => page.querySelector(`[data-section="${name}"]`)?.textContent;

beforeEach(() => {
  window.sessionStorage.clear();
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.restoreAllMocks();
  for (const name of Object.keys(sections)) delete sections[name];
});

describe("Who is this? on a child's page", () => {
  it("Rajesh picks himself under the child's details, and Early collection names him at once", async () => {
    await draw({ name: "details", signedIn: "u-family-1" }, { name: "early collection", signedIn: "u-family-1" });
    await act(async () => sections.details.setWho(RAJESH));
    expect(shown("early collection")).toBe(RAJESH);
    expect(sections["early collection"].who).toBe(RAJESH);
  });

  it("after Sunita was chosen, Switch under the details asks again under Early collection too", async () => {
    await draw({ name: "details", signedIn: "u-family-2" }, { name: "early collection", signedIn: "u-family-2" });
    await act(async () => sections["early collection"].setWho(SUNITA));
    expect(shown("details")).toBe(SUNITA);
    await act(async () => sections.details.setWho(null));
    expect(shown("early collection")).toBe("asks");
  });

  it("a section opened later on the page starts with the choice already made", async () => {
    await draw({ name: "details", signedIn: "u-family-3" });
    await act(async () => sections.details.setWho(RAJESH));
    await draw({ name: "details", signedIn: "u-family-3" }, { name: "early collection", signedIn: "u-family-3" });
    expect(shown("early collection")).toBe(RAJESH);
  });

  it("the next visit in the same tab remembers it, as before", async () => {
    window.sessionStorage.setItem(whoKey(SCHOOL, "u-family-4"), SUNITA);
    await draw({ name: "early collection", signedIn: "u-family-4" });
    expect(shown("early collection")).toBe(SUNITA);
  });

  it("the tab keeps Rajesh for the next visit, and after Switch the next visit asks again rather than bringing him back", async () => {
    // #1663, case 5: the two lines that write the choice to the tab and clear it there.
    const key = whoKey(SCHOOL, "u-family-7");
    await draw({ name: "details", signedIn: "u-family-7" });
    await act(async () => sections.details.setWho(RAJESH));
    expect(window.sessionStorage.getItem(key)).toBe(RAJESH);
    await act(async () => sections.details.setWho(null));
    expect(window.sessionStorage.getItem(key)).toBeNull();
  });

  it("another sign-in on the same phone is asked again, not handed Rajesh", async () => {
    await draw({ name: "details", signedIn: "u-family-5" }, { name: "early collection", signedIn: "u-other-family" });
    await act(async () => sections.details.setWho(RAJESH));
    expect(shown("early collection")).toBe("asks");
  });

  it("a browser that keeps nothing between visits still shares the choice across the page", async () => {
    vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("storage full");
    });
    await draw({ name: "details", signedIn: "u-family-6" }, { name: "early collection", signedIn: "u-family-6" });
    await act(async () => sections.details.setWho(RAJESH));
    expect(shown("early collection")).toBe(RAJESH);
  });
});
