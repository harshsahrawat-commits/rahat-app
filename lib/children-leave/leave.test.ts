import { describe, expect, it } from "vitest";
import {
  CHILD_LEAVE_WORDS,
  awayOn,
  checkReason,
  checkTelling,
  fieldOf,
  isLeaveHint,
  leaveDays,
  leaveLines,
  leaveRefusal,
  leaveStanding,
  leavesAfterLastDay,
  leavesInOrder,
  reasonGivenBy,
  reasonWords,
  takeBackKind,
  takenBackBy,
  toldLine,
  waitsForReason,
  type ChildLeave,
} from "./leave";
import { leaveReasonWaiting } from "@/lib/waiting/leave-reason-items";

/**
 * The shared words and rules of a child's leave (docs/children-leave.md):
 * how the days read, where a leave stands, what taking it back does, the
 * checks before the database is asked, a reason given later, and the
 * database's refusals in words.
 */

const TODAY = "2026-11-19";

const leave = (over: Partial<ChildLeave> = {}): ChildLeave => ({
  id: "l1",
  startsOn: "2026-11-20",
  endsOn: "2026-11-22",
  endsOnWas: null,
  reason: "family",
  note: "A wedding in Jaipur",
  reasonGivenAt: null,
  reasonGivenSource: null,
  reasonGivenByName: null,
  reasonNote: null,
  source: "family",
  toldByName: "Sunita Mehta",
  toldByMe: true,
  toldAt: "2026-11-19T13:00:00Z",
  withdrawnAt: null,
  shortenedAt: null,
  takenBackSource: null,
  takenBackByName: null,
  ...over,
});

describe("the days in words", () => {
  it("names one day, days in one month, across months and across years", () => {
    expect(leaveDays("2026-11-20", "2026-11-20")).toBe("20 November");
    expect(leaveDays("2026-11-20", "2026-11-22")).toBe("20 to 22 November");
    expect(leaveDays("2026-11-28", "2026-12-02")).toBe("28 November to 2 December");
    expect(leaveDays("2026-12-30", "2027-01-02")).toBe("30 December 2026 to 2 January 2027");
  });

  it("falls back to the stored text for a day that is not one", () => {
    expect(leaveDays("soon", "later")).toBe("soon to later");
  });
});

describe("where a leave stands and what taking it back does", () => {
  it("is coming before its first day, and the whole of it is taken back", () => {
    expect(leaveStanding(leave(), TODAY)).toBe("coming");
    expect(takeBackKind(leave(), TODAY)).toBe("whole");
    expect(awayOn(leave(), TODAY)).toBe(false);
  });

  it("is taken back whole on its first day too, as the database does", () => {
    expect(leaveStanding(leave(), "2026-11-20")).toBe("now");
    expect(takeBackKind(leave(), "2026-11-20")).toBe("whole");
    expect(awayOn(leave(), "2026-11-20")).toBe(true);
  });

  it("once begun, only the days still to come: the child is back", () => {
    expect(takeBackKind(leave(), "2026-11-21")).toBe("back");
    expect(takeBackKind(leave(), "2026-11-22")).toBe("back");
  });

  it("offers nothing once it is over or taken back", () => {
    expect(leaveStanding(leave(), "2026-11-23")).toBe("over");
    expect(takeBackKind(leave(), "2026-11-23")).toBeNull();
    const gone = leave({ withdrawnAt: "2026-11-19T14:00:00Z" });
    expect(leaveStanding(gone, TODAY)).toBe("taken_back");
    expect(takeBackKind(gone, TODAY)).toBeNull();
    expect(awayOn(gone, "2026-11-21")).toBe(false);
  });
});

