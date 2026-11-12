// A file given in answer to a notice, for staff (the signing tail's S5): the
// sender's through notice_files_given(), the giver's own through their own
// rows, both read as the person; the bytes are fetched with the secret key
// only then. Who may read which is the tenant-isolation suite's.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockDownload: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload }) } }) }));

import { GET } from "./route";

const SCHOOL = "eeeeeeee-0000-4000-8000-000000000001";
const NOTICE = "eeeeeeee-0000-4000-8000-0000000000cc";
const ROW = "eeeeeeee-0000-4000-8000-0000000000f1";
const FILE = "eeeeeeee-0000-4000-8000-0000000000f2";

function signedIn(responses: MockResponses) {
  const userId = `t-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const call = (notice = NOTICE, row = ROW, school = SCHOOL) =>
  GET(new Request(`http://localhost/api/notices/${notice}/files/${row}?school=${school}`), { params: Promise.resolve({ noticeId: notice, fileRowId: row }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([new Uint8Array([37, 80, 68, 70])]), error: null });
});

describe("GET /api/notices/[noticeId]/files/[fileRowId]", () => {
  it("gives the notice's sender a colleague's submission", async () => {
    const supabase = signedIn({
      "rpc.notice_files_given": { data: [{ file_row_id: ROW, storage_path: "s/notices/n/a.pdf", original_name: "Ritu Sharma - Syllabus feedback.pdf" }] },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("Ritu Sharma");
    expect(supabase.callsFor("rpc.notice_files_given")[0]!.args[0]).toEqual({ p_notice: NOTICE });
    expect(supabase.callsFor("notice_files")).toEqual([]);
    expect(mockDownload).toHaveBeenCalledWith("s/notices/n/a.pdf");
  });

  it("gives the giver their own submission through their own rows", async () => {
    const supabase = signedIn({
      "rpc.notice_files_given": { data: [] },
      "notice_files.select": { data: { file_id: FILE } },
      "files.select": { data: { storage_path: "s/notices/n/b.pdf", original_name: "Mine.pdf" } },
    });
    expect((await call()).status).toBe(200);
    expect(supabase.callsFor("notice_files")).toContainEqual(expect.objectContaining({ method: "eq", args: ["notice_id", NOTICE] }));
    expect(mockDownload).toHaveBeenCalledWith("s/notices/n/b.pdf");
  });

  it("answers a file the person may not read, or a malformed address, with nothing fetched", async () => {
    signedIn({ "rpc.notice_files_given": { data: [] }, "notice_files.select": { data: null } });
    expect((await call()).status).toBe(404);
    signedIn({ "rpc.notice_files_given": { data: [] }, "notice_files.select": { data: { file_id: FILE } }, "files.select": { data: null } });
    expect((await call()).status).toBe(404);
    signedIn({});
    expect((await call("nope")).status).toBe(400);
    expect((await call(NOTICE, ROW, "nope")).status).toBe(400);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("is a 502 when a read fails, and a 401 when nobody is signed in", async () => {
    signedIn({ "rpc.notice_files_given": { error: { message: "boom" } } });
    expect((await call()).status).toBe(502);
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
  });
});
