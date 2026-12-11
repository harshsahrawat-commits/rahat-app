// A Section's read-only attendance page, held to where each check is made on
// the page itself, not only inside the function it calls (the sensitive
// reviewer's lesson on #1277: a test of readsSectionAttendance passed with the
// page's own call planted wrong). SOURCE SCANS, as
// app/[school]/surviving-screens.test.ts explains: vitest here has no DOM.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const PAGE = "app/[school]/classes/sections/[sectionId]/attendance/page.tsx";

describe("who opens a Section's read-only attendance page (F-035; Harsh, 5 December 2026)", () => {
  it("Mrs Das (office) is let in by the page's own check, as the principal and the admin are, and Mr Dev (teacher; Maths, Class 6) is turned away by the same check", () => {
    const src = code(PAGE);
    const page = src.slice(src.indexOf("export default async function"));
    // The one gate of the page is readsSectionAttendance, and the old principal-and-admin check is not used to let anyone in.
    expect(page).toMatch(/if \(!readsSectionAttendance\(actor\.role\)\) \{\s*return \(/);
    expect(src).toMatch(/import \{[^}]*\breadsSectionAttendance\b[^}]*\} from "\.\.\/\.\.\/\.\.\/read"/);
    expect(page).not.toMatch(/if \(!seesClasses\(actor\.role\)\)/);
  });

  it("the tab title is looked up for the same people the page lets in, so the office's tab names the Section", () => {
    const src = code(PAGE);
    const meta = src.slice(src.indexOf("export async function generateMetadata"), src.indexOf("const H1"));
    expect(meta).toMatch(/if \(!readsSectionAttendance\(actor\.role\) \|\| !isUuid\(sectionId\)\) return \{ title: COPY\.tabTitle \};/);
    expect(meta).not.toMatch(/seesClasses/);
  });

  it("the sentence a teacher is shown names the principal, the admin and the office", () => {
    const src = code(PAGE);
    const page = src.slice(src.indexOf("export default async function"));
    expect(page).toMatch(/<p className="text-text text-\[18px\] leading-\[1\.55\]">\{COPY\.attendanceNotForYou\}<\/p>/);
    const copy = code("app/[school]/classes/copy.ts");
    expect(copy).toMatch(/attendanceNotForYou: "This page is for the principal, the school's admin and the office\."/);
  });
});

describe("the office has no trail back to Classes (F-035)", () => {
  it("shows the Classes trail only to those who see Classes, so Mrs Das (office) is not sent to a page her menu has no row for", () => {
    const src = code(PAGE);
    const body = src.slice(src.indexOf("export default async function"));
    expect(body).toMatch(/\{seesClasses\(actor\.role\) \? \(\s*<Crumbs/);
    // The trail is the only thing that links to Classes, and it sits inside that check.
    const outside = body.replace(/\{seesClasses\(actor\.role\) \? \(\s*<Crumbs[\s\S]*?\) : null\}/, "");
    expect(outside).not.toMatch(/<Crumbs/);
    // And nothing else on the page names a Class or the Classes list to go to (the child links come back to this page).
    expect(outside).not.toMatch(/view\.classId|href=\{`\/\$\{school\}\/classes`\}/);
  });
});
