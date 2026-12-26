// Issue, end to end on the server (issuing.ts), with the reads, the printer
// and the secret-key client mocked: what is refused before a number is
// spent, what start_issue() is asked, the page and strip that are printed,
// where the PDF is kept and filed, and showing it to the family (the owner's
// answers 1a and 2b of 3 November 2026). Who may issue is the database's,
// proven in the tenant-isolation suite; the printing itself in
// issue-print.test.ts.

import { createHash } from "node:crypto";
import { PDFArray, PDFDocument, PDFString } from "@cantoo/pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockReadDocument, mockReadLook, mockPrintPdf, mockUpload, mockAdminRpc } = vi.hoisted(() => ({
  mockReadDocument: vi.fn(),
  mockReadLook: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockUpload: vi.fn(),
  mockAdminRpc: vi.fn(),
}));
vi.mock("./reads", () => ({ readDocument: mockReadDocument }));
vi.mock("./look-read", () => ({ readDocumentLook: mockReadLook }));
vi.mock("./print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ upload: mockUpload }) }, rpc: mockAdminRpc }),
}));

import { SIGNATURE_PLACE_LINK } from "./editor/print-html";
import { normalizeCheckCode } from "./issue";
import { issueDocument, issuedPath, type IssueInput } from "./issuing";
import { ISSUE_WORDS, SIGNING_WORDS } from "./words";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const USER = "aaaaaaaa-0000-4000-8000-0000000000a1";
const DOC = "aaaaaaaa-0000-4000-8000-0000000000d1";
const LAYOUT = "aaaaaaaa-0000-4000-8000-0000000000e1";
const CHILD = "aaaaaaaa-0000-4000-8000-0000000000c1";
const ISSUE = "aaaaaaaa-0000-4000-8000-0000000000f1";
const SESSION = "aaaaaaaa-0000-4000-8000-0000000000b1";
const NUMBER = "GVPS/CT/2026-27/0007";
const SIGNING = "aaaaaaaa-0000-4000-8000-0000000000a9";
const CHECKER = "aaaaaaaa-0000-4000-8000-0000000000a2";
const COULDNT = "Couldn't reach Rahat.";
const e = ISSUE_WORDS.errors;

const BODY = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "This is to certify that Aarav Test is a student of this school. No. " },
        { type: "field", attrs: { key: "card.number", label: "Number, given when issued" } },
      ],
    },
  ],
};

function view(over: Record<string, unknown> = {}) {
  return { id: DOC, schoolId: SCHOOL, kind: "document", deletedAt: null, lock: null, body: BODY, layoutId: LAYOUT, studentId: CHILD, ...over };
}

type Answer = { data: unknown; error: unknown };

/** The person's own client: the school's session, the school's document, and the two functions Issue calls as them. */
function fakeDb(o: { school?: Answer; layout?: Answer; start?: Answer; release?: Answer; replaced?: Answer; send?: Answer } = {}) {
  const rpc = vi.fn(async (name: string, args?: unknown) => {
    void args; // read back from rpc.mock.calls
    if (name === "start_issue") return o.start ?? { data: [{ id: ISSUE, number: NUMBER, issued_on: "2026-11-03" }], error: null };
    if (name === "release_issued_document") return o.release ?? { data: null, error: null };
    if (name === "send_for_signing") return o.send ?? { data: SIGNING, error: null };
    if (name === "withdraw_signing") return { data: null, error: null };
    throw new Error(`unexpected rpc ${name}`);
  });
  const from = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () =>
        table === "schools"
          ? (o.school ?? { data: { current_session_id: SESSION }, error: null })
          : table === "issued_documents"
            ? (o.replaced ?? { data: null, error: null })
            : (o.layout ?? { data: { kind: "certificate", status: "active" }, error: null }),
    };
    return q;
  };
  return { db: { from, rpc } as never, rpc };
}

const input = (over: Partial<IssueInput> = {}): IssueInput => ({
  schoolId: SCHOOL,
  userId: USER,
  documentId: DOC,
  kind: "certificate",
  studentId: null,
  title: "Bonafide certificate, Aarav Test",
  showFamily: true,
  ...over,
});

