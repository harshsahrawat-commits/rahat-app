import { describe, expect, it } from "vitest";
import { REMINDER_REFUSALS, REMINDER_WORDS, remindableCount, remindedStartsBefore, toParents, type Remindable } from "./reminder";

/** The sender's one nudge on a notice to staff (requests, R10; docs/communication.md, decision 19). */

const notice = (over: Partial<Remindable> = {}): Remindable => ({
  audience: "staff_classes",
  dueOn: "2026-11-14",
  level: "waiting",
  withdrawnAt: null,
  remindedAt: null,
  recipients: 23,
  done: 18,
  mine: true,
  ...over,
});

describe("Remind staff (5), on a notice to staff", () => {
  it("is offered to the sender of a notice to staff with a deadline, counting those not done, never naming them", () => {
    expect(remindableCount(notice())).toBe(5);
    expect(remindableCount(notice({ audience: "staff" }))).toBe(5);
    expect(remindableCount(notice({ audience: "staff_subject", level: "urgent" }))).toBe(5);
  });

  it("is not offered to anyone else, without a deadline, for information, to parents without a family on Rahat, once withdrawn or reminded, or done by everyone", () => {
    expect(remindableCount(notice({ mine: false }))).toBe(0);
    expect(remindableCount(notice({ dueOn: null }))).toBe(0);
    expect(remindableCount(notice({ level: "information" }))).toBe(0);
    expect(remindableCount(notice({ audience: "section" }))).toBe(0);
    expect(remindableCount(notice({ withdrawnAt: "2026-11-10T05:00:00Z" }))).toBe(0);
    expect(remindableCount(notice({ remindedAt: "2026-11-10T05:00:00Z" }))).toBe(0);
    expect(remindableCount(notice({ done: 23 }))).toBe(0);
  });

  // Decision 11: a deadline item closed by its sender is reminded no more (should-have a46).
  it("is not offered once its sender closed it after the deadline, and the database's refusal says so", () => {
    expect(remindableCount(notice({ closedAt: "2026-11-15T05:00:00Z" }))).toBe(0);
    expect(REMINDER_REFUSALS.notice_closed).toBe(REMINDER_WORDS.errors.closed);
  });

  // Found in the browser check of the signing tail (12 November 2026, #792).
  it("says who hasn't when one is left, and who haven't for more", () => {
    expect(REMINDER_WORDS.button(5)).toBe("Remind staff (5)");
    expect(REMINDER_WORDS.button(1)).toBe("Remind staff (1)");
    expect(REMINDER_WORDS.ask(5)).toMatch(/^Remind the 5 who haven't done it yet\?/);
    expect(REMINDER_WORDS.ask(1)).toMatch(/^Remind the 1 who hasn't done it yet\?/);
  });

  it("has words for every refusal the database gives", () => {
    for (const hint of ["notice_not_yours", "notice_withdrawn", "notice_not_to_staff", "notice_no_deadline", "notice_reminded", "notice_all_done", "notice_none_on_rahat"]) {
      expect(REMINDER_REFUSALS[hint], hint).toBeTruthy();
    }
  });
});

describe("Remind families (4), on a notice to parents (decision 11)", () => {
  const toFamilies = (over: Partial<Remindable> = {}) => notice({ audience: "school", recipients: 34, done: 28, familiesOnRahat: 4, ...over });

  it("is offered to the sender of a notice to parents with a deadline, counting the families not done that have a parent on Rahat", () => {
    expect(remindableCount(toFamilies())).toBe(4);
    for (const audience of ["classes", "section", "group", "student_group", "child"]) expect(remindableCount(toFamilies({ audience })), audience).toBe(4);
    expect(toParents("section")).toBe(true);
    expect(toParents("staff")).toBe(false);
  });

  it("is not offered to anyone else, without a deadline, for information, once withdrawn or reminded, or with no family left on Rahat", () => {
    expect(remindableCount(toFamilies({ mine: false }))).toBe(0);
    expect(remindableCount(toFamilies({ dueOn: null }))).toBe(0);
    expect(remindableCount(toFamilies({ level: "information" }))).toBe(0);
    expect(remindableCount(toFamilies({ withdrawnAt: "2026-11-10T05:00:00Z" }))).toBe(0);
    expect(remindableCount(toFamilies({ remindedAt: "2026-11-10T05:00:00Z" }))).toBe(0);
    expect(remindableCount(toFamilies({ familiesOnRahat: 0 }))).toBe(0);
    expect(remindableCount(toFamilies({ familiesOnRahat: undefined }))).toBe(0);
  });

  it("says families, and who it won't reach", () => {
    expect(REMINDER_WORDS.families.button(4)).toBe("Remind families (4)");
    expect(REMINDER_WORDS.families.button(1)).toBe("Remind families (1)");
    expect(REMINDER_WORDS.families.ask(4, 0)).not.toMatch(/no parent/);
    expect(REMINDER_WORDS.families.ask(4, 2)).toMatch(/2 more families have no parent on Rahat yet, so they won't see it\.$/);
    expect(REMINDER_WORDS.families.ask(1, 1)).toMatch(/^Remind the 1 family who hasn't done it yet\?.*1 more family has no parent on Rahat yet, so it won't see it\.$/);
    expect(REMINDER_WORDS.families.received("Priya Principal", "12 Nov 2026")).toBe("Priya Principal reminded the families who hadn't done it on 12 Nov 2026.");
  });
});

describe("a reminded notice in the bell", () => {
  it("enters from the day of the reminder, when that is sooner than it would anyway", () => {
    expect(remindedStartsBefore("2026-11-10", "2026-11-20", 2)).toBe(10);
    expect(remindedStartsBefore("2026-11-10", "2026-11-20", 12)).toBeUndefined();
    expect(remindedStartsBefore("2026-11-19", "2026-11-20", 2)).toBeUndefined();
    expect(remindedStartsBefore("2026-11-22", "2026-11-20", 2)).toBeUndefined();
  });
});

describe("a notice taken over from a colleague who left, once reminded", () => {
  it("says the families were reminded on the day, without saying the person who took it over reminded them", () => {
    expect(REMINDER_WORDS.wasReminded("12 November 2026", true)).toBe("The families who hadn't done it were reminded on 12 November 2026.");
    expect(REMINDER_WORDS.wasReminded("12 November 2026", false)).toBe("Everyone who hadn't done it was reminded on 12 November 2026.");
  });
});
