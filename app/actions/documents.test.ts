import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { DOCUMENTS_WORDS, FILE_WORDS } from "@/lib/documents/words";
import { documentWord } from "@/lib/documents/print/word";

/**
 * The Workspace on the staff side, with Supabase, "who is asking" and the
 * secret-key client mocked. The database's own rules are proven in the
 * tenant-isolation suite; here: the checks that come first, which function is
 * called with what, the refusals in words with their reason for the screen,
 * the uploads fingerprinted from the stored bytes, links made only after the
 * person's own read, and "couldn't reach" when the person can't be read.
 */

const { mockStaffForAction, mockRevalidatePath, mockCreateAdminClient } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import {
  commentOnWorkspaceDocument,
  createWorkspaceDocument,
  deleteWorkspaceDocument,
  handOverWorkspaceDocuments,
  lockWorkspaceDocument,
  createWorkspaceDocumentFromTemplate,
  makeDocumentFromUpload,
  recordWorkspaceUploads,
  saveWorkspaceDocument,
  saveWorkspaceDocumentAsCopy,
  saveWorkspaceDocumentAsTemplate,
  shareWorkspaceDocument,
  workspaceFileLink,
  workspaceUploadLinks,
} from "./documents";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const DOC = id(3);
const words = DOCUMENTS_WORDS;
const PDF = "application/pdf";
const BODY = { type: "doc", content: [{ type: "paragraph" }] };
/** BODY as the editor's schema writes it, which is what is saved. */
const SAVED = { type: "doc", content: [{ type: "paragraph", attrs: { id: null, textAlign: null } }] };

function setup(responses: MockResponses = {}, user: { id: string } | null = { id: USER }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "teacher", fullName: "Ritu Verma", codes: [] },
  });
  return supabase;
}

function storage(over: Record<string, unknown> = {}) {
  const bucket = {
    createSignedUploadUrl: vi.fn(async (path: string) => ({ data: { token: `t:${path}`, path }, error: null })),
    download: vi.fn(async () => ({ data: new Blob(["hello"]), error: null })),
    createSignedUrl: vi.fn(async () => ({ data: { signedUrl: "https://storage.test/x" }, error: null })),
    ...over,
  };
  const from = vi.fn(() => bucket);
  mockCreateAdminClient.mockReturnValue({ storage: { from } });
  return { bucket, from };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the gate", () => {
  it("answers a lost sign-in, a non-member and a failed read in words, before anything is written", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await createWorkspaceDocument("sunrise", { title: "PTM letter" })).toEqual({ ok: false, error: words.signIn });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect(await createWorkspaceDocument("sunrise", { title: "PTM letter" })).toEqual({ ok: false, error: words.refusals.not_staff });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "try_again" });
    expect(await createWorkspaceDocument("sunrise", { title: "PTM letter" })).toEqual({ ok: false, error: words.refusals.try_again });
  });
});

describe("createWorkspaceDocument", () => {
  it("refuses an empty title before asking anyone", async () => {
    expect(await createWorkspaceDocument("sunrise", { title: "   " })).toEqual({ ok: false, error: words.title });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("makes the document with its title trimmed, writes one ledger line and refreshes the Workspace", async () => {
    const supabase = setup({ "rpc.create_document": { data: DOC } });
    expect(await createWorkspaceDocument("sunrise", { title: "  PTM   letter " })).toEqual({ ok: true, value: DOC });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_school_id: SCHOOL, p_title: "PTM letter", p_kind: "document" });
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ entity_type: "workspace_document", entity_id: DOC, action: "document.created" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]/workspace", "layout");
  });
});

