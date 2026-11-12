// An instruction with a template, for staff (the signing tail's S5), with
// Supabase mocked: the templates "Write a notice" offers, the check of what
// the sender chose, a recipient's own copy and submission, and the sender's
// submissions, newest per person. Who may read each row is row-level
// security's answer, proven in the tenant-isolation suite;
// send_notice_carrying() and give_notice_file() check again on the server.

import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockListWorkspace } = vi.hoisted(() => ({ mockListWorkspace: vi.fn() }));
vi.mock("./reads", () => ({ listWorkspace: mockListWorkspace }));

import { checkTemplateCarry, readAttachableTemplates, readMyCopy, readNoticeTemplate, readSubmissions, submissionPath } from "./notice-templates";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const NOTICE = id(2);
const ME = id(9);

const db = (responses: MockResponses) => createMockSupabase({ user: { id: ME }, responses });

describe("readAttachableTemplates", () => {
  it("offers the person's own templates, then those shared with them, leaving out sheets, uploads and plain documents", async () => {
    const item = (n: number, extra: Record<string, unknown>) => ({ id: id(100 + n), title: `T${n}`, kind: "document", isTemplate: true, ownerName: "Meera Iyer", ...extra });
    mockListWorkspace.mockResolvedValue({
      mine: [item(1, {}), item(2, { isTemplate: false }), item(3, { kind: "sheet" })],
      shared: [item(4, {}), item(5, { kind: "upload" })],
      deleted: [],
    });
    expect(await readAttachableTemplates(db({}) as never, { schoolId: SCHOOL, userId: ME })).toEqual([
      { id: id(101), title: "T1", owner: null },
      { id: id(104), title: "T4", owner: "Meera Iyer" },
    ]);
    expect(mockListWorkspace).toHaveBeenCalledWith(expect.anything(), { schoolId: SCHOOL, userId: ME });
  });
});

describe("checkTemplateCarry", () => {
  const toStaff = { audience: "staff_classes", dueOn: "2026-11-20" };

  it("takes a template on a notice to staff with a deadline", () => {
    expect(checkTemplateCarry({ templateId: id(101).toUpperCase() }, toStaff)).toEqual({ ok: true, carry: { templateId: id(101) } });
  });

  it("refuses a malformed choice, a notice to parents, and one with no deadline", () => {
    expect(checkTemplateCarry(null, toStaff)).toEqual({ ok: false, refusal: "template" });
    expect(checkTemplateCarry({ templateId: "nope" }, toStaff)).toEqual({ ok: false, refusal: "template" });
    expect(checkTemplateCarry({ templateId: id(101) }, { audience: "section", dueOn: "2026-11-20" })).toEqual({ ok: false, refusal: "toStaff" });
    expect(checkTemplateCarry({ templateId: id(101) }, { audience: "staff", dueOn: null })).toEqual({ ok: false, refusal: "needsDeadline" });
  });
});

describe("readMyCopy", () => {
  it("names the person's own copy and their newest submission", async () => {
    const supabase = db({
      "notice_copies.select": { data: { document_id: id(300) } },
      "notice_attachments.select": { data: { template_title: "Syllabus feedback" } },
      "notice_files.select": { data: [{ id: id(400), given_at: "2026-11-12T06:00:00Z" }] },
    });
    expect(await readMyCopy(supabase as never, NOTICE, ME)).toEqual({
      documentId: id(300),
      title: "Syllabus feedback",
      submitted: { rowId: id(400), givenAt: "2026-11-12T06:00:00Z" },
    });
    expect(supabase.callsFor("notice_files")).toContainEqual(expect.objectContaining({ method: "eq", args: ["given_by", ME] }));
  });

  it("answers null when the notice gave the person no copy, and no submission before the first", async () => {
    expect(await readMyCopy(db({ "notice_copies.select": { data: null } }) as never, NOTICE, ME)).toBeNull();
    const fresh = db({
      "notice_copies.select": { data: { document_id: id(300) } },
      "notice_attachments.select": { data: { template_title: "Syllabus feedback" } },
      "notice_files.select": { data: [] },
    });
    expect((await readMyCopy(fresh as never, NOTICE, ME))?.submitted).toBeNull();
  });

  it("throws a failed read rather than offering Submit on a notice it cannot read", async () => {
    await expect(readMyCopy(db({ "notice_copies.select": { error: { message: "boom" } } }) as never, NOTICE, ME)).rejects.toThrow();
  });
});

describe("readSubmissions and readNoticeTemplate", () => {
  const given = (n: number, staff: string | null, at: string, extra: Record<string, unknown> = {}) => ({
    file_row_id: id(500 + n),
    student_id: staff ? null : id(600),
    staff_id: staff,
    name: staff ? `Teacher ${n}` : "Aarav Test",
    file_id: id(700 + n),
    original_name: `copy-${n}.pdf`,
    storage_path: `s/notices/${n}.pdf`,
    given_at: at,
    ...extra,
  });

  it("keeps each person's newest submission, newest first, and leaves out families' files", async () => {
    const supabase = db({
      "rpc.notice_files_given": {
        data: [
          given(1, id(801), "2026-11-12T05:00:00Z"),
          given(2, id(802), "2026-11-12T07:00:00Z"),
          given(3, id(801), "2026-11-12T08:00:00Z"),
          given(4, null, "2026-11-12T09:00:00Z"),
        ],
      },
    });
    expect(await readSubmissions(supabase as never, NOTICE)).toEqual([
      { rowId: id(503), staffId: id(801), name: "Teacher 3", fileName: "copy-3.pdf", givenAt: "2026-11-12T08:00:00Z" },
      { rowId: id(502), staffId: id(802), name: "Teacher 2", fileName: "copy-2.pdf", givenAt: "2026-11-12T07:00:00Z" },
    ]);
    expect(supabase.callsFor("rpc.notice_files_given")[0]!.args[0]).toEqual({ p_notice: NOTICE });
  });

  it("answers null for a notice that carries no template, else its title and the submissions", async () => {
    expect(await readNoticeTemplate(db({ "notice_attachments.select": { data: { template_title: null } } }) as never, NOTICE)).toBeNull();
    const supabase = db({ "notice_attachments.select": { data: { template_title: "Syllabus feedback" } }, "rpc.notice_files_given": { data: [] } });
    expect(await readNoticeTemplate(supabase as never, NOTICE)).toEqual({ title: "Syllabus feedback", submissions: [] });
  });
});

describe("submissionPath", () => {
  it("keeps a submission in the notice's own folder, never the uploads the clock erases", () => {
    expect(submissionPath(SCHOOL, NOTICE, "abc")).toBe(`${SCHOOL}/notices/${NOTICE}/abc.pdf`);
  });
});
