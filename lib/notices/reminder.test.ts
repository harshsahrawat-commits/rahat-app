import { describe, expect, it } from "vitest";
import { REMINDER_REFUSALS, remindableCount, remindedStartsBefore, type Remindable } from "./reminder";

/** The sender's one nudge on a notice to staff (requests, R10; docs/communication-plan.md, decision 19). */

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

describe("Remind the 5 who haven't", () => {
  it("is offered to the sender of a notice to staff with a deadline, counting those not done, never naming them", () => {
    expect(remindableCount(notice())).toBe(5);
    expect(remindableCount(notice({ audience: "staff" }))).toBe(5);
    expect(remindableCount(notice({ audience: "staff_subject", level: "urgent" }))).toBe(5);
  });

  it("is not offered to anyone else, without a deadline, for information, to parents, once withdrawn or reminded, or done by everyone", () => {
    expect(remindableCount(notice({ mine: false }))).toBe(0);
    expect(remindableCount(notice({ dueOn: null }))).toBe(0);
    expect(remindableCount(notice({ level: "information" }))).toBe(0);
    expect(remindableCount(notice({ audience: "section" }))).toBe(0);
    expect(remindableCount(notice({ withdrawnAt: "2026-11-10T05:00:00Z" }))).toBe(0);
    expect(remindableCount(notice({ remindedAt: "2026-11-10T05:00:00Z" }))).toBe(0);
    expect(remindableCount(notice({ done: 23 }))).toBe(0);
  });

  it("has words for every refusal the database gives", () => {
    for (const hint of ["notice_not_yours", "notice_withdrawn", "notice_not_to_staff", "notice_no_deadline", "notice_reminded", "notice_all_done"]) {
      expect(REMINDER_REFUSALS[hint], hint).toBeTruthy();
    }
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
