import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The Medical room page opens only through medicalRoomForPage()
// (lib/medical-room/reads.ts, tested beside it), shows its writing parts only
// to the medical room, and shows the child's emergency card before the form.
// vitest here cannot render a page, so this reads the code, as
// app/[school]/fees/fee-pages.test.ts does.

const here = path.dirname(fileURLToPath(import.meta.url));
const code = (file: string) =>
  readFileSync(path.join(here, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const page = code("page.tsx");

describe("the Medical room page", () => {
  it("opens only through medicalRoomForPage(), and is not found for anyone else", () => {
    expect(page).toMatch(/const room = await medicalRoomForPage\(school\);\s*if \(!room\) notFound\(\);/);
    expect(page).not.toMatch(/createAdminClient|service_role/);
  });

  it("the admin, who only reads, is offered no search, no new visit, no Finish and no Wrong entry", () => {
    expect(page).toMatch(/const q = writes \?/);
    expect(page).toMatch(/const childAsked = writes &&/);
    expect(page).toMatch(/\{writes && !picked \? \(/);
    expect(page).toMatch(/\{writes \? <FinishVisit/);
    expect(page).toMatch(/\{writes && !wrong \? <WrongEntry/);
    expect(page.match(/<WrongEntry/g)).toHaveLength(1);
  });

  it("on picking Kabir the nurse sees his allergies, conditions, medicines and whom to phone before the form", () => {
    expect(page.indexOf("emergencyRows(picked.card)")).toBeGreaterThan(0);
    expect(page.indexOf("emergencyRows(picked.card)")).toBeLessThan(page.indexOf("<NewVisit"));
  });

  it("a new visit is offered only when the database says it would be saved", () => {
    expect(page).toMatch(/supabase\.rpc\("staff_may_add_medical_visit", \{ p_student: studentId \}\)/);
    expect(page).toMatch(/picked\.mayAdd \? \(\s*<NewVisit/);
  });

  it("a child who has left is still shown by name when picked, without his emergency card, and the page says why no visit can be written", () => {
    expect(page).toMatch(/return child \? \{ child, card: facts \?\? null, mayAdd/);
    expect(page).toMatch(/\{picked\.card \? \(/);
    expect(page).toMatch(/<NewVisit[^>]*\/>\s*\) : \(\s*<p[^>]*>\{w\.picked\.left\}<\/p>/);
  });

  it("a time typed only in part is asked about, never saved as now", () => {
    expect(code("NewVisit.tsx").indexOf("halfTyped(e.currentTarget, id)")).toBeLessThan(code("NewVisit.tsx").indexOf("await addMedicalVisit("));
    expect(code("FinishVisit.tsx").indexOf("halfTyped(e.currentTarget, `left-${visitId}`)")).toBeGreaterThan(0);
    expect(code("half-typed.ts")).toMatch(/validity\.badInput/);
  });

  it("Wrong entry asks first", () => {
    expect(code("WrongEntry.tsx")).toMatch(/<ConfirmRemove/);
  });

  it("Tell family starts ticked, and can be unticked only where the database says this child's visit may be private; for every other child the page says the family is told (Harsh, 22 December 2026)", () => {
    expect(page).toMatch(/supabase\.rpc\("medical_visit_may_be_private", \{ p_student: studentId \}\)\.then\(readData\)/);
    expect(page).toMatch(/mayBePrivate: mayBePrivate === true/);
    expect(page).toMatch(/<NewVisit[^>]*mayBePrivate=\{picked\.mayBePrivate\}/);
    const form = code("NewVisit.tsx");
    expect(form).toMatch(/const \[tellFamily, setTellFamily\] = useState\(true\);/);
    expect(form).toMatch(/\{mayBePrivate \? \(\s*<div>\s*<CheckChip checked=\{tellFamily\}[\s\S]*?<\/div>\s*\) : \(\s*<p[^>]*>\{w\.tellAlways\}<\/p>\s*\)\}/);
    expect(form.match(/setTellFamily\(/g)).toHaveLength(1);
    // The box can go while an unticked answer is remembered (the admin stops private visits, then the page is drawn again).
    expect(form).toMatch(/tellFamily: mayBePrivate \? tellFamily : true,/);
  });
});
