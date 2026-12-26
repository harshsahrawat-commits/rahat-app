import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CERTIFICATE_REQUEST_WORDS } from "@/lib/documents/certificate-requests";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { DOCUMENTS_WORDS, FILE_WORDS } from "@/lib/documents/words";
import { documentWord } from "@/lib/documents/print/word";
import { sheetExcel } from "@/lib/sheets/excel";
import sharp from "sharp";
import { deckPowerPoint } from "@/lib/slides/pptx";
import { ptmDeck } from "@/lib/slides/fixtures";
import type { Deck } from "@/lib/slides/model";

/**
 * The Workspace on the staff side, with Supabase, "who is asking" and the
 * secret-key client mocked. The database's own rules are proven in the
 * tenant-isolation suite; here: the checks that come first, which function is
 * called with what, the refusals in words with their reason for the screen,
 * the uploads fingerprinted from the stored bytes, links made only after the
 * person's own read, and "couldn't reach" when the person can't be read.
 */

const { mockStaffForAction, mockRevalidatePath, mockCreateAdminClient, mockRecords, mockSearchChildren } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockRecords: { card: vi.fn(), child: vi.fn(), school: vi.fn() },
  mockSearchChildren: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/lib/documents/card-records", () => ({
  readCardRecords: mockRecords.card,
  readChildRecords: mockRecords.child,
  readSchoolRecords: mockRecords.school,
}));
vi.mock("@/app/[school]/students/read", () => ({ searchChildren: mockSearchChildren }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import {
  commentOnWorkspaceDocument,
  createWorkspaceDeck,
  createWorkspaceDocument,
  createWorkspaceSheet,
  deleteWorkspaceDocument,
  handOverWorkspaceDocuments,
  lockWorkspaceDocument,
  createWorkspaceDocumentFromFormat,
  createWorkspaceDocumentFromTemplate,
  createWorkspaceDeckFromSchoolTemplate,
  makeDocumentFromPdf,
  makeDocumentFromUpload,
  makeDeckFromUpload,
  makeRequestedCertificate,
  makeSheetFromUpload,
  makeWorkspaceDocument,
  workspaceChildSearch,
  recordSlidePicture,
  recordWorkspaceUploads,
  saveWorkspaceDocument,
  saveWorkspaceDocumentAsCopy,
  saveWorkspaceDocumentAsTemplate,
  setSchoolSlidesTemplateTo,
  shareWorkspaceDocument,
  sheetChartsForSlides,
  sheetsForSlides,
  slidePictureLinks,
  workspaceFileLink,
  workspacePictures,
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
const TOO_LARGE = { ok: false, error: words.refusals.body, reason: "body" };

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
    upload: vi.fn(async () => ({ data: {}, error: null })),
    remove: vi.fn(async () => ({ data: [], error: null })),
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
    setup({ "rpc.save_document": { error: { hint: "documents_stale", code: "P0001" } } });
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

  it("refuses a document the database would count as too large once the schema has filled it in (#1590)", async () => {
    const supabase = setup({ "rpc.save_document": { data: 2 } });
    const body = { type: "doc", content: Array.from({ length: 25_000 }, () => ({ type: "paragraph", content: [{ type: "text", text: "a" }] })) };
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 1, body })).toEqual(TOO_LARGE);
    expect(supabase.callsFor("rpc.save_document")).toHaveLength(0);
  });

  it("says a document, a sheet or a presentation that is too large is too large, not unreadable (#1590)", async () => {
    const supabase = setup({ "rpc.save_document": { data: 2 } });
    const long = "a".repeat(1_100_000);
    const paragraph = { type: "paragraph", content: [{ type: "text", text: long }] };
    const cells = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`${"ABCDEFGHIJ"[i % 10]}${Math.floor(i / 10) + 1}`, { v: "a".repeat(5_000) }]));
    const wordy = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a".repeat(1_000) }] }] };
    const box = (n: number) => ({ id: `b${n}`, kind: "text", role: "body", size: 24, x: 8, y: 34, w: 84, h: 20, text: wordy });
    const slides = Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, layout: "title", boxes: Array.from({ length: 20 }, (_, n) => box(n)) }));
    const bodies = [
      { type: "doc", content: [paragraph, paragraph] },
      { type: "sheet", version: 1, tabs: [{ id: "t1", name: "Sheet 1", rows: 50, cols: 10, cells }] },
      { type: "slides", version: 1, theme: "school", slides },
    ];
    for (const body of bodies) {
      expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 1, body })).toEqual(TOO_LARGE);
      expect(await saveWorkspaceDocumentAsCopy("sunrise", { documentId: DOC, body })).toEqual(TOO_LARGE);
    }
    expect(supabase.callsFor("rpc.save_document")).toHaveLength(0);
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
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

describe("a Rahat sheet", () => {
  const SHEET = { type: "sheet", version: 1, tabs: [{ id: "t1", name: "Marks", rows: 41, cols: 8, cells: { A1: { v: "Name" }, B2: { f: "=SUM(C2:F2)" } } }] };

  it("makes a new sheet, one empty tab called Sheet 1, with its title trimmed", async () => {
    expect(await createWorkspaceSheet("sunrise", { title: " " })).toEqual({ ok: false, error: words.title });
    const supabase = setup({ "rpc.create_document": { data: DOC } });
    expect(await createWorkspaceSheet("sunrise", { title: " Unit test 2 " })).toEqual({ ok: true, value: DOC });
    const args = supabase.callsFor("rpc.create_document")[0]!.args[0] as { p_kind: string; p_title: string; p_body: { type: string; tabs: { name: string; cells: object }[] } };
    expect([args.p_kind, args.p_title, args.p_body.type]).toEqual(["sheet", "Unit test 2", "sheet"]);
    expect(args.p_body.tabs.map((t) => [t.name, t.cells])).toEqual([["Sheet 1", {}]]);
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.created", payload: { sheet: true } });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]/workspace", "layout");
  });

  it("saves a sheet's cells as they are, and refuses cells that aren't in a sheet's shape before asking anyone", async () => {
    const supabase = setup({ "rpc.save_document": { data: 3 } });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body: SHEET })).toEqual({ ok: true, value: 3 });
    expect(supabase.callsFor("rpc.save_document")[0]!.args[0]).toEqual({ p_document: DOC, p_seen_version: 2, p_body: SHEET });
    vi.clearAllMocks();
    const bad = [
      { ...SHEET, tabs: [] },
      { ...SHEET, tabs: [{ ...SHEET.tabs[0]!, cells: { Z99: { v: 1 } } }] },
      { ...SHEET, tabs: [{ ...SHEET.tabs[0]!, cells: { A1: { v: 1, onclick: "x" } } }] },
    ];
    for (const body of bad) expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body })).toEqual({ ok: false, error: words.sheetBody });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("keeps a sheet's cells as a copy that is a sheet", async () => {
    const supabase = setup({ "workspace_documents.select": { data: { title: "Marks" } }, "rpc.create_document": { data: id(8) } });
    expect(await saveWorkspaceDocumentAsCopy("sunrise", { documentId: DOC, body: SHEET })).toEqual({ ok: true, value: id(8) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_kind: "sheet", p_title: "Marks (copy)", p_body: SHEET });
  });
});

