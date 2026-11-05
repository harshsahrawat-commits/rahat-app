import { describe, expect, it } from "vitest";
import { isoWeekday, OFFER_KEY, offerEvidence, offerLine, offersNote, todaysOffers, type SkillOffer } from "./skill-offers";

const FRIDAY: SkillOffer = { key: "draft_notice+section_attendance|5", tools: ["draft_notice", "section_attendance"], weekday: 5, days: 3, outOf: 4 };
const EVERY_DAY: SkillOffer = { key: "mark_register+section_attendance|*", tools: ["mark_register", "section_attendance"], weekday: null, days: 14, outOf: 20 };
const MONDAY: SkillOffer = { key: "add_to_diary|1", tools: ["add_to_diary"], weekday: 1, days: 4, outOf: 4 };

describe("skill offers", () => {
  it("counts weekdays as the database does, Monday 1 to Sunday 7", () => {
    // 6 November 2026 is a Friday, 8 November a Sunday, 9 November a Monday.
    expect(isoWeekday("2026-11-06")).toBe(5);
    expect(isoWeekday("2026-11-08")).toBe(7);
    expect(isoWeekday("2026-11-09")).toBe(1);
  });

  it("offers a weekday's routine on its weekday, and an every-day one on any day", () => {
    const all = [FRIDAY, EVERY_DAY, MONDAY];
    expect(todaysOffers(all, "2026-11-06")).toEqual([FRIDAY, EVERY_DAY]);
    expect(todaysOffers(all, "2026-11-09")).toEqual([EVERY_DAY, MONDAY]);
    expect(todaysOffers(all, "2026-11-07")).toEqual([EVERY_DAY]);
  });

  it("says how often, in the person's words", () => {
    expect(offerEvidence(FRIDAY)).toBe("on 3 of the last 4 Fridays");
    expect(offerEvidence(EVERY_DAY)).toBe("on 14 of the last 20 days you used Rahat");
    expect(offerLine(MONDAY)).toBe("You did this the same way on 4 of the last 4 Mondays. Decline, and Rahat won't offer it again for four weeks.");
  });

  it("tells Rahat about today's offers only, with each one's key, and to offer only after doing the job", () => {
    expect(offersNote([])).toBeNull();
    const note = offersNote([FRIDAY])!;
    expect(note).toContain('- with draft_notice, section_attendance, on 3 of the last 4 Fridays (offer "draft_notice+section_attendance|5")');
    expect(note).toContain("Once you have proposed its last card, also propose keeping it as a skill with keep_as_skill, passing that offer");
    expect(note).toContain("in their words and never a tool's name");
    expect(note).toContain("Otherwise, say nothing about it.");
  });

  it("knows an offer's key as the database's check does", () => {
    for (const key of [FRIDAY.key, EVERY_DAY.key, MONDAY.key, "attendance.read+attendance.mark|7"]) expect(OFFER_KEY.test(key), key).toBe(true);
    for (const key of ["draft_notice|8", "draft_notice|", "Draft_notice|5", "draft_notice+|5", "draft notice|5", "|5"]) expect(OFFER_KEY.test(key), key).toBe(false);
  });
});
