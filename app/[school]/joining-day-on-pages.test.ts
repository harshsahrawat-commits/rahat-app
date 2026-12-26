import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where the screens meet a colleague's first day at the school (#1580): the
// Documents signer lists, School set-up › Leave and the Students page. Who
// has joined is decided in lib/school/joined.ts and compared with the
// database in supabase/rls.integration.test.ts ("a member of staff added
// before their joining day"); vitest here cannot render these pages, so this
// reads the code that joins them, as certificates-asked-for-on-pages.test.ts
// does (part 78's reading of #2004 at 4e75df98).

const here = path.dirname(fileURLToPath(import.meta.url));
const code = (file: string) =>
  readFileSync(path.join(here, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/[^\n]*/g, "$1");

describe("a colleague added before their first day, on the pages that list staff", () => {
  it("the Issue panel and both suggested signer lists offer only colleagues who have joined, so Mr Kumar, who starts on 5 January, is not offered before then", () => {
    const page = code("workspace/[documentId]/page.tsx");
    expect(page).toMatch(/const signable = signersAmong\(staff\);/);
    expect(page).toMatch(/signers=\{issueStart\?\.mayIssue \? signable : \[\]\}/);
    expect(page).toMatch(/relievingLetterSigners\(\{[^}]*staff: signable \}\)/);
    expect(page).toMatch(/transferCertificateSigners\(\{[^}]*staff: signable,[^}]*\}\)/);
    // No other list of signers reaches the page.
    expect(page.match(/staff: /g)?.length).toBe(2);
  });

  it("'@' and sharing still offer every current colleague, Mr Kumar too, since a newcomer may read a document that names no child", () => {
    const page = code("workspace/[documentId]/page.tsx");
    expect(page).toMatch(/const colleagues = staff\.filter\(\(x\) => x\.userId !== user\.id\)/);
    expect(page).toMatch(/const candidates = isOwner \? colleagues : \[\];/);
    expect(page).toMatch(/const mentionable = isDocument && !view\.deletedAt \? colleagues : \[\];/);
  });

  it("School set-up › Leave lists only today's Leave approvers, and says of Mr Kumar from which day he approves", () => {
    const page = code("admin/leave/page.tsx");
    expect(page).toMatch(/const approversNow = approvers\.filter\(\(a\) => a\.from === undefined\);/);
    expect(page).toMatch(/const approversLater = approvers\.filter\(\(a\) => a\.from !== undefined\);/);
    expect(page).toMatch(/approversNow\.length === 0 \?/);
    expect(page).toMatch(/\{approversNow\.map\(\(a\) =>/);
    expect(page).toMatch(/\{approversLater\.map\(\(a\) => \([\s\S]*?copy\.approvers\.fromFirstDay\(/);
    // The full list is never drawn as today's.
    expect(page).not.toMatch(/\{approvers\.map\(/);
  });

  it("the School set-up home counts Leave approvers by the same rule as School set-up › Leave", () => {
    const page = code("admin/page.tsx");
    expect(page).toMatch(/countLeaveApproversToday\(supabase, found\.id, waiting\.today\)/);
    expect(page).not.toMatch(/\.eq\("code", "leave_approver"\)/);
  });

  it("before Sunita's first day the Students page shows only its heading and the day the children open, before anything else", () => {
    const page = code("students/page.tsx");
    const branch = page.search(/if \(firstDay\) \{\s*return \(/);
    expect(branch).toBeGreaterThan(-1);
    expect(page.slice(branch)).toMatch(/^if \(firstDay\) \{\s*return \([\s\S]*?\{copy\.title\}[\s\S]*?\{copy\.firstDay\(dayInWords\(firstDay\) \?\? firstDay\)\}[\s\S]*?\);\s*\}/);
    // The register's own parts are worked out only after that line.
    expect(page.indexOf("const admits")).toBeGreaterThan(branch);
    expect(page.indexOf("const opened")).toBeGreaterThan(branch);
  });
});