describe("the lock and saving", () => {
  it("answers someone else's lock with the reason, so the screen can ask to take over", async () => {
    setup({ "rpc.lock_document": { error: { hint: "documents_locked", code: "55P03" } } });
    expect(await lockWorkspaceDocument("sunrise", { documentId: DOC })).toEqual({ ok: false, error: words.refusals.locked, reason: "locked" });
  });

  it("checks the body and the version seen before asking anyone", async () => {
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 1, body: { type: "nope" } })).toEqual({ ok: false, error: words.body });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: -1, body: BODY })).toEqual({ ok: false, error: words.body });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 1, body: BODY, name: "n".repeat(101) })).toEqual({
      ok: false,
      error: words.versionName,
    });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("saves, and answers a save behind someone else's as stale without refreshing the page", async () => {
    const supabase = setup({ "rpc.save_document": { data: 5 } });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 4, body: BODY, name: " " })).toEqual({ ok: true, value: 5 });
    expect(supabase.callsFor("rpc.save_document")[0]!.args[0]).toEqual({ p_document: DOC, p_seen_version: 4, p_body: SAVED });
    setup({ "rpc.save_document": { error: { hint: "documents_stale", code: "40001" } } });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 4, body: BODY })).toEqual({
      ok: false,
      error: words.refusals.stale,
      reason: "stale",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("saves only what the editor's schema knows, and refuses a block or picture it doesn't", async () => {
    const supabase = setup({ "rpc.save_document": { data: 2 } });
    const sent = { type: "doc", content: [{ type: "paragraph", attrs: { onclick: "alert(1)" }, content: [{ type: "text", text: "Hi" }] }] };
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 1, body: sent })).toEqual({ ok: true, value: 2 });
    expect(supabase.callsFor("rpc.save_document")[0]!.args[0]).toMatchObject({
      p_body: { type: "doc", content: [{ type: "paragraph", attrs: { id: null, textAlign: null }, content: [{ type: "text", text: "Hi" }] }] },
    });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body: { type: "doc", content: [{ type: "script" }] } })).toEqual({
      ok: false,
      error: words.body,
    });
    const web = { type: "doc", content: [{ type: "image", attrs: { src: "https://example.com/x.png" } }] };
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body: web })).toEqual({ ok: false, error: words.picture });
  });

  it("keeps the person's words as a copy, titled from the document they may open", async () => {
    const supabase = setup({ "workspace_documents.select": { data: { title: "PTM letter" } }, "rpc.create_document": { data: id(8) } });
    expect(await saveWorkspaceDocumentAsCopy("sunrise", { documentId: DOC, body: BODY })).toEqual({ ok: true, value: id(8) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_title: "PTM letter (copy)", p_body: SAVED });
    setup({ "workspace_documents.select": { data: null } });
    expect(await saveWorkspaceDocumentAsCopy("sunrise", { documentId: DOC, body: BODY })).toEqual({ ok: false, error: words.gone });
  });

  it("keeps the words of a document that was deleted or unshared meanwhile, under the title the page showed", async () => {
    const supabase = setup({ "workspace_documents.select": { data: null }, "rpc.create_document": { data: id(8) } });
    expect(await saveWorkspaceDocumentAsCopy("sunrise", { documentId: DOC, body: BODY, title: " PTM letter " })).toEqual({ ok: true, value: id(8) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_title: "PTM letter (copy)", p_body: SAVED });
  });
});

