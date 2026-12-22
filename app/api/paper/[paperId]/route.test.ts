// The photo of a family's slip signed in ink, for staff (should-have a80):
// the record's row and the child's list of forms signed on paper are read
// through the caller's own client, so the database decides who may have it;
// only a record on that list is fetched, with the secret key only then. Who
// may read a record is the tenant-isolation suite's (paper_form_readable(),
// child_forms_signed_on_paper()).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const SCHOOL = "eeeeeeee-0000-4000-8000-000000000001";
const STUDENT = "eeeeeeee-0000-4000-8000-0000000000a1";
const PAPER = "eeeeeeee-0000-4000-8000-0000000000d1";
const LISTED = {
  paper_id: PAPER,
  notice_id: "eeeeeeee-0000-4000-8000-0000000000b1",
  notice_title: "Science centre trip",
  issue_id: "eeeeeeee-0000-4000-8000-0000000000c1",
  issue_number: "DEV/CF/2026-27/0007",
  issue_title: "Trip consent",
  answer: "consent",
  recorded_at: "2026-12-22T06:00:00Z",
  storage_path: "s/workspace/u/slip.jpg",
  content_type: "image/jpeg",
};

function signedIn(responses: MockResponses) {
  const userId = `t-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (paperId = PAPER, school = SCHOOL) =>
  GET(new Request(`http://localhost/api/paper/${paperId}?school=${school}`), { params: Promise.resolve({ paperId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([0xff, 0xd8, 0xff])]), error: null });
});

describe("GET /api/paper/[paperId]", () => {
  it("gives a member of staff who may read it the photo of the slip the family signed on paper, under the form's name", async () => {
    const supabase = signedIn({ "forms_signed_on_paper.select": { data: { student_id: STUDENT } }, "rpc.child_forms_signed_on_paper": { data: [LISTED] } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Content-Disposition")).toContain("Trip consent (signed on paper).jpg");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(supabase.callsFor("forms_signed_on_paper")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("rpc.child_forms_signed_on_paper").map((c) => c.args[0])).toEqual([{ p_student: STUDENT }]);
    expect(mockDownload).toHaveBeenCalledWith("s/workspace/u/slip.jpg");
  });

  it("answers a record the person may not read, one a newer slip replaced that they may not mark, or a malformed address with no file", async () => {
    signedIn({ "forms_signed_on_paper.select": { data: null } });
    expect((await call()).status).toBe(404);
    signedIn({ "forms_signed_on_paper.select": { data: { student_id: STUDENT } }, "rpc.child_forms_signed_on_paper": { data: [{ ...LISTED, paper_id: "eeeeeeee-0000-4000-8000-0000000000d2" }] } });
    expect((await call()).status).toBe(404);
    signedIn({ "forms_signed_on_paper.select": { data: { student_id: STUDENT } }, "rpc.child_forms_signed_on_paper": { data: [] } });
    expect((await call()).status).toBe(404);
    signedIn({});
    expect((await call("nope")).status).toBe(400);
    expect((await call(PAPER, "nope")).status).toBe(400);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is a 502 when a read or the file fails, and a 401 when nobody is signed in", async () => {
    signedIn({ "forms_signed_on_paper.select": { data: { student_id: STUDENT } }, "rpc.child_forms_signed_on_paper": { error: { message: "boom" } } });
    expect((await call()).status).toBe(502);
    expect(mockDownload).not.toHaveBeenCalled();
    signedIn({ "forms_signed_on_paper.select": { data: { student_id: STUDENT } }, "rpc.child_forms_signed_on_paper": { data: [LISTED] } });
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "gone" } });
    expect((await call()).status).toBe(502);
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
  });
});
