// The family's upload endpoints (file/link, file): the signed-in parent, the
// notice and child named, the engine's answer as it is; a refusal is a 409 in
// words, Rahat's own failure a 502; and the family's own upload served back
// to them only once their own read finds it. The engine itself is tested in
// lib/documents/signing/family-files.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockLink, mockGive, mockRead, mockDownload } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockLink: vi.fn(),
  mockGive: vi.fn(),
  mockRead: vi.fn(),
  mockDownload: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }),
}));
vi.mock("@/lib/documents/signing/family-files", () => ({
  FAMILY_FILE_TYPES: { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" },
  familyFileLink: mockLink,
  giveFamilyFile: mockGive,
  readFamilyUpload: mockRead,
}));

import { FAMILY_COULDNT } from "@/lib/documents/signing/family-routes";
import { FAMILY_FILE_WORDS } from "@/lib/documents/words";
import { POST as link } from "./link/route";
import { GET as download, POST as give } from "./route";

const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const STUDENT = "dddddddd-0000-4000-8000-0000000000a1";
const FILE = "dddddddd-0000-4000-8000-0000000000f1";

function signedIn(userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId } });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId, email: "priya@example.test" }, via: "cookie" });
  return { supabase, userId };
}

const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/notices/${NOTICE}/file`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const get = (student: string) => new Request(`http://localhost/api/parent/notices/${NOTICE}/file?student=${student}`);
const params = (noticeId = NOTICE) => ({ params: Promise.resolve({ noticeId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/notices/[noticeId]/file/link", () => {
  it("401s when signed out, and answers a malformed notice or child like a stranger's", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await link(post({ studentId: STUDENT }), params())).status).toBe(401);
    signedIn();
    expect((await link(post({ studentId: "nope" }), params())).status).toBe(404);
    expect((await link(post({ studentId: STUDENT }), params("nope"))).status).toBe(404);
    expect(mockLink).not.toHaveBeenCalled();
  });

  it("hands the engine the parent, the child and what they mean to send, and gives back the link", async () => {
    const { userId } = signedIn();
    mockLink.mockResolvedValue({ ok: true, fileId: FILE, url: "https://store.test/up?token=t" });
    const res = await link(post({ studentId: STUDENT, type: "image/png", size: 2048 }), params());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, fileId: FILE, url: "https://store.test/up?token=t" });
    expect(mockLink.mock.calls[0]![1]).toEqual({ noticeId: NOTICE, studentId: STUDENT, userId, type: "image/png", size: 2048 });
  });

  it("is a 409 with the engine's words for a refusal, and a 502 when Rahat couldn't do it", async () => {
    signedIn();
    mockLink.mockResolvedValue({ ok: false, error: FAMILY_FILE_WORDS.errors.size });
    let res = await link(post({ studentId: STUDENT }), params());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.size });
    mockLink.mockResolvedValue({ ok: false, error: FAMILY_COULDNT });
    res = await link(post({ studentId: STUDENT }), params());
    expect(res.status).toBe(502);
  });
});

describe("POST /api/parent/notices/[noticeId]/file", () => {
  it("hands the engine the parent, the child and the file they sent", async () => {
    const { userId } = signedIn();
    mockGive.mockResolvedValue({ ok: true });
    const res = await give(post({ studentId: STUDENT, fileId: FILE, type: "application/pdf", name: "scan.pdf" }), params());
    expect(res.status).toBe(200);
    expect(mockGive.mock.calls[0]![1]).toEqual({ noticeId: NOTICE, studentId: STUDENT, userId, fileId: FILE, type: "application/pdf", name: "scan.pdf" });
  });

  it("is a 409 for bytes that aren't what they claim, in words", async () => {
    signedIn();
    mockGive.mockResolvedValue({ ok: false, error: FAMILY_FILE_WORDS.errors.notThat });
    const res = await give(post({ studentId: STUDENT, fileId: FILE }), params());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: FAMILY_FILE_WORDS.errors.notThat });
  });
});

describe("GET /api/parent/notices/[noticeId]/file", () => {
  it("401s when signed out, and 404s a malformed child without reading anything", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await download(get(STUDENT), params())).status).toBe(401);
    signedIn();
    expect((await download(get("nope"), params())).status).toBe(404);
    expect(mockRead).not.toHaveBeenCalled();
  });

  it("404s when the family's own read finds nothing, fetching no file", async () => {
    signedIn();
    mockRead.mockResolvedValue(null);
    expect((await download(get(STUDENT), params())).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("serves the family's own upload as what it is, never cached", async () => {
    const { supabase } = signedIn();
    const path = `s/uploads/u/${FILE}.png`;
    mockRead.mockResolvedValue({ path, contentType: "image/png", fileId: FILE });
    mockDownload.mockResolvedValue({ data: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }, error: null });
    const res = await download(get(STUDENT.toUpperCase()), params());
    expect(res.status).toBe(200);
    expect(mockRead).toHaveBeenCalledWith(supabase, { noticeId: NOTICE, studentId: STUDENT });
    expect(mockDownload).toHaveBeenCalledWith(path);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-disposition")).toContain("Your upload.png");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("is a 502 when the read or the fetch fails", async () => {
    signedIn();
    mockRead.mockRejectedValue(new Error("down"));
    expect((await download(get(STUDENT), params())).status).toBe(502);
    mockRead.mockResolvedValue({ path: "p.png", contentType: "image/png", fileId: FILE });
    mockDownload.mockResolvedValue({ data: null, error: new Error("gone") });
    expect((await download(get(STUDENT), params())).status).toBe(502);
  });
});
