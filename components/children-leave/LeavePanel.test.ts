// Holds that a child's leave panel hands the spoken names in lib/children-leave/leave.ts to its buttons: a screen
// reader hears them only when the buttons carry them, and the shorter visible words ("Tell school", "Back today")
// alone do not say which child.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(path.join(__dirname, "LeavePanel.tsx"), "utf8");

describe("the buttons of a child's leave panel", () => {
  it("the button that opens the telling for Aarav is spoken as 'Tell school: Aarav will be away' or 'Record leave for Aarav', and its visible word is the opening word", () => {
    expect(SOURCE).toMatch(/aria-label=\{words\.openAria\(child\)\}[\s\S]{0,300}\{words\.open\}/);
  });

  it("the button that says Aarav is back is spoken as 'Back today: Aarav is back', and Take back on a whole leave keeps its own visible word", () => {
    expect(SOURCE).toMatch(/aria-label=\{kind === "whole" \? undefined : words\.isBackAria\(child\)\}/);
    expect(SOURCE).toMatch(/\{kind === "whole" \? words\.takeBack : words\.isBack\}/);
  });
});
