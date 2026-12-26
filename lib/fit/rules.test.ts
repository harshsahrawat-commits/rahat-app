// The rules a Fit my school screen works out without the database (docs/fit-my-school.md).

import { describe, expect, it } from "vitest";
import { answerDueBy, checkFitWords, dueWords, fitRefusal, isFitRule, needsReading, sentDay, shownState, withTheTeam } from "./rules";
import { FIT_WORDS } from "./words";

describe("Fit my school's rules", () => {
  it("a request Mrs Rao (admin) sends at 2 PM on 9 December is due from the Rahat team by 8 AM on 10 December (the plan's check 4)", () => {
    const sent = new Date("2026-12-09T14:00:00+05:30");
    const due = answerDueBy(sent);
    expect(due.toISOString()).toBe(new Date("2026-12-10T08:00:00+05:30").toISOString());
    expect(dueWords(due)).toBe("8 AM on 10 December");
    expect(FIT_WORDS.dueBy(dueWords(due))).toBe("With the Rahat team. You'll have an answer by 8 AM on 10 December.");
  });

  // The answer is due by 8 AM on the day after the India day it was sent, at any hour of that day
  // (the coordinator, 22 December 2026, settling review finding 9 on #1542; a choice Harsh can change).
  it("one sent at 1 AM or 7:45 AM on 10 December is due by 8 AM on 11 December, like one sent at 8 AM or 11 PM that day, never the same morning", () => {
    for (const sent of ["2026-12-10T00:00:00+05:30", "2026-12-10T01:00:00+05:30", "2026-12-10T07:45:00+05:30", "2026-12-10T08:00:00+05:30", "2026-12-10T23:59:00+05:30"]) {
      expect(answerDueBy(new Date(sent)).toISOString(), sent).toBe(new Date("2026-12-11T08:00:00+05:30").toISOString());
    }
    expect(answerDueBy(new Date("2026-12-31T23:30:00+05:30")).toISOString()).toBe(new Date("2027-01-01T08:00:00+05:30").toISOString());
  });

  it("the words are trimmed, and empty words or more than 2,000 characters are refused before the database is asked", () => {
    expect(checkFitWords("  Mr Amit Kumar should see 5-A's marks  ")).toEqual({ ok: true, words: "Mr Amit Kumar should see 5-A's marks" });
    expect(checkFitWords("   ")).toEqual({ ok: false, error: FIT_WORDS.errors.empty });
    expect(checkFitWords(undefined)).toEqual({ ok: false, error: FIT_WORDS.errors.empty });
    expect(checkFitWords("x".repeat(2001))).toEqual({ ok: false, error: FIT_WORDS.errors.tooLong });
    expect(checkFitWords("x".repeat(2000)).ok).toBe(true);
  });

  it("the database's refusals come back in the admin's words, and anything else as try again", () => {
    expect(fitRefusal("fit_empty")).toBe(FIT_WORDS.errors.empty);
    expect(fitRefusal("fit_too_long")).toBe(FIT_WORDS.errors.tooLong);
    expect(fitRefusal("fit_too_many")).toBe(FIT_WORDS.errors.tooMany);
    expect(fitRefusal("fit_not_admin")).toBe(FIT_WORDS.errors.notAdmin);
    expect(fitRefusal("fit_not_open")).toBe(FIT_WORDS.errors.notOpen);
    expect(fitRefusal(undefined)).toBe(FIT_WORDS.errors.failed);
    expect(fitRefusal("something_else")).toBe(FIT_WORDS.errors.failed);
  });

  it("a request the team asked Rahat to prepare still shows Sent, and only a request with the team can be withdrawn", () => {
    expect(shownState("to_prepare")).toBe("sent");
    expect(shownState("ready")).toBe("ready");
    expect(withTheTeam("sent")).toBe(true);
    expect(withTheTeam("to_prepare")).toBe(true);
    for (const s of ["question", "ready", "done", "not_now", "planned", "not_possible", "withdrawn"] as const) expect(withTheTeam(s), s).toBe(false);
  });

  it("Rahat reads a request just sent, or one the team asked it to prepare, and never one the team or the admin has answered since", () => {
    expect(needsReading({ state: "sent", readings: 0, answers: 0 })).toBe(true);
    expect(needsReading({ state: "to_prepare", readings: 1, answers: 1 })).toBe(true);
    expect(needsReading({ state: "sent", readings: 1, answers: 0 })).toBe(false);
    expect(needsReading({ state: "sent", readings: 0, answers: 2 })).toBe(false);
    expect(needsReading({ state: "ready", readings: 1, answers: 0 })).toBe(false);
  });

  it("only the three rules that protect people at every school are rules, each with one line of what is allowed instead", () => {
    expect(isFitRule("unpublished_marks")).toBe(true);
    expect(isFitRule("child_details")).toBe(true);
    expect(isFitRule("private_items")).toBe(true);
    expect(isFitRule("attendance")).toBe(false);
    expect(isFitRule(null)).toBe(false);
    expect(FIT_WORDS.rules.unpublished_marks).toMatch(/published/);
    expect(sentDay("2026-12-09T08:30:00Z")).toBe("9 December 2026");
  });
});
