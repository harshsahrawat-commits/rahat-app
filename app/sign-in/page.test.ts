// Until launch the public sees "Launching soon" at /sign-in and the team signs
// in at /sign-in/team (lib/feature-flags.ts, signInOpen and TEAM_SIGN_IN).
//
// SOURCE SCAN, as app/sign-up/page.test.ts explains: vitest runs in node with
// no JSX renderer, so the rule is checked where a regression would appear, in
// the pages' source. signInOpen itself is tested in lib/feature-flags.test.ts.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEAM_SIGN_IN } from "@/lib/feature-flags";

const here = path.dirname(fileURLToPath(import.meta.url));

function code(file: string): string {
  return readFileSync(path.join(here, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

describe("the sign-in pages until launch", () => {
  it("shows /sign-in's form only while sign-in is open, and Launching soon otherwise", () => {
    const page = code("page.tsx");
    expect(page).toMatch(/signInOpen\(\)\s*\?\s*<SignInScreen[^>]*\/>\s*:\s*<LaunchingSoon \/>/);
    expect(page).toMatch(/signInOpen\(\)\s*\?\s*SIGN_IN_METADATA\s*:\s*LAUNCHING_SOON_METADATA/);
  });

  it("always shows the form at the team's address, whatever the switch says", () => {
    expect(TEAM_SIGN_IN).toBe("/sign-in/team");
    const team = code("team/page.tsx");
    expect(team).toMatch(/<SignInScreen /);
    expect(team).not.toMatch(/signInOpen|LaunchingSoon/);
  });

  it("leads only the team's address to the password sign-in, which is always open too", () => {
    expect(code("team/page.tsx")).toMatch(/<SignInScreen [^>]*teamPassword \/>/);
    expect(code("page.tsx")).not.toMatch(/teamPassword/);
    const password = code("team/password/page.tsx");
    expect(password).toMatch(/<PasswordForm /);
    expect(password).not.toMatch(/signInOpen|LaunchingSoon/);
    expect(password).toMatch(/export const metadata: Metadata = SIGN_IN_METADATA;/);
  });

  it("closes /sign-up with /sign-in, since its one link leads there", () => {
    const signUp = code("../sign-up/page.tsx");
    expect(signUp).toMatch(/return signInOpen\(\) \? \(/);
    expect(signUp).toMatch(/\) : \(\s*<LaunchingSoon \/>\s*\);/);
  });
});
