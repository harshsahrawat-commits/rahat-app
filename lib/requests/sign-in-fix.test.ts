import { describe, expect, it } from "vitest";
import type { ParentOnRecord } from "@/lib/admissions/parent-sign-in-state";
import { SIGN_IN_FIX_WORDS, signInFix } from "./sign-in-fix";

/** What Rahat prepares for the office about a child's parent's sign-in (requests, R9). */

const parent = (over: Partial<ParentOnRecord> = {}): ParentOnRecord => ({
  guardianId: "g-sunita",
  name: "Sunita Mehta",
  relation: "mother",
  email: "sunita@example.test",
  isPrimary: true,
  signsIn: true,
  signInEmail: "sunita@example.test",
  signInMadeAt: "2026-07-05T04:00:00Z",
  signInUsedAt: null,
  state: "pending",
  at: null,
  ...over,
});

describe("the sign-in fix Rahat prepares for the office", () => {
  it("offers the welcome email again for a sign-in made and never used, with the day it was made", () => {
    const fix = signInFix([parent({ signsIn: false, name: "Rohit Mehta", isPrimary: false, signInEmail: null, signInMadeAt: null }), parent()]);
    expect(fix).toEqual({ kind: "resend", guardianId: "g-sunita", parent: "Sunita Mehta", email: "sunita@example.test", madeOn: "2026-07-05" });
    expect(SIGN_IN_FIX_WORDS.resend("Sunita Mehta", "sunita@example.test", "2026-07-05")).toBe(
      "The sign-in for Sunita Mehta (sunita@example.test) was made on 5 Jul 2026 and has never been used. Send the welcome email again?",
    );
  });

  it("sends the office to the child's record when nobody signs in, or the sign-in said the child isn't theirs", () => {
    expect(signInFix([parent({ signsIn: false })])).toEqual({ kind: "none" });
    expect(signInFix([])).toEqual({ kind: "none" });
    expect(signInFix([parent({ state: "denied", signInUsedAt: "2026-07-06T04:00:00Z" })])).toEqual({ kind: "denied", parent: "Sunita Mehta" });
  });

  it("says a sign-in that was used but hasn't confirmed the child yet, and nothing for one that has", () => {
    expect(signInFix([parent({ signInUsedAt: "2026-07-06T04:00:00Z" })])).toEqual({ kind: "unconfirmed", parent: "Sunita Mehta" });
    expect(signInFix([parent({ state: "confirmed", signInUsedAt: "2026-07-06T04:00:00Z" })])).toBeNull();
  });

  it("doesn't offer an email when the sign-in's address couldn't be read", () => {
    expect(signInFix([parent({ signInEmail: null })])).toEqual({ kind: "unconfirmed", parent: "Sunita Mehta" });
  });
});
