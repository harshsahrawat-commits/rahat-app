// Submitting one's copy of a notice's template (the signing tail's S5), with
// the staff check, the reads, the printer and the file store mocked: the
// person's own copy is read first, printed as Download prints it, kept, and
// given as the person; the refusals are said in words. Who may give a file
// on which notice is give_notice_file()'s, proven in the tenant-isolation suite.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction, mockRevalidatePath, mockReadDocument, mockReadLook, mockPrintPdf, mockFileServerPdf } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockReadDocument: vi.fn(),
  mockReadLook: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockFileServerPdf: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/documents/reads", () => ({ readDocument: mockReadDocument }));
vi.mock("@/lib/documents/look-read", () => ({ readDocumentLook: mockReadLook }));
vi.mock("@/lib/documents/print/page", () => ({ printablePage: async () => "<html></html>" }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/documents/issuing", () => ({ fileServerPdf: mockFileServerPdf }));

import { submitNoticeCopy } from "./notice-copies";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const NOTICE = "00000000-0000-4000-8000-0000000000cc";
const DOC = "00000000-0000-4000-8000-0000000000d1";
const FILE = "00000000-0000-4000-8000-0000000000f1";
const ME = "00000000-0000-4000-8000-000000000009";

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: ME }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "teacher", fullName: "Ritu Sharma", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockReadLook.mockResolvedValue({ font: "noto-sans", letterhead: null });
  mockReadDocument.mockResolvedValue({ kind: "document", title: "Syllabus feedback", body: { type: "doc", content: [] }, deletedAt: null });
  mockPrintPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  mockFileServerPdf.mockResolvedValue(FILE);
});

describe("submitNoticeCopy", () => {
  it("prints the person's own copy, keeps it in the notice's folder under their name, and gives it as them", async () => {
    const supabase = asStaff({ "notice_copies.select": { data: { document_id: DOC } }, "rpc.give_notice_file": { data: "row" } });
    expect(await submitNoticeCopy("sunrise", NOTICE.toUpperCase())).toEqual({ ok: true });
    expect(mockReadDocument).toHaveBeenCalledWith(supabase, { schoolId: SCHOOL, documentId: DOC, userId: ME });
    const filed = mockFileServerPdf.mock.calls[0]![0];
    expect(filed).toMatchObject({ schoolId: SCHOOL, userId: ME, name: "Ritu Sharma - Syllabus feedback.pdf" });
    expect(filed.path.startsWith(`${SCHOOL}/notices/${NOTICE}/`)).toBe(true);
    expect(supabase.callsFor("rpc.give_notice_file")[0]!.args[0]).toEqual({ p_notice: NOTICE, p_student: null, p_file: FILE });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("refuses a notice that gave the person no copy, a copy in Deleted, and a malformed id, printing nothing", async () => {
    asStaff({ "notice_copies.select": { data: null } });
    expect(await submitNoticeCopy("sunrise", NOTICE)).toEqual({ ok: false, error: "This notice asks no copy of you." });
    asStaff({ "notice_copies.select": { data: { document_id: DOC } } });
    mockReadDocument.mockResolvedValueOnce({ kind: "document", title: "x", body: null, deletedAt: "2026-11-12T05:00:00Z" });
    expect(await submitNoticeCopy("sunrise", NOTICE)).toEqual({ ok: false, error: "Your copy is in Deleted. Put it back, then submit it." });
    expect(await submitNoticeCopy("sunrise", "nope")).toMatchObject({ ok: false });
    expect(mockPrintPdf).not.toHaveBeenCalled();
    expect(mockFileServerPdf).not.toHaveBeenCalled();
  });

  it("says when the notice was withdrawn since, and when the PDF could not be made", async () => {
    asStaff({
      "notice_copies.select": { data: { document_id: DOC } },
      "rpc.give_notice_file": { error: { code: "23514", hint: "notice_file", message: "withdrawn" } },
    });
    expect(await submitNoticeCopy("sunrise", NOTICE)).toEqual({ ok: false, error: "Your copy isn't in your Workspace any more, or the notice was withdrawn." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();

    asStaff({ "notice_copies.select": { data: { document_id: DOC } } });
    mockPrintPdf.mockRejectedValueOnce(new Error("no browser"));
    expect(await submitNoticeCopy("sunrise", NOTICE)).toEqual({ ok: false, error: "Couldn't make the PDF of your copy. Try again in a moment." });
  });

  it("asks a signed-out person to sign in", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await submitNoticeCopy("sunrise", NOTICE)).toMatchObject({ ok: false });
    expect(mockReadDocument).not.toHaveBeenCalled();
  });
});
