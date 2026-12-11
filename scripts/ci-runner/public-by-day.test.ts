// Holds .github/workflows/ci.yml to the owner's rule of 8 December 2026: the
// repository is public while he works, so the checks run free on GitHub's
// machines, and private when he goes offline, when the Mac takes them back.
// A self-hosted runner must never take a job while the repository is public
// (docs/operations.md, "Public by day"), so every place in the workflow that
// sends work to the Mac is worked out here for each case, the way GitHub would.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WORKFLOW = readFileSync(path.join(__dirname, "../../.github/workflows/ci.yml"), "utf8");

type Case = { ciRunner: string | null; isPrivate: boolean; headRef: string };

// Every expression that reads CI_RUNNER: the ${{ }} ones and the bare `if:` ones.
function runnerExpressions(): string[] {
  const found: string[] = [];
  for (const line of WORKFLOW.split("\n")) {
    if (line.trim().startsWith("#") || !line.includes("CI_RUNNER")) continue;
    const braced = [...line.matchAll(/\$\{\{(.*?)\}\}/g)].map((m) => m[1].trim());
    if (braced.length > 0) found.push(...braced);
    else {
      const bare = line.match(/^\s*if:\s*(.+)$/);
      if (bare) found.push(bare[1].trim());
    }
  }
  return found;
}

// GitHub's expressions here use only &&, ||, !, ==, !=, quoted strings and
// fromJSON, which mean the same in JavaScript once the contexts are filled in.
function evaluate(expression: string, c: Case): unknown {
  const js = expression
    .replace(/vars\.CI_RUNNER/g, JSON.stringify(c.ciRunner ?? ""))
    .replace(/github\.event\.repository\.private/g, String(c.isPrivate))
    .replace(/github\.head_ref/g, JSON.stringify(c.headRef))
    .replace(/fromJSON\(/g, "JSON.parse(")
    .replace(/([!=])=(?!=)/g, "$1==");
  if (/[a-zA-Z_]+\.[a-zA-Z_]/.test(js.replace(/JSON\.parse/g, "").replace(/'[^']*'|"[^"]*"/g, ""))) {
    throw new Error(`The test cannot work out this expression: ${expression}`);
  }
  return new Function(`return (${js});`)();
}

// What each kind of setting looks like when it sends the work to the Mac.
function goesToMac(value: unknown): boolean {
  if (Array.isArray(value)) return value.includes("rahat-mac");
  return value === 30 || value === "8" || value === "" || value === true;
}

function placesSentToMac(c: Case): string[] {
  return runnerExpressions().filter((e) => goesToMac(evaluate(e, c)));
}

describe("Where the checks run, public by day and private by night", () => {
  it("finds every place the workflow chooses between the Mac and GitHub's machines", () => {
    // Two jobs' runners and time limits, two test time scales, two npm caches,
    // the Postgres image and the two Mac-only steps.
    expect(runnerExpressions()).toHaveLength(11);
  });

  it("sends nothing to the Mac while the repository is public, even with CI_RUNNER set to mac", () => {
    expect(placesSentToMac({ ciRunner: "mac", isPrivate: false, headRef: "claude/new-work" })).toEqual([]);
  });

  it("sends both checks to the Mac once the repository is private again and CI_RUNNER is mac", () => {
    expect(placesSentToMac({ ciRunner: "mac", isPrivate: true, headRef: "claude/new-work" })).toHaveLength(11);
  });

  it("sends nothing to the Mac while the repository is private but CI_RUNNER is not set", () => {
    expect(placesSentToMac({ ciRunner: null, isPrivate: true, headRef: "claude/new-work" })).toEqual([]);
  });

  it("keeps the rules robot's pull requests on GitHub's machines while the repository is private", () => {
    expect(placesSentToMac({ ciRunner: "mac", isPrivate: true, headRef: "shared-rules-copy" })).toEqual([]);
  });
});

// Each job's time limit, worked out for one case. On GitHub's machines the
// Quality gates check takes 5 to 9 minutes; a 10-minute limit cut the rules
// robot's copy short twice during the build, and a check that is cut short
// never turns green, so the copy sat unmerged for a day (#1254).
function timeLimits(c: Case): unknown[] {
  return [...WORKFLOW.matchAll(/^\s*timeout-minutes:\s*\$\{\{(.*?)\}\}/gm)].map((m) => evaluate(m[1].trim(), c));
}

describe("How long each check may run before it is stopped", () => {
  it("gives both checks 20 minutes on GitHub's machines while the repository is public", () => {
    expect(timeLimits({ ciRunner: "mac", isPrivate: false, headRef: "claude/new-work" })).toEqual([20, 20]);
  });

  it("gives the rules robot's copies 20 minutes on GitHub's machines while the repository is private", () => {
    expect(timeLimits({ ciRunner: "mac", isPrivate: true, headRef: "shared-rules-copy" })).toEqual([20, 20]);
  });

  it("gives both checks 20 minutes on GitHub's machines when CI_RUNNER is not set", () => {
    expect(timeLimits({ ciRunner: null, isPrivate: true, headRef: "claude/new-work" })).toEqual([20, 20]);
  });

  it("keeps 30 minutes for both checks on the Mac", () => {
    expect(timeLimits({ ciRunner: "mac", isPrivate: true, headRef: "claude/new-work" })).toEqual([30, 30]);
  });
});
