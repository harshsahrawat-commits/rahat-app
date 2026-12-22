/**
 * Online payments (docs/fees.md, part 7), read from its source: the page
 * lists every kept change, not only the latest ones, and the admin's form
 * nudges the page to redraw after Save, so her change shows in that list
 * (#252; review of #1555).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const here = join(process.cwd(), "app/[school]/fees/ways");
const page = readFileSync(join(here, "page.tsx"), "utf8");
const form = readFileSync(join(here, "PayWaysForm.tsx"), "utf8");

describe("Online payments", () => {
  it("lists every change to the UPI and bank details, the school's first among them, with no limit", () => {
    expect(page).toMatch(/readWaysChanges\(actor\)/);
    expect(page).not.toMatch(/readWaysChanges\(actor, \{[^}]*limit/);
  });

  it("nudges the page to redraw once Mrs Rao's Save has answered, so her change shows in the list", () => {
    expect(form).toMatch(/useRedrawNudge\(saving, answered\)/);
    expect(form).toMatch(/const next = await action\(before, form\);\s*setAnswered\(true\);/);
  });

  it("asks whether the school uses fees before it lets the principal in, as fees_pay_ways() does", () => {
    expect(page).toMatch(/feesOnAt\(actor\)/);
    expect(page).toMatch(/waysPageView\(\{ keeps, admin, principal, feesOn \}\)/);
    expect(page).toMatch(/if \(!view\) notFound\(\);/);
  });
});
