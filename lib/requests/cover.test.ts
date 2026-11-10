import { describe, expect, it } from "vitest";
import {
  COVER_DAYS_AHEAD,
  COVER_WORDS,
  coverDayOk,
  coverHref,
  coversToday,
  coverWhen,
  goesToRegisterOnAccept,
  offersCover,
  opensRegister,
  registerHref,
} from "./cover";

/**
 * Cover (R8): asking a colleague to take a Section's attendance. When the
 * register offers it, which days may be asked, where it leads, and its
 * words. That it closes once the register is taken is requests_upkeep()'s,
 * proven in the tenant-isolation suite; that only a colleague may receive it
 * is send_request()'s.
 */

const TODAY = "2026-11-10";

describe("when the register offers it", () => {
  it("is today's register with someone not marked yet", () => {
    expect(offersCover(TODAY, TODAY, ["P", null])).toBe(true);
    expect(offersCover(TODAY, TODAY, ["P", "A"])).toBe(false);
    expect(offersCover(TODAY, TODAY, [])).toBe(false);
    expect(offersCover("2026-11-09", TODAY, [null])).toBe(false);
    expect(offersCover(null, TODAY, [null])).toBe(false);
  });
});

describe("which day may be asked", () => {
  it("is today or a day in the next two weeks, never one gone", () => {
    expect(coverDayOk(TODAY, TODAY)).toBe(true);
    expect(coverDayOk("2026-11-24", TODAY)).toBe(true);
    expect(COVER_DAYS_AHEAD).toBe(14);
    expect(coverDayOk("2026-11-25", TODAY)).toBe(false);
    expect(coverDayOk("2026-11-09", TODAY)).toBe(false);
    expect(coverDayOk("2026-02-30", TODAY)).toBe(false);
    expect(coverDayOk(undefined, TODAY)).toBe(false);
    expect(coverDayOk(["2026-11-10"], TODAY)).toBe(false);
  });
});

describe("where it leads", () => {
  it("opens New message as a cover request, and the register on its day", () => {
    expect(coverHref("dev-school", "sec-1", TODAY)).toBe("/dev-school/messages/new?register=sec-1&day=2026-11-10");
    expect(registerHref("dev-school", "sec-1", TODAY, TODAY)).toBe("/dev-school/sections/sec-1/attendance");
    expect(registerHref("dev-school", "sec-1", "2026-11-12", TODAY)).toBe("/dev-school/sections/sec-1/attendance");
    expect(registerHref("dev-school", "sec-1", "2026-11-09", TODAY)).toBe("/dev-school/sections/sec-1/attendance?day=2026-11-09");
  });
});

describe("its words", () => {
  it("says today, or the day in full", () => {
    expect(coverWhen(TODAY, TODAY)).toBe("today");
    expect(COVER_WORDS.title("4-A", TODAY, TODAY)).toBe("Take 4-A's attendance today");
    expect(COVER_WORDS.body("4-A", "2026-11-12", TODAY)).toBe("Could you take 4-A's attendance on Thursday, 12 November 2026?");
    expect(COVER_WORDS.conversation.closesByRegister("4-A", TODAY, TODAY)).toBe("Rahat closes this by itself once 4-A's register for today is taken.");
  });

  it("keeps a title within the 120 characters a request allows", () => {
    expect(COVER_WORDS.title("Nursery-Sunflower", "2026-11-12", TODAY).length).toBeLessThanOrEqual(120);
  });
});

describe("whoever said I'll do it (#718)", () => {
  const S = "aaaaaaaa-0000-4000-8000-00000000004a";
  it("offers the register to someone who takes it anyway, and to whoever took the cover on, on its day only", () => {
    expect(opensRegister({ takesIt: true, accepted: false, day: "2026-11-12", today: TODAY })).toBe(true);
    expect(opensRegister({ takesIt: false, accepted: false, day: TODAY, today: TODAY })).toBe(false);
    expect(opensRegister({ takesIt: false, accepted: true, day: TODAY, today: TODAY })).toBe(true);
    expect(opensRegister({ takesIt: false, accepted: true, day: "2026-11-12", today: TODAY })).toBe(false);
  });

  it("goes on to the register after I'll do it only when it opens at once", () => {
    expect(goesToRegisterOnAccept({ takesIt: false, day: TODAY, today: TODAY })).toBe(true);
    expect(goesToRegisterOnAccept({ takesIt: false, day: "2026-11-12", today: TODAY })).toBe(false);
    expect(goesToRegisterOnAccept({ takesIt: true, day: "2026-11-12", today: TODAY })).toBe(true);
  });

  it("reads registers_i_cover()'s rows for this Section today", () => {
    expect(coversToday([{ section_id: S, day: TODAY }], S, TODAY)).toBe(true);
    expect(coversToday([{ section_id: S, day: "2026-11-09" }], S, TODAY)).toBe(false);
    expect(coversToday([{ section_id: "other", day: TODAY }], S, TODAY)).toBe(false);
    expect(coversToday([], S, TODAY)).toBe(false);
  });

  it("says so in plain words, with no exclamation mark", () => {
    expect(COVER_WORDS.covering("4-A")).toBe(
      "You said you'd take 4-A's attendance today, so this register is open to you until the end of the day.",
    );
    expect(COVER_WORDS.conversation.opensOnTheDay("4-A", "2026-11-12", TODAY)).toBe("4-A's register opens to you on Thursday, 12 November 2026.");
    expect(COVER_WORDS.compose.toHint).not.toMatch(/!/);
  });
});
