import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A PDF or photo on its way onto a notice to families, with Supabase and "who
 * is asking" mocked: who may add one, what is checked before a link is made,
 * and the refusals in words. How the bytes are checked and kept is shared with
 * homework's worksheets and tested there (./homework.test.ts); who may write
 * to families is proven in supabase/rls.integration.test.ts.
 */

const { mockStaffForAction, mockUploadUrl, mockDownload, mockUpload, mockRemove } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockUploadUrl: vi.fn(),
  mockDownload: vi.fn(),
  mockUpload: vi.fn(),
  mockRemove: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUploadUrl: mockUploadUrl, download: mockDownload, upload: mockUpload, remove: mockRemove }) } }),
}));

import { keepNoticeFile, noticeFileLink } from "./notice-files";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const FORM = "00000000-0000-4000-8000-0000000000f1";
const audience = (name: string) => ({ audience: name, target_id: null, label: name, sort_order: 0 });
const PDF = { type: "application/pdf", size: 120_000 };

function asStaff(audiences: string[], responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses: { "rpc.notice_audiences": { data: audiences.map(audience) }, ...responses } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "teacher", codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockUploadUrl.mockResolvedValue({ data: { token: "one-time" }, error: null });
  mockDownload.mockResolvedValue({ data: new Blob(["%PDF-1.7 zoo"]), error: null });
  mockUpload.mockResolvedValue({ data: {}, error: null });
  mockRemove.mockResolvedValue({ data: [], error: null });
});

describe("Adding a file to a notice to families", () => {
  it("Mrs Rao, who writes to 4-A's families, gets a one-time link to where her own files come up for the zoo trip's form, never to a file's own address", async () => {
    const supabase = asStaff(["section", "staff"]);
    const link = await noticeFileLink("sunrise", PDF);
    expect(link).toMatchObject({ ok: true, token: "one-time" });
    expect((link as { path: string }).path).toMatch(new RegExp(`^arriving/${SCHOOL}/uploads/user-1/`));
    expect(supabase.callsFor("rpc.notice_audiences")[0]!.args[0]).toEqual({ s: SCHOOL });
  });

  it("a colleague who writes only to staff is told that only a notice to families takes files, and gets no link", async () => {
    asStaff(["staff"]);
    const refused = { ok: false, error: "Only someone who writes to families can add files for them." };
    expect(await noticeFileLink("sunrise", PDF)).toEqual(refused);
    expect(await keepNoticeFile("sunrise", { fileId: FORM, type: PDF.type, name: "zoo.pdf" })).toEqual(refused);
    expect(mockUploadUrl).not.toHaveBeenCalled();
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("a Word file, and one over 10 MB, are refused in words before anyone is asked who they are", async () => {
    expect(await noticeFileLink("sunrise", { type: "application/msword", size: 100 })).toEqual({ ok: false, error: "Choose a PDF or a photo (JPEG or PNG)." });
    expect(await noticeFileLink("sunrise", { type: "image/jpeg", size: 0 })).toEqual({ ok: false, error: "That file is empty." });
    expect(await noticeFileLink("sunrise", { type: "image/jpeg", size: 10 * 1024 * 1024 + 1 })).toEqual({
      ok: false,
      error: "That file is larger than 10 MB. Choose a smaller one.",
    });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("a file named by something that isn't a file's id, and a kind it doesn't take, are turned away before anyone is asked who they are or the file is looked for", async () => {
    const refused = { ok: false, error: "Couldn't add that file. Try again." };
    expect(await keepNoticeFile("sunrise", { fileId: `../${FORM}`, type: PDF.type, name: "zoo.pdf" })).toEqual(refused);
    expect(await keepNoticeFile("sunrise", { fileId: FORM, type: "application/msword", name: "zoo.doc" })).toEqual(refused);
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("the form that arrived is kept under its own name, at its own address; one that isn't the PDF it says it is, is refused", async () => {
    const supabase = asStaff(["classes"]);
    expect(await keepNoticeFile("sunrise", { fileId: FORM, type: PDF.type, name: "Zoo trip form.pdf" })).toEqual({ ok: true, fileId: FORM, name: "Zoo trip form.pdf" });
    const own = `${SCHOOL}/uploads/user-1/${FORM}.pdf`;
    expect(mockDownload.mock.calls[0]![0]).toBe(`arriving/${own}`);
    expect(mockUpload.mock.calls.map((c) => c[0])).toEqual([own]);
    expect(mockRemove.mock.calls).toEqual([[[`arriving/${own}`]]]);
    mockDownload.mockResolvedValue({ data: new Blob(["hello"]), error: null });
    expect(await keepNoticeFile("sunrise", { fileId: FORM, type: PDF.type, name: "Zoo trip form.pdf" })).toEqual({
      ok: false,
      error: "That file isn't the PDF or photo it says it is. Choose it again.",
    });
    expect(supabase.callsFor("rpc.record_upload")).toHaveLength(1);
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });

  it("says why when the person is signed out, or Rahat can't be reached", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await noticeFileLink("sunrise", PDF)).toEqual({ ok: false, error: "Your sign-in has ended. Sign in again, then add it." });
    asStaff([], { "rpc.notice_audiences": { error: { message: "timeout" } } });
    expect(await noticeFileLink("sunrise", PDF)).toEqual({ ok: false, error: "Couldn't add that file. Try again." });
    asStaff(["section"]);
    mockUploadUrl.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await noticeFileLink("sunrise", PDF)).toEqual({ ok: false, error: "Couldn't add that file. Try again." });
  });
});
