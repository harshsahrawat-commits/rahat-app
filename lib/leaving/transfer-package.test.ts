// The school transfer package's words and pages (L8b of docs/leaving-plan.md,
// Part 7 and check 6), checked against the plan's own sentences.

import { describe, expect, it } from "vitest";
import {
  familyPackage,
  missingIdsLine,
  packageLine,
  packageParts,
  transferClockState,
  udiseItem,
  udiseWaitingFor,
  type PackageRow,
} from "./transfer-package";
import { coverPage, progressRecordPage, type CoverData, type ProgressData } from "./transfer-pages";

const row = (part: string, applies: boolean, ready: boolean, number: string | null = null): PackageRow => ({
  part,
  applies,
  ready,
  issue_id: number ? `id-${part}` : null,
  number,
  issued_on: number ? "2026-12-15" : null,
  last_day: "2026-12-15",
  recorded: true,
});

/** Every text node in a page, joined. */
function words(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { text?: string; content?: unknown[] };
  return (n.text ?? "") + (n.content ?? []).map(words).join(" ");
}

describe("the office's line about Aarav's school transfer package", () => {
  it("Aarav's school transfer package: 3 of 4 ready, when only the cover page is still to come; the four parts are the TC, report cards, progress record and cover page (Harsh, 5 December 2026, audit F-097)", () => {
    const rows = [
      row("transfer_certificate", true, true, "NGPS/CT/2026-27/0004"),
      row("report_cards", true, true),
      row("progress_record", true, true, "NGPS/PR/2026-27/0001"),
      row("cover_page", true, false),
    ];
    expect(packageLine("Aarav", rows)).toBe("Aarav's school transfer package: 3 of 4 ready");
  });

  it("a character certificate is given separately: even a row naming one printed for Aarav is no part of his package, still 3 of 4 (audit F-097, in place of '4 of 5')", () => {
    const rows = [
      row("transfer_certificate", true, true, "NGPS/CT/2026-27/0004"),
      row("report_cards", true, true),
      row("progress_record", true, true, "NGPS/PR/2026-27/0001"),
      row("character_certificate", true, true, "NGPS/CT/2026-27/0005"),
      row("cover_page", true, false),
    ];
    expect(packageLine("Aarav", rows)).toBe("Aarav's school transfer package: 3 of 4 ready");
    expect(packageParts(rows).map((p) => p.name)).toEqual(["Transfer certificate", "Report cards", "Progress record for this session", "Cover page"]);
  });

  it("for Aarav with no report cards, it counts only the documents that apply: 2 of 3 (audit F-097: in place of the school with no character certificate)", () => {
    const rows = [
      row("transfer_certificate", true, true),
      row("report_cards", false, false),
      row("progress_record", true, true),
      row("cover_page", true, false),
    ];
    expect(packageLine("Aarav", rows)).toBe("Aarav's school transfer package: 2 of 3 ready");
  });

  it("lists each document that applies in the plan's order, and says the progress record and cover page come on his last day while they wait", () => {
    const rows = [
      row("cover_page", true, false),
      row("progress_record", true, false),
      row("report_cards", false, false),
      row("transfer_certificate", true, false),
    ];
    expect(packageParts(rows).map((p) => [p.name, p.state])).toEqual([
      ["Transfer certificate", "Not ready yet: make it from the school's format and send it for signing"],
      ["Progress record for this session", "Rahat makes it on the evening of the last day"],
      ["Cover page", "Rahat makes it on the evening of the last day"],
    ]);
  });
});

describe("the office's package card promises Rahat's two documents only while Rahat will make them", () => {
  const waiting = [row("progress_record", true, false), row("cover_page", true, false)];

  it("for a child who left 61 days ago, the card says Rahat no longer makes his progress record and cover page", () => {
    expect(transferClockState("2026-10-01", "2026-12-01", true)).toBe("late");
    expect(packageParts(waiting, "late").map((p) => p.state)).toEqual([
      "Not made: Rahat makes it only up to 60 days after the last day",
      "Not made: Rahat makes it only up to 60 days after the last day",
    ]);
  });

  it("at a school with no number prefix for its documents, the card says the admin must set one first", () => {
    expect(transferClockState("2026-12-01", "2026-12-01", false)).toBe("no_prefix");
    expect(packageParts(waiting, "no_prefix")[0].state).toBe("Rahat makes it once the admin sets the number prefix for the school's documents");
  });

  it("60 days after the last day the clock still makes them, and the card still says so", () => {
    expect(transferClockState("2026-10-02", "2026-12-01", true)).toBe("on");
    expect(packageParts(waiting, "on")[0].state).toBe("Rahat makes it on the evening of the last day");
  });
});

