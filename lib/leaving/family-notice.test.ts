// A family telling the school their child is leaving (docs/leaving-plan.md,
// Part 1; the owner's check 6, section 8, and section 7.1's reading 4): the
// checks before anything is sent, the day the office can record it from, and
// the office's item in "Waiting for you".

import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/calendar/days";
import { leavingProblem } from "@/lib/admissions/leaving";
import { checkFamilyTelling, FAMILY_NOTICE_WORDS, familyNoticeItem, recordLeavingFrom, recordLeavingPrefill, onTheRollFor } from "./family-notice";

const aarav = {
  id: "n1",
  studentId: "c1",
  childName: "Aarav Mehta",
  lastDay: "2026-12-15",
  reason: "We are moving to Pune.",
  newSchool: "Pune Public School",
  toldByName: "Priya Mehta",
  toldAt: "2026-11-10T04:30:00Z",
};

describe("check 6, its first part: Aarav's parents tell the school on Tuesday 10 November that his last day is Tuesday 15 December", () => {
  it("the office can record it from Tuesday 10 November, the day it was told: 15 December is within 60 days", () => {
    expect(recordLeavingFrom({ toldOn: "2026-11-10", lastDay: "2026-12-15" })).toBe("2026-11-10");
  });

  it("the office's Waiting for you has one item, from 10 November, to record Aarav's leaving, opening his page", () => {
    const item = familyNoticeItem("greenfield", aarav, "2026-11-10");
    expect(item).not.toBeNull();
    expect(item!.what).toBe("Record leaving: Aarav Mehta, last day Tuesday, 15 December 2026");
    expect(item!.detail).toBe("Told by Priya Mehta: We are moving to Pune.");
    expect(item!.arrivedOn).toBe("2026-11-10");
    expect(item!.dueOn).toBe("2026-12-15");
    expect(item!.href).toBe("/greenfield/students/c1#child-leaving");
    expect(item!.action).toBe("Record leaving");
  });

  it("the office's Record leaving is filled in from it: last day Tuesday 15 December, and the family's reason", () => {
    expect(recordLeavingPrefill({ toldOn: "2026-11-10", lastDay: "2026-12-15", reason: "We are moving to Pune." }, "2026-11-10")).toEqual({
      lastDay: "2026-12-15",
      reason: "We are moving to Pune.",
      from: null,
    });
  });

  it("the parents' telling is checked and kept as they typed it, tidied", () => {
    expect(
      checkFamilyTelling({ lastDay: "2026-12-15", reason: "  We are moving   to Pune. ", newSchool: " Pune Public School " }, "2026-11-10"),
    ).toEqual({ ok: true, telling: { lastDay: "2026-12-15", reason: "We are moving to Pune.", newSchool: "Pune Public School" } });
  });
});

describe("a family's notice more than 60 days ahead is kept, never turned away (reading 4)", () => {
  it("told on 10 November for a last day of Monday 1 March 2027, the office records it from Thursday 31 December", () => {
    expect(recordLeavingFrom({ toldOn: "2026-11-10", lastDay: "2027-03-01" })).toBe("2026-12-31");
  });

  it("the office's item waits until then, and arrives that day", () => {
    const far = { ...aarav, lastDay: "2027-03-01" };
    expect(familyNoticeItem("greenfield", far, "2026-12-30")).toBeNull();
    expect(familyNoticeItem("greenfield", far, "2026-12-31")?.arrivedOn).toBe("2026-12-31");
  });

  it("before then the office's Record leaving keeps the reason and says the day it can be recorded from", () => {
    expect(recordLeavingPrefill({ toldOn: "2026-11-10", lastDay: "2027-03-01", reason: "Moving abroad." }, "2026-11-20")).toEqual({
      lastDay: null,
      reason: "Moving abroad.",
      from: "2026-12-31",
    });
    expect(recordLeavingPrefill({ toldOn: "2026-11-10", lastDay: "2027-03-01", reason: "Moving abroad." }, "2026-12-31")).toMatchObject({ lastDay: "2027-03-01", from: null });
  });

  it("the parents may name any day from today on", () => {
    expect(checkFamilyTelling({ lastDay: "2027-11-10", reason: "Moving abroad.", newSchool: "" }, "2026-11-10")).toMatchObject({ ok: true });
  });
});

