import { createHash } from "node:crypto";
import { hasPlace, placedPhoto } from "@/lib/test-utils/placed-photo";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * "Show Rahat your card" (pull request 8): its actions with Supabase, the
 * model call and the admin gate mocked (the gate's rules are
 * lib/school/admin-action.test.ts's, the reading's example-reader.test.ts's
 * and the layout's example-layout.test.ts's). Here: the upload link made only
 * for the admin and a card Rahat takes, in the school's examples folder; the
 * card fetched, checked for its kind and recorded by the service role with
 * its fingerprint; a Word file read as its words; the reading saved as a new
 * draft naming the example, the version in use and what could not be placed;
 * the ledger with the tokens used; and each refusal in words. Then "Read it
 * from your paper": a picture only, read for the letterhead, its logos cut
 * out and stored like an upload, the six readings shared with the cards, and
 * nothing kept until Save. Then "Show Rahat your document": any other
 * document the school uses, read as the kind the admin said into a draft
 * under the name the admin gave. Then the admin's review (pull request 9): the
 * school's card shown beside its draft, a PDF or a photo by a short link and
 * a Word file as its words, read through the admin's own sign-in. Who may save a
 * layout (the admin alone) is the database's own rule, proven in the RLS
 * suite.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, admin, mockSigned, mockDownload, mockUpload, mockKeep, mockLink, mockRead, mockReadDocument, mockReadWord, mockReadLetterhead } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  admin: { current: null as unknown },
  mockSigned: vi.fn(),
  mockDownload: vi.fn(),
  mockUpload: vi.fn(),
  mockKeep: vi.fn(),
  mockLink: vi.fn(),
  mockRead: vi.fn(),
  mockReadDocument: vi.fn(),
  mockReadWord: vi.fn(),
  mockReadLetterhead: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.current }));
vi.mock("@/lib/documents/example-reader", () => ({ readExampleCard: mockRead, readExampleDocument: mockReadDocument, PHOTO_LONG_EDGE: 2576 }));
// The letterhead's model call is mocked; its picture, its words and the logo's cut are the real ones.
vi.mock("@/lib/documents/letterhead-reader", async (actual) => ({ ...(await actual<typeof import("@/lib/documents/letterhead-reader")>()), readLetterhead: mockReadLetterhead }));
vi.mock("@/lib/documents/reading/word", () => ({ readWord: mockReadWord }));

import sharp from "sharp";
import { exampleUploadLink, readSchoolCard, readSchoolDocument, readSchoolLetterhead, exampleView } from "./setup-examples";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const STAFF = "staff-admin";
const FILE = "33333333-0000-4000-8000-000000000001";
const ACTIVE = "22222222-0000-4000-8000-000000000001";
const NEW = "22222222-0000-4000-8000-000000000009";
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";
const PDF_BYTES = Buffer.from("%PDF-1.7 the school's card");

const run = (text: string, record = "none") => ({ text, record, bold: false });
const READING = {
  is_card: true,
  blocks: [
    { kind: "letterhead", align: "left", runs: [], rows: [], column_widths: [] },
    { kind: "paragraph", align: "left", runs: [run("Name: "), run("", "child.name"), run(" House: ")], rows: [], column_widths: [] },
  ],
  unplaced: [{ label: "House", block: 1, reason: "no_record", maybe: "none", note: "Beside the name." }],
};
const READ_OK = { ok: true, reading: READING, model: "claude-opus-5-5", usage: { inputTokens: 4100, outputTokens: 2300 } };

// Each setup is another admin, so the readings one test makes don't count against the next (the limit is per admin).
let admins = 0;
function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  admins += 1;
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: `${STAFF}-${admins}` } });
  return supabase;
}

