// The line under a child's figure that says what the family was told under an attendance rule (audit F-050): Your
// Class, the attendance rules page of the principal and the admin, and the letter page all show it as
// familyWarnedLine() gives it, so a family warned before the rule changed is said as such on every one of them.
// SOURCE SCANS, as app/[school]/surviving-screens.test.ts explains: vitest here has no DOM. The line's words are
// tested in lib/attendance-rules/staff.test.ts, and what the readers fill in in their own tests.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const PAGES = [
  ["Your Class", "app/[school]/your-class/page.tsx", "c"],
  ["the attendance rules page of the principal and the admin", "app/[school]/classes/attendance-rules/page.tsx", "c"],
  ["the letter page", "app/[school]/students/[studentId]/attendance-letter/page.tsx", "child"],
] as const;

describe("what the family was told, on every page that shows a child under a rule (audit F-050)", () => {
  it.each(PAGES)("%s shows the line under the child as familyWarnedLine() gives it, a warning given before the rule changed included", (_page, file, child) => {
    const src = code(file);
    // Shown whenever there is a line, with nothing else deciding: a warning given before the rule changed has no
    // `warned` of its own, so a check such as `c.warned && ...` would hide it.
    const shown = new RegExp(`\\{familyWarnedLine\\(${child}\\) \\? <p className="[^"]*">\\{familyWarnedLine\\(${child}\\)\\}</p> : null\\}`, "g");
    expect(src.match(shown), file).toHaveLength(1);
    expect(src.match(/familyWarnedLine\(/g), file).toHaveLength(2);
  });
});