describe("a Rahat presentation", () => {
  const text = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
  const DECK = {
    type: "slides",
    version: 1,
    theme: "school",
    slides: [{ id: "s1", layout: "title", boxes: [{ id: "b1", kind: "text", role: "title", size: 48, x: 8, y: 34, w: 84, h: 20, text: text("PTM, Class 4-A") }] }],
  };
  /** DECK as the slide editor's schema writes it, which is what is saved. */
  const DECK_SAVED = {
    ...DECK,
    slides: [{ ...DECK.slides[0]!, boxes: [{ ...DECK.slides[0]!.boxes[0]!, text: { type: "doc", content: [{ type: "paragraph", attrs: { textAlign: null }, content: [{ type: "text", text: "PTM, Class 4-A" }] }] } }] }],
  };

  it("makes a new presentation, one title slide in the school's theme, with its title trimmed", async () => {
    expect(await createWorkspaceDeck("sunrise", { title: " " })).toEqual({ ok: false, error: words.title });
    const supabase = setup({ "rpc.create_document": { data: DOC } });
    expect(await createWorkspaceDeck("sunrise", { title: " PTM, 4-A " })).toEqual({ ok: true, value: DOC });
    const args = supabase.callsFor("rpc.create_document")[0]!.args[0] as { p_kind: string; p_title: string; p_body: { type: string; theme: string; slides: { layout: string }[] } };
    expect([args.p_kind, args.p_title, args.p_body.type, args.p_body.theme]).toEqual(["slides", "PTM, 4-A", "slides", "school"]);
    expect(args.p_body.slides.map((s) => s.layout)).toEqual(["title"]);
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.created", payload: { slides: true } });
  });

  it("saves a deck as the slide editor writes it, and refuses one that isn't a deck's shape before asking anyone", async () => {
    const supabase = setup({ "rpc.save_document": { data: 3 } });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body: DECK })).toEqual({ ok: true, value: 3 });
    expect(supabase.callsFor("rpc.save_document")[0]!.args[0]).toEqual({ p_document: DOC, p_seen_version: 2, p_body: DECK_SAVED });
    vi.clearAllMocks();
    const box = DECK.slides[0]!.boxes[0]!;
    const bad = [
      { ...DECK, slides: [] },
      { ...DECK, theme: "neon" },
      { ...DECK, slides: [{ ...DECK.slides[0]!, boxes: [{ ...box, x: 90 }] }] },
      { ...DECK, slides: [{ ...DECK.slides[0]!, boxes: [{ ...box, text: { type: "doc", content: [{ type: "heading", attrs: { level: 1 } }] } }] }] },
      { ...DECK, slides: [{ ...DECK.slides[0]!, boxes: [{ ...box, onclick: "x" }] }] },
    ];
    for (const body of bad) expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body })).toEqual({ ok: false, error: words.deckBody });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("keeps a deck as a copy that is a presentation, and words a picture the database refuses", async () => {
    const supabase = setup({ "workspace_documents.select": { data: { title: "PTM" } }, "rpc.create_document": { data: id(8) } });
    expect(await saveWorkspaceDocumentAsCopy("sunrise", { documentId: DOC, body: DECK })).toEqual({ ok: true, value: id(8) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_kind: "slides", p_title: "PTM (copy)", p_body: DECK_SAVED });
    setup({ "rpc.save_document": { error: { hint: "documents_picture", code: "42501" } } });
    expect(await saveWorkspaceDocument("sunrise", { documentId: DOC, seenVersion: 2, body: DECK })).toEqual({ ok: false, error: words.refusals.picture, reason: "picture" });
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
    expect(result.value[0]!.path).toBe(`arriving/${SCHOOL}/uploads/${USER}/${result.value[0]!.fileId}.pdf`);
    expect(result.value[1]!.path).toMatch(new RegExp(`^arriving/${SCHOOL}/uploads/${USER}/[0-9a-f-]{36}\\.csv$`));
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
    expect(bucket.download).toHaveBeenCalledWith(`arriving/${SCHOOL}/uploads/${USER}/${id(20)}.pdf`);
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

describe("a slide's pictures", () => {
  const PNG = "image/png";
  const at = (n: number, ext = "png") => `${SCHOOL}/uploads/${USER}/${id(n)}.${ext}`;

  it("records a picture sent for a slide from its stored bytes, keeps it out of the Workspace, and answers a link to show it", async () => {
    const supabase = setup({ "rpc.record_upload": { data: id(20) } });
    const { bucket } = storage();
    expect(await recordSlidePicture("sunrise", { fileId: id(20), type: PNG, name: "School logo.png" })).toEqual({
      ok: true,
      value: { fileId: id(20), url: "https://storage.test/x" },
    });
    expect(bucket.download).toHaveBeenCalledWith(`arriving/${at(20)}`);
    expect(supabase.callsFor("rpc.record_upload")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_file_id: id(20),
      p_original_name: "School logo.png",
      p_sha256: createHash("sha256").update("hello").digest("hex"),
    });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
    expect(bucket.createSignedUrl).toHaveBeenCalledWith(at(20), 600);
  });

  it("refuses a file that is not a picture, a file id it never offered, and a picture that didn't arrive", async () => {
    setup();
    const { bucket } = storage({ download: vi.fn(async () => ({ data: null, error: { message: "not found" } })) });
    expect(await recordSlidePicture("sunrise", { fileId: id(20), type: PDF, name: "a.pdf" })).toEqual({ ok: false, error: words.uploadArrived });
    expect(await recordSlidePicture("sunrise", { fileId: "../x", type: PNG, name: "a.png" })).toEqual({ ok: false, error: words.uploadArrived });
    expect(bucket.download).not.toHaveBeenCalled();
    expect(await recordSlidePicture("sunrise", { fileId: id(20), type: PNG, name: "a.png" })).toEqual({ ok: false, error: words.uploadArrived });
  });

  it("makes links only for the pictures the person's own read finds, by file id", async () => {
    const supabase = setup({
      "files.select": {
        data: [
          { id: id(20), storage_path: at(20), content_type: PNG },
          { id: id(21), storage_path: at(21, "pdf"), content_type: PDF },
        ],
      },
    });
    const createSignedUrls = vi.fn(async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://storage.test/${path}`, error: null })), error: null }));
    storage({ createSignedUrls });
    expect(await slidePictureLinks("sunrise", { fileIds: [id(20), id(21), id(22), id(20), "../x"] })).toEqual({
      ok: true,
      value: { [id(20)]: `https://storage.test/${at(20)}` },
    });
    expect(supabase.callsFor("files").find((c) => c.method === "in")!.args).toEqual(["id", [id(20), id(21), id(22)]]);
    expect(createSignedUrls).toHaveBeenCalledWith([at(20)], 600);
  });

  it("asks no one when there is nothing to link, and answers a failed read as try again", async () => {
    expect(await slidePictureLinks("sunrise", { fileIds: [] })).toEqual({ ok: true, value: {} });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    setup({ "files.select": { error: { message: "boom" } } });
    expect(await slidePictureLinks("sunrise", { fileIds: [id(20)] })).toMatchObject({ ok: false, error: words.refusals.try_again });
  });

  it("lists the pictures in the person's Workspace, newest first, leaving out what isn't a picture", async () => {
    setup({
      "workspace_documents.select": {
        data: [
          { title: "Sports day", file_id: id(20) },
          { title: "Old circular", file_id: id(21) },
        ],
      },
      "files.select": {
        data: [
          { id: id(20), storage_path: at(20), content_type: PNG },
          { id: id(21), storage_path: at(21, "pdf"), content_type: PDF },
        ],
      },
    });
    storage({
      createSignedUrls: vi.fn(async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://storage.test/${path}`, error: null })), error: null })),
    });
    expect(await workspacePictures("sunrise")).toEqual({
      ok: true,
      value: [{ fileId: id(20), title: "Sports day", url: `https://storage.test/${at(20)}` }],
    });
  });
});

describe("a slide's charts", () => {
  const SHEET_BODY = {
    type: "sheet",
    version: 1,
    tabs: [
      {
        id: "t1",
        name: "Unit Test 2",
        rows: 100,
        cols: 26,
        cells: { A1: { v: "Name" }, B1: { v: "Maths" }, A2: { v: "Aarav" }, B2: { v: 18 }, A3: { v: "Diya" }, B3: { v: 20 } },
        charts: [{ id: "c1", type: "column", range: "A1:B3", row: 5, col: 0, dx: 0, dy: 0, w: 480, h: 300 }],
      },
    ],
  };
  const sheet = (over: Record<string, unknown> = {}, body: unknown = SHEET_BODY) =>
    setup({
      "workspace_documents.select": {
        data: {
          id: DOC,
          school_id: SCHOOL,
          title: "Class 8-B marks",
          kind: "sheet",
          is_template: false,
          owner_id: id(9),
          version_no: 4,
          locked_by: null,
          locked_until: null,
          deleted_at: null,
          file_id: null,
          ...over,
        },
      },
      "rpc.document_access": { data: "view" },
      "document_versions.select": { data: { body, saved_at: "2026-11-12T08:00:00Z", saved_by: id(9) } },
      "document_shares.select": { data: [] },
      "document_comments.select": { data: [] },
      "staff.select": { data: [] },
    });

  it("lists the sheets the person may open, newest first", async () => {
    const supabase = setup({ "workspace_documents.select": { data: [{ id: DOC, title: "Class 8-B marks" }] } });
    expect(await sheetsForSlides("sunrise")).toEqual({ ok: true, value: [{ documentId: DOC, title: "Class 8-B marks" }] });
    const calls = supabase.callsFor("workspace_documents");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "sheet"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "is", args: ["deleted_at", null] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "order", args: ["updated_at", { ascending: false }] }));
  });

  it("answers what each chart of a sheet shared with the person shows now, from its newest version", async () => {
    sheet();
    expect(await sheetChartsForSlides("sunrise", { documentId: DOC })).toEqual({
      ok: true,
      value: {
        title: "Class 8-B marks",
        charts: [
          {
            tab: "t1",
            tabName: "Unit Test 2",
            chart: "c1",
            chartData: { type: "column", categories: ["Aarav", "Diya"], series: [{ name: "Maths", values: [18, 20] }] },
          },
        ],
      },
    });
  });

  it("answers a document that isn't a sheet, a deleted sheet and one the person may not open as gone", async () => {
    sheet({ kind: "document" });
    expect(await sheetChartsForSlides("sunrise", { documentId: DOC })).toMatchObject({ ok: false, error: words.gone });
    sheet({ deleted_at: "2026-11-12T09:00:00Z" });
    expect(await sheetChartsForSlides("sunrise", { documentId: DOC })).toMatchObject({ ok: false, error: words.gone });
    setup({ "workspace_documents.select": { data: null } });
    expect(await sheetChartsForSlides("sunrise", { documentId: DOC })).toMatchObject({ ok: false, error: words.gone });
    expect(await sheetChartsForSlides("sunrise", { documentId: "../x" })).toEqual({ ok: false, error: words.gone });
  });

  it("answers a sheet whose body it can't read as having no charts", async () => {
    sheet({}, { type: "sheet", version: 9 });
    expect(await sheetChartsForSlides("sunrise", { documentId: DOC })).toEqual({ ok: true, value: { title: "Class 8-B marks", charts: [] } });
  });
});

