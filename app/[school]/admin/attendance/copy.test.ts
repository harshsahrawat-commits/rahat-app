// The sentence School set-up › Attendance rules shows beside a line that is
// below its board's (audit F-158: Rahat informs, never refuses).
import { describe, expect, it } from "vitest";
import { boardGap } from "@/lib/attendance-rules/setup";
import { DEFAULT_TERMS } from "@/lib/terms";
import { attendanceRulesCopy } from "./copy";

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
