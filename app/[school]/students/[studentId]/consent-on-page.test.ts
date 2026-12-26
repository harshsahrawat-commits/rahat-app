import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A child's record says "Not answered" for exactly the families Rahat still
// asks, and a family is asked for as many days after the child's last one as
// the school chose (Settings, #1187). consent.test.ts tests the rule itself
// and supabase/rls.integration.test.ts compares it with the database; vitest
// here cannot render the page, so this reads the code that hands the rule its
// facts, as confirmation-on-page.test.ts does for Confirmation.

const here = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const page = stripComments(readFileSync(path.join(here, "page.tsx"), "utf8"));
const asked = page.slice(page.indexOf("familyAsked({"), page.indexOf("});", page.indexOf("familyAsked({")));

describe("Consent on a child's record", () => {
  it("Sunrise School keeps families 30 days: from the 31st day Kabir's record no longer says his family has not answered, because the page goes by the school's own number", () => {
    expect(asked).toMatch(/familyDays: settings\.familyLeaverAccessDays,/);
  });

  it("A child's own archiving and last day decide whether his family is still asked", () => {
    expect(asked).toMatch(/archived: Boolean\(student\.archived_at\),/);
    expect(asked).toMatch(/leftOn: leaving\?\.leftOn \?\? null,/);
    expect(asked).toMatch(/placedToday: placeNow !== null,/);
  });
});
