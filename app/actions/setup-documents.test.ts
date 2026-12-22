import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * School set-up › Documents' actions with Supabase mocked, and the admin gate
 * too (its rules are lib/school/admin-action.test.ts's). Here: a logo stored
 * in the school's logos folder and recorded by the service role, the checks
 * before saving, what set_document_settings() is sent, both logos checked
 * as in the school's logos folder, a stage's grades (#512) and what
 * set_grade_bands() is sent, the ledger, and each refusal in words. The
 * database's own rules (only the admin; a prefix fixed once anything is
 * issued; the logo one of the school's pictures; a sound list of grades) are
 * the RLS suite's.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, admin, mockUpload, mockDownload } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  admin: { current: null as unknown },
  mockUpload: vi.fn(),
  mockDownload: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.current }));

import { clearSchoolSlidesTemplate, saveDocumentLook, saveGradeBands, saveSlidesHeadingColour, uploadDocumentLogo } from "./setup-documents";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const STAFF = "staff-admin";
const LOGO = "11111111-0000-4000-8000-000000000001";
const BOARD = "11111111-0000-4000-8000-000000000002";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function adminWith(responses: MockResponses = {}) {
  const db = createMockSupabase({ responses });
  admin.current = {
    from: db.from,
    rpc: db.rpc,
    storage: { from: (bucket: string) => ({ upload: (...a: unknown[]) => mockUpload(bucket, ...a), download: (path: string) => mockDownload(bucket, path) }) },
  };
  return db;
}

async function logoFile(type = "image/png", name = "crest.png") {
  const bytes = await sharp({ create: { width: 1200, height: 600, channels: 4, background: { r: 120, g: 20, b: 40, alpha: 0 } } }).png().toBuffer();
  const form = new FormData();
  form.set("logo", new File([new Uint8Array(bytes)], name, { type }));
  return form;
}

const look = (over: Record<string, unknown> = {}) => ({
  preset: "two_logos",
  name: "DPS Rohini",
  lines: ["Sector 4, Rohini", "", ""],
  logoFileId: LOGO,
  boardLogoFileId: BOARD,
  font: "carlito",
  prefix: "dpsr",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockUpload.mockResolvedValue({ data: {}, error: null });
  mockDownload.mockResolvedValue({ data: new Blob([Buffer.from("png")]), error: null });
});

