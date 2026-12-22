import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { askChoices, confirmationBox, confirmLines, sessionBegun, UNPLACED } from "./confirmation";
import { studentsCopy } from "./copy";
import type { ClassRow } from "./read";

const section = (id: string, label: string) => ({ id, label, count: 40, ids: [] });
const classes: ClassRow[] = [
  { name: "Class 3", sections: [section("3a", "3-A")] },
  { name: "Class 4", sections: [section("4a", "4-A"), section("4b", "4-B"), section("4c", "4-C")] },
];
const row = (section_id: string | null, children: string[], not_confirmed: string[] = []) => ({ section_id, children, not_confirmed });
const NONE_YET = "In no Section yet";

describe("Who has not confirmed, on Mrs Gupta's Students page (office; the families plan, P5, check 6)", () => {
  it("lists each Section in the page's order with who has not confirmed, and the children in no Section yet last", () => {
    const lines = confirmLines(classes, [row(null, ["diya"], ["diya"]), row("4a", ["aarav", "kabir"], ["kabir"]), row("3a", ["riya"])], NONE_YET);
    expect(lines).toEqual([
      { key: "3a", label: "3-A", count: 1, open: [], klass: "Class 3" },
      { key: "4a", label: "4-A", count: 2, open: ["kabir"], klass: "Class 4" },
      { key: UNPLACED, label: NONE_YET, count: 1, open: ["diya"], klass: null },
    ]);
  });

  it("leaves out a Section the person does not admit children for, never calling it all confirmed", () => {
    expect(confirmLines(classes, [row("3a", ["riya"])], NONE_YET).map((l) => l.label)).toEqual(["3-A"]);
  });
});

describe("Whom Ask families can ask before a trip (reading 4: the school, a Class or a Section)", () => {
  it("offers all families, a Class with more than one Section, and each Section", () => {
    const lines = confirmLines(classes, [row("3a", ["riya"]), row("4a", ["aarav"]), row("4b", ["ishaan"])], NONE_YET);
    expect(askChoices(lines, "All families")).toEqual([
      { label: "All families", keys: ["3a", "4a", "4b"] },
      { label: "3-A", keys: ["3a"] },
      { label: "Class 4", keys: ["4a", "4b"] },
      { label: "4-A", keys: ["4a"] },
      { label: "4-B", keys: ["4b"] },
    ]);
  });

  it("offers one Section alone to someone who admits children for that Section only", () => {
    expect(askChoices(confirmLines(classes, [row("3a", ["riya"])], NONE_YET), "All families")).toEqual([{ label: "3-A", keys: ["3a"] }]);
  });
});

describe("The words of each line, before and after a new school's first session begins on 1 April 2027", () => {
  const w = studentsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).confirm;

  it("On 20 March the first session has not begun; from 1 April it has", () => {
    expect(sessionBegun("2027-04-01", "2027-03-20")).toBe(false);
    expect(sessionBegun("2027-04-01", "2027-04-01")).toBe(true);
    expect(sessionBegun(null, "2027-04-01")).toBe(false);
  });

  it("On 20 March, with nobody asked, the 320 children in no Section yet read 'nothing due now', never 'all 320 confirmed'", () => {
    expect(w.line(NONE_YET, 0, 320, false)).toBe("In no Section yet: nothing due now");
  });

  it("On 20 March, once Mrs Gupta has asked 40 families and three have not confirmed, the line says those three, never that the other 317 confirmed", () => {
    expect(w.line(NONE_YET, 3, 320, false)).toBe("In no Section yet: 3 asked, not confirmed");
  });

  it("From 1 April it says how many of the 320 have not confirmed, and 'all 320 confirmed' once they all have", () => {
    expect(w.line(NONE_YET, 320, 320, true)).toBe("In no Section yet: 320 of 320 not confirmed");
    expect(w.line(NONE_YET, 0, 320, true)).toBe("In no Section yet: all 320 confirmed");
  });
});

describe("The Confirmation box on a child's record", () => {
  const today = "2027-04-05";
  /** Kabir, at the school in 8-B, read by Mrs Gupta (office; admits children). */
  const kabir = { archived: false, leftOn: null, readsLastDay: true, placedToday: true, admits: true, today };

  it("Mrs Gupta sees it on Kabir's record, with 'Ask family'", () => {
    expect(confirmationBox(kabir)).toEqual({ shown: true, mayAsk: true });
  });

  it("A teacher who admits children for 4-A only sees it on Kabir's record in 8-B without 'Ask family'", () => {
    expect(confirmationBox({ ...kabir, admits: false })).toEqual({ shown: true, mayAsk: false });
  });

  it("On his last day it is still there; the day after, and on an archived record, it is gone, 'Ask family' with it", () => {
    expect(confirmationBox({ ...kabir, leftOn: "2027-04-05" })).toEqual({ shown: true, mayAsk: true });
    expect(confirmationBox({ ...kabir, leftOn: "2027-04-04" })).toEqual({ shown: false, mayAsk: false });
    expect(confirmationBox({ ...kabir, archived: true })).toEqual({ shown: false, mayAsk: false });
  });

  it("Someone who reads his family's details but not his last day sees it only while he is in a Section today", () => {
    expect(confirmationBox({ ...kabir, admits: false, readsLastDay: false }).shown).toBe(true);
    expect(confirmationBox({ ...kabir, admits: false, readsLastDay: false, placedToday: false }).shown).toBe(false);
  });

  it("A newcomer in no Section yet has it for whoever reads that he has no last day", () => {
    expect(confirmationBox({ ...kabir, placedToday: false }).shown).toBe(true);
  });
});
