import { beforeEach, describe, expect, it, vi } from "vitest";
import { FAMILY_CERTIFICATE_WORDS } from "@/lib/documents/family-certificates";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { POST } from "./route";

/**
 * A parent taking back the family's request for a certificate, until the
 * school answers it (the office plan's A3), with the session and the
 * database mocked. Who may take it back is proven in the tenant-isolation suite.
 */

const CHILD = "11111111-2222-4333-8444-555555555555";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: { "rpc.parent_child_certificate_requests": { data: [{ id: REQUEST }] }, "rpc.take_back_certificate_request": { data: null }, ...over },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const at = (requestId = REQUEST) => ({ params: Promise.resolve({ studentId: CHILD, requestId }) });
const post = () => new Request(`http://localhost/api/parent/children/${CHILD}/certificates/${REQUEST}/take-back`, { method: "POST" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("taking back a family's request for a certificate", () => {
  it("takes back one of this child's requests as the parent", async () => {
    const db = signedIn();
    expect((await POST(post(), at())).status).toBe(200);
    expect(db.callsFor("rpc.parent_child_certificate_requests")[0]!.args[0]).toEqual({ stu: CHILD });
    expect(db.callsFor("rpc.take_back_certificate_request").map((c) => c.args[0])).toEqual([{ p_request: REQUEST }]);
  });

  it("answers another child's request, or a made-up one, with a 404 and sends nothing", async () => {
    const db = signedIn({ "rpc.parent_child_certificate_requests": { data: [] } });
    expect((await POST(post(), at())).status).toBe(404);
    expect((await POST(post(), at("nope"))).status).toBe(404);
    expect(db.callsFor("rpc.take_back_certificate_request")).toEqual([]);
  });

  it("says so once the school has answered it", async () => {
    signedIn({ "rpc.take_back_certificate_request": { data: null, error: { code: "23514", hint: "certificate_closed" } } });
    const res = await POST(post(), at());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: FAMILY_CERTIFICATE_WORDS.errors.closed });
  });
});
