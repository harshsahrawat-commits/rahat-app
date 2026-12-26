// When a document's page offers Correct beside an issued copy, read from its
// source: Correct opens the line naming the copy to correct (correctingLine),
// and on a relieving letter the person can only read that line is never shown
// (namesCorrecting(), #1573), so Correct must follow the same rule or it is a
// button that does nothing (part 48's fourth review of #1573, 22 December 2026).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(join(__dirname, "DocumentPage.tsx"), "utf8");
const RULE = "namesCorrecting({ aboutStaff: Boolean(view.staffId), canEdit })";

describe("Correct beside an issued copy on a document's page", () => {
  it("the admin's relieving letter for Mr Khan, with its correction sent to Mrs Kapoor (principal) to sign and so only readable, offers no Correct, because the line Correct would open is not shown there", () => {
    // The condition in front of the button that starts correcting, and the line it opens, ask the same rule.
    const at = src.indexOf("onClick={() => startCorrecting(entry.id)}");
    expect(at).toBeGreaterThan(0);
    expect(src.slice(src.lastIndexOf("{mayIssue", at), at)).toContain(RULE);
    expect(src).toContain(`const correctingLine = correctingNow && ${RULE} ? correctingNow : null;`);
  });
});
