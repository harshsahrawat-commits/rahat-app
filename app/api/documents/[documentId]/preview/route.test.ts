import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Reading an uploaded file for the Workspace, with the session, the reads and
 * the bucket mocked: what is checked first, who the database lets through,
 * which kinds are read here, and what comes back. The readers themselves are
 * proven in lib/documents/reading/*.test.ts, and who may open a document in
 * the tenant-isolation suite.
 */

const { mockResolveApiSession, mockReadDocument, mockDownload, mockFileRow } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockReadDocument: vi.fn(),
  mockDownload: vi.fn(),
  mockFileRow: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/reads", () => ({ readDocument: mockReadDocument }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: (bucket: string) => ({ download: (path: string) => mockDownload(bucket, path) }) } }),
}));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const DOC = "aaaaaaaa-0000-4000-8000-0000000000d1";
const FILE = "aaaaaaaa-0000-4000-8000-0000000000f1";
const PATH = `${SCHOOL}/uploads/u/${FILE}.csv`;

// The caller's own client: the one read of the file's row the route makes itself.
const rlsClient = {
  from: (table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: () => mockFileRow(table),
    };
    return chain;
  },
};

function signedIn(userId = `t-${Math.random()}`) {
  mockResolveApiSession.mockResolvedValue({ supabase: rlsClient, user: { id: userId }, via: "cookie" });
}

function upload(contentType = "text/csv", over: Record<string, unknown> = {}) {
  return { id: DOC, kind: "upload", deletedAt: null, file: { id: FILE, name: "fees.csv", contentType, sizeBytes: 20 }, ...over };
}

const call = (query = `school=${SCHOOL}`, id = DOC) =>
  GET(new Request(`http://localhost/api/documents/${id}/preview?${query}`), { params: Promise.resolve({ documentId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockFileRow.mockResolvedValue({ data: { storage_path: PATH }, error: null });
  mockDownload.mockResolvedValue({ data: new Blob(["Name,Fee\nAarav,1500\n"]), error: null });
});

describe("GET /api/documents/[documentId]/preview", () => {
  it("401s when signed out, and refuses an address it cannot read before reading anything", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    signedIn();
    expect((await call(`school=${SCHOOL}`, "nope")).status).toBe(400);
    expect((await call("school=nope")).status).toBe(400);
    expect(mockReadDocument).not.toHaveBeenCalled();
  });

  it("reads the document and the file's row through the caller's own client, then the file from the private bucket", async () => {
    const userId = "u-reader";
    signedIn(userId);
    mockReadDocument.mockResolvedValue(upload());
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      preview: { kind: "sheet", sheets: [{ name: "Sheet 1", rows: [["Name", "Fee"], ["Aarav", "1500"]], totalRows: 2, totalColumns: 2 }], moreSheets: 0 },
    });
    expect(mockReadDocument).toHaveBeenCalledWith(rlsClient, { schoolId: SCHOOL, documentId: DOC, userId });
    expect(mockFileRow).toHaveBeenCalledWith("files");
    expect(mockDownload).toHaveBeenCalledWith("workspace-files", PATH);
  });

  it("answers 404 for a document or file the person may not open, without touching the bucket", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
    mockReadDocument.mockResolvedValue(upload());
    mockFileRow.mockResolvedValue({ data: null, error: null });
    expect((await call()).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("reads no Rahat document, deleted file, PDF, picture or older format here", async () => {
    signedIn();
    for (const [view, error] of [
      [{ ...upload(), kind: "document", file: null }, "This is a Rahat document. It opens on its own page."],
      [upload("text/csv", { deletedAt: "2026-11-01T10:00:00Z" }), "This file is in the Deleted list. Restore it to read it."],
      [upload("application/pdf"), "This file is shown on its page as it is."],
      [upload("image/png"), null],
      [upload("application/msword"), "Rahat can't show this older kind of file. Press Open file to read it on your computer."],
    ] as const) {
      mockReadDocument.mockResolvedValue(view);
      const res = await call();
      expect(res.status).toBe(409);
      if (error) expect((await res.json()).error).toBe(error);
    }
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("says so in words when the file cannot be read, fetched, or the read fails", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(upload("application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
    mockDownload.mockResolvedValue({ data: new Blob(["not a Word file"]), error: null });
    const unreadable = await call();
    expect(unreadable.status).toBe(422);
    expect((await unreadable.json()).error).toMatch(/^Rahat couldn't read this file/);

    mockDownload.mockResolvedValue({ data: null, error: new Error("gone") });
    expect((await call()).status).toBe(502);
    mockReadDocument.mockRejectedValue(new Error("down"));
    expect((await call()).status).toBe(502);
  });

  it("keeps one person to thirty previews a minute", async () => {
    signedIn("u-many");
    mockReadDocument.mockResolvedValue(upload());
    for (let i = 0; i < 30; i++) expect((await call()).status).toBe(200);
    const tooMany = await call();
    expect(tooMany.status).toBe(429);
    expect(tooMany.headers.get("Retry-After")).toMatch(/^\d+$/);
  });
});
