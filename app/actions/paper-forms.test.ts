import { beforeEach, describe, expect, it, vi } from "vitest";
import { PAPER_FORM_WORDS as W } from "@/lib/documents/words";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Recording a family's form signed on paper (should-have a80; Harsh, 22
 * December 2026, option a), with Supabase, storage and "who is asking"
 * mocked: what is checked before the database is asked, what is sent, and
 * the database's refusals in words. Who may record it, and that the family
 * then counts as done, is the database's to decide (record_signed_on_paper(),
 * migration 20261223060000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath, mockDownload, mockSignedUpload } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockDownload: vi.fn(),
  mockSignedUpload: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download: mockDownload, createSignedUploadUrl: mockSignedUpload, upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) } }),
}));

import { markPaperFormMistake, paperSlipLink, recordPaperForm } from "./paper-forms";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SHARMA = id(2); // Mrs Sharma, Class teacher of 3-A
const TRIP = id(3); // "Science centre trip", with a consent form each family signs
const AARAV = id(4);
const SLIP = id(5);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9]);

function sharma(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: SHARMA }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role: "teacher" } });
  return supabase;
}

const slip = (over: Partial<Parameters<typeof recordPaperForm>[1]> = {}) => ({
  noticeId: TRIP,
  studentId: AARAV,
  fileId: SLIP,
  type: "image/jpeg",
  answer: "consent",
  ...over,
});
const recorded = { "rpc.record_upload": { data: SLIP }, "rpc.record_signed_on_paper": { data: id(6) } };
const rpcs = (db: ReturnType<typeof sharma>) => db.calls.filter((c) => c.method === "rpc").map((c) => c.table);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockResolvedValue({ data: new Blob([JPEG]), error: null });
  mockSignedUpload.mockResolvedValue({ data: { token: "one-time" }, error: null });
});

describe("Mrs Sharma records Aarav's trip consent slip, signed in ink", () => {
  it("gets a one-time link to put the slip's photo in her own upload folder", async () => {
    sharma();
    const link = await paperSlipLink("sunrise", { type: "image/jpeg", size: 2_000_000 });
    expect(link).toMatchObject({ ok: true, token: "one-time" });
    if (!link.ok) throw new Error("no link");
    expect(link.path).toBe(`arriving/${SCHOOL}/uploads/${SHARMA}/${link.fileId}.jpg`);
    expect(mockSignedUpload).toHaveBeenCalledWith(link.path);
  });

  it("is refused a link for a file that is not a photo or PDF, or is over 10 MB, before anything is asked", async () => {
    sharma();
    expect(await paperSlipLink("sunrise", { type: "image/gif", size: 1000 })).toEqual({ ok: false, error: W.errors.type });
    expect(await paperSlipLink("sunrise", { type: "application/pdf", size: 10 * 1024 * 1024 + 1 })).toEqual({ ok: false, error: W.errors.size });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });

  it("records the photo as her file, then the slip on the notice with the answer ticked, and refreshes the pages that show it", async () => {
    const db = sharma(recorded);
    expect(await recordPaperForm("sunrise", slip())).toEqual({ ok: true });
    expect(mockDownload).toHaveBeenCalledWith(`arriving/${SCHOOL}/uploads/${SHARMA}/${SLIP}.jpg`);
    expect(rpcs(db)).toEqual(["rpc.record_upload", "rpc.record_signed_on_paper"]);
    expect(db.callsFor("rpc.record_upload")[0].args[0]).toMatchObject({ p_school_id: SCHOOL, p_file_id: SLIP, p_original_name: "signed-on-paper.jpg" });
    expect(db.callsFor("rpc.record_signed_on_paper")[0].args[0]).toEqual({ p_notice: TRIP, p_student: AARAV, p_file: SLIP, p_answer: "consent" });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/notices/${TRIP}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/your-class");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${AARAV}`);
  });

  it("asks for the answer ticked on the slip, and asks nothing of the database without one", async () => {
    const db = sharma(recorded);
    expect(await recordPaperForm("sunrise", slip({ answer: "" }))).toEqual({ ok: false, error: W.errors.noAnswer });
    expect(await recordPaperForm("sunrise", slip({ answer: "maybe" }))).toEqual({ ok: false, error: W.errors.noAnswer });
    expect(await recordPaperForm("sunrise", slip({ noticeId: "not-a-notice" }))).toEqual({ ok: false, error: W.errors.failed });
    expect(rpcs(db)).toEqual([]);
  });

  it("turns away a file that is not the photo it says it is, or is over 10 MB, before recording anything", async () => {
    const db = sharma(recorded);
    mockDownload.mockResolvedValueOnce({ data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])]), error: null });
    expect(await recordPaperForm("sunrise", slip())).toEqual({ ok: false, error: W.errors.notThat });
    mockDownload.mockResolvedValueOnce({ data: new Blob([JPEG, new Uint8Array(10 * 1024 * 1024)]), error: null });
    expect(await recordPaperForm("sunrise", slip())).toEqual({ ok: false, error: W.errors.size });
    // Not there where it came up, nor kept at its own address by an earlier request.
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "not there" } }).mockResolvedValueOnce({ data: null, error: { message: "not there" } });
    expect(await recordPaperForm("sunrise", slip())).toEqual({ ok: false, error: W.errors.failed });
    expect(rpcs(db)).toEqual([]);
  });

  it("puts the database's refusals in words: not hers to record, no form, already signed on Rahat, and a notice its sender closed meanwhile", async () => {
    const cases: [string | undefined, string][] = [
      ["paper_not_yours", W.errors.notYours],
      ["paper_no_form", W.errors.noForm],
      ["paper_signed_on_rahat", W.errors.signedOnRahat],
      ["paper_file", W.errors.notThat],
      ["paper_answer", W.errors.noAnswer],
      // Mrs Sharma has "Your Class" open when the trip notice's sender closes it: she is told why, not to try again.
      ["notice_closed", W.errors.closed],
      [undefined, W.errors.failed],
    ];
    for (const [hint, words] of cases) {
      sharma({ ...recorded, "rpc.record_signed_on_paper": { error: { message: "refused", hint } } });
      expect(await recordPaperForm("sunrise", slip())).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing for someone who is not signed in as staff", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect((await recordPaperForm("sunrise", slip())).ok).toBe(false);
    expect((await paperSlipLink("sunrise", { type: "image/png", size: 100 })).ok).toBe(false);
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });
});

