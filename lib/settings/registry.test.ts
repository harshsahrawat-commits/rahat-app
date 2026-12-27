import { describe, expect, it } from "vitest";
import {
  CLASS_WORDS,
  EARLY_COLLECTION,
  DEFAULT_SETTINGS,
  SECTION_WORDS,
  SETTING_KEYS,
  isValidSettingValue,
  parseSettingInput,
  parsePtmTimesInput,
  settingsFromRows,
} from "./registry";

describe("the settings registry", () => {
  it("has the three settings step 3 builds, the Rahat bar's quiet hours, requests' two, substitution's three, late work's step, the notice period's three, a family's days after their child leaves (#1187), a long leave's plan, who may collect a child early, private visits to the medical room, the parent-teacher meeting times (audit F-286) and how homework comes back", () => {
    expect(SETTING_KEYS).toEqual([
      "term_for_class",
      "term_for_section",
      "pass_mark_percent",
      "quiet_hours",
      "parents_may_message",
      "standing_answer_hours",
      "cover_max_a_day",
      "cover_principal",
      "cover_order",
      "late_work_step_days",
      "staff_notice_days",
      "family_notice_days",
      "leaver_access_days",
      "family_leaver_access_days",
      "long_leave_plan_days",
      "early_collection",
      "private_visits_from_age",
      "progress_card_up_to",
      "ptm_times",
      "homework_hand_in",
      "next_year_sections_way",
      "bus_handover_class",
      "bus_phone",
    ]);
  });

  it("offers the school's own words from the architecture doc, part 3", () => {
    expect(CLASS_WORDS).toEqual(["Class", "Grade", "Standard"]);
    expect(SECTION_WORDS).toEqual(["Section", "Division"]);
  });

  it("defaults to Rahat's words, to no pass mark, to quiet hours from 9 pm to 6 am, to parents writing to any member of staff, to answers kept 36 hours, and to a substitute suggested twice a day at most, never the principal, those who know the class first, to late work moving up a step each school day, and to 30 days' notice from staff and from families, two days for a leaver and 90 for a family whose child has left (#1187), and to a plan for a leave of 15 days or more, to early collection off until the school names who may collect, to a family told of every visit to the medical room, to a progress card, once switched on, from Nursery to UKG, to no parent-teacher meeting times until the admin sets them, to finished homework handed in on paper in class, to keeping each Section together into next year, to a child up to Class 5 handed only to a named person off the bus, and to no transport number until the school gives one", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      termForClass: "Class",
      termForSection: "Section",
      passMarkPercent: null,
      quietHours: { from: "21:00", to: "06:00" },
      parentsMayMessage: "all_staff",
      standingAnswerHours: 36,
      coverMaxADay: 2,
      coverPrincipal: "never",
      coverOrder: "knows_the_class",
      lateWorkStepDays: 1,
      staffNoticeDays: 30,
      familyNoticeDays: 30,
      leaverAccessDays: 2,
      familyLeaverAccessDays: 90,
      longLeavePlanDays: 15,
      earlyCollection: null,
      privateVisitsFromAge: null,
      progressCardUpTo: 0,
      ptmTimes: null,
      homeworkHandIn: "in_class",
      nextYearSectionsWay: "keep_together",
      busHandoverClass: 5,
      busPhone: null,
    });
  });
});

