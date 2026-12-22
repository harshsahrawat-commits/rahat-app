import { describe, expect, it } from "vitest";
import { askChoices, confirmLines, UNPLACED } from "./confirmation";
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
