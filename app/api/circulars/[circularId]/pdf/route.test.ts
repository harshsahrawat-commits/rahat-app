import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Rahat's copy of a board circular, with the session and the secret-key
 * client mocked: the address is checked first, the circular is read through
 * the caller's own client (so row-level security decides who may have it),
 * and only then are the bytes fetched. Who may read a circular is the
 * tenant-isolation suite's ("the board's circulars").
 */

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const ID = "aaaaaaaa-0000-4000-8000-0000000000c1";
const PATH = `cbse/${ID}.pdf`;
let userN = 0;

function session(answer: { data: unknown; error: unknown }) {
  const asked: { id?: string } = {};
  const q = { select: () => q, eq: (_c: string, v: string) => ((asked.id = v), q), maybeSingle: async () => answer };
  userN += 1;
  mockResolveApiSession.mockResolvedValue({ user: { id: `user-${userN}` }, supabase: { from: () => q } });
  return asked;
}
const get = (id: string) => GET(new Request(`http://localhost/api/circulars/${id}/pdf`), { params: Promise.resolve({ circularId: id }) });

beforeEach(() => {
  mockResolveApiSession.mockReset();
  mockDownload.mockReset();
});

describe("opening Rahat's copy of a board circular", () => {
  it("shows the PDF inline to someone the database lets read the circular", async () => {
    const asked = session({ data: { file_path: PATH }, error: null });
    mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])]), error: null });
    const res = await get(ID.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(asked.id).toBe(ID);
    expect(mockDownload).toHaveBeenCalledWith(PATH);
  });

  it("asks for a sign-in, refuses a bad address, and fetches nothing for a circular the person cannot read", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await get(ID)).status).toBe(401);
    session({ data: null, error: null });
    expect((await get("not-an-id")).status).toBe(400);
    expect((await get(ID)).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("says it couldn't open the circular when the read or the file fails", async () => {
    session({ data: null, error: { code: "57014", message: "timeout" } });
    expect((await get(ID)).status).toBe(502);
    session({ data: { file_path: PATH }, error: null });
    mockDownload.mockResolvedValue({ data: null, error: { message: "gone" } });
    expect((await get(ID)).status).toBe(502);
  });
});
