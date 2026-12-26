import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { SIGNATURE_PHOTO_WORDS } from "@/lib/documents/words";

/**
 * The signature photo under My details, as server actions, with Supabase,
 * "who is asking" and the file store mocked: what the browser says about
 * the photo is checked before a link is made; the photo is read back from
 * the person's own folder, checked as a PNG or JPEG and fingerprinted on the
 * server, then recorded and kept as the person; My details is refreshed.
 * Who may keep one is the database's (save_signature_image()), proven in the
 * tenant-isolation suite. Signing itself is lib/documents/signing's.
 */

const { mockStaffForAction, mockRevalidatePath, mockUploadUrl, mockDownload, mockTap, mockEmailLetter } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockUploadUrl: vi.fn(),
  mockDownload: vi.fn(),
  mockTap: vi.fn(),
  mockEmailLetter: vi.fn(),
}));
vi.mock("@/lib/documents/signing/signing", async (original) => ({ ...(await original<object>()), tapToComplete: mockTap }));
// Whether a letter goes by email is lib/leaving/after-days.test.ts's (L13).
vi.mock("@/lib/leaving/after-days", () => ({ emailLetterNote: mockEmailLetter }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUploadUrl: mockUploadUrl, download: mockDownload, upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) } }),
}));

import { completeSigningByTap, saveSignaturePhoto, signaturePhotoLink } from "./signing";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const FILE = id(3);
const w = SIGNATURE_PHOTO_WORDS;
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  // The smallest picture the cleaning reads: one empty IDAT and the end.
  0, 0, 0, 0, 0x49, 0x44, 0x41, 0x54, 0, 0, 0, 0, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: USER }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "teacher", fullName: "Asha Rao", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockUploadUrl.mockResolvedValue({ data: { token: "t0k" }, error: null });
  mockDownload.mockResolvedValue({ data: new Blob([PNG]), error: null });
  mockEmailLetter.mockResolvedValue(null);
});

describe("signaturePhotoLink", () => {
  it("makes a one-time link into the person's own folder for a PNG or JPEG of up to 5 MB", async () => {
    setup();
    const link = await signaturePhotoLink("sunrise", { type: "image/png", size: 120_000 });
    expect(link).toMatchObject({ ok: true, token: "t0k" });
    if (!link.ok) throw new Error("no link");
    expect(link.path).toBe(`arriving/${SCHOOL}/uploads/${USER}/${link.fileId}.png`);
    expect(mockUploadUrl).toHaveBeenCalledWith(link.path);
  });

  it("refuses another kind of file, or one too large, before asking anyone", async () => {
    setup();
    expect(await signaturePhotoLink("sunrise", { type: "image/svg+xml", size: 100 })).toEqual({ ok: false, error: w.errors.type });
    expect(await signaturePhotoLink("sunrise", { type: "image/jpeg", size: 6_000_000 })).toEqual({ ok: false, error: w.errors.size });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(mockUploadUrl).not.toHaveBeenCalled();
  });
});

describe("saveSignaturePhoto", () => {
  it("fingerprints the stored bytes, records the file and keeps it as the person, then refreshes My details", async () => {
    const supabase = setup({ "rpc.record_upload": { data: FILE, error: null }, "rpc.save_signature_image": { data: id(9), error: null } });
    expect(await saveSignaturePhoto("sunrise", { fileId: FILE.toUpperCase(), type: "image/png" })).toEqual({ ok: true });
    expect(mockDownload).toHaveBeenCalledWith(`arriving/${SCHOOL}/uploads/${USER}/${FILE}.png`);
    const rpcs = supabase.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);
    expect(rpcs[0]).toEqual([
      "rpc.record_upload",
      expect.objectContaining({ p_school_id: SCHOOL, p_file_id: FILE, p_original_name: "signature.png", p_sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    ]);
    expect(rpcs[1]).toEqual(["rpc.save_signature_image", { p_school_id: SCHOOL, p_file_id: FILE }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/me");
  });

  it("refuses bytes that are not the photo the browser said, and keeps nothing", async () => {
    const supabase = setup();
    mockDownload.mockResolvedValueOnce({ data: new Blob([new TextEncoder().encode("<svg onload=x>")]), error: null });
    expect(await saveSignaturePhoto("sunrise", { fileId: FILE, type: "image/png" })).toEqual({ ok: false, error: w.errors.notAPhoto });
    mockDownload.mockResolvedValueOnce({ data: new Blob([PNG]), error: null });
    expect(await saveSignaturePhoto("sunrise", { fileId: FILE, type: "image/jpeg" })).toEqual({ ok: false, error: w.errors.notAPhoto });
    expect(supabase.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("says so when the photo did not arrive, or the address is not one Rahat made", async () => {
    setup();
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "not found" } }).mockResolvedValueOnce({ data: null, error: { message: "not found" } });
    expect(await saveSignaturePhoto("sunrise", { fileId: FILE, type: "image/png" })).toEqual({ ok: false, error: w.errors.failed });
    expect(await saveSignaturePhoto("sunrise", { fileId: "../x", type: "image/png" })).toEqual({ ok: false, error: w.errors.failed });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("Mr Khan's relieving letter, signed by the principal, completed by the admin's tap after his days in Rahat (L13)", () => {
  const SIGNING = id(60);
  const NOTE = "Emailed to Imran Khan, who no longer signs in to Rahat, with the letter attached.";

  it("check 5: after the tap issues it, the admin is told the letter was emailed to Mr Khan", async () => {
    const supabase = createMockSupabase({ user: { id: USER } });
    mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "nextgen", staffId: id(9), role: "admin", fullName: "R. Mehta", codes: [] } });
    mockTap.mockResolvedValue({ ok: true });
    mockEmailLetter.mockResolvedValue(NOTE);
    expect(await completeSigningByTap("nextgen", { signingId: SIGNING.toUpperCase() })).toEqual({ ok: true, emailNote: NOTE });
    expect(mockEmailLetter).toHaveBeenCalledWith(supabase, { schoolId: SCHOOL, signingId: SIGNING, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it("a tap that does not complete it emails nothing", async () => {
    const supabase = createMockSupabase({ user: { id: USER } });
    mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "nextgen", staffId: id(9), role: "admin", fullName: "R. Mehta", codes: [] } });
    mockTap.mockResolvedValue({ ok: false, error: "Not everyone has signed yet." });
    expect(await completeSigningByTap("nextgen", { signingId: SIGNING })).toEqual({ ok: false, error: "Not everyone has signed yet." });
    expect(mockEmailLetter).not.toHaveBeenCalled();
  });
});
