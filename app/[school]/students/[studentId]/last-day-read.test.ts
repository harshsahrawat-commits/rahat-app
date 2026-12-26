import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readCertificatesOfThisStay } from "./last-day-read";

/**
 * The certificates "Correct" beside a child's last day names as already done
 * (#1871) and the transfer package does not: character certificates, given
 * separately since 5 December 2026 (audit F-097), and those being signed. Who
 * may read them is the database's (supabase/rls.integration.test.ts).
 */

const certificate = (id: string, title: string, issued_on: string, more: { replaces_id?: string; pdf_file_id?: string | null } = {}) => ({
  id, title, number: `SS/C/${id}`, issued_on, pdf_file_id: `file-${id}`, replaces_id: null, ...more,
});

async function read(certificates: ReturnType<typeof certificate>[], signings: { issue_id: string; sent_at: string }[] = []) {
  const supabase = createMockSupabase({ responses: { "issued_documents.select": { data: certificates }, "document_signings.select": { data: signings } } });
  return readCertificatesOfThisStay(supabase as never, { schoolId: "school-1", studentId: "meera", stayFrom: "2026-04-01" });
}

describe("the certificates a corrected last day leaves as they are", () => {
  it("names a printed character certificate, not a transfer certificate, which the package names, nor a bonafide one, which says no last day", async () => {
    expect(await read([certificate("1", "Character certificate", "2027-01-13"), certificate("2", "Transfer Certificate cum Character Certificate", "2027-01-13"), certificate("3", "Bonafide certificate", "2027-01-13")])).toEqual({
      characters: [{ title: "Character certificate", number: "SS/C/1", issuedOn: "2027-01-13" }],
      signings: [],
    });
  });

  it("names the correction and not the certificate it replaced, but the old one while the correction is still being signed", async () => {
    const old = certificate("1", "Character certificate", "2027-01-13");
    expect((await read([old, certificate("4", "Character certificate", "2027-01-15", { replaces_id: "1" })])).characters.map((c) => c.number)).toEqual(["SS/C/4"]);
    expect(await read([old, certificate("4", "Character certificate", "2027-01-15", { replaces_id: "1", pdf_file_id: null })], [{ issue_id: "4", sent_at: "2027-01-15T06:00:00Z" }])).toEqual({
      characters: [{ title: "Character certificate", number: "SS/C/1", issuedOn: "2027-01-13" }],
      signings: [{ title: "Character certificate", sentAt: "2027-01-15T06:00:00Z" }],
    });
  });

  it("leaves out one from an earlier stay of a child admitted again", async () => {
    expect((await read([certificate("1", "Character certificate", "2025-03-31")])).characters).toEqual([]);
  });
});
