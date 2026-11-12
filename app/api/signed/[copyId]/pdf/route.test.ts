// A family's signed copy, for staff: the copy's row and the child's list of
// signed copies are read through the caller's own client, so the database
// decides who may have it; only a finished copy on that list is fetched, with
// the secret key only then. Who may read a copy is the tenant-isolation
// suite's (child_signed_copies(), signed_copy_readable()).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const SCHOOL = "eeeeeeee-0000-4000-8000-000000000001";
const STUDENT = "eeeeeeee-0000-4000-8000-0000000000a1";
const COPY = "eeeeeeee-0000-4000-8000-0000000000c1";
const LISTED = {
  copy_id: COPY,
  issue_number: "DEV/CF/2026-27/0007",
  issue_title: "Trip consent",
  completed_at: "2026-11-12T06:00:00Z",
  storage_path: "s/signing/c/x.pdf",
};

function signedIn(responses: MockResponses) {
  const userId = `t-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (copyId = COPY, school = SCHOOL) =>
  GET(new Request(`http://localhost/api/signed/${copyId}/pdf?school=${school}`), { params: Promise.resolve({ copyId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([37, 80, 68, 70])]), error: null });
});

describe("GET /api/signed/[copyId]/pdf", () => {
  it("gives a member of staff who may read it the family's finished signed copy", async () => {
    const supabase = signedIn({ "signed_copies.select": { data: { student_id: STUDENT } }, "rpc.child_signed_copies": { data: [LISTED] } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain("signed");
    expect(supabase.callsFor("signed_copies")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("rpc.child_signed_copies").map((c) => c.args[0])).toEqual([{ p_student: STUDENT }]);
    expect(mockDownload).toHaveBeenCalledWith("s/signing/c/x.pdf");
  });

  it("answers a copy the person may not read, one still waiting for a signature, or a malformed address with no file", async () => {
    signedIn({ "signed_copies.select": { data: null } });
    expect((await call()).status).toBe(404);
    signedIn({ "signed_copies.select": { data: { student_id: STUDENT } }, "rpc.child_signed_copies": { data: [{ ...LISTED, completed_at: null }] } });
    expect((await call()).status).toBe(404);
    signedIn({ "signed_copies.select": { data: { student_id: STUDENT } }, "rpc.child_signed_copies": { data: [] } });
    expect((await call()).status).toBe(404);
    signedIn({});
    expect((await call("nope")).status).toBe(400);
    expect((await call(COPY, "nope")).status).toBe(400);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is a 502 when a read fails, and a 401 when nobody is signed in", async () => {
    signedIn({ "signed_copies.select": { data: { student_id: STUDENT } }, "rpc.child_signed_copies": { error: { message: "boom" } } });
    expect((await call()).status).toBe(502);
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    expect(mockDownload).not.toHaveBeenCalled();
  });
});
