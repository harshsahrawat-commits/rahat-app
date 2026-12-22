// The Rahat team's home: what it says of each school, and that the area is
// the team's alone. The pages are checked by SOURCE SCAN, as
// app/[school]/layout.test.ts explains: vitest runs in node with no JSX
// renderer, so their output cannot be asserted here.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEAM_COPY, dayInIndia, teamSchools } from "./team-view";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const layout = stripComments(readFileSync(path.join(HERE, "layout.tsx"), "utf8"));
const page = stripComments(readFileSync(path.join(HERE, "page.tsx"), "utf8"));

describe("the Rahat team's home: each school and its case file", () => {
  it("says since when a case file is open, by the date in India, and that none is opened yet", () => {
    const schools = teamSchools([
      // 19:00 UTC on the 11th is half past midnight on the 12th in India.
      { school_id: "s1", slug: "dev-school", name: "Dev School", case_id: "c1", case_opened_at: "2026-11-11T19:00:00+00:00" },
      { school_id: "s2", slug: "nextgen", name: "NextGen", case_id: null, case_opened_at: null },
    ]);
    expect(schools).toEqual([
      { id: "s1", name: "Dev School", address: "/dev-school", caseHref: "/team/dev-school", caseOpen: true, caseWords: "Open since 12 Nov 2026" },
      { id: "s2", name: "NextGen", address: "/nextgen", caseHref: "/team/nextgen", caseOpen: false, caseWords: TEAM_COPY.caseNone },
    ]);
  });

  it("keeps the order the database gave, and is empty for no schools", () => {
    expect(teamSchools([])).toEqual([]);
    const rows = ["b", "a", "c"].map((slug) => ({ school_id: slug, slug, name: slug, case_id: null, case_opened_at: null }));
    expect(teamSchools(rows).map((s) => s.id)).toEqual(["b", "a", "c"]);
  });

  it("leads from each school to its case file, by the school's own address", () => {
    const schools = teamSchools([
      { school_id: "s1", slug: "dev-school", name: "Dev School", case_id: "c1", case_opened_at: "2026-11-11T19:00:00+00:00" },
      { school_id: "s2", slug: "nextgen", name: "NextGen", case_id: null, case_opened_at: null },
    ]);
    expect(schools.map((s) => s.caseHref)).toEqual(["/team/dev-school", "/team/nextgen"]);
    expect(page).toMatch(/href=\{s\.caseHref\}/);
    expect(TEAM_COPY.lead).toContain("Choose a school to open its case file.");
  });

  it("hands back a moment it cannot read rather than a wrong day", () => {
    expect(dayInIndia("not a moment")).toBe("not a moment");
  });
});

describe("app/team: the Rahat team's area is the team's alone", () => {
  it("the password alone opens nothing of the team's: the layout sends a member who has not typed the authenticator app's code to /sign-in/team/code, and the page shows nothing until they have (#1003)", () => {
    expect(layout).toMatch(/if \(!\(await hasTypedTeamCode\(\)\)\) redirect\(TEAM_CODE_SIGN_IN\);/);
    // Asked of a team member only: anyone else still sees the not-found view.
    const backstop = layout.indexOf("if (!(await hasTypedTeamCode())) redirect");
    expect(layout.indexOf("isRahatTeam())) {")).toBeLessThan(backstop);
    expect(backstop).toBeLessThan(layout.indexOf('rpc("team_member_name")'));
    expect(page).toMatch(/if \(!\(await hasTypedTeamCode\(\)\)\) return null;/);
    expect(page.indexOf("hasTypedTeamCode()")).toBeLessThan(page.indexOf('rpc("team_schools")'));
  });

  it("the layout sends a sign-in that began with the password and still owes the code to /sign-in/team/code before it asks the database who is on the team, which answers no until the code is typed (#1003)", () => {
    expect(layout).toMatch(/if \(await teamCodeStepDue\(\)\) redirect\(TEAM_CODE_SIGN_IN\);/);
    expect(layout.indexOf("teamCodeStepDue()")).toBeLessThan(layout.indexOf("isRahatTeam())) {"));
  });

  it("the layout sends a member on the team's list whose sign-in began with an emailed code to /sign-in/team/code, asked of the team's list before the database's team check, which answers no until the code is typed (#1003)", () => {
    expect(layout).toMatch(/if \(!\(await hasTypedTeamCode\(\)\) && \(await onTeamList\(\)\)\) redirect\(TEAM_CODE_SIGN_IN\);/);
    expect(layout.indexOf("onTeamList()")).toBeLessThan(layout.indexOf("isRahatTeam())) {"));
  });

  it("the layout asks the database who is on the team, and shows anyone else the not-found view, returned and never thrown", () => {
    expect(layout).toMatch(/if \(!\(await isRahatTeam\(\)\)\) \{\s*return \(\s*<>\s*<NotFoundHeader \/>/);
    expect(layout).not.toMatch(/notFound\(\)/);
    // Nothing of the team's is read before that check.
    expect(layout.indexOf("isRahatTeam())) {")).toBeLessThan(layout.indexOf('rpc("team_member_name")'));
    // And never from a table: nobody holds a right on one of the team's.
    expect(layout + page).not.toMatch(/\.from\(/);
  });

  it("the tab does not name the team to anyone else, and the area is never indexed", () => {
    expect(layout).toMatch(/title: member \? TEAM_COPY\.tabTitle : "Page not found — Rahat"/);
    expect(layout).toMatch(/robots: \{ index: false, follow: false \}/);
  });

  it("the page checks again before it reads, and a failed read is never an empty list", () => {
    expect(page).toMatch(/if \(!\(await isRahatTeam\(\)\)\) return null;/);
    expect(page.indexOf("isRahatTeam()")).toBeLessThan(page.indexOf('rpc("team_schools")'));
    expect(page).toMatch(/readData\(await supabase\.rpc\("team_schools"\)\)/);
    expect(page).not.toMatch(/\.data \?\?/);
  });
});
