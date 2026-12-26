// What a child's page offers to whoever admits children for some Classes only
// (#1814). The database decides who may (i_admit_child(), checked on a real
// Postgres in supabase/rls.integration.test.ts); these cases read the page's
// source, as health-on-page.test.ts does, so that a control the database would
// refuse is never offered, and nothing it refuses is asked for (a refused read
// would fail the whole page).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const page = readFileSync(path.join(here, "page.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/[^\n]*/g, "");

describe("A child's page for someone who admits children for some Classes only", () => {
  it("The page asks the database whether the person admits children for this child", () => {
    expect(page).toMatch(/const admitsChild = canChange && readData\(await supabase\.rpc\("i_admit_child", \{ p_student: studentId \}\)\) === true;/);
  });

  it("Record leaving, Admitted by mistake and the transfer certificate show only for a child they admit", () => {
    expect(page).toMatch(/const mayRecordLeaving = admitsChild &&/);
    expect(page).toMatch(/const mayTakeBack = admitsChild &&/);
    expect(page).toMatch(/const mayMakeTc = [^;]*\(admitsChild \|\| issued\.kinds\.includes\("certificate"\)\)/);
  });

  it("The APAAR ID, the PEN and the transfer package are read and changed only for a child they admit", () => {
    expect(page).toMatch(/const childIds = admitsChild \|\| isAdmin \?/);
    expect(page).toMatch(/<ChildIds[\s\S]*?canChange=\{admitsChild && !takenBack\}/);
    expect(page).toMatch(/const packageRows: PackageRow\[\] =\s*admitsChild && leaving\?\.leftOn && !takenBack/);
  });
});
