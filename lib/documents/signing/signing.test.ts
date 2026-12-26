// Signing on the server (signing.ts), with the person's client, the
// secret-key client, the printer and the email mocked, and real PDFs from
// pdf-lib in the store: a code goes only to the signer whose turn it is and
// the database keeps only its hash; a wrong code spends a try and nothing
// else; a signature appends a stamp whose file begins with the one before
// and records the exact words, the IP address and the device; the last
// signature, where the issuer's own completes it, appends the certificate
// and completes the issue; the tap and withdrawal say the database's
// refusals in words. Who may do each is the database's, proven in the
// tenant-isolation suite.

import { createHash } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminRpc, mockUpload, mockDownload, mockPrintPdf, mockReadLook, mockSend } = vi.hoisted(() => ({
  mockAdminRpc: vi.fn(),
  mockUpload: vi.fn(),
  mockDownload: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockReadLook: vi.fn(),
  mockSend: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mockAdminRpc, storage: { from: () => ({ upload: mockUpload, download: mockDownload }) } }),
}));
vi.mock("../print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("../look-read", () => ({ readDocumentLook: mockReadLook }));
vi.mock("@/lib/email/signing-code", () => ({ sendSigningCode: mockSend }));

import { SIGNING_WORDS } from "../words";
import { isPrefix, signaturesPageOf } from "./pdf";
import { completeSigning, requestSigningCode, signDocument, tapToComplete, withdrawSigning } from "./signing";
import { signerWho } from "../words";

const SCHOOL = "bbbbbbbb-0000-4000-8000-000000000001";
const SIGNING = "bbbbbbbb-0000-4000-8000-0000000000a9";
const ISSUE = "bbbbbbbb-0000-4000-8000-0000000000f1";
const PRINCIPAL = "bbbbbbbb-0000-4000-8000-0000000000a1";
const CHECKER = "bbbbbbbb-0000-4000-8000-0000000000a2";
const SIGNER_1 = "bbbbbbbb-0000-4000-8000-0000000000b1";
const SIGNER_2 = "bbbbbbbb-0000-4000-8000-0000000000b2";
const CODE_ID = "bbbbbbbb-0000-4000-8000-0000000000c1";
const IMAGE_FILE = "bbbbbbbb-0000-4000-8000-0000000000d1";
const NUMBER = "DEV/TC/2026-27/0004";
const TITLE = "Transfer certificate: Aarav Kumar";
const COULDNT = "Couldn't reach Rahat.";
const LATEST = `${SCHOOL}/signing/${SIGNING}/first.pdf`;
const e = SIGNING_WORDS.errors;

/** A PDF with something drawn on each page, as a printed page always has (an empty page can't be embedded). */
async function pdf(pages: number, size: [number, number] = [595.28, 841.89]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(size).drawRectangle({ x: 1, y: 1, width: 5, height: 5 });
  return doc.save();
}

type Row = Record<string, unknown>;

function page(over: Row = {}): Row {
  return {
    signing_id: SIGNING,
    school_id: SCHOOL,
    issue_id: ISSUE,
    number: NUMBER,
    title: TITLE,
    kind: "transfer_certificate",
    issued_on: "2026-11-11",
    sent_by: PRINCIPAL,
    sent_by_name: "Meera Principal",
    sent_at: "2026-11-11T03:00:00Z",
    completes: "issuer_signs",
    status: "waiting",
    latest_path: LATEST,
    my_signer_id: SIGNER_1,
    my_turn: true,
    signers: [
      { id: SIGNER_1, position: 1, role: "Checked by", user_id: CHECKER, name: "Anil Checker", signed_at: null, typed_name: null, box: null },
      { id: SIGNER_2, position: 2, role: "Principal", user_id: PRINCIPAL, name: "Meera Principal", signed_at: null, typed_name: null, box: null },
    ],
    ...over,
  };
}

/** The person's own client: where the signing stands, their signature photo, the tap and withdrawal. */
function fakeDb(o: { page?: Row | null; image?: Row | null; tap?: unknown; withdraw?: unknown } = {}) {
  const rpc = vi.fn(async (name: string) => {
    // The newest bytes' path follows each recorded signature, as signing_page() reads it.
    if (name === "signing_page") return { data: o.page === null ? [] : [{ ...(o.page ?? page()), latest_path: latestPath }], error: null };
    if (name === "my_signature_image") return { data: o.image ? [o.image] : [], error: null };
    if (name === "tap_to_complete") return { data: null, error: o.tap ?? null };
    if (name === "withdraw_signing") return { data: null, error: o.withdraw ?? null };
    throw new Error(`unexpected rpc ${name}`);
  });
  return { db: { rpc } as never, rpc };
}

const CERTIFICATE_ROWS = [
  {
    place: 1,
    role_label: "Checked by",
    typed_name: "Anil Checker",
    account_email: "anil@dev-school.test",
    checked_by: "emailed_code",
    agreed_words: SIGNING_WORDS.agreed(NUMBER, TITLE, "Checked by"),
    answer: null,
    ip: "203.0.113.7",
    device: "Mozilla/5.0",
    signed_at: "2026-11-11T03:05:00Z",
    image_used: false,
    sha256: "a".repeat(64),
  },
];

let stored: Map<string, Uint8Array>;
let latestPath: string;
let latestBytes: Uint8Array;
let adminAnswers: Record<string, { data: unknown; error: unknown }>;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  latestBytes = await pdf(2);
  stored = new Map([[LATEST, latestBytes], [`${SCHOOL}/uploads/${CHECKER}/sig.png`, new Uint8Array([137, 80, 78, 71])]]);
  mockDownload.mockImplementation(async (path: string) => {
    const bytes = stored.get(path);
    return bytes ? { data: new Blob([new Uint8Array(bytes)]), error: null } : { data: null, error: { message: "not found" } };
  });
  mockUpload.mockImplementation(async (path: string, bytes: Uint8Array) => {
    stored.set(path, bytes);
    return { data: { path }, error: null };
  });
  // A stamp is the size of a slot; every other page is A4.
  mockPrintPdf.mockImplementation(async (html: string) => (html.includes("size:250pt 54pt") ? pdf(1, [250, 54]) : pdf(1)));
  mockReadLook.mockResolvedValue({ font: "tinos", schoolName: "Dev School" });
  mockSend.mockResolvedValue({ ok: true });
  adminAnswers = {
    signing_code_make: { data: null, error: null },
    signing_code_check: { data: [{ code_id: CODE_ID, outcome: "ok" }], error: null },
    record_server_file: { data: null, error: null },
    record_signature: { data: false, error: null },
    signing_certificate: { data: CERTIFICATE_ROWS, error: null },
    complete_signing: { data: null, error: null },
  };
  latestPath = LATEST;
  mockAdminRpc.mockImplementation(async (name: string, args: Row) => {
    const answer = adminAnswers[name] ?? { data: null, error: { message: `unexpected ${name}` } };
    if (name === "record_signature" && !answer.error) {
      const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
      latestPath = String(filed.find((f) => f.p_file_id === args.p_file)!.p_storage_path);
    }
    return answer;
  });
});