describe("templates", () => {
  const LETTER = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Dear parents," }] }] };
  const doc = (over: Record<string, unknown> = {}, access = "own", body: unknown = LETTER) =>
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
      "document_versions.select": { data: { body, saved_at: "2026-11-02T08:00:00Z", saved_by: USER } },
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

  it("says so when a template and Rahat's words together are too large for one document (#1590)", async () => {
    const half = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a".repeat(1_100_000) }] }] };
    const supabase = doc({ is_template: true, owner_id: id(9) }, "view", half);
    expect(await makeWorkspaceDocument("sunrise", { title: "Trip letter", body: half, templateId: DOC })).toEqual(TOO_LARGE);
    expect(made(supabase)).toEqual([]);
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

describe("makeDocumentFromPdf: an uploaded PDF, read in the person's own browser, becomes a document (audit F-271)", () => {
  const upload = (over: Record<string, unknown> = {}, access = "own", contentType = "application/pdf") =>
    setup({
      "workspace_documents.select": {
        data: {
          id: DOC,
          school_id: SCHOOL,
          title: "Sports Day circular",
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
      "files.select": { data: { id: id(20), original_name: "Sports Day circular.pdf", content_type: contentType, size_bytes: 9000, storage_path: `${SCHOOL}/uploads/${USER}/${id(20)}.pdf` } },
      "staff.select": { data: [] },
      "rpc.create_document": { data: id(31) },
    });
  const paragraph = (text: string, marks?: unknown[]) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] }] });

  it("Mrs Sharma's PDF becomes a new document with the PDF kept beside it, and the PDF itself is never touched", async () => {
    const supabase = upload();
    const { bucket } = storage();
    expect(await makeDocumentFromPdf("sunrise", { documentId: DOC, body: paragraph("Sports Day is on 14 November.") })).toEqual({ ok: true, value: { documentId: id(31) } });
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as Record<string, unknown>;
    expect(made).toMatchObject({ p_school_id: SCHOOL, p_kind: "document", p_title: "Sports Day circular", p_file_id: id(20), p_is_template: false });
    expect(JSON.stringify(made.p_body)).toContain("Sports Day is on 14 November.");
    expect(bucket.download).not.toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
  });

  it("Mrs Iyer, who was only shared the PDF, cannot make a document from it, whether she may view or edit", async () => {
    for (const access of ["view", "edit"]) {
      const supabase = upload({}, access);
      expect(await makeDocumentFromPdf("sunrise", { documentId: DOC, body: paragraph("Sports Day") })).toEqual({ ok: false, error: FILE_WORDS.notYourUpload });
      expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
    }
  });

  it("refuses a file that is not a PDF, a deleted one, or one the person cannot open", async () => {
    const input = { documentId: DOC, body: paragraph("Sports Day") };
    upload({}, "own", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(await makeDocumentFromPdf("sunrise", input)).toEqual({ ok: false, error: FILE_WORDS.notPdf });
    upload({ deleted_at: "2026-11-01T10:00:00Z" });
    expect(await makeDocumentFromPdf("sunrise", input)).toEqual({ ok: false, error: words.refusals.deleted, reason: "deleted" });
    upload({}, "none");
    expect(await makeDocumentFromPdf("sunrise", input)).toEqual({ ok: false, error: words.gone });
    expect(await makeDocumentFromPdf("sunrise", { ...input, documentId: "../x" })).toEqual({ ok: false, error: words.gone });
  });

  it("saves nothing that carries a script, a dangerous link or a picture kept on another site", async () => {
    const bad: unknown[] = [
      paragraph("Pay here", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
      { type: "doc", content: [{ type: "script", content: [{ type: "text", text: "alert(1)" }] }] },
      { type: "doc", content: [{ type: "image", attrs: { src: "https://example.com/track.png" } }] },
      null,
      "Sports Day",
    ];
    for (const body of bad) {
      const supabase = upload();
      expect(await makeDocumentFromPdf("sunrise", { documentId: DOC, body })).toEqual({ ok: false, error: FILE_WORDS.unreadable });
      expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
    }
  });

  it("says a PDF is too large when the database would count it so, though its JSON alone is not (#1590)", async () => {
    const supabase = upload();
    const body = { type: "doc", content: Array.from({ length: 20_500 }, () => ({ type: "paragraph", attrs: { id: null, textAlign: null }, content: [{ type: "text", text: "a" }] })) };
    expect(await makeDocumentFromPdf("sunrise", { documentId: DOC, body })).toEqual({ ok: false, error: FILE_WORDS.pdfProblems.too_large });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
  });

  it("says a PDF is too large when its words and pictures pass what one document holds", async () => {
    const supabase = upload();
    const body = { type: "doc", content: Array.from({ length: 3 }, () => ({ type: "paragraph", content: [{ type: "text", text: "a".repeat(800_000) }] })) };
    expect(await makeDocumentFromPdf("sunrise", { documentId: DOC, body })).toEqual({ ok: false, error: FILE_WORDS.pdfProblems.too_large });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
  });
});

describe("makeSheetFromUpload", () => {
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const upload = (contentType = XLSX, access = "own", over: Record<string, unknown> = {}) =>
    setup({
      "workspace_documents.select": {
        data: {
          id: DOC,
          school_id: SCHOOL,
          title: "UT1 marks",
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
      "files.select": { data: { id: id(20), original_name: "UT1 marks.xlsx", content_type: contentType, size_bytes: 9000, storage_path: `${SCHOOL}/uploads/${USER}/${id(20)}.xlsx` } },
      "staff.select": { data: [] },
      "rpc.create_document": { data: id(32) },
    });
  const excelFile = async () =>
    new Blob([
      new Uint8Array(
        await sheetExcel({
          type: "sheet",
          version: 1,
          tabs: [{ id: "t1", name: "Marks", rows: 100, cols: 26, cells: { A1: { v: "Aarav" }, B1: { v: 18 }, C1: { f: "=B1*5" } } }],
        }),
      ),
    ]);

  it("reads the person's own Excel upload and saves it as a new sheet with the original beside it", async () => {
    const supabase = upload();
    const { bucket } = storage({ download: vi.fn(async () => ({ data: await excelFile(), error: null })) });
    expect(await makeSheetFromUpload("sunrise", { documentId: DOC })).toEqual({
      ok: true,
      value: { documentId: id(32), report: { tabsLeftOut: 0, linesLeftOut: false, formulasAsValues: 0, cellsCut: 0 } },
    });
    expect(bucket.download).toHaveBeenCalledWith(`${SCHOOL}/uploads/${USER}/${id(20)}.xlsx`);
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as { p_body: { tabs: { name: string; cells: unknown }[] } } & Record<string, unknown>;
    expect(made).toMatchObject({ p_school_id: SCHOOL, p_kind: "sheet", p_title: "UT1 marks", p_file_id: id(20), p_is_template: false });
    expect(made.p_body.tabs[0]).toMatchObject({ name: "Marks", cells: { A1: { v: "Aarav" }, B1: { v: 18 }, C1: { f: "=B1*5" } } });
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
  });

  it("reads a CSV upload too", async () => {
    const supabase = upload("text/csv");
    storage({ download: vi.fn(async () => ({ data: new Blob(["Name,UT1\nAarav,18\n"]), error: null })) });
    expect(await makeSheetFromUpload("sunrise", { documentId: DOC })).toMatchObject({ ok: true, value: { documentId: id(32) } });
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as { p_body: { tabs: { cells: unknown }[] } };
    expect(made.p_body.tabs[0]!.cells).toEqual({ A1: { v: "Name" }, B1: { v: "UT1" }, A2: { v: "Aarav" }, B2: { v: 18 } });
  });

  it("refuses a file that is not an Excel or CSV upload, or one a colleague shared, before fetching anything", async () => {
    upload("application/vnd.ms-excel");
    const { bucket } = storage();
    expect(await makeSheetFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.notSheet });
    upload(XLSX, "view");
    expect(await makeSheetFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.notYourUpload });
    upload(XLSX, "own", { deleted_at: "2026-11-01T10:00:00Z" });
    expect(await makeSheetFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: words.refusals.deleted, reason: "deleted" });
    expect(bucket.download).not.toHaveBeenCalled();
  });

  it("says in words when the file cannot be read as an Excel file", async () => {
    const supabase = upload();
    storage({ download: vi.fn(async () => ({ data: new Blob(["not an Excel file"]), error: null })) });
    expect(await makeSheetFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.unreadable });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
  });
});

describe("makeDeckFromUpload", () => {
  const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const PICTURE = id(40);
  const upload = (contentType = PPTX, access = "own", over: Record<string, unknown> = {}) =>
    setup({
      "workspace_documents.select": {
        data: {
          id: DOC,
          school_id: SCHOOL,
          title: "PTM slides",
          kind: "upload",
          is_template: false,
          owner_id: USER,
          version_no: 0,
          locked_by: null,
          locked_until: null,
          deleted_at: null,
          file_id: id(20),
        },
      },
      "rpc.document_access": { data: access },
      "document_shares.select": { data: [] },
      "document_comments.select": { data: [] },
      "files.select": { data: { id: id(20), original_name: "PTM slides.pptx", content_type: contentType, size_bytes: 90000, storage_path: `${SCHOOL}/uploads/${USER}/${id(20)}.pptx` } },
      "staff.select": { data: [] },
      "rpc.record_upload": { data: id(41) },
      "rpc.create_document": { data: id(32) },
      ...over,
    });
  /** The fixture's PTM deck as Rahat's own PowerPoint download, its science fair slide with a picture. */
  const powerPointFile = async () => {
    const deck = ptmDeck();
    const withPicture: Deck = {
      ...deck,
      slides: deck.slides.map((s) => (s.id === "fair" ? { ...s, boxes: s.boxes.map((b) => (b.kind === "picture" ? { ...b, file: PICTURE, iw: 40, ih: 30 } : b)) } : s)),
    };
    const png = new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: "#0a0" } }).png().toBuffer());
    const bytes = await deckPowerPoint(withPicture, {
      font: "carlito",
      headingColour: null,
      brand: { name: "Sunrise School", logo: null },
      title: "PTM slides",
      pictures: new Map([[PICTURE, { bytes: png, type: "image/png" as const }]]),
    });
    return new Blob([new Uint8Array(bytes)]);
  };
  type Made = { p_body: Deck } & Record<string, unknown>;

  it("reads the person's own PowerPoint upload, keeps its picture as their upload, and saves a new presentation with the original beside it", async () => {
    const supabase = upload();
    const file = await powerPointFile();
    const upload_ = vi.fn(async () => ({ data: {}, error: null }));
    const { bucket } = storage({ download: vi.fn(async () => ({ data: file, error: null })), upload: upload_ });
    const result = await makeDeckFromUpload("sunrise", { documentId: DOC });
    expect(result).toMatchObject({ ok: true, value: { documentId: id(32), report: { picturesLeftOut: 0, slidesLeftOut: 0 } } });
    expect(bucket.download).toHaveBeenCalledWith(`${SCHOOL}/uploads/${USER}/${id(20)}.pptx`);

    // The picture: kept once in the person's own folder, recorded with the fingerprint of the bytes kept.
    expect(upload_).toHaveBeenCalledTimes(1);
    const [path, kept, options] = upload_.mock.calls[0] as unknown as [string, Uint8Array, { contentType: string }];
    const fileId = path.match(new RegExp(`^${SCHOOL}/uploads/${USER}/([0-9a-f-]{36})\\.jpg$`))?.[1];
    expect(fileId).toBeTruthy();
    // An opaque picture is kept as a JPEG (lib/slides/import-pictures.ts).
    expect(options).toMatchObject({ contentType: "image/jpeg" });
    expect(supabase.callsFor("rpc.record_upload")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_file_id: fileId,
      p_original_name: "PTM slides picture 1.jpg",
      p_sha256: createHash("sha256").update(kept).digest("hex"),
    });

    // The presentation: a deck in the school's look, made from the upload, the picture on its slide.
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as Made;
    expect(made).toMatchObject({ p_school_id: SCHOOL, p_kind: "slides", p_title: "PTM slides", p_file_id: id(20), p_is_template: false });
    expect(made.p_body.theme).toBe("school");
    expect(made.p_body.slides).toHaveLength(ptmDeck().slides.length);
    const fair = made.p_body.slides.find((s) => s.boxes.some((b) => b.kind === "picture"));
    expect(fair?.boxes.find((b) => b.kind === "picture")).toMatchObject({ file: fileId, iw: 40, ih: 30 });
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
  });

  it("leaves out a picture that could not be kept, says so, and still makes the presentation", async () => {
    const supabase = upload();
    const file = await powerPointFile();
    storage({ download: vi.fn(async () => ({ data: file, error: null })), upload: vi.fn(async () => ({ data: null, error: { message: "storage down" } })) });
    expect(await makeDeckFromUpload("sunrise", { documentId: DOC })).toMatchObject({ ok: true, value: { documentId: id(32), report: { picturesLeftOut: 1 } } });
    expect(supabase.callsFor("rpc.record_upload")).toHaveLength(0);
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as Made;
    expect(made.p_body.slides.flatMap((s) => s.boxes).some((b) => b.kind === "picture" && "file" in b && b.file)).toBe(false);
  });

  it("takes a kept picture back out of the store when its record fails, so no bytes stay with no record", async () => {
    const supabase = upload(PPTX, "own", { "rpc.record_upload": { error: { hint: "documents_file" } } });
    const file = await powerPointFile();
    const upload_ = vi.fn(async () => ({ data: {}, error: null }));
    const remove = vi.fn(async () => ({ data: [], error: null }));
    storage({ download: vi.fn(async () => ({ data: file, error: null })), upload: upload_, remove });
    expect(await makeDeckFromUpload("sunrise", { documentId: DOC })).toMatchObject({ ok: true, value: { documentId: id(32), report: { picturesLeftOut: 1 } } });
    const [path] = upload_.mock.calls[0] as unknown as [string];
    expect(remove).toHaveBeenCalledWith([path]);
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as Made;
    expect(made.p_body.slides.flatMap((s) => s.boxes).some((b) => b.kind === "picture" && "file" in b && b.file)).toBe(false);
  });

  it("refuses a file that is not a PowerPoint upload, or one a colleague shared, before fetching anything", async () => {
    upload("application/vnd.ms-powerpoint");
    const { bucket } = storage();
    expect(await makeDeckFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.notPowerPoint });
    upload(PPTX, "view");
    expect(await makeDeckFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.notYourUpload });
    expect(bucket.download).not.toHaveBeenCalled();
  });

  it("says in words when the file cannot be read as a PowerPoint file, keeping nothing", async () => {
    const supabase = upload();
    const upload_ = vi.fn();
    storage({ download: vi.fn(async () => ({ data: new Blob(["not a PowerPoint file"]), error: null })), upload: upload_ });
    expect(await makeDeckFromUpload("sunrise", { documentId: DOC })).toEqual({ ok: false, error: FILE_WORDS.unreadable });
    expect(upload_).not.toHaveBeenCalled();
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
  });
});