function adminWith(responses: MockResponses = {}) {
  const db = createMockSupabase({ responses });
  // What the shared step keeps at its own address after it came up is `mockKeep`'s; `mockUpload` sees what Rahat itself files.
  const cameUp = new Set<string>();
  admin.current = {
    from: db.from,
    rpc: db.rpc,
    storage: {
      from: (bucket: string) => ({
        createSignedUploadUrl: (path: string) => mockSigned(bucket, path),
        download: (path: string) => {
          if (path.startsWith("arriving/")) cameUp.add(path.slice("arriving/".length));
          return mockDownload(bucket, path);
        },
        upload: (path: string, bytes: Buffer, options: unknown) => (cameUp.has(path) ? mockKeep : mockUpload)(bucket, path, bytes, options),
        remove: async () => ({ data: [], error: null }),
        createSignedUrl: (path: string, seconds: number) => mockLink(bucket, path, seconds),
      }),
    },
  };
  return db;
}

const LAYOUTS = { "document_layouts.select": { data: [{ id: ACTIVE, name: "Middle stage", status: "active", source: "cbse_hpc", made_at: "2026-11-02T06:00:00Z", activated_at: "2026-11-02T06:05:00Z", retired_at: null }] } };
const rpc = (s: { calls: { table: string; args: unknown[] }[] }, name: string) => s.calls.filter((c) => c.table === `rpc.${name}`).map((c) => c.args[0] as Record<string, unknown>);
const card = (over: Record<string, unknown> = {}) => ({ stage: "middle", fileId: FILE, type: "application/pdf", name: "Our card.pdf", ...over });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSigned.mockImplementation(async (_b: string, path: string) => ({ data: { token: `t:${path}`, path }, error: null }));
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array(PDF_BYTES)]), error: null });
  mockRead.mockResolvedValue(READ_OK);
  mockReadDocument.mockResolvedValue({ ...READ_OK, reading: { ...READING, is_card: undefined, is_document: true } });
  mockUpload.mockResolvedValue({ data: {}, error: null });
  mockKeep.mockResolvedValue({ data: {}, error: null });
});

describe("exampleUploadLink", () => {
  it("makes a one-time link into the school's examples folder, for the admin alone", async () => {
    setup();
    adminWith();
    const link = await exampleUploadLink("sunrise", { type: "application/pdf", size: 120_000 });
    expect(link).toMatchObject({ ok: true });
    if (!link.ok) return;
    expect(link.path).toBe(`arriving/${SCHOOL}/examples/${link.fileId}.pdf`);
    expect(link.token).toBe(`t:${link.path}`);
    expect(mockSigned).toHaveBeenCalledWith("workspace-files", link.path);

    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await exampleUploadLink("sunrise", { type: "application/pdf", size: 120_000 })).toEqual({ ok: false, error: "Only your school's admin can change this." });
  });

  it("refuses a file Rahat does not take, before asking for a link", async () => {
    setup();
    adminWith();
    expect(await exampleUploadLink("sunrise", { type: "text/plain", size: 10 })).toEqual({ ok: false, error: "Choose a PDF, a photo (JPEG, PNG or WebP) or a Word file (.docx)." });
    expect(await exampleUploadLink("sunrise", { type: "image/png", size: 11 * 1024 * 1024 })).toEqual({ ok: false, error: "The card can be up to 10 MB." });
    expect(mockSigned).not.toHaveBeenCalled();
  });

  it("says the upload could not start when storage gives no link", async () => {
    setup();
    adminWith();
    mockSigned.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await exampleUploadLink("sunrise", { type: WORD, size: 5000 })).toEqual({ ok: false, error: "Rahat couldn't start the upload. Try again." });
  });
});

