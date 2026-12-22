// What the "After Mrs Gupta leaves" section on a leaving teacher's page does
// after Apply or Give saves, read from its source: the redraw that brings the
// handed-over list can get stuck in Next.js 15.5 (#252), which no stand-in
// database shows, and journey 17 caught it once (#1588's run, 22 December 2026).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(join(__dirname, "NoticePlan.tsx"), "utf8");

describe("After Sunita leaves, on her page in School set-up", () => {
  it("once Anita gives Sunita's classes to Neha Kapoor, or applies Rahat's plan, the handed-over list shows them without a reload, past the Next.js 15.5 stall (#252)", () => {
    // Each successful save waits for the list, the list's arrival ends the wait, and the page is nudged meanwhile.
    expect(src).toMatch(/useRedrawNudge\(awaitingList, awaitingList\)/);
    expect(src).toMatch(/useEffect\(\(\) => setAwaitingList\(false\), \[handedOver\]\)/);
    // Apply and Give each start the wait once they have answered, before the page is read again.
    expect(src.match(/setAwaitingList\(true\);\n\s*router\.refresh\(\);/g)).toHaveLength(2);
    // Each save clears the wait before it answers, so a second save still starts a nudge of its own.
    expect(src.match(/setAwaitingList\(false\);\n\s*const result = await (applyNoticePlan|giveTheRest)\(/g)).toHaveLength(2);
  });
});