describe("sharing, comments and deleting", () => {
  it("checks the colleague and the access first, then shares and writes a ledger line", async () => {
    expect(await shareWorkspaceDocument("sunrise", { documentId: DOC, userId: "meena", access: "edit" })).toEqual({ ok: false, error: words.person });
    expect(await shareWorkspaceDocument("sunrise", { documentId: DOC, userId: id(4), access: "own" as never })).toEqual({ ok: false, error: words.access });
    const supabase = setup();
    expect(await shareWorkspaceDocument("sunrise", { documentId: DOC, userId: id(4), access: "view" })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.share_document")[0]!.args[0]).toEqual({ p_document: DOC, p_user: id(4), p_access: "view" });
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.shared", payload: { with: id(4), access: "view" } });
  });

  it("answers a share the database refuses with the share words", async () => {
    setup({ "rpc.share_document": { error: { hint: "documents_share" } } });
    expect(await shareWorkspaceDocument("sunrise", { documentId: DOC, userId: id(4), access: "view" })).toEqual({
      ok: false,
      error: words.refusals.share,
      reason: "share",
    });
  });

  it("checks a comment's words and anchor first, then comments", async () => {
    expect(await commentOnWorkspaceDocument("sunrise", { documentId: DOC, body: " " })).toEqual({ ok: false, error: words.comment });
    expect(await commentOnWorkspaceDocument("sunrise", { documentId: DOC, body: "x", anchor: "b1" })).toEqual({ ok: false, error: words.anchor });
    const supabase = setup({ "rpc.comment_on_document": { data: id(9) } });
    expect(await commentOnWorkspaceDocument("sunrise", { documentId: DOC, body: " Check the date ", anchor: { block: "b1", quote: "14 Nov" } })).toEqual({
      ok: true,
      value: id(9),
    });
    expect(supabase.callsFor("rpc.comment_on_document")[0]!.args[0]).toEqual({
      p_document: DOC,
      p_body: "Check the date",
      p_anchor: { block: "b1", quote: "14 Nov" },
    });
  });

  it("deletes as the owner, and answers someone else's document as no access", async () => {
    const supabase = setup();
    expect(await deleteWorkspaceDocument("sunrise", { documentId: DOC })).toEqual({ ok: true });
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.deleted" });
    setup({ "rpc.delete_document": { error: { hint: "documents_no_access", code: "42501" } } });
    expect(await deleteWorkspaceDocument("sunrise", { documentId: DOC })).toEqual({ ok: false, error: words.refusals.no_access, reason: "no_access" });
  });

  it("hands over only between two different people", async () => {
    expect(await handOverWorkspaceDocuments("sunrise", { fromUserId: id(4), toUserId: id(4) })).toEqual({ ok: false, error: words.person });
    const supabase = setup({ "rpc.hand_over_documents": { data: 2 } });
    expect(await handOverWorkspaceDocuments("sunrise", { fromUserId: id(4), toUserId: id(5) })).toEqual({ ok: true, value: 2 });
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "documents.handed_over", payload: { count: 2 } });
  });
});

describe("uploads", () => {
  it("says what is wrong with the files before making any link", async () => {
    expect(await workspaceUploadLinks("sunrise", { files: [] })).toEqual({ ok: false, error: words.upload.none });
    expect(await workspaceUploadLinks("sunrise", { files: [{ type: "image/heic", size: 10 }] })).toEqual({ ok: false, error: words.upload.type });
    expect(await workspaceUploadLinks("sunrise", { files: [{ type: PDF, size: 26_214_401 }] })).toEqual({ ok: false, error: words.upload.size });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("makes one-time links into the person's own folder", async () => {
    setup();
    const { bucket, from } = storage();
    const result = await workspaceUploadLinks("sunrise", { files: [{ type: PDF, size: 10 }, { type: "text/csv", size: 10 }] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(from).toHaveBeenCalledWith("workspace-files");
    expect(result.value).toHaveLength(2);
    expect(result.value[0]!.path).toBe(`${SCHOOL}/uploads/${USER}/${result.value[0]!.fileId}.pdf`);
    expect(result.value[1]!.path).toMatch(new RegExp(`^${SCHOOL}/uploads/${USER}/[0-9a-f-]{36}\\.csv$`));
    expect(result.value[0]!.token).toBe(`t:${result.value[0]!.path}`);
    expect(bucket.createSignedUploadUrl).toHaveBeenCalledTimes(2);
  });

  it("answers a lost sign-in, and switched-off uploads, in words", async () => {
    setup({}, null);
    storage();
    expect(await workspaceUploadLinks("sunrise", { files: [{ type: PDF, size: 10 }] })).toEqual({ ok: false, error: words.signIn });
    setup();
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("no key");
    });
    expect(await workspaceUploadLinks("sunrise", { files: [{ type: PDF, size: 10 }] })).toEqual({ ok: false, error: words.unavailable });
  });

  it("fingerprints each file from the stored bytes, records it, and puts it in the Workspace; a file that didn't arrive is answered alone", async () => {
    const supabase = setup({ "rpc.record_upload": { data: id(20) }, "rpc.create_document": { data: id(30) } });
    const { bucket } = storage({
      download: vi.fn(async (path: string) =>
        path.includes(id(21)) ? { data: null, error: { message: "not found" } } : { data: new Blob(["hello"]), error: null },
      ),
    });
    const result = await recordWorkspaceUploads("sunrise", {
      files: [
        { fileId: id(20), type: PDF, name: "Old circular.pdf" },
        { fileId: id(21), type: PDF, name: "Lost.pdf" },
      ],
    });
    expect(result).toEqual({
      ok: true,
      value: { added: [{ fileId: id(20), documentId: id(30) }], failed: [{ fileId: id(21), error: words.uploadArrived }] },
    });
    expect(bucket.download).toHaveBeenCalledWith(`${SCHOOL}/uploads/${USER}/${id(20)}.pdf`);
    expect(supabase.callsFor("rpc.record_upload")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_file_id: id(20),
      p_original_name: "Old circular.pdf",
      p_sha256: createHash("sha256").update("hello").digest("hex"),
    });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_kind: "upload",
      p_title: "Old circular",
      p_file_id: id(20),
    });
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
  });

  it("answers the database's refusal of a file in words, and refuses a file id or type it never offered", async () => {
    setup({ "rpc.record_upload": { error: { hint: "documents_file" } } });
    storage();
    expect(await recordWorkspaceUploads("sunrise", { files: [{ fileId: id(20), type: PDF, name: "a.pdf" }] })).toEqual({
      ok: true,
      value: { added: [], failed: [{ fileId: id(20), error: words.refusals.file }] },
    });
    expect(await recordWorkspaceUploads("sunrise", { files: [{ fileId: "../x", type: PDF, name: "a.pdf" }] })).toEqual({ ok: false, error: words.uploadArrived });
    expect(await recordWorkspaceUploads("sunrise", { files: [{ fileId: id(20), type: "text/html", name: "a.html" }] })).toEqual({
      ok: false,
      error: words.uploadArrived,
    });
  });
});

