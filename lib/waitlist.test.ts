import { describe, it, expect } from "vitest";
import { WAITLIST_ROLES, isWaitlistRole } from "./waitlist";

describe("waitlist roles", () => {
  it("offers exactly the canonical design labels (the form renders these)", () => {
    // Pin the set so any change is deliberate. The marketing form imports this
    // same array, so editing it here changes both the dropdown and the allowlist
    // in lockstep — that lockstep is the whole point (a divergent form list once
    // silently dropped every role but "Other" to "").
    expect([...WAITLIST_ROLES]).toEqual([
      "Teacher",
      "Principal / Head",
      "Admin / Office staff",
      "Trustee / Owner",
      "Parent",
      "Other",
    ]);
  });

  it("the allowlist accepts every role the form can submit", () => {
    // The core invariant: a role offered to the user must be storable, not
    // dropped server-side.
    for (const role of WAITLIST_ROLES) {
      expect(isWaitlistRole(role)).toBe(true);
    }
  });

  it("rejects unknown labels and non-strings", () => {
    expect(isWaitlistRole("Supreme Overlord")).toBe(false);
    expect(isWaitlistRole("Coordinator")).toBe(false); // a retired granular label
    expect(isWaitlistRole("")).toBe(false);
    expect(isWaitlistRole(null)).toBe(false);
    expect(isWaitlistRole(42)).toBe(false);
  });
});
