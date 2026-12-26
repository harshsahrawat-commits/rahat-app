import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { serveUpload } from "@/lib/documents/serve-upload";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Homework's actions, with Supabase and "who is asking" mocked. The
 * database's own rules (whose class it is, the due day, who reads it) are
 * proven in supabase/rls.integration.test.ts; here: the checks that come
 * first, which function is called with what, and the refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath, mockUploadUrl, mockDownload, mockUpload, mockRemove } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockUploadUrl: vi.fn(),
  mockDownload: vi.fn(),
  mockUpload: vi.fn(),
  mockRemove: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUploadUrl: mockUploadUrl, download: mockDownload, upload: mockUpload, remove: mockRemove }) } }),
}));

import { changeHomework, deleteHomework, homeworkFileLink, keepHomeworkFile, markHomeworkNotDone, setHomework } from "./homework";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KEY = id(1);
const HINDI_4A = id(2);
const HINDI_4B = id(3);
const PIECE = id(4);
const WORKSHEET = id(6);
const PHOTO = id(7);
const SCHOOL = id(9);

function setup(responses: MockResponses = {}, role = "teacher") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(8), role, fullName: "Mrs Rao", codes: [] },
  });
  return supabase;
}

const fresh = { key: KEY, classIds: [HINDI_4A, HINDI_4B], body: "  Write page 12 again ", dueOn: "2027-01-07", fileIds: [] as string[] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Setting homework", () => {
  it("Mrs Rao sets \"Write page 12 again\" for 4-A and 4-B due on Thursday, with the form's own key and the words trimmed", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [PIECE, id(5)] } });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_homework")[0]!.args[0]).toEqual({
      p_key: KEY,
      p_groups: [HINDI_4A, HINDI_4B],
      p_body: "Write page 12 again",
      p_due_on: "2027-01-07",
      p_files: [],
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("her worksheet and the photo go on it in the order she added them", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [PIECE] } });
    expect(await setHomework("sunrise", { ...fresh, fileIds: [WORKSHEET, PHOTO] })).toEqual({ ok: true });
    expect((supabase.callsFor("rpc.set_homework")[0]!.args[0] as { p_files: string[] }).p_files).toEqual([WORKSHEET, PHOTO]);
  });

  it("a class ticked twice is sent once", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [PIECE] } });
    await setHomework("sunrise", { ...fresh, classIds: [HINDI_4A, HINDI_4A] });
    expect((supabase.callsFor("rpc.set_homework")[0]!.args[0] as { p_groups: string[] }).p_groups).toEqual([HINDI_4A]);
  });

  it("no class, no words, too many words, or no due day is refused in plain words before the database is asked", async () => {
    const supabase = setup();
    const refused: [Partial<typeof fresh>, string][] = [
      [{ classIds: [] }, "Pick at least one class."],
      [{ body: "   " }, "Write what the homework is."],
      [{ body: "a".repeat(2001) }, "Homework is up to 2,000 characters. Shorten it a little."],
      [{ dueOn: "" }, "Pick the day it is due."],
      [{ dueOn: "2027-02-30" }, "Pick a school day after today, in this school year."],
      [{ fileIds: [10, 11, 12, 13, 14, 15].map(id) }, "Homework takes up to 5 worksheets or photos."],
    ];
    for (const [change, error] of refused) expect(await setHomework("sunrise", { ...fresh, ...change }), error).toEqual({ ok: false, error });
    expect(supabase.callsFor("rpc.set_homework")).toHaveLength(0);
    // 2,000 characters is the most, and allowed.
    expect(await setHomework("sunrise", { ...fresh, body: "a".repeat(2000) })).toEqual({ ok: true });
  });

  it("a PE teacher who ticks 24 classes is told how many go at a time, and 20 are allowed", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [] } });
    const classes = (n: number) => Array.from({ length: n }, (_, i) => id(100 + i));
    expect(await setHomework("sunrise", { ...fresh, classIds: classes(24) })).toEqual({ ok: false, error: "Pick up to 20 classes at a time." });
    expect(await setHomework("sunrise", { ...fresh, classIds: classes(21) })).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.set_homework")).toHaveLength(0);
    expect(await setHomework("sunrise", { ...fresh, classIds: classes(20) })).toEqual({ ok: true });
  });

  it("each refusal of the database is said in plain words", async () => {
    const hints: [string, string][] = [
      ["homework_not_yours", "Only a teacher of that class sets or changes its homework."],
      ["homework_due_day", "Pick a school day after today, in this school year."],
      ["homework_no_children", "One class has no children on that day, so no family would read it."],
      ["homework_classes", "Pick at least one class."],
      ["homework_file", "One of the worksheets is no longer there. Remove it, then add it again."],
    ];
    for (const [hint, error] of hints) {
      setup({ "rpc.set_homework": { error: { message: "refused", hint } } });
      expect(await setHomework("sunrise", fresh), hint).toEqual({ ok: false, error });
    }
    setup({ "rpc.set_homework": { error: { message: "timeout" } } });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't save that. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("a person who can't be read hears \"Couldn't reach Rahat\", never a wrong refusal", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: false, error: "Please sign in again." });
  });
});

