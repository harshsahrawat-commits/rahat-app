import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where the office meets a certificate a family asked for (should-have b50):
// "Waiting for you", the child's page and the certificate's own page. What
// each item says and whom the list holds are tested where they are decided
// (lib/documents/certificate-requests.test.ts and
// certificate-request-reads.test.ts); vitest here cannot render these pages,
// so this reads the code that joins them, as
// students/[studentId]/health-on-page.test.ts does (part 60's review of #1822).

const here = path.dirname(fileURLToPath(import.meta.url));
const code = (file: string) =>
  readFileSync(path.join(here, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/[^\n]*/g, "$1");

describe("A certificate a family asked for, where the office meets it", () => {
  it("Waiting for you lists every request the office has still to act on, for whoever admits children by their own place", () => {
    const waiting = code("waiting.ts");
    expect(waiting).toMatch(
      /own\.then\(\(codes\) => \(can\(\{ codes \}, "pupils\.admit"\) \? readCertificateRequests\(actor\) : \[\]\)\)\.then\(\(asked\) => asked\.flatMap\(\(r\) => certificateRequestItem\(slug, r\) \?\? \[\]\)\)/,
    );
    // And the lists it is read among reach the page's items.
    expect(waiting).toMatch(/late, circulars, leavingNotices\] = await Promise\.all\(/);
    expect(waiting).toMatch(/\.\.\.circulars, \.\.\.leavingNotices\]/);
  });

  it("Zoya's page asks for Zoya's requests alone, and only for whoever admits children", () => {
    const page = code("students/[studentId]/page.tsx");
    expect(page).toMatch(/const certificateRequests = canChange \? await readCertificateRequests\(actor, studentId\) : \[\];/);
    expect(page).toMatch(/<CertificateRequests [^>]*requests=\{certificateRequests\}/);
  });

  it("Zoya's page offers the terms of her own last session once her last day is recorded", () => {
    const page = code("students/[studentId]/page.tsx");
    expect(page).toMatch(/readCardTerms\(supabase, schoolId, today, leaving\?\.leftOn \? studentId : undefined\)/);
    expect(page).toMatch(/<CertificateRequests [^>]*terms=\{tcTerms\.terms\} firstTerm=\{tcTerms\.first\}/);
  });

  it("Request issue starts with the note telling the principal who asked and what for, from this certificate's own request", () => {
    const page = code("workspace/[documentId]/page.tsx");
    expect(page).toMatch(/readCertificateRequests\(actor, issueStart\.child\.id\)\)\.find\(\(r\) => r\.documentId === view\.id && officeActsOn\(r\)\)/);
    expect(page).toMatch(/const requestNote = askedFor \? issueNoteFor\(askedFor\) : "";/);
    expect(page).toMatch(/requestNote=\{requestNote\}/);
    expect(code("workspace/[documentId]/DocumentPage.tsx")).toMatch(/note=\{requestNote\}/);
  });
});