describe("workspaceFileLink", () => {
  it("makes a link only after the person's own read finds the file, saving it under its name when asked", async () => {
    setup({ "files.select": { data: { storage_path: `${SCHOOL}/uploads/${USER}/f.pdf`, original_name: "Old circular.pdf" } } });
    const { bucket } = storage();
    expect(await workspaceFileLink("sunrise", { fileId: id(20), download: true })).toEqual({ ok: true, value: "https://storage.test/x" });
    expect(bucket.createSignedUrl).toHaveBeenCalledWith(`${SCHOOL}/uploads/${USER}/f.pdf`, 600, { download: "Old circular.pdf" });
  });

  it("answers a file the person may not read as gone, without making a link", async () => {
    setup({ "files.select": { data: null } });
    const { bucket } = storage();
    expect(await workspaceFileLink("sunrise", { fileId: id(20) })).toEqual({ ok: false, error: words.fileGone });
    expect(bucket.createSignedUrl).not.toHaveBeenCalled();
  });
});

describe("templates", () => {
  const LETTER = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Dear parents," }] }] };
  const doc = (over: Record<string, unknown> = {}, access = "own") =>
    setup({
      "workspace_documents.select": {
        data: {
          id: DOC,
          school_id: SCHOOL,
          title: "Trip letter",
          kind: "document",
          is_template: false,
          owner_id: USER,
          version_no: 3,
          locked_by: null,
          locked_until: null,
          deleted_at: null,
          file_id: null,
          ...over,
        },
      },
      "rpc.document_access": { data: access },
      "document_versions.select": { data: { body: LETTER, saved_at: "2026-11-02T08:00:00Z", saved_by: USER } },
      "document_shares.select": { data: [] },
      "document_comments.select": { data: [] },
      "staff.select": { data: [] },
      "rpc.create_document": { data: id(41) },
    });
  const made = (s: ReturnType<typeof setup>) => s.callsFor("rpc.create_document").map((c) => c.args[0] as Record<string, unknown>);

  it("keeps a document as last saved as a template in the person's own Workspace, even one they may only view", async () => {
    const supabase = doc({}, "view");
    expect(await saveWorkspaceDocumentAsTemplate("sunrise", { documentId: DOC })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)).toEqual([{ p_school_id: SCHOOL, p_kind: "document", p_title: "Trip letter", p_body: LETTER, p_is_template: true }]);
    expect(supabase.callsFor("events")).toContainEqual(expect.objectContaining({ method: "insert" }));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]/workspace", "layout");
  });

  it("makes no template of an upload, a deleted document or one the person may not open", async () => {
    let supabase = doc({ kind: "upload" });
    expect(await saveWorkspaceDocumentAsTemplate("sunrise", { documentId: DOC })).toMatchObject({ ok: false, error: words.gone });
    supabase = doc({ deleted_at: "2026-11-01T00:00:00Z" });
    expect(await saveWorkspaceDocumentAsTemplate("sunrise", { documentId: DOC })).toMatchObject({ ok: false, error: words.gone });
    supabase = doc({}, "none");
    expect(await saveWorkspaceDocumentAsTemplate("sunrise", { documentId: DOC })).toMatchObject({ ok: false, error: words.gone });
    expect(await saveWorkspaceDocumentAsTemplate("sunrise", { documentId: "../x" })).toMatchObject({ ok: false, error: words.gone });
    expect(made(supabase)).toEqual([]);
  });

  it("starts a new document from a template with its words, as an ordinary document", async () => {
    const supabase = doc({ is_template: true, owner_id: id(9) }, "view");
    expect(await createWorkspaceDocumentFromTemplate("sunrise", { templateId: DOC })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)).toEqual([{ p_school_id: SCHOOL, p_kind: "document", p_title: "Trip letter", p_body: LETTER, p_is_template: false }]);
  });

  it("starts nothing from a document that is not a template", async () => {
    const supabase = doc();
    expect(await createWorkspaceDocumentFromTemplate("sunrise", { templateId: DOC })).toMatchObject({ ok: false, error: words.gone });
    expect(made(supabase)).toEqual([]);
  });
});

