import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { checkDocHeader, parseFrontMatter } from "./docs-front-matter";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Markdown allowed outside docs/: the rule file CLAUDE.md (loaded in full, so
 * it carries no header), the short README GitHub shows on the repository page,
 * agent definitions and skills, which carry their own front matter for Claude
 * Code, and the Markdown a generated NextGen package keeps in Git beside its manifest
 * (its README and validation results; .gitignore, and
 * docs/nextgen-generation-contract.md).
 */
const ALLOWED_OUTSIDE_DOCS = [
  /^CLAUDE\.md$/,
  /^README\.md$/,
  /^\.claude\/agents\/[^/]+\.md$/,
  /^\.claude\/skills\/[^/]+\/SKILL\.md$/,
  /^artifacts\/nextgen\//,
];

/** Every tracked Markdown file. `git ls-files` sees what CI checks out. */
function trackedMarkdown(): string[] {
  const out = execFileSync("git", ["ls-files", "--", "*.md"], { cwd: REPO_ROOT, encoding: "utf8" });
  return out.split("\n").map((s) => s.trim()).filter(Boolean);
}

const LIVING = [
  "---",
  "purpose: How Rahat models a school",
  "read_when: Changing sessions, Classes or Sections",
  "kind: living",
  "verified: 2026-10-01 at e8a220d",
  "---",
  "",
  "# School architecture",
].join("\n");

const PLAN = [
  "---",
  "purpose: The steps before a school's data is loaded",
  "read_when: Picking up the pre-load work",
  "kind: plan",
  "delete_when: The done-gate passes and the lasting parts have moved into the living documents",
  "verified: 2026-10-01 at e8a220d",
  "---",
  "",
  "# Plan",
].join("\n");

describe("checkDocHeader", () => {
  it("accepts a living document and a plan", () => {
    expect(checkDocHeader(LIVING)).toEqual([]);
    expect(checkDocHeader(PLAN)).toEqual([]);
  });

  it("reads the values as written", () => {
    expect(parseFrontMatter(LIVING).fields).toEqual({
      purpose: "How Rahat models a school",
      read_when: "Changing sessions, Classes or Sections",
      kind: "living",
      verified: "2026-10-01 at e8a220d",
    });
  });

  it("refuses a file with no header", () => {
    expect(checkDocHeader("# School architecture\n")).toEqual([
      "the file does not start with a '---' header line",
    ]);
  });

  it("refuses a header that is never closed", () => {
    expect(checkDocHeader("---\npurpose: x\n# Title\n")).toEqual(["the header has no closing '---' line"]);
  });

  it("names each missing key", () => {
    const problems = checkDocHeader("---\nkind: living\n---\n");
    expect(problems).toEqual(["missing 'purpose'", "missing 'read_when'", "missing 'verified'"]);
  });

  it("requires delete_when on a plan, and refuses it on a living document", () => {
    expect(checkDocHeader(PLAN.replace(/^delete_when: .*\n/m, ""))).toEqual([
      "a plan needs 'delete_when': the condition that finishes it",
    ]);
    expect(checkDocHeader(LIVING.replace("kind: living", "kind: living\ndelete_when: never"))).toEqual([
      "'delete_when' is only for plans; a living document has none",
    ]);
  });

  it("refuses an unknown kind and an unknown key", () => {
    expect(checkDocHeader(LIVING.replace("kind: living", "kind: draft"))).toEqual([
      "'kind' is 'draft'; it must be living or plan",
    ]);
    expect(checkDocHeader(LIVING.replace("kind: living", "kind: living\nowner: Harsh"))).toEqual([
      "unknown key 'owner' (allowed: purpose, read_when, kind, delete_when, verified)",
    ]);
  });

  it("checks the verified date and commit", () => {
    expect(checkDocHeader(LIVING.replace("2026-10-01 at e8a220d", "1 October"))).toEqual([
      "'verified' is '1 October'; write it as 'YYYY-MM-DD at <commit>'",
    ]);
    expect(checkDocHeader(LIVING.replace("2026-10-01 at e8a220d", "2026-10-01"))).toHaveLength(1);
    expect(checkDocHeader(LIVING.replace("2026-10-01 at e8a220d", "2026-10-01 at main"))).toHaveLength(1);
    expect(checkDocHeader(LIVING.replace("2026-10-01", "2026-02-30"))).toEqual([
      "'verified' has no such date: '2026-02-30 at e8a220d'",
    ]);
  });

  // A real YAML parser would read these differently from the text as written,
  // so the header GitHub shows would not be the header this test checked.
  it("refuses values YAML would not read as plain text", () => {
    // " #" starts a YAML comment: "Issue #135" would be read as "Issue".
    for (const value of ["Rules: the short list", "#5 in the list", "'quoted'", "- a list", "Issue #135"]) {
      const source = LIVING.replace("How Rahat models a school", value);
      expect(checkDocHeader(source), value).toHaveLength(1);
    }
    expect(checkDocHeader(LIVING.replace("How Rahat models a school", "Sections 8-B and 10-A at 10:30"))).toEqual([]);
  });

  it("refuses a repeated key and a line that is not key: value", () => {
    expect(checkDocHeader(LIVING.replace("kind: living", "kind: living\nkind: plan"))).toContain(
      "header line 5 repeats 'kind'",
    );
    expect(checkDocHeader(LIVING.replace("kind: living", "kind: living\n  more text"))).toHaveLength(1);
  });
});

describe("documentation lives in docs/, and every docs/ file has a header", () => {
  const files = trackedMarkdown();

  it("finds the tracked Markdown", () => {
    // A floor, so a broken listing cannot pass vacuously.
    expect(files.filter((f) => f.startsWith("docs/")).length).toBeGreaterThanOrEqual(10);
  });

  it("keeps Markdown outside docs/ to CLAUDE.md, README.md, agent definitions, skills and the NextGen package", () => {
    const outside = files.filter((f) => !f.startsWith("docs/"));
    expect(outside.filter((f) => !ALLOWED_OUTSIDE_DOCS.some((re) => re.test(f)))).toEqual([]);
  });

  it("gives every Markdown file in docs/ a valid header", () => {
    const report = files
      .filter((f) => f.startsWith("docs/"))
      .flatMap((f) => checkDocHeader(readFileSync(path.join(REPO_ROOT, f), "utf8")).map((p) => `  ${f}: ${p}`));
    if (report.length > 0) {
      throw new Error(
        `Markdown in docs/ without a valid header (CLAUDE.md, "Documenting the work"):\n` +
          `${report.join("\n")}\n\n` +
          `Fix: start the file with the header described in lib/docs-front-matter.ts.`,
      );
    }
  });
});
