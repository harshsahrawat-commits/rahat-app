// A PDF or photo added to a notice, for the family it reached. The rule (a
// confirmed parent of a child it reached, until it is withdrawn) is the
// database's, tested on a real one (supabase/rls.integration.test.ts); here:
// what it is asked, and how each refusal reads to a parent.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const FILE = "eeeeeeee-0000-4000-8000-0000000000f1";
const PHOTO = { storage_path: "s/uploads/u/b.jpg", content_type: "image/jpeg", original_name: "Zoo map.jpg" };

function signedIn(responses: MockResponses) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (file = FILE, notice = NOTICE, accept?: string) =>
  GET(new Request(`http://localhost/api/parent/notices/${notice}/added-files/${file}`, accept ? { headers: { accept } } : undefined), { params: Promise.resolve({ noticeId: notice, fileId: file }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob(["jpeg"]), error: null });
});

describe("GET /api/parent/notices/[noticeId]/added-files/[fileId]", () => {
  it("Aarav's mother opens the photo of the zoo map that came with the notice, in her browser", async () => {
    const supabase = signedIn({ "rpc.notice_added_file": { data: [PHOTO] } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Content-Disposition")).toMatch(/^inline; .*Zoo map\.jpg/);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(supabase.callsFor("rpc.notice_added_file")[0]!.args[0]).toEqual({ p_notice: NOTICE, p_file: FILE });
  });

  it("another family, a notice withdrawn since and a made-up address all read the same words, with nothing fetched", async () => {
    signedIn({ "rpc.notice_added_file": { data: [] } });
    const refused = await call();
    expect(refused.status).toBe(404);
    expect(await refused.json()).toEqual({ ok: false, error: "That file isn't on a notice to your family now." });
    for (const malformed of [await call("nope"), await call(FILE, "nope")]) {
      expect(malformed.status).toBe(404);
      expect(await malformed.json()).toEqual({ ok: false, error: "That file isn't on a notice to your family now." });
    }
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("signed out is a 401; a read that fails is a 502, never \"not there\"", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    signedIn({ "rpc.notice_added_file": { error: { message: "timeout" } } });
    expect((await call()).status).toBe(502);
  });

  it("the school withdraws the notice while Aarav's mother has it open: she presses the map and the new tab says so in words, never in code", async () => {
    signedIn({ "rpc.notice_added_file": { data: [] } });
    const res = await call(FILE, NOTICE, "text/html,application/xhtml+xml,*/*;q=0.8");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await res.text()).toContain("<p>That file isn't on a notice to your family now.</p>");
  });
});
