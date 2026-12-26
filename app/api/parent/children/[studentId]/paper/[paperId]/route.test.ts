// The photo of the slip the family signed in ink (should-have a80): only when
// child_forms_signed_on_paper() lists it for the parent, fetched with the
// secret key only then. Who it lists it for is the tenant-isolation suite's.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const STUDENT = "dddddddd-0000-4000-8000-0000000000a1";
const PAPER = "dddddddd-0000-4000-8000-0000000000d1";
const ROW = {
  paper_id: PAPER,
  issue_number: "DEV/CR/2026-27/0007",
  issue_title: "Trip consent",
  answer: "consent",
  recorded_at: "2026-12-22T06:00:00Z",
  storage_path: "s/uploads/u/slip.png",
  content_type: "image/png",
};

function signedIn(responses: MockResponses) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const req = () => new Request(`http://localhost/api/parent/children/${STUDENT}/paper/${PAPER}`);
const params = (studentId = STUDENT, paperId = PAPER) => ({ params: Promise.resolve({ studentId, paperId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]), error: null });
});

describe("GET /api/parent/children/[studentId]/paper/[paperId]", () => {
  it("gives the family the photo of the slip they asked for, of Aarav's two, under the form's name, never kept by a cache on the way", async () => {
    // Aarav has two slips: the swimming one, listed first, and the zoo trip's; Pooja asks for the zoo trip's.
    const swimming = {
      ...ROW,
      paper_id: "dddddddd-0000-4000-8000-0000000000d2",
      issue_number: "DEV/CR/2026-27/0009",
      issue_title: "Swimming consent",
      recorded_at: "2026-12-23T06:00:00Z",
      storage_path: "s/uploads/u/swimming.png",
    };
    const supabase = signedIn({ "rpc.child_forms_signed_on_paper": { data: [swimming, ROW] } });
    const res = await GET(req(), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Content-Disposition")).toContain("Trip consent (signed on paper).png");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(supabase.callsFor("rpc.child_forms_signed_on_paper").map((c) => c.args[0])).toEqual([{ p_student: STUDENT }]);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(mockDownload).toHaveBeenCalledWith("s/uploads/u/slip.png");
  });

  it("gives a slip the school scanned as a PDF as a PDF", async () => {
    signedIn({ "rpc.child_forms_signed_on_paper": { data: [{ ...ROW, storage_path: "s/uploads/u/slip.pdf", content_type: "application/pdf" }] } });
    const res = await GET(req(), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain("Trip consent (signed on paper).pdf");
    expect(mockDownload).toHaveBeenCalledWith("s/uploads/u/slip.pdf");
  });

  it("answers a slip not on the child's list, or a malformed id, with a 404 and fetches nothing", async () => {
    signedIn({ "rpc.child_forms_signed_on_paper": { data: [] } });
    expect((await GET(req(), params())).status).toBe(404);
    signedIn({});
    expect((await GET(req(), params("nope"))).status).toBe(404);
    expect((await GET(req(), params(STUDENT, "nope"))).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("gives no photo of an older slip a newer one replaced, even to a parent who also teaches at the school and recorded it", async () => {
    // child_forms_signed_on_paper() lists the older slip for whoever may mark it a mistake;
    // a family is given only the slip that counts.
    signedIn({ "rpc.child_forms_signed_on_paper": { data: [{ ...ROW, replaced: true, can_mark_mistake: true }] } });
    expect((await GET(req(), params())).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is a 502 when the read fails, and a 401 when nobody is signed in", async () => {
    signedIn({ "rpc.child_forms_signed_on_paper": { error: { message: "boom" } } });
    expect((await GET(req(), params())).status).toBe(502);
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(req(), params())).status).toBe(401);
    expect(mockDownload).not.toHaveBeenCalled();
  });
});
