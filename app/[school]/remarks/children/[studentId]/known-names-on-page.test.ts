import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A classmate's name spoken into a child's remark is written as the school
// writes it (#1550) only if this page hands the box the names that
// readKnownNames() reads: the child and the classmates the teacher may see
// (tested in ../../read.test.ts). Vitest here cannot render the page, so this
// reads the code that passes them to the remark box, as
// app/[school]/students/[studentId]/health-on-page.test.ts does for a child's
// page. The review of #1586 found that `known={[page.name]}` passed every test.

const here = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const page = stripComments(readFileSync(path.join(here, "page.tsx"), "utf8"));
const start = page.indexOf("<RemarkWriter");
const remarkBox = page.slice(start, page.indexOf("/>", start));

describe("A child's remark page knows the classmates' names", () => {
  it("reads the child and the classmates the teacher may see, when Speak is on", () => {
    expect(page).toMatch(/const known = actor \? await readKnownNames\(actor, page\) : \[page\.name\];/);
  });

  it("hands those names to the remark box, so a classmate's name is written as the school writes it", () => {
    expect(start).toBeGreaterThan(-1);
    expect(remarkBox).toMatch(/\bknown=\{known\}/);
  });
});