describe("Changing and deleting homework", () => {
  it("Mrs Rao corrects \"page 12\" to \"page 21\" for one class, and the worksheet on it stays", async () => {
    const supabase = setup({ "homework.select": { data: { changed_at: null } }, "rpc.change_homework": { data: true } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "Write page 21 again", dueOn: "2027-01-07", fileIds: [WORKSHEET] })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.change_homework")[0]!.args[0]).toEqual({
      p_homework: PIECE,
      p_body: "Write page 21 again",
      p_due_on: "2027-01-07",
      p_files: [WORKSHEET],
    });
  });

  it("Mrs Rao corrects only the words: no list of worksheets is sent, so they stay on the piece as they are", async () => {
    const supabase = setup({ "homework.select": { data: { changed_at: null } }, "rpc.change_homework": { data: true } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "Write page 21 again", dueOn: "2027-01-07", fileIds: null })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.change_homework")[0]!.args[0]).toEqual({ p_homework: PIECE, p_body: "Write page 21 again", p_due_on: "2027-01-07" });
  });

  it("Mrs Rao takes the last worksheet off: an empty list is sent, which takes it off the piece", async () => {
    const supabase = setup({ "homework.select": { data: { changed_at: null } }, "rpc.change_homework": { data: true } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "Write page 21 again", dueOn: "2027-01-07", fileIds: [] })).toEqual({ ok: true });
    expect((supabase.callsFor("rpc.change_homework")[0]!.args[0] as { p_files: string[] }).p_files).toEqual([]);
  });

  it("Mrs Rao's page number does not undo the substitute's move to Monday: a piece changed since her page opened is refused, and nothing is written", async () => {
    const supabase = setup({
      "homework.select": { data: { changed_at: "2027-01-05T09:10:00.123456+00:00", body: "Write page 12 again", due_on: "2027-01-11", files: [] } },
      "rpc.change_homework": { data: true },
    });
    const hers = { homeworkId: PIECE, body: "Write page 21 again", dueOn: "2027-01-07", fileIds: null };
    const refused = { ok: false, error: "This homework has changed since you opened it. Reload the page." };
    expect(await changeHomework("sunrise", { ...hers, changedAt: null })).toEqual(refused);
    expect(await changeHomework("sunrise", { ...hers, changedAt: "2027-01-04T08:00:00+00:00" })).toEqual(refused);
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
    // Opened after that change, it saves.
    expect(await changeHomework("sunrise", { ...hers, changedAt: "2027-01-05T09:10:00.123456+00:00" })).toEqual({ ok: true });
  });

  it("Mrs Rao's own Save went through but its answer was lost: pressing Save again is done, not refused as somebody else's change", async () => {
    // Her first Save moved the time on; the piece already says her words, for her day.
    const saved = { changed_at: "2027-01-05T09:10:00.123456+00:00", body: "Write page 21 again", due_on: "2027-01-07", files: [] };
    const hers = { homeworkId: PIECE, changedAt: null, body: "  Write page 21 again\n", dueOn: "2027-01-07", fileIds: null };
    const supabase = setup({ "homework.select": { data: saved }, "rpc.change_homework": { data: false } });
    expect(await changeHomework("sunrise", hers)).toEqual({ ok: true });
    // The page she goes back to is read afresh, as after any save.
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    // The same words for another day, or other words for the same day, are a colleague's change, and stay.
    const refused = { ok: false, error: "This homework has changed since you opened it. Reload the page." };
    expect(await changeHomework("sunrise", { ...hers, dueOn: "2027-01-08" })).toEqual(refused);
    expect(await changeHomework("sunrise", { ...hers, body: "Write page 12 again" })).toEqual(refused);
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
  });

  it("a Save that also put a worksheet on is done too when it is repeated, once the piece holds the same worksheets in the same order", async () => {
    const saved = {
      changed_at: "2027-01-05T09:10:00.123456+00:00",
      body: "Write page 21 again",
      due_on: "2027-01-07",
      files: [{ file_id: PHOTO, position: 2 }, { file_id: WORKSHEET, position: 1 }],
    };
    const hers = { homeworkId: PIECE, changedAt: null, body: "Write page 21 again", dueOn: "2027-01-07", fileIds: [WORKSHEET, PHOTO] };
    const supabase = setup({ "homework.select": { data: saved }, "rpc.change_homework": { data: false } });
    expect(await changeHomework("sunrise", hers)).toEqual({ ok: true });
    // Other worksheets than the piece holds are not what is saved, so nothing says they are.
    expect(await changeHomework("sunrise", { ...hers, fileIds: [WORKSHEET] })).toMatchObject({ ok: false });
    expect(await changeHomework("sunrise", { ...hers, fileIds: [] })).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
  });

  it("when what it says now can't be read, nothing is written and she hears \"Couldn't reach Rahat\"", async () => {
    const supabase = setup({ "homework.select": { error: { message: "timeout" } }, "rpc.change_homework": { data: true } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "x", dueOn: "2027-01-07", fileIds: null })).toEqual({
      ok: false,
      error: "Couldn't reach Rahat just now. Try again.",
    });
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
  });

  it("Mr Khan, who does not teach that class, is told so, and a piece deleted meanwhile says it is gone", async () => {
    setup({ "homework.select": { data: null }, "rpc.change_homework": { error: { message: "refused", hint: "homework_not_yours" } }, "rpc.delete_homework": { error: { message: "gone", hint: "homework_gone" } } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "x", dueOn: "2027-01-07", fileIds: null })).toEqual({
      ok: false,
      error: "Only a teacher of that class sets or changes its homework.",
    });
    expect(await deleteHomework("sunrise", PIECE)).toEqual({ ok: false, error: "That homework was already deleted." });
  });

  it("deletes the piece asked about, and nothing for an address that names none", async () => {
    const supabase = setup({ "rpc.delete_homework": { data: null } });
    expect(await deleteHomework("sunrise", "not-an-id")).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.delete_homework")).toHaveLength(0);
    expect(await deleteHomework("sunrise", PIECE)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.delete_homework")[0]!.args[0]).toEqual({ p_homework: PIECE });
  });
});

