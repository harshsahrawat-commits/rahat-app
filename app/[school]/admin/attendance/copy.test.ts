import { describe, expect, it } from "vitest";
import { attendanceRulesCopy } from "./copy";

/**
 * The Attendance rules buttons say one or two words on the screen, so what a
 * screen reader says for each of them must begin with those same words and
 * name the Class it is for: the buttons repeat down the list, one for every
 * Class.
 */
describe("the Attendance rules buttons, as a screen reader says them", () => {
  const c = attendanceRulesCopy();

  it("says 'Set rule' for the Board's rule and 'Add rule' for the school's own, then the Class and which rule", () => {
    expect(c.set.board).toBe("Set rule");
    expect(c.set.school).toBe("Add rule");
    expect(c.setLabel("board", "Class 10")).toBe("Set rule for Class 10: Board's rule");
    expect(c.setLabel("school", "Class 10")).toBe("Add rule for Class 10: school's own rule");
  });

  it("says 'Use CBSE' and 'Use again' first, then the Class", () => {
    expect(c.proposals.cbseUse).toBe("Use CBSE");
    expect(c.proposals.cbseUseLabel("Class 10").startsWith(c.proposals.cbseUse)).toBe(true);
    expect(c.proposals.cbseUseLabel("Class 10")).toContain("Class 10");
    expect(c.proposals.carriedUse).toBe("Use again");
    for (const kind of ["board", "school"] as const) {
      const label = c.proposals.carriedUseLabel(kind, "Class 10");
      expect(label.startsWith(c.proposals.carriedUse)).toBe(true);
      expect(label).toContain("Class 10");
    }
  });
});
