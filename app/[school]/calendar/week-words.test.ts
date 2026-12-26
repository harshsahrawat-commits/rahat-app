// A day of the week view can be narrower than one long word of a lesson's
// title, so the word breaks onto the next line instead of being cut (#1707).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("a long word such as Environmental breaks onto the next line in the Calendar's week", () => {
  it.each([
    ["a staff member's Calendar", "app/[school]/calendar/EntryButton.tsx"],
    ["a parent's Calendar", "app/parent/FamilyEntryButton.tsx"],
  ])("on %s", (_, path) => {
    expect(readFileSync(path, "utf8")).toMatch(/className=\{`block w-full min-h-\[44px\][^`]*\bbreak-words\b/);
  });
});