describe("Adding a worksheet or photo", () => {
  const PDF = new TextEncoder().encode("%PDF-1.7 page 12");
  const teaches: MockResponses = { "rpc.groups_i_set_homework": { data: [HINDI_4A] }, "teaching_groups.select": { data: [{ id: HINDI_4A }] }, "rpc.record_upload": { data: WORKSHEET } };

  beforeEach(() => {
    mockUploadUrl.mockResolvedValue({ data: { token: "t0k" }, error: null });
    mockDownload.mockResolvedValue({ data: new Blob([PDF]), error: null });
    mockUpload.mockResolvedValue({ data: {}, error: null });
    mockRemove.mockResolvedValue({ data: [], error: null });
  });

  it("Mrs Rao's PDF gets a one-time link to where her own files come up", async () => {
    setup(teaches);
    const link = await homeworkFileLink("sunrise", { type: "application/pdf", size: 120_000 });
    if (!link.ok) throw new Error(link.error);
    expect(link).toMatchObject({ token: "t0k", path: `arriving/${SCHOOL}/uploads/user-1/${link.fileId}.pdf` });
    expect(mockUploadUrl).toHaveBeenCalledWith(link.path);
  });

  it("a Word file, or one over 10 MB, is refused in plain words before anything is sent", async () => {
    setup(teaches);
    expect(await homeworkFileLink("sunrise", { type: "application/msword", size: 100 })).toEqual({ ok: false, error: "Choose a PDF or a photo (JPEG or PNG)." });
    expect(await homeworkFileLink("sunrise", { type: "image/jpeg", size: 10 * 1024 * 1024 + 1 })).toEqual({
      ok: false,
      error: "That file is larger than 10 MB. Choose a smaller one.",
    });
    expect(await homeworkFileLink("sunrise", { type: "application/pdf", size: 0 })).toEqual({ ok: false, error: "That file is empty." });
    expect(mockUploadUrl).not.toHaveBeenCalled();
  });

  it("a clerk who sets no class's homework gets no link; the admin, who may change any piece, does", async () => {
    setup({ "rpc.groups_i_set_homework": { data: [] } }, "clerk");
    expect(await homeworkFileLink("sunrise", { type: "image/png", size: 100 })).toEqual({
      ok: false,
      error: "Only a teacher of that class sets or changes its homework.",
    });
    expect(await keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "x.pdf" })).toMatchObject({ ok: false });
    expect(mockUploadUrl).not.toHaveBeenCalled();
    expect(mockDownload).not.toHaveBeenCalled();
    setup({ "rpc.groups_i_set_homework": { data: [] } }, "admin");
    expect(await homeworkFileLink("sunrise", { type: "image/png", size: 100 })).toMatchObject({ ok: true });
  });

  it("a teacher whose only class is at another school puts no file in this one, and hears so in the same words", async () => {
    setup({ "rpc.groups_i_set_homework": { data: [HINDI_4A] }, "teaching_groups.select": { data: [] } });
    expect(await homeworkFileLink("sunrise", { type: "image/png", size: 100 })).toEqual({
      ok: false,
      error: "Only a teacher of that class sets or changes its homework.",
    });
    expect(mockUploadUrl).not.toHaveBeenCalled();
  });

  it("the PDF that arrived is fingerprinted and recorded as hers, under the name she gave it", async () => {
    const supabase = setup(teaches);
    expect(await keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "Page 12.pdf" })).toEqual({
      ok: true,
      fileId: WORKSHEET,
      name: "Page 12.pdf",
    });
    // Read where it came up, and kept in her own folder, where the database looks for it.
    const kept = `${SCHOOL}/uploads/user-1/${WORKSHEET}.pdf`;
    expect(mockDownload.mock.calls).toEqual([[`arriving/${kept}`]]);
    expect(mockUpload.mock.calls).toEqual([[kept, PDF, { contentType: "application/pdf" }]]);
    expect(mockRemove.mock.calls).toEqual([[[`arriving/${kept}`]]]);
    expect(supabase.callsFor("rpc.record_upload")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_file_id: WORKSHEET,
      p_original_name: "Page 12.pdf",
      p_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it("a web page renamed to page12.pdf is refused and never recorded, and one that did not arrive says so", async () => {
    const supabase = setup(teaches);
    mockDownload.mockResolvedValueOnce({ data: new Blob(["<html><script>"]), error: null });
    expect(await keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "page12.pdf" })).toEqual({
      ok: false,
      error: "That file isn't the PDF or photo it says it is. Choose it again.",
    });
    mockDownload.mockResolvedValue({ data: null, error: { message: "not found" } });
    expect(await keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "page12.pdf" })).toEqual({
      ok: false,
      error: "Couldn't add that file. Try again.",
    });
    expect(supabase.callsFor("rpc.record_upload")).toHaveLength(0);
  });

  it("when Rahat can't read whose homework she sets, nobody gets a place to put a file", async () => {
    const unread = { "rpc.groups_i_set_homework": { data: null, error: { code: "57014", message: "timeout" } } };
    const supabase = setup(unread, "clerk");
    const refused = { ok: false, error: "Couldn't reach Rahat just now. Try again." };
    expect(await homeworkFileLink("sunrise", { type: "image/png", size: 100 })).toEqual(refused);
    expect(await keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "x.pdf" })).toEqual(refused);
    expect(mockUploadUrl).not.toHaveBeenCalled();
    expect(mockDownload).not.toHaveBeenCalled();
    expect(supabase.callsFor("rpc.record_upload")).toHaveLength(0);
  });

  it("an id that is no id never becomes part of an address in the store", async () => {
    const supabase = setup(teaches);
    for (const fileId of ["../../other-school/uploads/user-2/x", `${WORKSHEET}/..`, ""]) {
      expect(await keepHomeworkFile("sunrise", { fileId, type: "application/pdf", name: "page12.pdf" }), fileId).toEqual({ ok: false, error: "Couldn't add that file. Try again." });
    }
    expect(mockDownload).not.toHaveBeenCalled();
    expect(supabase.callsFor("rpc.record_upload")).toHaveLength(0);
  });

  it("a worksheet the database will not record is not shown to Mrs Rao as kept", async () => {
    setup({ ...teaches, "rpc.record_upload": { data: null, error: { code: "42501", message: "no", hint: "documents_file" } } });
    expect(await keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "page12.pdf" })).toEqual({
      ok: false,
      error: "Couldn't add that file. Try again.",
    });
  });

  it("a file that said it was small and arrives over 10 MB is refused and never recorded; one of exactly 10 MB is kept", async () => {
    const supabase = setup(teaches);
    const arrives = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set(PDF);
      mockDownload.mockResolvedValueOnce({ data: new Blob([bytes]), error: null });
      return keepHomeworkFile("sunrise", { fileId: WORKSHEET, type: "application/pdf", name: "page12.pdf" });
    };
    expect(await arrives(10 * 1024 * 1024 + 1)).toEqual({ ok: false, error: "That file is larger than 10 MB. Choose a smaller one." });
    expect(supabase.callsFor("rpc.record_upload")).toHaveLength(0);
    expect(await arrives(10 * 1024 * 1024)).toMatchObject({ ok: true });
  });

  describe("a photo of page 12, taken at Mrs Rao's kitchen table with the place switched on in her phone", () => {
    /** The store: what was put at each address, and what is there now. */
    const store = new Map<string, Uint8Array>();
    const ADDRESS = `${SCHOOL}/uploads/user-1/${PHOTO}.jpg`;
    const keep = () => keepHomeworkFile("sunrise", { fileId: PHOTO, type: "image/jpeg", name: "page12.jpg" });
    const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
    let taken: Uint8Array<ArrayBuffer>;
    beforeEach(async () => {
      taken = new Uint8Array(
        await sharp({ create: { width: 40, height: 30, channels: 3, background: "#f4f1e8" } })
          .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "28/1 36/1 50/1" } })
          .withMetadata({ orientation: 6 })
          .jpeg()
          .toBuffer(),
      );
      store.clear();
      store.set(`arriving/${ADDRESS}`, taken);
      mockDownload.mockImplementation(async (path: string) =>
        store.has(path) ? { data: new Blob([new Uint8Array(store.get(path)!)]), error: null } : { data: null, error: { message: "not found" } },
      );
      mockRemove.mockImplementation(async (paths: string[]) => ({ data: paths.filter((path) => store.delete(path)), error: null }));
      mockUpload.mockImplementation(async (path: string, bytes: Uint8Array) => {
        store.set(path, bytes);
        return { data: { path }, error: null };
      });
    });

    it("the one Aarav's mother opens has no place in it and stands upright, and Rahat's fingerprint is of that one", async () => {
      expect(Buffer.from((await sharp(taken).metadata()).exif!).toString("latin1")).toContain("N\0");
      const supabase = setup(teaches);
      expect(await keep()).toMatchObject({ ok: true, fileId: PHOTO });
      expect([...store.keys()]).toEqual([ADDRESS]);

      const served = await serveUpload({ data: [{ storage_path: ADDRESS, content_type: "image/jpeg", original_name: "page12.jpg" }], error: null });
      if (!served.ok) throw new Error(served.why);
      const opened = new Uint8Array(await served.response.arrayBuffer());
      const [before, after] = [await sharp(taken).metadata(), await sharp(opened).metadata()];
      expect(after.orientation).toBe(6);
      expect(after.exif!.length).toBeLessThan(before.exif!.length);
      expect(await sharp(opened).raw().toBuffer()).toEqual(await sharp(taken).raw().toBuffer());
      expect((supabase.callsFor("rpc.record_upload")[0]!.args[0] as { p_sha256: string }).p_sha256).toBe(sha256(opened));
    });

    it("sent again because the first answer was lost, the kept photo is not touched and its fingerprint is the same", async () => {
      const supabase = setup(teaches);
      await keep();
      await keep();
      expect(mockUpload).toHaveBeenCalledTimes(1);
      const [first, second] = supabase.callsFor("rpc.record_upload").map((c) => (c.args[0] as { p_sha256: string }).p_sha256);
      expect(second).toBe(first);
    });

    it("when the clean photo can't be put in its place, the photo is not recorded and Mrs Rao is asked to add it again", async () => {
      const supabase = setup(teaches);
      mockUpload.mockResolvedValue({ data: null, error: { message: "store down" } });
      expect(await keep()).toEqual({ ok: false, error: "Couldn't add that file. Try again." });
      expect(supabase.callsFor("rpc.record_upload")).toHaveLength(0);
    });
  });
});

