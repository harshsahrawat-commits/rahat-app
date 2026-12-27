import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Later payslips and the relieving letter by email (L13 of
 * docs/leaving-plan.md, Part 9 and check 8; the answer key in
 * /mnt/project-files/planning/leaving/L13-plan-3-dec.md). Mr Khan's last day
 * is Monday 16 November 2026 and the school keeps the default two days, so
 * his days on "Your time at the school" end on Wednesday 18 November. Email
 * and printing are mocked here; when a leaver's days end is the database's
 * (my_leaving_days()), compared with daysOver() on a real database in
 * supabase/rls.integration.test.ts.
 */

const { mockSendEmail, mockSendTracked, mockPrintPdf, mockDownload } = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockSendTracked: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockDownload: vi.fn(),
}));
vi.mock("@/lib/email/resend", () => ({ sendEmail: mockSendEmail, sendTrackedEmail: mockSendTracked }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/pay/print", () => ({
  printablePayslip: vi.fn(async () => "<html></html>"),
  payslipTitle: vi.fn(() => "Payslip, November 2026, Imran Khan"),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }),
}));

import { printablePayslip } from "@/lib/pay/print";
import { AFTER_DAYS_WORDS, daysOver, emailLetterAfterDays, emailPayslipsAfterDays, emailPayslipsNote, payKeyUsed } from "./after-days";

const SCHOOL = "school-1";
const KHAN = "staff-khan";
const SHARMA = "staff-sharma";

const slip = (staffId: string, o: Record<string, unknown> = {}) => ({
  id: `slip-${staffId}`,
  school_id: SCHOOL,
  staff_id: staffId,
  month: "2026-11-01",
  version: 1,
  paid_on: "2026-12-01",
  net: 52000,
  gross: 60000,
  deductions: 8000,
  lines: [],
  adds_up: true,
  sheet_code: "E-17",
  created_at: "2026-12-01T06:00:00Z",
  ...o,
});
const staffRow = (id: string, name: string, email: string, leftOn: string | null) => ({ id, full_name: name, email, left_on: leftOn });

function accounts(responses: MockResponses, user: { id: string } = { id: "accounts-user" }) {
  return createMockSupabase({
    user,
    responses: {
      "schools.select": { data: { name: "NextGen Public School" }, error: null },
      "school_settings.select": { data: [], error: null },
      ...responses,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSendEmail.mockResolvedValue({ ok: true });
  mockSendTracked.mockResolvedValue({ ok: true, id: "email-1" });
  mockPrintPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([37, 80, 68, 70])]), error: null });
});

describe("when a leaver's days on Your time at the school are over", () => {
  it("check 1: ends after Wednesday 18 November for Mr Khan, whose last day was Monday 16 November", () => {
    expect(daysOver("2026-11-16", 2, "2026-11-16")).toBe(false);
    expect(daysOver("2026-11-16", 2, "2026-11-17")).toBe(false);
    expect(daysOver("2026-11-16", 2, "2026-11-18")).toBe(false);
    expect(daysOver("2026-11-16", 2, "2026-11-19")).toBe(true);
    expect(daysOver("2026-11-16", 2, "2026-12-01")).toBe(true);
    expect(daysOver("2026-11-16", 0, "2026-11-17")).toBe(true);
  });

  it("check 3: never for Mrs Sharma, who still works at the school", () => {
    expect(daysOver(null, 2, "2026-12-01")).toBe(false);
  });
});