describe("a telling, checked before the database is asked", () => {
  const good = { startsOn: "2026-11-20", endsOn: "2026-11-22", reason: "family", words: "  A wedding  " };

  it("passes a telling with its words trimmed, and none as null", () => {
    expect(checkTelling(good, TODAY)).toEqual({ ok: true, telling: { startsOn: "2026-11-20", endsOn: "2026-11-22", reason: "family", words: "A wedding" } });
    expect(checkTelling({ ...good, words: " " }, TODAY)).toMatchObject({ ok: true, telling: { words: null } });
    expect(checkTelling({ ...good, startsOn: TODAY, endsOn: TODAY }, TODAY).ok).toBe(true);
  });

  it("refuses a day gone and a last day before the first, marking the day that is wrong, and sets no limit of its own on how far ahead or how long", () => {
    const first = { ok: false, hint: "child_leave_when", field: "startsOn" };
    const last = { ok: false, hint: "child_leave_when", field: "endsOn" };
    expect(checkTelling({ ...good, startsOn: "2026-11-18" }, TODAY)).toEqual(first);
    expect(checkTelling({ ...good, endsOn: "2026-11-19" }, TODAY)).toEqual(last);
    // The school year bounds a leave, and the database says so (child_leave_year): Rahat itself has no 60 or 30 days.
    expect(checkTelling({ ...good, startsOn: "2027-03-01", endsOn: "2027-03-31" }, TODAY).ok).toBe(true);
    expect(checkTelling({ ...good, endsOn: "2027-01-31" }, TODAY).ok).toBe(true);
    expect(checkTelling({ ...good, startsOn: "20 November" }, TODAY)).toEqual(first);
    // A day no calendar holds, as a browser can hand over a year of five digits.
    expect(checkTelling({ ...good, startsOn: "20261-11-20" }, TODAY)).toEqual(first);
    expect(checkTelling({ ...good, endsOn: undefined }, TODAY)).toEqual(last);
  });

  it("needs a reason for a leave told ahead, and lets one that starts today give it later", () => {
    const needed = { ok: false, hint: "child_leave_reason", field: "reason" };
    expect(checkTelling({ ...good, reason: "" }, TODAY)).toEqual(needed);
    expect(checkTelling({ ...good, reason: null }, TODAY)).toEqual(needed);
    expect(checkTelling({ ...good, startsOn: TODAY, reason: "" }, TODAY)).toEqual({
      ok: true,
      telling: { startsOn: TODAY, endsOn: "2026-11-22", reason: null, words: "A wedding" },
    });
    expect(checkTelling({ ...good, startsOn: TODAY, reason: null, words: "" }, TODAY)).toMatchObject({ ok: true, telling: { reason: null, words: null } });
    // Today's leave may still give a reason that is no reason: that is refused, not taken as none.
    expect(checkTelling({ ...good, startsOn: TODAY, reason: "present" }, TODAY)).toEqual(needed);
  });

  it("needs one of the four reasons, words for Other, and at most 500 characters", () => {
    expect(checkTelling({ ...good, reason: "present" }, TODAY)).toEqual({ ok: false, hint: "child_leave_reason", field: "reason" });
    expect(checkTelling({ ...good, reason: "other", words: "" }, TODAY)).toEqual({ ok: false, hint: "child_leave_say_why", field: "words" });
    expect(checkTelling({ ...good, words: "x".repeat(501) }, TODAY)).toEqual({ ok: false, hint: "child_leave_note", field: "words" });
    expect(checkTelling({ ...good, words: "x".repeat(500) }, TODAY).ok).toBe(true);
  });
});

describe("a reason given later", () => {
  it("needs one of the four, words for Other, and at most 500 characters", () => {
    expect(checkReason({ reason: "unwell", words: "  Fever since last night " })).toEqual({ ok: true, reason: "unwell", words: "Fever since last night" });
    expect(checkReason({ reason: "unwell", words: "" })).toEqual({ ok: true, reason: "unwell", words: null });
    expect(checkReason({ reason: "", words: "" })).toEqual({ ok: false, hint: "child_leave_reason", field: "reason" });
    expect(checkReason({ reason: "other", words: " " })).toEqual({ ok: false, hint: "child_leave_say_why", field: "words" });
    expect(checkReason({ reason: "family", words: "x".repeat(501) })).toEqual({ ok: false, hint: "child_leave_note", field: "words" });
  });

  it("reads 'Reason not given yet' until it comes, then says who gave it", () => {
    const waiting = leave({ startsOn: TODAY, reason: null, note: null });
    expect(waitsForReason(waiting)).toBe(true);
    expect(waitsForReason({ ...waiting, withdrawnAt: "2026-11-19T14:00:00Z" })).toBe(false);
    expect(reasonWords(null)).toBe("Reason not given yet");
    expect(leaveLines(waiting, "family").detail).toEqual(["Reason not given yet", "Told by you"]);
    const given = leave({ reason: "unwell", reasonGivenAt: "2026-11-19T15:00:00Z", reasonGivenSource: "school", reasonGivenByName: "Ritu Sharma", reasonNote: "Called at 9" });
    expect(leaveLines(given, "family").detail).toEqual(["Unwell", "Told by you", "Reason given later by the school (Ritu Sharma)"]);
    expect(leaveLines(given, "school").detail.at(-1)).toBe("Reason given later by Ritu Sharma");
    expect(reasonGivenBy({ reasonGivenSource: "family", reasonGivenByName: null }, "school")).toBe("the family");
  });

  it("says 'you' on the staff side when the reader gave the reason or took the leave back (#965)", () => {
    const l = leave({ reason: "unwell", reasonGivenAt: "2026-11-19T15:00:00Z", reasonGivenSource: "school", reasonGivenByName: "Ritu Sharma", withdrawnAt: "2026-11-19T16:00:00Z", takenBackSource: "school", takenBackByName: "Ritu Sharma" });
    expect(leaveLines({ ...l, reasonGivenByMe: true, takenBackByMe: true }, "school").detail.slice(2)).toEqual(["Reason given later by you", "Taken back by you"]);
    // Another person of the same name is still named.
    expect(leaveLines({ ...l, reasonGivenByMe: false, takenBackByMe: false }, "school").detail.slice(2)).toEqual(["Reason given later by Ritu Sharma", "Taken back by Ritu Sharma"]);
  });
});

