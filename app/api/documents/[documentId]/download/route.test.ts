import { beforeEach, describe, expect, it, vi } from "vitest";
import { unzipSync, strFromU8 } from "fflate";

/**
 * Downloading a Workspace document, with the session, the reads and the PDF
 * printer mocked: what is checked first, who the database lets through, and
 * the file that comes back. The printing itself is proven in
 * lib/documents/print/pdf.test.ts, and who may open a document in the
 * tenant-isolation suite.
 */

const { mockResolveApiSession, mockReadDocument, mockReadFont, mockPrintPdf } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockReadDocument: vi.fn(),
  mockReadFont: vi.fn(),
  mockPrintPdf: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/reads", () => ({ readDocument: mockReadDocument, readDocumentFont: mockReadFont }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const DOC = "aaaaaaaa-0000-4000-8000-0000000000d1";
const BODY = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "PTM on 14 November" }] }] };

function signedIn(userId = `t-${Math.random()}`) {
  mockResolveApiSession.mockResolvedValue({ supabase: { tag: "rls" }, user: { id: userId }, via: "cookie" });
}

function view(over: Record<string, unknown> = {}) {
  return { id: DOC, schoolId: SCHOOL, title: "PTM letter: Term 2", kind: "document", deletedAt: null, body: BODY, ...over };
}

const call = (query: string, id = DOC) => GET(new Request(`http://localhost/api/documents/${id}/download?${query}`), { params: Promise.resolve({ documentId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockReadFont.mockResolvedValue("tinos");
  mockPrintPdf.mockResolvedValue(new TextEncoder().encode("%PDF-1.4 made up"));
});

describe("GET /api/documents/[documentId]/download", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(401);
  });

  it("refuses an address it cannot read before reading anything", async () => {
    signedIn();
    for (const [q, id] of [
      [`school=${SCHOOL}&as=pdf`, "nope"],
      [`school=nope&as=pdf`, DOC],
      [`school=${SCHOOL}&as=exe`, DOC],
      [`school=${SCHOOL}`, DOC],
    ] as const) {
      expect((await call(q, id)).status, `${q} ${id}`).toBe(400);
    }
    expect(mockReadDocument).not.toHaveBeenCalled();
  });

  it("reads the document through the caller's own client, and prints the PDF under the document's name, never cached", async () => {
    const userId = "u-print";
    signedIn(userId);
    mockReadDocument.mockResolvedValue(view());
    const res = await call(`school=${SCHOOL}&as=pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="PTM letter Term 2.pdf"; filename*=UTF-8''PTM%20letter%20Term%202.pdf`);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("%PDF-1.4 made up");
    expect(mockReadDocument).toHaveBeenCalledWith({ tag: "rls" }, { schoolId: SCHOOL, documentId: DOC, userId });
    expect(mockReadFont).toHaveBeenCalledWith({ tag: "rls" }, SCHOOL);
    const page = mockPrintPdf.mock.calls[0]![0] as string;
    expect(page).toContain("<title>PTM letter: Term 2</title>");
    expect(page).toContain("PTM on 14 November");
  });

  it("makes the Word file and the plain text from the saved version", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(view());
    const word = await call(`school=${SCHOOL}&as=docx`);
    expect(word.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(strFromU8(unzipSync(new Uint8Array(await word.arrayBuffer()))["word/document.xml"]!)).toContain("PTM on 14 November");

    const text = await call(`school=${SCHOOL}&as=txt`);
    expect(text.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await text.text()).toBe("PTM on 14 November\n");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("answers 404 for a document the person may not open, and sends an upload or a deleted one back in words", async () => {
    signedIn();
    mockReadDocument.mockResolvedValue(null);
    const gone = await call(`school=${SCHOOL}&as=pdf`);
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ ok: false, error: "This document is not there any more, or you cannot open it." });

    mockReadDocument.mockResolvedValue(view({ kind: "upload", body: null }));
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(409);
    mockReadDocument.mockResolvedValue(view({ deletedAt: "2026-11-01T10:00:00Z" }));
    const deleted = await call(`school=${SCHOOL}&as=txt`);
    expect(deleted.status).toBe(409);
    expect((await deleted.json()).error).toBe("This document is in the Deleted list. Put it back to download it.");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("says so in words when the read or the printing fails", async () => {
    signedIn();
    mockReadDocument.mockRejectedValue(new Error("down"));
    expect((await call(`school=${SCHOOL}&as=pdf`)).status).toBe(502);
    mockReadDocument.mockResolvedValue(view());
    mockPrintPdf.mockRejectedValue(new Error("Chromium did not start"));
    const failed = await call(`school=${SCHOOL}&as=pdf`);
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toBe("Rahat could not make the file just now. Try again in a moment.");
  });

  it("keeps one person to thirty downloads a minute", async () => {
    signedIn("u-many");
    mockReadDocument.mockResolvedValue(view());
    for (let i = 0; i < 30; i++) expect((await call(`school=${SCHOOL}&as=txt`)).status).toBe(200);
    const tooMany = await call(`school=${SCHOOL}&as=txt`);
    expect(tooMany.status).toBe(429);
    expect(tooMany.headers.get("Retry-After")).toMatch(/^\d+$/);
  });
});