describe("what the office's package card says the cover page will leave blank", () => {
  it("with neither his APAAR ID nor his PEN on record, it names both", () => {
    expect(missingIdsLine("Aarav", ["apaar", "pen"])).toBe("Rahat has no APAAR ID or PEN for Aarav, so the cover page leaves a blank line for each.");
  });

  it("with his APAAR ID kept, it names only the PEN, and says nothing once both are kept", () => {
    expect(missingIdsLine("Aarav", ["pen"])).toBe("Rahat has no PEN for Aarav, so the cover page leaves a blank line for it.");
    expect(missingIdsLine("Aarav", [])).toBeNull();
  });
});

describe("the UDISE+ reminder in the office's Waiting for you", () => {
  it("on Aarav's last day the office is reminded to mark him Left School with TC, with the TC's number and date filled in (check 6)", () => {
    const item = udiseItem({ studentId: "s1", name: "Aarav Mehta", lastDay: "2026-12-15", tcNumber: "NGPS/CT/2026-27/0004", tcIssuedOn: "2026-12-14" }, "ngps");
    expect(item.what).toBe("Release Aarav Mehta in UDISE+");
    expect(item.detail).toBe('Mark as "Left School with TC": TC NGPS/CT/2026-27/0004 of 14 December 2026');
    expect(item.href).toBe("/ngps/students/s1#transfer-package");
  });

  it("before his TC is signed, the reminder says the TC is still needed", () => {
    const item = udiseItem({ studentId: "s1", name: "Aarav Mehta", lastDay: "2026-12-15", tcNumber: null, tcIssuedOn: null }, "ngps");
    expect(item.detail).toBe('Mark as "Left School with TC" once the transfer certificate is signed');
  });
});

describe("the progress record Rahat prints", () => {
  const data: ProgressData = {
    name: "Aarav Mehta",
    admission_no: "NG-0412",
    last_day: "2026-12-15",
    session: "2026-27",
    from: "2026-04-01",
    class_label: "3-A",
    attendance: { present: 140, absent: 6, medical_leave: 2 },
    marks: [{ subject: "English", test: "Unit test 1", component: null, on: "2026-07-10", max: 20, obtained: 17, status: "present" }],
  };

  it("shows this session's attendance so far and the marks shared with his family, up to his last day", () => {
    const text = words(progressRecordPage(data));
    expect(text).toContain("Aarav Mehta");
    expect(text).toContain("1 April 2026 to 15 December 2026");
    expect(text).toContain("Present");
    expect(text).toContain("140");
    expect(text).toContain("Unit test 1");
    expect(text).toContain("17 of 20");
  });

  it("says so when no test has been shared with his family yet", () => {
    expect(words(progressRecordPage({ ...data, marks: [] }))).toContain("No test marks were shared with the family this session.");
  });
});

describe("the cover page Rahat prints", () => {
  const data: CoverData = {
    name: "Aarav Mehta",
    date_of_birth: "2018-05-02",
    admission_no: "NG-0412",
    last_day: "2026-12-15",
    class_label: "3-A",
    apaar_id: "123456789012",
    pen: "12345678901",
    school: "NextGen Public School",
    board: "CBSE",
    affiliation_no: "2130456",
    udise_code: "07090123456",
    documents: [{ title: "Transfer certificate", number: "NGPS/CT/2026-27/0004", issued_on: "2026-12-14" }],
  };

  it("carries his APAAR ID and PEN, the school's board, affiliation number and UDISE code, and how the new school checks each document (check 6)", () => {
    const text = words(coverPage(data));
    for (const piece of ["Aarav Mehta", "123456789012", "12345678901", "CBSE", "2130456", "07090123456", "NGPS/CT/2026-27/0004"]) {
      expect(text).toContain(piece);
    }
    expect(text).toMatch(/\/check/);
  });

  it("leaves a blank line for an APAAR ID or PEN the school does not have", () => {
    const text = words(coverPage({ ...data, apaar_id: null, pen: null }));
    expect(text).toContain("APAAR ID: ____________");
    expect(text).toContain("PEN: ____________");
  });
});

describe("the office's UDISE+ button on Aarav's page belongs to this leaving only", () => {
  it("when Aarav left, rejoined and left again, a reminder still listed for his first stay does not keep the button on his page", () => {
    const waiting = [{ student_id: "aarav", last_day: "2026-10-20" }];
    expect(udiseWaitingFor(waiting, "aarav", "2026-12-15")).toBe(false);
    expect(udiseWaitingFor([...waiting, { student_id: "aarav", last_day: "2026-12-15" }], "aarav", "2026-12-15")).toBe(true);
    expect(udiseWaitingFor([{ student_id: "riya", last_day: "2026-12-15" }], "aarav", "2026-12-15")).toBe(false);
  });
});

