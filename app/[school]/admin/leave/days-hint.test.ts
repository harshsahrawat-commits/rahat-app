// The hint under one person's days in a short leave year (#1357): it names the
// days the database gives the person, never the kind's full year.

import { describe, expect, it } from "vitest";
import { leaveSetupCopy } from "./copy";
import { daysHint } from "./days-hint";

const c = leaveSetupCopy().person;

describe("the hint under a person's days on School set-up > Leave", () => {
  it("in a full leave year, Mrs Rao sees that an empty Casual box keeps the usual 12 days", () => {
    expect(daysHint(c, { own: null, allowed: 12 }, 12, false)).toBe("Empty keeps the usual 12 days.");
  });

  it("in a nine-month short leave year, Mr Verma, with no days of his own, sees 9 days for Casual, not 12", () => {
    expect(daysHint(c, { own: null, allowed: 9 }, 12, true)).toBe("Empty keeps 9 days, the usual days in proportion to this short leave year.");
  });

  it("in a short leave year, Ms Kapoor, with 15 days of her own, is told the usual days are in proportion, with no full-year number", () => {
    expect(daysHint(c, { own: 15, allowed: 15 }, 12, true)).toBe("Empty keeps the usual days, in proportion to this short leave year.");
  });

  it("a kind with no days a year has no hint", () => {
    expect(daysHint(c, { own: null, allowed: null }, null, true)).toBeUndefined();
  });
});
