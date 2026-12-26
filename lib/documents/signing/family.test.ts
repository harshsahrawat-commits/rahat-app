// A family signing a form on the server (family.ts), with the parent's
// client, the secret-key client, the printer and the email mocked, and real
// PDFs from pdf-lib in the store: a code goes to a parent of a child the
// notice reached, for their family's copy, and the database keeps only its
// hash; a wrong code spends a try and nothing else; a signature starts from
// the issued form's bytes, so the copy begins with them, and records the
// answer in the exact words; the last signature the form asks for finishes
// the copy with the certificate, which says Rahat can't prove two hands when
// one account signed twice. Who may do each is the database's, proven in the
// tenant-isolation suite.

import { createHash } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockAdminRpc, mockUpload, mockDownload, mockPrintPdf, mockSend } = vi.hoisted(() => ({
  mockAdminRpc: vi.fn(),
  mockUpload: vi.fn(),
  mockDownload: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockSend: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mockAdminRpc, storage: { from: () => ({ upload: mockUpload, download: mockDownload }) } }),
}));
vi.mock("../print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/email/signing-code", () => ({ sendSigningCode: mockSend }));

import { FAMILY_SIGNING_WORDS, SIGNING_WORDS } from "../words";
import { finishFamilyCopy, requestFamilyCode, signFamilyCopy } from "./family";
import { appendPages, appendStamp, isPrefix, signaturesPageOf } from "./pdf";

const SCHOOL = "cccccccc-0000-4000-8000-000000000001";
const NOTICE = "cccccccc-0000-4000-8000-0000000000e1";
const STUDENT = "cccccccc-0000-4000-8000-0000000000a1";
const PARENT = "cccccccc-0000-4000-8000-0000000000b1";
const COPY = "cccccccc-0000-4000-8000-0000000000c9";
const CODE_ID = "cccccccc-0000-4000-8000-0000000000d1";
const ISSUE_PATH = `${SCHOOL}/issued/form.pdf`;
const NUMBER = "DEV/CR/2026-27/0007";
const TITLE = "Trip to the science museum: consent";
const COULDNT = "Couldn't reach Rahat.";
const e = SIGNING_WORDS.errors;
const f = FAMILY_SIGNING_WORDS;

async function pdf(pages: number, size: [number, number] = [595.28, 841.89]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(size).drawRectangle({ x: 1, y: 1, width: 5, height: 5 });
  return doc.save();
}

type Row = Record<string, unknown>;

/** family_notice_items() for this notice and child, as the parent reads it. */
function item(over: Row = {}): Row {
  return {
    notice_id: NOTICE,
    school_id: SCHOOL,
    student_id: STUDENT,
    title: "Science museum trip on 20 November",
    due_on: "2026-11-18",
    withdrawn: false,
    issue_id: "cccccccc-0000-4000-8000-0000000000f1",
    issue_number: NUMBER,
    issue_title: TITLE,
    issue_path: ISSUE_PATH,
    families_sign: 1,
    copy_id: null,
    signatures_done: 0,
    copy_path: null,
    copy_completed_at: null,
    asks_file: null,
    file_given_at: null,
    done_at: null,
    paper_at: null,
    paper_answer: null,
    ...over,
  };
}

let stored: Map<string, Uint8Array>;
let issued: Uint8Array;
let itemRow: Row | null;
let adminAnswers: Record<string, { data: unknown; error: unknown }>;

