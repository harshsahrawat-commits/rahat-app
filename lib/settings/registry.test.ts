import { describe, expect, it } from "vitest";
import {
  CLASS_WORDS,
  DEFAULT_SETTINGS,
  SECTION_WORDS,
  SETTING_KEYS,
  isValidSettingValue,
  parseSettingInput,
  settingsFromRows,
} from "./registry";

describe("the settings registry", () => {
  it("has the three settings step 3 builds, and the Rahat bar's quiet hours", () => {
    expect(SETTING_KEYS).toEqual(["term_for_class", "term_for_section", "pass_mark_percent", "quiet_hours"]);
  });

  it("offers the school's own words from the architecture doc, part 3", () => {
    expect(CLASS_WORDS).toEqual(["Class", "Grade", "Standard"]);
    expect(SECTION_WORDS).toEqual(["Section", "Division"]);
  });

  it("defaults to Rahat's words, to no pass mark, and to quiet hours from 9 pm to 6 am", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      termForClass: "Class",
      termForSection: "Section",
      passMarkPercent: null,
      quietHours: { from: "21:00", to: "06:00" },
    });
  });
});

describe("isValidSettingValue (the same rule as school_setting_is_valid)", () => {
  it("accepts each word only for its own setting", () => {
    for (const w of CLASS_WORDS) {
      expect(isValidSettingValue("term_for_class", w)).toBe(true);
      expect(isValidSettingValue("term_for_section", w)).toBe(false);
    }
    for (const w of SECTION_WORDS) {
      expect(isValidSettingValue("term_for_section", w)).toBe(true);
      expect(isValidSettingValue("term_for_class", w)).toBe(false);
    }
  });

  it("is exact about the words: no other spelling or case", () => {
    for (const v of ["class", "CLASS", " Class", "Form", "", null, 1]) {
      expect(isValidSettingValue("term_for_class", v), String(v)).toBe(false);
    }
  });

  it("accepts a pass mark only as a whole number from 1 to 100", () => {
    for (const v of [1, 33, 40, 100]) expect(isValidSettingValue("pass_mark_percent", v)).toBe(true);
    for (const v of [0, 101, 33.5, -1, "33", null, Number.NaN]) {
      expect(isValidSettingValue("pass_mark_percent", v), String(v)).toBe(false);
    }
  });

  it("accepts quiet hours only as two different 24-hour times, from and to, and nothing else", () => {
    for (const v of [
      { from: "21:00", to: "06:00" },
      { from: "13:30", to: "14:00" },
      { to: "07:00", from: "00:00" },
      { from: "23:59", to: "00:00" },
    ]) {
      expect(isValidSettingValue("quiet_hours", v), JSON.stringify(v)).toBe(true);
    }
    for (const v of [
      { from: "21:00", to: "21:00" },
      { from: "24:00", to: "06:00" },
      { from: "9:00", to: "06:00" },
      { from: "21:00", to: "6 am" },
      { from: "21:00" },
      { from: "21:00", to: "06:00", note: "x" },
      { from: 21, to: 6 },
      ["21:00", "06:00"],
      "21:00-06:00",
      null,
    ]) {
      expect(isValidSettingValue("quiet_hours", v), JSON.stringify(v)).toBe(false);
    }
  });

  it("refuses a setting it does not know", () => {
    expect(isValidSettingValue("colour", "red")).toBe(false);
  });
});

describe("settingsFromRows", () => {
  it("reads the defaults when the school has chosen nothing", () => {
    expect(settingsFromRows([])).toEqual(DEFAULT_SETTINGS);
  });

  it("reads each chosen value", () => {
    expect(
      settingsFromRows([
        { key: "term_for_class", value: "Grade" },
        { key: "term_for_section", value: "Division" },
        { key: "pass_mark_percent", value: 33 },
        { key: "quiet_hours", value: { from: "20:00", to: "07:00" } },
      ]),
    ).toEqual({
      termForClass: "Grade",
      termForSection: "Division",
      passMarkPercent: 33,
      quietHours: { from: "20:00", to: "07:00" },
    });
  });

  it("ignores a row it cannot use rather than showing it", () => {
    expect(
      settingsFromRows([
        { key: "term_for_class", value: "Form" },
        { key: "pass_mark_percent", value: 250 },
        { key: "something_new", value: true },
      ]),
    ).toEqual(DEFAULT_SETTINGS);
  });
});

describe("parseSettingInput", () => {
  it("takes one of the offered words", () => {
    expect(parseSettingInput("term_for_class", "Standard")).toEqual({ ok: true, value: "Standard" });
    expect(parseSettingInput("term_for_section", " Division ")).toEqual({ ok: true, value: "Division" });
    expect(parseSettingInput("term_for_section", "Batch")).toEqual({ ok: false, reason: "not_an_option" });
  });

  it("reads a pass mark typed with or without a percent sign", () => {
    expect(parseSettingInput("pass_mark_percent", "33")).toEqual({ ok: true, value: 33 });
    expect(parseSettingInput("pass_mark_percent", " 40% ")).toEqual({ ok: true, value: 40 });
  });

  it("treats an empty pass mark as no pass mark", () => {
    expect(parseSettingInput("pass_mark_percent", "  ")).toEqual({ ok: true, value: null });
  });

  it("refuses a pass mark that is not a whole number from 1 to 100", () => {
    expect(parseSettingInput("pass_mark_percent", "33.5")).toEqual({ ok: false, reason: "not_a_whole_number" });
    expect(parseSettingInput("pass_mark_percent", "abc")).toEqual({ ok: false, reason: "not_a_whole_number" });
    expect(parseSettingInput("pass_mark_percent", "-5")).toEqual({ ok: false, reason: "not_a_whole_number" });
    expect(parseSettingInput("pass_mark_percent", "0")).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSettingInput("pass_mark_percent", "101")).toEqual({ ok: false, reason: "out_of_range" });
  });
});
