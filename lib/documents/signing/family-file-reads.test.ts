// What staff read of families' uploads (the signing tail's S6), with Supabase
// mocked: a notice's ask and each family's newest upload, and a child's files
// "from the family", one per notice, labelled only where the person may read
// the notice. Who may read each file is notice_files_given()'s answer,
// proven in the tenant-isolation suite.

import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildFamilyFiles, readNoticeFamilyFiles } from "./family-file-reads";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOTICE = id(2);
const AARAV = id(3);
const DIYA = id(4);
const db = (responses: MockResponses) => createMockSupabase({ user: { id: id(9) }, responses });
const given = (row: number, student: string | null, at: string, name = "Aarav Test") => ({
  file_row_id: id(row),
  student_id: student,
  staff_id: student ? null : id(70),
  name,
  file_id: id(row + 100),
  original_name: `file-${row}.png`,
  storage_path: `x/uploads/y/${id(row + 100)}.png`,
  given_at: at,
});

describe("readNoticeFamilyFiles", () => {
  it("names the file asked for and each family's newest upload, newest first", async () => {
    const supabase = db({
      "notice_attachments.select": { data: { asks_file: "A photo of the Aadhaar card" } },
      "rpc.notice_files_given": {
        data: [given(3, AARAV, "2026-11-12T09:00:00Z"), given(2, DIYA, "2026-11-12T08:00:00Z", "Diya Test"), given(1, AARAV, "2026-11-12T07:00:00Z")],
      },
    });
    expect(await readNoticeFamilyFiles(supabase as never, NOTICE)).toEqual({
      asksFile: "A photo of the Aadhaar card",
      uploads: [
        { rowId: id(3), studentId: AARAV, name: "Aarav Test", fileName: "file-3.png", givenAt: "2026-11-12T09:00:00Z" },
        { rowId: id(2), studentId: DIYA, name: "Diya Test", fileName: "file-2.png", givenAt: "2026-11-12T08:00:00Z" },
      ],
    });
  });

  it("answers null for a notice that asks no file, reading no files", async () => {
    const supabase = db({ "notice_attachments.select": { data: { asks_file: null } } });
    expect(await readNoticeFamilyFiles(supabase as never, NOTICE)).toBeNull();
    expect(supabase.callsFor("rpc.notice_files_given")).toHaveLength(0);
  });
});

describe("readChildFamilyFiles", () => {
  it("lists one upload per notice, the newest, labelled where the person may read the notice", async () => {
    const OTHER = id(5);
    const supabase = db({
      "notice_files.select": { data: [{ notice_id: NOTICE }, { notice_id: OTHER }, { notice_id: NOTICE }] },
      "rpc.notice_files_given": (chain) => {
        const notice = (chain[0]!.args[0] as { p_notice: string }).p_notice;
        return notice === NOTICE
          ? { data: [given(3, AARAV, "2026-11-12T09:00:00Z"), given(2, DIYA, "2026-11-12T08:30:00Z"), given(1, AARAV, "2026-11-12T07:00:00Z")] }
          : { data: [given(4, AARAV, "2026-11-13T09:00:00Z")] };
      },
      "notices.select": { data: [{ id: NOTICE, title: "Class 4 trip" }] },
      "notice_attachments.select": { data: [{ notice_id: NOTICE, asks_file: "A photo of the Aadhaar card" }] },
    });
    expect(await readChildFamilyFiles(supabase as never, AARAV)).toEqual([
      { noticeId: OTHER, rowId: id(4), fileName: "file-4.png", givenAt: "2026-11-13T09:00:00Z", noticeTitle: null, asksFile: null },
      { noticeId: NOTICE, rowId: id(3), fileName: "file-3.png", givenAt: "2026-11-12T09:00:00Z", noticeTitle: "Class 4 trip", asksFile: "A photo of the Aadhaar card" },
    ]);
  });

  it("reads nothing more when the family gave no file, and throws a failed read", async () => {
    const none = db({ "notice_files.select": { data: [] } });
    expect(await readChildFamilyFiles(none as never, AARAV)).toEqual([]);
    expect(none.callsFor("rpc.notice_files_given")).toHaveLength(0);
    await expect(readChildFamilyFiles(db({ "notice_files.select": { error: { code: "XX000", message: "down" } } }) as never, AARAV)).rejects.toThrow();
  });
});