describe("Mrs Sharma marks a slip she recorded beside the wrong child a mistake", () => {
  const PAPER = id(6);
  const wrong = { paperId: PAPER, studentId: AARAV };

  it("marks it through the database and refreshes Aarav's page, the notices and Your Class, where his family shows as waiting again", async () => {
    const db = sharma({ "rpc.mark_paper_form_mistake": { data: null } });
    expect(await markPaperFormMistake("sunrise", wrong)).toEqual({ ok: true });
    expect(db.calls).toContainEqual(expect.objectContaining({ table: "rpc.mark_paper_form_mistake", method: "rpc", args: [{ p_paper: PAPER }] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${AARAV}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/notices", "layout");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/your-class");
  });

  it("puts the database's refusals in words: not hers to mark, already marked", async () => {
    const cases: [string | undefined, string][] = [
      ["paper_not_yours", W.errors.mistakeNotYours],
      ["paper_mistake_marked", W.errors.mistakeAlready],
      [undefined, W.errors.mistakeFailed],
    ];
    for (const [hint, words] of cases) {
      sharma({ "rpc.mark_paper_form_mistake": { error: { message: "refused", hint } } });
      expect(await markPaperFormMistake("sunrise", wrong)).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks nothing of the database for a slip or child that is not a Rahat id, or for someone not signed in as staff", async () => {
    const db = sharma();
    expect(await markPaperFormMistake("sunrise", { paperId: "slip-1", studentId: AARAV })).toEqual({ ok: false, error: W.errors.mistakeFailed });
    expect(await markPaperFormMistake("sunrise", { paperId: PAPER, studentId: "aarav" })).toEqual({ ok: false, error: W.errors.mistakeFailed });
    expect(rpcs(db)).toEqual([]);
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect((await markPaperFormMistake("sunrise", wrong)).ok).toBe(false);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
