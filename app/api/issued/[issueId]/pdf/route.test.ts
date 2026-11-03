import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Downloading an issued document's PDF, with the session and the secret-key
 * client mocked: the address is checked first, the issue and its file are
 * read through the caller's own client (so the database decides who may
 * have it), and only then are the bytes fetched, exactly as printed. Who may
 * read an issue is the tenant-isolation suite's.
 */

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockDownload: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const ISSUE = "aaaaaaaa-0000-4000-8000-0000000000f1";
const FILE = "aaaaaaaa-0000-4000-8000-0000000000f2";

type Answer = { data: unknown; error: unknown };

/** The caller's own client, answering the issue and then its file's row. */
function signedIn(issue: Answer, file: Answer = { data: { storage_path: `${SCHOOL}/issued/${ISSUE}.pdf` }, error: null }) {
  const asked: { table: string; eq: [string, unknown][] }[] = [];
  const from = (table: string) => {
    const entry = { table, eq: [] as [string, unknown][] };
    asked.push(entry);
    const q = {
      select: () => q,
      eq: (col: string, val: unknown) => {
        entry.eq.push([col, val]);
        return q;
      },
      maybeSingle: async () => (table === "issued_documents" ? issue : file),
    };
    return q;
  };
  mockResolveApiSession.mockResolvedValue({ supabase: { from }, user: { id: `u-${Math.random()}` }, via: "cookie" });
  return asked;
}

const call = (query: string, id = ISSUE) => GET(new Request(`http://localhost/api/issued/${id}/pdf?${query}`), { params: Promise.resolve({ issueId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new TextEncoder().encode("%PDF-1.4 issued")]), error: null });
});

describe("GET /api/issued/[issueId]/pdf", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call(`school=${SCHOOL}`)).status).toBe(401);
  });

  it("refuses an address it cannot read before reading anything", async () => {
    const asked = signedIn({ data: null, error: null });
    expect((await call(`school=${SCHOOL}`, "nope")).status).toBe(400);
    expect((await call(`school=nope`)).status).toBe(400);
    expect((await call(``)).status).toBe(400);
    expect(asked).toEqual([]);
  });

  it("reads the issue and its file as the caller, in this school, and sends the PDF exactly as kept, named by its number, never cached", async () => {
    const asked = signedIn({ data: { number: "GVPS/CT/2026-27/0007", title: "Bonafide certificate, Aarav Test", pdf_file_id: FILE }, error: null });
    const res = await call(`school=${SCHOOL}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain('filename="GVPS-CT-2026-27-0007 Bonafide certificate, Aarav Test.pdf"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("%PDF-1.4 issued");
    expect(asked).toEqual([
      { table: "issued_documents", eq: [["id", ISSUE], ["school_id", SCHOOL]] },
      { table: "files", eq: [["id", FILE], ["school_id", SCHOOL]] },
    ]);
    expect(mockDownload).toHaveBeenCalledWith(`${SCHOOL}/issued/${ISSUE}.pdf`);
  });

  it("answers 404 for an issue the caller may not read, one not printed yet, or a file row it cannot see", async () => {
    signedIn({ data: null, error: null });
    expect((await call(`school=${SCHOOL}`)).status).toBe(404);
    signedIn({ data: { number: "X", title: "Y", pdf_file_id: null }, error: null });
    expect((await call(`school=${SCHOOL}`)).status).toBe(404);
    signedIn({ data: { number: "X", title: "Y", pdf_file_id: FILE }, error: null }, { data: null, error: null });
    expect((await call(`school=${SCHOOL}`)).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("answers 502 when a read or the file fails, rather than an empty file", async () => {
    signedIn({ data: null, error: { message: "down" } });
    expect((await call(`school=${SCHOOL}`)).status).toBe(502);
    signedIn({ data: { number: "X", title: "Y", pdf_file_id: FILE }, error: null });
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "bucket down" } });
    expect((await call(`school=${SCHOOL}`)).status).toBe(502);
  });
});