describe("who may collect a child early (audit F-012 c, F-100 c)", () => {
  it("offers the parents only, the parents and the family's list, or the parents and the office's list, and nothing else", () => {
    expect(EARLY_COLLECTION).toEqual(["parents_only", "family_list", "office_list"]);
    for (const v of EARLY_COLLECTION) expect(isValidSettingValue("early_collection", v)).toBe(true);
    for (const v of ["anyone", "Parents only", "", null, 1, ["parents_only"]]) {
      expect(isValidSettingValue("early_collection", v), JSON.stringify(v)).toBe(false);
    }
  });

  it("reads as off until the school names who may collect, and as the school's choice once it does", () => {
    expect(settingsFromRows([]).earlyCollection).toBeNull();
    expect(settingsFromRows([{ key: "early_collection", value: "family_list" }]).earlyCollection).toBe("family_list");
    expect(settingsFromRows([{ key: "early_collection", value: "grandparents" }]).earlyCollection).toBeNull();
  });

  it("takes an empty choice as not named yet, which removes the row and turns early collection off", () => {
    expect(parseSettingInput("early_collection", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("early_collection", " office_list ")).toEqual({ ok: true, value: "office_list" });
    expect(parseSettingInput("early_collection", "everyone")).toEqual({ ok: false, reason: "not_an_option" });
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

  it("accepts parent-teacher meeting times only as a 24-hour start, 1 to 100 roll numbers a slot and 5 to 240 minutes a slot, and nothing else", () => {
    for (const v of [
      { from: "09:00", per_slot: 15, minutes: 60 },
      { minutes: 5, per_slot: 1, from: "00:00" },
      { from: "23:59", per_slot: 100, minutes: 240 },
    ]) {
      expect(isValidSettingValue("ptm_times", v), JSON.stringify(v)).toBe(true);
    }
    for (const v of [
      { from: "9:00", per_slot: 15, minutes: 60 },
      { from: "24:00", per_slot: 15, minutes: 60 },
      { from: "09:00", per_slot: 0, minutes: 60 },
      { from: "09:00", per_slot: 101, minutes: 60 },
      { from: "09:00", per_slot: 15.5, minutes: 60 },
      { from: "09:00", per_slot: "15", minutes: 60 },
      { from: "09:00", per_slot: 15, minutes: 4 },
      { from: "09:00", per_slot: 15, minutes: 241 },
      { from: "09:00", per_slot: 15 },
      { from: "09:00", per_slot: 15, minutes: 60, note: "x" },
      ["09:00", 15, 60],
      "09:00",
      null,
    ]) {
      expect(isValidSettingValue("ptm_times", v), JSON.stringify(v)).toBe(false);
    }
  });

  it("accepts whom parents may write to only as one of its two words", () => {
    for (const v of ["all_staff", "child_staff"]) expect(isValidSettingValue("parents_may_message", v)).toBe(true);
    for (const v of ["All staff", "everyone", "", null, 1, ["all_staff"]]) {
      expect(isValidSettingValue("parents_may_message", v), JSON.stringify(v)).toBe(false);
    }
  });

  it("accepts how homework comes back only as one of its two words", () => {
    for (const v of ["in_class", "online_too"]) expect(isValidSettingValue("homework_hand_in", v)).toBe(true);
    for (const v of ["online", "On paper", "", null, true, ["online_too"]]) {
      expect(isValidSettingValue("homework_hand_in", v), JSON.stringify(v)).toBe(false);
    }
  });

  it("accepts the standing-answer hours only as a whole number from 0 to 168", () => {
    for (const v of [0, 1, 36, 168]) expect(isValidSettingValue("standing_answer_hours", v)).toBe(true);
    for (const v of [-1, 169, 36.5, "36", null, Number.NaN]) {
      expect(isValidSettingValue("standing_answer_hours", v), String(v)).toBe(false);
    }
  });

  it("accepts cover's three settings only within their own values", () => {
    for (const v of [1, 2, 8]) expect(isValidSettingValue("cover_max_a_day", v)).toBe(true);
    for (const v of [0, 9, 2.5, "2", null, true]) {
      expect(isValidSettingValue("cover_max_a_day", v), String(v)).toBe(false);
    }
    expect(isValidSettingValue("cover_principal", "never")).toBe(true);
    expect(isValidSettingValue("cover_principal", "last")).toBe(true);
    expect(isValidSettingValue("cover_principal", "always")).toBe(false);
    expect(isValidSettingValue("cover_order", "knows_the_class")).toBe(true);
    expect(isValidSettingValue("cover_order", "fewest_covers")).toBe(true);
    expect(isValidSettingValue("cover_order", "never")).toBe(false);
  });

  it("accepts late work's step only as a whole number of school days from 1 to 5", () => {
    for (const v of [1, 2, 5]) expect(isValidSettingValue("late_work_step_days", v)).toBe(true);
    for (const v of [0, 6, 1.5, "2", null]) {
      expect(isValidSettingValue("late_work_step_days", v), String(v)).toBe(false);
    }
    expect(parseSettingInput("late_work_step_days", " 3 ")).toEqual({ ok: true, value: 3 });
    expect(parseSettingInput("late_work_step_days", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("late_work_step_days", "9")).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSettingInput("late_work_step_days", "two")).toEqual({ ok: false, reason: "not_a_whole_number" });
  });

  it("accepts the notice period only as whole days: up to 180 for staff, up to 60 for families, up to 14 for a leaver and up to 365 for a family whose child has left (#1187)", () => {
    for (const [key, top] of [
      ["staff_notice_days", 180],
      ["family_notice_days", 60],
      ["leaver_access_days", 14],
      ["family_leaver_access_days", 365],
    ] as const) {
      for (const v of [0, 2, top]) expect(isValidSettingValue(key, v), `${key} ${v}`).toBe(true);
      for (const v of [-1, top + 1, 1.5, "30", null]) expect(isValidSettingValue(key, v), `${key} ${String(v)}`).toBe(false);
      expect(parseSettingInput(key, " 0 ")).toEqual({ ok: true, value: 0 });
      // An empty box is Rahat's own number of days again.
      expect(parseSettingInput(key, "")).toEqual({ ok: true, value: null });
      expect(parseSettingInput(key, String(top + 1))).toEqual({ ok: false, reason: "out_of_range" });
      expect(parseSettingInput(key, "a month")).toEqual({ ok: false, reason: "not_a_whole_number" });
    }
  });

  it("accepts a long leave's plan only from 2 to 90 whole days, and an empty box is Rahat's 15 again", () => {
    for (const v of [2, 10, 15, 90]) expect(isValidSettingValue("long_leave_plan_days", v), String(v)).toBe(true);
    for (const v of [0, 1, 91, 10.5, "10", null]) expect(isValidSettingValue("long_leave_plan_days", v), String(v)).toBe(false);
    expect(parseSettingInput("long_leave_plan_days", " 10 ")).toEqual({ ok: true, value: 10 });
    expect(parseSettingInput("long_leave_plan_days", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("long_leave_plan_days", "1")).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSettingInput("long_leave_plan_days", "two weeks")).toEqual({ ok: false, reason: "not_a_whole_number" });
  });

  it("accepts private visits to the medical room only from a whole age of 10 to 18, and an empty box means none are private", () => {
    for (const v of [10, 13, 18]) expect(isValidSettingValue("private_visits_from_age", v), String(v)).toBe(true);
    for (const v of [0, 9, 19, 12.5, "13", null]) expect(isValidSettingValue("private_visits_from_age", v), String(v)).toBe(false);
    expect(parseSettingInput("private_visits_from_age", "13")).toEqual({ ok: true, value: 13 });
    expect(parseSettingInput("private_visits_from_age", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("private_visits_from_age", "9")).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSettingInput("private_visits_from_age", "Class 8")).toEqual({ ok: false, reason: "not_a_whole_number" });
  });

  it("takes the progress card up to UKG, Class 1 or Class 2 only, and an empty box is UKG again (audit F-162)", () => {
    for (const v of [0, 1, 2]) expect(isValidSettingValue("progress_card_up_to", v), String(v)).toBe(true);
    for (const v of [-1, 3, 1.5, "1", null]) expect(isValidSettingValue("progress_card_up_to", v), String(v)).toBe(false);
    expect(parseSettingInput("progress_card_up_to", " 2 ")).toEqual({ ok: true, value: 2 });
    expect(parseSettingInput("progress_card_up_to", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("progress_card_up_to", "3")).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSettingInput("progress_card_up_to", "UKG")).toEqual({ ok: false, reason: "not_a_whole_number" });
  });

  it("takes one of two ways to fill next year's Sections, keep together or spread by results, and no other", () => {
    for (const v of ["keep_together", "spread_by_results"]) expect(isValidSettingValue("next_year_sections_way", v), v).toBe(true);
    for (const v of ["mix_evenly", "", null, 1]) expect(isValidSettingValue("next_year_sections_way", v), String(v)).toBe(false);
  });

  it("accepts the last Class whose children are only handed to a named person off the bus from 0 to 12, and an empty box is Rahat's Class 5 again", () => {
    for (const v of [0, 1, 5, 12]) expect(isValidSettingValue("bus_handover_class", v), String(v)).toBe(true);
    for (const v of [-1, 13, 5.5, "5", null]) expect(isValidSettingValue("bus_handover_class", v), String(v)).toBe(false);
    expect(parseSettingInput("bus_handover_class", "3")).toEqual({ ok: true, value: 3 });
    expect(parseSettingInput("bus_handover_class", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("bus_handover_class", "13")).toEqual({ ok: false, reason: "out_of_range" });
  });

  it("accepts the school's transport number as digits only, a mobile or a landline with its city code, and an empty box is no number again", () => {
    for (const v of ["9811144444", "01123456789", "919811144444"]) expect(isValidSettingValue("bus_phone", v), v).toBe(true);
    for (const v of ["98111 44444", "+919811144444", "981114444", "1234567890123456", 9811144444, null]) expect(isValidSettingValue("bus_phone", v), String(v)).toBe(false);
    expect(parseSettingInput("bus_phone", " 9811144444 ")).toEqual({ ok: true, value: "9811144444" });
    expect(parseSettingInput("bus_phone", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("bus_phone", "ask the office")).toEqual({ ok: false, reason: "not_an_option" });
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
        { key: "parents_may_message", value: "child_staff" },
        { key: "standing_answer_hours", value: 0 },
        { key: "cover_max_a_day", value: 3 },
        { key: "cover_principal", value: "last" },
        { key: "cover_order", value: "fewest_covers" },
        { key: "late_work_step_days", value: 2 },
        { key: "staff_notice_days", value: 90 },
        { key: "family_notice_days", value: 60 },
        { key: "leaver_access_days", value: 0 },
        { key: "family_leaver_access_days", value: 30 },
        { key: "long_leave_plan_days", value: 10 },
        { key: "early_collection", value: "parents_only" },
        { key: "private_visits_from_age", value: 13 },
        { key: "progress_card_up_to", value: 2 },
        { key: "ptm_times", value: { from: "09:00", per_slot: 15, minutes: 60 } },
        { key: "homework_hand_in", value: "online_too" },
        { key: "next_year_sections_way", value: "spread_by_results" },
        { key: "bus_handover_class", value: 2 },
        { key: "bus_phone", value: "01123456789" },
      ]),
    ).toEqual({
      termForClass: "Grade",
      termForSection: "Division",
      passMarkPercent: 33,
      quietHours: { from: "20:00", to: "07:00" },
      parentsMayMessage: "child_staff",
      standingAnswerHours: 0,
      coverMaxADay: 3,
      coverPrincipal: "last",
      coverOrder: "fewest_covers",
      lateWorkStepDays: 2,
      staffNoticeDays: 90,
      familyNoticeDays: 60,
      leaverAccessDays: 0,
      familyLeaverAccessDays: 30,
      longLeavePlanDays: 10,
      earlyCollection: "parents_only",
      privateVisitsFromAge: 13,
      progressCardUpTo: 2,
      ptmTimes: { from: "09:00", per_slot: 15, minutes: 60 },
      homeworkHandIn: "online_too",
      nextYearSectionsWay: "spread_by_results",
      busHandoverClass: 2,
      busPhone: "01123456789",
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

  it("reads whom parents may write to, and the standing-answer hours, empty meaning Rahat's default", () => {
    expect(parseSettingInput("parents_may_message", "child_staff")).toEqual({ ok: true, value: "child_staff" });
    expect(parseSettingInput("parents_may_message", "everyone")).toEqual({ ok: false, reason: "not_an_option" });
    expect(parseSettingInput("standing_answer_hours", " 48 ")).toEqual({ ok: true, value: 48 });
    expect(parseSettingInput("standing_answer_hours", "0")).toEqual({ ok: true, value: 0 });
    expect(parseSettingInput("standing_answer_hours", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("standing_answer_hours", "1.5")).toEqual({ ok: false, reason: "not_a_whole_number" });
    expect(parseSettingInput("standing_answer_hours", "200")).toEqual({ ok: false, reason: "out_of_range" });
  });

  it("reads cover's settings, empty covers a day meaning Rahat's default", () => {
    expect(parseSettingInput("cover_max_a_day", " 3 ")).toEqual({ ok: true, value: 3 });
    expect(parseSettingInput("cover_max_a_day", "")).toEqual({ ok: true, value: null });
    expect(parseSettingInput("cover_max_a_day", "two")).toEqual({ ok: false, reason: "not_a_whole_number" });
    expect(parseSettingInput("cover_max_a_day", "9")).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSettingInput("cover_principal", "last")).toEqual({ ok: true, value: "last" });
    expect(parseSettingInput("cover_order", "fewest_covers")).toEqual({ ok: true, value: "fewest_covers" });
    expect(parseSettingInput("cover_order", "random")).toEqual({ ok: false, reason: "not_an_option" });
  });
});

describe("parent-teacher meeting times typed on the settings page", () => {
  it("reads Mrs Rao's 9:00, 15 roll numbers and 60 minutes as the school's times, and all three left empty as no times", () => {
    expect(parsePtmTimesInput({ from: "09:00", perSlot: " 15 ", minutes: "60" })).toEqual({ ok: true, value: { from: "09:00", per_slot: 15, minutes: 60 } });
    expect(parsePtmTimesInput({ from: "", perSlot: "", minutes: "" })).toEqual({ ok: true, value: null });
  });

  it("refuses a box left empty, a time that is not one, and numbers outside 1 to 100 roll numbers or 5 to 240 minutes, naming the box", () => {
    expect(parsePtmTimesInput({ from: "", perSlot: "15", minutes: "60" })).toEqual({ ok: false, field: "from", reason: "missing" });
    expect(parsePtmTimesInput({ from: "9 am", perSlot: "15", minutes: "60" })).toEqual({ ok: false, field: "from", reason: "not_a_time" });
    expect(parsePtmTimesInput({ from: "09:00", perSlot: "", minutes: "60" })).toEqual({ ok: false, field: "perSlot", reason: "missing" });
    expect(parsePtmTimesInput({ from: "09:00", perSlot: "fifteen", minutes: "60" })).toEqual({ ok: false, field: "perSlot", reason: "not_a_whole_number" });
    expect(parsePtmTimesInput({ from: "09:00", perSlot: "101", minutes: "60" })).toEqual({ ok: false, field: "perSlot", reason: "out_of_range" });
    expect(parsePtmTimesInput({ from: "09:00", perSlot: "15", minutes: "" })).toEqual({ ok: false, field: "minutes", reason: "missing" });
    expect(parsePtmTimesInput({ from: "09:00", perSlot: "15", minutes: "4" })).toEqual({ ok: false, field: "minutes", reason: "out_of_range" });
  });

  it("reads a stored row of times into the school's settings", () => {
    expect(settingsFromRows([{ key: "ptm_times", value: { from: "09:30", per_slot: 10, minutes: 45 } }]).ptmTimes).toEqual({ from: "09:30", per_slot: 10, minutes: 45 });
    expect(settingsFromRows([{ key: "ptm_times", value: { from: "09:30", per_slot: 0, minutes: 45 } }]).ptmTimes).toBeNull();
  });
});