describe("uploadDocumentLogo", () => {
  it("is the admin's alone", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await uploadDocumentLogo("sunrise", await logoFile())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("stores the logo, made ready, in the school's logos folder and records it as the admin's file", async () => {
    setup();
    const db = adminWith({ "rpc.record_server_file": { data: LOGO, error: null } });
    const got = await uploadDocumentLogo("sunrise", await logoFile());
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.src).toMatch(/^data:image\/png;base64,/);
    const [bucket, path, bytes, options] = mockUpload.mock.calls[0]!;
    expect(bucket).toBe("workspace-files");
    expect(path).toBe(`${SCHOOL}/logos/${got.fileId}.png`);
    expect(options).toEqual({ contentType: "image/png", upsert: false });
    expect((await sharp(bytes as Buffer).metadata()).width).toBe(800);
    const record = db.calls.find((c) => c.table === "rpc.record_server_file")!.args[0] as Record<string, unknown>;
    expect(record).toMatchObject({
      p_school_id: SCHOOL,
      p_file_id: got.fileId,
      p_storage_path: path,
      p_content_type: "image/png",
      p_original_name: "crest.png",
      p_uploaded_by: "admin-user",
    });
    expect(record.p_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses another kind of file or a picture it cannot read, in words, storing nothing", async () => {
    setup();
    adminWith();
    expect(await uploadDocumentLogo("sunrise", await logoFile("image/svg+xml", "crest.svg"))).toEqual({
      ok: false,
      error: "The logo must be a PNG, JPEG or WebP picture.",
      field: "logo",
    });
    const junk = new FormData();
    junk.set("logo", new File([new TextEncoder().encode("not a picture")], "x.png", { type: "image/png" }));
    expect(await uploadDocumentLogo("sunrise", junk)).toMatchObject({ ok: false, error: "Rahat couldn't read that picture. Try saving it again as a PNG." });
    expect(await uploadDocumentLogo("sunrise", new FormData())).toMatchObject({ ok: false, field: "logo" });
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("says try again when storing or recording fails", async () => {
    setup();
    adminWith();
    mockUpload.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await uploadDocumentLogo("sunrise", await logoFile())).toEqual({ ok: false, error: TRY_AGAIN });
    mockUpload.mockResolvedValue({ data: {}, error: null });
    adminWith({ "rpc.record_server_file": { data: null, error: { message: "down" } } });
    expect(await uploadDocumentLogo("sunrise", await logoFile())).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("saveDocumentLook", () => {
  const MISSING = { data: null, error: { name: "StorageApiError", status: 400, statusCode: "404", message: "Object not found" } };
  /** Only these files are in the logos folder. */
  const logosAre = (...ids: string[]) =>
    mockDownload.mockImplementation(async (_bucket: string, path: string) =>
      ids.some((id) => path === `${SCHOOL}/logos/${id}.png`) ? { data: new Blob([Buffer.from("png")]), error: null } : MISSING,
    );

  it("saves the letterhead, logo, font and prefix in one call, with both logos checked first", async () => {
    const supabase = setup({ "rpc.set_document_settings": { data: null, error: null } });
    const db = adminWith();
    logosAre(LOGO, BOARD);
    expect(await saveDocumentLook("sunrise", look())).toEqual({ ok: true });
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/logos/${LOGO}.png`);
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", `${SCHOOL}/logos/${BOARD}.png`);
    // The secret key never reads the files table, which it has no grant on.
    expect(db.callsFor("files")).toEqual([]);
    expect(supabase.calls.find((c) => c.table === "rpc.set_document_settings")!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_number_prefix: "DPSR",
      p_font: "carlito",
      p_logo_file_id: LOGO,
      p_letterhead: { v: 1, preset: "two_logos", name: "DPS Rohini", lines: ["Sector 4, Rohini"], boardLogoFileId: BOARD },
    });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, {
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "document_settings",
      entityId: SCHOOL,
      action: "document_settings.updated",
      payload: { preset: "two_logos", font: "carlito", prefix: "DPSR", logo: true },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/workspace", "layout");
  });

  it("saves no prefix and no logo as empty", async () => {
    const supabase = setup({ "rpc.set_document_settings": { data: null, error: null } });
    adminWith();
    expect(await saveDocumentLook("sunrise", look({ prefix: "", logoFileId: null, boardLogoFileId: null, preset: "centred" }))).toEqual({ ok: true });
    expect(supabase.calls.find((c) => c.table === "rpc.set_document_settings")!.args[0]).toMatchObject({ p_number_prefix: null, p_logo_file_id: undefined });
  });

  it("refuses, naming the field, what the checks catch before anything is sent", async () => {
    const supabase = setup();
    adminWith();
    expect(await saveDocumentLook("sunrise", look({ preset: "fancy" }))).toMatchObject({ ok: false, field: "preset" });
    expect(await saveDocumentLook("sunrise", look({ name: "x".repeat(121) }))).toMatchObject({ ok: false, field: "name", error: "The name can be up to 120 characters." });
    expect(await saveDocumentLook("sunrise", look({ lines: ["a", "b", "c", "d"] }))).toMatchObject({ ok: false, field: "lines" });
    expect(await saveDocumentLook("sunrise", look({ font: "comic" }))).toMatchObject({ ok: false, field: "font" });
    expect(await saveDocumentLook("sunrise", look({ prefix: "D-P" }))).toMatchObject({ ok: false, field: "prefix" });
    expect(await saveDocumentLook("sunrise", look({ logoFileId: "../x" }))).toMatchObject({ ok: false, field: "logo" });
    expect(supabase.calls.some((c) => c.table === "rpc.set_document_settings")).toBe(false);
  });

  it("refuses a logo that is not in the school's logos folder, naming which", async () => {
    const supabase = setup();
    adminWith();
    logosAre(LOGO);
    expect(await saveDocumentLook("sunrise", look())).toEqual({ ok: false, error: "That logo is not there any more. Upload it again.", field: "boardLogo" });
    logosAre(BOARD);
    expect(await saveDocumentLook("sunrise", look())).toEqual({ ok: false, error: "That logo is not there any more. Upload it again.", field: "logo" });
    expect(supabase.calls.some((c) => c.table === "rpc.set_document_settings")).toBe(false);
  });

  it("says try again when the logos cannot be checked", async () => {
    const supabase = setup();
    adminWith();
    mockDownload.mockResolvedValue({ data: null, error: { name: "StorageUnknownError", message: "fetch failed", originalError: { status: 503 } } });
    expect(await saveDocumentLook("sunrise", look())).toEqual({ ok: false, error: TRY_AGAIN });
    expect(supabase.calls.some((c) => c.table === "rpc.set_document_settings")).toBe(false);
  });

  it("puts the database's refusals into words: a prefix fixed by what was issued, a logo not the school's", async () => {
    setup({
      "rpc.set_document_settings": {
        data: null,
        error: { code: "23514", hint: "documents_settings", message: "the number prefix is fixed once documents have been issued with it" },
      },
    });
    adminWith();
    expect(await saveDocumentLook("sunrise", look())).toEqual({
      ok: false,
      error: "The prefix can't change now: your school has issued documents with it.",
      field: "prefix",
    });
    setup({ "rpc.set_document_settings": { data: null, error: { code: "23514", hint: "documents_settings", message: "a prefix is 2 to 10 ..." } } });
    expect(await saveDocumentLook("sunrise", look())).toMatchObject({ ok: false, field: "logo" });
    setup({ "rpc.set_document_settings": { data: null, error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await saveDocumentLook("sunrise", look())).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "rpc.set_document_settings": { data: null, error: { code: "08006", message: "down" } } });
    expect(await saveDocumentLook("sunrise", look())).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("saveSlidesHeadingColour", () => {
  const COLOUR_ERROR = "Choose one of the colours, or another colour.";

  it("saves the colour of titles in the school's own slide theme, in capitals, or none for Rahat's navy", async () => {
    let supabase = setup({ "rpc.set_slides_heading_colour": { data: null, error: null } });
    expect(await saveSlidesHeadingColour("sunrise", { colour: "#7a1f2b" })).toEqual({ ok: true });
    expect(supabase.calls.find((c) => c.table === "rpc.set_slides_heading_colour")!.args[0]).toEqual({ p_school_id: SCHOOL, p_colour: "#7A1F2B" });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, {
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "document_settings",
      entityId: SCHOOL,
      action: "document_settings.slides_heading_colour",
      payload: { colour: "#7A1F2B" },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/workspace", "layout");
    supabase = setup({ "rpc.set_slides_heading_colour": { data: null, error: null } });
    expect(await saveSlidesHeadingColour("sunrise", { colour: null })).toEqual({ ok: true });
    expect(supabase.calls.find((c) => c.table === "rpc.set_slides_heading_colour")!.args[0]).toEqual({ p_school_id: SCHOOL, p_colour: null });
  });

  it("refuses anything but a colour written #RRGGBB before sending it", async () => {
    const supabase = setup();
    for (const colour of ["red", "#7A1F2", "#7A1F2BFF", 7, undefined]) {
      expect(await saveSlidesHeadingColour("sunrise", { colour })).toEqual({ ok: false, error: COLOUR_ERROR });
    }
    expect(supabase.callsFor("rpc.set_slides_heading_colour")).toEqual([]);
  });

  it("is the admin's alone, and puts the database's refusals into words", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await saveSlidesHeadingColour("sunrise", { colour: "#7A1F2B" })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "rpc.set_slides_heading_colour": { data: null, error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await saveSlidesHeadingColour("sunrise", { colour: "#7A1F2B" })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "rpc.set_slides_heading_colour": { data: null, error: { code: "08006", message: "down" } } });
    expect(await saveSlidesHeadingColour("sunrise", { colour: "#7A1F2B" })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("saveGradeBands", () => {
  const OWN = [
    { grade: "A+", from: 90 },
    { grade: "A", from: 75 },
    { grade: "B", from: 50 },
    { grade: "C", from: 0 },
  ];
  const CBSE = [
    { grade: "A1", from: 91 },
    { grade: "A2", from: 81 },
    { grade: "B1", from: 71 },
    { grade: "B2", from: 61 },
    { grade: "C1", from: 51 },
    { grade: "C2", from: 41 },
    { grade: "D", from: 33 },
    { grade: "E", from: 0 },
  ];
  const grades = documentsCopy().cards.grades;

  it("saves the admin's grades for Classes 3 to 5's card, trimmed and as numbers, and says so in the ledger", async () => {
    const supabase = setup({ "rpc.set_grade_bands": { data: null, error: null } });
    const typed = [
      { grade: " A+ ", from: "90" },
      { grade: "A", from: 75 },
      { grade: "B", from: " 50 " },
      { grade: "C", from: 0 },
    ];
    expect(await saveGradeBands("sunrise", { stage: "preparatory", bands: typed })).toEqual({ ok: true, own: true });
    expect(supabase.callsFor("rpc.set_grade_bands")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_stage: "preparatory", p_bands: OWN });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, {
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "document_settings",
      entityId: SCHOOL,
      action: "document_settings.grade_bands",
      payload: { stage: "preparatory", bands: OWN },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/admin", "layout");
  });

  it("puts CBSE's grades back for a stage when the admin saves CBSE's eight or none", async () => {
    let supabase = setup({ "rpc.set_grade_bands": { data: null, error: null } });
    expect(await saveGradeBands("sunrise", { stage: "middle", bands: CBSE })).toEqual({ ok: true, own: false });
    expect(supabase.callsFor("rpc.set_grade_bands")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_stage: "middle", p_bands: null });
    supabase = setup({ "rpc.set_grade_bands": { data: null, error: null } });
    expect(await saveGradeBands("sunrise", { stage: "middle", bands: null })).toEqual({ ok: true, own: false });
    expect(supabase.callsFor("rpc.set_grade_bands")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_stage: "middle", p_bands: null });
  });

  it("refuses, naming the row, grades that would leave a mark with no grade or two, before sending them", async () => {
    const supabase = setup();
    const cases: [unknown, string][] = [
      [[{ grade: "A", from: 0 }], grades.errors.problem("count", null)],
      [[{ grade: "A", from: 50 }, { grade: "B", from: 10 }], grades.errors.problem("last", 1)],
      [[{ grade: "A", from: 50 }, { grade: "B", from: 60 }, { grade: "C", from: 0 }], grades.errors.problem("order", 1)],
      [[{ grade: "A", from: 50 }, { grade: "a", from: 0 }], grades.errors.problem("repeated", 1)],
      [[{ grade: "  ", from: 50 }, { grade: "B", from: 0 }], grades.errors.problem("grade", 0)],
      [[{ grade: "A", from: 50.5 }, { grade: "B", from: 0 }], grades.errors.problem("from", 0)],
      [[{ grade: "A", from: 101 }, { grade: "B", from: 0 }], grades.errors.problem("from", 0)],
    ];
    for (const [bands, error] of cases) {
      expect(await saveGradeBands("sunrise", { stage: "middle", bands })).toEqual({ ok: false, error });
    }
    expect(grades.errors.problem("order", 1)).toBe("Row 2: start this grade below the one above it.");
    expect(await saveGradeBands("sunrise", { stage: "class 6", bands: OWN })).toEqual({ ok: false, error: grades.errors.stage });
    expect(supabase.callsFor("rpc.set_grade_bands")).toEqual([]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("is the admin's alone, and puts the database's refusals into words", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await saveGradeBands("sunrise", { stage: "middle", bands: OWN })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "rpc.set_grade_bands": { data: null, error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await saveGradeBands("sunrise", { stage: "middle", bands: OWN })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "rpc.set_grade_bands": { data: null, error: { code: "23514", hint: "documents_grades" } } });
    expect(await saveGradeBands("sunrise", { stage: "middle", bands: OWN })).toEqual({ ok: false, error: grades.errors.refused });
    setup({ "rpc.set_grade_bands": { data: null, error: { code: "08006", message: "down" } } });
    expect(await saveGradeBands("sunrise", { stage: "middle", bands: OWN })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("clearSchoolSlidesTemplate", () => {
  const DECK = "00000000-0000-4000-8000-000000000050";
  const OTHER = "00000000-0000-4000-8000-000000000051";
  const current = (id: string | null) => ({ "document_settings.select": { data: id ? { slides_template_id: id } : null, error: null } });

  it("stops using the school's slide template, whoever made it, and says so in the ledger", async () => {
    const supabase = setup({ ...current(DECK), "rpc.set_school_slides_template": { data: null, error: null } });
    expect(await clearSchoolSlidesTemplate("sunrise", DECK)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_school_slides_template")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_document: null });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, {
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "document_settings",
      entityId: SCHOOL,
      action: "document_settings.slides_template_cleared",
      payload: { document_id: DECK },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/workspace", "layout");
  });

  it("leaves a newer choice alone: the page's template must still be the school's", async () => {
    let supabase = setup({ ...current(OTHER), "rpc.set_school_slides_template": { data: null, error: null } });
    expect(await clearSchoolSlidesTemplate("sunrise", DECK)).toEqual({ ok: false, error: documentsCopy().slides.templateChanged });
    expect(supabase.callsFor("rpc.set_school_slides_template")).toEqual([]);
    supabase = setup({ ...current(null), "rpc.set_school_slides_template": { data: null, error: null } });
    expect(await clearSchoolSlidesTemplate("sunrise", DECK)).toEqual({ ok: false, error: documentsCopy().slides.templateChanged });
    expect(supabase.callsFor("rpc.set_school_slides_template")).toEqual([]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("is the admin's alone here, and puts the database's refusals into words", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await clearSchoolSlidesTemplate("sunrise", DECK)).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ ...current(DECK), "rpc.set_school_slides_template": { data: null, error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await clearSchoolSlidesTemplate("sunrise", DECK)).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ ...current(DECK), "rpc.set_school_slides_template": { data: null, error: { code: "08006", message: "down" } } });
    expect(await clearSchoolSlidesTemplate("sunrise", DECK)).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});