const adminCall = (name: string) => mockAdminRpc.mock.calls.find((c) => c[0] === name)?.[1] as Row | undefined;
const adminNames = () => mockAdminRpc.mock.calls.map((c) => c[0]);

describe("asking for a code", () => {
  it("emails six digits to the signer whose turn it is and gives the database only their hash", async () => {
    const { db } = fakeDb();
    expect(await requestSigningCode(db, { signingId: SIGNING, userId: CHECKER, email: "anil@dev-school.test" }, COULDNT)).toEqual({ ok: true });
    const made = adminCall("signing_code_make")!;
    expect(made).toMatchObject({ p_user: CHECKER, p_signer: SIGNER_1, p_copy: null });
    const sent = mockSend.mock.calls[0]![0] as { to: string; code: string; number: string; title: string; school: string; name: string };
    expect(sent).toMatchObject({ to: "anil@dev-school.test", name: "Anil Checker", number: NUMBER, title: TITLE, school: "Dev School" });
    expect(sent.code).toMatch(/^[0-9]{6}$/);
    expect(made.p_code_hash).toBe(createHash("sha256").update(`${made.p_code_id}:${sent.code}`).digest("hex"));
    expect(JSON.stringify(made)).not.toContain(sent.code);
  });

  it("sends nothing when it isn't their turn, the signing is over, or a code was sent a moment ago", async () => {
    let fake = fakeDb({ page: page({ my_turn: false }) });
    expect(await requestSigningCode(fake.db, { signingId: SIGNING, userId: PRINCIPAL, email: "m@x.test" }, COULDNT)).toEqual({ ok: false, error: e.notYourTurn });
    fake = fakeDb({ page: page({ status: "withdrawn" }) });
    expect(await requestSigningCode(fake.db, { signingId: SIGNING, userId: CHECKER, email: "a@x.test" }, COULDNT)).toEqual({ ok: false, error: e.notOpen });
    fake = fakeDb({ page: null });
    expect(await requestSigningCode(fake.db, { signingId: SIGNING, userId: CHECKER, email: "a@x.test" }, COULDNT)).toEqual({ ok: false, error: e.notOpen });
    expect(mockAdminRpc).not.toHaveBeenCalled();

    adminAnswers.signing_code_make = { data: null, error: { hint: "signing_code" } };
    fake = fakeDb();
    expect(await requestSigningCode(fake.db, { signingId: SIGNING, userId: CHECKER, email: "a@x.test" }, COULDNT)).toEqual({ ok: false, error: e.codeTooSoon });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("says so when the email couldn't be sent", async () => {
    mockSend.mockResolvedValue({ ok: false, skipped: true });
    const { db } = fakeDb();
    expect(await requestSigningCode(db, { signingId: SIGNING, userId: CHECKER, email: "a@x.test" }, COULDNT)).toEqual({ ok: false, error: e.codeNotSent });
  });
});

const signInput = (over: Partial<Parameters<typeof signDocument>[1]> = {}) => ({
  signingId: SIGNING,
  userId: CHECKER,
  code: "042 917",
  typedName: "Anil Checker",
  useImage: false,
  ip: "203.0.113.7",
  device: "Mozilla/5.0 (Macintosh)",
  ...over,
});

describe("signing", () => {
  it("refuses a missing name or a code that isn't six digits before asking anything", async () => {
    const { db, rpc } = fakeDb();
    expect(await signDocument(db, signInput({ typedName: "  " }), COULDNT)).toEqual({ ok: false, error: e.typedName });
    expect(await signDocument(db, signInput({ code: "12345" }), COULDNT)).toEqual({ ok: false, error: e.codeShape });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("says what was wrong with the code and prints nothing", async () => {
    for (const [outcome, said] of [
      ["wrong", e.codeWrong],
      ["expired", e.codeExpired],
      ["tries", e.codeTries],
      ["used", e.codeUsed],
      ["none", e.codeNone],
    ]) {
      adminAnswers.signing_code_check = { data: [{ code_id: null, outcome }], error: null };
      const { db } = fakeDb();
      expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: false, error: said });
    }
    expect(adminCall("signing_code_check")).toEqual({ p_user: CHECKER, p_signer: SIGNER_1, p_copy: null, p_code: "042917" });
    expect(mockPrintPdf).not.toHaveBeenCalled();
    expect(adminNames()).not.toContain("record_signature");
  });

  it("appends the stamp on a signatures page added once, keeps the new bytes and records the words, IP address and device", async () => {
    const { db } = fakeDb();
    expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: true, completed: false, warning: null });

    const htmls = mockPrintPdf.mock.calls.map((c) => c[0] as string);
    expect(htmls).toHaveLength(2);
    expect(htmls[0]).toContain("Anil Checker, Checked by");
    expect(htmls[0]).toContain("IST with Rahat");
    // The signatures page names every place in order.
    expect(htmls[1]).toContain("1. Checked by: Anil Checker");
    expect(htmls[1]).toContain("2. Principal: Meera Principal");

    const record = adminCall("record_signature")!;
    expect(record).toMatchObject({
      p_code_id: CODE_ID,
      p_typed_name: "Anil Checker",
      p_agreed_words: `I have read ${NUMBER}, "${TITLE}", and I sign it as Checked by.`,
      p_answer: null,
      p_ip: "203.0.113.7",
      p_device: "Mozilla/5.0 (Macintosh)",
      p_image_file: null,
    });
    const filed = adminCall("record_server_file")!;
    expect(filed.p_file_id).toBe(record.p_file);
    expect(String(filed.p_storage_path)).toMatch(new RegExp(`^${SCHOOL}/signing/${SIGNING}/`));
    const signed = stored.get(String(filed.p_storage_path))!;
    expect(isPrefix(latestBytes, signed)).toBe(true);
    expect(await signaturesPageOf(signed)).toBe(3);
    expect(filed.p_sha256).toBe(createHash("sha256").update(signed).digest("hex"));
    expect(adminNames()).not.toContain("complete_signing");
  });

  it("stamps, emails and lines the signatures page with Mr Rao's name when he signs in place of a checker who has left", async () => {
    const [first, second] = page().signers as Row[];
    const { db } = fakeDb({ page: page({ signers: [{ ...first, holder_id: "rao", holder_name: "Arjun Rao" }, second] }) });
    expect(await requestSigningCode(db, { signingId: SIGNING, userId: CHECKER, email: "rao@dev-school.test" }, COULDNT)).toEqual({ ok: true });
    expect((mockSend.mock.calls[0]![0] as { name: string }).name).toBe("Arjun Rao");
    expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: true, completed: false, warning: null });
    const htmls = mockPrintPdf.mock.calls.map((c) => c[0] as string);
    expect(htmls[0]).toContain("Arjun Rao, Checked by");
    expect(htmls[1]).toContain("1. Checked by: Arjun Rao");
    expect(htmls.join("")).not.toContain("Anil Checker, Checked by");
  });

  it("lines a later place a leaver held under her own name on the printed signatures page, since who signs it in her stead may still change", async () => {
    const [first, second] = page().signers as Row[];
    const { db } = fakeDb({ page: page({ signers: [first, { ...second, holder_id: "rao", holder_name: "Arjun Rao" }] }) });
    expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: true, completed: false, warning: null });
    const htmls = mockPrintPdf.mock.calls.map((c) => c[0] as string);
    expect(htmls[1]).toContain("2. Principal: Meera Principal");
    expect(htmls[1]).not.toContain("Arjun Rao");
  });

  it("stamps a signer with a place in the document there, adding no signatures page", async () => {
    const box = { page: 1, x: 56.7, y: 400, w: 250, h: 54 };
    const { db } = fakeDb({ page: page({ signers: [{ ...(page().signers as Row[])[0], box }, (page().signers as Row[])[1]] }) });
    expect(await signDocument(db, signInput(), COULDNT)).toMatchObject({ ok: true });
    // Only the stamp is printed.
    expect(mockPrintPdf).toHaveBeenCalledTimes(1);
    const signed = stored.get(String(adminCall("record_server_file")!.p_storage_path))!;
    expect(isPrefix(latestBytes, signed)).toBe(true);
    expect(await signaturesPageOf(signed)).toBeNull();
    expect((await PDFDocument.load(signed)).getPageCount()).toBe(2);
  });

  it("lines the signatures page only for the signers with no place in the document, in order from the first slot", async () => {
    const box = { page: 1, x: 56.7, y: 400, w: 250, h: 54 };
    const [first, second] = page().signers as Row[];
    const { db } = fakeDb({
      page: page({ my_signer_id: SIGNER_2, signers: [{ ...first, box, signed_at: "2026-11-11T03:05:00Z", typed_name: "Anil Checker" }, second] }),
    });
    expect(await signDocument(db, signInput(), COULDNT)).toMatchObject({ ok: true });
    const htmls = mockPrintPdf.mock.calls.map((c) => c[0] as string);
    expect(htmls).toHaveLength(2);
    // The checker signed in the document's place, so the page has no line for them: the principal's is the first.
    expect(htmls[1]).toContain("2. Principal: Meera Principal");
    expect(htmls[1]).not.toContain("Checked by");
    expect(htmls[1]).toContain('<div class="slot" style="top:150pt"></div>');
    expect(htmls[1]).not.toContain('style="top:214pt"');
    const signed = stored.get(String(adminCall("record_server_file")!.p_storage_path))!;
    expect(await signaturesPageOf(signed)).toBe(3);
  });

  it("places the signer's photo when they choose it, and adds no second signatures page", async () => {
    const { appendStamp } = await import("./pdf");
    latestBytes = await appendStamp(await pdf(2), await pdf(1, [250, 54]), { slot: 1, signaturesPage: await pdf(1) });
    stored.set(LATEST, latestBytes);
    const { db } = fakeDb({
      page: page({ my_signer_id: SIGNER_2 }),
      image: { file_id: IMAGE_FILE, storage_path: `${SCHOOL}/uploads/${CHECKER}/sig.png`, saved_at: "2026-11-10T00:00:00Z" },
    });
    expect(await signDocument(db, signInput({ useImage: true }), COULDNT)).toMatchObject({ ok: true });
    const htmls = mockPrintPdf.mock.calls.map((c) => c[0] as string);
    expect(htmls[0]).toContain('<img src="data:image/png;base64,');
    expect(htmls.some((h) => h.includes(">Signatures<"))).toBe(false);
    expect(adminCall("record_signature")).toMatchObject({ p_image_file: IMAGE_FILE, p_agreed_words: expect.stringContaining("as Principal.") });
  });

  it("completes it with the certificate page when the issuer's own signature is the last", async () => {
    adminAnswers.record_signature = { data: true, error: null };
    const { db } = fakeDb({ page: page({ my_signer_id: SIGNER_2 }) });
    expect(await signDocument(db, signInput({ userId: PRINCIPAL, typedName: "Meera Principal" }), COULDNT)).toEqual({
      ok: true,
      completed: true,
      warning: null,
    });
    expect(adminCall("signing_certificate")).toEqual({ p_signing: SIGNING, p_copy: null });
    const certificate = mockPrintPdf.mock.calls.map((c) => c[0] as string).find((h) => h.includes("Certificate of completion"))!;
    expect(certificate).toContain("anil@dev-school.test");
    expect(certificate).toContain("203.0.113.7");
    expect(certificate).toContain("Sent for signing by Meera Principal on 11 November 2026, 8:30 am IST.");
    expect(certificate).toContain("A fresh six-digit code Rahat emailed");
    const filed = mockAdminRpc.mock.calls.filter((c) => c[0] === "record_server_file").map((c) => c[1] as Row);
    expect(filed).toHaveLength(2);
    const [stampedPath, finalPath] = filed.map((f) => String(f.p_storage_path));
    expect(isPrefix(stored.get(stampedPath!)!, stored.get(finalPath!)!)).toBe(true);
    expect(adminCall("complete_signing")).toEqual({ p_signing: SIGNING, p_file: filed[1]!.p_file_id });
  });

  it("leaves completing to the issuer's tap where they don't sign", async () => {
    adminAnswers.record_signature = { data: true, error: null };
    const { db } = fakeDb({ page: page({ completes: "issuer_taps" }) });
    expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: true, completed: false, warning: null });
    expect(adminNames()).not.toContain("complete_signing");
  });

  it("asks for a new code when the signature couldn't be added after the code was used", async () => {
    mockUpload.mockResolvedValue({ data: null, error: { message: "store down" } });
    const { db } = fakeDb();
    expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: false, error: e.notSigned });
    expect(adminNames()).not.toContain("record_signature");
  });

  it("refuses when it isn't their turn", async () => {
    const { db } = fakeDb({ page: page({ my_turn: false }) });
    expect(await signDocument(db, signInput(), COULDNT)).toEqual({ ok: false, error: e.notYourTurn });
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });
});

