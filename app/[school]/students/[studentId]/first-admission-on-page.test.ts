// Who meets "First admission" and its "Correct" on a child's page (#1895,
// option B). The database decides who may read the admissions and the
// corrections and who may correct (children_i_admit(), correct_first_admission(),
// checked on a real Postgres in supabase/rls.integration.test.ts); these cases
// read the page's source, as admits-child-on-page.test.ts does, so that a
// control the database would refuse is never offered, and nothing it refuses is
// asked for (a refused read would fail the whole page).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const page = readFileSync(path.join(here, "page.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/[^\n]*/g, "");

describe("A child's first admission on their page", () => {
  it("The admin and whoever admits the child read the first admission and its corrections; nobody else is asked", () => {
    expect(page).toMatch(/admitsChild \|\| isAdmin\s*\?\s*await Promise\.all\(\[\s*readFirstAdmission\(/);
    expect(page).toMatch(/\{admitsChild \|\| isAdmin \? \(\s*<FirstAdmission/);
  });

  it("Correct, the school's Classes and the certificates left as they are, only for whoever admits the child, never for one taken back", () => {
    expect(page).toMatch(/const mayCorrectAdmission = admitsChild && !takenBack;/);
    expect(page).toMatch(/mayCorrectAdmission \? readClassChoices\(/);
    expect(page).toMatch(/mayCorrectAdmission \? readCertificatesLeftAsIs\(/);
    expect(page).toMatch(/<FirstAdmission[\s\S]*?canCorrect=\{mayCorrectAdmission\}/);
  });
});
