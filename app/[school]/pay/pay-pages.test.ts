import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// My pay and the payslip page show the signed-in person's OWN pay (docs/pay.md;
// the owner's decision 3a of 15 November 2026). The database's row rule lets
// whoever looks after salaries read the whole school's payslips
// (payslips_own_or_accounts_read), so a page that leaned on it alone would show
// an accountant everyone's months as "My pay". vitest here cannot render a
// page, so this reads the code: both pages read payslips only through
// lib/pay/reads.ts, and every read there names the person's own staff row and
// this school.

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const pages = {
  "My pay": stripComments(readFileSync(path.join(here, "page.tsx"), "utf8")),
  "the payslip": stripComments(readFileSync(path.join(here, "[month]", "page.tsx"), "utf8")),
};
const reads = stripComments(readFileSync(path.join(root, "lib", "pay", "reads.ts"), "utf8"));

describe("My pay and the payslip read only the person's own pay", () => {
  it("every read of payslips in lib/pay/reads.ts is of this school and the person's own staff row", () => {
    const chains = reads.split('.from("payslips")').slice(1);
    // My pay, a month's payslip, and the home page's paid-month line (two reads).
    expect(chains.length).toBe(4);
    for (const chain of chains) {
      // The chain of the read, up to where it closes: a range or a limit.
      const end = chain.search(/\.(range|limit)\(/);
      expect(end).toBeGreaterThan(0);
      const query = chain.slice(0, end);
      expect(query).toMatch(/\.eq\("school_id", actor\.schoolId\)/);
      expect(query).toMatch(/\.eq\("staff_id", actor\.staffId\)/);
    }
    // The reads go through the person's own client, never the service role.
    expect(reads).not.toMatch(/createAdminClient|service_role/);
  });

  for (const [name, src] of Object.entries(pages)) {
    it(`${name}: reads payslips only through lib/pay/reads.ts, as the signed-in member of staff`, () => {
      expect(src, name).not.toMatch(/\.from\(\s*["']payslips["']\s*\)/);
      expect(src, name).not.toMatch(/createAdminClient|service_role/);
      expect(src, name).toMatch(/from "@\/lib\/pay\/reads"/);
      expect(src, name).toMatch(/const actor = await staffForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    });
  }

  it('"I have not received it" checks the month is the person\'s own through lib/pay/reads.ts, never the database\'s rule alone', () => {
    const ask = stripComments(readFileSync(path.join(root, "app", "actions", "pay-ask.ts"), "utf8"));
    expect(ask).not.toMatch(/\.from\(\s*["']payslips["']\s*\)/);
    expect(ask).not.toMatch(/createAdminClient|service_role/);
    expect(ask).toMatch(/await readMyPayslip\(who\.actor, month\)/);
  });

  it("My pay reads every month the person has; the payslip, the version in force of one", () => {
    expect(pages["My pay"]).toMatch(/await readMyMonths\(actor\)/);
    expect(pages["the payslip"]).toMatch(/await readMyPayslip\(actor, first\);\s*if \(!row\) notFound\(\);/);
    // A month's payslip is the highest version of that month.
    expect(reads).toMatch(/\.eq\("month", month\)\s*\.order\("version", \{ ascending: false \}\)\s*\.limit\(1\)/);
    // My pay pages through every version, so no month is left off.
    expect(reads).toMatch(/\.range\(from, from \+ PAGE - 1\)/);
    expect(reads).toMatch(/if \(page\.length < PAGE\) break;/);
  });
});
