// Holds .github/workflows/journeys.yml to the owner's answer of 9 December
// 2026 (2a): the "User journeys" check walks the journeys on GitHub's machines
// for every pull request while the repository is public, is skipped while it
// is private (a skipped check counts as passed), skips the rules robot's
// copies, and runs every morning on main whatever the repository's visibility.
// Its verdict job must still give a verdict when a journey failed, and pass
// only when every journey passed. Each job's `if:` is worked out here for each
// case the way GitHub would, and the verdict step's own script is run.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WORKFLOW = readFileSync(path.join(__dirname, "../.github/workflows/journeys.yml"), "utf8");

type Case = { event: "pull_request" | "schedule" | "workflow_dispatch"; isPrivate: boolean; headRef: string };

// The lines of one job, from its key under `jobs:` to the next job's key.
function jobLines(job: string): string[] {
  const lines = WORKFLOW.split("\n");
  const start = lines.findIndex((l) => l === `  ${job}:`);
  if (start < 0) throw new Error(`journeys.yml has no job called ${job}`);
  const end = lines.findIndex((l, i) => i > start && /^ {2}[a-z]/.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

// The job's own `if:`, the one indented under the job itself, not a step's.
function jobCondition(job: string): string {
  const found = jobLines(job).filter((l) => /^ {4}if:/.test(l));
  if (found.length !== 1) throw new Error(`The ${job} job should have one condition of its own, found ${found.length}`);
  return found[0].replace(/^ {4}if:\s*/, "").trim();
}

// Whether GitHub would start the job. A condition with no status function
// (always(), success(), failure(), cancelled()) gets GitHub's own success() in
// front of it, so a job that needs a failed one is then skipped.
function runs(job: string, c: Case, needsSucceeded = true): boolean {
  const condition = jobCondition(job);
  const withStatus = /\b(always|success|failure|cancelled)\(\)/.test(condition) ? condition : `success() && (${condition})`;
  const js = withStatus
    .replace(/github\.event_name/g, JSON.stringify(c.event))
    .replace(/github\.event\.repository\.private/g, String(c.isPrivate))
    .replace(/github\.head_ref/g, JSON.stringify(c.headRef))
    .replace(/always\(\)/g, "true")
    .replace(/success\(\)/g, String(needsSucceeded))
    .replace(/failure\(\)/g, String(!needsSucceeded))
    .replace(/cancelled\(\)/g, "false")
    .replace(/'([^']*)'/g, (_m, s: string) => JSON.stringify(s))
    .replace(/([!=])=(?!=)/g, "$1==");
  if (/[a-zA-Z_]+\.[a-zA-Z_]|\(\)/.test(js.replace(/"[^"]*"/g, ""))) {
    throw new Error(`The test cannot work out this condition: ${condition}`);
  }
  return Boolean(new Function(`return (${js});`)());
}

const PUBLIC_PR: Case = { event: "pull_request", isPrivate: false, headRef: "claude/new-work" };
const PRIVATE_PR: Case = { event: "pull_request", isPrivate: true, headRef: "claude/new-work" };

describe("When the User journeys check walks the journeys", () => {
  it("walks them on a pull request while the repository is public", () => {
    expect(runs("walk", PUBLIC_PR)).toBe(true);
    expect(runs("user-journeys", PUBLIC_PR)).toBe(true);
  });

  it("skips them on a pull request while the repository is private, so the Mac is never asked", () => {
    expect(runs("walk", PRIVATE_PR)).toBe(false);
    expect(runs("user-journeys", PRIVATE_PR)).toBe(false);
  });

  it("skips the rules robot's copies, which change no screen, even while the repository is public", () => {
    const robot: Case = { event: "pull_request", isPrivate: false, headRef: "shared-rules-copy" };
    expect(runs("walk", robot)).toBe(false);
    expect(runs("user-journeys", robot)).toBe(false);
  });

  it("walks them every morning on main, public or private", () => {
    for (const isPrivate of [false, true]) {
      const morning: Case = { event: "schedule", isPrivate, headRef: "" };
      expect(runs("walk", morning)).toBe(true);
      expect(runs("user-journeys", morning)).toBe(true);
    }
  });

  it("walks them when someone starts the check by hand, public or private", () => {
    for (const isPrivate of [false, true]) {
      const byHand: Case = { event: "workflow_dispatch", isPrivate, headRef: "" };
      expect(runs("walk", byHand)).toBe(true);
      expect(runs("user-journeys", byHand)).toBe(true);
    }
  });

  it("still gives its verdict when a journey failed, instead of being skipped and counted as passed", () => {
    expect(runs("user-journeys", PUBLIC_PR, false)).toBe(true);
    expect(runs("user-journeys", { event: "schedule", isPrivate: true, headRef: "" }, false)).toBe(true);
  });
});

// The test stack is made with the day's own dates: its sample school's last
// month of salaries, for one. A wait after that walked a new month against the
// old month's school and failed journey 8 (#1677).
describe("Where the walk waits for midnight in India", () => {
  it("waits before the test school is made, so the school belongs to the day the walk runs on", () => {
    const lines = jobLines("walk");
    const waits = lines.findIndex((l) => l.trim() === "run: node --experimental-strip-types journeys/wait-for-new-day.ts");
    const makes = lines.findIndex((l) => l.trim() === "uses: ./.github/actions/test-stack");
    expect(waits).toBeGreaterThan(-1);
    expect(makes).toBeGreaterThan(waits);
  });
});

// The verdict step's script, as the workflow writes it.
function verdictScript(): string {
  const lines = jobLines("user-journeys");
  const named = lines.findIndex((l) => l.trim() === "- name: Pass only when every journey passed");
  if (named < 0) throw new Error("The user-journeys job has no step called Pass only when every journey passed");
  const run = lines.findIndex((l, i) => i > named && /^ {8}run: \|$/.test(l));
  const body: string[] = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith(" ".repeat(10))) break;
    body.push(line.slice(10));
  }
  return body.join("\n");
}

function verdict(walkResult: string): number | null {
  return spawnSync("bash", ["-c", verdictScript()], { env: { ...process.env, WALK_RESULT: walkResult }, encoding: "utf8" }).status;
}

describe("What the User journeys check says", () => {
  it("passes when every journey passed", () => {
    expect(verdict("success")).toBe(0);
  });

  it("fails when a journey failed, was cancelled or never ran", () => {
    for (const result of ["failure", "cancelled", "skipped"]) expect(verdict(result)).toBe(1);
  });
});