const rpcNames = (rpc: ReturnType<typeof vi.fn>) => rpc.mock.calls.map((c) => c[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockReadDocument.mockResolvedValue(view());
  mockReadLook.mockResolvedValue({ font: "tinos", letterhead: { preset: "centred", name: "Green Valley Public School", lines: [], logo: null, boardLogo: null }, prefix: "GVPS", schoolName: "Green Valley Public School" });
  mockPrintPdf.mockResolvedValue(new TextEncoder().encode("%PDF-1.4 issued"));
  mockUpload.mockResolvedValue({ data: { path: "x" }, error: null });
  mockAdminRpc.mockResolvedValue({ data: null, error: null });
});

describe("issuing a correction (part c)", () => {
  const OLD = "aaaaaaaa-0000-4000-8000-0000000000f0";

  it("names the copy it replaces, and shows the family the correction of a copy they have, even with the box unticked", async () => {
    const { db, rpc } = fakeDb({ replaced: { data: { id: OLD, number: "GVPS/CT/2026-27/0006", family_visible_from: "2026-11-02T05:00:00Z" }, error: null } });
    expect(await issueDocument(db, input({ replaces: OLD, showFamily: false }), COULDNT)).toMatchObject({ ok: true, number: NUMBER, warning: null });
    expect((rpc.mock.calls.find((c) => c[0] === "start_issue")![1] as Record<string, unknown>).p_replaces).toBe(OLD);
    expect(rpc.mock.calls.find((c) => c[0] === "release_issued_document")![1]).toEqual({ p_issue: ISSUE });
  });

  it("leaves the family box to the issuer when the family never had the copy it replaces", async () => {
    const { db, rpc } = fakeDb({ replaced: { data: { id: OLD, number: "GVPS/CT/2026-27/0006", family_visible_from: null }, error: null } });
    expect(await issueDocument(db, input({ replaces: OLD, showFamily: false }), COULDNT)).toMatchObject({ ok: true });
    expect(rpcNames(rpc)).not.toContain("release_issued_document");
  });

  it("says so, spending nothing, when the copy can't be read, and names it when the database refuses to replace it", async () => {
    const gone = fakeDb();
    expect(await issueDocument(gone.db, input({ replaces: OLD }), COULDNT)).toEqual({ ok: false, error: e.gone });
    expect(rpcNames(gone.rpc)).toEqual([]);
    const taken = fakeDb({
      replaced: { data: { id: OLD, number: "GVPS/CT/2026-27/0006", family_visible_from: null }, error: null },
      start: { data: null, error: { code: "23514", hint: "documents_issue", message: "replaced already" } },
    });
    expect(await issueDocument(taken.db, input({ replaces: OLD }), COULDNT)).toEqual({ ok: false, error: e.replaced("GVPS/CT/2026-27/0006") });
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });
});

