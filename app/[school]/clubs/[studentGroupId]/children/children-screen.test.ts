// @vitest-environment happy-dom
// Choose children, drawn as the teacher in charge sees it once a save has brought her back: which children were saved,
// said in words. The children in no Section today have a line of their own, whose name is not a Section's.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/clubs", () => ({ saveGroupChildren: vi.fn() }));

import ChildrenManager from "./ChildrenManager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const child = (name: string, inIt: boolean) => ({ id: name.toLowerCase(), name, rollNo: null, inIt, post: null });
const EIGHT_A = { id: "8a", label: "8-A", children: [child("Aarav", true), child("Rohan", true)] };
/** Zoya, in the club and in no Section today, has just been taken out of it: nobody is left on the line. */
const NO_SECTION = { id: "none", label: null, children: [] };

const draw = (shown: typeof EIGHT_A | typeof NO_SECTION, saved: number | null) =>
  act(() =>
    root.render(
      createElement(ChildrenManager, {
        school: "sunrise",
        terms: DEFAULT_TERMS,
        group: { id: "chess", name: "Chess Club" },
        sections: [{ id: "8a", label: "8-A", inIt: 2 }, { id: "none", label: null, inIt: 0 }],
        shown,
        saved,
      }),
    ),
  );
/** The part beside the list of Sections: its heading, and what it says was saved. */
const heading = () => page.querySelector("#section-shown")!.textContent;
const saidDone = () => page.querySelector("#section-shown")!.nextElementSibling?.textContent ?? "";

describe("what Choose children says once Sunita (teacher; in charge of the Chess Club) has saved", () => {
  it("Zoya, in no Section today, is taken out: 'Saved: 1 child changed.', with no Section named", () => {
    draw(NO_SECTION, 1);
    expect(heading()).toBe("Not in a Section today");
    expect(saidDone()).toBe("Saved: 1 child changed.");
  });

  it("two children of 8-A are added: '8-A saved: 2 children changed.'", () => {
    draw(EIGHT_A, 2);
    expect(heading()).toBe("8-A");
    expect(saidDone()).toBe("8-A saved: 2 children changed.");
  });

  it("opened without a save, it says nothing was saved; and once she ticks again, the last save's words go", () => {
    draw(EIGHT_A, null);
    expect(saidDone()).toBe("");
    draw(EIGHT_A, 2);
    act(() => page.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
    expect(saidDone()).toBe("");
    expect(page.textContent).toContain("Not saved yet: 1 taken out");
  });
});
