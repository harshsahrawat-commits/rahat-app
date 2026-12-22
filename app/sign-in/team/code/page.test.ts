// SOURCE SCAN, as app/[school]/layout.test.ts explains: vitest runs in node
// with no JSX renderer, so the page's output cannot be asserted here. What
// this guards is who is shown the Rahat team's code step (#1003).

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const page = stripComments(readFileSync(path.join(HERE, "page.tsx"), "utf8"));

describe("the Rahat team's code page, /sign-in/team/code", () => {
  it("sends a signed-out visitor to the team's password page", () => {
    expect(page).toMatch(/if \(!user\) redirect\(teamSignInHref\(TEAM_PASSWORD_SIGN_IN, next\)\);/);
  });

  it("shows the code step to a sign-in that began with the password and still owes the code, read from the sign-in itself because the database answers no until the code is typed (#1003)", () => {
    expect(page).toMatch(/const owesCode = \(await teamCodeStepDue\(\)\) \|\|/);
    expect(page).toMatch(/if \(!owesCode\) redirect\(viaEntry\(next\)\);/);
    expect(page.indexOf("if (!user)")).toBeLessThan(page.indexOf("teamCodeStepDue()"));
  });

  it("shows it too to a member of the team whose sign-in has not typed the code, so the team's frame never sends someone here only to have them sent straight back (#1003)", () => {
    expect(page).toMatch(/\|\| \(\(await isRahatTeam\(\)\) && !\(await hasTypedTeamCode\(\)\)\);/);
  });
});
