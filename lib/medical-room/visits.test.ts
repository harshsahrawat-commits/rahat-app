import { describe, expect, it } from "vitest";
import { dayCount, dayInIndia, daysAround, dayShown, endingElsewhere, endingLine, familyLine, finishedByLine, momentOn, REASON_WORDS, reasonLine, VISIT_REASONS } from "./visits";

// 22 December 2026 in India; 10:40 there is 05:10 UTC.
const TODAY = "2026-12-22";
const CAME = "2026-12-22T05:10:00+00:00";

describe("a child's visit to the medical room, in words", () => {
  it("Aarav's headache reads as Headache, and an injury with what happened after it", () => {
    expect(reasonLine("headache", null)).toBe("Headache");
    expect(reasonLine("injury", " fell in the corridor ")).toBe("Injury: fell in the corridor");
  });

  it("a visit for another reason reads as what the nurse wrote, never as Other alone", () => {
    expect(reasonLine("other", "Lens fell out of his glasses")).toBe("Lens fell out of his glasses");
  });

  it("every reason the nurse can tap has its words, in two words at most", () => {
    for (const r of VISIT_REASONS) expect(REASON_WORDS[r].split(" ").length, r).toBeLessThanOrEqual(2);
  });

  it("Kabir with a fever is still in the medical room, then sent home at 11:40", () => {
    const kabir = { came_at: CAME, outcome: null, left_at: null };
    expect(endingLine(kabir, TODAY)).toBe("Still in the medical room");
    expect(endingElsewhere(kabir, TODAY)).toBe("Not yet marked as back in class or sent home");
    expect(endingLine({ ...kabir, outcome: "sent_home", left_at: "2026-12-22T06:10:00+00:00" }, TODAY)).toBe("Sent home, 11:40 am");
  });

  it("a visit of yesterday that nobody finished says so, not that he is still there", () => {
    expect(endingLine({ came_at: "2026-12-21T05:10:00+00:00", outcome: null, left_at: null }, TODAY)).toBe("Not finished");
  });

  it("a visit written later without the time he left names no time", () => {
    expect(endingLine({ came_at: CAME, outcome: "back_to_class", left_at: null }, TODAY)).toBe("Back to class");
  });

  it("a visit kept from the family says so to the staff, and what the family is told once he is sent home", () => {
    const kept = { told_family: false, outcome: "back_to_class", in_error_at: null };
    expect(familyLine(kept)).toBe("Not told to the family");
    expect(familyLine({ ...kept, outcome: "sent_home" })).toBe("The family is told without the reason");
    expect(familyLine({ ...kept, told_family: true })).toBeNull();
  });

  it("a private visit marked as a wrong entry still says the family never heard of it; one that sent him home says they know it was a mistake, not the reason, since the Class teacher's line sends her here for it (review of #2016)", () => {
    const wrong = { told_family: false, outcome: "back_to_class", in_error_at: CAME };
    expect(familyLine(wrong)).toBe("Not told to the family");
    expect(familyLine({ ...wrong, outcome: null })).toBe("Not told to the family");
    expect(familyLine({ ...wrong, outcome: "sent_home" })).toBe("The family knows it was a mistake, not the reason");
    expect(familyLine({ ...wrong, told_family: true })).toBeNull();
  });

  it("a visit Ms Joseph wrote and Ms Thomas finished names both; one she finished herself names her once", () => {
    expect(finishedByLine({ written_by_name: "Ms Joseph", finished_by_name: "Ms Thomas" })).toBe("Finished by Ms Thomas");
    expect(finishedByLine({ written_by_name: "Ms Joseph", finished_by_name: "Ms Joseph" })).toBeNull();
    expect(finishedByLine({ written_by_name: "Ms Joseph", finished_by_name: null })).toBeNull();
  });

  it("a day counts its visits without the wrong entries", () => {
    const v = (outcome: string | null, in_error_at: string | null = null) => ({ outcome, in_error_at });
    expect(dayCount([])).toBe("No visits");
    expect(dayCount([v(null, CAME)])).toBe("No visits");
    expect(dayCount([v("back_to_class")])).toBe("1 visit");
    expect(dayCount([v(null), v("sent_home"), v("back_to_class"), v("sent_home", CAME)])).toBe("3 visits, 1 not finished, 1 sent home");
  });
});

describe("the days and times of the Medical room page", () => {
  it("10:40 typed today is 10:40 in India, no time is none, and 25:00 is refused", () => {
    expect(new Date(momentOn(TODAY, "10:40")!).toISOString()).toBe("2026-12-22T05:10:00.000Z");
    expect(momentOn(TODAY, "")).toBeNull();
    expect(momentOn(TODAY, null)).toBeNull();
    expect(momentOn(TODAY, "25:00")).toBeUndefined();
    expect(momentOn(TODAY, "10:40 am")).toBeUndefined();
  });

  it("a late evening in India belongs to that day, not the next", () => {
    expect(dayInIndia("2026-12-22T18:20:00Z")).toBe("2026-12-22");
    expect(dayInIndia("2026-12-22T18:40:00Z")).toBe("2026-12-23");
  });

  it("shows the day asked for once it has come, and today for tomorrow or a day that does not exist", () => {
    expect(dayShown("2026-12-18", TODAY)).toBe("2026-12-18");
    expect(dayShown("2026-12-23", TODAY)).toBe(TODAY);
    expect(dayShown("2026-02-30", TODAY)).toBe(TODAY);
    expect(dayShown(undefined, TODAY)).toBe(TODAY);
    expect(daysAround(TODAY, TODAY)).toEqual({ before: "2026-12-21", after: null });
    expect(daysAround("2026-12-21", TODAY)).toEqual({ before: "2026-12-20", after: TODAY });
  });
});
