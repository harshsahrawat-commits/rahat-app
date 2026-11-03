import { describe, expect, it } from "vitest";
import { cbseGrade, marksInWords, termMarks } from "./card-marks";

/**
 * A subject's marks and grade for a term (the owner's answers 3a and 4a of
 * 3 November 2026): the tests added up out of their total, an absence counted
 * as nothing and said, a test with no mark left out, and the grade from CBSE's
 * eight bands on the rounded percentage.
 */

const test = (obtained: number | null, maxMarks: number, absent = false) => ({ obtained, maxMarks, absent });

describe("termMarks and marksInWords", () => {
  it("adds the term's tests up, out of their total (the mock-up's Mathematics)", () => {
    const t = termMarks([test(17, 20), test(15, 20), test(66, 80)])!;
    expect(t).toMatchObject({ obtained: 98, max: 120, absences: 0 });
    expect(marksInWords(t)).toBe("98 / 120");
    expect(cbseGrade(t.percent)).toBe("A2");
  });

  it("counts a test the child missed as nothing out of its maximum, and says so", () => {
    const t = termMarks([test(17, 20), test(null, 20, true), test(66, 80)])!;
    expect(marksInWords(t)).toBe("83 / 120 (absent in 1 test)");
    expect(marksInWords(termMarks([test(null, 20, true), test(null, 20, true)])!)).toBe("0 / 40 (absent in 2 tests)");
  });

  it("leaves out a test with no mark for the child, and gives nothing when no test has one", () => {
    expect(marksInWords(termMarks([test(18, 20), test(null, 80)])!)).toBe("18 / 20");
    expect(termMarks([test(null, 80)])).toBeNull();
    expect(termMarks([])).toBeNull();
  });

  it("prints half marks as they are, never with trailing zeros", () => {
    expect(marksInWords(termMarks([test(17.5, 20), test(12.25, 20)])!)).toBe("29.75 / 40");
    expect(marksInWords(termMarks([test(0.1, 10), test(0.2, 10)])!)).toBe("0.3 / 20");
  });
});

describe("cbseGrade", () => {
  it("reads CBSE's eight bands from the lowest whole percentage of each", () => {
    const at = [100, 91, 90, 81, 80, 71, 70, 61, 60, 51, 50, 41, 40, 33, 32, 0].map(cbseGrade);
    expect(at).toEqual(["A1", "A1", "A2", "A2", "B1", "B1", "B2", "B2", "C1", "C1", "C2", "C2", "D", "D", "E", "E"]);
  });

  it("rounds the percentage to a whole number first", () => {
    expect(cbseGrade(90.5)).toBe("A1");
    expect(cbseGrade(90.49)).toBe("A2");
    expect(cbseGrade(32.5)).toBe("D");
    expect(cbseGrade(120)).toBe("A1");
    expect(cbseGrade(-5)).toBe("E");
  });
});
