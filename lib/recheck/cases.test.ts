// Holds the re-check's table of cases to the registry and to the tests it
// names: every registered flow has a case, every case belongs to a registered
// flow, and each case's test stands under that name, not commented out and
// not switched off, in a file CI runs, so a case cannot outlive the test
// that proves it.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RECHECK_CASES } from "./cases";
import { RECHECKS, recheckFor } from "./registry";

const ROOT = path.join(__dirname, "../..");
const sources = new Map<string, string>();
const sourceOf = (file: string) => {
  if (!sources.has(file)) sources.set(file, readFileSync(path.join(ROOT, file), "utf8"));
  return sources.get(file)!;
};
/** The files `npm run test:rls` names: the tests that need a database, which CI runs as "RLS integration". */
const WITH_DATABASE = (JSON.parse(sourceOf("package.json")) as { scripts: Record<string, string> }).scripts["test:rls"]!
  .split(/\s+/)
  .filter((word) => word.endsWith(".test.ts"));

describe("the re-check's table of cases", () => {
  it("has a case for everything the registry answers for", () => {
    const covered = new Set(RECHECK_CASES.map((c) => `${c.flow}|${c.change}`));
    expect(RECHECKS.map((r) => `${r.flow}|${r.change}`).filter((key) => !covered.has(key))).toEqual([]);
  });

  it("names only flows the registry holds, each case saying what changes, what was arranged and what Rahat does", () => {
    for (const c of RECHECK_CASES) {
      expect(recheckFor(c.flow, c.change), `${c.flow} (${c.change})`).not.toBeNull();
      for (const words of [c.when, c.given, c.then]) expect(words.trim().length, c.test.name).toBeGreaterThan(0);
    }
  });

  it("names for each case a test that exists, word for word, and is not commented out", () => {
    for (const c of RECHECK_CASES) {
      expect(existsSync(path.join(ROOT, c.test.file)), c.test.file).toBe(true);
      // The test opens its own line, so one behind `//` or inside `it.skip(` does not count.
      const opens = sourceOf(c.test.file).split("\n").some((line) => line.trimStart().startsWith(`it(${JSON.stringify(c.test.name)},`));
      expect(opens, `${c.test.file}: ${c.test.name}`).toBe(true);
    }
  });

  it("names only files with no test switched off", () => {
    // The tenant suite's one switch is for the whole file, off when no database is given (`rlsDescribe`); CI gives one.
    const OFF = /\b(?:it|test|describe)\.(?:skip|todo|only|skipIf|runIf)\b|\bx(?:it|describe)\(/g;
    for (const file of new Set(RECHECK_CASES.map((c) => c.test.file))) {
      const found = (sourceOf(file).match(OFF) ?? []).filter((m) => m !== "describe.skip" || !file.endsWith(".integration.test.ts"));
      expect(found, file).toEqual([]);
      if (file.endsWith(".integration.test.ts")) expect(sourceOf(file).match(/\bdescribe\.skip\b/g) ?? [], file).toHaveLength(1);
    }
  });

  it("names only tests CI runs: beside their source for `npm test`, or listed in `npm run test:rls` when they need a database", () => {
    expect(WITH_DATABASE).toContain("supabase/rls.integration.test.ts");
    for (const file of new Set(RECHECK_CASES.map((c) => c.test.file))) {
      expect(file.endsWith(".test.ts"), file).toBe(true);
      if (file.endsWith(".integration.test.ts")) expect(WITH_DATABASE, file).toContain(file);
    }
  });
});
