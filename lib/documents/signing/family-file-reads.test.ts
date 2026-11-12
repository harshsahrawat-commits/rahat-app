// What staff read of families' uploads (the signing tail's S6), with Supabase
// mocked: a notice's ask and each family's newest upload, and a child's files
// "from the family", one per notice, each with its notice's title and what it
// asked for. Who may read each file is notice_files_given()'s and
// child_family_files()'s answer, proven in the tenant-isolation suite.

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
  it("lists each notice's newest upload with the notice's title and what it asked for, as child_family_files() answers them", async () => {
    const OTHER = id(5);
    const row = (notice: string, n: number, at: string, title: string, asks: string | null) => ({
      notice_id: notice,
      file_row_id: id(n),
      original_name: `file-${n}.png`,
      given_at: at,
      notice_title: title,
      asks_file: asks,
    });
    const supabase = db({
      "rpc.child_family_files": {
        data: [row(OTHER, 4, "2026-11-13T09:00:00Z", "Bus pass", null), row(NOTICE, 3, "2026-11-12T09:00:00Z", "Aadhaar photo", "A photo of the child's Aadhaar card")],
      },
    });
    expect(await readChildFamilyFiles(supabase as never, AARAV)).toEqual([
      { noticeId: OTHER, rowId: id(4), fileName: "file-4.png", givenAt: "2026-11-13T09:00:00Z", noticeTitle: "Bus pass", asksFile: null },
      { noticeId: NOTICE, rowId: id(3), fileName: "file-3.png", givenAt: "2026-11-12T09:00:00Z", noticeTitle: "Aadhaar photo", asksFile: "A photo of the child's Aadhaar card" },
    ]);
    expect(supabase.callsFor("rpc.child_family_files")[0]!.args[0]).toEqual({ p_student: AARAV });
    // The notice and its attachment are not read as the person: a Class teacher may read neither (#791).
    expect(supabase.callsFor("notices")).toHaveLength(0);
    expect(supabase.callsFor("notice_attachments")).toHaveLength(0);
  });

  it("answers nothing when the family gave no file, and throws a failed read", async () => {
    expect(await readChildFamilyFiles(db({ "rpc.child_family_files": { data: [] } }) as never, AARAV)).toEqual([]);
    await expect(readChildFamilyFiles(db({ "rpc.child_family_files": { error: { code: "XX000", message: "down" } } }) as never, AARAV)).rejects.toThrow();
  });
});
