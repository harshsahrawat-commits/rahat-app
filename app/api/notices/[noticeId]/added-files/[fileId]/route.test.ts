// A PDF or photo added to a notice to families, for staff. Who may open which
// is the database's rule (notice_added_file()), tested on a real one
// (supabase/rls.integration.test.ts); here: that it is asked as the person,
// that the bytes are fetched only once it answers, and how each refusal reads.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const FILE = "eeeeeeee-0000-4000-8000-0000000000f1";
const ZOO_FORM = { storage_path: "s/uploads/u/a.pdf", content_type: "application/pdf", original_name: "Zoo trip form.pdf" };

function signedIn(responses: MockResponses) {
  const userId = `t-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (file = FILE, notice = NOTICE, accept?: string) =>
  GET(new Request(`http://localhost/api/notices/${notice}/added-files/${file}`, accept ? { headers: { accept } } : undefined), { params: Promise.resolve({ noticeId: notice, fileId: file }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob(["%PDF-1.7 zoo"]), error: null });
});

describe("GET /api/notices/[noticeId]/added-files/[fileId]", () => {
  it("opens the zoo trip's form Mrs Rao added in the browser under its own name, and keeps it out of every cache", async () => {
    const supabase = signedIn({ "rpc.notice_added_file": { data: [ZOO_FORM] } });
    const res = await call(FILE.toUpperCase(), NOTICE.toUpperCase());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("%PDF-1.7 zoo");
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toMatch(/^inline; .*Zoo trip form\.pdf/);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(supabase.callsFor("rpc.notice_added_file")[0]!.args[0]).toEqual({ p_notice: NOTICE, p_file: FILE });
    expect(mockDownload).toHaveBeenCalledWith("s/uploads/u/a.pdf");
  });

  it("a colleague the notice isn't open to, and an address that names nothing, get the same \"not there\", with nothing fetched", async () => {
    signedIn({ "rpc.notice_added_file": { data: [] } });
    const refused = await call();
    expect(refused.status).toBe(404);
    const words = await refused.json();
    for (const malformed of [await call("nope"), await call(FILE, "nope")]) {
      expect(malformed.status).toBe(404);
      expect(await malformed.json()).toEqual(words);
    }
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("signed out is a 401; a read or a fetch that fails is a 502, never \"not there\"", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    signedIn({ "rpc.notice_added_file": { error: { message: "timeout" } } });
    expect((await call()).status).toBe(502);
    signedIn({ "rpc.notice_added_file": { data: [ZOO_FORM] } });
    mockDownload.mockResolvedValue({ data: null, error: { message: "gone" } });
    expect((await call()).status).toBe(502);
  });

  it("Sunita, who no longer holds the notices of a colleague who left, presses the form on one of them: the new tab says so in words, never in code", async () => {
    signedIn({ "rpc.notice_added_file": { data: [] } });
    const res = await call(FILE, NOTICE, "text/html,application/xhtml+xml,*/*;q=0.8");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await res.text()).toContain("<p>This document is not there any more, or you cannot open it.</p>");
  });
});
