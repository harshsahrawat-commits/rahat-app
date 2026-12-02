import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A leaving child's school transfer package for the family (L8c), with the
 * session mocked: a stranger's child and a malformed id get the same 404, a
 * failed read is a 502 and never an empty package, and only the package's
 * own fields go out. Who may read it is transfer_package_for_family()'s, proven in the
 * tenant-isolation suite.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-8888-7777-6666-555555555555";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "NextGen Public School", class_label: "3-A" }] } };
const PART = { part: "transfer_certificate", applies: true, ready: true, issue_id: "i1", number: "NGPS/CT/2026-27/0004", issued_on: "2026-12-14", last_day: "2026-12-15", recorded: true };

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const call = (studentId = STUDENT) =>
  GET(new Request(`http://localhost/api/parent/children/${studentId}/transfer-package`), { params: Promise.resolve({ studentId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the family's school transfer package, as the parent app asks for it", () => {
  it("asks a signed-out visitor to sign in again", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
  });

  it("gives Aarav's family his package, for his own school, with only the package's own fields", async () => {
    const supabase = signedIn({ ...OWN, "rpc.transfer_package_for_family": { data: [{ ...PART, storage_path: "s1/issued/i1.pdf" }] } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, parts: [PART] });
    expect(supabase.callsFor("rpc.transfer_package_for_family")[0]!.args[0]).toEqual({ p_school: "s1", p_student: STUDENT });
  });

  it("answers a child not on the family's list, and a malformed address, with the same not found, asking nothing of the package", async () => {
    const supabase = signedIn(OWN);
    for (const id of [OTHER, "not-a-child"]) {
      const res = await call(id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    }
    expect(supabase.callsFor("rpc.transfer_package_for_family")).toEqual([]);
  });

  it("a refused package is answered as not found, and a failed read as a failure, never as an empty package", async () => {
    signedIn({ ...OWN, "rpc.transfer_package_for_family": { data: null, error: { code: "42501", hint: "transfer_not_allowed", message: "no" } } });
    expect((await call()).status).toBe(404);
    signedIn({ ...OWN, "rpc.transfer_package_for_family": { data: null, error: { code: "08006", message: "connection failure" } } });
    const res = await call();
    expect(res.status).toBe(502);
    expect((await res.json()).ok).toBe(false);
  });
});
