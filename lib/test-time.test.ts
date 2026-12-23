// The time limits in lib/test-time.ts, and the guard that keeps every test's
// own limit going through testLimit(), so that the owner's Mac runner, which
// multiplies every limit by TEST_TIME_SCALE, reaches it too. Tests that only
// run by hand with paid keys (*.live.test.ts) are left out: they never run on
// a CI machine.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { TEST_TIME_SCALE, testLimit, timeScaleFrom } from "./test-time";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TESTS = new Set(["it", "test", "describe"]);
const HOOKS = new Set(["beforeAll", "beforeEach", "afterAll", "afterEach"]);

/** Each place in `source` where a test, suite or hook imported from Vitest sets its own time limit without testLimit(), as "file:line". */
function bareLimits(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  // Only Vitest's own functions: a test file may name a helper `test`.
  const vitest = new Map<string, string>();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== "vitest") continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) vitest.set(el.name.text, (el.propertyName ?? el.name).text);
    }
  }
  const found: string[] = [];
  const isLimit = (node: ts.Expression) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "testLimit";
  const report = (node: ts.Node) => found.push(`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`);
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      // it(...), it.skipIf(x)(...), describe.each(rows)(...): follow the callee down to its name.
      let callee: ts.Expression = node.expression;
      while (ts.isPropertyAccessExpression(callee) || ts.isCallExpression(callee)) callee = callee.expression;
      const name = ts.isIdentifier(callee) ? vitest.get(callee.text) : undefined;
      if (name && (TESTS.has(name) || HOOKS.has(name))) {
        node.arguments.forEach((arg, i) => {
          if (i === 0 && TESTS.has(name)) return; // the test's name
          if (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) return;
          if (ts.isObjectLiteralExpression(arg)) {
            for (const prop of arg.properties) {
              if (ts.isPropertyAssignment(prop) && prop.name.getText(sf) === "timeout" && !isLimit(prop.initializer)) report(prop);
            }
            return;
          }
          if (!isLimit(arg)) report(arg);
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("test time limits", () => {
  it("reads the scale, and falls back to 1 for anything that is not a number of at least 1", () => {
    expect(timeScaleFrom("8")).toBe(8);
    expect(timeScaleFrom("2.5")).toBe(2.5);
    expect(timeScaleFrom(undefined)).toBe(1);
    expect(timeScaleFrom("")).toBe(1);
    expect(timeScaleFrom("fast")).toBe(1);
    expect(timeScaleFrom("0")).toBe(1);
    expect(timeScaleFrom("0.5")).toBe(1);
  });

  it("scales a test's own limit by this machine's scale", () => {
    expect(testLimit(30_000)).toBe(Math.round(30_000 * TEST_TIME_SCALE));
  });

  it("finds a bare limit wherever Vitest takes one, and nowhere else", () => {
    const source = [
      'import { it as check, test, beforeAll, describe } from "vitest";',
      'import { testLimit } from "@/lib/test-time";',
      'check("a", () => {}, 30_000);',
      'check.skipIf(false)("b", { timeout: 60_000 }, () => {});',
      "beforeAll(() => {}, 1000);",
      'describe("c", { timeout: LIMIT }, () => {});',
      'check("d", () => {}, testLimit(30_000));',
      'test("e", { timeout: testLimit(60_000) }, () => {});',
      "beforeAll(() => {}, testLimit(1000));",
      'check.each([1, 2])("f %i", () => {});',
    ].join("\n");
    expect(bareLimits("x.test.ts", source)).toEqual(["x.test.ts:3", "x.test.ts:4", "x.test.ts:5", "x.test.ts:6"]);
    // A helper of the file's own that happens to be called `test` is not Vitest's.
    expect(bareLimits("y.test.ts", "const test = (a: number, b: number) => a + b;\ntest(17, 20);")).toEqual([]);
  });

  it("every test that runs on a CI machine sets its own limit through testLimit()", () => {
    const files = execFileSync("git", ["ls-files", "--", "*.test.ts"], { cwd: REPO_ROOT, encoding: "utf8" })
      .split("\n")
      .map((s) => s.trim())
      .filter((f) => f && !f.endsWith(".live.test.ts"));
    expect(files.length).toBeGreaterThan(100);
    const bare = files.flatMap((f) => bareLimits(f, readFileSync(path.join(REPO_ROOT, f), "utf8")));
    expect(bare).toEqual([]);
    // It parses every test file in the repository, about a thousand: 2.5 to 4.5 s
    // on GitHub's runners on 22 December 2026, and 5.4 s once, past the default 5 s.
  }, testLimit(20000));
});
