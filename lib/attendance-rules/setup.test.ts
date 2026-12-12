import { describe, expect, it } from "vitest";
import { boardGap, carriedProposal, classBoardGaps, cbseProposal, checkRule, EMPTY_DRAFT, isCbse, sameDayIn, sitsBoardExam } from "./setup";

const YEAR = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
const draft = (minPercent: string, countedUntil = "", closeDays = "5", source = "") => ({ minPercent, countedUntil, closeDays, source });

describe("what Rahat proposes", () => {
  it("knows a CBSE school from its board as typed, and nothing else", () => {
    expect(isCbse("CBSE")).toBe(true);
    expect(isCbse("cbse ")).toBe(true);
    expect(isCbse("Central Board of Secondary Education")).toBe(true);
    expect(isCbse("ICSE")).toBe(false);
    expect(isCbse("Board of Secondary Education, Rajasthan")).toBe(false);
    expect(isCbse(null)).toBe(false);
  });

  it("finds the Board's Classes by their number, never their name", () => {
    expect(sitsBoardExam(10)).toBe(true);
    expect(sitsBoardExam(12)).toBe(true);
    expect(sitsBoardExam(11)).toBe(false);
    expect(sitsBoardExam(null)).toBe(false);
  });

  it("finds the 1 January inside the school year", () => {
    expect(sameDayIn("01-01", YEAR)).toBe("2027-01-01");
    expect(sameDayIn("06-15", YEAR)).toBe("2026-06-15");
    // A year from January to December.
    expect(sameDayIn("01-01", { startsOn: "2026-01-05", endsOn: "2026-12-20" })).toBeNull();
    expect(sameDayIn("02-29", { startsOn: "2027-04-01", endsOn: "2028-03-31" })).toBe("2028-02-29");
    expect(sameDayIn("02-29", YEAR)).toBeNull();
  });

  it("proposes CBSE's rule for Classes 10 and 12 at a CBSE school, and only there", () => {
    expect(cbseProposal(10, "CBSE", YEAR)).toEqual({
      minPercent: "75",
      countedUntil: "2027-01-01",
      closeDays: "5",
      source: "CBSE circular of 4 August 2025",
    });
    expect(cbseProposal(12, "CBSE", YEAR)?.minPercent).toBe("75");
    expect(cbseProposal(9, "CBSE", YEAR)).toBeNull();
    expect(cbseProposal(10, "ICSE", YEAR)).toBeNull();
    expect(cbseProposal(10, null, YEAR)).toBeNull();
  });

  it("proposes last year's rule again, its day moved into this year", () => {
    const next = { startsOn: "2027-04-01", endsOn: "2028-03-31" };
    expect(carriedProposal({ minPercent: 80, countedUntil: "2027-01-01", closeDays: 4, source: "Our rulebook" }, next)).toEqual({
      minPercent: "80",
      countedUntil: "2028-01-01",
      closeDays: "4",
      source: "Our rulebook",
    });
    expect(carriedProposal({ minPercent: 75, countedUntil: null, closeDays: 5, source: null }, next)).toEqual({
      minPercent: "75",
      countedUntil: "",
      closeDays: "5",
      source: "",
    });
  });
});

describe("checking a rule as typed", () => {
  const at = (standardLevel: number | null, otherPercent: number | null = null) => ({ session: YEAR, standardLevel, otherPercent });

  it("takes a whole percentage, an optional day inside the year, a number of days for close, and a short source", () => {
    expect(checkRule("board", draft("75", "2027-01-01", "5", "  CBSE   circular "), at(10))).toEqual({
      ok: true,
      rule: { setBy: "board", minPercent: 75, countedUntil: "2027-01-01", closeDays: 5, source: "CBSE circular" },
    });
    expect(checkRule("school", draft("60", "", ""), at(4))).toEqual({
      ok: true,
      rule: { setBy: "school", minPercent: 60, countedUntil: null, closeDays: 5, source: null },
    });
    expect(checkRule("school", EMPTY_DRAFT, at(4))).toMatchObject({ ok: false, reason: "percent_missing", field: "value" });
    expect(checkRule("school", draft("74.5"), at(4))).toMatchObject({ ok: false, reason: "percent_wrong" });
    expect(checkRule("school", draft("0"), at(4))).toMatchObject({ ok: false, reason: "percent_wrong" });
    expect(checkRule("school", draft("101"), at(4))).toMatchObject({ ok: false, reason: "percent_wrong" });
    expect(checkRule("school", draft("75", "1 Jan"), at(4))).toMatchObject({ ok: false, reason: "until_wrong", field: "endsOn" });
    expect(checkRule("school", draft("75", "2027-02-30"), at(4))).toMatchObject({ ok: false, reason: "until_wrong" });
    expect(checkRule("school", draft("75", "2027-04-01"), at(4))).toMatchObject({ ok: false, reason: "until_outside" });
    expect(checkRule("school", draft("75", "", "61"), at(4))).toMatchObject({ ok: false, reason: "close_wrong", field: "capacity" });
    expect(checkRule("school", draft("75", "", "-1"), at(4))).toMatchObject({ ok: false, reason: "close_wrong" });
    expect(checkRule("school", draft("75", "", "5", "x".repeat(201)), at(4))).toMatchObject({ ok: false, reason: "source_too_long" });
    expect(checkRule("someone", draft("75"), at(4))).toMatchObject({ ok: false, reason: "kind" });
  });

  it("saves Class 10's own line at 70%, below CBSE's 75%: a board's rule never refuses (F-158, decided 5 December)", () => {
    // Mrs Rao (admin) sets Class 10's own line at 70%, below CBSE's 75%.
    expect(checkRule("school", draft("70"), at(10, 75))).toMatchObject({ ok: true, rule: { minPercent: 70 } });
    // The board's own line for Class 10 at 70% saves too.
    expect(checkRule("board", draft("70"), at(10)).ok).toBe(true);
    expect(checkRule("board", draft("70"), at(12, 80)).ok).toBe(true);
    // A school's own line equal to the board's, and a board's line above the school's own.
    expect(checkRule("school", draft("75"), at(10, 75)).ok).toBe(true);
    expect(checkRule("board", draft("85"), at(10, 80)).ok).toBe(true);
  });
});

