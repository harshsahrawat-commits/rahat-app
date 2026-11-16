import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Salaries shows every employee's pay, so only whoever looks after salaries
// at this school today may open any of its pages (docs/pay.md; the owner's
// decision 3a of 15 November 2026). vitest here cannot render a page, so this
// reads the code: each page asks salariesForPage() before it reads anything,
// that asks the database's own schools_i_pay() for this school, and every
// read names this school, through the person's own client.

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const read = (...parts: string[]) => stripComments(readFileSync(path.join(...parts), "utf8"));
const pages = {
  Salaries: read(here, "page.tsx"),
  "a month": read(here, "[month]", "page.tsx"),
  "a person's month": read(here, "[month]", "[staffId]", "page.tsx"),
};
const reads = read(root, "lib", "pay", "salaries-reads.ts");

describe("Salaries opens only for whoever looks after salaries", () => {
  it("asks the database whether the person looks after salaries at this school today", () => {
    expect(reads).toMatch(/const actor = await staffForPage\(slug\);\s*if \(!actor\) return null;/);
    expect(reads).toMatch(/readData\(await actor\.supabase\.rpc\("schools_i_pay"\)\)/);
    expect(reads).toMatch(/return schools\.includes\(actor\.schoolId\) \? actor : null;/);
  });

  for (const [name, src] of Object.entries(pages)) {
    it(`${name}: asks salariesForPage() before anything is read, and answers not found otherwise`, () => {
      expect(src, name).toMatch(/const actor = await salariesForPage\(school\);\s*if \(!actor\) (notFound\(\)|return null);/);
      expect(src.indexOf("salariesForPage(school)"), name).toBeLessThan(src.search(/await read(SalaryMonths|SalaryMonth|StaffMonth)\(/));
      expect(src, name).not.toMatch(/\.from\(|\.rpc\(|createAdminClient|service_role/);
    });
  }

  it("every read names this school, through the person's own client", () => {
    const chains = reads.split(/\.from\("(?:payslips|staff|pay_batches)"\)/).slice(1);
    // The saves, a month's staff and payslips, and one person and their payslips.
    expect(chains.length).toBe(5);
    for (const chain of chains) {
      const end = chain.search(/\.(range|maybeSingle)\(/);
      expect(end).toBeGreaterThan(0);
      expect(chain.slice(0, end)).toMatch(/\.eq\("school_id", actor\.schoolId\)/);
    }
    expect(reads).toMatch(/supabase\.rpc\("pay_month_counts", \{ p_school: actor\.schoolId, p_month: month \}\)/);
    expect(reads).not.toMatch(/createAdminClient|service_role/);
  });

  it("Tick paid sends one key for one save: the same month, people and day again keep it, anything else gets a new one", () => {
    const tick = read(here, "[month]", "TickPaid.tsx");
    expect(tick).toMatch(/const what = JSON\.stringify\(\[month, staffIds, day\]\);/);
    expect(tick).toMatch(/try \{\s*if \(attempt\.current\?\.what !== what\) attempt\.current = \{ key: crypto\.randomUUID\(\), what \};\s*const result = await tickPay\(slug, \{ month, key: attempt\.current\.key, staffIds, paidOn: day \}\);/);
    expect(tick).toMatch(/if \(result\.ok\) \{[\s\S]*?attempt\.current = null;/);
    // Only the button pressed says it is saving.
    expect(tick).toMatch(/\{busy === "paid" \? words\.saving : words\.tickPaid\}/);
    expect(tick).toMatch(/\{busy === "unpaid" \? words\.saving : words\.untick\}/);
  });

  it("opens a month only up to this one, and a person only by an id of this school's staff", () => {
    expect(pages["a month"]).toMatch(/if \(!first \|\| first > monthOf\(today\)\) notFound\(\);/);
    expect(pages["a person's month"]).toMatch(/if \(!first \|\| first > monthOf\(todayInIndia\(\)\) \|\| !isUuid\(staffId\)\) return null;/);
    expect(reads).toMatch(/\.from\("staff"\)\.select\("id, full_name, joined_on, left_on"\)\.eq\("school_id", actor\.schoolId\)\.eq\("id", staffId\)\.maybeSingle\(\)/);
  });
});
