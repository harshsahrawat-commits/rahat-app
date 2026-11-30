// The notice period's words and sums (docs/leaving-plan.md, Part 1; the
// owner's checks 1 and 8, section 8): when a last day comes with less notice
// than the school asks for, said and never refused, and the items that tell
// the admin a notice waits and the principal that it was confirmed.

import { describe, expect, it } from "vitest";
import {
  NOTICE_WORDS,
  noticeConfirmedInfoItem,
  noticeShortWords,
  noticeWaitingItem,
  shortNotice,
} from "./notice";

describe("check 1: Greenfield School asks for 30 days' notice; Mrs Gupta gives notice on Monday 2 November for a last day of Thursday 31 December, and the admin confirms it", () => {
  const gupta = {
    id: "n1",
    staffId: "s1",
    name: "Mrs Gupta",
    lastDay: "2026-12-31",
    note: "Moving to Jaipur.",
    givenAt: "2026-11-02T04:30:00Z",
  };

  it("a last day of Thursday 31 December, given on Monday 2 November, is not short of the school's 30 days", () => {
    expect(shortNotice({ lastDay: "2026-12-31", from: "2026-11-02", noticeDays: 30 })).toBe(false);
    expect(noticeShortWords({ lastDay: "2026-12-31", from: "2026-11-02", noticeDays: 30 })).toBeNull();
  });

  it("the admin's Waiting for you has one item to confirm Mrs Gupta's last day, opening her page in School set-up", () => {
    const item = noticeWaitingItem("greenfield", gupta);
    expect(item.what).toBe("Mrs Gupta gave notice: last day Thursday, 31 December 2026");
    expect(item.detail).toBe("Moving to Jaipur.");
    expect(item.arrivedOn).toBe("2026-11-02");
    expect(item.href).toBe("/greenfield/admin/staff/s1");
    expect(item.action).toBe("Confirm");
  });

  it("once the admin confirms it, the principal is told in For your information that Mrs Gupta leaves on Thursday 31 December", () => {
    const item = noticeConfirmedInfoItem("greenfield", { ...gupta, settledAt: "2026-11-03T06:00:00Z", settledLastDay: "2026-12-31" });
    expect(item.what).toBe("Mrs Gupta leaves the school: last day Thursday, 31 December 2026");
    expect(item.arrivedAt).toBe("2026-11-03T06:00:00Z");
  });
});

describe("check 8: Mr Khan resigns with immediate effect, and the admin records Monday 16 November as his last day that same day; the page says it is less than the school's 30 days' notice and still saves it", () => {
  it("a last day of Monday 16 November, recorded that day, is less than the school's 30 days' notice", () => {
    expect(shortNotice({ lastDay: "2026-11-16", from: "2026-11-16", noticeDays: 30 })).toBe(true);
    expect(noticeShortWords({ lastDay: "2026-11-16", from: "2026-11-16", noticeDays: 30 })).toBe("Less than the school's 30 days' notice");
  });
});

describe("how much notice is enough", () => {
  it("exactly the school's days is enough, and one day fewer is short", () => {
    expect(shortNotice({ lastDay: "2026-12-02", from: "2026-11-02", noticeDays: 30 })).toBe(false);
    expect(shortNotice({ lastDay: "2026-12-01", from: "2026-11-02", noticeDays: 30 })).toBe(true);
  });

  it("a school that asks for no notice never hears that a day is short", () => {
    expect(shortNotice({ lastDay: "2026-11-16", from: "2026-11-16", noticeDays: 0 })).toBe(false);
  });

  it("says one day's notice in the singular", () => {
    expect(NOTICE_WORDS.short(1)).toBe("Less than the school's 1 day's notice");
  });

  it("says nothing for a day that is not a real day yet", () => {
    expect(noticeShortWords({ lastDay: "", from: "2026-11-16", noticeDays: 30 })).toBeNull();
    expect(noticeShortWords({ lastDay: "2026-02-30", from: "2026-11-16", noticeDays: 30 })).toBeNull();
  });

  it("the admin's item without a note says when the notice was given", () => {
    expect(noticeWaitingItem("greenfield", { id: "n2", staffId: "s2", name: "Mr Khan", lastDay: "2026-11-16", note: null, givenAt: "2026-11-16T05:00:00Z" }).detail).toBe("Given on 16 November 2026");
  });
});
