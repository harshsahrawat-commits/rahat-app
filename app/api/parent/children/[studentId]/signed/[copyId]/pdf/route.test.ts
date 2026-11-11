// The family's signed copy of a form: only when child_signed_copies() lists
// it for the parent, fetched with the secret key only then.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const STUDENT = "dddddddd-0000-4000-8000-0000000000a1";
const COPY = "dddddddd-0000-4000-8000-0000000000c1";
const ROW = { copy_id: COPY, issue_number: "DEV/CR/2026-27/0007", issue_title: "Trip consent", storage_path: "s/signing/c/x.pdf" };

function signedIn(responses: MockResponses) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const req = () => new Request(`http://localhost/api/parent/children/${STUDENT}/signed/${COPY}/pdf`);
const params = (studentId = STUDENT, copyId = COPY) => ({ params: Promise.resolve({ studentId, copyId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([37, 80, 68, 70])]), error: null });
});

describe("GET /api/parent/children/[studentId]/signed/[copyId]/pdf", () => {
  it("gives the family their signed copy", async () => {
    const supabase = signedIn({ "rpc.child_signed_copies": { data: [ROW] } });
    const res = await GET(req(), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("signed");
    expect(supabase.callsFor("rpc.child_signed_copies").map((c) => c.args[0])).toEqual([{ p_student: STUDENT }]);
    expect(mockDownload).toHaveBeenCalledWith("s/signing/c/x.pdf");
  });

  it("answers a copy not on the child's list, or a malformed id, with a 404 and fetches nothing", async () => {
    signedIn({ "rpc.child_signed_copies": { data: [] } });
    expect((await GET(req(), params())).status).toBe(404);
    signedIn({});
    expect((await GET(req(), params("nope"))).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is a 502 when the read fails", async () => {
    signedIn({ "rpc.child_signed_copies": { error: { message: "boom" } } });
    expect((await GET(req(), params())).status).toBe(502);
  });
});
