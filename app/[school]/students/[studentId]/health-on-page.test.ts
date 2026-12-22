import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A child's page offers "Change" on his health and "Add note" only as the
// database decides: Change for the medical room (health.manage and
// schools_i_record_health(), as the student_health update policy does), and
// Add note as staff_may_add_health_note() answers (none by the admin, none
// once he is archived or past his last day; 20261222135000). The database
// side is compared for nine people in supabase/rls.integration.test.ts;
// vitest here cannot render the page, so this reads the code that hands the
// two answers to the Health part, as app/[school]/fees/fee-pages.test.ts
// does (review of #1518).

const here = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const page = stripComments(readFileSync(path.join(here, "page.tsx"), "utf8"));
const healthPart = page.slice(page.indexOf("<ChildHealth"), page.indexOf("/>", page.indexOf("<ChildHealth")));

describe("Health on a child's page", () => {
  it("Add note shows only when staff_may_add_health_note() says the note would be saved", () => {
    expect(page).toMatch(/supabase\.rpc\("staff_may_add_health_note", \{ p_student: studentId \}\)\.then\(\(r\) => readData\(r\) === true\)/);
    expect(page).toMatch(/const \[health, healthNotes, recordsHealth, mayNoteHealth\] = sees\.health/);
    expect(healthPart).toMatch(/mayNote=\{mayNoteHealth\}/);
  });

  it("Change shows only for the medical room: health.manage for him and a school schools_i_record_health() lists", () => {
    expect(page).toMatch(
      /codes\.includes\("health\.manage"\)\s*\?\s*supabase\.rpc\("schools_i_record_health"\)\.then\(\(r\) => \(readData\(r\) \?\? \[\]\)\.includes\(schoolId\)\)\s*:\s*Promise\.resolve\(false\)/,
    );
    expect(healthPart).toMatch(/records=\{recordsHealth\}/);
  });

  it("The answers reach the Health part in the order they are read: the medical room's, then the note's", () => {
    // Promise.all hands back its answers in order, so the two reads must stay
    // in the order the names take them, or Change and Add note swap.
    expect(page).toMatch(
      /const \[health, healthNotes, recordsHealth, mayNoteHealth\] = sees\.health\s*\?\s*await Promise\.all\(\[[\s\S]*?\.from\("student_health"\)[\s\S]*?\.from\("student_health_notes"\)[\s\S]*?supabase\.rpc\("schools_i_record_health"\)[^\n]*\n\s*:\s*Promise\.resolve\(false\),\s*supabase\.rpc\("staff_may_add_health_note"[^\n]*,\s*\]\)/,
    );
  });
});
