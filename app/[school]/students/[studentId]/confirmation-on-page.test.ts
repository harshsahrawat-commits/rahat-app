import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A child's record shows Confirmation only while he is at the school, and
// "Ask family" only to whoever admits children for him, as the database
// decides. confirmation.test.ts tests the rule itself and
// supabase/rls.integration.test.ts compares it with the database; vitest here
// cannot render the page, so this reads the code that hands the rule its
// facts, as health-on-page.test.ts does for Health (review of #1585).

const here = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const page = stripComments(readFileSync(path.join(here, "page.tsx"), "utf8"));
const asked = page.slice(page.indexOf("confirmationBox({"), page.indexOf("});", page.indexOf("confirmationBox({")));
const shown = page.slice(page.indexOf("<FamilyConfirmation"), page.indexOf("/>", page.indexOf("<FamilyConfirmation")));

describe("Confirmation on a child's record", () => {
  it("Ask family goes by what the person may do for this child, so admitting children for 4-A gives none in 8-B", () => {
    expect(asked).toMatch(/admits: isAdmin \|\| codes\.includes\("pupils\.admit"\),/);
    expect(shown).toMatch(/mayAsk=\{box\.mayAsk\}/);
  });

  it("A child's own archiving and last day decide whether he is still at the school", () => {
    expect(asked).toMatch(/archived: Boolean\(student\.archived_at\),/);
    expect(asked).toMatch(/leftOn: leaving\?\.leftOn \?\? null,/);
    expect(asked).toMatch(/placedToday: placeNow !== null,/);
  });

  it("Once he has left, the family's answers are not even read", () => {
    expect(page).toMatch(/const readsConfirmation = box\.shown && /);
    expect(page).toMatch(/readsConfirmation\s*\?\s*await Promise\.all\(\[\s*supabase\.rpc\("child_details_confirmation"/);
  });
});
