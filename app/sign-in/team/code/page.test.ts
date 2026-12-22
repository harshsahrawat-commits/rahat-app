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

  it("shows the code form only to a sign-in that began with the password and still owes the code, read from the sign-in itself because the database answers no until the code is typed (#1003)", () => {
    expect(page).toMatch(/const byPassword = await teamCodeStepDue\(\);/);
    expect(page).toMatch(/\{byPassword \? \(\s*<div className="mt-4">\s*<TeamCodeForm next=\{next\} \/>/);
    expect(page.match(/<TeamCodeForm/g)).toHaveLength(1);
    expect(page.indexOf("if (!user)")).toBeLessThan(page.indexOf("teamCodeStepDue()"));
  });

  it("asks a member of the team whose sign-in began with an emailed code to sign out and sign in again with the password, because Supabase refuses the code after an emailed one, and never sends them back to the team's frame (#1003)", () => {
    expect(page).toMatch(/const otherWayIn = !byPassword && \(await isRahatTeam\(\)\) && !\(await hasTypedTeamCode\(\)\);/);
    expect(page).toMatch(/if \(!byPassword && !otherWayIn\) redirect\(viaEntry\(next\)\);/);
    expect(page).toMatch(/\{COPY\.passwordFirst\}<\/p>\s*<form action=\{signOut\}/);
  });
});
