// The notice period's words and sums (docs/leaving-plan.md, Part 1; the
// owner's checks 1 and 8, section 8): when a last day comes with less notice
// than the school asks for, said and never refused, and the items that tell
// the admin a notice waits and the principal that it was confirmed.

import { describe, expect, it } from "vitest";
import {
  NOTICE_WORDS,
  noticeConfirmedInfoItem,
  noticeDaysFor,
  noticeShortWords,
  noticeWaitingItem,
  previewKindNote,
  shortNotice,
  typedDayShortWords,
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

describe("when the admin types a last day on the staff form", () => {
  const rule = { today: "2026-12-20", days: 30 };

  it("Mr Khan's last day typed the day he resigns, with no notice given, is less than the school's 30 days' notice", () => {
    expect(typedDayShortWords({ typed: "2026-12-20", saved: null, givenOn: null, ...rule })).toBe("Less than the school's 30 days' notice");
  });

  it("a day typed for a notice given on Monday 2 November counts from that day", () => {
    expect(typedDayShortWords({ typed: "2026-12-31", saved: null, givenOn: "2026-11-02", ...rule })).toBeNull();
  });

  it("moving Mrs Gupta's saved last day from 31 December to 5 January says nothing about notice: she gave it long ago", () => {
    expect(typedDayShortWords({ typed: "2027-01-05", saved: "2026-12-31", givenOn: null, ...rule })).toBeNull();
  });

  it("a last day already past, typed to catch the records up, says nothing about notice", () => {
    expect(typedDayShortWords({ typed: "2026-11-30", saved: null, givenOn: null, ...rule })).toBeNull();
  });

  it("an empty box says nothing", () => {
    expect(typedDayShortWords({ typed: "", saved: null, givenOn: null, ...rule })).toBeNull();
  });
});

describe("each kind of staff can have its own notice days (Harsh, 5 December 2026, audit F-153)", () => {
  // Greenfield School asks its teachers for 60 days' notice; its office staff give the school's 30.
  const rule = { days: 30, byKind: { teacher: 60 } as Record<string, number> };

  it("Mrs Gupta, a teacher, giving notice on Monday 2 November for a last day of Thursday 31 December is told it is less than the school's 60 days' notice", () => {
    const days = noticeDaysFor(rule, "teacher");
    expect(days).toBe(60);
    expect(noticeShortWords({ lastDay: "2026-12-31", from: "2026-11-02", noticeDays: days })).toBe("Less than the school's 60 days' notice");
  });

  it("Mr Verma, in the office, giving the same notice hears nothing: his kind has no number of its own, so the school's 30 days hold", () => {
    const days = noticeDaysFor(rule, "office");
    expect(days).toBe(30);
    expect(noticeShortWords({ lastDay: "2026-12-31", from: "2026-11-02", noticeDays: days })).toBeNull();
  });

  it("a member of staff with no kind, or a school with no kind numbers, follows the school's number", () => {
    expect(noticeDaysFor(rule, null)).toBe(30);
    expect(noticeDaysFor({ days: 45 }, "teacher")).toBe(45);
  });

  it("a kind that asks for no notice never hears a day is short, even at a school that asks for 30", () => {
    const days = noticeDaysFor({ days: 30, byKind: { support: 0 } }, "support");
    expect(days).toBe(0);
    expect(noticeShortWords({ lastDay: "2026-11-03", from: "2026-11-02", noticeDays: days })).toBeNull();
  });

  // The list before Save is read by the database, which counts the kind still saved until Save (#1575 review).
  it("the admin changes Mrs Sharma from Office to Teacher and types her last day in the same edit: beside the list before Save she is told it counts the 30 days' notice saved now, and that Save counts the Teacher's 60, which can change who receives her work (#1575 review)", () => {
    expect(previewKindNote(rule, "office", "teacher")).toBe(
      "This list counts the 30 days' notice of the kind saved now. Save counts the 60 days' notice of the kind you chose, which can change who receives their work.",
    );
  });

  it("a kind changed to one that asks the same notice, or no change of kind, adds nothing beside the list (#1575 review)", () => {
    expect(previewKindNote(rule, "office", "support")).toBeNull();
    expect(previewKindNote(rule, "teacher", "teacher")).toBeNull();
    expect(previewKindNote(rule, null, "office")).toBeNull();
  });

  it("a kind with one day's notice is said in the singular beside the list (#1575 review)", () => {
    expect(previewKindNote({ days: 1, byKind: { teacher: 60 } }, "teacher", null)).toBe(
      "This list counts the 60 days' notice of the kind saved now. Save counts the 1 day's notice of the kind you chose, which can change who receives their work.",
    );
  });
});
