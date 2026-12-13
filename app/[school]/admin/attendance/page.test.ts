// The attendance rules page puts the board sentence beside each line (D-1,
// audit F-158, check 2). The comparison itself is classBoardGaps() in
// lib/attendance-rules/setup.ts, tested there; this SOURCE SCAN (vitest here
// has no DOM, as app/[school]/surviving-screens.test.ts explains) holds the
// page to using it for both lines of every Class.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const PAGE = "app/[school]/admin/attendance/page.tsx";

describe("the attendance rules page points out a line below its board's", () => {
  it("Mrs Rao's Class 10 line at 70% shows the sentence: each Class's two lines are compared with the board's by classBoardGaps()", () => {
    const src = code(PAGE);
    expect(src).toMatch(/classBoardGaps\(\{\s*standardLevel: c\.standard_level,\s*board,\s*boardRule,\s*schoolRule\s*\}\)/);
    expect(src).toMatch(/board: view\(boardRule, gaps\.board\)/);
    expect(src).toMatch(/school: view\(schoolRule, gaps\.school\)/);
    expect(src).toMatch(/belowBoard: gap,/);
    // No line is drawn without its comparison.
    expect(src).not.toMatch(/belowBoard: null/);
  });
});
