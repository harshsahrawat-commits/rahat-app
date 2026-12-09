// The form that adds a test to a teaching group, held to what a teacher must
// see after pressing Add test (#252). SOURCE SCANS, as
// app/[school]/surviving-screens.test.ts explains: vitest here has no DOM.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FORM = path.join(path.dirname(fileURLToPath(import.meta.url)), "TestDetailsForm.tsx");

function code(): string {
  return readFileSync(FORM, "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

describe("after Add test, the teacher lands on the new test's page (#252)", () => {
  it("opens the new test's page by a plain page load, which Next.js 15.5 cannot stall", () => {
    const src = code();
    expect(src).toMatch(/window\.location\.assign\(`\/\$\{props\.slug\}\/marks\/tests\/\$\{result\.testId\}/);
    expect(src).not.toMatch(/router\.push\(/);
  });

  it("stays busy until the new page has loaded, so a second press cannot add the same test twice", () => {
    const src = code();
    expect(src).toMatch(/setLeaving\(true\);\s*window\.location\.assign\(/);
    expect(src).toMatch(/const busy = pending \|\| leaving;/);
    expect(src).toMatch(/if \(busy\) return;/);
    expect(src).toMatch(/<PrimaryButton type="submit" busy=\{busy\}>/);
    expect(src).not.toMatch(/readOnly=\{pending\}/);
  });
});