describe("the family's school transfer package in Documents", () => {
  const rows = [
    { ...row("transfer_certificate", true, true, "NGPS/CT/2026-27/0004"), issue_id: "tc" },
    row("report_cards", true, true),
    { ...row("progress_record", true, true, "NGPS/PR/2026-27/0001"), issue_id: "pr" },
    { ...row("cover_page", true, true, "NGPS/TP/2026-27/0001"), issue_id: "tp" },
  ];
  const doc = (id: string, kind: string, replacedBy: string | null = null, number = `N-${id}`, title = kind === "certificate" ? "Transfer certificate" : kind) => ({ id, kind, number, title, replacedBy });

  it("on the evening of his last day, Aarav's family downloads the cover page, his TC, his report cards and his progress record as one file (check 6)", () => {
    const docs = [doc("tp", "transfer_cover"), doc("pr", "progress_record"), doc("tc", "certificate"), doc("rc2", "report_card"), doc("rc1", "report_card")];
    expect(familyPackage("Aarav", rows, docs)).toEqual({ line: "Aarav's school transfer package: 4 of 4 ready", ids: ["tp", "tc", "rc1", "rc2", "pr"] });
  });

  it("leaves out a document the family cannot see in their list, and a report card whose correction the family has been shown", () => {
    const docs = [doc("tp", "transfer_cover"), doc("pr", "progress_record"), doc("rc1", "report_card", "NGPS/RC/2026-27/0009"), doc("rc2", "report_card", null, "NGPS/RC/2026-27/0009")];
    expect(familyPackage("Aarav", rows, docs)?.ids).toEqual(["tp", "rc2", "pr"]);
  });

  it("keeps Aarav's TC and a report card whose corrections are printed but not yet shown to his family, as his cover page does", () => {
    const docs = [doc("tp", "transfer_cover"), doc("pr", "progress_record"), doc("tc", "certificate", "NGPS/CT/2026-27/0011"), doc("rc1", "report_card", "NGPS/RC/2026-27/0009")];
    expect(familyPackage("Aarav", rows, docs)?.ids).toEqual(["tp", "tc", "rc1", "pr"]);
  });

  it("a combined \"Transfer Certificate cum Character Certificate\" goes into Aarav's download once, as his TC", () => {
    const both = [
      { ...row("transfer_certificate", true, true, "NGPS/CT/2026-27/0004"), issue_id: "tc" },
      row("report_cards", false, false),
      { ...row("progress_record", true, true, "NGPS/PR/2026-27/0001"), issue_id: "pr" },
      { ...row("cover_page", true, true, "NGPS/TP/2026-27/0001"), issue_id: "tp" },
    ];
    expect(familyPackage("Aarav", both, [doc("tp", "transfer_cover"), doc("tc", "certificate"), doc("pr", "progress_record")])?.ids).toEqual(["tp", "tc", "pr"]);
  });

  it("a character certificate Aarav's family has been shown is not in his one-file download and is not counted: it is given separately, 4 of 4 (Harsh, 5 December 2026, audit F-097)", () => {
    const withCharacter = [...rows, { ...row("character_certificate", true, true, "NGPS/CT/2026-27/0005"), issue_id: "cc" }];
    const docs = [doc("tp", "transfer_cover"), doc("pr", "progress_record"), doc("tc", "certificate"), doc("cc", "certificate", null, "NGPS/CT/2026-27/0005", "Character certificate"), doc("rc1", "report_card")];
    expect(familyPackage("Aarav", withCharacter, docs)).toEqual({ line: "Aarav's school transfer package: 4 of 4 ready", ids: ["tp", "tc", "rc1", "pr"] });
  });

  it("for a parent who also works in the office, counts as ready only what Aarav's family has been shown: his TC printed but not shown leaves 3 of 4", () => {
    const docs = [doc("tp", "transfer_cover"), doc("pr", "progress_record"), doc("rc1", "report_card")];
    expect(familyPackage("Aarav", rows, docs)).toEqual({ line: "Aarav's school transfer package: 3 of 4 ready", ids: ["tp", "rc1", "pr"] });
  });

  it("shows nothing for a child who is not leaving", () => {
    expect(familyPackage("Aarav", [], [])).toBeNull();
  });
});
