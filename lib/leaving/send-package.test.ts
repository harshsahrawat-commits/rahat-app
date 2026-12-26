import { describe, expect, it } from "vitest";
import type { PackageRow } from "./transfer-package";
import { checkNewSchoolEmail, coverComing, hasCover, packageEmail, packageFileName, packageProblem, packageToSend, reprintsCover, sentLine, SEND_WORDS, type SendIssue } from "./send-package";

/**
 * "Email school" (L9 of docs/leaving-plan.md, Part 7, the owner's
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

const issue = (id: string, kind: string, issuedAt: string, title = id): SendIssue => ({ id, kind, number: `NGPS/${id}`, title, issued_at: issuedAt });

const ROWS = [row("transfer_certificate", "tc"), row("report_cards", null), row("progress_record", "pr"), row("cover_page", "tp")];
const ISSUES = [
  issue("cc", "certificate", "2026-12-14T11:00:00Z", "Character Certificate"),
  issue("tc", "certificate", "2026-12-14T10:00:00Z", "Transfer Certificate"),
  issue("rc2", "report_card", "2026-11-01T10:00:00Z"),
  issue("rc1", "report_card", "2026-10-01T10:00:00Z"),
  issue("pr", "progress_record", "2026-12-15T13:00:00Z"),
  issue("tp", "transfer_cover", "2026-12-15T14:00:00Z"),
];
const ALL_LISTED = ["NGPS/tc", "NGPS/rc1", "NGPS/rc2", "NGPS/pr"];

describe("the documents the office sends to Aarav's new school", () => {
  it("sends the cover page first, then exactly what it lists: the TC, each report card and the progress record; a character certificate printed for Aarav is given separately and stays behind (audit F-097)", () => {
    expect(packageToSend(ROWS, ISSUES, ALL_LISTED)).toEqual(["tp", "tc", "rc1", "rc2", "pr"]);
  });

  it("sends only what the cover page lists, so a corrected report card or TC the family has not been shown yet stays behind", () => {
    const issues = [...ISSUES, issue("rc2b", "report_card", "2026-11-05T10:00:00Z"), issue("tc2", "certificate", "2026-12-15T09:00:00Z", "Transfer Certificate")];
    expect(packageToSend(ROWS, issues, ALL_LISTED)).toEqual(["tp", "tc", "rc1", "rc2", "pr"]);
  });

  it("before the cover page is made, sends what it would list", () => {
    const rows = ROWS.map((r) => (r.part === "cover_page" ? row("cover_page", null) : r));
    expect(packageToSend(rows, ISSUES, ["NGPS/tc"])).toEqual(["tc"]);
  });

  it("sends a Transfer Certificate cum Character Certificate once", () => {
    expect(packageToSend(ROWS, ISSUES, ["NGPS/tc", "NGPS/tc"])).toEqual(["tp", "tc"]);
  });

  it("sends the TC first for a child called Arun T.C., whose other certificates' titles end with his initials (#1970)", () => {
    const issues = [
      issue("sp", "certificate", "2026-12-14T09:00:00Z", "Sports certificate, Arun T.C."),
      issue("tc", "certificate", "2026-12-14T10:00:00Z", "Transfer Certificate, Arun T.C."),
    ];
    expect(packageToSend(ROWS, issues, ["NGPS/sp", "NGPS/tc"])).toEqual(["tp", "tc", "sp"]);
  });

  it("sends nothing for a child with nothing ready", () => {
    expect(packageToSend([], ISSUES, [])).toEqual([]);
  });
});

describe("the office never sends a package that disagrees with its own cover page, or less than the cover page lists", () => {
  const shown = (i: SendIssue, at: string): SendIssue => ({ ...i, family_visible_from: at });

  it("with every listed document shown to his family before the cover page was printed, the package can go", () => {
    const issues = ISSUES.map((i) => shown(i, "2026-12-15T09:00:00Z"));
    expect(packageProblem(ROWS, issues, ALL_LISTED)).toBeNull();
  });

  it("when a corrected TC was shown to his family after the cover page was printed, nothing goes until the cover page lists it", () => {
    const tc2 = shown(issue("tc2", "certificate", "2026-12-16T09:00:00Z", "Transfer Certificate"), "2026-12-16T09:00:00Z");
    const issues = [...ISSUES.filter((i) => i.id !== "tc").map((i) => shown(i, "2026-12-15T09:00:00Z")), tc2];
    expect(packageProblem(ROWS, issues, ["NGPS/tc2", "NGPS/rc1", "NGPS/rc2", "NGPS/pr"])).toBe("cover_behind");
  });

  it("when the office added or corrected Aarav's APAAR ID after the cover page was printed, nothing goes until the cover page prints it; one typed before it goes", () => {
    const issues = ISSUES.map((i) => shown(i, "2026-12-15T09:00:00Z"));
    expect(packageProblem(ROWS, issues, ALL_LISTED, "2026-12-16T09:00:00Z")).toBe("cover_behind");
    expect(packageProblem(ROWS, issues, ALL_LISTED, "2026-12-15T10:00:00Z")).toBeNull();
    expect(packageProblem(ROWS, issues, ALL_LISTED, null)).toBeNull();
  });

  it("when the office cannot open a document the cover page lists, such as a report card outside its reach, nothing goes, even before the cover page is printed", () => {
    const issues = ISSUES.filter((i) => i.kind !== "report_card");
    expect(packageProblem(ROWS, issues, ALL_LISTED)).toBe("unreadable");
    const rows = ROWS.map((r) => (r.part === "cover_page" ? row("cover_page", null) : r));
    expect(packageProblem(rows, issues, ALL_LISTED)).toBe("unreadable");
  });

  it("when the office cannot open the cover page itself, nothing goes", () => {
    expect(packageProblem(ROWS, ISSUES.filter((i) => i.id !== "tp"), ALL_LISTED)).toBe("unreadable");
  });
});

describe("what the office reads before it sends", () => {
  it("tells the office until which day Aarav's family keeps the package in Documents, from Sunrise School's own days for families, and once that day has passed that they no longer have it (#1572 review)", () => {
    expect(SEND_WORDS.explain("Aarav", { until: "2027-01-14", over: false })).toBe(
      "When Aarav's family gives you the new school's email address and asks for it, Rahat emails the package there, each document attached with its check line. The family has it in Documents until Thursday, 14 January 2027.",
    );
    expect(SEND_WORDS.explain("Aarav", { until: "2026-12-15", over: true })).toBe(
      "When Aarav's family gives you the new school's email address and asks for it, Rahat emails the package there, each document attached with its check line. The family no longer has it in Documents: their days on Rahat ended on Tuesday, 15 December 2026.",
    );
  });

  it("says the cover page and what it lists go, and that a document the family has not been shown yet stays behind", () => {
    expect(SEND_WORDS.confirm("office@punepublic.edu.in")).toBe(
      "Email the cover page and every document it lists to office@punepublic.edu.in? A document the family has not been shown yet, such as a report card held for the parent-teacher meeting, stays behind. The new school sees the address you send from.",
    );
  });
});

describe("before the cover page is printed, on Aarav's last day before 6 PM", () => {
  it("the office is told the email goes without the cover page, never promised one", () => {
    const rows = ROWS.map((r) => (r.part === "cover_page" ? row("cover_page", null) : r));
    expect(hasCover(rows)).toBe(false);
    expect(hasCover(ROWS)).toBe(true);
    expect(SEND_WORDS.confirmNoCover("office@punepublic.edu.in", "evening")).toBe(
      "Email every document ready so far to office@punepublic.edu.in? Rahat makes the cover page on the evening of the last day, so this email goes without it. A document the family has not been shown yet, such as a report card held for the parent-teacher meeting, stays behind. The new school sees the address you send from.",
    );
  });

  it("on Tuesday 15 December 2026, his last day, at 5:59 PM the cover page comes that evening; at 6 PM Rahat is still making it", () => {
    expect(coverComing("on", "2026-12-15", new Date("2026-12-15T12:29:00Z"))).toBe("evening");
    expect(coverComing("on", "2026-12-15", new Date("2026-12-15T12:30:00Z"))).toBe("soon");
    // #1179: the cover page waits for the progress record, so it can come one to two hours after 6 PM; the words promise no time.
    const confirm = SEND_WORDS.confirmNoCover("office@punepublic.edu.in", "soon");
    expect(confirm).toContain("Rahat is still making the cover page, so this email goes without it.");
    expect(confirm).not.toContain("within the hour");
  });

  it("when Rahat no longer makes his cover page (more than 60 days after his last day, or a school with no number prefix), the office is told none will come", () => {
    expect(coverComing("late", "2026-12-15", new Date("2027-02-20T05:00:00Z"))).toBe("never");
    expect(coverComing("no_prefix", "2026-12-15", new Date("2026-12-15T05:00:00Z"))).toBe("never");
    expect(SEND_WORDS.confirmNoCover("office@punepublic.edu.in", "never")).toContain("Rahat will not make a cover page for this package, so this email goes without one.");
  });
});

describe("how long Rahat reprints a cover page that is behind, for Aarav whose last day was Tuesday 15 December 2026", () => {
  it("on the 60th day after, Saturday 13 February 2027, it still does; on the 61st, Sunday 14 February, it no longer does", () => {
    expect(reprintsCover("2026-12-15", "2027-02-13")).toBe(true);
    expect(reprintsCover("2026-12-15", "2027-02-14")).toBe(false);
  });
});

describe("the new school's email address the office types", () => {
  it("takes an address with its spaces trimmed", () => {
    expect(checkNewSchoolEmail("  office@punepublic.edu.in ")).toEqual({ ok: true, email: "office@punepublic.edu.in" });
  });

  it("refuses what is not an email address", () => {
    for (const bad of ["", "   ", "punepublic.edu.in", "office@", "@punepublic.edu.in", "office @pune.in", "a@b", "office@punepublic..edu.in", `${"x".repeat(250)}@pune.in`, "a@b.in\nbcc: x@y.in"]) {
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

  it("names a file safely when its title has a slash or is very long, so the email is never refused for its name", () => {
    expect(packageFileName({ number: "NGPS/RC/2026-27/0101", title: "Report card 2026/27, Term I" })).toBe("NGPS-RC-2026-27-0101 Report card 2026-27, Term I.pdf");
    const long = packageFileName({ number: "NGPS/RC/2026-27/0101", title: "A".repeat(400) });
    expect(long.length).toBe(200);
    expect(long.endsWith("A.pdf")).toBe(true);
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
