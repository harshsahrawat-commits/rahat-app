import { describe, expect, it } from "vitest";
import type { PackageRow } from "./transfer-package";
import { checkNewSchoolEmail, packageEmail, packageToSend, sentLine, SEND_WORDS, type SendIssue } from "./send-package";

/**
 * "Send to the new school" (L9 of docs/leaving-plan.md, Part 7, the owner's
 * answer B (a); check 6): which of Aarav's documents go, in which order, the
 * address the office types, the email the new school reads, and the line
 * the office sees once it went.
 */

const row = (part: string, issue_id: string | null, applies = true): PackageRow => ({
  part,
  applies,
  ready: issue_id !== null || (part === "report_cards" && applies),
  issue_id,
  number: issue_id ? `N-${issue_id}` : null,
  issued_on: issue_id ? "2026-12-15" : null,
  last_day: "2026-12-15",
  recorded: true,
});

const issue = (id: string, kind: string, issuedAt: string, replacesId: string | null = null): SendIssue => ({
  id,
  kind,
  number: `NGPS/${id}`,
  title: kind === "report_card" ? `Report card ${id}` : id,
  issued_at: issuedAt,
  replaces_id: replacesId,
});

const ROWS = [row("transfer_certificate", "tc"), row("report_cards", null), row("progress_record", "pr"), row("character_certificate", "cc"), row("cover_page", "tp")];
const ISSUES = [
  issue("tc", "certificate", "2026-12-14T10:00:00Z"),
  issue("cc", "certificate", "2026-12-14T11:00:00Z"),
  issue("rc1", "report_card", "2026-10-01T10:00:00Z"),
  issue("rc2", "report_card", "2026-11-01T10:00:00Z"),
  issue("pr", "progress_record", "2026-12-15T13:00:00Z"),
  issue("tp", "transfer_cover", "2026-12-15T14:00:00Z"),
];

describe("the documents the office sends to Aarav's new school", () => {
  it("sends every ready document of Aarav's package: the cover page first, then the TC, the character certificate, each report card and the progress record", () => {
    expect(packageToSend(ROWS, ISSUES)).toEqual(["tp", "tc", "cc", "rc1", "rc2", "pr"]);
  });

  it("sends a corrected report card and not the copy it replaced", () => {
    const issues = [...ISSUES, issue("rc2b", "report_card", "2026-11-05T10:00:00Z", "rc2")];
    expect(packageToSend(ROWS, issues)).toEqual(["tp", "tc", "cc", "rc1", "rc2b", "pr"]);
  });

  it("leaves out a part that is not ready yet, and sends what is", () => {
    const rows = [row("transfer_certificate", "tc"), row("report_cards", null, false), row("progress_record", null), row("character_certificate", null, false), row("cover_page", null)];
    expect(packageToSend(rows, ISSUES)).toEqual(["tc"]);
  });

  it("sends a Transfer Certificate cum Character Certificate once", () => {
    const rows = ROWS.map((r) => (r.part === "character_certificate" ? row("character_certificate", "tc") : r));
    expect(packageToSend(rows, ISSUES)).toEqual(["tp", "tc", "rc1", "rc2", "pr"]);
  });

  it("sends nothing for a child who is not leaving", () => {
    expect(packageToSend([], ISSUES)).toEqual([]);
  });
});

describe("the new school's email address the office types", () => {
  it("takes an address with its spaces trimmed", () => {
    expect(checkNewSchoolEmail("  office@punepublic.edu.in ")).toEqual({ ok: true, email: "office@punepublic.edu.in" });
  });

  it("refuses what is not an email address", () => {
    for (const bad of ["", "   ", "punepublic.edu.in", "office@", "@punepublic.edu.in", "office @pune.in", "a@b", `${"x".repeat(250)}@pune.in`, "a@b.in\nbcc: x@y.in"]) {
      expect(checkNewSchoolEmail(bad)).toEqual({ ok: false, error: SEND_WORDS.errors.email });
    }
  });
});

describe("the email Aarav's new school receives", () => {
  it("names the child, his school and his last day, lists each attached document by number, and says how to check each is genuine", () => {
    const mail = packageEmail({
      childName: "Aarav Mehta",
      schoolName: "NextGen Public School",
      lastDay: "2026-12-15",
      documents: [
        { number: "NGPS/TP/2026-27/0001", title: "School transfer package" },
        { number: "NGPS/CT/2026-27/0004", title: "Transfer Certificate" },
      ],
      checkPage: "app.userahat.com/check",
    });
    expect(mail.subject).toBe("Aarav Mehta's school transfer package from NextGen Public School");
    expect(mail.text).toContain("NextGen Public School sends the school transfer package of Aarav Mehta, whose last day at the school was Tuesday, 15 December 2026.");
    expect(mail.text).toContain("- NGPS/TP/2026-27/0001: School transfer package");
    expect(mail.text).toContain("- NGPS/CT/2026-27/0004: Transfer Certificate");
    expect(mail.text).toContain("app.userahat.com/check");
  });

  it("names each attached file by its number and title, as the family's download does", () => {
    const mail = packageEmail({
      childName: "Aarav Mehta",
      schoolName: "NGPS",
      lastDay: "2026-12-15",
      documents: [{ number: "NGPS/CT/2026-27/0004", title: "Transfer Certificate" }],
      checkPage: "app.userahat.com/check",
    });
    expect(mail.fileNames).toEqual(["NGPS-CT-2026-27-0004 Transfer Certificate.pdf"]);
  });
});

describe("what the office sees once the package went", () => {
  it("says to which address it went, when, how many documents and who sent it", () => {
    expect(sentLine({ toEmail: "office@punepublic.edu.in", sentAt: "2026-12-16T05:30:00Z", documents: 5, byName: "Meena Clerk" })).toBe(
      "Sent to office@punepublic.edu.in on Wednesday, 16 December 2026 at 11:00 AM, 5 documents, by Meena Clerk",
    );
    expect(sentLine({ toEmail: "a@b.in", sentAt: "2026-12-16T05:30:00Z", documents: 1, byName: null })).toBe(
      "Sent to a@b.in on Wednesday, 16 December 2026 at 11:00 AM, 1 document",
    );
  });
});