/** The parent's own client, answering from the current state. */
function parentDb(o: { start?: { data?: unknown; error?: unknown }; closedAt?: string } = {}) {
  return createMockSupabase({
    user: { id: PARENT },
    responses: {
      "rpc.family_notice_items": () => ({ data: itemRow ? [itemRow] : [], error: null }),
      "rpc.parent_notices": {
        data: [{ notice_id: NOTICE, student_id: STUDENT, sender_name: "Ritu Sharma", sent_at: "2026-11-11T04:30:00Z", closed_at: o.closedAt ?? null }],
      },
      "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: SCHOOL, school_name: "Dev School", class_label: "Class 4-A" }] },
      "students.select": { data: { full_name: "Aarav Kumar" } },
      "guardians.select": { data: [{ full_name: "Priya Kumar" }] },
      "rpc.start_signed_copy": o.start ?? { data: COPY },
      "rpc.my_signature_image": { data: [] },
    },
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  issued = await pdf(1);
  stored = new Map([[ISSUE_PATH, issued]]);
  itemRow = item();
  mockDownload.mockImplementation(async (path: string) => {
    const bytes = stored.get(path);
    return bytes ? { data: new Blob([new Uint8Array(bytes)]), error: null } : { data: null, error: { message: "not found" } };
  });
  mockUpload.mockImplementation(async (path: string, bytes: Uint8Array) => {
    stored.set(path, bytes);
    return { data: { path }, error: null };
  });
  mockPrintPdf.mockImplementation(async (html: string) => (html.includes("size:250pt 54pt") ? pdf(1, [250, 54]) : pdf(1)));
  mockSend.mockResolvedValue({ ok: true });
  adminAnswers = {
    signing_code_make: { data: 1, error: null },
    family_contact_email: { data: null, error: null },
    signing_code_check: { data: [{ code_id: CODE_ID, outcome: "ok" }], error: null },
    record_server_file: { data: null, error: null },
    record_signature: { data: true, error: null },
    signing_certificate: { data: [], error: null },
    complete_signed_copy: { data: null, error: null },
  };
  mockAdminRpc.mockImplementation(async (name: string, args: Row) => {
    const answer = adminAnswers[name] ?? { data: null, error: { message: `unexpected ${name}` } };
    // A recorded signature moves the copy on, as family_notice_items() then reads it.
    if (name === "record_signature" && !answer.error && itemRow) {
      const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
      const path = String(filed.find((x) => x.p_file_id === args.p_file)!.p_storage_path);
      itemRow = { ...itemRow, copy_path: path, signatures_done: Number(itemRow.signatures_done) + 1 };
    }
    if (name === "complete_signed_copy" && !answer.error && itemRow) itemRow = { ...itemRow, copy_completed_at: "2026-11-12T05:00:00Z" };
    return answer;
  });
});

const adminCall = (name: string) => mockAdminRpc.mock.calls.find((c) => c[0] === name)?.[1] as Row | undefined;
const adminNames = () => mockAdminRpc.mock.calls.map((c) => c[0]);
const printed = () => mockPrintPdf.mock.calls.map((c) => String(c[0]));

describe("asking for a code", () => {
  it("starts the family's copy, emails six digits to the parent and gives the database only their hash", async () => {
    const db = parentDb();
    // The answer names the address the code went to (the families plan, reading 5; 20261222175000).
    expect(await requestFamilyCode(db as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "priya@example.test" }, COULDNT)).toEqual({ ok: true, email: "priya@example.test" });
    expect(db.callsFor("rpc.start_signed_copy").map((c) => c.args[0])).toEqual([{ p_notice: NOTICE, p_student: STUDENT }]);
    const made = adminCall("signing_code_make")!;
    expect(made).toMatchObject({ p_user: PARENT, p_signer: null, p_copy: COPY });
    const sent = mockSend.mock.calls[0]![0] as Row;
    expect(sent).toMatchObject({ to: "priya@example.test", name: "Priya Kumar", number: NUMBER, title: TITLE, school: "Dev School" });
    expect(String(sent.code)).toMatch(/^[0-9]{6}$/);
    expect(made.p_code_hash).toBe(createHash("sha256").update(`${made.p_code_id}:${sent.code}`).digest("hex"));
    expect(JSON.stringify(made)).not.toContain(String(sent.code));
  });

  it("Aarav's mother set a work email as her contact email: the code to sign goes there, not to the email she signs in with (the families plan, reading 5; 20261222175000)", async () => {
    adminAnswers.family_contact_email = { data: "priya.work@mail.test", error: null };
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "priya@example.test" }, COULDNT)).toEqual({
      ok: true,
      email: "priya.work@mail.test",
    });
    expect(adminCall("family_contact_email")).toEqual({ p_user: PARENT, p_school: SCHOOL });
    expect((mockSend.mock.calls[0]![0] as Row).to).toBe("priya.work@mail.test");
  });

  it("the contact email can't be read for a moment: the code still goes to the email she signs in with", async () => {
    adminAnswers.family_contact_email = { data: null, error: { message: "down" } };
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "priya@example.test" }, COULDNT)).toEqual({ ok: true, email: "priya@example.test" });
    expect((mockSend.mock.calls[0]![0] as Row).to).toBe("priya@example.test");
  });

  it("reuses the copy already started, for the second signature", async () => {
    itemRow = item({ families_sign: 2, copy_id: COPY, signatures_done: 1, copy_path: `${SCHOOL}/signing/${COPY}/one.pdf` });
    const db = parentDb();
    expect(await requestFamilyCode(db as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({ ok: true, email: "p@x.test" });
    expect(db.callsFor("rpc.start_signed_copy")).toEqual([]);
    expect(adminCall("signing_code_make")).toMatchObject({ p_copy: COPY });
  });

  it("sends nothing for a form that isn't the family's, is finished, was withdrawn or was closed after its deadline", async () => {
    itemRow = null;
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notHere,
    });
    itemRow = item({ families_sign: null });
    expect((await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).ok).toBe(false);
    itemRow = item({ copy_id: COPY, signatures_done: 1, copy_path: "x", copy_completed_at: "2026-11-12T05:00:00Z" });
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notOpen,
    });
    itemRow = item({ withdrawn: true });
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notOpen,
    });
    // Closed by its sender after its deadline (decision 11, should-have a46): no more signatures, as when withdrawn.
    itemRow = item();
    const closed = parentDb({ closedAt: "2026-11-20T05:00:00Z" });
    expect(await requestFamilyCode(closed as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notOpen,
    });
    expect(closed.callsFor("rpc.start_signed_copy")).toEqual([]);
    expect(mockAdminRpc).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("sends no code once the school recorded the family's slip signed on paper, even for a copy begun before (a80)", async () => {
    itemRow = item({ copy_id: COPY, signatures_done: 0, paper_at: "2026-12-22T06:00:00Z", paper_answer: "consent" });
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notOpen,
    });
    expect(mockAdminRpc).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("says when a code was sent a moment ago, or the email couldn't go", async () => {
    adminAnswers.signing_code_make = { data: null, error: { hint: "signing_code" } };
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: e.codeTooSoon,
    });
    expect(mockSend).not.toHaveBeenCalled();
    adminAnswers.signing_code_make = { data: 1, error: null };
    mockSend.mockResolvedValue({ ok: false, skipped: true });
    expect(await requestFamilyCode(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT, email: "p@x.test" }, COULDNT)).toEqual({
      ok: false,
      error: e.codeNotSent,
    });
  });
});

