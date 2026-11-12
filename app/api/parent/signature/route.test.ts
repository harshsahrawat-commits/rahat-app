// The parent's signature photo endpoints (signature, signature/link): the
// signed-in parent, the school named in the body, the engine's answer as it
// is; a refusal is a 409 in words, Rahat's own failure a 502. The engine
// itself is tested in lib/documents/signing/family-photo.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockRead, mockLink, mockSave } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockRead: vi.fn(),
  mockLink: vi.fn(),
  mockSave: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/signing/family-photo", () => ({ readFamilyPhotos: mockRead, familyPhotoLink: mockLink, saveFamilyPhoto: mockSave }));

import { FAMILY_COULDNT } from "@/lib/documents/signing/family-routes";
import { SIGNATURE_PHOTO_WORDS } from "@/lib/documents/words";
import { POST as link } from "./link/route";
import { GET as read, POST as save } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const FILE = "dddddddd-0000-4000-8000-0000000000f1";

function signedIn(userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId } });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId, email: "priya@example.test" }, via: "cookie" });
  return { supabase, userId };
}

const post = (body: unknown) =>
  new Request("http://localhost/api/parent/signature", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/signature", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await read(new Request("http://localhost/api/parent/signature"))).status).toBe(401);
  });

  it("gives the photo kept at each of the family's schools, never cached", async () => {
    const { supabase } = signedIn();
    mockRead.mockResolvedValue([{ schoolId: SCHOOL, schoolName: "Sunrise School", url: null }]);
    const res = await read(new Request("http://localhost/api/parent/signature"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, schools: [{ schoolId: SCHOOL, schoolName: "Sunrise School", url: null }] });
    expect(mockRead).toHaveBeenCalledWith(supabase);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("is a 502 when the read fails", async () => {
    signedIn();
    mockRead.mockRejectedValue(new Error("down"));
    expect((await read(new Request("http://localhost/api/parent/signature"))).status).toBe(502);
  });
});

describe("POST /api/parent/signature/link", () => {
  it("answers a malformed school like a stranger's, without making a link", async () => {
    signedIn();
    expect((await link(post({ schoolId: "nope" }))).status).toBe(404);
    expect((await link(post("{broken"))).status).toBe(404);
    expect(mockLink).not.toHaveBeenCalled();
  });

  it("hands the engine the parent, the school and the photo they mean to send, and gives back the link", async () => {
    const { userId } = signedIn();
    mockLink.mockResolvedValue({ ok: true, fileId: FILE, url: "https://store.test/up?token=t" });
    const res = await link(post({ schoolId: SCHOOL.toUpperCase(), type: "image/jpeg", size: 4096 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, fileId: FILE, url: "https://store.test/up?token=t" });
    expect(mockLink.mock.calls[0]![1]).toEqual({ schoolId: SCHOOL, userId, type: "image/jpeg", size: 4096 });
  });

  it("is a 409 with the engine's words for a refusal", async () => {
    signedIn();
    mockLink.mockResolvedValue({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.size });
    const res = await link(post({ schoolId: SCHOOL }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.size });
  });
});

describe("POST /api/parent/signature", () => {
  it("hands the engine the parent, the school and the photo they sent", async () => {
    const { userId } = signedIn();
    mockSave.mockResolvedValue({ ok: true });
    expect((await save(post({ schoolId: SCHOOL, fileId: FILE, type: "image/png" }))).status).toBe(200);
    expect(mockSave.mock.calls[0]![1]).toEqual({ schoolId: SCHOOL, userId, fileId: FILE, type: "image/png" });
  });

  it("is a 409 for a photo that isn't one, and a 502 when Rahat couldn't keep it", async () => {
    signedIn();
    mockSave.mockResolvedValue({ ok: false, error: SIGNATURE_PHOTO_WORDS.errors.notAPhoto });
    expect((await save(post({ schoolId: SCHOOL, fileId: FILE }))).status).toBe(409);
    mockSave.mockResolvedValue({ ok: false, error: FAMILY_COULDNT });
    expect((await save(post({ schoolId: SCHOOL, fileId: FILE }))).status).toBe(502);
  });
});