describe("makeDocumentFromUpload", () => {
  const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const upload = (over: Record<string, unknown> = {}, access = "own", contentType = WORD) =>
    setup({
      "workspace_documents.select": {
        data: {
          id: DOC,
          school_id: SCHOOL,
          title: "PTM letter",
          kind: "upload",
          is_template: false,
          owner_id: USER,
          version_no: 0,
          locked_by: null,
          locked_until: null,
          deleted_at: null,
          file_id: id(20),
          ...over,
        },
      },
      "rpc.document_access": { data: access },
      "document_shares.select": { data: [] },
      "document_comments.select": { data: [] },
      "files.select": { data: { id: id(20), original_name: "PTM letter.docx", content_type: contentType, size_bytes: 9000, storage_path: `${SCHOOL}/uploads/${USER}/${id(20)}.docx` } },
      "staff.select": { data: [] },
      "rpc.create_document": { data: id(31) },
    });
  const wordFile = async () =>
    new Blob([
      new Uint8Array(
        await documentWord({ title: "PTM", body: { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "PTM on 14 November" }] }] }, font: "tinos" }),
      ),
    ]);

  it("reads the person's own Word upload and saves it as a new document with the original beside it", async () => {
    const supabase = upload();
    const { bucket } = storage({ download: vi.fn(async () => ({ data: await wordFile(), error: null })) });
    expect(await makeDocumentFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: true, value: { documentId: id(31), picturesLeftOut: 0 } });
    expect(bucket.download).toHaveBeenCalledWith(`${SCHOOL}/uploads/${USER}/${id(20)}.docx`);
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as Record<string, unknown>;
    expect(made).toMatchObject({ p_school_id: SCHOOL, p_kind: "document", p_title: "PTM letter", p_file_id: id(20), p_is_template: false });
    expect(JSON.stringify(made.p_body)).toContain('"level":1');
    expect(JSON.stringify(made.p_body)).toContain("PTM on 14 November");
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
  });

  it("refuses a file that is not a Word upload, a deleted one, or one a colleague shared, before fetching anything", async () => {
    upload({}, "own", "application/pdf");
    const { bucket } = storage();
    expect(await makeDocumentFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.notWord });
    upload({ deleted_at: "2026-11-01T10:00:00Z" });
    expect(await makeDocumentFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: words.refusals.deleted, reason: "deleted" });
    upload({}, "view");
    expect(await makeDocumentFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.notYourUpload });
    upload({}, "none");
    expect(await makeDocumentFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: words.gone });
    expect(await makeDocumentFromUpload("sunrise", { documentId: "../x" })).toEqual({ ok: false, error: words.gone });
    expect(bucket.download).not.toHaveBeenCalled();
  });

  it("says in words when the file cannot be read as a Word file", async () => {
    const supabase = upload();
    storage({ download: vi.fn(async () => ({ data: new Blob(["not a Word file"]), error: null })) });
    expect(await makeDocumentFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.unreadable });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
  });
});