describe("the database's refusals in words", () => {
  it("knows its own hints and no other", () => {
    expect(isLeaveHint("child_leave_overlap")).toBe(true);
    expect(isLeaveHint("leave_overlap")).toBe(false);
    expect(isLeaveHint(null)).toBe(false);
  });

  it("names the child, and the field the refusal is about", () => {
    expect(leaveRefusal("child_leave_overlap", "Aarav")).toBe("The school already holds a leave for Aarav on some of those days. Take that one back first, or choose other days.");
    expect(leaveRefusal("child_leave_not_at_school", "")).toBe("The child isn't on the school's roll for all of those days.");
    expect(fieldOf("child_leave_say_why")).toBe("words");
    expect(fieldOf("child_leave_when")).toBe("startsOn");
    expect(fieldOf("child_leave_year")).toBe("endsOn");
    expect(fieldOf("child_leave_unknown")).toBeNull();
    expect(leaveRefusal("child_leave_reason_given", "Aarav")).toBe("The school already has the reason for Aarav's leave.");
    expect(isLeaveHint("child_leave_taken_back")).toBe(true);
  });
});

describe("a leave in two lines", () => {
  it("says who told it, as each side reads it", () => {
    expect(leaveLines(leave(), "family")).toEqual({ what: "Away 20 to 22 November", detail: ["Family matter", "Told by you"] });
    expect(toldLine(leave({ toldByMe: false }), "family")).toBe("Told by Sunita Mehta");
    expect(toldLine(leave({ toldByMe: false }), "school")).toBe("Told by Sunita Mehta");
    const recorded = leave({ source: "school", toldByName: "Ritu Sharma", toldByMe: false, note: null });
    expect(toldLine(recorded, "family")).toBe("Recorded by the school (Ritu Sharma)");
    expect(toldLine(recorded, "school")).toBe("Recorded by Ritu Sharma");
    expect(toldLine({ ...recorded, toldByMe: true }, "school")).toBe("Recorded by you");
  });

  it("says who took it back, and for a parent that it was the school", () => {
    const gone = leave({ withdrawnAt: "2026-11-19T14:00:00Z", takenBackSource: "school", takenBackByName: "Ritu Sharma" });
    expect(leaveLines(gone, "family").detail).toEqual(["Family matter", "Told by you", "Taken back by the school (Ritu Sharma)"]);
    expect(leaveLines(gone, "school").detail.at(-1)).toBe("Taken back by Ritu Sharma");
    expect(takenBackBy({ takenBackSource: "family", takenBackByName: "Sunita Mehta" }, "school")).toBe("Sunita Mehta");
    expect(takenBackBy({ takenBackSource: "school", takenBackByName: null }, "family")).toBe("the school");
  });

  it("says when the child came back sooner than first told", () => {
    const early = leave({ endsOn: "2026-11-21", endsOnWas: "2026-11-24", shortenedAt: "2026-11-22T03:00:00Z", takenBackSource: "family", takenBackByName: "Sunita Mehta" });
    expect(leaveLines(early, "family")).toEqual({
      what: "Away 20 to 21 November",
      detail: ["Family matter", "Told by you", "Back from 22 November (first told to 24 November)"],
    });
  });
});

