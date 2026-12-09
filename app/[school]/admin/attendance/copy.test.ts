import { describe, expect, it } from "vitest";
import { boardGap } from "@/lib/attendance-rules/setup";
import { DEFAULT_TERMS } from "@/lib/terms";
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


describe("a line below the board's, as School set-up says it (F-158)", () => {
  const c = attendanceRulesCopy(DEFAULT_TERMS);

  it("tells Mrs Rao (admin) that Class 10's own line at 70% is below CBSE's 75%", () => {
    const gap = boardGap({ setBy: "school", minPercent: 70, standardLevel: 10, board: "CBSE", boardPercent: 75 });
    expect(gap && c.belowBoard(gap)).toBe("CBSE asks for 75% in Class 10, so this line is below the board's.");
  });

  it("says the same when she enters the board's own line for Class 10 as 70%", () => {
    const gap = boardGap({ setBy: "board", minPercent: 70, standardLevel: 10, board: "CBSE", boardPercent: null });
    expect(gap && c.belowBoard(gap)).toBe("CBSE asks for 75% in Class 10, so this line is below the board's.");
  });

  it("names the board's line she recorded when her school's own line is lower than it", () => {
    const gap = boardGap({ setBy: "school", minPercent: 60, standardLevel: 7, board: "ICSE", boardPercent: 65 });
    expect(gap && c.belowBoard(gap)).toBe("The Board's rule for this Class is 65%, so this line is below the board's.");
  });
});
