import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A document being signed, as its newest bytes stand, with the session and
 * the secret-key client mocked: the address is checked first, the signing
 * is read through the caller's own client (signing_page(), so the database
 * decides who may have it), and only then are the bytes fetched. Who may
 * read a signing is the tenant-isolation suite's.
 */

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockDownload: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SIGNING = "aaaaaaaa-0000-4000-8000-0000000000e1";
const PATH = `${SCHOOL}/signing/${SIGNING}/aaaaaaaa-0000-4000-8000-0000000000e2.pdf`;

/** A row of signing_page() as the caller may see it. */
const ROW = {
  signing_id: SIGNING,
  school_id: SCHOOL,
  issue_id: "aaaaaaaa-0000-4000-8000-0000000000e3",
  number: "DEV/TC/2026-27/0004",
  title: "Transfer certificate",
  kind: "certificate",
  issued_on: "2026-11-11",
  sent_by: "u-1",
  sent_by_name: "Meera Principal",
  sent_at: "2026-11-11T03:00:00Z",
  completes: "issuer_taps",
  status: "waiting",
  latest_path: PATH,
  my_signer_id: null,
  my_turn: false,
  signers: [],
};

/** The caller's own client, answering signing_page(). */
function signedIn(answer: { data: unknown; error: unknown }) {
  const asked: [string, unknown][] = [];
  const rpc = async (fn: string, args: unknown) => {
    asked.push([fn, args]);
    return answer;
  };
  mockResolveApiSession.mockResolvedValue({ supabase: { rpc }, user: { id: `u-${Math.random()}` }, via: "cookie" });
  return asked;
}

const call = (query: string, id = SIGNING) => GET(new Request(`http://localhost/api/signing/${id}/pdf?${query}`), { params: Promise.resolve({ signingId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new TextEncoder().encode("%PDF-1.7 signed")]), error: null });
});

describe("GET /api/signing/[signingId]/pdf", () => {
  it("401s when signed out, and refuses an address it cannot read before reading anything", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call("")).status).toBe(401);
    const asked = signedIn({ data: [ROW], error: null });
    expect((await call("", "nope")).status).toBe(400);
    expect(asked).toEqual([]);
  });

  it("reads the signing as the caller and shows its newest bytes inside the page, never cached", async () => {
    const asked = signedIn({ data: [ROW], error: null });
    const res = await call("");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toBe("inline");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("%PDF-1.7 signed");
    expect(asked).toEqual([["signing_page", { p_signing: SIGNING }]]);
    expect(mockDownload).toHaveBeenCalledWith(PATH);
  });

  it("saves it under its number and title when asked to download", async () => {
    signedIn({ data: [ROW], error: null });
    const res = await call("download=1");
    expect(res.headers.get("Content-Disposition")).toContain('filename="DEV-TC-2026-27-0004 Transfer certificate.pdf"');
  });

  it("answers 404 for a signing the caller may not see, or one not printed yet", async () => {
    signedIn({ data: [], error: null });
    expect((await call("")).status).toBe(404);
    signedIn({ data: [{ ...ROW, status: "printing", latest_path: null }], error: null });
    expect((await call("")).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("answers 502 when the read or the file fails, rather than an empty file", async () => {
    signedIn({ data: null, error: { message: "down" } });
    expect((await call("")).status).toBe(502);
    signedIn({ data: [ROW], error: null });
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "bucket down" } });
    expect((await call("")).status).toBe(502);
  });
});
