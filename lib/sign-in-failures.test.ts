import { describe, expect, it } from "vitest";
import {
  SESSION_ENDINGS,
  SIGN_IN_FAILURES,
  signInFailure,
  signInFailureMessage,
} from "./sign-in-failures";

describe("signInFailure — the reason a callback failed", () => {
  it("reads a spent or expired link from Supabase's error_code", () => {
    expect(signInFailure({ errorCode: "otp_expired" })).toBe("link_expired");
  });

  it("reads a link opened somewhere else from the missing code verifier", () => {
    expect(
      signInFailure({ exchangeErrorCode: "pkce_code_verifier_not_found" }),
    ).toBe("wrong_window");
  });

  it("falls back to the general reason for anything it does not know", () => {
    expect(signInFailure({})).toBe("auth_failed");
    expect(signInFailure({ errorCode: "something_new" })).toBe("auth_failed");
    expect(signInFailure({ exchangeErrorCode: "flow_state_expired" })).toBe(
      "auth_failed",
    );
    expect(signInFailure({ errorCode: null, exchangeErrorCode: null })).toBe(
      "auth_failed",
    );
  });
});

describe("signInFailureMessage — what the person reads", () => {
  it("has a sentence for every reason, and each says what to do next", () => {
    for (const failure of SIGN_IN_FAILURES) {
      const message = signInFailureMessage(failure);
      expect(message, failure).toMatch(/Enter your email and we'll send you/);
      expect(message, failure).toMatch(/six-digit code to type here\.$/);
    }
  });

  it("says something different for a used or expired link than for an unknown failure", () => {
    expect(signInFailureMessage("link_expired")).toMatch(/already been used or has expired/);
    expect(signInFailureMessage("wrong_window")).toMatch(/different window or device/);
    expect(signInFailureMessage("auth_failed")).not.toBe(
      signInFailureMessage("link_expired"),
    );
  });

  it("never tells the person to try the same link again, or to ask for another link", () => {
    for (const failure of SIGN_IN_FAILURES) {
      expect(signInFailureMessage(failure)).not.toMatch(/try again/i);
      expect(signInFailureMessage(failure)).not.toMatch(/new (one|link)/i);
    }
  });

  it("says why Rahat signed someone out, and what to do about it", () => {
    expect(signInFailureMessage("session_ended")).toMatch(/this device isn't remembered/);
    expect(signInFailureMessage("session_ended")).toMatch(/tick "Remember this device" if this phone or computer is your own\.$/);
    expect(signInFailureMessage("remember_ended")).toMatch(/^It has been 90 days/);
    for (const ending of SESSION_ENDINGS) {
      expect(signInFailureMessage(ending), ending).toMatch(/Sign in again/);
      expect(signInFailureMessage(ending), ending).not.toMatch(/!|\blink\b/);
    }
  });

  it("shows nothing for no error or a value the callback never sends", () => {
    expect(signInFailureMessage(undefined)).toBeNull();
    expect(signInFailureMessage("")).toBeNull();
    expect(signInFailureMessage("<script>alert(1)</script>")).toBeNull();
  });
});
