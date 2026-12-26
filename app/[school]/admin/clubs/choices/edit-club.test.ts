// @vitest-environment happy-dom
// "Edit" on Club choices as the admin uses it: what the form starts from, what Save sends, and what a line
// too long is told. What a club may say is lib/school/club-choices.ts, compared with the database in
// supabase/rls.integration.test.ts.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkClubDetails, type ClubDetailsTyped } from "@/lib/school/club-choices";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { ClubView } from "./read";

const { sent } = vi.hoisted(() => ({ sent: [] as { club: string; input: ClubDetailsTyped }[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/setup-club-choices", async () => {
  const { clubsCopy } = await import("../copy");
  const E = clubsCopy().errors;
  return {
    saveClubDetails: async (_slug: string, club: string, input: ClubDetailsTyped) => {
      const typed = checkClubDetails(input);
      if (!typed.ok) return { ok: false, error: { about: E.line, learns: E.line, places: E.places, classes: E.noClass }[typed.wrong], field: typed.wrong };
      sent.push({ club, input });
      return { ok: true, id: club };
    },
  };
});

import { clubsCopy } from "../copy";
import ChoicesManager from "./ChoicesManager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const E = clubsCopy().errors;
const COPY = clubsCopy().choices;
const classes = ["VI", "VII", "VIII"].map((name) => ({ id: name, name: `Class ${name}` }));
const club = (name: string, more: Partial<ClubView> = {}): ClubView => ({
  id: name,
  name,
  note: null,
  about: "Build small robots",
  learns: "Motors and sensors",
  places: 30,
  everyClass: false,
  classes: ["VI", "VII"],
  ...more,
});
let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  sent.length = 0;
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() => root.render(createElement(ChoicesManager, { school: "dev-school", terms: DEFAULT_TERMS, classes, clubs: [club("Music", { about: null, learns: null, places: null, everyClass: true, classes: [] }), club("Robotics")] })));
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

type Box = HTMLInputElement | HTMLTextAreaElement;
const box = (label: string) => document.getElementById([...page.querySelectorAll("label")].find((l) => l.textContent!.startsWith(label) && l.htmlFor)!.htmlFor) as Box;
const write = (label: string, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box(label)), "value")!.set!.call(box(label), value);
    box(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
const edit = (name: string) => act(() => page.querySelector<HTMLButtonElement>(`button[aria-label="${COPY.editAria(name)}"]`)!.click());
/** The Classes on the form with whether each is ticked. */
const chips = () => Object.fromEntries([...page.querySelectorAll("fieldset label")].map((l) => [l.textContent!.trim(), l.querySelector("input")!.checked]));
const tick = (name: string) => act(() => [...page.querySelectorAll("fieldset label")].find((l) => l.textContent!.trim() === name)!.querySelector("input")!.click());
const save = () =>
  act(async () => {
    page.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
    await new Promise((done) => setTimeout(done, 20));
  });

describe("Edit on Club choices", () => {
  it("opens with what Robotics says now, and Save sends both lines, the places and the Classes as she left them", async () => {
    edit("Robotics");
    expect([box(COPY.columns.about).value, box(COPY.columns.learns).value, box(COPY.columns.places).value]).toEqual(["Build small robots", "Motors and sensors", "30"]);
    expect(chips()).toEqual({ [COPY.everyClass]: false, "Class VI": true, "Class VII": true, "Class VIII": false });
    write(COPY.columns.about, "Build and drive small robots");
    write(COPY.columns.learns, "Simple code");
    write(COPY.columns.places, "24");
    tick("Class VI");
    tick("Class VIII");
    await save();
    expect(sent).toEqual([{ club: "Robotics", input: { about: "Build and drive small robots", learns: "Simple code", places: "24", everyClass: false, classes: ["VII", "VIII"] } }]);
    expect(page.querySelector("form")).toBeNull();
    expect(page.textContent).toContain(COPY.saved("Robotics"));
  });

  it("Music opens empty with Every Class ticked; unticking it brings the Classes to tick, and none ticked is refused", async () => {
    edit("Music");
    expect([box(COPY.columns.about).value, box(COPY.columns.learns).value, box(COPY.columns.places).value]).toEqual(["", "", ""]);
    expect(chips()).toEqual({ [COPY.everyClass]: true });
    tick(COPY.everyClass);
    expect(chips()).toEqual({ [COPY.everyClass]: false, "Class VI": false, "Class VII": false, "Class VIII": false });
    await save();
    expect(sent).toEqual([]);
    expect(page.querySelector("fieldset")!.textContent).toContain(E.noClass);
    tick("Class VII");
    await save();
    expect(sent[0]?.input).toMatchObject({ everyClass: false, classes: ["VII"] });
  });

  it("a pasted line of more than 300 characters stays whole in its box and is refused beside it", async () => {
    edit("Robotics");
    const long = "Children build robots. ".repeat(20);
    for (const label of [COPY.columns.about, COPY.columns.learns]) {
      // A box with a limit of its own would cut the end off without a word.
      expect(box(label).hasAttribute("maxlength"), label).toBe(false);
      write(label, long);
      await save();
      expect(box(label).value).toBe(long);
      expect(document.getElementById(box(label).getAttribute("aria-describedby")!.split(" ").find((id) => id.endsWith("error"))!)!.textContent).toContain(E.line);
      write(label, "Short");
    }
    expect(sent).toEqual([]);
  });
});
