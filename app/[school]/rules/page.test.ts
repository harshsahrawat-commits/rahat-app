import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * School rules' page wiring (audit F-045), read from its source: vitest here
 * cannot render a Server Component. What each person reads is the database's
 * answer and the view's (lib/rulebook/view.test.ts); this holds the page to
 * reading the rulebook through the person's own session and to giving the
 * admin, and only the admin, who each line is for and the corrections.
 */

const code = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const page = code("app/[school]/rules/page.tsx");

describe("the School rules page", () => {
  it("reads the rulebook through the person's own session, so the database decides which lines they read", () => {
    expect(page).toMatch(/readRulebookRows\(actor\.supabase, actor\.schoolId\)/);
    expect(page).not.toMatch(/createAdminClient|service_role/);
  });

  it("gives who each line is for and the corrections to the admin alone", () => {
    expect(page).toMatch(/const admin = isAdminRole\(actor\.role\);/);
    expect(page).toMatch(/admin \? readWhoFor\(actor\.supabase, actor\.schoolId\) : null/);
    expect(page).toMatch(/rulebookView\(rows, who\)/);
    expect(page).toMatch(/admin \? \(\s*<AdminRule /);
  });

  it("tells Mr Dev (teacher; Maths, Class 6) that none of the rules are for him when the read holds none, and keeps 'no rules yet' for the admin of a school with none", () => {
    expect(page).toMatch(/\{admin \? WORDS\.none : WORDS\.noneForYou\}/);
  });

  it("names a retired kind in the admin's For box rather than 'no longer in the lists'", () => {
    const rule = code("app/[school]/rules/AdminRule.tsx");
    expect(rule).toMatch(/label: line\.forName \?\? W\.unknownWho/);
  });

  it("turns away anyone who is not on the school's staff", () => {
    expect(page).toMatch(/const actor = await staffForPage\(school\);\s*if \(!actor\) notFound\(\);/);
  });
});
