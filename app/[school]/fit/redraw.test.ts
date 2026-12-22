// Fit my school's buttons draw the page again after they act (docs/fit-my-school.md).
// A bare router.refresh() can miss the redraw in Next.js 15.5 and leave a
// button on "Sending…" (#252), so they go through useRefreshPage, which nudges
// it. Client components have no render test here, so this reads their source.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FILES = ["FitAsk.tsx", "FitRequestButtons.tsx"];

describe("Fit my school's buttons", () => {
  it.each(FILES)("%s draws the page again through useRefreshPage, never a bare router.refresh(), so a button is never left on Sending… (#252)", (file) => {
    const source = readFileSync(join(__dirname, file), "utf8");
    expect(source).toContain("useRefreshPage()");
    expect(source).not.toMatch(/router\.refresh\(|useRouter\(|window\.location\.reload\(/);
  });
});