describe("the school's slide template", () => {
  const TEMPLATE = id(50);
  const SHEET = id(51);
  // The fixture's deck, its attendance chart copied from the principal's own sheet.
  const deck = (): Deck => {
    const d = ptmDeck();
    const slides = d.slides.filter((s) => s.boxes.every((b) => b.kind !== "picture" || "file" in b));
    return {
      ...d,
      slides: slides.map((s) => ({ ...s, boxes: s.boxes.map((b) => (b.kind === "chart" && b.chart ? { ...b, from: { document: SHEET, tab: "t1", chart: "c1" } } : b)) })),
    };
  };

  it("starts a new presentation from a copy of the template's newest version, under its title, in the person's own Workspace", async () => {
    const supabase = setup({
      "rpc.school_slides_template": { data: [{ document_id: TEMPLATE, title: "Dev School slides", body: deck() }] },
      "rpc.create_document": { data: id(33) },
    });
    expect(await createWorkspaceDeckFromSchoolTemplate("sunrise")).toEqual({ ok: true, value: id(33) });
    const made = supabase.callsFor("rpc.create_document")[0]!.args[0] as { p_body: Deck } & Record<string, unknown>;
    expect(made).toMatchObject({ p_school_id: SCHOOL, p_kind: "slides", p_title: "Dev School slides" });
    expect(made.p_body.slides.map((s) => s.id)).toEqual(deck().slides.map((s) => s.id));
    // A chart keeps its numbers, not the link to a sheet the member of staff can't open.
    const charts = made.p_body.slides.flatMap((s) => s.boxes).filter((b) => b.kind === "chart" && b.chart);
    expect(charts.length).toBeGreaterThan(0);
    expect(charts.every((b) => b.kind === "chart" && b.from === undefined)).toBe(true);
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.created", payload: { slides: true, from_school_template: TEMPLATE } });
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
  });

  it("says in words when the template is gone, or is not a presentation, and makes nothing", async () => {
    let supabase = setup({ "rpc.school_slides_template": { data: [] } });
    expect(await createWorkspaceDeckFromSchoolTemplate("sunrise")).toEqual({ ok: false, error: words.noSlidesTemplate });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
    supabase = setup({ "rpc.school_slides_template": { data: [{ document_id: TEMPLATE, title: "Odd", body: { type: "doc", content: [] } }] } });
    expect(await createWorkspaceDeckFromSchoolTemplate("sunrise")).toEqual({ ok: false, error: words.noSlidesTemplate });
    expect(supabase.callsFor("rpc.create_document")).toHaveLength(0);
  });

  it("makes one of the person's presentations the template, and puts the database's refusals into words", async () => {
    const supabase = setup({ "rpc.set_school_slides_template": { data: null } });
    expect(await setSchoolSlidesTemplateTo("sunrise", { documentId: DOC, on: true })).toEqual({ ok: true, value: null });
    expect(supabase.callsFor("rpc.set_school_slides_template")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_document: DOC });
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.slides_template_set", entity_id: DOC });
    setup({ "rpc.set_school_slides_template": { error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await setSchoolSlidesTemplateTo("sunrise", { documentId: DOC, on: true })).toEqual({ ok: false, error: words.slidesTemplateNotAllowed, reason: "not_admin" });
    setup({ "rpc.set_school_slides_template": { error: { code: "23514", hint: "documents_kind" } } });
    expect(await setSchoolSlidesTemplateTo("sunrise", { documentId: DOC, on: true })).toEqual({ ok: false, error: words.slidesTemplateNotYours, reason: "kind" });
    expect(await setSchoolSlidesTemplateTo("sunrise", { documentId: "../x", on: true })).toEqual({ ok: false, error: words.gone });
  });

  it("stops using it only while it is still this presentation, so a newer choice stays", async () => {
    let supabase = setup({ "document_settings.select": { data: { slides_template_id: DOC } }, "rpc.set_school_slides_template": { data: null } });
    expect(await setSchoolSlidesTemplateTo("sunrise", { documentId: DOC, on: false })).toEqual({ ok: true, value: null });
    expect(supabase.callsFor("rpc.set_school_slides_template")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_document: null });
    supabase = setup({ "document_settings.select": { data: { slides_template_id: TEMPLATE } }, "rpc.set_school_slides_template": { data: null } });
    expect(await setSchoolSlidesTemplateTo("sunrise", { documentId: DOC, on: false })).toEqual({ ok: true, value: null });
    expect(supabase.callsFor("rpc.set_school_slides_template")).toHaveLength(0);
  });
});

