import { createHash } from "node:crypto";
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
 * the ledger with the tokens used; and each refusal in words. Who may save a
 * layout (the admin alone) is the database's own rule, proven in the RLS
 * suite.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, admin, mockSigned, mockDownload, mockRead, mockReadWord } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  admin: { current: null as unknown },
  mockSigned: vi.fn(),
  mockDownload: vi.fn(),
  mockRead: vi.fn(),
  mockReadWord: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.current }));
vi.mock("@/lib/documents/example-reader", () => ({ readExampleCard: mockRead }));
vi.mock("@/lib/documents/reading/word", () => ({ readWord: mockReadWord }));

import { exampleUploadLink, readSchoolCard } from "./setup-examples";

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
const READ_OK = { ok: true, reading: READING, model: "claude-sonnet-5-5", usage: { inputTokens: 4100, outputTokens: 2300 } };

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
  admin.current = {
    from: db.from,
    rpc: db.rpc,
    storage: {
      from: (bucket: string) => ({
        createSignedUploadUrl: (path: string) => mockSigned(bucket, path),
        download: (path: string) => mockDownload(bucket, path),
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
});

describe("exampleUploadLink", () => {
  it("makes a one-time link into the school's examples folder, for the admin alone", async () => {
    setup();
    adminWith();
    const link = await exampleUploadLink("sunrise", { type: "application/pdf", size: 120_000 });
    expect(link).toMatchObject({ ok: true });
    if (!link.ok) return;
    expect(link.path).toBe(`${SCHOOL}/examples/${link.fileId}.pdf`);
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

    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/examples/${FILE}.pdf`);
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
        payload: { stage: "middle", from: "example", file: FILE, placed: 1, unplaced: 1, model: "claude-sonnet-5-5", input_tokens: 4100, output_tokens: 2300 },
      }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/admin", "layout");
  });

  it("reads a photo as a picture, and a Word file as its words without its pictures", async () => {
    setup({ ...LAYOUTS, "rpc.save_layout_draft": { data: NEW } });
    adminWith();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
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
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "Object not found" } });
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