describe("completing, tapping and withdrawing", () => {
  it("says the database's refusals of the end in words", async () => {
    for (const [hint, said] of [
      ["signing_issue", e.replacedMeanwhile],
      ["signing_not_ready", e.notReady],
      // Another relieving letter about the same person was issued meanwhile (audit F-062).
      ["documents_letter_standing", e.letterStanding],
    ]) {
      adminAnswers.complete_signing = { data: null, error: { hint } };
      const { db } = fakeDb({ page: page({ completes: "issuer_taps" }) });
      expect(await completeSigning(db, { signingId: SIGNING, userId: PRINCIPAL }, COULDNT)).toEqual({ ok: false, error: said });
    }
    adminAnswers.complete_signing = { data: null, error: { message: "down" } };
    const { db } = fakeDb();
    expect(await completeSigning(db, { signingId: SIGNING, userId: PRINCIPAL }, COULDNT)).toEqual({ ok: false, error: e.notCompleted(NUMBER) });
  });

  it("completes after the issuer's tap, and says the tap's refusals in words", async () => {
    let fake = fakeDb({ page: page({ completes: "issuer_taps" }) });
    expect(await tapToComplete(fake.db, { signingId: SIGNING, userId: PRINCIPAL }, COULDNT)).toEqual({ ok: true });
    expect(fake.rpc).toHaveBeenCalledWith("tap_to_complete", { p_signing: SIGNING });
    expect(adminNames()).toContain("complete_signing");

    mockAdminRpc.mockClear();
    for (const [error, said] of [
      [{ hint: "signing_not_ready" }, e.notReady],
      [{ hint: "signing_not_issuer" }, e.notIssuer],
      [{ hint: "signing_not_open" }, e.notOpen],
      [{ message: "down" }, COULDNT],
    ] as const) {
      fake = fakeDb({ tap: error });
      expect(await tapToComplete(fake.db, { signingId: SIGNING, userId: PRINCIPAL }, COULDNT)).toEqual({ ok: false, error: said });
    }
    expect(adminNames()).not.toContain("complete_signing");
  });

  it("withdraws as the issuer, and says the refusals in words", async () => {
    let fake = fakeDb();
    expect(await withdrawSigning(fake.db, SIGNING, COULDNT)).toEqual({ ok: true });
    expect(fake.rpc).toHaveBeenCalledWith("withdraw_signing", { p_signing: SIGNING });
    fake = fakeDb({ withdraw: { hint: "signing_not_issuer" } });
    expect(await withdrawSigning(fake.db, SIGNING, COULDNT)).toEqual({ ok: false, error: e.notIssuer });
    fake = fakeDb({ withdraw: { hint: "signing_not_open" } });
    expect(await withdrawSigning(fake.db, SIGNING, COULDNT)).toEqual({ ok: false, error: e.notOpen });
  });
});

// L7a: a leaver's place on a signing passes to her post's next holder.
describe("who a signer's line names on the signing's page", () => {
  const place = { userId: "sharma", name: "Mrs Sharma", holderId: "rao", holderName: "Mr Rao" };

  it("names Mr Rao in place of Mrs Sharma once her last day has passed, and says it is the reader when it is him", () => {
    expect(signerWho(place, "p1")).toBe("Mr Rao, in place of Mrs Sharma, who has left");
    expect(signerWho(place, "rao")).toBe("Mr Rao (you), in place of Mrs Sharma, who has left");
  });

  it("names the signer alone while the place is still hers", () => {
    expect(signerWho({ ...place, holderId: "sharma", holderName: "Mrs Sharma" }, "sharma")).toBe("Mrs Sharma (you)");
    expect(signerWho({ ...place, holderId: null, holderName: null }, "p1")).toBe("Mrs Sharma");
  });
});