describe("Not done", () => {
  const DEV = id(20);

  it("Mrs Rao taps Not done beside Dev, and takes it back", async () => {
    const supabase = setup({ "rpc.mark_homework_not_done": { data: true } });
    expect(await markHomeworkNotDone("sunrise", { homeworkId: PIECE, studentId: DEV, notDone: true })).toEqual({ ok: true });
    expect(await markHomeworkNotDone("sunrise", { homeworkId: PIECE, studentId: DEV, notDone: false })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.mark_homework_not_done").map((c) => c.args[0])).toEqual([
      { p_homework: PIECE, p_student: DEV, p_not_done: true },
      { p_homework: PIECE, p_student: DEV, p_not_done: false },
    ]);
  });

  it("says in words why the database refused", async () => {
    for (const [hint, error] of [
      ["homework_not_due", "You can mark this from the day it is due."],
      ["homework_not_in_class", "That child was not in the class on the day it was due. Reload the page."],
      ["homework_gone", "That homework was already deleted."],
      ["homework_not_yours", "Only a teacher of that class sets or changes its homework."],
    ]) {
      setup({ "rpc.mark_homework_not_done": { data: null, error: { code: "23514", message: "no", hint } } });
      expect(await markHomeworkNotDone("sunrise", { homeworkId: PIECE, studentId: DEV, notDone: true })).toEqual({ ok: false, error });
    }
  });

  it("asks the database nothing for a child or a piece that could not be right", async () => {
    const supabase = setup();
    expect(await markHomeworkNotDone("sunrise", { homeworkId: "x", studentId: DEV, notDone: true })).toMatchObject({ ok: false });
    expect(await markHomeworkNotDone("sunrise", { homeworkId: PIECE, studentId: "x", notDone: true })).toMatchObject({ ok: false });
    expect(await markHomeworkNotDone("sunrise", { homeworkId: PIECE, studentId: DEV, notDone: "yes" as unknown as boolean })).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.mark_homework_not_done")).toEqual([]);
  });
});