describe("Mr Khan's payslips after his last day", () => {
  it("check 1: his November payslip, saved on Tuesday 1 December, reaches him by email at the address he signs in with, the payslip attached as a PDF", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(KHAN)], error: null },
      "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
    });
    const sent = await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01" });
    expect(sent).toEqual({ emailed: [{ name: "Imran Khan", to: "khan@school.test" }], failed: [] });
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const email = mockSendEmail.mock.calls[0]![0] as { to: string; subject: string; text: string; attachments: { filename: string; contentType: string; content: Uint8Array }[] };
    expect(email.to).toBe("khan@school.test");
    expect(email.subject).toContain("November 2026");
    expect(email.text).toContain("NextGen Public School");
    expect(email.attachments).toHaveLength(1);
    expect(email.attachments[0]!.contentType).toBe("application/pdf");
    expect(email.attachments[0]!.filename).toMatch(/\.pdf$/);
    expect(db.callsFor("payslips").map((c) => [c.method, ...c.args])).toContainEqual(["eq", "batch_id", "batch-1"]);
  });

  it("his payslip email says his time in Rahat after his last day at the school is over, so his payslips now come by email", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(KHAN)], error: null },
      "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
    });
    await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01" });
    const text = (mockSendEmail.mock.calls.at(-1)![0] as { text: string }).text;
    expect(text).toContain("Your time in Rahat after your last day at the school is over, so your payslips now come to you by email.");
    expect(text).not.toContain("admin account");
  });

  it("when Mr Khan replies to his payslip email, the reply reaches the accounts office person at the school who saved it, not Rahat", async () => {
    const saver = { id: "accounts-user", email: "accounts@school.test" };
    const db = accounts(
      {
        "payslips.select": { data: [slip(KHAN)], error: null },
        "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
      },
      saver,
    );
    const sent = await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01" });
    expect(sent).toEqual({ emailed: [{ name: "Imran Khan", to: "khan@school.test" }], failed: [] });
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockSendTracked).toHaveBeenCalledTimes(1);
    expect(mockSendTracked.mock.calls[0]![0]).toMatchObject({ to: "khan@school.test", replyTo: "accounts@school.test" });
  });

  it("check 2: a payslip of his saved on Tuesday 17 November, inside his days, is not emailed", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(KHAN)], error: null },
      "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
    });
    expect(await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-11-17" })).toEqual({ emailed: [], failed: [] });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("check 3: Mrs Sharma, still at the school, gets no email when her November payslip is saved", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(SHARMA), slip(KHAN)], error: null },
      "staff.select": {
        data: [staffRow(SHARMA, "Asha Sharma", "sharma@school.test", null), staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")],
        error: null,
      },
    });
    const sent = await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01" });
    expect(sent.emailed.map((x) => x.name)).toEqual(["Imran Khan"]);
    expect(mockSendEmail.mock.calls.map((c) => (c[0] as { to: string }).to)).toEqual(["khan@school.test"]);
  });

  it("check 5: tells the accounts office when his payslip could not be emailed, so they can send it themselves", async () => {
    mockSendEmail.mockResolvedValue({ ok: false, skipped: false, error: "rate_limited" });
    const db = accounts({
      "payslips.select": { data: [slip(KHAN)], error: null },
      "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
    });
    expect(await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01" })).toEqual({ emailed: [], failed: ["Imran Khan"] });
  });

  it("ticking his payslip back to not paid yet, a mistake put right, sends nothing", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(KHAN, { paid_on: null, version: 3 })], error: null },
      "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
    });
    expect(await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-04", onlyPaid: true })).toEqual({ emailed: [], failed: [] });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});

describe("a payslip of the admin account's earlier holder, after the account was handed on", () => {
  // Mrs Anita Rao (the school's admin until Tuesday 22 December 2026) handed the
  // admin account on to Mrs Kavita Menon (the admin from that day). The staff
  // row now carries Kavita's name and sign-in address, while December's payslip
  // is still Anita's (Kavita's own pay starts in January, my_own_pay_from()),
  // and Anita no longer signs in to Rahat at all. Who held the account in a
  // month is the database's answer (pay_names_in_month(), 20261223150000),
  // compared with a real database in supabase/rls.integration.test.ts.
  const ADMIN = "staff-admin";
  const anitaInMonth = ([call]: { args: unknown[] }[]) => {
    const month = (call!.args[0] as { p_month: string }).p_month;
    return { data: month < "2027-01-01" ? [{ staff_id: ADMIN, name: "Anita Rao", email: "anita@school.test" }] : [], error: null };
  };
  const printedPerson = () => (vi.mocked(printablePayslip).mock.calls.at(-1)![0] as { person: string }).person;

  it("Anita's December payslip, saved on Friday 1 January, reaches Anita by email under her own name, not Kavita", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(ADMIN, { month: "2026-12-01", paid_on: "2027-01-01" })], error: null },
      "staff.select": { data: [staffRow(ADMIN, "Kavita Menon", "kavita@school.test", null)], error: null },
      "rpc.pay_names_in_month": anitaInMonth,
    });
    const sent = await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2027-01-01" });
    expect(sent).toEqual({ emailed: [{ name: "Anita Rao", to: "anita@school.test" }], failed: [] });
    expect(mockSendEmail.mock.calls.map((c) => (c[0] as { to: string }).to)).toEqual(["anita@school.test"]);
    expect(printedPerson()).toBe("Anita Rao");
    expect(db.callsFor("rpc.pay_names_in_month").map((c) => c.args[0])).toContainEqual({ p_school: SCHOOL, p_month: "2026-12-01" });
  });

  it("Anita, who handed the account on and still works at the school, is told her payslip comes by email because she no longer signs in with the school's admin account, never that her last day is over (#1969)", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(ADMIN, { month: "2026-12-01", paid_on: "2027-01-01" })], error: null },
      "staff.select": { data: [staffRow(ADMIN, "Kavita Menon", "kavita@school.test", null)], error: null },
      "rpc.pay_names_in_month": anitaInMonth,
    });
    await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2027-01-01" });
    const text = (mockSendEmail.mock.calls.at(-1)![0] as { text: string }).text;
    expect(text).toContain("You no longer sign in to Rahat with the school's admin account, so this payslip comes to you by email.");
    expect(text).not.toContain("last day");
  });

  it("once Kavita has left too, on Friday 8 January, Anita's December payslip saved on Monday 1 February still goes to Anita and never to Kavita", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(ADMIN, { month: "2026-12-01", paid_on: "2027-02-01" })], error: null },
      "staff.select": { data: [staffRow(ADMIN, "Kavita Menon", "kavita@school.test", "2027-01-08")], error: null },
      "rpc.pay_names_in_month": anitaInMonth,
    });
    const sent = await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2027-02-01" });
    expect(sent).toEqual({ emailed: [{ name: "Anita Rao", to: "anita@school.test" }], failed: [] });
    expect(mockSendEmail.mock.calls.map((c) => (c[0] as { to: string }).to)).toEqual(["anita@school.test"]);
    expect(printedPerson()).toBe("Anita Rao");
  });

  it("Kavita's own January payslip, saved on Monday 1 February after her last day, goes to Kavita", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(ADMIN, { month: "2027-01-01", paid_on: "2027-02-01" })], error: null },
      "staff.select": { data: [staffRow(ADMIN, "Kavita Menon", "kavita@school.test", "2027-01-08")], error: null },
      "rpc.pay_names_in_month": anitaInMonth,
    });
    const sent = await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2027-02-01" });
    expect(sent).toEqual({ emailed: [{ name: "Kavita Menon", to: "kavita@school.test" }], failed: [] });
    expect(printedPerson()).toBe("Kavita Menon");
  });

  it("Kavita's own January payslip, saved while she still works at the school, is not emailed: she reads it in My pay", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(ADMIN, { month: "2027-01-01", paid_on: "2027-02-01" })], error: null },
      "staff.select": { data: [staffRow(ADMIN, "Kavita Menon", "kavita@school.test", null)], error: null },
      "rpc.pay_names_in_month": anitaInMonth,
    });
    expect(await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2027-02-01" })).toEqual({ emailed: [], failed: [] });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("tells the accounts office when Rahat has no address for Anita, so they can send her December payslip themselves", async () => {
    const db = accounts({
      "payslips.select": { data: [slip(ADMIN, { month: "2026-12-01", paid_on: "2027-01-01" })], error: null },
      "staff.select": { data: [staffRow(ADMIN, "Kavita Menon", "kavita@school.test", null)], error: null },
      "rpc.pay_names_in_month": { data: [{ staff_id: ADMIN, name: "Anita Rao", email: null }], error: null },
    });
    expect(await emailPayslipsAfterDays(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2027-01-01" })).toEqual({ emailed: [], failed: ["Anita Rao"] });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});

describe("Mr Khan's relieving letter after his last day", () => {
  const issue = { id: "issue-1", school_id: SCHOOL, staff_id: KHAN, number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", pdf_file_id: "file-1" };
  function admin(responses: MockResponses, user: { id: string } = { id: "admin-user" }) {
    return createMockSupabase({
      user,
      responses: {
        "issued_documents.select": { data: issue, error: null },
        "staff.select": { data: staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16"), error: null },
        "files.select": { data: { storage_path: "school-1/issued/issue-1.pdf" }, error: null },
        "schools.select": { data: { name: "NextGen Public School" }, error: null },
        "school_settings.select": { data: [], error: null },
        ...responses,
      },
    });
  }

  it("check 4: issued by the admin on Thursday 19 November, after his days, it reaches him by email with the letter attached", async () => {
    const db = admin({});
    expect(await emailLetterAfterDays(db as never, { schoolId: SCHOOL, issueId: "issue-1", today: "2026-11-19" })).toEqual({
      emailed: [{ name: "Imran Khan", to: "khan@school.test" }],
      failed: [],
    });
    const email = mockSendEmail.mock.calls[0]![0] as { to: string; subject: string; attachments: { filename: string; contentType: string }[] };
    expect(email.to).toBe("khan@school.test");
    expect(email.subject).toContain("relieving letter");
    expect(email.attachments[0]!.contentType).toBe("application/pdf");
    // Named as its download is, less what Windows or macOS refuse in a file name (the colon).
    expect(email.attachments[0]!.filename).toBe("NGPS-LT-2026-27-0001 Relieving letter Imran Khan.pdf");
  });

  it("when Mr Khan replies to his relieving letter email, the reply reaches the admin at the school who issued it, not Rahat", async () => {
    const issuer = { id: "admin-user", email: "admin@school.test" };
    const db = admin({}, issuer);
    expect(await emailLetterAfterDays(db as never, { schoolId: SCHOOL, issueId: "issue-1", today: "2026-11-19" })).toEqual({
      emailed: [{ name: "Imran Khan", to: "khan@school.test" }],
      failed: [],
    });
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockSendTracked).toHaveBeenCalledTimes(1);
    expect(mockSendTracked.mock.calls[0]![0]).toMatchObject({ to: "khan@school.test", replyTo: "admin@school.test" });
  });

  it("check 4: issued on Tuesday 17 November, inside his days, it is not emailed: he downloads it on Your time at the school", async () => {
    const db = admin({});
    expect(await emailLetterAfterDays(db as never, { schoolId: SCHOOL, issueId: "issue-1", today: "2026-11-17" })).toEqual({ emailed: [], failed: [] });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("a letter about nobody, or about a child, is never emailed this way", async () => {
    const db = admin({ "issued_documents.select": { data: { ...issue, staff_id: null }, error: null } });
    expect(await emailLetterAfterDays(db as never, { schoolId: SCHOOL, issueId: "issue-1", today: "2026-11-19" })).toEqual({ emailed: [], failed: [] });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});

describe("telling the accounts office, and a second press of the same Save", () => {
  const khanOnly = () =>
    accounts({
      "payslips.select": { data: [slip(KHAN)], error: null },
      "staff.select": { data: [staffRow(KHAN, "Imran Khan", "khan@school.test", "2026-11-16")], error: null },
      "pay_batches.select": { data: { id: "batch-1" }, error: null },
    });

  it("check 5: says in one line that Mr Khan's payslip was emailed to him", async () => {
    expect(await emailPayslipsNote(khanOnly() as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01", keyUsed: false })).toBe(
      "Emailed to Imran Khan, who no longer signs in to Rahat, with the payslip attached.",
    );
  });

  it("names two leavers in one line, and says whom it could not email", () => {
    expect(AFTER_DAYS_WORDS.payslipsNote({ emailed: [{ name: "Imran Khan", to: "a" }, { name: "Ritu Das", to: "b" }], failed: ["Asha Rao"] })).toBe(
      "Emailed to Imran Khan and Ritu Das, who no longer sign in to Rahat, with the payslip attached. Rahat could not email the payslip to Asha Rao: download it from their row and send it to them yourself.",
    );
  });

  it("a second press of the same Save, which the database answers with the first save's counts again, emails nothing again", async () => {
    const db = khanOnly();
    expect(await payKeyUsed(db as never, { schoolId: SCHOOL, key: "batch-1" })).toBe(true);
    expect(await emailPayslipsNote(db as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01", keyUsed: true })).toBeNull();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("a key not used before is a first save; one Rahat could not check is said so, never emailed blind", async () => {
    expect(await payKeyUsed(accounts({ "pay_batches.select": { data: null, error: null } }) as never, { schoolId: SCHOOL, key: "batch-2" })).toBe(false);
    expect(await payKeyUsed(accounts({ "pay_batches.select": { data: null, error: { message: "down" } } }) as never, { schoolId: SCHOOL, key: "batch-2" })).toBeNull();
    expect(await emailPayslipsNote(khanOnly() as never, { schoolId: SCHOOL, batchId: "batch-1", today: "2026-12-01", keyUsed: null })).toBe(AFTER_DAYS_WORDS.unchecked);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
