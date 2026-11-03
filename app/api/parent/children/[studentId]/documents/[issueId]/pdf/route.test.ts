import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A family downloading one of their child's documents, with the session and
 * the secret-key client mocked: the family's own read
 * (parent_child_documents()) must list the document before any byte is
 * fetched, and then the bytes are the ones printed on issue. What a family
 * may see is proven in the tenant-isolation suite.
 */

const { mockResolveApiSession, mockDownload, mockFrom } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockDownload: vi.fn(),
  mockFrom: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: (bucket: string) => {
        mockFrom(bucket);
        return { download: mockDownload };
      },
    },
  }),
}));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
const ISSUE = "aaaaaaaa-0000-4000-8000-0000000000f1";
const RPC = "rpc.parent_child_documents";
const listed = {
  [RPC]: {
    data: [
      {
        id: ISSUE,
        kind: "certificate",
        number: "DPS/CT/2026-27/0001",
        title: "Bonafide certificate",
        issued_on: "2026-11-03",
        storage_path: `s1/issued/${ISSUE}.pdf`,
        shown_at: "2026-11-03T06:00:00Z",
        replaces: null,
        replaced_by: null,
      },
    ],
  },
};

function signedIn(responses: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const call = (issueId = ISSUE, studentId = STUDENT) =>
  GET(new Request(`http://localhost/api/parent/children/${studentId}/documents/${issueId}/pdf`), {
    params: Promise.resolve({ studentId, issueId }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new TextEncoder().encode("%PDF-1.4 issued")]), error: null });
});

describe("GET /api/parent/children/[studentId]/documents/[issueId]/pdf", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("hands over the PDF printed on issue, named by its number, once the family's own read lists it", async () => {
    const supabase = signedIn(listed);
    const res = await call(ISSUE.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain("DPS-CT-2026-27-0001 Bonafide certificate.pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("%PDF-1.4 issued");
    expect(supabase.callsFor(RPC)[0]!.args[0]).toEqual({ p_student: STUDENT });
    expect(mockFrom).toHaveBeenCalledWith("workspace-files");
    expect(mockDownload).toHaveBeenCalledWith(`s1/issued/${ISSUE}.pdf`);
  });

  it("404s, fetching nothing, for a document not on the child's list or a malformed address", async () => {
    signedIn({ [RPC]: { data: [] } });
    expect((await call()).status).toBe(404);
    signedIn(listed);
    expect((await call("aaaaaaaa-0000-4000-8000-0000000000f9")).status).toBe(404);
    expect((await call("nope")).status).toBe(404);
    expect((await call(ISSUE, "nope")).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is a 502 when the read or the file fails", async () => {
    signedIn({ [RPC]: { data: null, error: { message: "down" } } });
    expect((await call()).status).toBe(502);
    signedIn(listed);
    mockDownload.mockResolvedValue({ data: null, error: { message: "gone" } });
    expect((await call()).status).toBe(502);
  });
});
