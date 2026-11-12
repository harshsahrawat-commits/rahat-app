// The document a notice carries, for the family to read before signing: only
// for a confirmed parent of a child it reached, through family_notice_items(),
// and fetched with the secret key only then.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const STUDENT = "dddddddd-0000-4000-8000-0000000000a1";
const ITEM = { notice_id: NOTICE, student_id: STUDENT, withdrawn: false, issue_number: "DEV/CR/2026-27/0007", issue_title: "Trip consent", issue_path: "s/issued/f.pdf" };

function signedIn(responses: MockResponses) {
  const userId = `p-${Math.random()}`;
  mockResolveApiSession.mockResolvedValue({ supabase: createMockSupabase({ user: { id: userId }, responses }), user: { id: userId }, via: "cookie" });
}
const req = (student = STUDENT) => new Request(`http://localhost/api/parent/notices/${NOTICE}/document?student=${student}`);
const params = (noticeId = NOTICE) => ({ params: Promise.resolve({ noticeId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([37, 80, 68, 70])]), error: null });
});

describe("GET /api/parent/notices/[noticeId]/document", () => {
  it("gives the family the document as the school printed it", async () => {
    signedIn({ "rpc.family_notice_items": { data: [ITEM] } });
    const res = await GET(req(), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain("DEV-CR-2026-27-0007");
    expect(mockDownload).toHaveBeenCalledWith("s/issued/f.pdf");
  });

  it("answers a stranger's notice, a withdrawn one, one carrying nothing and a malformed id with the same 404, fetching nothing", async () => {
    for (const items of [[], [{ ...ITEM, withdrawn: true }], [{ ...ITEM, issue_path: null }]]) {
      signedIn({ "rpc.family_notice_items": { data: items } });
      expect((await GET(req(), params())).status).toBe(404);
    }
    signedIn({});
    expect((await GET(req("nope"), params())).status).toBe(404);
    expect(mockDownload).not.toHaveBeenCalled();
  });
});