describe("issuing a Workspace document", () => {
  it("numbers it with the code's hash, prints the page and strip once, keeps and files the PDF, and shows it to the family", async () => {
    const { db, rpc } = fakeDb();
    expect(await issueDocument(db, input(), COULDNT)).toEqual({ ok: true, issueId: ISSUE, number: NUMBER, issuedOn: "2026-11-03", studentId: CHILD, warning: null, signingId: null });

    const start = rpc.mock.calls.find((c) => c[0] === "start_issue")![1] as Record<string, unknown>;
    expect(start).toMatchObject({
      p_school_id: SCHOOL,
      p_kind: "certificate",
      p_title: "Bonafide certificate, Aarav Test",
      // The child the document was made for, and the school's document it came from.
      p_student: CHILD,
      p_layout: LAYOUT,
      p_source_document: DOC,
      p_replaces: null,
    });
    expect(start.p_code_hash).toMatch(/^[0-9a-f]{64}$/);

    const [html, opts] = mockPrintPdf.mock.calls[0]! as [string, { footer: string }];
    expect(mockPrintPdf).toHaveBeenCalledTimes(1);
    expect(html).toContain(`No. ${NUMBER}`);
    expect(html).not.toContain("given when issued");
    // The document placed no letterhead, so Issue put the school's at the top.
    expect(html).toContain("Green Valley Public School");
    expect(html).toContain("@page { margin-bottom: 30mm; }");
    expect(opts.footer).toContain(NUMBER);
    expect(opts.footer).toContain("Issued by Green Valley Public School on 3 November 2026");
    // The code printed on the strip is the one whose hash the database keeps.
    const printed = opts.footer.match(/<b>([0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})<\/b>/)![1]!;
    expect(createHash("sha256").update(normalizeCheckCode(printed)!).digest("hex")).toBe(start.p_code_hash);

    expect(mockUpload).toHaveBeenCalledWith(issuedPath(SCHOOL, ISSUE), expect.any(Uint8Array), { contentType: "application/pdf", upsert: false });
    expect(issuedPath(SCHOOL, ISSUE)).toBe(`${SCHOOL}/issued/${ISSUE}.pdf`);
    const [recordName, record] = mockAdminRpc.mock.calls[0]! as [string, Record<string, unknown>];
    expect(recordName).toBe("record_server_file");
    expect(record).toMatchObject({
      p_school_id: SCHOOL,
      p_storage_path: `${SCHOOL}/issued/${ISSUE}.pdf`,
      p_content_type: "application/pdf",
      p_original_name: "GVPS-CT-2026-27-0007 Bonafide certificate, Aarav Test.pdf",
      p_uploaded_by: USER,
      p_sha256: createHash("sha256").update(new TextEncoder().encode("%PDF-1.4 issued")).digest("hex"),
    });
    expect(mockAdminRpc.mock.calls[1]).toEqual(["finish_issue", { p_issue: ISSUE, p_file: record.p_file_id }]);
    expect(rpc).toHaveBeenCalledWith("release_issued_document", { p_issue: ISSUE });
  });

  it("refuses before spending a number: a kind or title it cannot take, a document gone or held, no session, no prefix, an empty page, the wrong child", async () => {
    const cases: [string, Partial<IssueInput>, Record<string, unknown> | null, Record<string, unknown>, string][] = [
      ["kind", { kind: "report_card" }, null, {}, e.kind],
      ["title", { title: "   " }, null, {}, e.title],
      ["gone", {}, { gone: true }, {}, e.gone],
      ["upload", {}, { kind: "upload" }, {}, e.gone],
      ["deleted", {}, { deletedAt: "2026-11-02T10:00:00Z" }, {}, e.gone],
      ["held", {}, { lock: { byMe: false, name: "Ritu Sharma" } }, {}, e.editing("Ritu Sharma")],
      ["empty", {}, { body: { type: "doc", content: [] } }, {}, e.empty],
      ["no child", {}, { studentId: null }, {}, e.child],
      ["circular about a child", { kind: "circular" }, {}, {}, e.kind],
    ];
    for (const [name, over, viewOver, , said] of cases) {
      mockReadDocument.mockResolvedValue(viewOver && "gone" in viewOver ? null : view(viewOver ?? {}));
      const { db, rpc } = fakeDb();
      expect(await issueDocument(db, input(over), COULDNT), name).toEqual({ ok: false, error: said });
      expect(rpcNames(rpc), name).not.toContain("start_issue");
    }
    mockReadDocument.mockResolvedValue(view());

    let { db, rpc } = fakeDb({ school: { data: { current_session_id: null }, error: null } });
    expect(await issueDocument(db, input(), COULDNT)).toEqual({ ok: false, error: e.noSession });
    mockReadLook.mockResolvedValueOnce({ font: "tinos", letterhead: null, prefix: null, schoolName: "Green Valley Public School" });
    ({ db, rpc } = fakeDb());
    expect(await issueDocument(db, input(), COULDNT)).toEqual({ ok: false, error: e.noPrefix });
    expect(rpcNames(rpc)).not.toContain("start_issue");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("takes the child the issuer chose when the document names none, and leaves out a school's document no longer in use or of another kind", async () => {
    mockReadDocument.mockResolvedValue(view({ studentId: null }));
    let { db, rpc } = fakeDb({ layout: { data: { kind: "certificate", status: "retired" }, error: null } });
    expect(await issueDocument(db, input({ studentId: CHILD }), COULDNT)).toMatchObject({ ok: true });
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_student: CHILD, p_layout: null });

    ({ db, rpc } = fakeDb({ layout: { data: { kind: "letter", status: "active" }, error: null } }));
    expect(await issueDocument(db, input({ studentId: CHILD }), COULDNT)).toMatchObject({ ok: true });
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_layout: null });
  });

  it("says the database's refusals in words, and \"couldn't reach\" for anything else", async () => {
    for (const [error, said] of [
      [{ code: "42501", hint: "documents_not_issuer", message: "no" }, e.notIssuer],
      [{ code: "42501", hint: "documents_waiting_kind", message: "no" }, e.waitingKind],
      [{ code: "P0001", hint: "documents_no_prefix", message: "no" }, e.noPrefix],
      // A second relieving letter about the same person, no correction of the one that stands (audit F-062).
      [{ code: "23514", hint: "documents_letter_standing", message: "no" }, e.letterStanding],
      [{ code: "XX000", message: "down" }, COULDNT],
    ] as const) {
      const { db } = fakeDb({ start: { data: null, error } });
      expect(await issueDocument(db, input(), COULDNT)).toEqual({ ok: false, error: said });
    }
    expect(mockPrintPdf).not.toHaveBeenCalled();
    mockReadDocument.mockRejectedValueOnce(new Error("down"));
    expect(await issueDocument(fakeDb().db, input(), COULDNT)).toEqual({ ok: false, error: COULDNT });
  });

  it("prints once more when the first try fails, and when both fail says the number was spent and nothing was issued", async () => {
    mockPrintPdf.mockRejectedValueOnce(new Error("cold Chromium"));
    expect(await issueDocument(fakeDb().db, input(), COULDNT)).toMatchObject({ ok: true });
    expect(mockPrintPdf).toHaveBeenCalledTimes(2);

    vi.clearAllMocks();
    mockPrintPdf.mockRejectedValue(new Error("no Chromium"));
    expect(await issueDocument(fakeDb().db, input(), COULDNT)).toEqual({ ok: false, error: e.notPrinted(NUMBER) });
    expect(mockPrintPdf).toHaveBeenCalledTimes(2);
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("files nothing when keeping the PDF fails, so the issue never checks as valid", async () => {
    mockUpload.mockResolvedValueOnce({ data: null, error: { message: "bucket down" } });
    expect(await issueDocument(fakeDb().db, input(), COULDNT)).toEqual({ ok: false, error: e.notPrinted(NUMBER) });
    expect(mockAdminRpc).not.toHaveBeenCalled();

    mockAdminRpc.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: null, error: { message: "frozen" } });
    const { db, rpc } = fakeDb();
    expect(await issueDocument(db, input(), COULDNT)).toEqual({ ok: false, error: e.notPrinted(NUMBER) });
    expect(rpcNames(rpc)).not.toContain("release_issued_document");
  });

  it("says only one relieving letter can stand when a colleague's about the same person was printed while this one was printing, and releases nothing (audit F-062)", async () => {
    mockAdminRpc
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "23514", hint: "documents_letter_standing", message: "no" } });
    const { db, rpc } = fakeDb();
    expect(await issueDocument(db, input(), COULDNT)).toEqual({ ok: false, error: e.letterStanding });
    expect(rpcNames(rpc)).not.toContain("release_issued_document");
  });

  it("shows it to the family only when the box was left ticked and it names a child, and warns when showing fails", async () => {
    let { db, rpc } = fakeDb();
    expect(await issueDocument(db, input({ showFamily: false }), COULDNT)).toMatchObject({ ok: true, warning: null });
    expect(rpcNames(rpc)).not.toContain("release_issued_document");

    mockReadDocument.mockResolvedValueOnce(view({ studentId: null, layoutId: null }));
    ({ db, rpc } = fakeDb());
    expect(await issueDocument(db, input({ kind: "letter" }), COULDNT)).toMatchObject({ ok: true, warning: null });
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_kind: "letter", p_student: null, p_layout: null });
    expect(rpcNames(rpc)).not.toContain("release_issued_document");

    ({ db } = fakeDb({ release: { data: null, error: { message: "down" } } }));
    expect(await issueDocument(db, input(), COULDNT)).toMatchObject({ ok: true, number: NUMBER, warning: e.notShown(NUMBER) });
  });
});

