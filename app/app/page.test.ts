// SOURCE SCAN, as app/[school]/layout.test.ts explains: vitest runs in node
// with no JSX renderer, so the page's output cannot be asserted here. Where
// /app sends a person is entryFor()'s, tested in entry.test.ts; what this
// guards is that the page hands it the person's schools and the first ?next.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const page = stripComments(readFileSync(path.join(HERE, "page.tsx"), "utf8"));

describe("app/app/page — the entry point", () => {
  // The schools of a driver or a marshal joined the list when Harsh made them
  // two user types of their own (22 December 2026).
  it("decides from every school the person is on the staff of, their driver's or marshal's schools included, never their first one (#312)", () => {
    expect(page).toMatch(/const schools = \[\.\.\.\(await mySchools\(\)\), \.\.\.\(await myBusSchools\(\)\)\];/);
    expect(page).toMatch(/entryFor\(next, schools, onTeam\)/);
    expect(page).not.toMatch(/currentSchool|currentStaff|staff\[0\]/);
  });

  it("asks whether someone is on the Rahat team only when they have no school to go to, and sends a team sign-in that still owes the authenticator app's code to the team's area (#1003)", () => {
    expect(page).toMatch(/const onTeam = schools\.every\(\(s\) => s\.hasLeft\) && \(\(await teamCodeStepDue\(\)\) \|\| \(await onTeamList\(\)\)\);/);
  });

  it("takes the first value of a repeated ?next", () => {
    expect(page).toMatch(/Array\.isArray\(params\.next\) \? params\.next\[0\] : params\.next/);
  });

  it("shows the chooser or redirects, once", () => {
    expect(page).toMatch(/if \("choose" in entry\) return <SchoolChooser schools=\{entry\.choose\} \/>;/);
    expect(page.match(/redirect\(/g)).toHaveLength(1);
    expect(page).not.toMatch(/sign-in/);
  });
});
