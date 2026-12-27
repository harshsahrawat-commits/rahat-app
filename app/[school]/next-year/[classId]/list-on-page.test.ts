// What a Class's list for next year draws beside or in place of its table (docs/school-architecture.md, part 8): the
// school's first Class, which nobody comes up to, can still be saved, and a list whose places are made counts no thirds.
// Part 84's first review of #2084 found both wrong with every test passing, so the two parts are drawn here as the page draws them.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { NextYearChild, SectionBalance } from "@/lib/school/next-year";
import { DEFAULT_TERMS } from "@/lib/terms";
import { nextYearCopy } from "../copy";
import ArrangeList from "./ArrangeList";
import Balance from "./Balance";

vi.mock("@/app/actions/next-year-sections", () => ({ saveNextYearList: vi.fn(), setNextYearPlaces: vi.fn() }));

const AARAV: NextYearChild = {
  studentId: "aarav", name: "Aarav Test", fromLabel: "3-A", repeating: false, outcome: "placed", toSectionId: "4a", filledBy: "kept_together",
  setByName: null, average: 80, marksOpen: true, marksHere: false, testsClosed: false, band: "top",
};
const list = (items: NextYearChild[], can: { canChange: boolean; canSave: boolean }) =>
  renderToStaticMarkup(
    createElement(ArrangeList, { school: "dev-school", classId: "c", yearId: "y", listId: "l", items, sections: [{ id: "4a", label: "4-A" }], repeating: [], terms: DEFAULT_TERMS, ...can }),
  );
/** The words on each button drawn. */
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""));

describe("the list of the school's first Class, which nobody comes up to", () => {
  it("whoever arranges Nursery reads that no child is on the list and has Save, and nothing to move", () => {
    const html = list([], { canChange: true, canSave: true });
    expect(html).toContain("No children are on this list now.");
    expect(buttons(html)).toEqual(["Save"]);
  });

  it("saved already, or only read by the principal, it has no button", () => {
    expect(buttons(list([], { canChange: true, canSave: false }))).toEqual([]);
    expect(buttons(list([], { canChange: false, canSave: false }))).toEqual([]);
  });

  it("a list with children has Move, Repeat, Leaving and Save", () => {
    expect(buttons(list([AARAV], { canChange: true, canSave: true }))).toEqual(["Move", "Repeat", "Leaving", "Save"]);
  });
});

describe("the new Sections beside the list", () => {
  const fiveA: SectionBalance = { id: "5a", label: "5-A", capacity: 40, children: 32, alreadyPlaced: 0, repeating: 0, overSeats: false, bands: { top: 0, middle: 0, bottom: 0, none: 0, closed: 0 } };
  const drawn = (done: boolean) => renderToStaticMarkup(createElement(Balance, { sections: [fiveA], done, copy: nextYearCopy(DEFAULT_TERMS) }));

  it("once the children have moved it says 5-A has 32 of 40, and no thirds, which would all read 0", () => {
    expect(drawn(true)).toContain(">32<");
    expect(drawn(true)).toContain("40");
    expect(drawn(true)).not.toMatch(/third/i);
  });

  it("while the list is open it counts the thirds", () => {
    expect(drawn(false)).toMatch(/Top third/);
  });
});
