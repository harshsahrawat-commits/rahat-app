import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Who reads a child's gender and category on his page: whoever the database
// lets (child_record()'s sees_gender_and_category: the admin, and whoever
// admits children), and nobody because they read his date of birth (Harsh,
// 22 December 2026; 20261225070000). The database side is proven person by
// person in supabase/rls.integration.test.ts; vitest here cannot render the
// page, so this reads the code, as health-on-page.test.ts does.

const here = path.dirname(fileURLToPath(import.meta.url));
const page = readFileSync(path.join(here, "page.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\/[^\n]*/g, "");
const personal = page.slice(page.indexOf("heading={FAMILY_DETAILS_COPY.personal}"), page.indexOf("/>", page.indexOf("heading={FAMILY_DETAILS_COPY.personal}")));

describe("a child's gender and category on his page", () => {
  it("Omkar (office; admits children) and Anita (admin) read both; Mr Verma (teacher), who reads the date of birth, has no such lines, not even as empty", () => {
    expect(page).toMatch(/genderAndCategory: details\?\.sees_gender_and_category === true/);
    expect(personal).toMatch(/sees\.genderAndCategory\s*\?\s*\[\s*\{ label: FIELD_LABELS\.gender,[^\n]*\n\s*\{ label: FIELD_LABELS\.social_category,/);
    expect(personal).toMatch(/sees\.details\s*\?\s*\[\{ label: FAMILY_DETAILS_COPY\.dateOfBirth/);
    // Whoever reads only these two has no Aadhaar or Address line either: "Aadhaar —" would say the family had given none.
    expect(personal).toMatch(/sees\.details\s*\?\s*\[\s*\{ label: FAMILY_DETAILS_COPY\.aadhaar,[^\n]*\n\s*\{ label: FAMILY_DETAILS_COPY\.address,/);
    // Outside those lines the page never names either value.
    expect(page.match(/details\??\.(gender|social_category)\b/g)?.length).toBe(personal.match(/details\??\.(gender|social_category)\b/g)?.length);
  });

  it("Personal details and Changes by the family show for whoever reads any of them, so an office that reads only these two still sees who gave them", () => {
    expect(page).toMatch(/const readsPersonal = sees\.details \|\| sees\.genderAndCategory;/);
    expect(page).toMatch(/const readsChanges = readsPersonal \|\| sees\.family;/);
    expect(page).toMatch(/\{readsPersonal \? \(\s*<Panel\s+heading=\{FAMILY_DETAILS_COPY\.personal\}/);
    expect(page).toMatch(/const familyChanges =\s*readsChanges \?/);
    expect(page).toMatch(/\{readsChanges \? \(\s*<section aria-labelledby="family-changes-heading"/);
  });
});