describe("what the parents are asked before anything is sent", () => {
  it("a real day from today on, a reason of at most 200 characters, and a new school of at most 200 if they give one", () => {
    const today = "2026-11-10";
    const ok = { lastDay: "2026-12-15", reason: "Moving.", newSchool: "" };
    expect(checkFamilyTelling({ ...ok, lastDay: "15/12/2026" }, today)).toEqual({ ok: false, problem: "day" });
    expect(checkFamilyTelling({ ...ok, lastDay: "2026-11-09" }, today)).toEqual({ ok: false, problem: "day" });
    expect(checkFamilyTelling({ ...ok, reason: "   " }, today)).toEqual({ ok: false, problem: "reason" });
    expect(checkFamilyTelling({ ...ok, reason: "x".repeat(201) }, today)).toEqual({ ok: false, problem: "reason" });
    expect(checkFamilyTelling({ ...ok, newSchool: "x".repeat(201) }, today)).toEqual({ ok: false, problem: "newSchool" });
    expect(checkFamilyTelling({ ...ok, newSchool: "   " }, today)).toEqual({ ok: true, telling: { lastDay: "2026-12-15", reason: "Moving.", newSchool: null } });
  });

  it("words each problem for the parents with the child's name", () => {
    expect(FAMILY_NOTICE_WORDS.errors.day("Aarav")).toBe("Choose Aarav's last day, from today on.");
  });
});

describe("the day the office's item arrives agrees with what Record leaving accepts", () => {
  // The 60 days are Record leaving's own rule (leavingProblem, which recordLeaving() runs before the
  // database; withdraw_student() sets no limit ahead), so the two are compared here, day by day.
  it("for last days from today to 100 days ahead, the office can record the day exactly from the day the item names", () => {
    const toldOn = "2026-11-10";
    for (let ahead = 0; ahead <= 100; ahead++) {
      const lastDay = addDays(toldOn, ahead);
      const from = recordLeavingFrom({ toldOn, lastDay });
      expect(leavingProblem({ lastDay, reason: "Moving." }, from), `${lastDay} on ${from}`).toBeNull();
      if (from > toldOn) expect(leavingProblem({ lastDay, reason: "Moving." }, addDays(from, -1)), `${lastDay} the day before ${from}`).toBe("ahead");
    }
  });
});

describe("whether a family's notice can still be recorded: the child is on the roll on the last day, as tell_school_child_leaving() decides", () => {
  const aarav = { id: "aarav", archivedAt: null };
  const open = { studentId: "aarav", leftOn: null, enteredInErrorAt: null, admittedOn: "2026-06-01" };

  it("Aarav, admitted on 1 June with no last day saved, is on the roll for a last day of 15 December", () => {
    expect(onTheRollFor([open], aarav, "2026-12-15")).toBe(true);
  });

  it("an admission entered in error does not count", () => {
    expect(onTheRollFor([{ ...open, leftOn: "2026-11-10", enteredInErrorAt: "2026-11-10T05:00:00Z" }], aarav, "2026-12-15")).toBe(false);
  });

  it("an admission with a last day saved does not count", () => {
    expect(onTheRollFor([{ ...open, leftOn: "2026-12-15" }], aarav, "2026-12-15")).toBe(false);
  });

  it("admitted again from Tuesday 5 January, Aarav is not on the roll for a last day of 15 December", () => {
    expect(onTheRollFor([{ ...open, admittedOn: "2027-01-05" }], aarav, "2026-12-15")).toBe(false);
    expect(onTheRollFor([{ ...open, admittedOn: "2026-12-15" }], aarav, "2026-12-15")).toBe(true);
  });

  it("an archived child, or one the office cannot read, is not on the roll", () => {
    expect(onTheRollFor([open], { id: "aarav", archivedAt: "2026-11-01T00:00:00Z" }, "2026-12-15")).toBe(false);
    expect(onTheRollFor([open], undefined, "2026-12-15")).toBe(false);
  });

  it("another child's admission does not count", () => {
    expect(onTheRollFor([{ ...open, studentId: "meera" }], aarav, "2026-12-15")).toBe(false);
  });
});
