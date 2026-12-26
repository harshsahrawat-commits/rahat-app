// A worksheet or photo on a child's homework, for the family. Whose child it
// is and which class's homework is the database's rule (homework_file() with
// the child named), tested on a real one (supabase/rls.integration.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const AARAV = "dddddddd-0000-4000-8000-0000000000a1";
const FILE = "dddddddd-0000-4000-8000-0000000000f1";

function signedIn(responses: MockResponses) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (student = AARAV, file = FILE, accept?: string) =>
  GET(new Request(`http://localhost/api/parent/children/${student}/homework/files/${file}`, accept ? { headers: { accept } } : undefined), {
    params: Promise.resolve({ studentId: student, fileId: file }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob(["photo"]), error: null });
});

describe("GET /api/parent/children/[studentId]/homework/files/[fileId]", () => {
  it("opens the photo of page 12 for Aarav's mother, asked for with her child named", async () => {
    const supabase = signedIn({
      "rpc.homework_file": { data: [{ storage_path: "s/uploads/u/b.jpg", content_type: "image/jpeg", original_name: "page 12.jpg" }] },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Content-Disposition")).toMatch(/^inline; /);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toBe("photo");
    expect(supabase.callsFor("rpc.homework_file")[0]!.args[0]).toEqual({ p_file: FILE, p_student: AARAV });
  });

  it("answers another family's child, a worksheet taken off, and a malformed address alike, with nothing fetched", async () => {
    signedIn({ "rpc.homework_file": { data: [] } });
    for (const res of [await call(), await call("nope"), await call(AARAV, "nope")]) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: "That worksheet isn't on your child's homework now." });
    }
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("a malformed child is never dropped from the question, which would ask the staff's rule instead", async () => {
    const supabase = signedIn({ "rpc.homework_file": { data: [{ storage_path: "x", content_type: "image/jpeg", original_name: "x" }] } });
    expect((await call("")).status).toBe(404);
    expect(supabase.callsFor("rpc.homework_file")).toHaveLength(0);
  });

  it("signed out is a 401, a read that fails a 502, and a parent who opens 31 in a minute waits", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    signedIn({ "rpc.homework_file": { error: { message: "timeout" } } });
    expect((await call()).status).toBe(502);
    signedIn({ "rpc.homework_file": { data: [] } });
    for (let i = 0; i < 30; i++) expect((await call()).status).toBe(404);
    const waited = await call();
    expect(waited.status).toBe(429);
    expect(Number(waited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("Mrs Rao takes the worksheet off while Aarav's page is open: his mother presses its name and the new tab says so in words, never in code", async () => {
    signedIn({ "rpc.homework_file": { data: [] } });
    const res = await call(AARAV, FILE, "text/html,application/xhtml+xml,*/*;q=0.8");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toContain("<p>That worksheet isn't on your child's homework now.</p>");
  });
});
