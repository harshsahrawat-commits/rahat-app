import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { holdsNoNumber } from "@/lib/admissions/child-ids";

// Who opens Board registration (the plan's check 8), and that no page names
// it to someone it would turn away. vitest here cannot render a page, so this
// reads the code, as app/[school]/fees/fee-pages.test.ts does. That the
// database gives a teacher and a parent no row is proven in
// supabase/rls.integration.test.ts (20261225040000).

const here = path.dirname(fileURLToPath(import.meta.url));
const src = (file: string) =>
  readFileSync(path.join(here, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");

describe("Mr Verma (teacher; Class teacher of 9-B) cannot open Board registration, and no parent can (check 8)", () => {
  const page = src("page.tsx");

  it("is not found for anyone who is not on the school's staff, a parent included", () => {
    expect(page).toMatch(/const actor = await staffForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    expect(page).not.toMatch(/createAdminClient|service_role/);
  });

  it("tells a member of staff who does not admit children whose page it is, before it reads any child", () => {
    const refusal = page.search(/if \(!can\(actor, "pupils\.admit"\)\) \{[\s\S]*?return <RefusalView words=\{refusalWords\(\{ why: "admitters_only" \}, who\)\} \/>;/);
    expect(refusal).toBeGreaterThan(-1);
    expect(page.indexOf("readBoardRegistration(actor)")).toBeGreaterThan(refusal);
  });

  it("is linked from the Students page only for whoever admits children at a CBSE school", () => {
    expect(src("../page.tsx")).toMatch(/\{admits \? \(\s*<div[^>]*>\s*\{isCbse\(overview\.board\) \? \(\s*<a\s+href=\{`\/\$\{school\}\/students\/board-registration`\}/);
  });
});

describe("Mrs Iyer adds a missing APAAR ID (check 7)", () => {
  it("a box with no number in it, empty or only '-', is refused in the browser and never sent, because the child's record reads it as taking his number off, one a colleague may just have added", () => {
    for (const box of ["", " ", "-", " - ", "--", "\u2013", "none"]) expect(holdsNoNumber(box), box).toBe(true);
    for (const box of ["345678901234", "3456 7890 1234", "3456-7890-1234", "34"]) expect(holdsNoNumber(box), box).toBe(false);
    expect(src("Fixes.tsx")).toMatch(/if \(holdsNoNumber\(typed\)\) \{\s*refuse\(W\.errors\.format\.apaar\);\s*return;\s*\}\s*void save\(\(\) => saveChildId\(/);
  });
});

describe("Mrs Iyer puts one child after another right, down a list of 40", () => {
  it("a save brings the page back at the height it was, not to the Section's heading that the address still names from Open", () => {
    expect(src("Fixes.tsx")).toMatch(/window\.history\.replaceState\(null, "", window\.location\.pathname \+ window\.location\.search\);\s*window\.location\.reload\(\);/);
  });
});

describe("Mrs Iyer reads each child's gender and category (Harsh, 22 December 2026)", () => {
  const page = src("page.tsx");

  it("in the words his family picked, with what is empty named, and no line says Rahat does not keep them", () => {
    expect(page).toMatch(/\(\["gender", "social_category"\] as const\)\.map\(\(field\) =>/);
    expect(page).toMatch(/valueShown\(field, c\[field\]\)/);
    expect(page).not.toMatch(/notKept/);
    expect(src("copy.ts")).not.toMatch(/does not keep/);
  });
});