describe("the order of a list", () => {
  it("puts what still stands first, the soonest first, then the rest, the newest first", () => {
    const a = leave({ id: "a", startsOn: "2026-12-10", endsOn: "2026-12-11" });
    const b = leave({ id: "b" });
    const over = leave({ id: "over", startsOn: "2026-10-01", endsOn: "2026-10-02" });
    const older = leave({ id: "older", startsOn: "2026-09-01", endsOn: "2026-09-02" });
    const gone = leave({ id: "gone", startsOn: "2026-12-01", endsOn: "2026-12-02", withdrawnAt: "2026-11-19T14:00:00Z" });
    const { standing, earlier } = leavesInOrder([older, a, gone, over, b], TODAY);
    expect(standing.map((l) => l.id)).toEqual(["b", "a"]);
    expect(earlier.map((l) => l.id)).toEqual(["gone", "over", "older"]);
  });

  it("keeps a leave over but still waiting for its reason with those that stand, so Give reason stays in view", () => {
    const waiting = leave({ id: "waiting", startsOn: "2026-11-17", endsOn: "2026-11-17", reason: null });
    const { standing, earlier } = leavesInOrder([waiting, leave({ id: "b" })], TODAY);
    expect(standing.map((l) => l.id)).toEqual(["waiting", "b"]);
    expect(earlier).toEqual([]);
  });
});

describe("a leave still waiting for its reason after the child's last day", () => {
  it("Aarav is away on Monday 14 December, told the same day without a reason, and his last day is Tuesday 15 December: from Wednesday 16 December his page still offers Give reason for that leave, and only for it, so the family can clear Tell the school why Aarav is away", () => {
    const waiting = leave({ id: "away-14", startsOn: "2026-12-14", endsOn: "2026-12-14", reason: null, note: null, toldAt: "2026-12-14T03:30:00Z" });
    const given = leave({ id: "wedding", startsOn: "2026-12-07", endsOn: "2026-12-08", reason: "family" });
    const takenBack = leave({ id: "taken-back", startsOn: "2026-12-11", endsOn: "2026-12-11", reason: null, note: null, withdrawnAt: "2026-12-10T10:00:00Z" });
    const leaves = [given, waiting, takenBack];
    expect(leavesAfterLastDay(leaves).map((l) => l.id)).toEqual(["away-14"]);
    const items = leaveReasonWaiting({ id: "aarav", fullName: "Aarav Sharma" }, leaves);
    expect(items.map((i) => i.key)).toEqual(["child-leave-reason:away-14"]);
    expect(items[0].href).toBe("/parent/children/aarav#leave");
    // Once the reason is given, nothing waits: the item and the leave's place on the page go together.
    const answered = { ...waiting, reason: "unwell" as const };
    expect(leavesAfterLastDay([given, answered, takenBack])).toEqual([]);
    expect(leaveReasonWaiting({ id: "aarav", fullName: "Aarav Sharma" }, [given, answered, takenBack])).toEqual([]);
  });
});

describe("what a screen reader says for the leave buttons whose visible word lost the child's name", () => {
  it("Aarav's family hears 'Tell school: Aarav will be away' and 'Back today: Aarav is back', and the school hears 'Record leave for Aarav' and 'Back today: Aarav is back', each starting with the word on the button and naming him", () => {
    const { parent, staff } = CHILD_LEAVE_WORDS;
    expect(parent.openAria("Aarav")).toBe("Tell school: Aarav will be away");
    expect(staff.openAria("Aarav")).toBe("Record leave for Aarav");
    expect(parent.isBackAria("Aarav")).toBe("Back today: Aarav is back");
    expect(staff.isBackAria("Aarav")).toBe("Back today: Aarav is back");
    for (const [spoken, shown] of [
      [parent.openAria("Aarav"), parent.open],
      [staff.openAria("Aarav"), staff.open],
      [parent.isBackAria("Aarav"), parent.isBack],
      [staff.isBackAria("Aarav"), staff.isBack],
    ]) {
      expect(spoken.startsWith(shown), spoken).toBe(true);
      expect(spoken, spoken).toContain("Aarav");
    }
  });
});
