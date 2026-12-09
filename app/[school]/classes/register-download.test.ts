// The "Download a month" block on a Section's two attendance pages (audit
// F-169; Harsh, 5 December 2026), held to what the owner asked and to where
// each page draws it. SOURCE SCANS, as app/[school]/surviving-screens.test.ts
// explains: vitest here has no DOM. Who may download is decided by
// lib/attendance/register-download.ts and proven there; here the pages are
// held to asking it.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const BLOCK = "app/[school]/classes/RegisterDownload.tsx";
const READ_ONLY_PAGE = "app/[school]/classes/sections/[sectionId]/attendance/page.tsx";
const TAKING_PAGE = "app/[school]/sections/[sectionId]/attendance/page.tsx";

describe("the download block", () => {
  it("shows nothing to someone the route would turn away, such as Mr Dev (teacher; Maths, Class 6) on 3-A's page, and nothing when no month has begun", () => {
    const src = code(BLOCK);
    expect(src).toMatch(/if \(!mayDownloadRegister\(await readRegisterAccess\(actor\), sectionId\)\) return null;/);
    expect(src).toMatch(/if \(months\.length === 0\) return null;/);
  });

  it("is a plain form that asks the download route for the file, with the month, then PDF or Excel, each one word", () => {
    const src = code(BLOCK);
    expect(src).toMatch(/<form method="get" action=\{registerDownloadPath\(sectionId\)\}/);
    expect(src).toMatch(/<input type="hidden" name=\{FIELDS\.school\} value=\{actor\.schoolId\} \/>/);
    expect(src).toMatch(/<SelectField id="register-month" name=\{FIELDS\.month\} label=\{WORDS\.month\} defaultValue=\{months\[0\]!\.key\}>/);
    expect(src).toMatch(/<PrimaryButton type="submit" name=\{FIELDS\.kind\} value="pdf">\s*\{WORDS\.pdf\}/);
    expect(src).toMatch(/<SecondaryButton type="submit" name=\{FIELDS\.kind\} value="xlsx">\s*\{WORDS\.excel\}/);
  });

  it("reads the months of the Section's own school year through the person's own sign-in", () => {
    expect(code(BLOCK)).toMatch(/readMonthsOffered\(actor\.supabase, actor\.schoolId, sectionId\)/);
  });
});

describe("where the pages draw it", () => {
  it("the read-only attendance page, which the principal, the admin and the office open, offers it under the day's groups, for the Section it shows", () => {
    const src = code(READ_ONLY_PAGE);
    expect(src).toMatch(/import RegisterDownload from "\.\.\/\.\.\/\.\.\/RegisterDownload";/);
    expect(src).toMatch(/<RegisterDownload actor=\{actor\} sectionId=\{sectionId\} \/>/);
    // Beneath the groups, not above what the page is for.
    expect(src.indexOf("<RegisterDownload")).toBeGreaterThan(src.indexOf("groups.map"));
  });

  it("the page where the Class teacher takes attendance offers it too, below the register and the naming box", () => {
    const src = code(TAKING_PAGE);
    expect(src).toMatch(/import RegisterDownload from "\.\.\/\.\.\/\.\.\/classes\/RegisterDownload";/);
    expect(src).toMatch(/<RegisterDownload actor=\{actor\} sectionId=\{sectionId\} \/>/);
    expect(src.indexOf("<RegisterDownload")).toBeGreaterThan(src.indexOf("<AttendanceRegister"));
    expect(src.indexOf("<RegisterDownload")).toBeGreaterThan(src.indexOf("<NameATeacher"));
  });

  it("someone covering the register for a day is not offered it, since they keep nothing of it", () => {
    const src = code(TAKING_PAGE);
    expect(src).toMatch(/\{!covering \? <RegisterDownload actor=\{actor\} sectionId=\{sectionId\} \/> : null\}/);
  });
});