const signInput = (over: Partial<Parameters<typeof signFamilyCopy>[1]> = {}) => ({
  noticeId: NOTICE,
  studentId: STUDENT,
  userId: PARENT,
  code: "042 917",
  typedName: "Priya Kumar",
  answer: "consent",
  useImage: false,
  ip: "203.0.113.9",
  device: "Mozilla/5.0 (Windows)",
  ...over,
});

describe("signing", () => {
  it("refuses a missing answer, name or code before reading anything", async () => {
    const db = parentDb();
    expect(await signFamilyCopy(db as never, signInput({ answer: "maybe" }), COULDNT)).toEqual({ ok: false, error: f.errors.answer });
    expect(await signFamilyCopy(db as never, signInput({ typedName: " " }), COULDNT)).toEqual({ ok: false, error: e.typedName });
    expect(await signFamilyCopy(db as never, signInput({ code: "12" }), COULDNT)).toEqual({ ok: false, error: e.codeShape });
    expect(db.callsFor("rpc.family_notice_items")).toEqual([]);
  });

  it("asks for a code first when the copy hasn't been started", async () => {
    expect(await signFamilyCopy(parentDb() as never, signInput(), COULDNT)).toEqual({ ok: false, error: e.codeNone });
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("says what was wrong with the code and prints nothing", async () => {
    itemRow = item({ copy_id: COPY });
    adminAnswers.signing_code_check = { data: [{ code_id: null, outcome: "expired" }], error: null };
    expect(await signFamilyCopy(parentDb() as never, signInput(), COULDNT)).toEqual({ ok: false, error: e.codeExpired });
    expect(adminCall("signing_code_check")).toEqual({ p_user: PARENT, p_signer: null, p_copy: COPY, p_code: "042917" });
    expect(mockPrintPdf).not.toHaveBeenCalled();
    expect(adminNames()).not.toContain("record_signature");
  });

  it("appends the stamp to the issued form's bytes, records the answer in the exact words and finishes a one-signature form", async () => {
    itemRow = item({ copy_id: COPY });
    adminAnswers.signing_certificate = {
      data: [
        {
          place: 1,
          role_label: "Parent or guardian",
          typed_name: "Priya Kumar",
          account_email: "priya@example.test",
          checked_by: "emailed_code",
          agreed_words: f.agreed(NUMBER, TITLE, "Aarav Kumar", "I do not give consent"),
          answer: "no_consent",
          ip: "203.0.113.9",
          device: "Mozilla/5.0",
          signed_at: "2026-11-12T05:00:00Z",
          image_used: false,
          sha256: "b".repeat(64),
        },
      ],
      error: null,
    };
    expect(await signFamilyCopy(parentDb() as never, signInput({ answer: "no_consent" }), COULDNT)).toEqual({ ok: true, completed: true, warning: null });

    const recorded = adminCall("record_signature")!;
    expect(recorded).toMatchObject({
      p_code_id: CODE_ID,
      p_typed_name: "Priya Kumar",
      p_answer: "no_consent",
      p_agreed_words: `I have read ${NUMBER}, "${TITLE}", for Aarav Kumar. My answer: I do not give consent.`,
      p_ip: "203.0.113.9",
      p_device: "Mozilla/5.0 (Windows)",
      p_image_file: null,
    });
    const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
    expect(filed).toHaveLength(2);
    for (const x of filed) {
      expect(String(x.p_storage_path)).toMatch(new RegExp(`^${SCHOOL}/signing/${COPY}/[0-9a-f-]{36}\\.pdf$`));
      expect(x.p_uploaded_by).toBe(PARENT);
    }
    const signedBytes = stored.get(String(filed[0]!.p_storage_path))!;
    const finalBytes = stored.get(String(filed[1]!.p_storage_path))!;
    // The issued PDF never changes: the copy begins with it, then the certificate follows.
    expect(isPrefix(issued, signedBytes)).toBe(true);
    expect(isPrefix(signedBytes, finalBytes)).toBe(true);
    expect(await signaturesPageOf(signedBytes, "family")).toBe(2);
    expect(adminCall("complete_signed_copy")).toEqual({ p_copy: COPY, p_file: filed[1]!.p_file_id });

    const html = printed();
    expect(html.some((h) => h.includes("Priya Kumar, Parent or guardian · I do not give consent"))).toBe(true);
    const certificate = html.find((h) => h.includes("Certificate of completion"))!;
    expect(certificate).toContain("For Aarav Kumar, Class 4-A.");
    expect(certificate).toContain("Sent to the family by Ritu Sharma on");
    expect(certificate).toContain("I do not give consent");
    expect(certificate).not.toContain("cannot prove");
  });

  it("signs a two-signature form twice from one account, in slots one and two, and says so on the certificate", async () => {
    itemRow = item({ families_sign: 2, copy_id: COPY });
    adminAnswers.record_signature = { data: false, error: null };
    expect(await signFamilyCopy(parentDb() as never, signInput(), COULDNT)).toEqual({ ok: true, completed: false, warning: null });
    expect(adminNames()).not.toContain("complete_signed_copy");
    const first = stored.get(String(itemRow!.copy_path))!;
    expect(isPrefix(issued, first)).toBe(true);

    adminAnswers.record_signature = { data: true, error: null };
    expect(await signFamilyCopy(parentDb() as never, signInput({ typedName: "Rakesh Kumar" }), COULDNT)).toEqual({ ok: true, completed: true, warning: null });
    const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
    const second = stored.get(String(filed[1]!.p_storage_path))!;
    expect(isPrefix(first, second)).toBe(true);
    // One signatures page, added by the first signature only.
    expect(printed().filter((h) => h.includes("first signature")).length).toBe(1);
    expect(printed().find((h) => h.includes("Certificate of completion"))).toContain("cannot prove that two people made them");
  });

  it("puts the family's stamp on a page of its own when staff signed the form in Rahat first, never on a staff signature", async () => {
    // A form staff signed through Rahat: its own page, staff's signatures page with one stamp, and the certificate.
    const staffSigned = await appendStamp(await pdf(1), await pdf(1, [250, 54]), { slot: 1, signaturesPage: await pdf(1) });
    issued = await appendPages(staffSigned, await pdf(1));
    stored.set(ISSUE_PATH, issued);
    itemRow = item({ copy_id: COPY });
    expect(await signFamilyCopy(parentDb() as never, signInput(), COULDNT)).toEqual({ ok: true, completed: true, warning: null });
    const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
    const signedBytes = stored.get(String(filed[0]!.p_storage_path))!;
    expect(isPrefix(issued, signedBytes)).toBe(true);
    // Staff's page stays the second; the family's is added after the staff certificate, as the fourth.
    expect(await signaturesPageOf(signedBytes)).toBe(2);
    expect(await signaturesPageOf(signedBytes, "family")).toBe(4);
    expect(printed().filter((h) => h.includes("Parent or guardian")).length).toBeGreaterThan(0);
  });

  it("keeps the signature and asks for Finish when only the last step failed", async () => {
    itemRow = item({ copy_id: COPY });
    adminAnswers.complete_signed_copy = { data: null, error: { message: "boom" } };
    expect(await signFamilyCopy(parentDb() as never, signInput(), COULDNT)).toEqual({ ok: true, completed: false, warning: f.errors.notFinished });
    expect(adminNames()).toContain("record_signature");
  });

  it("asks for a new code when the signature couldn't be added", async () => {
    itemRow = item({ copy_id: COPY });
    adminAnswers.record_signature = { data: null, error: { hint: "signing_copy" } };
    expect(await signFamilyCopy(parentDb() as never, signInput(), COULDNT)).toEqual({ ok: false, error: f.errors.notSigned });
  });
});

describe("finishing", () => {
  it("waits while a signature is still to give", async () => {
    itemRow = item({ families_sign: 2, copy_id: COPY, signatures_done: 1, copy_path: ISSUE_PATH });
    expect(await finishFamilyCopy(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notReady,
    });
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("finishes a copy whose signatures are all in", async () => {
    const one = await pdf(2);
    stored.set(`${SCHOOL}/signing/${COPY}/one.pdf`, one);
    itemRow = item({ copy_id: COPY, signatures_done: 1, copy_path: `${SCHOOL}/signing/${COPY}/one.pdf` });
    expect(await finishFamilyCopy(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT }, COULDNT)).toEqual({ ok: true });
    const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
    expect(isPrefix(one, stored.get(String(filed[0]!.p_storage_path))!)).toBe(true);
    expect(adminCall("complete_signed_copy")).toEqual({ p_copy: COPY, p_file: filed[0]!.p_file_id });
  });

  it("finishes the copy of a family whose signatures were all in when its sender closed the notice after its deadline, and waits no longer for one still short of a signature (should-have a46)", async () => {
    const one = await pdf(2);
    stored.set(`${SCHOOL}/signing/${COPY}/one.pdf`, one);
    itemRow = item({ copy_id: COPY, signatures_done: 1, copy_path: `${SCHOOL}/signing/${COPY}/one.pdf` });
    const closed = { closedAt: "2026-12-16T05:00:00Z" };
    expect(await finishFamilyCopy(parentDb(closed) as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT }, COULDNT)).toEqual({ ok: true });
    expect(adminCall("complete_signed_copy")).toMatchObject({ p_copy: COPY });
    mockAdminRpc.mockClear();
    itemRow = item({ families_sign: 2, copy_id: COPY, signatures_done: 1, copy_path: ISSUE_PATH });
    expect(await finishFamilyCopy(parentDb(closed) as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notOpen,
    });
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("changes nothing once the copy is finished", async () => {
    itemRow = item({ copy_id: COPY, signatures_done: 1, copy_path: ISSUE_PATH, copy_completed_at: "2026-11-12T05:00:00Z" });
    expect(await finishFamilyCopy(parentDb() as never, { noticeId: NOTICE, studentId: STUDENT, userId: PARENT }, COULDNT)).toEqual({
      ok: false,
      error: f.errors.notOpen,
    });
  });
});
