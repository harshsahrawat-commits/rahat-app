// A parent's photo of their handwritten signature (the signing tail's S6),
// with the parent's Supabase client and the secret-key client mocked: the
// photo shown at each of their children's schools, the upload link only for
// a school that is theirs, and the stored bytes checked before the database
// records and keeps the photo. Who may keep a photo where is the database's
// answer (record_family_upload(), save_signature_image()), proven in the
// tenant-isolation suite.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockSignedUpload, mockDownload, mockSignedUrl } = vi.hoisted(() => ({
  mockSignedUpload: vi.fn(),
  mockDownload: vi.fn(),
  mockSignedUrl: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ createSignedUploadUrl: mockSignedUpload, download: mockDownload, createSignedUrl: mockSignedUrl, upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) },
  }),
}));

import { FAMILY_SIGNATURE_PHOTO_WORDS, SIGNATURE_PHOTO_WORDS } from "../words";
import { familyPhotoLink, readFamilyPhotos, saveFamilyPhoto } from "./family-photo";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const OTHER_SCHOOL = id(2);
const ME = id(9);
const FILE = id(50);
const COULDNT = "Couldn't reach Rahat just now.";

const children = (rows: { school_id: string; school_name: string }[]) => ({
  data: rows.map((r, i) => ({ ...r, student_id: id(100 + i), class_label: null })),
});
const db = (responses: MockResponses) => createMockSupabase({ user: { id: ME }, responses });
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  // The smallest picture the cleaning reads: one empty IDAT and the end.
  0, 0, 0, 0, 0x49, 0x44, 0x41, 0x54, 0, 0, 0, 0, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);
const blob = (bytes: Uint8Array) => ({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });

beforeEach(() => {
  mockSignedUpload.mockReset();
  mockDownload.mockReset();
  mockSignedUrl.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readFamilyPhotos", () => {
  it("lists each school once, by name, with a ten-minute link to the photo kept there", async () => {
    mockSignedUrl.mockResolvedValue({ data: { signedUrl: "https://store.test/photo?token=t" }, error: null });
    const supabase = db({
      "rpc.parent_children_display": children([
        { school_id: SCHOOL, school_name: "Sunrise School" },
        { school_id: OTHER_SCHOOL, school_name: "Ashoka Academy" },
        { school_id: SCHOOL, school_name: "Sunrise School" },
      ]),
      "rpc.my_signature_image": (chain) =>
        (chain[0]!.args[0] as { p_school_id: string }).p_school_id === SCHOOL
          ? { data: [{ file_id: FILE, storage_path: `${SCHOOL}/uploads/${ME}/${FILE}.png`, saved_at: "2026-11-12T06:00:00Z" }] }
          : { data: [] },
    });
    expect(await readFamilyPhotos(supabase as never)).toEqual([
      { schoolId: OTHER_SCHOOL, schoolName: "Ashoka Academy", url: null },
      { schoolId: SCHOOL, schoolName: "Sunrise School", url: "https://store.test/photo?token=t" },
    ]);
    expect(mockSignedUrl).toHaveBeenCalledWith(`${SCHOOL}/uploads/${ME}/${FILE}.png`, 600);
  });

  it("throws a failed read, so the page says it couldn't load rather than showing no photo", async () => {
    await expect(readFamilyPhotos(db({ "rpc.parent_children_display": { error: { code: "XX000", message: "down" } } }) as never)).rejects.toThrow();
  });
});

