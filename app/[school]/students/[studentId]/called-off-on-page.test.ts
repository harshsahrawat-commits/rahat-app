import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A child's page says a called-off move's reason only as far as the reader
// may know it: that the child is leaving goes to whoever could read the
// leaving (student_admissions_read), and nobody else. vitest here cannot
// render the page, so this reads the line that hands calledOffReason() its
// answer, as health-on-page.test.ts does (review of #1635).

const here = path.dirname(fileURLToPath(import.meta.url));
const page = readFileSync(path.join(here, "page.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/[^\n]*/g, "");

describe("A called-off move on a child's page", () => {
  it("says the child is leaving only when the page could read the leaving", () => {
    expect(page).toMatch(/calledOffReason\(moveCalledOff\.reason, Boolean\(leaving\?\.leftOn\)\)/);
    expect(page.match(/moveCalledOff\.reason/g)).toHaveLength(1);
  });
});
