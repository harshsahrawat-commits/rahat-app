// A family's upload in answer to a notice (the signing tail's S6), with the
// parent's Supabase client and the secret-key client mocked: the rules for
// what may be sent, the upload link only for a notice that asks it of the
// family, the stored bytes checked before the database records and gives the
// file, and the family's own upload found again to download. Who may give
// and read each row is the database's answer (record_family_upload(),
// give_notice_file(), notice_files_read), proven in the tenant-isolation
// suite.

import { createHash } from "node:crypto";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockSignedUpload, mockDownload, mockUpload, mockRemove, mockList } = vi.hoisted(() => ({
  mockSignedUpload: vi.fn(),
  mockDownload: vi.fn(),
  mockUpload: vi.fn(),
  mockRemove: vi.fn(),
  mockList: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ createSignedUploadUrl: mockSignedUpload, download: mockDownload, upload: mockUpload, remove: mockRemove, list: mockList }) },
  }),
}));

import { FAMILY_FILE_WORDS } from "../words";
import { familyFileProblem, familyFileTypeOf } from "./family-file-rules";
import { familyFileLink, familyFileName, giveFamilyFile, looksLikeFamilyFile, readFamilyUpload } from "./family-files";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const NOTICE = id(2);
const CHILD = id(3);
const ME = id(9);
const FILE = id(50);
const COULDNT = "Couldn't reach Rahat just now.";

const item = (extra: Record<string, unknown> = {}) => ({
  notice_id: NOTICE,
  school_id: SCHOOL,
  student_id: CHILD,
  withdrawn: false,
  asks_file: "A photo of the Aadhaar card",
  ...extra,
});
const db = (responses: MockResponses) => createMockSupabase({ user: { id: ME }, responses });
/** A plain picture with nothing written beside it. */
const PNG = new Uint8Array(await sharp({ create: { width: 4, height: 3, channels: 3, background: "#f4f1e8" } }).png({ palette: false }).toBuffer());
const blob = (bytes: Uint8Array) => ({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });

beforeEach(() => {
  mockSignedUpload.mockReset();
  mockDownload.mockReset();
  mockUpload.mockReset().mockResolvedValue({ data: {}, error: null });
  mockRemove.mockReset().mockResolvedValue({ data: [], error: null });
  mockList.mockReset();
});

