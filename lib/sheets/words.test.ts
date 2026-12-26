// The formula bar's name on a Rahat sheet (Harsh's rule of 8 December 2026:
// a label is one or two words, and what it needs to explain goes beside it).
// Read from the source, because vitest in this repository has no DOM.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHEET_WORDS } from "./words";

const grid = readFileSync(new URL("../../components/documents/sheet/SheetGrid.tsx", import.meta.url), "utf8");

describe("the formula bar on a sheet", () => {
  it("is named Cell contents, and a screen reader also hears that it takes a value or a formula starting with =", () => {
    expect(SHEET_WORDS.formulaBar).toBe("Cell contents");
    expect(SHEET_WORDS.formulaBarHint).toBe("A value, or a formula starting with =");
    expect(grid).toMatch(/<label htmlFor="sheet-formula-bar" className="sr-only">\s*\{sw\.formulaBar\}/);
    expect(grid).toMatch(/<span id="sheet-formula-bar-hint" className="sr-only">\s*\{sw\.formulaBarHint\}/);
    expect(grid).toMatch(/id="sheet-formula-bar"\s+aria-describedby="sheet-formula-bar-hint"/);
  });
});
