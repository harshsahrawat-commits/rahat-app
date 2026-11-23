import { describe, expect, it } from "vitest";
import { carriedProposal, cbseProposal, checkRule, EMPTY_DRAFT, isCbse, sameDayIn, sitsBoardExam } from "./setup";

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

  it("never lets a board's rule for Classes 10 and 12 go under 75%", () => {
    expect(checkRule("board", draft("70"), at(10))).toMatchObject({ ok: false, reason: "board_floor" });
    expect(checkRule("board", draft("70"), at(12))).toMatchObject({ ok: false, reason: "board_floor" });
    // Another Class's board rule, or the school's own rule, may be lower.
    expect(checkRule("board", draft("70"), at(9)).ok).toBe(true);
    expect(checkRule("school", draft("70"), at(10)).ok).toBe(true);
  });

  it("keeps a school's own rule stricter than the board's beside it", () => {
    expect(checkRule("school", draft("75"), at(10, 75))).toMatchObject({ ok: false, reason: "not_stricter" });
    expect(checkRule("school", draft("80"), at(10, 75)).ok).toBe(true);
    expect(checkRule("board", draft("80"), at(10, 80))).toMatchObject({ ok: false, reason: "school_lower" });
    expect(checkRule("board", draft("75"), at(10, 80)).ok).toBe(true);
  });
});