describe("Make certificate, for a certificate a family asked for", () => {
  const LAYOUT = id(60);
  const STUDENT = id(61);
  const REQUEST = id(64);
  const rw = CERTIFICATE_REQUEST_WORDS;
  const PAGE = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "This is to certify that " }, { type: "field", attrs: { key: "child.name", label: "" } }] }] };
  const REQUESTS = { data: [{ id: REQUEST, student_id: STUDENT, child_name: "Zoya Khan", certificate: "Bonafide certificate", purpose: "her passport" }] };
  const office = (over: MockResponses = {}) =>
    setup({
      "rpc.certificate_requests_for_office": REQUESTS,
      "document_layouts.select": {
        data: { id: LAYOUT, name: "Bonafide certificate", status: "active", source: "example", made_at: "2026-11-03T08:00:00Z", activated_at: "2026-11-03T08:10:00Z", retired_at: null, kind: "certificate", body: PAGE, example_file_id: id(63), unplaced: [] },
      },
      "rpc.make_requested_certificate": { data: id(41) },
      ...over,
    });
  const made = (s: ReturnType<typeof setup>) => s.callsFor("rpc.make_requested_certificate").map((c) => c.args[0] as Record<string, unknown>);

  it("makes Zoya's bonafide certificate from the school's own, her details filled in, for the request's child and no other", async () => {
    mockRecords.child.mockResolvedValueOnce({ values: { "child.name": "Zoya Khan" }, lists: { subjects: [], assessments: [], areas: [] } });
    const supabase = office();
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: LAYOUT })).toEqual({ ok: true, value: id(41) });
    expect(mockRecords.child).toHaveBeenCalledWith(supabase, SCHOOL, expect.objectContaining({ studentId: STUDENT }));
    expect(made(supabase)).toHaveLength(1);
    expect(made(supabase)[0]).toMatchObject({ p_request: REQUEST, p_layout: LAYOUT, p_title: "Bonafide certificate, Zoya Khan", p_instead_of: null });
    expect(JSON.stringify(made(supabase)[0]!.p_body)).toContain("This is to certify that Zoya Khan");
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ action: "document.created", payload: { from_school_document: LAYOUT, student_id: STUDENT, certificate_request: REQUEST } });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${STUDENT}`);
  });

  // Part 60's review of #1822: such a page took the school's session today, not the last one of a child who has left.
  it("makes the school's own even when its page leaves the child's name as a blank line, named after Zoya and filled from her own records", async () => {
    mockRecords.child.mockResolvedValueOnce({ values: { "card.session": "2025-26" }, lists: { subjects: [], assessments: [], areas: [] } });
    const page = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Awarded to ____ in " }, { type: "field", attrs: { key: "card.session", label: "" } }] }] };
    const supabase = office({
      "document_layouts.select": {
        data: { id: LAYOUT, name: "Sports certificate", status: "active", source: "example", made_at: "2026-11-03T08:00:00Z", activated_at: "2026-11-03T08:10:00Z", retired_at: null, kind: "certificate", body: page, example_file_id: id(63), unplaced: [] },
      },
    });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: LAYOUT })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)[0]).toMatchObject({ p_layout: LAYOUT, p_title: "Sports certificate, Zoya Khan" });
    expect(mockRecords.child).toHaveBeenCalledWith(supabase, SCHOOL, expect.objectContaining({ studentId: STUDENT }));
    expect(mockRecords.school).not.toHaveBeenCalled();
    expect(JSON.stringify(made(supabase)[0]!.p_body)).toContain("Awarded to ____ in 2025-26");
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ payload: { from_school_document: LAYOUT, student_id: STUDENT, certificate_request: REQUEST } });
  });

  // Part 60's second review of #1822: she has no records of her own until she has a place in a Section.
  it("makes Anaya's sports certificate from the school's records when she is admitted but not yet placed in a Section, and refuses one that names her", async () => {
    mockRecords.child.mockResolvedValueOnce(null);
    mockRecords.school.mockResolvedValueOnce({ values: { "card.today": "7 December 2026" }, lists: { subjects: [], assessments: [], areas: [] } });
    const page = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Awarded to ____ on " }, { type: "field", attrs: { key: "card.today", label: "" } }] }] };
    let supabase = office({
      "rpc.certificate_requests_for_office": { data: [{ ...REQUESTS.data[0]!, child_name: "Anaya Rao", certificate: "Sports certificate" }] },
      "document_layouts.select": {
        data: { id: LAYOUT, name: "Sports certificate", status: "active", source: "example", made_at: "2026-11-03T08:00:00Z", activated_at: "2026-11-03T08:10:00Z", retired_at: null, kind: "certificate", body: page, example_file_id: id(63), unplaced: [] },
      },
    });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: LAYOUT })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)[0]).toMatchObject({ p_title: "Sports certificate, Anaya Rao" });
    expect(JSON.stringify(made(supabase)[0]!.p_body)).toContain("Awarded to ____ on 7 December 2026");
    mockRecords.child.mockResolvedValueOnce(null);
    supabase = office();
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: LAYOUT })).toMatchObject({ ok: false, error: words.format.noPlace });
    // Read once, for the page above: this one never falls back on them and leaves her name empty.
    expect(mockRecords.school).toHaveBeenCalledTimes(1);
    expect(made(supabase)).toEqual([]);
  });

  it("starts a blank page named after the certificate and the child when the school has none by that name", async () => {
    const supabase = office();
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: null, insteadOf: id(40) })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)).toEqual([{ p_request: REQUEST, p_layout: null, p_title: "Bonafide certificate, Zoya Khan", p_body: null, p_instead_of: id(40) }]);
  });

  it("names the page after the certificate alone when it and Zoya's name together are too long for a title", async () => {
    const long = `Certificate ${"of participation ".repeat(10)}in the year 2026`;
    const asked = { data: [{ ...REQUESTS.data[0]!, certificate: long }] };
    let supabase = office({ "rpc.certificate_requests_for_office": asked });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: null })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)[0]).toMatchObject({ p_title: long });
    // And from the school's own whose page names no record of hers.
    mockRecords.child.mockResolvedValueOnce({ values: {}, lists: { subjects: [], assessments: [], areas: [] } });
    supabase = office({
      "rpc.certificate_requests_for_office": asked,
      "document_layouts.select": {
        data: { id: LAYOUT, name: long, status: "active", source: "example", made_at: "2026-11-03T08:00:00Z", activated_at: "2026-11-03T08:10:00Z", retired_at: null, kind: "certificate", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Awarded to ____" }] }] }, example_file_id: id(63), unplaced: [] },
      },
    });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: LAYOUT })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)[0]).toMatchObject({ p_title: long });
  });

  it("replaces no certificate the office's page didn't show: without one named, the database is told of none", async () => {
    const supabase = office({ "rpc.certificate_requests_for_office": { data: [{ ...REQUESTS.data[0]!, document_id: id(40), document_state: "making", made_by_name: "Mrs Iyer" }] } });
    await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: null });
    expect(made(supabase)[0]).toMatchObject({ p_instead_of: null });
  });

  it("makes nothing for a request that is closed or not the school's, and says when a colleague started it first", async () => {
    let supabase = office({ "rpc.certificate_requests_for_office": { data: [] } });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: null })).toMatchObject({ ok: false, error: rw.errors.certificate_closed });
    expect(await makeRequestedCertificate("sunrise", { requestId: "nope", layoutId: null })).toMatchObject({ ok: false, error: rw.errors.certificate_closed });
    expect(made(supabase)).toEqual([]);
    supabase = office({ "rpc.make_requested_certificate": { error: { message: "refused", hint: "certificate_started" } } });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: null })).toMatchObject({ ok: false, error: rw.errors.certificate_started });
    expect(supabase.callsFor("events")).toEqual([]);
    office({ "rpc.certificate_requests_for_office": { error: { message: "down" } } });
    expect(await makeRequestedCertificate("sunrise", { requestId: REQUEST, layoutId: null })).toMatchObject({ ok: false, reason: "try_again" });
  });
});

describe("New document from one of the school's documents", () => {
  const LAYOUT = id(60);
  const STUDENT = id(61);
  const TERM = id(62);
  const chip = (key: string) => ({ type: "field", attrs: { key, label: "" } });
  const para = (...content: unknown[]) => ({ type: "paragraph", attrs: { id: null, textAlign: null }, content });
  const text = (t: string) => ({ type: "text", text: t });
  const italic = (t: string) => ({ type: "text", text: t, marks: [{ type: "italic" }] });
  const CERTIFICATE = { type: "doc", content: [para(text("This is to certify that "), chip("child.name"), text(", born "), chip("child.date_of_birth"), text(". No. "), chip("card.number"))] };
  const CIRCULAR = { type: "doc", content: [para(text("Date: "), chip("card.today"), text(" "), chip("card.principal"))] };
  const TC = { type: "doc", content: [para(chip("child.name"), text(" attended "), chip("attendance.present"))] };
  const records = (values: Record<string, string | null>) => ({ values, lists: { subjects: [], assessments: [], areas: [] } });
  const layout = (body: unknown, over: Record<string, unknown> = {}) =>
    setup({
      "document_layouts.select": {
        data: {
          id: LAYOUT,
          name: "Bonafide certificate",
          status: "active",
          source: "example",
          made_at: "2026-11-03T08:00:00Z",
          activated_at: "2026-11-03T08:10:00Z",
          retired_at: null,
          kind: "certificate",
          body,
          example_file_id: id(63),
          unplaced: [],
          ...over,
        },
      },
      "rpc.create_document_from_layout": { data: id(41) },
    });
  const made = (s: ReturnType<typeof setup>) => s.callsFor("rpc.create_document_from_layout").map((c) => c.args[0] as Record<string, unknown>);

  it("fills a certificate for the child chosen, as they stand today, and keeps it in the person's own Workspace, remembering both for Issue", async () => {
    // A date of birth the access rule keeps from this teacher comes back empty.
    mockRecords.child.mockResolvedValueOnce(records({ "child.name": "Aarav Test", "child.date_of_birth": null }));
    const supabase = layout(CERTIFICATE);
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toEqual({ ok: true, value: id(41) });
    expect(mockRecords.child).toHaveBeenCalledWith(supabase, SCHOOL, { studentId: STUDENT, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(mockRecords.card).not.toHaveBeenCalled();
    expect(made(supabase)).toEqual([
      {
        p_school_id: SCHOOL,
        p_layout: LAYOUT,
        p_student: STUDENT,
        p_title: "Bonafide certificate, Aarav Test",
        p_body: {
          type: "doc",
          // The editor's schema joins words that sit side by side, as a save would.
          // The number stays a chip, for Issue to fill (pull request 10).
          content: [
            para(
              text("This is to certify that Aarav Test, born "),
              italic("No record yet"),
              text(". No. "),
              { type: "field", attrs: { key: "card.number", label: "Number, given when issued" } },
            ),
          ],
        },
      },
    ]);
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({
      action: "document.created",
      payload: { from_school_document: LAYOUT, student_id: STUDENT },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]/workspace", "layout");
  });

  it("fills a page naming no child with the school's records, without asking for one", async () => {
    mockRecords.school.mockResolvedValueOnce(records({ "card.today": "3 November 2026", "card.principal": "Priya Sharma" }));
    const supabase = layout(CIRCULAR, { kind: "circular", name: "Winter uniform circular" });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT })).toEqual({ ok: true, value: id(41) });
    expect(made(supabase)[0]).toMatchObject({
      p_student: null,
      p_title: "Winter uniform circular",
      p_body: { type: "doc", content: [para(text("Date: 3 November 2026 Priya Sharma"))] },
    });
    expect(mockRecords.child).not.toHaveBeenCalled();
    expect(supabase.callsFor("events")[0]!.args[0]).toMatchObject({ payload: { from_school_document: LAYOUT } });
  });

  it("reads a term's records when the page names them, and asks for the term first", async () => {
    let supabase = layout(TC, { name: "Transfer certificate" });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toMatchObject({ ok: false, error: words.format.term });
    expect(made(supabase)).toEqual([]);
    mockRecords.card.mockResolvedValueOnce(records({ "child.name": "Aarav Test", "attendance.present": "180" }));
    supabase = layout(TC, { name: "Transfer certificate" });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT, termId: TERM })).toEqual({ ok: true, value: id(41) });
    expect(mockRecords.card).toHaveBeenCalledWith(supabase, SCHOOL, expect.objectContaining({ studentId: STUDENT, termId: TERM }));
    expect(made(supabase)[0]).toMatchObject({ p_title: "Transfer certificate, Aarav Test" });
  });

  it("makes nothing from a draft, a document no longer in use, or without the child its page names", async () => {
    let supabase = layout(CERTIFICATE, { status: "draft", activated_at: null });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toMatchObject({ ok: false, error: words.format.gone });
    supabase = setup({ "document_layouts.select": { data: null } });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toMatchObject({ ok: false, error: words.format.gone });
    supabase = layout(CERTIFICATE);
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT })).toMatchObject({ ok: false, error: words.format.child });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: "../x", studentId: STUDENT })).toMatchObject({ ok: false, error: words.format.gone });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: "nope" })).toMatchObject({ ok: false, error: words.format.childGone });
    expect(made(supabase)).toEqual([]);
    expect(mockRecords.child).not.toHaveBeenCalled();
  });

  it("says so when the child has no place, and \"couldn't reach\" when a read fails", async () => {
    mockRecords.child.mockResolvedValueOnce(null);
    let supabase = layout(CERTIFICATE);
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toMatchObject({ ok: false, error: words.format.noPlace });
    mockRecords.child.mockRejectedValueOnce(new Error("down"));
    supabase = layout(CERTIFICATE);
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toMatchObject({ ok: false, reason: "try_again" });
    supabase = setup({ "document_layouts.select": { error: { message: "down" } } });
    expect(await createWorkspaceDocumentFromFormat("sunrise", { layoutId: LAYOUT, studentId: STUDENT })).toMatchObject({ ok: false, reason: "try_again" });
    expect(made(supabase)).toEqual([]);
  });

  it("finds children by name for any member of staff, each with where they are today", async () => {
    setup();
    mockSearchChildren.mockResolvedValueOnce({
      children: [
        { id: STUDENT, name: "Aarav Test", admissionNo: "DEV-001", place: { kind: "in", label: "4-A" } },
        { id: id(64), name: "Ishaan Test", admissionNo: null, place: { kind: "never" } },
      ],
      more: false,
    });
    expect(await workspaceChildSearch("sunrise", { q: "Aa" })).toEqual({
      ok: true,
      children: [
        { id: STUDENT, name: "Aarav Test", admissionNo: "DEV-001", where: "4-A" },
        { id: id(64), name: "Ishaan Test", admissionNo: null, where: "Not placed yet" },
      ],
      more: false,
    });
    expect(await workspaceChildSearch("sunrise", { q: "A" })).toEqual({ ok: true, children: [], more: false });
    expect(mockSearchChildren).toHaveBeenCalledTimes(1);
  });
});
