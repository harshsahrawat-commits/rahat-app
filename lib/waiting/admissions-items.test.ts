import { describe, expect, it } from "vitest";
import type { StepDate } from "@/lib/admissions/entry-scheme-rules";
import { claimsItem, newApplicationsItem, nextList, queryWindowEnd, questionsItem, type ClaimsToCheck } from "./admissions-items";
import { inBell, whenWords } from "./items";

const TODAY = "2027-01-20";

// Delhi's dates for 2026-27, a year on.
const STEPS: StepDate[] = [
  { step: "forms_open", startsOn: "2026-12-04", endsOn: null },
  { step: "forms_close", startsOn: "2026-12-27", endsOn: null },
  { step: "first_list", startsOn: "2027-01-23", endsOn: null },
  { step: "first_queries", startsOn: "2027-01-24", endsOn: "2027-02-03" },
  { step: "second_list", startsOn: "2027-02-09", endsOn: null },
  { step: "second_queries", startsOn: "2027-02-10", endsOn: null },
  { step: "later_list", startsOn: "2027-03-05", endsOn: null },
  { step: "closing", startsOn: "2027-03-19", endsOn: null },
];

describe("new applications in Waiting for you", () => {
  it("is one card for every application still to look at, counted from the oldest", () => {
    const item = newApplicationsItem("dev-school", { count: 4, oldestOn: "2027-01-15" });
    expect(item).toMatchObject({
      key: "admissions:new-applications",
      what: "New applications",
      detail: "4 waiting for a first look",
      dueOn: null,
      arrivedOn: "2027-01-15",
      href: "/dev-school/admissions?status=submitted",
      action: "Open applications",
    });
    expect(inBell(item!, TODAY)).toBe(true);
    expect(whenWords(item!, TODAY)).toBe("The oldest came in 5 days ago");
  });

  it("says when one application came in", () => {
    const item = newApplicationsItem("dev-school", { count: 1, oldestOn: "2027-01-19" });
    expect(item?.detail).toBe("1 waiting for a first look");
    expect(whenWords(item!, TODAY)).toBe("Applied yesterday");
  });

  it("isn't there when nothing waits", () => {
    expect(newApplicationsItem("dev-school", { count: 0, oldestOn: null })).toBeNull();
  });
});

describe("parents' questions in Waiting for you", () => {
  it("is due by the last day of the window it was asked in", () => {
    expect(queryWindowEnd(STEPS, "first")).toBe("2027-02-03");
    // A window the scheme gave one day.
    expect(queryWindowEnd(STEPS, "second")).toBe("2027-02-10");
    expect(queryWindowEnd(STEPS.filter((s) => s.step !== "second_queries"), "second")).toBeNull();

    const item = questionsItem("dev-school", { schemeId: "sc1", round: "first", count: 3, oldestOn: "2027-01-25", dueOn: "2027-02-03" });
    expect(item).toMatchObject({
      key: "admissions:questions:sc1:first",
      what: "Questions from parents",
      detail: "3 questions to answer, asked after the first list",
      dueOn: "2027-02-03",
      arrived: null,
      href: "/dev-school/admissions/entry-level/questions",
      action: "Answer questions",
    });
    // In the bell from two days before the window's last day.
    expect(inBell(item!, "2027-01-31")).toBe(false);
    expect(inBell(item!, "2027-02-01")).toBe(true);
    expect(whenWords(item!, "2027-02-04")).toBe("Overdue: due 3 Feb 2027");
  });

  it("counts from the day it was asked when the scheme has no window to go by", () => {
    const item = questionsItem("dev-school", { schemeId: "sc1", round: "second", count: 1, oldestOn: "2027-02-11", dueOn: null });
    expect(item?.detail).toBe("1 question to answer, asked after the second list");
    expect(inBell(item!, "2027-02-12")).toBe(true);
    expect(whenWords(item!, "2027-02-12")).toBe("Asked yesterday");
  });

  it("isn't there when every question is answered", () => {
    expect(questionsItem("dev-school", { schemeId: "sc1", round: "first", count: 0, oldestOn: TODAY, dueOn: "2027-02-03" })).toBeNull();
  });
});

describe("checking claims in Waiting for you", () => {
  it("holds up the first list the Class has not put up", () => {
    expect(nextList(STEPS, [], TODAY)).toEqual({ round: "first", day: "2027-01-23" });
    expect(nextList(STEPS, ["first"], TODAY)).toEqual({ round: "second", day: "2027-02-09" });
    expect(nextList(STEPS, ["first", "second"], TODAY)).toEqual({ round: "later", day: "2027-03-05" });
  });

  it("skips a list the scheme has no day for, and ends when every list is up or the scheme has closed", () => {
    const noSecond = STEPS.filter((s) => s.step !== "second_list");
    expect(nextList(noSecond, ["first"], TODAY)).toEqual({ round: "later", day: "2027-03-05" });
    expect(nextList(STEPS, ["first", "second", "later"], TODAY)).toBeNull();
    expect(nextList(STEPS, [], "2027-03-19")).not.toBeNull();
    expect(nextList(STEPS, [], "2027-03-20")).toBeNull();
  });

  it("is a card per Class, due on the list's day, opening that Class's claims to check", () => {
    const claims: ClaimsToCheck = {
      schemeId: "sc1",
      sessionId: "ses1",
      classLevelId: "cl1",
      className: "Nursery",
      count: 20,
      list: { round: "first", day: "2027-01-23" },
    };
    const item = claimsItem("dev-school", claims, TODAY);
    expect(item).toMatchObject({
      key: "admissions:claims:sc1:cl1",
      what: "Checking claims: Nursery",
      detail: "20 claims to check before the first list",
      dueOn: "2027-01-23",
      arrived: null,
      href: "/dev-school/admissions/entry-level/claims?session=ses1&class=cl1&show=to_check",
      action: "Check claims",
    });
    expect(inBell(item!, "2027-01-20")).toBe(false);
    expect(inBell(item!, "2027-01-21")).toBe(true);
    expect(claimsItem("dev-school", { ...claims, count: 1, list: { round: "later", day: "2027-03-05" } }, TODAY)?.detail).toBe(
      "1 claim to check before the later list",
    );
    expect(claimsItem("dev-school", { ...claims, count: 0 }, TODAY)).toBeNull();
  });
});