describe("sending a Workspace document for signing (the signing tail's S2)", () => {
  const signing = { signers: [{ userId: CHECKER, role: "Checked by" }, { userId: USER, role: "Principal" }], completes: "issuer_signs" as const };

  it("numbers it as Issue does, sends it with its signers in order, prints it once and files those bytes for signing, unprinted and not shown yet", async () => {
    const { db, rpc } = fakeDb();
    expect(await issueDocument(db, input({ signing }), COULDNT)).toEqual({
      ok: true,
      issueId: ISSUE,
      number: NUMBER,
      issuedOn: "2026-11-03",
      studentId: CHILD,
      warning: null,
      signingId: SIGNING,
    });
    expect(rpcNames(rpc)).toEqual(["start_issue", "send_for_signing"]);
    expect(rpc.mock.calls[1]![1]).toEqual({
      p_issue: ISSUE,
      p_signers: [
        { user_id: CHECKER, role: "Checked by" },
        { user_id: USER, role: "Principal" },
      ],
      p_completes: "issuer_signs",
      // The family sees it when it completes, as the issuer asked.
      p_show_family: true,
    });
    // Printed once, with the header, number, date and strip, as Issue prints,
    // the strip saying it was sent for signing, not issued (#771).
    expect(mockPrintPdf).toHaveBeenCalledTimes(1);
    const footer = (mockPrintPdf.mock.calls[0]![1] as { footer: string }).footer;
    expect(footer).toContain(NUMBER);
    expect(footer).toContain("Sent for signing by Green Valley Public School on 3 November 2026. Valid only once everyone has signed");
    expect(footer).not.toContain("Issued by");
    // Kept in the signing folder, never the issued one, and filed as what every signer signs.
    const path = mockUpload.mock.calls[0]![0] as string;
    expect(path).toMatch(new RegExp(`^${SCHOOL}/signing/${SIGNING}/[0-9a-f-]{36}\\.pdf$`));
    const [recordName, record] = mockAdminRpc.mock.calls[0]! as [string, Record<string, unknown>];
    expect(recordName).toBe("record_server_file");
    expect(record).toMatchObject({ p_storage_path: path, p_uploaded_by: USER });
    expect(mockAdminRpc.mock.calls[1]).toEqual(["signing_printed", { p_signing: SIGNING, p_file: record.p_file_id, p_boxes: [] }]);
    // Never finished or shown now: that is the signing's end.
    expect(mockAdminRpc.mock.calls.map((c) => c[0])).not.toContain("finish_issue");
    expect(rpcNames(rpc)).not.toContain("release_issued_document");
  });

  it("files each signer's stamp place from the document's signature places, in order, with the places' links taken out", async () => {
    mockReadDocument.mockResolvedValue(
      view({
        body: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Checked and approved." }] },
            { type: "signaturePlace" },
            { type: "signaturePlace", attrs: { textAlign: "right" } },
          ],
        },
      }),
    );
    // A print with each place's link where Chromium writes it, and one other link that stays.
    const pdf = await PDFDocument.create();
    pdf.addPage([595.28, 841.89]);
    for (const [uri, rect] of [
      [`${SIGNATURE_PLACE_LINK}1`, [56.7, 400, 306.7, 454]],
      [`${SIGNATURE_PLACE_LINK}2`, [288, 300, 538, 354]],
    ] as const) {
      const annot = pdf.context.register(pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [...rect], A: { Type: "Action", S: "URI", URI: PDFString.of(uri) } }));
      pdf.getPage(0).node.addAnnot(annot);
    }
    mockPrintPdf.mockResolvedValue(await pdf.save());
    const { db } = fakeDb();
    expect(await issueDocument(db, input({ signing }), COULDNT)).toMatchObject({ ok: true, signingId: SIGNING });
    // Printed for signing: each place is its numbered link.
    const html = mockPrintPdf.mock.calls[0]![0] as string;
    expect(html).toContain(`href="${SIGNATURE_PLACE_LINK}1"`);
    expect(html).toContain(`href="${SIGNATURE_PLACE_LINK}2"`);
    const [, record] = mockAdminRpc.mock.calls[0]! as [string, Record<string, unknown>];
    expect(mockAdminRpc.mock.calls[1]).toEqual([
      "signing_printed",
      {
        p_signing: SIGNING,
        p_file: record.p_file_id,
        p_boxes: [
          { position: 1, page: 1, x: 56.7, y: 400, w: 250, h: 54 },
          { position: 2, page: 1, x: 288, y: 300, w: 250, h: 54 },
        ],
      },
    ]);
    // What is kept, and fingerprinted, carries no link.
    const kept = mockUpload.mock.calls[0]![1] as Uint8Array;
    expect((await PDFDocument.load(kept)).getPage(0).node.Annots()).toSatisfy((a) => !(a instanceof PDFArray) || a.size() === 0);
    expect(record.p_sha256).toBe(createHash("sha256").update(kept).digest("hex"));
  });

  it("leaves a signer with no place of their own to the signatures page", async () => {
    mockReadDocument.mockResolvedValue(view({ body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Approved." }] }, { type: "signaturePlace" }] } }));
    const pdf = await PDFDocument.create();
    pdf.addPage([595.28, 841.89]);
    const annot = pdf.context.register(
      pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [56.7, 400, 306.7, 454], A: { Type: "Action", S: "URI", URI: PDFString.of(`${SIGNATURE_PLACE_LINK}1`) } }),
    );
    pdf.getPage(0).node.addAnnot(annot);
    mockPrintPdf.mockResolvedValue(await pdf.save());
    const { db } = fakeDb();
    await issueDocument(db, input({ signing }), COULDNT);
    const boxes = (mockAdminRpc.mock.calls[1]![1] as { p_boxes: { position: number }[] }).p_boxes;
    expect(boxes.map((b) => b.position)).toEqual([1]);
  });

  it("asks nothing of the family for a document about no child", async () => {
    mockReadDocument.mockResolvedValue(view({ studentId: null, layoutId: null }));
    const { db, rpc } = fakeDb();
    await issueDocument(db, input({ kind: "letter", signing }), COULDNT);
    expect((rpc.mock.calls[1]![1] as Record<string, unknown>).p_show_family).toBe(false);
  });

  it("says the database's refusals of the signers in words, printing nothing", async () => {
    for (const [hint, said] of [
      ["signing_signers", SIGNING_WORDS.errors.signers],
      ["signing_not_issuer", SIGNING_WORDS.errors.notIssuer],
      ["signing_issue", SIGNING_WORDS.errors.issue],
      ["something_else", COULDNT],
    ]) {
      const { db } = fakeDb({ send: { data: null, error: { hint, code: "23514" } } });
      expect(await issueDocument(db, input({ signing }), COULDNT)).toEqual({ ok: false, error: said });
    }
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("withdraws the signing when printing or filing fails, so it waits for nobody", async () => {
    mockPrintPdf.mockRejectedValue(new Error("cold"));
    let fake = fakeDb();
    expect(await issueDocument(fake.db, input({ signing }), COULDNT)).toEqual({ ok: false, error: SIGNING_WORDS.errors.notPrinted(NUMBER) });
    expect(fake.rpc).toHaveBeenCalledWith("withdraw_signing", { p_signing: SIGNING });

    mockPrintPdf.mockResolvedValue(new TextEncoder().encode("%PDF-1.4 issued"));
    mockAdminRpc.mockImplementation(async (name: string) => (name === "signing_printed" ? { data: null, error: { message: "down" } } : { data: null, error: null }));
    fake = fakeDb();
    expect(await issueDocument(fake.db, input({ signing }), COULDNT)).toEqual({ ok: false, error: SIGNING_WORDS.errors.notPrinted(NUMBER) });
    expect(fake.rpc).toHaveBeenCalledWith("withdraw_signing", { p_signing: SIGNING });
  });
});
