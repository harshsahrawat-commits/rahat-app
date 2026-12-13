// The admin's "Correct" for a same-day emergency's paid-or-unpaid answer
// (D-2, audit F-058), where the screens call it. The database decides the
// correction (correct_emergency_pay(), supabase/rls.integration.test.ts) and
// the salaries line (leave_corrections_after_pay()); this SOURCE SCAN (vitest
// here has no DOM, as app/[school]/surviving-screens.test.ts explains) holds
// the screens to calling them as the checks say.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

describe("Mrs Rao (admin) corrects Mrs Kapoor's mistaken answer on School set-up > Leave", () => {
  it("the page reads the chosen person's decided emergencies and shows them under One person's days", () => {
    const page = code("app/[school]/admin/leave/page.tsx");
    expect(page).toMatch(/person \? readDecidedEmergencies\(supabase, found\.id, person\.id, types\) : Promise\.resolve\(\[\]\)/);
    expect(page).toMatch(/<ShortNoticeCorrections school=\{found\.slug\} terms=\{terms\} person=\{person\} items=\{decided\} \/>/);
  });

  it("Correct turns the answer the other way: a paid answer becomes unpaid leave, an unpaid one paid leave", () => {
    const card = code("app/[school]/admin/leave/ShortNoticeCorrections.tsx");
    expect(card).toMatch(/correctEmergencyPay\(school, item\.absenceId, !item\.paid\)/);
    expect(card).toMatch(/\{item\.paid \? c\.makeUnpaid : c\.makePaid\}/);
  });
});

describe("Ms Thomas (Finance; looks after salaries) is told of a correction after the month was paid", () => {
  it("For your information reads the corrections since her last visit and lists each one", () => {
    const info = code("app/[school]/information.ts");
    expect(info).toMatch(/readLeaveCorrectionsAfterPay\(actor, since\)/);
    expect(info).toMatch(/\.\.\.payCorrectionItems\(slug, payCorrections\)/);
  });
});
