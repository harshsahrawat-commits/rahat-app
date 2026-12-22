import { describe, expect, it } from "vitest";
import { appCode } from "./app-code";

describe("the authenticator code the journeys type for the Rahat team", () => {
  it("is the code any authenticator app shows, as in the standard's own example (RFC 6238)", () => {
    // The standard's key "12345678901234567890" in base32, and its SHA-1 answers, last six digits.
    const key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(appCode(key, 59_000)).toBe("287082");
    expect(appCode(key, 1_111_111_109_000)).toBe("081804");
    expect(appCode(key, 2_000_000_000_000)).toBe("279037");
  });
});
