// Checks for the Rahat team's authenticator step (#1003, Harsh, 21 December
// 2026): what the page asks for, what it accepts and what it says.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TEAM_CODE_SIGN_IN } from "@/lib/feature-flags";
import { teamSignInHref } from "./password-sign-in";
import { codeErrorMessage, codeProblem, stepFor, TEAM_CODE_COPY as COPY } from "./team-code";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("Harsh signs in to the Rahat team with his password, then his authenticator app's code", () => {
  it("is taken from the password to the code, keeping the page he was heading for", () => {
    expect(teamSignInHref(TEAM_CODE_SIGN_IN, "/team/dev-school")).toBe("/sign-in/team/code?next=%2Fteam%2Fdev-school");
    expect(teamSignInHref(TEAM_CODE_SIGN_IN, undefined)).toBe("/sign-in/team/code");
    expect(teamSignInHref(TEAM_CODE_SIGN_IN, "https://elsewhere.example")).toBe("/sign-in/team/code");
    const form = readFileSync(path.join(here, "PasswordForm.tsx"), "utf8");
    expect(form).toContain("teamSignInHref(TEAM_CODE_SIGN_IN, next)");
  });

  it("is asked for the code when his app is already set up", () => {
    expect(stepFor([{ id: "app", status: "verified", factor_type: "totp" }])).toEqual({ step: "code", factorId: "app" });
  });

  it("is shown a QR code to scan the first time, with a key to type if he cannot scan", () => {
    expect(stepFor([])).toEqual({ step: "set_up", unfinished: [] });
    expect(COPY.setUpIntro).toContain("Scan this QR code");
    expect(COPY.setUpKeyLead).toContain("key");
  });

  it("starts the QR code again when he left a set-up half done, removing the unfinished one", () => {
    expect(stepFor([{ id: "half", status: "unverified", factor_type: "totp" }])).toEqual({ step: "set_up", unfinished: ["half"] });
    // A finished app wins over a half-finished one.
    expect(
      stepFor([
        { id: "half", status: "unverified", factor_type: "totp" },
        { id: "app", status: "verified", factor_type: "totp" },
      ]),
    ).toEqual({ step: "code", factorId: "app" });
  });

  it("accepts the code as the app shows it, with or without the space in the middle", () => {
    expect(codeProblem("123456")).toEqual({ code: "123456" });
    expect(codeProblem(" 123 456 ")).toEqual({ code: "123456" });
  });

  it("asks for the 6 digits before sending anything else", () => {
    for (const typed of ["", "12345", "1234567", "12a456"]) {
      expect(codeProblem(typed), typed).toEqual({ problem: COPY.codeInvalid });
    }
  });

  it("says a wrong or late code didn't work, as Supabase answered on the local stack (21 December 2026)", () => {
    expect(codeErrorMessage({ status: 422, code: "mfa_verification_failed", message: "Invalid TOTP code entered" })).toBe(COPY.wrong);
    expect(codeErrorMessage({ status: 422, code: "mfa_challenge_expired" })).toBe(COPY.wrong);
  });

  it("asks for patience after too many tries, and does not blame the code when the check never arrived", () => {
    expect(codeErrorMessage({ status: 429, code: "over_request_rate_limit" })).toBe(COPY.rateLimited);
    expect(codeErrorMessage({ status: 0, message: "Failed to fetch" })).toBe(COPY.failed);
    expect(codeErrorMessage({})).toBe(COPY.failed);
  });

  it("tells a member who lost the phone that only Rahat resets the app", () => {
    expect(COPY.lostPhone).toContain("Ask Rahat");
  });
});
