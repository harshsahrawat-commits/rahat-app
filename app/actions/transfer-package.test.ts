import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { TRANSFER_WORDS } from "@/lib/leaving/transfer-package";

/**
 * "UDISE+ done" on a leaving child's school transfer package (L8b), as
 * a server action with Supabase and "who is asking" mocked. Who may mark,
 * and that the leaving must be recorded, is the database's
 * (mark_udise_released(), migration 20261202120000, the tenant-isolation
 * suite); this checks the action asks it as the person and says its
 * refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { markUdiseReleased } from "./transfer-package";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const w = TRANSFER_WORDS.udise.errors;

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.admit"]) {
  const supabase = createMockSupabase({ user: { id: id(3) }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "ngps", staffId: id(7), role: "office", fullName: "Meena Clerk", codes },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the office marks Aarav released in UDISE+ from his school transfer package", () => {
  it("records the mark as the person for the school in the address, and refreshes his page and Waiting for you", async () => {
    const db = setup({ "rpc.mark_udise_released": { data: id(9), error: null } });
    expect(await markUdiseReleased("ngps", CHILD)).toEqual({ ok: true });
    expect(db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc.mark_udise_released", { p_school: SCHOOL, p_student: CHILD }],
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/ngps/students/${CHILD}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/ngps");
  });

  it("is only for whoever records a child leaving (the office, and the admin, who holds it)", async () => {
    const db = setup({}, ["pupils.details"]);
    expect(await markUdiseReleased("ngps", CHILD)).toEqual({ ok: false, error: w.notAllowed });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("before his leaving is recorded, says to record it first", async () => {
    setup({ "rpc.mark_udise_released": { data: null, error: { code: "23514", hint: "transfer_not_recorded", message: "x" } } });
    expect(await markUdiseReleased("ngps", CHILD)).toEqual({ ok: false, error: w.notRecorded });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("an address that names no child sends nothing", async () => {
    const db = setup();
    expect(await markUdiseReleased("ngps", "not-a-child")).toEqual({ ok: false, error: w.notRecorded });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });
});

// ── "Email school" (L9; check 6) ────────────────────────────────

const { mockSendTrackedEmail, mockSendEmail, mockAdminRpc, mockDownload } = vi.hoisted(() => ({
  mockSendTrackedEmail: vi.fn(),
  mockSendEmail: vi.fn(),
  mockAdminRpc: vi.fn(),
  mockDownload: vi.fn(),
}));
vi.mock("@/lib/email/resend", () => ({ sendTrackedEmail: mockSendTrackedEmail, sendEmail: mockSendEmail }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mockAdminRpc, storage: { from: () => ({ download: mockDownload }) } }),
}));

import { sendTransferPackage } from "./transfer-package";
import { SEND_WORDS } from "@/lib/leaving/send-package";

const TC = id(20);
const RC = id(21);
const PR = id(22);
const TP = id(23);
const part = (p: string, issue: string | null, applies = true) => ({
  part: p,
  applies,
  ready: issue !== null || (p === "report_cards" && applies),
  issue_id: issue,
  number: null,
  issued_on: null,
  last_day: "2026-12-15",
  recorded: true,
});
const AARAV_PACKAGE = [part("transfer_certificate", TC), part("report_cards", null), part("progress_record", PR), part("character_certificate", null, false), part("cover_page", TP)];
const issueRow = (i: string, kind: string, number: string, title: string, at: string) => ({ id: i, kind, number, title, issued_at: at, pdf_file_id: `f-${i}` });
const AARAV_ISSUES = [
  issueRow(TC, "certificate", "NGPS/CT/2026-27/0004", "Transfer Certificate", "2026-12-14T10:00:00Z"),
  issueRow(RC, "report_card", "NGPS/RC/2026-27/0101", "Report card, Term I", "2026-10-01T10:00:00Z"),
  issueRow(PR, "progress_record", "NGPS/PR/2026-27/0001", "Progress record", "2026-12-15T13:00:00Z"),
  issueRow(TP, "transfer_cover", "NGPS/TP/2026-27/0001", "School transfer package", "2026-12-15T14:00:00Z"),
  // A correction of the report card, printed but not yet shown to the family: the cover page does not list it.
  issueRow(id(24), "report_card", "NGPS/RC/2026-27/0102", "Report card, Term I", "2026-12-10T10:00:00Z"),
];
const COVER_LISTS = { documents: ["NGPS/CT/2026-27/0004", "NGPS/RC/2026-27/0101", "NGPS/PR/2026-27/0001"].map((number) => ({ number, title: "x", issued_on: "2026-12-15" })) };
const SENT = SEND_WORDS.errors;

function sendSetup(responses: MockResponses = {}, codes: string[] = ["pupils.admit"]) {
  return setupWithUser(
    {
      "rpc.i_admit_child": { data: true, error: null },
      "rpc.transfer_package": { data: AARAV_PACKAGE, error: null },
      "issued_documents.select": { data: AARAV_ISSUES, error: null },
      "files.select": { data: AARAV_ISSUES.map((i) => ({ id: i.pdf_file_id, storage_path: `school/issued/${i.id}.pdf` })), error: null },
      "students.select": { data: { full_name: "Aarav Mehta" }, error: null },
      "schools.select": { data: { name: "NextGen Public School" }, error: null },
      ...responses,
    },
    codes,
  );
}

function setupWithUser(responses: MockResponses, codes: string[]) {
  const supabase = createMockSupabase({ user: { id: id(3), email: "meena@ngps.test" } as { id: string }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "ngps", staffId: id(7), role: "office", fullName: "Meena Clerk", codes },
  });
  return supabase;
}

describe("Aarav's parents give the new school's email address and ask, and the office presses Email school", () => {
  beforeEach(() => {
    mockDownload.mockImplementation(async (path: string) => ({ data: new Blob([`%PDF ${path}`]), error: null }));
    mockSendTrackedEmail.mockResolvedValue({ ok: true, id: "re_1" });
    mockAdminRpc.mockImplementation(async (fn: string) => (fn === "transfer_cover_data" ? { data: COVER_LISTS, error: null } : { data: id(30), error: null }));
  });

  it("the new school receives every ready document of Aarav's package by email, each its own PDF: the cover page first, then exactly what it lists", async () => {
    sendSetup();
    expect(await sendTransferPackage("ngps", CHILD, " office@punepublic.edu.in ")).toEqual({ ok: true, sent: 4, recorded: true });
    expect(mockSendTrackedEmail).toHaveBeenCalledTimes(1);
    const mail = mockSendTrackedEmail.mock.calls[0]![0];
    expect(mail.to).toBe("office@punepublic.edu.in");
    expect(mail.subject).toBe("Aarav Mehta's school transfer package from NextGen Public School");
    expect(mail.replyTo).toBe("meena@ngps.test");
    expect(mail.attachments.map((a: { filename: string; contentType: string }) => [a.filename, a.contentType])).toEqual([
      ["NGPS-TP-2026-27-0001 School transfer package.pdf", "application/pdf"],
      ["NGPS-CT-2026-27-0004 Transfer Certificate.pdf", "application/pdf"],
      ["NGPS-RC-2026-27-0101 Report card, Term I.pdf", "application/pdf"],
      ["NGPS-PR-2026-27-0001 Progress record.pdf", "application/pdf"],
    ]);
    // The bytes are the filed PDFs themselves, each with the check line it was printed with.
    expect(new TextDecoder().decode(mail.attachments[1].content)).toBe(`%PDF school/issued/${TC}.pdf`);
  });

  it("the office then sees when the package went, to which address and which documents, recorded after the email went", async () => {
    sendSetup();
    await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in");
    expect(mockAdminRpc).toHaveBeenCalledWith("transfer_cover_data", { p_school: SCHOOL, p_student: CHILD });
    expect(mockAdminRpc).toHaveBeenCalledWith("record_transfer_package_send", {
      p_school: SCHOOL,
      p_student: CHILD,
      p_to_email: "office@punepublic.edu.in",
      p_issue_ids: [TP, TC, RC, PR],
      p_sent_by: id(7),
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/ngps/students/${CHILD}`);
  });

  it("reads Aarav's package, and when his APAAR ID or PEN last changed, as the person pressing it, for the school in the address", async () => {
    const db = sendSetup();
    await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in");
    // i_admit_child joined with #1814: a parent on the staff reads the package as the family, and only whoever admits the child sends it.
    // child_ids joined with the families-own-details plan, P6: a cover page printed before a number changed prints the old one.
    expect(db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc.i_admit_child", { p_student: CHILD }],
      ["rpc.transfer_package", { p_school: SCHOOL, p_student: CHILD }],
      ["rpc.child_ids", { p_student: CHILD }],
    ]);
  });

  it("when the office typed Aarav's APAAR ID after his cover page was printed, nothing goes and the office is told to try again once it is reprinted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T10:00:00Z"));
    try {
      // The cover page was printed on 15 December at 14:00 UTC; the office typed his APAAR ID on the 16th.
      sendSetup({ "rpc.child_ids": { data: [{ apaar_id: "123456789012", pen: null, changed_at: "2026-12-16T09:00:00Z" }], error: null } });
      expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.coverBehind });
      expect(mockSendTrackedEmail).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is only for whoever records a child leaving (the office, and the admin, who holds it): a class teacher sends nothing", async () => {
    sendSetup({}, ["pupils.details"]);
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.notAllowed });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("Mrs Gupta (office), who no longer admits children for Class III, sends nothing for her own son of 3-A, though as his mother she may read his package", async () => {
    sendSetup({ "rpc.i_admit_child": { data: false, error: null } });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.notAllowed });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("when Rahat cannot check who admits Aarav, nothing goes and the office is asked to try again", async () => {
    sendSetup({ "rpc.i_admit_child": { data: null, error: { code: "57014", message: "x" } } });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.tryAgain });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
  });

  it("when the email went but its record did not keep, says the package went and that it was not noted", async () => {
    sendSetup();
    mockAdminRpc.mockImplementation(async (fn: string) =>
      fn === "transfer_cover_data" ? { data: COVER_LISTS, error: null } : { data: null, error: { code: "23503", message: "x" } },
    );
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: true, sent: 4, recorded: false });
  });

  it("refuses an address that is not an email address, and sends nothing", async () => {
    const db = sendSetup();
    expect(await sendTransferPackage("ngps", CHILD, "punepublic.edu.in")).toEqual({ ok: false, error: SENT.email });
    expect(db.calls).toEqual([]);
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
  });

  it("before his leaving is recorded, says to record it first", async () => {
    sendSetup({ "rpc.transfer_package": { data: AARAV_PACKAGE.map((r) => ({ ...r, recorded: false })), error: null } });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.notRecorded });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
  });

  it("with nothing in the package ready, says so and sends nothing", async () => {
    sendSetup({
      "rpc.transfer_package": {
        data: [part("transfer_certificate", null), part("report_cards", null, false), part("progress_record", null), part("character_certificate", null, false), part("cover_page", null)],
        error: null,
      },
    });
    mockAdminRpc.mockImplementation(async (fn: string) => (fn === "transfer_cover_data" ? { data: { documents: [] }, error: null } : { data: id(30), error: null }));
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.nothingReady });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
  });

  it("when a document's file cannot be fetched, sends nothing rather than an incomplete package", async () => {
    sendSetup();
    mockDownload.mockImplementation(async (path: string) => (path.includes(RC) ? { data: null, error: { message: "gone" } } : { data: new Blob(["%PDF"]), error: null }));
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.tryAgain });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
    expect(mockAdminRpc).not.toHaveBeenCalledWith("record_transfer_package_send", expect.anything());
  });

  it("when the email does not go, records nothing and says nothing was sent", async () => {
    sendSetup();
    mockSendTrackedEmail.mockResolvedValue({ ok: false, skipped: false, error: "resend_500" });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.failed });
    expect(mockAdminRpc).not.toHaveBeenCalledWith("record_transfer_package_send", expect.anything());
  });

  it("when Rahat has no way to send email, says so and records nothing", async () => {
    sendSetup();
    mockSendTrackedEmail.mockResolvedValue({ ok: false, skipped: true });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.noEmail });
    expect(mockAdminRpc).not.toHaveBeenCalledWith("record_transfer_package_send", expect.anything());
  });

  it("when the documents are too large for one email, says so", async () => {
    sendSetup();
    mockSendTrackedEmail.mockResolvedValue({ ok: false, skipped: false, error: "attachments_too_large" });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.tooLarge });
  });

  it("when the office cannot open a report card the cover page lists, nothing goes rather than a package with less than its cover page says", async () => {
    sendSetup({ "issued_documents.select": { data: AARAV_ISSUES.filter((i) => i.id !== RC), error: null } });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.unreadable });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
  });

  it("before the cover page is printed, a TC alone never goes when the office cannot open the report cards it would list", async () => {
    sendSetup({
      "rpc.transfer_package": { data: AARAV_PACKAGE.map((r) => (r.part === "cover_page" ? part("cover_page", null) : r)), error: null },
      "issued_documents.select": { data: AARAV_ISSUES.filter((i) => i.kind !== "report_card" && i.id !== TP), error: null },
    });
    expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.unreadable });
    expect(mockSendTrackedEmail).not.toHaveBeenCalled();
  });

  describe("when a corrected TC reached Aarav's family after his cover page was printed", () => {
    const TC2 = id(25);
    const withCorrection = [
      ...AARAV_ISSUES.filter((i) => i.id !== TC).map((i) => ({ ...i, family_visible_from: "2026-12-15T09:00:00Z" })),
      { ...issueRow(TC2, "certificate", "NGPS/CT/2026-27/0005", "Transfer Certificate", "2026-12-16T09:00:00Z"), family_visible_from: "2026-12-16T09:00:00Z" },
    ];
    const listsCorrection = { documents: ["NGPS/CT/2026-27/0005", "NGPS/RC/2026-27/0101", "NGPS/PR/2026-27/0001"].map((number) => ({ number, title: "x", issued_on: "2026-12-16" })) };
    beforeEach(() => {
      mockAdminRpc.mockImplementation(async (fn: string) => (fn === "transfer_cover_data" ? { data: listsCorrection, error: null } : { data: id(30), error: null }));
    });
    afterEach(() => vi.useRealTimers());

    it("within 60 days of his last day, nothing goes and the office is told to try again once the cover page is reprinted", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-16T10:00:00Z"));
      sendSetup({ "issued_documents.select": { data: withCorrection, error: null } });
      expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.coverBehind });
      expect(mockSendTrackedEmail).not.toHaveBeenCalled();
    });

    it("more than 60 days after his last day, when Rahat no longer reprints it, nothing goes and the office is told to send the documents another way", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-02-14T10:00:00Z"));
      sendSetup({ "issued_documents.select": { data: withCorrection, error: null } });
      expect(await sendTransferPackage("ngps", CHILD, "office@punepublic.edu.in")).toEqual({ ok: false, error: SENT.coverOutOfDate });
      expect(mockSendTrackedEmail).not.toHaveBeenCalled();
    });
  });
});
