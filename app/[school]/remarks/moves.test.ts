// Every move inside Remarks goes through NudgedLink (./NudgedLink.tsx). A plain
// link can leave the next page unshown in Next.js 15.5 until the teacher presses
// a key, though its page has arrived (#252): in journey 36 on 22 December 2026
// the class list never came after "← List", and the child's page never came
// after Write. Server pages have no render test here, so this reads their source.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The Remarks screens and the list they share. The child's name in the list
// leads out of Remarks, to the child's page, and stays a plain link.
const FILES: [string, number][] = [
  ["page.tsx", 0],
  ["groups/[groupId]/page.tsx", 0],
  ["sections/[sectionId]/page.tsx", 0],
  ["children/[studentId]/page.tsx", 0],
  ["RosterTable.tsx", 1],
];

describe("moving between the Remarks screens", () => {
  it.each(FILES)("%s moves inside Remarks only by NudgedLink, so the next page never waits for a key press (#252)", (file, plain) => {
    const source = readFileSync(join(__dirname, file), "utf8");
    expect(source).toMatch(/import NudgedLink from "[./]+NudgedLink";/);
    const links = source.match(/<Link\b[^>]*>/g) ?? [];
    expect(links).toHaveLength(plain);
    for (const link of links) expect(link).toContain("/students/");
  });
});
