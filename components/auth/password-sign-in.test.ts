// The Rahat team's password sign-in: what the form sends and what it says
// (components/auth/password-sign-in.ts). The form itself is checked in a
// browser; vitest here cannot render a component.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TEAM_PASSWORD_SIGN_IN, TEAM_SIGN_IN } from "@/lib/feature-flags";
import {
  PASSWORD_SIGN_IN_COPY as COPY,
  passwordFormProblem,
  passwordSignInErrorMessage,
  teamSignInHref,
} from "./password-sign-in";

describe("passwordFormProblem", () => {
  it("sends the email trimmed and in lower case, and the password exactly as typed", () => {
    expect(passwordFormProblem("  Team@Rahat.Test ", " two words ")).toEqual({
      email: "team@rahat.test",
      password: " two words ",
    });
  });

  it("asks for an email first, then a password", () => {
    expect(passwordFormProblem("", "")).toEqual({ problem: COPY.emailInvalid });
    expect(passwordFormProblem("not-an-address", "secret")).toEqual({ problem: COPY.emailInvalid });
    expect(passwordFormProblem("team@rahat.test", "")).toEqual({ problem: COPY.passwordMissing });
  });
});

describe("passwordSignInErrorMessage", () => {
  it("has one sentence for a wrong password and an address with no account, as Supabase does", () => {
    expect(passwordSignInErrorMessage({ status: 400, code: "invalid_credentials", message: "Invalid login credentials" })).toBe(
      COPY.wrong,
    );
    expect(passwordSignInErrorMessage({ status: 400, message: "Invalid login credentials" })).toBe(COPY.wrong);
  });

  it("answers an unconfirmed address the same way, so the page never says an account exists", () => {
    expect(passwordSignInErrorMessage({ status: 400, code: "email_not_confirmed" })).toBe(COPY.wrong);
  });

  it("tells a teacher who set a password on their own account, and signs in with it, exactly what a wrong password gets (#1022)", () => {
    // What Supabase answered on the local stack (21 December 2026) when
    // check_sign_in() refused a teacher's own password, beside a wrong one.
    const ownPassword = { status: 400, code: "unknown", message: "Invalid login credentials" };
    const wrongPassword = { status: 400, code: "invalid_credentials", message: "Invalid login credentials" };
    expect(passwordSignInErrorMessage(ownPassword)).toBe(COPY.wrong);
    expect(passwordSignInErrorMessage(ownPassword)).toBe(passwordSignInErrorMessage(wrongPassword));
  });

  it("asks for patience on a rate limit, before anything else", () => {
    expect(passwordSignInErrorMessage({ status: 429, code: "over_request_rate_limit" })).toBe(COPY.rateLimited);
    expect(passwordSignInErrorMessage({ status: 400, code: "invalid_credentials", message: "Request rate limit reached" })).toBe(
      COPY.rateLimited,
    );
  });

  it("asks the person to try again when the robot check fails", () => {
    expect(passwordSignInErrorMessage({ status: 400, code: "captcha_failed" })).toBe(COPY.robotCheckFailed);
  });

  it("does not blame the password when the request never reached Supabase, or failed for another reason", () => {
    expect(passwordSignInErrorMessage({ message: "Failed to fetch" })).toBe(COPY.failed);
    expect(passwordSignInErrorMessage({ status: 500, code: "unexpected_failure" })).toBe(COPY.failed);
  });
});

describe("teamSignInHref", () => {
  it("carries where the person was heading", () => {
    expect(teamSignInHref(TEAM_PASSWORD_SIGN_IN, "/team/dev-school")).toBe("/sign-in/team/password?next=%2Fteam%2Fdev-school");
    expect(teamSignInHref(TEAM_SIGN_IN, "/team?x=1")).toBe("/sign-in/team?next=%2Fteam%3Fx%3D1");
  });

  it("drops a destination that is not one of Rahat's own pages, and an empty one", () => {
    for (const next of [undefined, "", "https://evil.example.com", "//evil.example.com", "/\\evil.example.com", "/a b"]) {
      expect(teamSignInHref(TEAM_PASSWORD_SIGN_IN, next), String(next)).toBe("/sign-in/team/password");
    }
  });
});

describe("a Rahat team member who forgets the password (audit F-106)", () => {
  const page = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../../app/sign-in/team/password/page.tsx"),
    "utf8",
  );

  it("is told that only Rahat sets a new one", () => {
    expect(COPY.forgotten).toBe("Forgotten your password? Ask Rahat to set a new one for you.");
  });

  it("is offered no emailed code instead, because a code no longer opens a team account", () => {
    expect(Object.keys(COPY)).not.toContain("codeInstead");
    expect(page).not.toMatch(/\bTEAM_SIGN_IN\b/);
    expect(page).not.toMatch(/<Link\b/);
  });
});

describe("the words", () => {
  it("says sign in and password, never login, and promises no way to make an account", () => {
    for (const [key, sentence] of Object.entries(COPY)) {
      expect(sentence, key).not.toMatch(/log ?in|sign ?up|create an account|register/i);
    }
  });
});