describe("familyPhotoLink", () => {
  const input = { schoolId: SCHOOL, userId: ME, type: "image/png", size: 2048 };

  it("makes a one-time link into the parent's own folder at one of their children's schools", async () => {
    mockSignedUpload.mockImplementation(async (path: string) => ({ data: { token: "tok", signedUrl: `https://store.test/${path}?token=tok` }, error: null }));
    const out = await familyPhotoLink(db({ "rpc.parent_children_display": children([{ school_id: SCHOOL, school_name: "Sunrise School" }]) }) as never, input, COULDNT);
    expect(out).toMatchObject({ ok: true });
    const { fileId, url } = out as { fileId: string; url: string };
    expect(url).toBe(`https://store.test/arriving/${SCHOOL}/uploads/${ME}/${fileId}.png?token=tok`);
  });

  it("refuses a PDF, a photo over 5 MB and a school that isn't the family's, making no link", async () => {
    const supabase = () => db({ "rpc.parent_children_display": children([{ school_id: OTHER_SCHOOL, school_name: "Ashoka Academy" }]) }) as never;
    expect(await familyPhotoLink(supabase(), { ...input, type: "application/pdf" }, COULDNT)).toEqual({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.type });
    expect(await familyPhotoLink(supabase(), { ...input, size: 6 * 1024 * 1024 }, COULDNT)).toEqual({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.size });
    expect(await familyPhotoLink(supabase(), input, COULDNT)).toEqual({ ok: false, error: FAMILY_SIGNATURE_PHOTO_WORDS.errors.notYours });
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });

  it("answers Rahat's own failure when the family's schools can't be read", async () => {
    const out = await familyPhotoLink(db({ "rpc.parent_children_display": { error: { code: "XX000", message: "down" } } }) as never, input, COULDNT);
    expect(out).toEqual({ ok: false, error: COULDNT });
  });
});

describe("saveFamilyPhoto", () => {
  const input = { schoolId: SCHOOL, userId: ME, fileId: FILE.toUpperCase(), type: "image/png" };

  it("reads the stored bytes, fingerprints them, and records and keeps the photo as the parent's", async () => {
    mockDownload.mockResolvedValue({ data: blob(PNG), error: null });
    const supabase = db({ "rpc.record_family_upload": { data: FILE }, "rpc.save_signature_image": { data: id(70) } });
    expect(await saveFamilyPhoto(supabase as never, input, COULDNT)).toEqual({ ok: true });
    expect(mockDownload).toHaveBeenCalledWith(`arriving/${SCHOOL}/uploads/${ME}/${FILE}.png`);
    const recorded = supabase.callsFor("rpc.record_family_upload")[0]!.args[0] as Record<string, string>;
    expect(recorded).toMatchObject({ p_school_id: SCHOOL, p_file_id: FILE, p_original_name: "signature.png" });
    expect(recorded.p_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(supabase.callsFor("rpc.save_signature_image")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_file_id: FILE });
  });

  it("refuses bytes that aren't the photo they claim to be, recording nothing", async () => {
    mockDownload.mockResolvedValue({ data: blob(new TextEncoder().encode("%PDF-1.7")), error: null });
    const supabase = db({});
    expect(await saveFamilyPhoto(supabase as never, input, COULDNT)).toEqual({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.notAPhoto });
    expect(supabase.callsFor("rpc.record_family_upload")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    mockDownload.mockResolvedValue({ data: blob(PNG), error: null });
    const notParent = db({ "rpc.record_family_upload": { error: { code: "42501", hint: "signing_not_family", message: "no" } } });
    expect(await saveFamilyPhoto(notParent as never, input, COULDNT)).toEqual({ ok: false, error: FAMILY_SIGNATURE_PHOTO_WORDS.errors.notYours });
    const notAPhoto = db({
      "rpc.record_family_upload": { data: FILE },
      "rpc.save_signature_image": { error: { code: "23514", hint: "signing_image", message: "no" } },
    });
    expect(await saveFamilyPhoto(notAPhoto as never, input, COULDNT)).toEqual({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.notAPhoto });
  });

  it("says Rahat couldn't when the photo never arrived, and turns away a malformed file", async () => {
    mockDownload.mockResolvedValue({ data: null, error: new Error("not found") });
    expect(await saveFamilyPhoto(db({}) as never, input, COULDNT)).toEqual({ ok: false, error: COULDNT });
    expect(await saveFamilyPhoto(db({}) as never, { ...input, fileId: "nope" }, COULDNT)).toEqual({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.failed });
  });
});