describe("the rules for a family's file", () => {
  it("takes a photo or a PDF of up to 10 MB, by the browser's word or the file's ending", () => {
    expect(familyFileProblem("image/png", 1000)).toBeNull();
    expect(familyFileProblem("application/pdf", 10 * 1024 * 1024)).toBeNull();
    expect(familyFileProblem("application/pdf", 10 * 1024 * 1024 + 1)).toBe("size");
    expect(familyFileProblem("image/gif", 1000)).toBe("type");
    // An empty file says it is empty, not that it is too large (#1917).
    expect(familyFileProblem("image/jpeg", 0)).toBe("empty");
    expect(familyFileTypeOf({ name: "card.JPEG", type: "" })).toBe("image/jpeg");
    expect(familyFileTypeOf({ name: "scan.pdf", type: "application/pdf" })).toBe("application/pdf");
    expect(familyFileTypeOf({ name: "photo.heic", type: "image/heic" })).toBeNull();
  });

  it("checks the bytes are what the type says, and keeps the parent's own name, trimmed", () => {
    expect(looksLikeFamilyFile(PNG, "image/png")).toBe(true);
    expect(looksLikeFamilyFile(PNG, "application/pdf")).toBe(false);
    expect(looksLikeFamilyFile(new TextEncoder().encode("%PDF-1.7"), "application/pdf")).toBe(true);
    expect(looksLikeFamilyFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg")).toBe(true);
    expect(familyFileName("  aadhaar.png\n", "image/png")).toBe("aadhaar.png");
    expect(familyFileName("", "application/pdf")).toBe("upload.pdf");
  });
});

describe("familyFileLink", () => {
  const input = { noticeId: NOTICE, studentId: CHILD, userId: ME, type: "image/png", size: 2048 };

  it("makes a one-time link to where the parent's files come up, never to the file's own address, for a notice that asks the family for a file", async () => {
    mockSignedUpload.mockImplementation(async (path: string) => ({ data: { token: "tok", signedUrl: `https://store.test/${path}?token=tok` }, error: null }));
    const out = await familyFileLink(db({ "rpc.family_notice_items": { data: [item()] } }) as never, input, COULDNT);
    expect(out).toMatchObject({ ok: true });
    const { fileId, url } = out as { fileId: string; url: string };
    expect(url).toBe(`https://store.test/arriving/${SCHOOL}/uploads/${ME}/${fileId}.png?token=tok`);
    expect(mockSignedUpload).toHaveBeenCalledWith(`arriving/${SCHOOL}/uploads/${ME}/${fileId}.png`);
  });

  it("refuses a wrong kind or size, a notice that asks nothing of the family, and a withdrawn one, making no link", async () => {
    const supabase = (rows: unknown[]) => db({ "rpc.family_notice_items": { data: rows } }) as never;
    expect(await familyFileLink(supabase([item()]), { ...input, type: "image/gif" }, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.type });
    expect(await familyFileLink(supabase([item()]), { ...input, size: 11 * 1024 * 1024 }, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.size });
    expect(await familyFileLink(supabase([item({ asks_file: null })]), input, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.notYours });
    expect(await familyFileLink(supabase([item({ student_id: id(4) })]), input, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.notYours });
    expect(await familyFileLink(supabase([item({ withdrawn: true })]), input, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.gone });
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });

  it("answers Rahat's own failure when the family's notices can't be read", async () => {
    const out = await familyFileLink(db({ "rpc.family_notice_items": { error: { code: "XX000", message: "down" } } }) as never, input, COULDNT);
    expect(out).toEqual({ ok: false, error: COULDNT });
  });
});

describe("giveFamilyFile", () => {
  const input = { noticeId: NOTICE, studentId: CHILD, userId: ME, fileId: FILE.toUpperCase(), type: "image/png", name: "aadhaar.png" };

  it("reads the stored bytes where they came up, keeps them in the parent's own folder, fingerprints them, and records and gives the file as the parent", async () => {
    mockDownload.mockResolvedValue({ data: blob(PNG), error: null });
    const supabase = db({ "rpc.family_notice_items": { data: [item()] }, "rpc.record_family_upload": { data: FILE }, "rpc.give_notice_file": { data: id(60) } });
    expect(await giveFamilyFile(supabase as never, input, COULDNT)).toEqual({ ok: true });
    expect(mockDownload.mock.calls).toEqual([[`arriving/${SCHOOL}/uploads/${ME}/${FILE}.png`]]);
    expect(mockUpload.mock.calls[0]![0]).toBe(`${SCHOOL}/uploads/${ME}/${FILE}.png`);
    expect(mockRemove.mock.calls).toEqual([[[`arriving/${SCHOOL}/uploads/${ME}/${FILE}.png`]]]);
    const recorded = supabase.callsFor("rpc.record_family_upload")[0]!.args[0] as Record<string, string>;
    expect(recorded).toMatchObject({ p_school_id: SCHOOL, p_file_id: FILE, p_original_name: "aadhaar.png" });
    expect(recorded.p_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(supabase.callsFor("rpc.give_notice_file")[0]!.args[0]).toEqual({ p_notice: NOTICE, p_student: CHILD, p_file: FILE });
  });

  it("a photo Aarav's mother took at home reaches the school without the place it was taken, upright, and is fingerprinted as it is kept", async () => {
    const taken = new Uint8Array(
      await sharp({ create: { width: 40, height: 30, channels: 3, background: "#f4f1e8" } })
        .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "28/1 36/1 50/1" } })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer(),
    );
    expect(Buffer.from((await sharp(taken).metadata()).exif!).toString("latin1")).toContain("N\0");
    mockDownload.mockResolvedValue({ data: blob(taken), error: null });
    const supabase = db({ "rpc.family_notice_items": { data: [item()] }, "rpc.record_family_upload": { data: FILE }, "rpc.give_notice_file": { data: id(60) } });
    expect(await giveFamilyFile(supabase as never, { ...input, type: "image/jpeg", name: "aadhaar.jpg" }, COULDNT)).toEqual({ ok: true });
    const [path, kept, options] = mockUpload.mock.calls[0]! as [string, Uint8Array, unknown];
    expect(path).toBe(`${SCHOOL}/uploads/${ME}/${FILE}.jpg`);
    expect(options).toEqual({ contentType: "image/jpeg" });
    const after = await sharp(kept).metadata();
    expect(after.orientation).toBe(6);
    expect(Buffer.from(after.exif!).toString("latin1")).not.toContain("N\0");
    const recorded = supabase.callsFor("rpc.record_family_upload")[0]!.args[0] as Record<string, string>;
    expect(recorded.p_sha256).toBe(createHash("sha256").update(kept).digest("hex"));
  });

  it("gives nothing when the clean copy of her photo could not be kept", async () => {
    const noted = new Uint8Array(await sharp({ create: { width: 4, height: 3, channels: 3, background: "#f4f1e8" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer());
    mockDownload.mockResolvedValue({ data: blob(noted), error: null });
    mockUpload.mockResolvedValue({ data: null, error: new Error("store down") });
    const supabase = db({ "rpc.family_notice_items": { data: [item()] } });
    expect(await giveFamilyFile(supabase as never, { ...input, type: "image/jpeg" }, COULDNT)).toEqual({ ok: false, error: COULDNT });
    expect(supabase.callsFor("rpc.record_family_upload")).toHaveLength(0);
  });

  it("refuses bytes that aren't the photo they claim to be, recording nothing", async () => {
    mockDownload.mockResolvedValue({ data: blob(new TextEncoder().encode("hello")), error: null });
    const supabase = db({ "rpc.family_notice_items": { data: [item()] } });
    expect(await giveFamilyFile(supabase as never, input, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.notThat });
    expect(supabase.callsFor("rpc.record_family_upload")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    mockDownload.mockResolvedValue({ data: blob(PNG), error: null });
    const refused = (code: string) =>
      db({
        "rpc.family_notice_items": { data: [item()] },
        "rpc.record_family_upload": { data: FILE },
        "rpc.give_notice_file": { error: { code, hint: "notice_file", message: "no" } },
      }) as never;
    expect(await giveFamilyFile(refused("42501"), input, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.notYours });
    expect(await giveFamilyFile(refused("23514"), input, COULDNT)).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.gone });
    // Closed by its sender after its deadline (decision 11, should-have a46): the database takes no more files.
    const closed = db({
      "rpc.family_notice_items": { data: [item()] },
      "rpc.record_family_upload": { data: FILE },
      "rpc.give_notice_file": { error: { code: "23514", hint: "notice_closed", message: "no" } },
    }) as never;
    expect(await giveFamilyFile(closed, input, COULDNT)).toEqual({ ok: false, error: "This notice was closed, so it no longer takes answers." });
  });

  it("says Rahat couldn't when the upload never arrived", async () => {
    mockDownload.mockResolvedValue({ data: null, error: new Error("not found") });
    const supabase = db({ "rpc.family_notice_items": { data: [item()] } });
    expect(await giveFamilyFile(supabase as never, input, COULDNT)).toEqual({ ok: false, error: COULDNT });
  });
});

describe("readFamilyUpload", () => {
  it("finds the family's newest upload in the folder of the parent who gave it", async () => {
    const OTHER = id(10);
    mockList.mockResolvedValue({ data: [{ name: `${FILE}.pdf` }], error: null });
    const supabase = db({ "notice_files.select": { data: [{ school_id: SCHOOL, file_id: FILE, given_by: OTHER, given_at: "2026-11-12T06:00:00Z" }] } });
    expect(await readFamilyUpload(supabase as never, { noticeId: NOTICE, studentId: CHILD })).toEqual({
      path: `${SCHOOL}/uploads/${OTHER}/${FILE}.pdf`,
      contentType: "application/pdf",
      fileId: FILE,
    });
    expect(mockList).toHaveBeenCalledWith(`${SCHOOL}/uploads/${OTHER}`, { search: FILE, limit: 5 });
  });

  it("answers null when the family gave nothing they may read, and throws a failed read", async () => {
    expect(await readFamilyUpload(db({ "notice_files.select": { data: [] } }) as never, { noticeId: NOTICE, studentId: CHILD })).toBeNull();
    await expect(readFamilyUpload(db({ "notice_files.select": { error: { code: "XX000", message: "down" } } }) as never, { noticeId: NOTICE, studentId: CHILD })).rejects.toThrow();
  });
});