describe("where a line is below the board's (F-158: Rahat informs, never refuses)", () => {
  it("tells Mrs Rao that Class 10's own line at 70% is below CBSE's 75%", () => {
    expect(boardGap({ setBy: "school", minPercent: 70, standardLevel: 10, board: "CBSE", boardPercent: 75 })).toEqual({
      kind: "board_asks",
      boardName: "CBSE",
      percent: 75,
      level: 10,
    });
  });

  it("says the same of the board's own line for Class 10 entered as 70%", () => {
    expect(boardGap({ setBy: "board", minPercent: 70, standardLevel: 10, board: "CBSE", boardPercent: null })).toEqual({
      kind: "board_asks",
      boardName: "CBSE",
      percent: 75,
      level: 10,
    });
    expect(boardGap({ setBy: "board", minPercent: 74, standardLevel: 12, board: "Central Board of Secondary Education", boardPercent: null })).toMatchObject({ level: 12 });
  });

  it("tells her a school's own line is below the board's line she recorded for the Class", () => {
    expect(boardGap({ setBy: "school", minPercent: 60, standardLevel: 7, board: "ICSE", boardPercent: 65 })).toEqual({
      kind: "below_board_rule",
      percent: 65,
    });
  });

  it("names the board's 80% Mrs Rao recorded for Class 10 before CBSE's 75%, when her school's own line is 70%", () => {
    expect(boardGap({ setBy: "school", minPercent: 70, standardLevel: 10, board: "CBSE", boardPercent: 80 })).toEqual({
      kind: "below_board_rule",
      percent: 80,
    });
  });

  it("says nothing of a line at or above the board's", () => {
    expect(boardGap({ setBy: "school", minPercent: 75, standardLevel: 10, board: "CBSE", boardPercent: 75 })).toBeNull();
    expect(boardGap({ setBy: "board", minPercent: 75, standardLevel: 10, board: "CBSE", boardPercent: null })).toBeNull();
    expect(boardGap({ setBy: "school", minPercent: 85, standardLevel: 10, board: "CBSE", boardPercent: 80 })).toBeNull();
    // A Class with no Board exam, at a school with no board line recorded.
    expect(boardGap({ setBy: "school", minPercent: 60, standardLevel: 9, board: "CBSE", boardPercent: null })).toBeNull();
    // Rahat knows CBSE's line only: another board's Class 10 is compared with the line recorded for it.
    expect(boardGap({ setBy: "board", minPercent: 70, standardLevel: 10, board: "ICSE", boardPercent: null })).toBeNull();
  });
});

describe("the rules page points out a line below its board's (D-1, audit F-158, check 2)", () => {
  it("Class 10's own line at 70% at a CBSE school: CBSE asks for 75% in Class 10", () => {
    expect(classBoardGaps({ standardLevel: 10, board: "CBSE", boardRule: null, schoolRule: { min_percent: 70 } })).toEqual({
      board: null,
      school: { kind: "board_asks", boardName: "CBSE", percent: 75, level: 10 },
    });
  });

  it("the board's own line for Class 10 entered as 70% gets the same sentence, and so does the school's line beside it", () => {
    const gaps = classBoardGaps({ standardLevel: 10, board: "CBSE", boardRule: { min_percent: 70 }, schoolRule: { min_percent: 70 } });
    expect(gaps.board).toEqual({ kind: "board_asks", boardName: "CBSE", percent: 75, level: 10 });
    expect(gaps.school).toEqual({ kind: "board_asks", boardName: "CBSE", percent: 75, level: 10 });
  });

  it("at a school with another board, a school's own 70% beside a recorded Board's rule of 80% is pointed out", () => {
    expect(classBoardGaps({ standardLevel: 7, board: "ICSE", boardRule: { min_percent: 80 }, schoolRule: { min_percent: 70 } })).toEqual({
      board: null,
      school: { kind: "below_board_rule", percent: 80 },
    });
  });

  it("lines at or above the board's, or not saved, carry nothing", () => {
    expect(classBoardGaps({ standardLevel: 10, board: "CBSE", boardRule: { min_percent: 75 }, schoolRule: { min_percent: 80 } })).toEqual({ board: null, school: null });
    expect(classBoardGaps({ standardLevel: 10, board: "CBSE", boardRule: null, schoolRule: null })).toEqual({ board: null, school: null });
  });
});