describe("readSchoolCard", () => {
  it("records the card, reads it once, and saves the reading as a new draft naming the card, the card in use and what is left to place", async () => {
    const s = setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    const a = adminWith();
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: true, layoutId: NEW, placed: 1, unplaced: 1 });

    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `arriving/${SCHOOL}/examples/${FILE}.pdf`);
    expect(rpc(a, "record_server_file")).toEqual([
      {
        p_school_id: SCHOOL,
        p_file_id: FILE,
        p_storage_path: `${SCHOOL}/examples/${FILE}.pdf`,
        p_content_type: "application/pdf",
        p_size_bytes: PDF_BYTES.byteLength,
        p_sha256: createHash("sha256").update(PDF_BYTES).digest("hex"),
        p_original_name: "Our card.pdf",
        p_uploaded_by: "admin-user",
      },
    ]);
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockRead.mock.calls[0]![0]).toEqual({ kind: "pdf", data: PDF_BYTES });

    const [saved] = rpc(s, "save_layout_draft");
    expect(saved).toMatchObject({
      p_school_id: SCHOOL,
      p_kind: "report_card",
      p_name: "Middle stage",
      p_source: "example",
      p_example_file_id: FILE,
      p_replaces: ACTIVE,
      p_unplaced: [{ id: "u1", label: "House", reason: "no_record", maybe: null, note: "Beside the name.", blockId: "card-2" }],
    });
    expect(JSON.stringify(saved!.p_body)).toContain('"key":"child.name"');
    expect((saved!.p_body as { content: { type: string }[] }).content[0]!.type).toBe("letterhead");

    expect(mockRecordEvent).toHaveBeenCalledWith(
      s,
      expect.objectContaining({
        entityType: "document_layout",
        entityId: NEW,
        action: "document_layout.drafted",
        payload: { stage: "middle", from: "example", file: FILE, placed: 1, unplaced: 1, model: "claude-opus-5-5", input_tokens: 4100, output_tokens: 2300 },
      }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/admin", "layout");
  });

  it("keeps a photo of the school's card without the place it was taken, and reads that one (#1916)", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    const photo = await placedPhoto();
    mockDownload.mockResolvedValueOnce({ data: new Blob([photo]), error: null });
    expect(await readSchoolCard("sunrise", card({ type: "image/jpeg", name: "photo.jpg", fileId: "33333333-0000-4000-8000-000000000004" }))).toMatchObject({ ok: true });
    const kept = mockKeep.mock.calls[0]![2] as Uint8Array;
    expect(await hasPlace(kept)).toBe(false);
    expect((mockRead.mock.calls[0]![0] as { data: Buffer }).data).toEqual(Buffer.from(kept));
  });

  it("reads a photo as a picture, and a Word file as its words without its pictures", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9]);
    mockDownload.mockResolvedValueOnce({ data: new Blob([new Uint8Array(jpeg)]), error: null });
    expect(await readSchoolCard("sunrise", card({ type: "image/jpeg", name: "photo.jpg", fileId: "33333333-0000-4000-8000-000000000002" }))).toMatchObject({ ok: true });
    expect(mockRead.mock.calls[0]![0]).toEqual({ kind: "image", data: jpeg });

    const docx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 9, 9]);
    mockDownload.mockResolvedValueOnce({ data: new Blob([new Uint8Array(docx)]), error: null });
    mockReadWord.mockResolvedValueOnce({
      ok: true,
      picturesLeftOut: 0,
      body: {
        type: "doc",
        content: [
          { type: "image", attrs: { src: "data:image/png;base64,AAAA", alt: "", width: null } },
          { type: "paragraph", content: [{ type: "text", text: "Progress Report" }] },
        ],
      },
    });
    expect(await readSchoolCard("sunrise", card({ type: WORD, name: "card.docx", fileId: "33333333-0000-4000-8000-000000000003" }))).toMatchObject({ ok: true });
    const word = mockRead.mock.calls[1]![0] as { kind: string; html: string };
    expect(word.kind).toBe("html");
    expect(word.html).toContain("Progress Report");
    expect(word.html).toContain("[picture]");
    expect(word.html).not.toContain("base64");
  });

  it("goes on with a card already recorded by an earlier try", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith({ "rpc.record_server_file": { error: { code: "23505", message: "duplicate key" } } });
    expect(await readSchoolCard("sunrise", card())).toMatchObject({ ok: true, layoutId: NEW });
  });

  it("refuses a card that did not arrive, is too large, or is not the kind it claims, reading nothing", async () => {
    setup();
    const a = adminWith();
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "Object not found" } }).mockResolvedValueOnce({ data: null, error: { message: "Object not found" } });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "The upload didn't arrive. Choose the card and try again." });
    mockDownload.mockResolvedValueOnce({ data: new Blob([new Uint8Array(Buffer.from("<html>not a pdf"))]), error: null });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "That file isn't the kind its name says. Save it again and upload it once more." });
    mockDownload.mockResolvedValueOnce({ data: new Blob([new Uint8Array(0)]), error: null });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "The card can be up to 10 MB." });
    expect(rpc(a, "record_server_file")).toEqual([]);
    expect(mockRead).not.toHaveBeenCalled();
  });

  it("refuses a stage, a file or a kind it does not know, before anything is fetched", async () => {
    setup();
    adminWith();
    expect(await readSchoolCard("sunrise", card({ stage: "tertiary" }))).toMatchObject({ ok: false });
    expect(await readSchoolCard("sunrise", card({ fileId: "../../other-school/x" }))).toMatchObject({ ok: false });
    expect(await readSchoolCard("sunrise", card({ type: "text/html" }))).toMatchObject({ ok: false });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is the admin's alone", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    adminWith();
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("says in words when Rahat cannot read here, cannot read this card, or it is not a card, saving no draft", async () => {
    const s = setup(LAYOUTS);
    adminWith();
    mockRead.mockResolvedValueOnce({ ok: false, reason: "no_key" });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "Rahat can't read cards here yet." });
    mockRead.mockResolvedValueOnce({ ok: false, reason: "failed" });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "Rahat couldn't read your card this time. Try again, or try a PDF or a clearer photo." });
    mockRead.mockResolvedValueOnce({ ...READ_OK, reading: { is_card: false, blocks: [], unplaced: [] } });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "That doesn't look like a report card. Upload your school's card, blank or filled in." });
    mockReadWord.mockResolvedValueOnce({ ok: false, problem: "unreadable" });
    mockDownload.mockResolvedValueOnce({ data: new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])]), error: null });
    expect(await readSchoolCard("sunrise", card({ type: WORD }))).toEqual({ ok: false, error: "Rahat couldn't open that file. Try a PDF of the card." });
    expect(rpc(s, "save_layout_draft")).toEqual([]);
  });

  it("reads at most six cards in ten minutes for one admin, not counting readings that failed", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    mockRead.mockResolvedValueOnce({ ok: false, reason: "failed" });
    expect(await readSchoolCard("sunrise", card())).toMatchObject({ ok: false });
    for (let i = 0; i < 6; i += 1) expect(await readSchoolCard("sunrise", card())).toMatchObject({ ok: true });
    expect(await readSchoolCard("sunrise", card())).toEqual({
      ok: false,
      error: "Rahat has read several cards for you in the last few minutes. Wait ten minutes and try again.",
    });
    expect(mockRead).toHaveBeenCalledTimes(7);
  });

  it("says try again when the draft can't be saved, and puts the database's refusal of anyone but the admin into words", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { error: { code: "08006", message: "down" } } });
    adminWith();
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: TRY_AGAIN });
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await readSchoolCard("sunrise", card())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("readSchoolDocument", () => {
  const doc = (over: Record<string, unknown> = {}) => ({ kind: "certificate", name: "  Bonafide\n certificate ", fileId: FILE, type: "application/pdf", fileName: "bonafide.pdf", ...over });
  const IN_USE = { "document_layouts.select": { data: { id: ACTIVE } } };

  it("records the document, reads it once as the kind the admin said, and saves a draft under its name changing the one in use", async () => {
    const s = setup({ ...IN_USE, "rpc.save_layout_draft": { data: NEW } });
    const a = adminWith();
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: true, layoutId: NEW, placed: 1, unplaced: 1 });
    expect(rpc(a, "record_server_file")[0]).toMatchObject({ p_file_id: FILE, p_original_name: "bonafide.pdf" });
    expect(mockRead).not.toHaveBeenCalled();
    expect(mockReadDocument).toHaveBeenCalledTimes(1);
    expect(mockReadDocument.mock.calls[0]).toEqual([{ kind: "pdf", data: PDF_BYTES }, "certificate"]);
    const asked = s.calls.filter((c) => c.table === "document_layouts" && c.method === "eq").map((c) => c.args);
    expect(asked).toEqual(expect.arrayContaining([["kind", "certificate"], ["name", "Bonafide certificate"], ["status", "active"], ["school_id", SCHOOL]]));
    const [saved] = rpc(s, "save_layout_draft");
    expect(saved).toMatchObject({
      p_school_id: SCHOOL,
      p_kind: "certificate",
      p_name: "Bonafide certificate",
      p_source: "example",
      p_example_file_id: FILE,
      p_replaces: ACTIVE,
    });
    expect(JSON.stringify(saved!.p_body)).toContain('"key":"child.name"');
    expect(mockRecordEvent).toHaveBeenCalledWith(
      s,
      expect.objectContaining({
        action: "document_layout.drafted",
        payload: { kind: "certificate", name: "Bonafide certificate", from: "example", file: FILE, placed: 1, unplaced: 1, model: "claude-opus-5-5", input_tokens: 4100, output_tokens: 2300 },
      }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/admin", "layout");
  });

  it("makes a document new to the school a draft that changes nothing", async () => {
    const s = setup({ "document_layouts.select": { data: null }, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    expect(await readSchoolDocument("sunrise", doc({ kind: "form", name: "Field trip consent" }))).toMatchObject({ ok: true });
    expect(rpc(s, "save_layout_draft")[0]).toMatchObject({ p_kind: "form", p_name: "Field trip consent", p_replaces: undefined });
  });

  it("refuses a kind, a name, a file or a file type it does not take, before anything is fetched", async () => {
    setup();
    adminWith();
    expect(await readSchoolDocument("sunrise", doc({ kind: "report_card" }))).toEqual({ ok: false, error: "Choose what the document is." });
    expect(await readSchoolDocument("sunrise", doc({ name: "   " }))).toEqual({ ok: false, error: "Give the document a name, up to 100 characters." });
    expect(await readSchoolDocument("sunrise", doc({ name: "a".repeat(101) }))).toMatchObject({ ok: false });
    expect(await readSchoolDocument("sunrise", doc({ fileId: "../x" }))).toMatchObject({ ok: false });
    expect(await readSchoolDocument("sunrise", doc({ type: "text/html" }))).toMatchObject({ ok: false });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is the admin's alone", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    adminWith();
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("says in words when Rahat cannot read here, cannot read this one, or it is not a school document, saving no draft", async () => {
    const s = setup(IN_USE);
    adminWith();
    mockReadDocument.mockResolvedValueOnce({ ok: false, reason: "no_key" });
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: false, error: "Rahat can't read documents here yet." });
    mockReadDocument.mockResolvedValueOnce({ ok: false, reason: "refused" });
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: false, error: "Rahat couldn't read your document this time. Try again, or try a PDF or a clearer photo." });
    mockReadDocument.mockResolvedValueOnce({ ...READ_OK, reading: { is_document: false, blocks: [], unplaced: [] } });
    expect(await readSchoolDocument("sunrise", doc())).toEqual({
      ok: false,
      error: "That doesn't look like a school document. Upload a certificate, a letter, a circular or a form your school uses.",
    });
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "Object not found" } }).mockResolvedValueOnce({ data: null, error: { message: "Object not found" } });
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: false, error: "The upload didn't arrive. Choose the document and try again." });
    expect(rpc(s, "save_layout_draft")).toEqual([]);
  });

  it("shares the six readings in ten minutes with the cards", async () => {
    setup({ ...IN_USE, ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    for (let i = 0; i < 3; i += 1) expect(await readSchoolCard("sunrise", card())).toMatchObject({ ok: true });
    for (let i = 0; i < 3; i += 1) expect(await readSchoolDocument("sunrise", doc())).toMatchObject({ ok: true });
    expect(await readSchoolDocument("sunrise", doc())).toEqual({
      ok: false,
      error: "Rahat has read several documents for you in the last few minutes. Wait ten minutes and try again.",
    });
  });

  it("says try again when the document in use can't be read or the draft can't be saved", async () => {
    setup({ "document_layouts.select": { error: { code: "08006", message: "down" } } });
    adminWith();
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: false, error: TRY_AGAIN });
    setup({ ...IN_USE, "rpc.save_layout_draft": { error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await readSchoolDocument("sunrise", doc())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("readSchoolLetterhead", () => {
  // A page of the school's paper: two blue discs as logos, 160 pixels across,
  // on the left at 80 to 240 and on the right at 1160 to 1320, 60 to 220 down.
  async function paper() {
    const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="80" fill="#2a4d8f"/></svg>`);
    return sharp({ create: { width: 1400, height: 1980, channels: 3, background: "#ffffff" } })
      .composite([
        { input: disc, left: 80, top: 60 },
        { input: disc, left: 1160, top: 60 },
      ])
      .jpeg({ quality: 92 })
      .toBuffer();
  }
  const NO_LOGO = { found: false, left: 0, top: 0, right: 0, bottom: 0 };
  const LEFT = { found: true, left: 70, top: 50, right: 250, bottom: 230 };
  const RIGHT = { found: true, left: 1150, top: 50, right: 1330, bottom: 230 };
  const reading = (over: Record<string, unknown> = {}) => ({
    has_letterhead: true,
    name: "Sunrise Convent School",
    lines: ["Civil Lines, Jaipur", "CBSE Affiliation No. 1739999"],
    layout: "logo_left",
    school_logo: LEFT,
    board_logo: NO_LOGO,
    font: "caladea",
    ...over,
  });
  const readOk = (over: Record<string, unknown> = {}) => ({ ok: true, reading: reading(over), model: "claude-sonnet-5-5", usage: { inputTokens: 3000, outputTokens: 400 } });
  const page = (over: Record<string, unknown> = {}) => ({ fileId: FILE, type: "image/jpeg", name: "Our letter.jpg", ...over });

  beforeEach(async () => {
    const bytes = await paper();
    mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array(bytes)]), error: null });
    mockReadLetterhead.mockResolvedValue(readOk());
  });

  it("records the page, reads it once, and answers the letterhead with the logo cut out and kept like an upload", async () => {
    const s = setup();
    const a = adminWith();
    const found = await readSchoolLetterhead("sunrise", page());
    expect(found).toMatchObject({
      ok: true,
      preset: "logo_left",
      name: "Sunrise Convent School",
      lines: ["Civil Lines, Jaipur", "CBSE Affiliation No. 1739999"],
      font: "caladea",
      boardLogo: null,
    });
    if (!found.ok) return;

    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `arriving/${SCHOOL}/examples/${FILE}.jpg`);
    const [picture] = mockReadLetterhead.mock.calls[0]!;
    expect(picture).toMatchObject({ width: 1400, height: 1980 });

    // The logo: the left disc alone, stored in the logos folder and recorded by the service role.
    expect(found.logo).not.toBeNull();
    expect(found.logo!.src).toMatch(/^data:image\/(png|jpeg);base64,/);
    const [bucket, path, bytes, options] = mockUpload.mock.calls[0]!;
    expect(bucket).toBe("workspace-files");
    expect(path).toMatch(new RegExp(`^${SCHOOL}/logos/${found.logo!.fileId}\\.(png|jpg)$`));
    expect(options).toMatchObject({ upsert: false });
    const meta = await sharp(bytes as Buffer).metadata();
    expect(meta.width).toBeGreaterThanOrEqual(150);
    expect(meta.width).toBeLessThanOrEqual(170);
    const records = rpc(a, "record_server_file");
    expect(records.map((r) => r.p_storage_path)).toEqual([`${SCHOOL}/examples/${FILE}.jpg`, path]);
    expect(records[1]).toMatchObject({ p_school_id: SCHOOL, p_file_id: found.logo!.fileId, p_uploaded_by: "admin-user", p_original_name: "logo from Our letter.jpg" });

    expect(mockRecordEvent).toHaveBeenCalledWith(
      s,
      expect.objectContaining({
        entityType: "document_settings",
        entityId: SCHOOL,
        action: "document_settings.read",
        payload: { file: FILE, preset: "logo_left", font: "caladea", lines: 2, logo: true, board_logo: false, model: "claude-sonnet-5-5", input_tokens: 3000, output_tokens: 400 },
      }),
    );
    // Nothing is kept in the letterhead until the admin presses Save.
    expect(rpc(s, "set_document_settings")).toEqual([]);
  });

  it("cuts the board's logo too for the two-logo layout, and only for it", async () => {
    setup();
    adminWith();
    mockReadLetterhead.mockResolvedValueOnce(readOk({ layout: "two_logos", school_logo: RIGHT, board_logo: LEFT }));
    const both = await readSchoolLetterhead("sunrise", page());
    expect(both).toMatchObject({ ok: true, preset: "two_logos" });
    if (!both.ok) return;
    expect(both.logo).not.toBeNull();
    expect(both.boardLogo).not.toBeNull();
    expect(mockUpload).toHaveBeenCalledTimes(2);

    mockUpload.mockClear();
    mockReadLetterhead.mockResolvedValueOnce(readOk({ layout: "centred", school_logo: RIGHT, board_logo: LEFT }));
    expect(await readSchoolLetterhead("sunrise", page({ fileId: "33333333-0000-4000-8000-000000000004" }))).toMatchObject({ ok: true, preset: "centred", boardLogo: null });
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });

  it("answers no logo when none was found or its box holds plain paper, keeping nothing", async () => {
    setup();
    adminWith();
    mockReadLetterhead.mockResolvedValueOnce(readOk({ school_logo: NO_LOGO }));
    expect(await readSchoolLetterhead("sunrise", page())).toMatchObject({ ok: true, logo: null, boardLogo: null });
    mockReadLetterhead.mockResolvedValueOnce(readOk({ school_logo: { found: true, left: 400, top: 900, right: 600, bottom: 1100 } }));
    expect(await readSchoolLetterhead("sunrise", page())).toMatchObject({ ok: true, logo: null });
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("takes only a picture, refusing a PDF, an unknown file or kind before anything is fetched", async () => {
    setup();
    adminWith();
    expect(await readSchoolLetterhead("sunrise", page({ type: "application/pdf" }))).toEqual({ ok: false, error: "Choose a PDF or a photo of the page (JPEG, PNG or WebP)." });
    expect(await readSchoolLetterhead("sunrise", page({ fileId: "../x" }))).toMatchObject({ ok: false });
    expect(await readSchoolLetterhead("sunrise", page({ type: WORD }))).toMatchObject({ ok: false });
    expect(mockDownload).not.toHaveBeenCalled();
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("refuses a page that did not arrive or is not the kind it claims, reading nothing", async () => {
    setup();
    adminWith();
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "Object not found" } }).mockResolvedValueOnce({ data: null, error: { message: "Object not found" } });
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({ ok: false, error: "The upload didn't arrive. Choose the page and try again." });
    expect(await readSchoolLetterhead("sunrise", page({ type: "image/png" }))).toEqual({
      ok: false,
      error: "That file isn't the kind its name says. Save it again and upload it once more.",
    });
    expect(mockReadLetterhead).not.toHaveBeenCalled();
  });

  it("says in words when Rahat cannot read here, cannot read this page, or finds no letterhead", async () => {
    setup();
    adminWith();
    mockReadLetterhead.mockResolvedValueOnce({ ok: false, reason: "no_key" });
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({ ok: false, error: "Rahat can't read letterheads here yet." });
    mockReadLetterhead.mockResolvedValueOnce({ ok: false, reason: "refused" });
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({ ok: false, error: "Rahat couldn't read your letterhead this time. Try again, or try a clearer photo." });
    mockReadLetterhead.mockResolvedValueOnce(readOk({ has_letterhead: false }));
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({
      ok: false,
      error: "Rahat found no letterhead at the top of that page. Choose a page that opens with your school's name.",
    });
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("shares the six readings in ten minutes with the cards, not counting readings that failed", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    mockReadLetterhead.mockResolvedValueOnce({ ok: false, reason: "failed" });
    expect(await readSchoolLetterhead("sunrise", page())).toMatchObject({ ok: false });
    for (let i = 0; i < 3; i += 1) expect(await readSchoolLetterhead("sunrise", page())).toMatchObject({ ok: true });
    mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array(PDF_BYTES)]), error: null });
    for (let i = 0; i < 3; i += 1) expect(await readSchoolCard("sunrise", card())).toMatchObject({ ok: true });
    mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array(await paper())]), error: null });
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({
      ok: false,
      error: "Rahat has read several pages for you in the last few minutes. Wait ten minutes and try again.",
    });
  });

  it("says try again when a logo can't be stored", async () => {
    setup();
    adminWith();
    mockUpload.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect(await readSchoolLetterhead("sunrise", page())).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("exampleView", () => {
  const LAYOUT = "22222222-0000-4000-8000-000000000005";
  const PATH = `${SCHOOL}/examples/${FILE}.pdf`;
  const withCard = (file: Record<string, unknown> | null) =>
    setup({
      "document_layouts.select": { data: { example_file_id: FILE } },
      "files.select": { data: file },
    });

  beforeEach(() => {
    mockLink.mockImplementation(async (_b: string, path: string) => ({ data: { signedUrl: `https://storage.test/${path}?token=t` }, error: null }));
  });

  it("gives a ten-minute link to a PDF or a photo, read through the admin's own sign-in", async () => {
    const s = withCard({ storage_path: PATH, content_type: "application/pdf", original_name: "Our card.pdf" });
    adminWith();
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: true, kind: "pdf", url: `https://storage.test/${PATH}?token=t`, name: "Our card.pdf" });
    expect(mockLink).toHaveBeenCalledWith("workspace-files", PATH, 600);
    // The layout and the file's row were read as the admin, each within the school.
    expect(s.callsFor("document_layouts")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", LAYOUT] }));
    expect(s.callsFor("document_layouts")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(s.callsFor("files")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", FILE] }));
    expect(s.callsFor("files")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));

    withCard({ storage_path: PATH.replace(".pdf", ".jpg"), content_type: "image/jpeg", original_name: "card photo.jpg" });
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toMatchObject({ ok: true, kind: "picture", name: "card photo.jpg" });
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("shows a Word card as its words and tables, fetched only after the admin's read", async () => {
    withCard({ storage_path: PATH.replace(".pdf", ".docx"), content_type: WORD, original_name: "Our card.docx" });
    adminWith();
    const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Report card" }] }] };
    mockReadWord.mockResolvedValueOnce({ ok: true, body, picturesLeftOut: 0 });
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: true, kind: "word", body, name: "Our card.docx" });
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", PATH.replace(".pdf", ".docx"));
    expect(mockLink).not.toHaveBeenCalled();

    mockReadWord.mockResolvedValueOnce({ ok: false, problem: "unreadable" });
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: "Rahat couldn't open your card to show it here." });
  });

  it("says so in words when there is no card to show", async () => {
    // A version not made from the school's card, or a layout of another school (the read finds nothing).
    setup({ "document_layouts.select": { data: { example_file_id: null } } });
    adminWith();
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: "This version wasn't made from your school's card." });
    setup({ "document_layouts.select": { data: null } });
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: "This version wasn't made from your school's card." });
    expect(await exampleView("sunrise", { layoutId: "not-an-id" })).toEqual({ ok: false, error: "This version wasn't made from your school's card." });

    // The file's row the database would not give, or bytes storage no longer has.
    withCard(null);
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: "Rahat couldn't find your card. Upload it again with Show Rahat your card." });
    withCard({ storage_path: PATH, content_type: "application/pdf", original_name: "Our card.pdf" });
    mockLink.mockResolvedValueOnce({ data: null, error: { message: "Object not found" } });
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: "Rahat couldn't find your card. Upload it again with Show Rahat your card." });
    expect(mockLink).toHaveBeenCalledTimes(1);
  });

  it("is for the school's admin alone, and says try again when a read fails", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "document_layouts.select": { error: { message: "down" } } });
    adminWith();
    expect(await exampleView("sunrise", { layoutId: LAYOUT })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockLink).not.toHaveBeenCalled();
  });
});
