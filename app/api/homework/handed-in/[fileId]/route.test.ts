// A photo or PDF a family handed in, for staff. Who may read which is the
// database's rule (homework_handed_in_file()), tested on a real one
// (supabase/rls.integration.test.ts); here: that it is asked as the person,
// with no child named, that the bytes are fetched only once it answers, and
// how each refusal reads.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const FILE = "eeeeeeee-0000-4000-8000-0000000000f1";
const PAGE_12 = { storage_path: "s/uploads/p/a.jpg", content_type: "image/jpeg", original_name: "Page 12.jpg" };

function signedIn(responses: MockResponses) {
  const userId = `t-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (file = FILE, accept?: string) =>
  GET(new Request(`http://localhost/api/homework/handed-in/${file}`, accept ? { headers: { accept } } : undefined), { params: Promise.resolve({ fileId: file }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob(["photo of page 12"]), error: null });
});

describe("GET /api/homework/handed-in/[fileId]", () => {
  it("opens Aarav's page for Mrs Rao in the browser under its own name, and keeps it out of every cache", async () => {
    const supabase = signedIn({ "rpc.homework_handed_in_file": { data: [PAGE_12] } });
    const res = await call(FILE.toUpperCase());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("photo of page 12");
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Content-Disposition")).toMatch(/^inline; .*Page 12\.jpg/);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    // Asked with no child named, so the staff rule answers, never a family's.
    expect(supabase.callsFor("rpc.homework_handed_in_file")[0]!.args[0]).toEqual({ p_file: FILE });
    expect(mockDownload).toHaveBeenCalledWith("s/uploads/p/a.jpg");
  });

  it("a teacher of another class, and an address that names nothing, get the same \"not there\", with nothing fetched", async () => {
    signedIn({ "rpc.homework_handed_in_file": { data: [] } });
    const refused = await call();
    expect(refused.status).toBe(404);
    const malformed = await call("nope");
    expect(malformed.status).toBe(404);
    expect(await malformed.json()).toEqual(await refused.json());
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("signed out is a 401; a read or a fetch that fails is a 502, never \"not there\"", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    signedIn({ "rpc.homework_handed_in_file": { error: { message: "timeout" } } });
    expect((await call()).status).toBe(502);
    signedIn({ "rpc.homework_handed_in_file": { data: [PAGE_12] } });
    mockDownload.mockResolvedValue({ data: null, error: { message: "gone" } });
    expect((await call()).status).toBe(502);
  });

  it("Aarav's mother replaces the photo while Mrs Rao has the piece open: she presses the old one and the new tab says so in words, never in code", async () => {
    signedIn({ "rpc.homework_handed_in_file": { data: [] } });
    const res = await call(FILE, "text/html,application/xhtml+xml,*/*;q=0.8");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await res.text()).toContain("<p>This document is not there any more, or you cannot open it.</p>");
  });
});
